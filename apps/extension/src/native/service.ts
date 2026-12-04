import {
  MAX_ELEMENTS,
  MAX_ELEMENT_DEPTH,
  SUBSET_LIMITS,
  elementIds,
  normalizeTree,
  randomHex,
  sanitizeAtomicTree,
  styleIds,
  withFreshLocalStyleIds,
  type AtomicElement,
} from './atomic-subset';
import {
  captureSelectionInPage,
  insertTreeInPage,
  inspectTargetInPage,
  type CaptureOutput,
  type InsertOutput,
  type InspectOutput,
} from './page-functions';
import {
  isWithinNativeLimits,
  nativeRequestSchema,
  type FixtureId,
  type NativeFailure,
  type NativeReply,
  type NativeRequest,
} from './protocol';
import { checkNativeSender, type NativeSender } from './sender';

export interface InjectionResultLike {
  frameId?: number;
  documentId?: string;
  result?: unknown;
}

/** Subconjunto de `chrome.scripting.executeScript` usado: alvo por documentId, mundo MAIN. */
export type ExecuteInMain = (call: {
  tabId: number;
  documentId: string;
  func: (...args: any[]) => unknown;
  args: unknown[];
}) => Promise<InjectionResultLike[]>;

export interface NativeServiceDeps {
  extensionId: string;
  executeInMain: ExecuteInMain;
  fixtures: Readonly<Record<FixtureId, unknown>>;
  timeoutMs?: number;
  /** Somente testes; produção usa crypto.getRandomValues. */
  randomHex?: (length: number) => string;
}

interface DocState {
  pending: string | null;
  uncertain: boolean;
  done: Map<string, { fingerprint: string; reply: NativeReply }>;
}

export const DEFAULT_NATIVE_TIMEOUT_MS = 10_000;
const MAX_REMEMBERED = 32;
const MAX_DOCS = 64;
const MAX_IDS = 256;

const fail = (code: NativeFailure, detail?: string): NativeReply => (detail ? { ok: false, code, detail } : { ok: false, code });

/** Texto JSON vindo da página: tamanho limitado ANTES do parse; falha vira `undefined` (recusa). */
function parseBoundedJson(text: unknown): unknown {
  if (typeof text !== 'string' || text.length > SUBSET_LIMITS.maxBytes || new TextEncoder().encode(text).byteLength > SUBSET_LIMITS.maxBytes) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isStringArray(value: unknown, max: number): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every(v => typeof v === 'string' && v.length <= 64);
}

/**
 * Lógica do service worker para o canal nativo. Sem estado global além do ledger em memória:
 * se o worker hibernar, um `requestId` antigo deixa de ser lembrado; o content script também
 * impede reenvio da mesma operação, e um resultado incerto nunca dispara novo envio automático.
 */
