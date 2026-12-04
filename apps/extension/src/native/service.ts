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
import { contentDigest, labRestOrigin } from './clipboard';
import {
  captureSelectionInPage,
  insertTreeInPage,
  inspectTargetInPage,
  pasteEnvelopeInPage,
  snapshotDocumentInPage,
  type CaptureOutput,
  type SnapshotOutput,
  type InsertOutput,
  type InspectOutput,
  type PasteOutput,
} from './page-functions';
import {
  baselineSchema,
  isWithinNativeLimits,
  nativeRequestSchema,
  type FixtureId,
  type NativeFailure,
  type NativeReply,
  type NativeRequest,
  type Baseline,
} from './protocol';
import { checkNativeSender, isClipboardPost, type NativeSender } from './sender';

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

  async function capture(tabId: number, documentId: string, postId: number, origin: string): Promise<NativeReply> {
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
    // URL REST relatada pela página: só vale como `siteurl` se for a forma instalada exata com a MESMA
    // origem do remetente. Fora disso (ex.: editor aberto por localhost) a captura continua útil para
    // reinserir, mas fica sem `siteurl` e a cópia entre sites é recusada.
    const siteurl = labRestOrigin(out.rest) === origin ? (out.rest as string) : null;
    // A sanitização roda AQUI, fora do realm da página.
    const sanitized = sanitizeAtomicTree(parseBoundedJson(out.treeJson));
    if (!sanitized.ok) return fail('unsupported', `${sanitized.code} ${sanitized.path}`.slice(0, 200));
    const digest = await contentDigest(sanitized.tree);
    return { ok: true, type: 'capture', tree: sanitized.tree, siteurl, digest, elementCount: sanitized.elementCount, types: sanitized.types, omitted: sanitized.omitted };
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

  function snapshotShape(out: SnapshotOutput | undefined, postId: number): (SnapshotOutput & { ok: true }) | NativeReply {
    if (!out || typeof out !== 'object') return fail('injection');
    if (!out.ok) return fail(['location', 'capability', 'document', 'too-large'].includes(out.code) ? out.code : 'exception');
    if (out.documentId !== postId) return fail('document');
    if (!Array.isArray(out.nodes) || !Array.isArray(out.styles)) return fail('injection');
    // Tamanho primeiro (código honesto), depois forma: IDs fora do formato aceito não são "grandes".
    if (out.nodes.length > MAX_IDS + 1 || out.styles.length > MAX_IDS * 4) return fail('too-large', 'snapshot');
    const parsed = baselineSchema.safeParse({ nodes: out.nodes, styles: out.styles });
    if (!parsed.success) return fail('unsupported', 'snapshot-ids');
    if ((out.freshJson !== null && typeof out.freshJson !== 'string') || typeof out.freshTooLarge !== 'boolean') return fail('injection');
    return out;
  }

  /** Linha de base só de leitura, devolvida ao content script (que a guarda; o worker pode hibernar). */
  async function baseline(tabId: number, documentId: string, postId: number): Promise<NativeReply> {
    const run = await runInMain<SnapshotOutput>(tabId, documentId, snapshotDocumentInPage, { postId, maxIds: MAX_IDS });
    if (run.status !== 'ok') return fail(run.status === 'timeout' ? 'timeout' : 'injection');
    const out = snapshotShape(run.value, postId);
    if ('ok' in out && out.ok === false) return out;
    const snap = out as SnapshotOutput & { ok: true };
    const ids = snap.nodes.filter(n => n.id !== 'document').length;
    return { ok: true, type: 'baseline', baseline: { nodes: snap.nodes, styles: snap.styles }, elementCount: ids };
  }

  /**
   * Conferência só de leitura da colagem feita no diálogo nativo. Exige: nada removido; exatamente
   * uma raiz nova, sob um pai que já existia, inserida sem reordenar irmãos; nenhuma outra lista de
   * filhos alterada; subárvore dentro do subconjunto com os mesmos IDs novos; estilos novos e
   * únicos no documento. Conteúdo: impressão normalizada, comparada pelo usuário com a da cópia.
   */
  async function verify(tabId: number, documentId: string, postId: number, base: Baseline): Promise<NativeReply> {
    const before = new Map(base.nodes.map(n => [n.id, n] as const));
    if (before.size !== base.nodes.length || !before.has('document')) return fail('rejected');
    const run = await runInMain<SnapshotOutput>(tabId, documentId, snapshotDocumentInPage, { postId, maxIds: MAX_IDS, knownIds: [...before.keys()] });
    if (run.status !== 'ok') return fail(run.status === 'timeout' ? 'timeout' : 'injection');
    const out = snapshotShape(run.value, postId);
    if ('ok' in out && out.ok === false) return out;
    const snap = out as SnapshotOutput & { ok: true };
    const after = new Map(snap.nodes.map(n => [n.id, n] as const));
    if (after.size !== snap.nodes.length) return fail('diverged', 'duplicate-element-id');
    for (const id of before.keys()) if (!after.has(id)) return fail('diverged', 'removed');
    const fresh = snap.nodes.filter(n => !before.has(n.id));
    if (fresh.length === 0) return fail('not-pasted');
    const roots = fresh.filter(n => before.has(n.parent));
    if (roots.length !== 1) return fail('diverged', `roots ${roots.length}`);
    const root = roots[0]!;
    const parentBefore = before.get(root.parent)!.children;
    const parentAfter = after.get(root.parent)!.children;
    const index = parentAfter.indexOf(root.id);
    const withoutRoot = parentAfter.filter(id => id !== root.id);
    if (withoutRoot.length !== parentBefore.length || !withoutRoot.every((id, i) => parentBefore[i] === id)) return fail('diverged', 'siblings');
    for (const [id, node] of before) {
      if (id === root.parent) continue;
      const now = after.get(id)!;
      if (now.parent !== node.parent || now.children.length !== node.children.length || !now.children.every((c, i) => node.children[i] === c)) return fail('diverged', 'other-changes');
    }
    if (snap.freshTooLarge) return fail('too-large', 'fresh-subtree');
    const inserted = sanitizeAtomicTree(parseBoundedJson(snap.freshJson));
    if (!inserted.ok) return fail('unsupported', `${inserted.code} ${inserted.path}`.slice(0, 200));
    const treeIds = elementIds(inserted.tree);
    const freshIds = new Set(fresh.map(n => n.id));
    if (inserted.tree.id !== root.id || treeIds.length !== freshIds.size || !treeIds.every(id => freshIds.has(id))) return fail('diverged', 'tree-ids');
    const baseStyles = new Set(base.styles);
    const newStyles = styleIds(inserted.tree);
    if (newStyles.some(id => baseStyles.has(id))) return fail('diverged', 'style-id-reused');
    // Só os estilos NOVOS precisam ser únicos no documento; duplicatas preexistentes não são desta colagem.
    const occurrences = new Map<string, number>();
    for (const id of snap.styles) occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
    if (newStyles.some(id => occurrences.get(id) !== 1)) return fail('diverged', 'style-id-collision');
    return {
      ok: true,
      type: 'verify',
      rootId: root.id,
      parent: root.parent,
      index,
      elementCount: inserted.elementCount,
      types: inserted.types,
      styleCount: newStyles.length,
      digest: await contentDigest(inserted.tree),
      omitted: inserted.omitted,
    };
  }

  type WriteRequest = NativeRequest & { action: { type: 'insert' } | { type: 'paste' } };

  /**
   * Escrita única por operação (`insert` por import ou `paste` nativo). Mesmo ledger, pendência e
   * incerteza: repetição devolve o resultado lembrado; pendente recusa; incerto bloqueia o documento.
   */
  async function write(tabId: number, documentId: string, postId: number, origin: string, request: WriteRequest, state: DocState): Promise<NativeReply> {
    const fingerprint = JSON.stringify({ postId, action: request.action });
    const remembered = state.done.get(request.requestId);
    if (remembered) {
      if (remembered.fingerprint !== fingerprint) return fail('rejected');
      const previous = remembered.reply;
      return previous.ok && (previous.type === 'insert' || previous.type === 'paste') ? { ...previous, replayed: true } : previous;
    }
    if (state.pending !== null) return fail('busy');
    if (state.uncertain) return fail('uncertain');

    let tree: AtomicElement;
    let siteurl: string | null = null;
    const action = request.action;
    if (action.type === 'paste') {
      // A colagem só escreve nas páginas do módulo de clipboard; a `siteurl` é de uma lista fechada.
      if (!isClipboardPost(origin, postId)) return fail('protected-post');
      if (labRestOrigin(action.envelope.siteurl) === null) return fail('unsupported', 'siteurl');
      siteurl = action.envelope.siteurl;
      const sanitized = sanitizeAtomicTree(action.envelope.tree);
      if (!sanitized.ok) return fail('unsupported', `${sanitized.code} ${sanitized.path}`.slice(0, 200));
      tree = sanitized.tree;
    } else if (action.source.kind === 'fixture') {
      const fixture = fixtures.get(action.source.fixtureId);
      if (!fixture) return fail('unsupported', 'fixture');
      tree = fixture;
    } else {
      const sanitized = sanitizeAtomicTree(action.source.tree);
      if (!sanitized.ok) return fail('unsupported', `${sanitized.code} ${sanitized.path}`.slice(0, 200));
      tree = sanitized.tree;
    }

    const sent = withFreshLocalStyleIds(tree, hex);
    state.pending = request.requestId;
    let reply: NativeReply;
    try {
      const run = siteurl === null
        ? await runInMain<InsertOutput>(tabId, documentId, insertTreeInPage, { postId, target: action.target, treeJson: JSON.stringify(sent), maxIds: MAX_IDS })
        : await runInMain<PasteOutput>(tabId, documentId, pasteEnvelopeInPage, {
          postId,
          target: action.target,
          envelopeJson: JSON.stringify({ type: 'elementor', siteurl, elements: [sent] }),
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
        const out = run.value as InsertOutput | PasteOutput;
        if (!out || typeof out !== 'object') {
          state.uncertain = true;
          reply = fail('injection');
        } else if (!out.ok) {
          // `refused` (o comando nativo devolveu false sem mudança visível) também fica incerto:
          // a observação vem da página e não libera o documento.
          const afterRun = ['navigated', 'exception-after-run', 'no-change', 'refused'].includes(out.code);
          if (afterRun) state.uncertain = true;
          const known: NativeFailure[] = ['location', 'capability', 'style-hook', 'document', 'target', 'navigated', 'no-change'];
          const code = out.code === 'refused' ? 'no-change' : out.code;
          reply = fail(known.includes(code as NativeFailure) ? (code as NativeFailure) : afterRun ? 'uncertain' : 'exception', out.code === 'refused' ? 'paste-refused' : undefined);
        } else {
          const verified = verifyInsert(out, tree, sent, postId);
          if (!verified.ok || siteurl === null) reply = verified;
          else {
            const pageRest = (out as Extract<PasteOutput, { ok: true }>).pageRest;
            // A URL REST do destino precisa ser do mesmo laboratório do remetente.
            if (labRestOrigin(pageRest) !== origin) reply = fail('readback', 'page-rest');
            else {
              const { type: _type, ...rest } = verified as Extract<NativeReply, { type: 'insert' }>;
              reply = { ...rest, type: 'paste', crossSite: siteurl !== pageRest };
            }
          }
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
      const writes = request.action.type === 'insert' || request.action.type === 'paste';
      if (!writes && state.pending !== null) return fail('busy');
      if (!writes && state.uncertain) return fail('uncertain');
      switch (request.action.type) {
        case 'inspect':
          return inspect(who.tabId, who.documentId, who.postId, state);
        case 'capture':
          return capture(who.tabId, who.documentId, who.postId, who.origin);
        case 'baseline':
        case 'verify':
          // Conferência da colagem nativa só nas páginas do módulo de clipboard (A9/B59).
          if (!isClipboardPost(who.origin, who.postId)) return fail('protected-post');
          return request.action.type === 'baseline'
            ? baseline(who.tabId, who.documentId, who.postId)
            : verify(who.tabId, who.documentId, who.postId, request.action.baseline);
        case 'insert':
        case 'paste':
          return write(who.tabId, who.documentId, who.postId, who.origin, request as WriteRequest, state);
      }
    },
    /** Somente testes/diagnóstico interno. */
    fixtureIds: () => [...fixtures.keys()],
  };
}
