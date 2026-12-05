import { z } from 'zod';
import { checkEditorPage, LAB_ORIGINS } from '../editor-page';
import { normalizeTree, randomHex, withFreshLocalStyleIds, type AtomicElement } from '../native/atomic-subset';
import type { ExecuteInMain } from '../native/service';
import { PROTECTED_POST_IDS, type NativeSender } from '../native/sender';
import { parseGlobalBundle, type GlobalAtomicElement, type GlobalsBundle } from './bundle';
import { captureGlobalSelectionInPage, type CaptureGlobalsOutput } from './capture-page';
import { JOURNAL_TARGET, type ImportJournal } from './journal';
import { globalsImportStepInPage, type GlobalsPageInput, type GlobalsPageOutput, type GlobalsPageState } from './import-page';
import {
  GLOBAL_IMPORT_TARGET,
  GLOBAL_SOURCE_PAGES,
  globalsRequestSchema,
  isWithinGlobalsLimits,
  type GlobalSource,
  type GlobalsFailure,
  type GlobalsManifest,
  type GlobalsNote,
  type GlobalsReply,
  type GlobalsRequest,
} from './protocol';
import { parseGlobalsSnapshot, type GlobalsSnapshot } from './snapshot';

/**
 * Serviço privilegiado de import de globals (F1). O IMPORT está DESLIGADO: nenhum background,
 * entrypoint, painel ou UI encaminha `import` a este serviço. A captura (só GET) é ligada em outra
 * rota fechada, habilitada após prova Chrome/Edge; isso não habilita import.
 *
 * Fluxo de `import` (um alvo origem+post, uma operação por vez, sem retry nem limpeza automática):
 * 1. remetente exato (extensão, aba, frame 0, documentId, origem/URL de B135) e protocolo fechado;
 * 2. `parseGlobalBundle` estrito e prova de origem: o digest precisa estar no ledger de capturas
 *    feitas por ESTE serviço em A66/B134/B135 (memória; hibernação apaga, e o import é recusado);
 * 3. `read`: estado anterior de classes (preview/frontend) e variáveis; limites, quota e labels esperados;
 * 4. `process`: AJAX nativo `process_global_styles` em `keep_create`; readback exige IDs novos,
 *    labels efetivos previstos, refs remapeadas e cada recurso preexistente intacto;
 * 5. `finalize` (obrigatório com variáveis, gate explícito): PUT same-value só nas variáveis novas confirmadas;
 * 6. `import`: `document/elements/import` na raiz de B135, com readback da árvore inserida.
 * Qualquer falha depois de o passo 4 ser DESPACHADO (mesmo que a página diga que não rodou) deixa
 * o alvo `uncertain` e devolve o manifesto
 * dos recursos novos conhecidos. Nada é apagado, repetido ou "corrigido".
 */

export interface GlobalsServiceDeps {
  extensionId: string;
  executeInMain: ExecuteInMain;
  /** Prazo por passo MAIN. Não cancela uma escrita nativa já iniciada. */
  timeoutMs?: number;
  /** Somente testes; produção usa crypto.getRandomValues. */
  randomHex?: (length: number) => string;
  /**
   * Journal durável (IndexedDB da extensão). AUSENTE = import recusado (`journal`) antes de qualquer
   * passo MAIN; a captura (só GET) não depende dele.
   */
  journal?: ImportJournal;
  /** Prazo de cada operação do journal; estourar é tratado como indisponível (falha fechada). */
  journalTimeoutMs?: number;
}

export const DEFAULT_JOURNAL_TIMEOUT_MS = 5_000;

export const DEFAULT_GLOBALS_TIMEOUT_MS = 30_000;
/** Preexistentes aceitos neste piloto (o readback precisa caber no orçamento da resposta MAIN). */
export const MAX_PREEXISTING_CLASSES = 64;
export const MAX_PREEXISTING_VARIABLES = 128;
/** Limites nativos 4.4.2: Global_Classes_Rest_Api::MAX_ITEMS e Constants::TOTAL_VARIABLES_COUNT. */
const ELEMENTOR_MAX_CLASSES = 1000;
const ELEMENTOR_MAX_VARIABLES = 1000;
const MAX_REMEMBERED = 32;
const MAX_DOCS = 64;
const MAX_CAPTURES = 16;
const PAGE_RESULT_LIMITS = Object.freeze({ maxBytes: 100 * 1024, maxNodes: 5000, maxDepth: 48 });
const NEW_CLASS_ID = /^g-[0-9a-f]{1,12}$/;
const NEW_VARIABLE_ID = /^e-gv-[0-9a-f]{1,12}$/;
const DOCUMENT_ID = /^[A-Za-z0-9]{8,128}$/;

type Failure = Extract<GlobalsReply, { ok: false }>;
const fail = (code: GlobalsFailure, detail?: string, manifest?: GlobalsManifest, finalizedVariableIds?: string[]): Failure => ({
  ok: false,
  code,
  ...(detail ? { detail } : {}),
  ...(manifest ? { manifest } : {}),
  ...(finalizedVariableIds ? { finalizedVariableIds } : {}),
});

// ---------- Remetente ----------

export type GlobalsSenderCheck =
  | { ok: true; tabId: number; documentId: string; origin: string; postId: number; canCapture: boolean; canImport: boolean }
  | { ok: false; reason: 'rejected' | 'protected-post' };