export function createNativeService(deps: NativeServiceDeps) {
  const timeoutMs = deps.timeoutMs ?? DEFAULT_NATIVE_TIMEOUT_MS;
  const hex = deps.randomHex ?? randomHex;
  const docs = new Map<string, DocState>();
  const fixtures = new Map<FixtureId, AtomicElement>();
  for (const [id, raw] of Object.entries(deps.fixtures) as Array<[FixtureId, unknown]>) {
    const sanitized = sanitizeAtomicTree(raw);
    // Fixture empacotada fora do subconjunto é erro de build: não é inserida.
    if (sanitized.ok) fixtures.set(id, sanitized.tree);
  }

  const stateFor = (key: string): DocState | null => {
    let state = docs.get(key);
    if (!state) {
      if (docs.size >= MAX_DOCS) {
        const disposable = [...docs].find(([, value]) => value.pending === null && !value.uncertain);
        if (!disposable) return null;
        docs.delete(disposable[0]);
      }
      state = { pending: null, uncertain: false, done: new Map() };
      docs.set(key, state);
    }
    return state;
  };

  type Run<T> = { status: 'ok'; value: T } | { status: 'timeout' } | { status: 'injection' };

  async function runInMain<T>(tabId: number, documentId: string, func: (...a: any[]) => unknown, arg: unknown): Promise<Run<T>> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>(resolve => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
    });
    try {
      const outcome = await Promise.race([deps.executeInMain({ tabId, documentId, func, args: [arg] }), timeout]);
      if (outcome === 'timeout') return { status: 'timeout' };
      if (!Array.isArray(outcome) || outcome.length !== 1) return { status: 'injection' };
      const [only] = outcome;
      // Amarrado ao frame de topo e ao mesmo documento do remetente.
      if (!only || only.frameId !== 0 || only.documentId !== documentId || !isWithinNativeLimits(only.result)) return { status: 'injection' };
      return { status: 'ok', value: only.result as T };
    } catch {
      return { status: 'injection' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function inspect(tabId: number, documentId: string, postId: number, state: DocState): Promise<NativeReply> {
    const run = await runInMain<InspectOutput>(tabId, documentId, inspectTargetInPage, { postId });
    if (run.status !== 'ok') return fail(run.status === 'timeout' ? 'timeout' : 'injection');
    const out = run.value;
    if (!out || typeof out !== 'object') return fail('injection');
    if (!out.ok) return fail(['location', 'capability', 'document'].includes(out.code) ? out.code : 'exception');
    if (out.documentId !== postId) return fail('document');
    const t = out.target;
    const count = Number.isInteger(t?.childCount) ? t.childCount : -1;
    let target: Extract<NativeReply, { type: 'inspect' }>['target'];
    if (t?.kind === 'container' && typeof t.id === 'string' && /^[a-z0-9]{1,16}$/.test(t.id) && (t.elType === 'e-flexbox' || t.elType === 'e-div-block')) {
      target = { kind: 'container', id: t.id, elType: t.elType, childCount: count };
    } else if (t?.kind === 'document') {
      target = { kind: 'document', childCount: count };
    } else return fail('injection');
    const selection = ['none', 'container', 'unsupported', 'multiple'].includes(out.selection) ? out.selection : 'unsupported';
    // Uma inspeção não cancela a execução MAIN pendente nem libera um resultado incerto.
    return { ok: true, type: 'inspect', target, selection };
  }

  async function capture(tabId: number, documentId: string, postId: number): Promise<NativeReply> {
    const run = await runInMain<CaptureOutput>(tabId, documentId, captureSelectionInPage, {
      postId,
      maxElements: MAX_ELEMENTS,
      maxDepth: MAX_ELEMENT_DEPTH,
      maxBytes: SUBSET_LIMITS.maxBytes,
    });
    if (run.status !== 'ok') return fail(run.status === 'timeout' ? 'timeout' : 'injection');
    const out = run.value;
    if (!out || typeof out !== 'object') return fail('injection');
    if (!out.ok) {
      return fail(['location', 'capability', 'document', 'selection', 'too-large', 'unsupported'].includes(out.code) ? out.code : 'exception');
    }
    if (out.documentId !== postId) return fail('document');
    // A sanitização roda AQUI, fora do realm da página.
    const sanitized = sanitizeAtomicTree(parseBoundedJson(out.treeJson));
    if (!sanitized.ok) return fail('unsupported', `${sanitized.code} ${sanitized.path}`.slice(0, 200));
    return { ok: true, type: 'capture', tree: sanitized.tree, elementCount: sanitized.elementCount, types: sanitized.types, omitted: sanitized.omitted };
  }

  function verifyInsert(out: Extract<InsertOutput, { ok: true }>, tree: AtomicElement, sent: AtomicElement, postId: number): NativeReply {
    if (out.documentId !== postId) return fail('readback', 'document');
    const { before, after, idsBefore, returned, index } = out;
    if (!isStringArray(before, MAX_IDS) || !isStringArray(after, MAX_IDS) || !isStringArray(idsBefore, MAX_IDS) || !isStringArray(returned, 10)) {
      return fail('readback', 'shape');
    }
    if (index !== before.length || after.length !== before.length + 1) return fail('readback', 'child-count');
    if (!before.every((id, i) => after[i] === id)) return fail('readback', 'siblings');
    const rootId = after[index]!;
    if (returned.length !== 1 || returned[0] !== rootId) return fail('readback', 'returned');
    const inserted = sanitizeAtomicTree(parseBoundedJson(out.insertedJson));
    if (!inserted.ok) return fail('readback', `subset ${inserted.code} ${inserted.path}`.slice(0, 200));
    if (inserted.tree.id !== rootId) return fail('readback', 'root');
    if (normalizeTree(inserted.tree) !== normalizeTree(tree)) return fail('readback', 'tree');
    const newIds = elementIds(inserted.tree);
    const sourceIds = new Set(elementIds(tree));
    const existing = new Set(idsBefore);
    if (newIds.some(id => existing.has(id) || sourceIds.has(id))) return fail('readback', 'element-id-reused');
    const newStyles = styleIds(inserted.tree);
    // Nem os IDs da fonte nem os do payload desta operação: o hook nativo precisa ter remapeado.
    if (!isStringArray(out.stylesBefore, MAX_IDS * 4)) return fail('readback', 'style-shape');
    const sourceStyles = new Set([...styleIds(tree), ...styleIds(sent), ...out.stylesBefore]);
    if (newStyles.some(id => sourceStyles.has(id))) return fail('readback', 'style-id-not-remapped');
    return { ok: true, type: 'insert', rootId, index, elementIds: newIds, styleIds: newStyles, replayed: false };
  }

  async function insert(
    tabId: number,
    documentId: string,
    postId: number,
    request: NativeRequest & { action: { type: 'insert' } },
    state: DocState,
  ): Promise<NativeReply> {
    const fingerprint = JSON.stringify({ postId, action: request.action });
    const remembered = state.done.get(request.requestId);
    if (remembered) {
      if (remembered.fingerprint !== fingerprint) return fail('rejected');
      const previous = remembered.reply;
      return previous.ok && previous.type === 'insert' ? { ...previous, replayed: true } : previous;
    }
    if (state.pending !== null) return fail('busy');
    if (state.uncertain) return fail('uncertain');

    let tree: AtomicElement;
    const source = request.action.source;
    if (source.kind === 'fixture') {
      const fixture = fixtures.get(source.fixtureId);
      if (!fixture) return fail('unsupported', 'fixture');
      tree = fixture;
    } else {
      const sanitized = sanitizeAtomicTree(source.tree);
      if (!sanitized.ok) return fail('unsupported', `${sanitized.code} ${sanitized.path}`.slice(0, 200));
      tree = sanitized.tree;
    }

    const sent = withFreshLocalStyleIds(tree, hex);
    state.pending = request.requestId;
    let reply: NativeReply;
    try {
      const run = await runInMain<InsertOutput>(tabId, documentId, insertTreeInPage, {
        postId,
        target: request.action.target,
        treeJson: JSON.stringify(sent),
        maxIds: MAX_IDS,
      });
      if (run.status === 'timeout') {
        // Resultado desconhecido: não reenviar; conferir o editor e recarregar o documento.
        state.uncertain = true;
        reply = fail('timeout');
      } else if (run.status === 'injection') {
        state.uncertain = true;
        reply = fail('injection');
      } else {
        const out = run.value;
        if (!out || typeof out !== 'object') {
          state.uncertain = true;
          reply = fail('injection');
        } else if (!out.ok) {
          const afterRun = out.code === 'navigated' || out.code === 'exception-after-run' || out.code === 'no-change';
          if (afterRun) state.uncertain = true;
          const known: NativeFailure[] = ['location', 'capability', 'style-hook', 'document', 'target', 'navigated', 'no-change'];
          reply = fail(known.includes(out.code as NativeFailure) ? (out.code as NativeFailure) : afterRun ? 'uncertain' : 'exception');
        } else {
          reply = verifyInsert(out, tree, sent, postId);
          // Algo mudou no documento, mas não o esperado: não declarar sucesso nem tentar de novo.
          if (!reply.ok) state.uncertain = true;
        }
      }
    } finally {
      state.pending = null;
    }
    state.done.set(request.requestId, { fingerprint, reply });
    if (state.done.size > MAX_REMEMBERED) state.done.delete(state.done.keys().next().value!);
    return reply;
  }

  return {
    async handle(message: unknown, sender: NativeSender): Promise<NativeReply> {
      const who = checkNativeSender(sender, deps.extensionId);
      if (!who.ok) return fail(who.reason === 'protected-post' ? 'protected-post' : 'rejected');
      if (!isWithinNativeLimits(message)) return fail('rejected');
      const parsed = nativeRequestSchema.safeParse(message);
      if (!parsed.success) return fail('rejected');
      const request = parsed.data;
      if (request.postId !== who.postId) return fail('rejected');
      const state = stateFor(`${who.tabId}:${who.documentId}`);
      if (!state) return fail('busy');
      if (request.action.type !== 'insert' && state.pending !== null) return fail('busy');
      if (request.action.type !== 'insert' && state.uncertain) return fail('uncertain');
      switch (request.action.type) {
        case 'inspect':
          return inspect(who.tabId, who.documentId, who.postId, state);
        case 'capture':
          return capture(who.tabId, who.documentId, who.postId);
        case 'insert':
          return insert(who.tabId, who.documentId, who.postId, request as NativeRequest & { action: { type: 'insert' } }, state);
      }
    },
    /** Somente testes/diagnóstico interno. */
    fixtureIds: () => [...fixtures.keys()],
  };
}