export function checkGlobalsSender(sender: NativeSender, extensionId: string): GlobalsSenderCheck {
  if (sender.id !== extensionId) return { ok: false, reason: 'rejected' };
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) return { ok: false, reason: 'rejected' };
  if (sender.frameId !== 0) return { ok: false, reason: 'rejected' };
  if (typeof sender.documentId !== 'string' || !DOCUMENT_ID.test(sender.documentId)) return { ok: false, reason: 'rejected' };
  if (typeof sender.origin !== 'string' || !LAB_ORIGINS.includes(sender.origin) || typeof sender.url !== 'string') return { ok: false, reason: 'rejected' };
  const page = checkEditorPage(sender.url, true);
  if (!page.ok) return { ok: false, reason: 'rejected' };
  let url: URL;
  try {
    url = new URL(sender.url);
  } catch {
    return { ok: false, reason: 'rejected' };
  }
  // Forma exata do editor, sem subdiretório, parâmetros extras ou fragmento.
  if (url.origin !== sender.origin || url.pathname !== '/wp-admin/post.php' || url.hash || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action')) {
    return { ok: false, reason: 'rejected' };
  }
  if (PROTECTED_POST_IDS.has(page.postId)) return { ok: false, reason: 'protected-post' };
  const canCapture = GLOBAL_SOURCE_PAGES[sender.origin]?.includes(page.postId) === true;
  const canImport = sender.origin === GLOBAL_IMPORT_TARGET.origin && page.postId === GLOBAL_IMPORT_TARGET.postId;
  if (!canCapture && !canImport) return { ok: false, reason: 'protected-post' };
  return { ok: true, tabId, documentId: sender.documentId, origin: sender.origin, postId: page.postId, canCapture, canImport };
}

// ---------- Utilidades puras ----------

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(k => `${JSON.stringify(k)}:${canonical(record[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

async function sha(text: string): Promise<string> {
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(hash.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Label efetivo que o Elementor 4.4.2 atribui no `keep_create`
 * (`Template_Library_Import_Export_Utils::apply_unique_label`/`generate_unique_label`). Usado só
 * para PREVER e conferir o readback; nunca para escolher ou reutilizar um global existente.
 */
export function elementorUniqueLabel(original: string, existing: readonly string[]): string {
  const PREFIX = 'DUP_';
  const MAX = 50;
  if (!existing.includes(original)) return original;
  let label: string;
  if (original.startsWith(PREFIX)) {
    let base = original.slice(PREFIX.length);
    let counter = 1;
    label = PREFIX + base + counter;
    while (existing.includes(label)) label = PREFIX + base + ++counter;
    if (label.length > MAX) {
      base = base.slice(0, Math.max(0, MAX - (PREFIX + counter).length));
      label = PREFIX + base + counter;
    }
  } else {
    let available = original.length;
    label = PREFIX + original;
    if (label.length > MAX) {
      available = MAX - PREFIX.length;
      label = PREFIX + original.slice(0, available);
    }
    let counter = 1;
    let base = original.slice(0, available);
    while (existing.includes(label)) {
      label = PREFIX + base + counter;
      if (label.length > MAX) {
        available = Math.max(0, MAX - (PREFIX + counter).length);
        base = original.slice(0, available);
        label = PREFIX + base + counter;
      }
      counter++;
    }
  }
  return label;
}

function mapTree(tree: GlobalAtomicElement, classMap: ReadonlyMap<string, string>): GlobalAtomicElement {
  const settings = { ...tree.settings };
  const classes = settings.classes as { $$type: 'classes'; value: string[] } | undefined;
  if (classes) settings.classes = { $$type: 'classes', value: classes.value.map(id => classMap.get(id) ?? id) };
  return { ...tree, settings, elements: tree.elements.map(child => mapTree(child, classMap)) };
}

function mapVariableRefs(value: unknown, variableMap: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(value)) return value.map(v => mapVariableRefs(v, variableMap));
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  if (record.$$type === 'global-color-variable' && typeof record.value === 'string') {
    return { ...record, value: variableMap.get(record.value) ?? record.value };
  }
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, mapVariableRefs(v, variableMap)]));
}

function collectIds(tree: GlobalAtomicElement, out: { elements: string[]; styles: string[] } = { elements: [], styles: [] }) {
  out.elements.push(tree.id);
  out.styles.push(...Object.keys(tree.styles));
  tree.elements.forEach(child => collectIds(child, out));
  return out;
}

// ---------- Validação das saídas MAIN (dados da página, forjáveis) ----------

const anyClassId = z.string().regex(/^g-[a-z0-9]{1,16}$/);
const anyVariableId = z.string().regex(/^e-gv-[a-z0-9]{1,16}$/);
const pageDigest = z.string().regex(/^[0-9a-f]{32}$/);
const classContextSchema = z
  .strictObject({ ids: z.array(anyClassId).max(80), labels: z.array(z.string().max(100)).max(80), digests: z.array(pageDigest).max(80) })
  .refine(c => c.ids.length === c.labels.length && c.ids.length === c.digests.length && new Set(c.ids).size === c.ids.length);
const stateSchema = z.strictObject({
  classes: z.strictObject({ preview: classContextSchema, frontend: classContextSchema }),
  variables: z
    .strictObject({
      watermark: z.number().int().min(0),
      entries: z.array(z.strictObject({ id: anyVariableId, label: z.string().max(100), deleted: z.boolean(), digest: pageDigest })).max(140),
    })
    .refine(v => new Set(v.entries.map(e => e.id)).size === v.entries.length),
  fresh: z.strictObject({
    classes: z.record(anyClassId, z.unknown()).refine(r => Object.keys(r).length <= 10),
    variables: z.record(anyVariableId, z.unknown()).refine(r => Object.keys(r).length <= 10),
    overflow: z.boolean(),
  }),
});
const elementIdSchema = z.string().regex(/^[a-z0-9]{1,16}$/);
const idArray = (max: number) => z.array(z.string().max(64)).max(max);
const pageOutputSchema = z.union([
  z.strictObject({ ok: z.literal(true), step: z.literal('read'), documentId: z.number(), root: z.array(elementIdSchema).max(256), state: stateSchema }),
  z.strictObject({
    ok: z.literal(true),
    step: z.literal('process'),
    documentId: z.number(),
    process: z.strictObject({
      contentJson: z.string().max(64 * 1024),
      addedClassOrder: z.array(anyClassId).max(10).nullable(),
      flattenedClasses: z.number().int().min(0),
      flattenedVariables: z.number().int().min(0),
    }),
    state: stateSchema,
  }),
  z.strictObject({ ok: z.literal(true), step: z.literal('finalize'), documentId: z.number(), finalized: z.array(anyVariableId).max(10), state: stateSchema }),
  z.strictObject({
    ok: z.literal(true),
    step: z.literal('import'),
    documentId: z.number(),
    index: z.number().int().min(0),
    before: idArray(256),
    after: idArray(257),
    idsBefore: idArray(256),
    stylesBefore: idArray(1024),
    returned: idArray(10),
    insertedJson: z.string().max(64 * 1024).nullable(),
  }),
  z.strictObject({
    ok: z.literal(false),
    code: z.string().max(20),
    ran: z.boolean(),
    state: stateSchema.nullable(),
    finalized: z.array(anyVariableId).max(10).optional(),
  }),
]);
type PageOutput = z.infer<typeof pageOutputSchema>;
type PageState = z.infer<typeof stateSchema>;
type CheckedState = GlobalsPageState & PageState;

const PRE_RUN_PAGE_CODES: Readonly<Record<string, GlobalsFailure>> = {
  input: 'rejected',
  location: 'location',
  frame: 'location',
  capability: 'capability',
  document: 'document',
  dirty: 'dirty',
  target: 'target',
  'too-large': 'too-large',
  unsupported: 'unsupported',
  readback: 'readback',
  timeout: 'timeout',
  navigated: 'navigated',
  'style-hook': 'capability',
};

// ---------- Plano e verificação ----------

interface PlanItem {
  sourceId: string;
  label: string;
  expectedLabel: string;
}
interface Plan {
  bundle: GlobalsBundle;
  root: string[];
  before: CheckedState;
  knownClassIds: string[];
  knownVariableIds: string[];
  classes: PlanItem[];
  variables: Array<PlanItem & { value: string }>;
}

interface Mapping {
  manifest: GlobalsManifest;
  classMap: Map<string, string>;
  variableMap: Map<string, string>;
}

/** Cada recurso preexistente precisa continuar com o mesmo label, conteúdo canônico e ordem relativa. */
function preexistingPreserved(before: CheckedState, after: CheckedState): boolean {
  for (const context of ['preview', 'frontend'] as const) {
    const b = before.classes[context];
    const a = after.classes[context];
    const positions: number[] = [];
    for (let i = 0; i < b.ids.length; i++) {
      const at = a.ids.indexOf(b.ids[i]!);
      if (at < 0 || a.labels[at] !== b.labels[i] || a.digests[at] !== b.digests[i]) return false;
      positions.push(at);
    }
    if (positions.some((p, i) => i > 0 && p <= positions[i - 1]!)) return false;
  }
  const afterVars = new Map(after.variables.entries.map(e => [e.id, e] as const));
  return before.variables.entries.every(e => {
    const now = afterVars.get(e.id);
    return !!now && now.label === e.label && now.deleted === e.deleted && now.digest === e.digest;
  });
}

function mapNewResources(plan: Plan, after: CheckedState): Mapping | { error: string; manifest: GlobalsManifest } {
  const knownClasses = new Set(plan.knownClassIds);
  const knownVariables = new Set(plan.knownVariableIds);
  const newFrontend = after.classes.frontend.ids.filter(id => !knownClasses.has(id));
  const newPreview = after.classes.preview.ids.filter(id => !knownClasses.has(id));
  const newVariables = after.variables.entries.filter(e => !knownVariables.has(e.id));
  const manifest: GlobalsManifest = { classes: [], variables: [], unattributed: 0 };
  const classMap = new Map<string, string>();
  const variableMap = new Map<string, string>();
  const attributed = new Set<string>();
  let error: string | null = after.fresh.overflow ? 'too-many-new' : null;

  for (const item of plan.variables) {
    const hits = newVariables.filter(e => e.label === item.expectedLabel && !e.deleted && NEW_VARIABLE_ID.test(e.id));
    if (hits.length !== 1) { error ??= 'variable-mapping'; continue; }
    const id = hits[0]!.id;
    variableMap.set(item.sourceId, id);
    attributed.add(id);
    manifest.variables.push({ id, label: item.expectedLabel, sourceId: item.sourceId });
  }
  for (const item of plan.classes) {
    const at = after.classes.frontend.ids.findIndex((id, i) => !knownClasses.has(id) && after.classes.frontend.labels[i] === item.expectedLabel);
    const id = at < 0 ? undefined : after.classes.frontend.ids[at];
    const duplicates = after.classes.frontend.ids.filter((cid, i) => !knownClasses.has(cid) && after.classes.frontend.labels[i] === item.expectedLabel).length;
    if (!id || duplicates !== 1 || !NEW_CLASS_ID.test(id)) { error ??= 'class-mapping'; continue; }
    classMap.set(item.sourceId, id);
    attributed.add(id);
    manifest.classes.push({ id, label: item.expectedLabel, sourceId: item.sourceId });
  }
  const unattributed = new Set([...newFrontend, ...newPreview, ...newVariables.map(e => e.id)].filter(id => !attributed.has(id)));
  manifest.unattributed = unattributed.size + (after.fresh.overflow ? 1 : 0);
  if (manifest.unattributed > 0) error ??= 'unattributed-new';
  return error ? { error, manifest } : { manifest, classMap, variableMap };
}

/** Readback dos novos recursos como snapshot nativo, revalidado pelo parser estrito. */
function readbackSnapshot(plan: Plan, after: CheckedState, mapping: Mapping): GlobalsSnapshot | null {
  const items: Record<string, unknown> = {};
  const order: string[] = [];
  for (const item of plan.classes) {
    const id = mapping.classMap.get(item.sourceId)!;
    if (!Object.hasOwn(after.fresh.classes, id)) return null;
    items[id] = after.fresh.classes[id];
    order.push(id);
  }
  const data: Record<string, unknown> = {};
  for (const item of plan.variables) {
    const id = mapping.variableMap.get(item.sourceId)!;
    if (!Object.hasOwn(after.fresh.variables, id)) return null;
    const { deleted: _deleted, ...variable } = after.fresh.variables[id] as Record<string, unknown>;
    data[id] = variable;
  }
  const parsed = parseGlobalsSnapshot({ global_classes: { items, order }, global_variables: { data, watermark: 0, version: 1 } });
  return parsed.ok ? parsed.snapshot : null;
}

function verifyNewDefinitions(plan: Plan, snapshot: GlobalsSnapshot, mapping: Mapping): string | null {
  const source = plan.bundle.globals;
  for (const item of plan.variables) {
    const id = mapping.variableMap.get(item.sourceId)!;
    const got = snapshot.global_variables.data[id];
    const want = source.global_variables.data[item.sourceId]!;
    if (!got || got.label !== item.expectedLabel || got.value !== want.value || got.type !== want.type) return 'variable-content';
  }
  for (const item of plan.classes) {
    const id = mapping.classMap.get(item.sourceId)!;
    const got = snapshot.global_classes.items[id];
    const want = source.global_classes.items[item.sourceId]!;
    if (!got || got.id !== id || got.label !== item.expectedLabel || got.type !== 'class') return 'class-content';
    // Refs de variável precisam apontar para as variáveis NOVAS desta operação.
    if (canonical(got.variants) !== canonical(mapVariableRefs(want.variants, mapping.variableMap))) return 'class-variants';
  }
  return null;
}

// ---------- Serviço ----------

interface DocState {
  pending: string | null;
  uncertain: boolean;
  done: Map<string, { fingerprint: string; reply: GlobalsReply }>;
}

export function createGlobalsService(deps: GlobalsServiceDeps) {
  const timeoutMs = deps.timeoutMs ?? DEFAULT_GLOBALS_TIMEOUT_MS;
  const hex = deps.randomHex ?? randomHex;
  const docs = new Map<string, DocState>();
  /** Ledger de capturas PRÓPRIAS (digest → origem). Memória apenas; o worker pode hibernar. */
  const captures = new Map<string, GlobalSource>();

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
      if (!only || only.frameId !== 0 || only.documentId !== documentId || !isWithinGlobalsLimits(only.result, PAGE_RESULT_LIMITS)) return { status: 'injection' };
      return { status: 'ok', value: only.result as T };
    } catch {
      return { status: 'injection' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function step(tabId: number, documentId: string, input: GlobalsPageInput): Promise<{ run: 'timeout' | 'injection' } | { run: 'ok'; out: PageOutput }> {
    const run = await runInMain<GlobalsPageOutput>(tabId, documentId, globalsImportStepInPage, input);
    if (run.status !== 'ok') return { run: run.status };
    const parsed = pageOutputSchema.safeParse(run.value);
    if (!parsed.success) return { run: 'injection' };
    const out = parsed.data;
    if (out.ok && (out.documentId !== input.postId || out.step !== input.step)) return { run: 'injection' };
    return { run: 'ok', out };
  }

  async function capture(tabId: number, documentId: string, origin: string, postId: number): Promise<GlobalsReply> {
    const run = await runInMain<CaptureGlobalsOutput>(tabId, documentId, captureGlobalSelectionInPage, { postId });
    if (run.status !== 'ok') return fail(run.status);
    const out = run.value;
    if (!out || typeof out !== 'object') return fail('injection');
    if (!out.ok) {
      const known: Record<string, GlobalsFailure> = {
        location: 'location', frame: 'location', capability: 'capability', document: 'document', dirty: 'dirty', selection: 'selection',
        unsupported: 'unsupported', 'too-large': 'too-large', 'class-reference': 'unsupported', 'variable-reference': 'unsupported',
        readback: 'readback', timeout: 'timeout', navigated: 'navigated',
      };
      return fail(known[out.code] ?? 'exception', typeof out.code === 'string' && known[out.code] ? `capture ${out.code}` : undefined);
    }
    if (out.documentId !== postId || typeof out.bundleJson !== 'string' || out.bundleJson.length > 80 * 1024) return fail('injection');
    if (out.sourceWatermark !== null && !(Number.isSafeInteger(out.sourceWatermark) && out.sourceWatermark >= 0)) return fail('injection');
    let raw: unknown;
    try {
      raw = JSON.parse(out.bundleJson);
    } catch {
      return fail('injection');
    }
    // Revalidação completa FORA do realm da página.
    const parsed = parseGlobalBundle(raw);
    if (!parsed.ok) return fail('unsupported', `bundle ${parsed.code}`);
    if (parsed.counts.globalClasses < 1) return fail('unsupported', 'no-global-classes');
    const digest = await sha(canonical(parsed.bundle));
    captures.delete(digest);
    captures.set(digest, { origin: origin as GlobalSource['origin'], postId: postId as GlobalSource['postId'] });
    while (captures.size > MAX_CAPTURES) captures.delete(captures.keys().next().value!);
    return {
      ok: true,
      type: 'capture',
      source: { origin: origin as GlobalSource['origin'], postId: postId as GlobalSource['postId'] },
      bundle: parsed.bundle,
      digest,
      counts: { elements: parsed.counts.elements, globalClasses: parsed.counts.globalClasses, variables: parsed.counts.variables },
      sourceWatermark: out.sourceWatermark,
    };
  }

  type ImportAction = Extract<GlobalsRequest['action'], { type: 'import' }>;

  /** Executa os passos; devolve a resposta e se o documento ficou incerto. */
  async function runImport(tabId: number, documentId: string, postId: number, action: ImportAction, bundle: GlobalsBundle): Promise<{ reply: GlobalsReply; uncertain: boolean }> {
    const settled = (reply: GlobalsReply) => ({ reply, uncertain: false });
    const uncertain = (code: GlobalsFailure, detail?: string, manifest?: GlobalsManifest, finalizedVariableIds?: string[]) => ({ reply: fail(code, detail, manifest, finalizedVariableIds), uncertain: true });
    const preRun = (out: Extract<PageOutput, { ok: false }>) => settled(fail(PRE_RUN_PAGE_CODES[out.code] ?? 'exception', `page ${out.code}`.slice(0, 80)));

    // ---- read ----
    const read = await step(tabId, documentId, { postId, step: 'read', expectedRoot: null, knownClassIds: null, knownVariableIds: null, payloadJson: null });
    if (read.run !== 'ok') return settled(fail(read.run));
    if (!read.out.ok) return preRun(read.out);
    if (read.out.step !== 'read') return settled(fail('injection'));
    const before = read.out.state as CheckedState;
    if (before.fresh.overflow || Object.keys(before.fresh.classes).length || Object.keys(before.fresh.variables).length) return settled(fail('injection'));
    const knownClassIds = [...new Set([...before.classes.preview.ids, ...before.classes.frontend.ids])];
    const knownVariableIds = before.variables.entries.map(e => e.id);
    if (before.classes.preview.ids.length > MAX_PREEXISTING_CLASSES || before.classes.frontend.ids.length > MAX_PREEXISTING_CLASSES
      || knownClassIds.length > MAX_PREEXISTING_CLASSES * 2 || knownVariableIds.length > MAX_PREEXISTING_VARIABLES) {
      return settled(fail('too-large', 'preexisting-globals'));
    }
    const incomingClasses = bundle.globals.global_classes.order;
    const incomingVariables = Object.keys(bundle.globals.global_variables.data);
    // Headroom: o Elementor achataria acima do limite; aqui recusamos antes (sem flatten).
    if (Math.max(before.classes.preview.ids.length, before.classes.frontend.ids.length) + incomingClasses.length > ELEMENTOR_MAX_CLASSES
      || knownVariableIds.length + incomingVariables.length > ELEMENTOR_MAX_VARIABLES) {
      return settled(fail('quota'));
    }
    // Labels efetivos previstos (ordem nativa: variáveis por chave do snapshot; classes por `order`).
    const variableLabels = before.variables.entries.map(e => e.label);
    const classLabels = [...before.classes.preview.labels];
    const plan: Plan = {
      bundle,
      root: read.out.root,
      before,
      knownClassIds,
      knownVariableIds,
      variables: incomingVariables.map(sourceId => {
        const variable = bundle.globals.global_variables.data[sourceId]!;
        const expectedLabel = elementorUniqueLabel(variable.label, variableLabels);
        variableLabels.push(expectedLabel);
        return { sourceId, label: variable.label, expectedLabel, value: variable.value };
      }),
      classes: incomingClasses.map(sourceId => {
        const label = bundle.globals.global_classes.items[sourceId]!.label;
        const expectedLabel = elementorUniqueLabel(label, classLabels);
        classLabels.push(expectedLabel);
        return { sourceId, label, expectedLabel };
      }),
    };
    if ([...plan.variables, ...plan.classes].some(item => !/^[A-Za-z0-9_-]{1,50}$/.test(item.expectedLabel))) return settled(fail('unsupported', 'label'));

    // ---- process (primeira escrita) ----
    const payloadJson = JSON.stringify({
      content: JSON.stringify([bundle.tree]),
      global_classes: JSON.stringify(bundle.globals.global_classes),
      // Sem variáveis, não há snapshot de variáveis a enviar (como o fluxo nativo com `null`).
      global_variables: incomingVariables.length ? JSON.stringify(bundle.globals.global_variables) : null,
    });
    const writeInput = (stepName: 'process' | 'finalize' | 'import', payload: string): GlobalsPageInput => ({
      postId, step: stepName, expectedRoot: plan.root, knownClassIds, knownVariableIds, payloadJson: payload,
    });
    const processed = await step(tabId, documentId, writeInput('process', payloadJson));
    if (processed.run !== 'ok') return uncertain(processed.run, 'process-result-unknown');
    const pout = processed.out;
    if (!pout.ok) {
      // Depois de DESPACHAR o passo capaz de escrever, a página (forjável) não pode liberar o alvo:
      // mesmo `ran:false` relatado pela MAIN fica `uncertain` (nunca `aborted`).
      if (!pout.ran) return uncertain(PRE_RUN_PAGE_CODES[pout.code] ?? 'uncertain', `page ${pout.code} not-ran-claimed`.slice(0, 80));
      const partial = pout.state ? mapNewResources(plan, pout.state as CheckedState) : null;
      const manifest = partial ? partial.manifest : undefined;
      const code: GlobalsFailure = pout.code === 'process' ? 'process' : pout.code === 'timeout' ? 'timeout' : pout.code === 'navigated' ? 'navigated' : 'uncertain';
      return uncertain(code, pout.state ? `page ${pout.code}`.slice(0, 80) : 'manifest-unavailable', manifest);
    }
    if (pout.step !== 'process') return uncertain('injection');
    const after = pout.state as CheckedState;
    const mapped = mapNewResources(plan, after);
    const manifest = mapped.manifest;
    if (!preexistingPreserved(before, after)) return uncertain('preexisting-changed', undefined, manifest);
    if (pout.process.flattenedClasses > 0 || pout.process.flattenedVariables > 0) return uncertain('flattened', undefined, manifest);
    if ('error' in mapped) return uncertain('readback', mapped.error, manifest);
    // Nenhum ID novo pode ser preexistente; nunca reuso por label (sem match_site).
    if ([...mapped.classMap.values()].some(id => knownClassIds.includes(id)) || [...mapped.variableMap.values()].some(id => knownVariableIds.includes(id))) {
      return uncertain('readback', 'id-reused', manifest);
    }
    const expectedOrder = plan.classes.map(item => mapped.classMap.get(item.sourceId)!);
    if (pout.process.addedClassOrder !== null && canonical(pout.process.addedClassOrder) !== canonical(expectedOrder)) {
      return uncertain('readback', 'added-order', manifest);
    }
    const snapshot = readbackSnapshot(plan, after, mapped);
    if (!snapshot) return uncertain('readback', 'new-definitions', manifest);
    const definitionError = verifyNewDefinitions(plan, snapshot, mapped);
    if (definitionError) return uncertain('readback', definitionError, manifest);
    // Conteúdo devolvido pelo processo: a mesma árvore, só com refs g- remapeadas para as novas.
    let content: unknown;
    try {
      content = JSON.parse(pout.process.contentJson);
    } catch {
      return uncertain('readback', 'content-json', manifest);
    }
    if (!Array.isArray(content) || content.length !== 1) return uncertain('readback', 'content-shape', manifest);
    const reparsed = parseGlobalBundle({ tree: content[0], globals: snapshot });
    if (!reparsed.ok) return uncertain('readback', `content ${reparsed.code}`.slice(0, 80), manifest);
    const expectedTree = mapTree(bundle.tree, mapped.classMap);
    const processedTree = reparsed.bundle.tree;
    if (normalizeTree(processedTree as AtomicElement) !== normalizeTree(expectedTree as AtomicElement)) return uncertain('readback', 'content-refs', manifest);

    const notes = new Set<GlobalsNote>();
    if (after.variables.watermark !== before.variables.watermark) notes.add('variables-watermark-changed');

    // ---- finalize (obrigatório com variáveis): PUT same-value só nas variáveis novas confirmadas ----
    // O gate `finalizeCache:false` com variáveis já foi recusado antes de qualquer escrita.
    let cache: 'finalized' | 'no-variables' = 'no-variables';
    let state = after;
    if (plan.variables.length > 0) {
      const targets = plan.variables.map(item => ({ id: mapped.variableMap.get(item.sourceId)!, label: item.expectedLabel, value: item.value }));
      const finalized = await step(tabId, documentId, writeInput('finalize', JSON.stringify(targets)));
      if (finalized.run !== 'ok') return uncertain(finalized.run, 'finalize-result-unknown', manifest);
      const fout = finalized.out;
      if (!fout.ok) {
        const code: GlobalsFailure = fout.code === 'permission' ? 'permission' : fout.ran ? 'cache-finalize' : PRE_RUN_PAGE_CODES[fout.code] ?? 'exception';
        // Só ecoar o prefixo de IDs novos confirmados; MAIN não pode atribuir um preexistente ou
        // um ID arbitrário à finalização. A lista não inclui PUTs cujo resultado é desconhecido.
        const confirmed = fout.finalized ?? [];
        if (!confirmed.every((id, index) => id === targets[index]?.id)) return uncertain('cache-finalize', 'finalized-set', manifest);
        return uncertain(code, `page ${fout.code}`.slice(0, 80), manifest, confirmed);
      }
      if (fout.step !== 'finalize' || canonical(fout.finalized) !== canonical(targets.map(t => t.id))) return uncertain('cache-finalize', 'finalized-set', manifest);
      state = fout.state as CheckedState;
      if (!preexistingPreserved(before, state)) return uncertain('preexisting-changed', 'after-finalize', manifest);
      const again = mapNewResources(plan, state);
      if ('error' in again || canonical(Object.fromEntries(again.classMap)) !== canonical(Object.fromEntries(mapped.classMap))
        || canonical(Object.fromEntries(again.variableMap)) !== canonical(Object.fromEntries(mapped.variableMap))) {
        return uncertain('readback', 'after-finalize-mapping', manifest);
      }
      const finalSnapshot = readbackSnapshot(plan, state, again);
      if (!finalSnapshot || verifyNewDefinitions(plan, finalSnapshot, again)) return uncertain('readback', 'after-finalize-definitions', manifest);
      // Classes novas não podem mudar com o finalize; metadados das variáveis (updated_at) mudam.
      const classDigests = (s: CheckedState) => s.classes.frontend.ids.map((id, i) => `${id}:${s.classes.frontend.digests[i]}`).join(',');
      if (classDigests(state) !== classDigests(after)) return uncertain('readback', 'classes-changed-by-finalize', manifest);
      cache = 'finalized';
      notes.add('site-css-cache-cleared');
      notes.add('variables-updated-at-changed');
      if (state.variables.watermark !== before.variables.watermark) notes.add('variables-watermark-changed');
    }

    // ---- import da árvore processada na raiz de B135 ----
    const sent = withFreshLocalStyleIds(processedTree as AtomicElement, hex) as unknown as GlobalAtomicElement;
    const imported = await step(tabId, documentId, writeInput('import', JSON.stringify(sent)));
    if (imported.run !== 'ok') return uncertain(imported.run, 'import-result-unknown', manifest);
    const iout = imported.out;
    if (!iout.ok) return uncertain(iout.code === 'no-change' ? 'import' : PRE_RUN_PAGE_CODES[iout.code] ?? 'import', `page ${iout.code}`.slice(0, 80), manifest);
    if (iout.step !== 'import') return uncertain('injection', undefined, manifest);
    const { before: rootBefore, after: rootAfter, index, returned } = iout;
    if (canonical(rootBefore) !== canonical(plan.root) || index !== rootBefore.length || rootAfter.length !== rootBefore.length + 1
      || !rootBefore.every((id, i) => rootAfter[i] === id)) return uncertain('readback', 'root-children', manifest);
    const rootId = rootAfter[index]!;
    if (returned.length !== 1 || returned[0] !== rootId || iout.insertedJson === null) return uncertain('readback', 'returned', manifest);
    let insertedRaw: unknown;
    try {
      insertedRaw = JSON.parse(iout.insertedJson);
    } catch {
      return uncertain('readback', 'inserted-json', manifest);
    }
    const inserted = parseGlobalBundle({ tree: insertedRaw, globals: snapshot });
    if (!inserted.ok) return uncertain('readback', `inserted ${inserted.code}`.slice(0, 80), manifest);
    if (inserted.bundle.tree.id !== rootId) return uncertain('readback', 'root', manifest);
    if (normalizeTree(inserted.bundle.tree as AtomicElement) !== normalizeTree(processedTree as AtomicElement)) return uncertain('readback', 'tree', manifest);
    const newIds = collectIds(inserted.bundle.tree);
    const oldIds = collectIds(bundle.tree);
    const sentIds = collectIds(sent);
    const existing = new Set([...iout.idsBefore, ...oldIds.elements, ...sentIds.elements]);
    if (newIds.elements.some(id => existing.has(id))) return uncertain('readback', 'element-id-reused', manifest);
    const oldStyles = new Set([...iout.stylesBefore, ...oldIds.styles, ...sentIds.styles]);
    if (newIds.styles.some(id => oldStyles.has(id))) return uncertain('readback', 'style-id-not-remapped', manifest);

    // A extensão não salva nem publica: a árvore fica só no editor (documento sujo) até o save
    // explícito do usuário. O autosave nativo do Elementor é independente deste código.
    notes.add('document-unsaved');
    return settled({
      ok: true,
      type: 'import',
      rootId,
      index,
      elementIds: newIds.elements,
      styleIds: newIds.styles,
      classMap: Object.fromEntries(mapped.classMap),
      variableMap: Object.fromEntries(mapped.variableMap),
      manifest,
      cache,
      notes: [...notes],
      replayed: false,
    });
  }

  /**
   * Trava, ledger de requestId e `uncertain` em memória são por ALVO (origem+postId). A guarda que
   * sobrevive a hibernação/recriação do worker é o journal durável: claim `pending` antes do primeiro
   * passo MAIN; `pending`/`uncertain` bloqueiam o alvo em qualquer instância, aba ou recaptura.
   */
  const journalCall = async <T>(call: () => Promise<T>): Promise<T | 'timeout'> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        call().catch(() => 'timeout' as const),
        new Promise<'timeout'>(resolve => { timer = setTimeout(() => resolve('timeout'), deps.journalTimeoutMs ?? DEFAULT_JOURNAL_TIMEOUT_MS); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };

  async function importBundle(tabId: number, documentId: string, postId: number, request: GlobalsRequest, state: DocState): Promise<GlobalsReply> {
    const action = request.action as ImportAction;
    const remembered = state.done.get(request.requestId);
    if (remembered) {
      const fingerprint = await sha(canonical({ postId, action }));
      if (remembered.fingerprint !== fingerprint) return fail('rejected');
      return remembered.reply.ok && remembered.reply.type === 'import' ? { ...remembered.reply, replayed: true } : remembered.reply;
    }
    // Reivindicação SÍNCRONA (antes de qualquer await): um duplo clique concorrente recebe `busy`.
    if (state.pending !== null) return fail('busy');
    if (state.uncertain) return fail('uncertain');
    // Gate fechado: com variáveis, sem invalidação o frontend falhou na prova nativa. Recusar antes
    // de qualquer escrita (e sem consumir a captura).
    const gate = parseGlobalBundle(action.bundle);
    if (gate.ok && gate.counts.variables > 0 && !action.finalizeCache) return fail('cache-gate', 'finalize-required');
    // Sem journal durável não há import (o padrão ausente nunca permite escrita).
    const journal = deps.journal;
    if (!journal) return fail('journal', 'journal-unavailable');
    state.pending = request.requestId;
    let fingerprint: string;
    let reply: GlobalsReply;
    try {
      fingerprint = await sha(canonical({ postId, action }));
      // Revalidação estrita do bundle antes de qualquer MAIN.
      const parsed = parseGlobalBundle(action.bundle);
      if (!parsed.ok) return fail('unsupported', `bundle ${parsed.code}`);
      if (parsed.counts.globalClasses < 1) return fail('unsupported', 'no-global-classes');
      const digest = await sha(canonical(parsed.bundle));
      // Conferir e CONSUMIR sem await entre leitura e remoção, antes de chamar qualquer passo MAIN.
      // Um novo import (outro requestId) exige nova captura; replay do mesmo requestId usa o ledger.
      const source = captures.get(digest);
      // Só bundles capturados por este serviço, na origem declarada. Hibernação apaga o ledger.
      if (!source || source.origin !== action.source.origin || source.postId !== action.source.postId) return fail('source');
      captures.delete(digest);

      // Intenção DURÁVEL antes do primeiro passo MAIN. O operationId é hash de alvo+requestId: um
      // requestId já reivindicado (mesmo após hibernação) nunca dispara nova escrita.
      const operationId = await sha(canonical({ target: JOURNAL_TARGET, requestId: request.requestId }));
      const claim = await journalCall(() => journal.claim(JOURNAL_TARGET, operationId));
      if (claim === 'timeout' || !claim.ok) {
        const reason = claim === 'timeout' ? 'timeout' : claim.reason;
        // Bloqueio durável (ou claim que pode ter comitado depois do prazo): bloquear também a memória.
        if (reason === 'blocked' || reason === 'timeout') state.uncertain = true;
        if (reason === 'blocked') return fail('uncertain', 'journal-blocked');
        if (reason === 'request-used') return fail('rejected', 'request-used');
        return fail('journal', `journal-${reason}`);
      }
      let outcome: { reply: GlobalsReply; uncertain: boolean };
      try {
        outcome = await runImport(tabId, documentId, postId, action, parsed.bundle);
      } catch {
        // Erro interno inesperado depois de possivelmente iniciar escrita: nunca liberar o alvo.
        outcome = { reply: fail('uncertain', 'internal'), uncertain: true };
      }
      reply = outcome.reply;
      // `aborted` só quando a recusa veio antes de qualquer escrita; sucesso só se confirmado.
      const final = outcome.uncertain ? 'uncertain' : reply.ok ? 'complete' : 'aborted';
      const settled = await journalCall(() => journal.settle(JOURNAL_TARGET, operationId, final));
      if (outcome.uncertain) state.uncertain = true;
      if (settled !== true) {
        // O journal segue `pending` (bloqueante). Nunca relatar sucesso nem liberar o alvo.
        state.uncertain = true;
        if (final !== 'uncertain') {
          const manifest = reply.ok && reply.type === 'import' ? reply.manifest : undefined;
          reply = fail('uncertain', 'journal-settle', manifest);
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
    async handle(message: unknown, sender: NativeSender): Promise<GlobalsReply> {
      const who = checkGlobalsSender(sender, deps.extensionId);
      if (!who.ok) return fail(who.reason);
      if (!isWithinGlobalsLimits(message)) return fail('rejected');
      const parsed = globalsRequestSchema.safeParse(message);
      if (!parsed.success) return fail('rejected');
      const request = parsed.data;
      if (request.postId !== who.postId) return fail('rejected');
      // Origem+postId, não aba/documento. Os aliases locais da allowlist representam o mesmo site.
      const targetOrigin = new URL(who.origin);
      targetOrigin.hostname = '127.0.0.1';
      const state = stateFor(`${targetOrigin.origin}:${who.postId}`);
      if (!state) return fail('busy');
      if (request.action.type === 'capture') {
        if (!who.canCapture) return fail('protected-post');
        if (state.pending !== null) return fail('busy');
        if (state.uncertain) return fail('uncertain');
        return capture(who.tabId, who.documentId, who.origin, who.postId);
      }
      if (!who.canImport) return fail('protected-post');
      return importBundle(who.tabId, who.documentId, who.postId, request, state);
    },
  };
}
