import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { sanitizeAtomicTree, type SubsetRefusal } from '../native/atomic-subset';

/**
 * Guarda PURA do envelope de snapshots de globals exportado pelo Elementor 4.4.2 em templates:
 * `{ global_classes: { items, order }, global_variables: { data, watermark, version: 1 } }`.
 *
 * Não é parser de árvore/bundle/REST, não executa nada, não fala com runtime/ponte/UI/WordPress.
 * Aceita somente classes globais cujas variantes passam pelo sanitizador Atomic atual
 * (`sanitizeAtomicTree`, usado como oráculo de allowlist sem alteração) e variáveis de COR literais
 * em HEX. Referências `global-color-variable` só em `props.color` e `props.background.value.color`.
 *
 * O "achatamento" (ref → literal) existe apenas dentro da validação, sobre um elemento sintético
 * local; o resultado sempre devolve as referências originais. Validar não autoriza inserir, não
 * comprova compatibilidade com o site de destino nem direito de uso.
 */

/** Limites fixos (mais estreitos que o padrão do contrato). Não há parâmetro para alterá-los. */
export const SNAPSHOT_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 32 * 1024, maxNodes: 4000, maxDepth: 40 });
export const MAX_SNAPSHOT_CLASSES = 10;
export const MAX_SNAPSHOT_VARIABLES = 10;
const MAX_LABEL = 50;
const MAX_ORDER = 10000;

export const COLOR_VARIABLE_TYPE = 'global-color-variable';

export interface ColorVariableRef {
  $$type: typeof COLOR_VARIABLE_TYPE;
  value: string;
}

export interface SnapshotVariant {
  meta: { breakpoint: string; state: string | null };
  props: Record<string, unknown>;
  custom_css: null;
}

export interface SnapshotClass {
  id: string;
  label: string;
  type: 'class';
  variants: SnapshotVariant[];
}

export interface SnapshotVariable {
  label: string;
  value: string;
  type: typeof COLOR_VARIABLE_TYPE;
  order?: number;
  created_at?: string;
  updated_at?: string;
  sync_to_v3?: false;
}

export interface GlobalsSnapshot {
  global_classes: { items: Record<string, SnapshotClass>; order: string[] };
  global_variables: { data: Record<string, SnapshotVariable>; watermark: number; version: 1 };
}

export type SnapshotRefusal =
  | 'limits'
  | 'envelope'
  | 'classes-shape'
  | 'variables-shape'
  | 'too-many-classes'
  | 'too-many-variables'
  | 'class-id'
  | 'class-key-mismatch'
  | 'class-shape'
  | 'class-label'
  | 'class-type'
  | 'order'
  | 'variable-id'
  | 'variable-shape'
  | 'variable-label'
  | 'variable-type'
  | 'variable-value'
  | 'variable-metadata'
  | 'variable-sync'
  | 'duplicate-label'
  | 'variant-shape'
  | 'variable-ref'
  | 'variable-ref-missing'
  | 'variable-ref-location'
  | 'class-style'
  | 'internal';

/** Metadado preservado sem alterar aparência; relatado para o chamador decidir. */
export type SnapshotMetadata = 'order' | 'created_at' | 'updated_at' | 'sync_to_v3';
/** Normalização explícita de forma (nunca de valor visual). */
export type SnapshotNormalization = 'empty-list-as-map:items' | 'empty-list-as-map:data' | 'empty-list-as-map:props' | 'custom-css-null-added';

export type SnapshotResult =
  | {
      ok: true;
      snapshot: GlobalsSnapshot;
      counts: { classes: number; variables: number; variants: number; variableRefs: number };
      /** Quantas referências de classe apontam para cada variável do snapshot. */
      refs: Record<string, number>;
      unusedVariables: string[];
      metadata: SnapshotMetadata[];
      normalized: SnapshotNormalization[];
    }
  | {
      ok: false;
      code: SnapshotRefusal;
      /** Ordinal (não conteúdo) do item recusado, quando aplicável. */
      index?: number;
      /** Código fechado do sanitizador Atomic quando `code === 'class-style'`. */
      styleCode?: SubsetRefusal;
    };

class Refusal extends Error {
  constructor(readonly code: SnapshotRefusal, readonly index?: number, readonly styleCode?: SubsetRefusal) {
    super(code);
  }
}

const CLASS_ID = /^g-[a-z0-9]{1,16}$/;
const VARIABLE_ID = /^e-gv-[a-z0-9]{1,16}$/;
// Identificador CSS seguro no subconjunto nativo: ASCII [A-Za-z0-9_-], sem dígito inicial
// (nem após '-'), sem '--' inicial, sem espaço; caixa preservada.
const LABEL = /^(?!--)(?!-?[0-9])[A-Za-z0-9_-]+$/;
const RESERVED_LABELS = new Set(['initial', 'inherit', 'unset', 'revert', 'revert-layer', 'default', 'none', 'auto', '-']);
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

const SYNTHETIC_ELEMENT_ID = 'wmsnapshot';
const SYNTHETIC_STYLE_ID = 'e-snapshot-1';

type Plain = Record<string, unknown>;

function isPlainObject(value: unknown): value is Plain {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function exactKeys(value: Plain, required: readonly string[], optional: readonly string[] = []): boolean {
  const keys = Object.keys(value);
  return keys.every(k => required.includes(k) || optional.includes(k)) && required.every(k => Object.hasOwn(value, k));
}

/** Mapa nativo; PHP serializa mapa vazio como `[]`, aceito só se vazio e relatado. */
function mapEntries(value: unknown, code: SnapshotRefusal, normalized: Set<SnapshotNormalization>, tag: SnapshotNormalization): Array<[string, unknown]> {
  if (Array.isArray(value)) {
    if (value.length !== 0) throw new Refusal(code);
    normalized.add(tag);
    return [];
  }
  if (!isPlainObject(value)) throw new Refusal(code);
  return Object.entries(value);
}

function validLabel(label: unknown): label is string {
  return typeof label === 'string' && label.length <= MAX_LABEL && LABEL.test(label) && !RESERVED_LABELS.has(label.toLowerCase());
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = TIMESTAMP.exec(value);
  if (!m) return false;
  const [, y, mo, d, h, mi, s] = m.map(Number) as number[];
  return y! >= 2000 && y! <= 2999 && mo! >= 1 && mo! <= 12 && d! >= 1 && d! <= 31 && h! <= 23 && mi! <= 59 && s! <= 59;
}

function rebuildVariable(id: string, raw: unknown, index: number, metadata: Set<SnapshotMetadata>): SnapshotVariable {
  if (!VARIABLE_ID.test(id)) throw new Refusal('variable-id', index);
  if (!isPlainObject(raw)) throw new Refusal('variable-shape', index);
  if (Object.hasOwn(raw, 'sync_to_v3') && raw.sync_to_v3 !== false) throw new Refusal('variable-sync', index);
  // `deleted`, aliases, ids internos etc. ficam fora: qualquer chave extra é recusa.
  if (!exactKeys(raw, ['label', 'value', 'type'], ['order', 'created_at', 'updated_at', 'sync_to_v3'])) throw new Refusal('variable-shape', index);
  if (raw.type !== COLOR_VARIABLE_TYPE) throw new Refusal('variable-type', index);
  if (!validLabel(raw.label)) throw new Refusal('variable-label', index);
  // Somente literal HEX: nada de var(), url(), referência a outra variável, objeto tipado etc.
  if (typeof raw.value !== 'string' || !HEX.test(raw.value)) throw new Refusal('variable-value', index);

  const out: SnapshotVariable = { label: raw.label, value: raw.value, type: COLOR_VARIABLE_TYPE };
  if (Object.hasOwn(raw, 'order')) {
    const order = raw.order;
    if (typeof order !== 'number' || !Number.isSafeInteger(order) || order < 0 || order > MAX_ORDER) throw new Refusal('variable-metadata', index);
    out.order = order;
    metadata.add('order');
  }
  for (const key of ['created_at', 'updated_at'] as const) {
    if (!Object.hasOwn(raw, key)) continue;
    const value = raw[key];
    if (!validTimestamp(value)) throw new Refusal('variable-metadata', index);
    out[key] = value;
    metadata.add(key);
  }
  if (Object.hasOwn(raw, 'sync_to_v3')) {
    out.sync_to_v3 = false;
    metadata.add('sync_to_v3');
  }
  return out;
}

function isRefShape(value: unknown): boolean {
  return isPlainObject(value) && value.$$type === COLOR_VARIABLE_TYPE;
}

/** Qualquer `$$type` de variável global fora dos caminhos permitidos é recusa. */
function containsVariableRef(value: unknown, depth = 0): boolean {
  if (depth > SNAPSHOT_LIMITS.maxDepth) return true;
  if (Array.isArray(value)) return value.some(v => containsVariableRef(v, depth + 1));
  if (!isPlainObject(value)) return false;
  if (typeof value.$$type === 'string' && value.$$type.startsWith('global-')) return true;
  return Object.values(value).some(v => containsVariableRef(v, depth + 1));
}

interface VariantRefs {
  color?: string;
  background?: string;
}

function readRef(value: unknown, variables: Map<string, SnapshotVariable>, index: number): { id: string; literal: { $$type: 'color'; value: string } } {
  if (!isPlainObject(value) || !exactKeys(value, ['$$type', 'value']) || value.$$type !== COLOR_VARIABLE_TYPE) throw new Refusal('variable-ref', index);
  const id = value.value;
  if (typeof id !== 'string' || !VARIABLE_ID.test(id)) throw new Refusal('variable-ref', index);
  const variable = variables.get(id);
  if (!variable) throw new Refusal('variable-ref-missing', index);
  return { id, literal: { $$type: 'color', value: variable.value } };
}

/**
 * Cria cópia rasa da variante substituindo refs (já validadas) por literais SOMENTE nos dois
 * caminhos suportados. O restante segue intacto para o sanitizador recusar o que não conhece.
 */
function substituteRefs(variant: unknown, variables: Map<string, SnapshotVariable>, index: number, normalized: Set<SnapshotNormalization>): { variant: unknown; refs: VariantRefs } {
  if (!isPlainObject(variant)) throw new Refusal('variant-shape', index);
  const refs: VariantRefs = {};
  const props = variant.props;
  let entries: Array<[string, unknown]>;
  if (Array.isArray(props) && props.length === 0) {
    normalized.add('empty-list-as-map:props');
    entries = [];
  } else if (isPlainObject(props)) {
    entries = Object.entries(props);
  } else {
    throw new Refusal('variant-shape', index);
  }
  if (!Object.hasOwn(variant, 'custom_css')) normalized.add('custom-css-null-added');

  const nextProps: Plain = {};
  for (const [name, value] of entries) {
    if (name === 'color' && isRefShape(value)) {
      const { id, literal } = readRef(value, variables, index);
      refs.color = id;
      nextProps[name] = literal;
      continue;
    }
    if (name === 'background' && isPlainObject(value) && isPlainObject(value.value) && isRefShape(value.value.color)) {
      const { id, literal } = readRef(value.value.color, variables, index);
      refs.background = id;
      // Cópia nova do wrapper; chaves extras continuam para o sanitizador recusar.
      nextProps[name] = { ...value, value: { ...value.value, color: literal } };
      continue;
    }
    if (containsVariableRef(value)) throw new Refusal('variable-ref-location', index);
    nextProps[name] = value;
  }
  // Ref escondida em meta/custom_css/chaves desconhecidas também é recusada antes do sanitizador.
  for (const [key, value] of Object.entries(variant)) {
    if (key !== 'props' && containsVariableRef(value)) throw new Refusal('variable-ref-location', index);
  }
  return { variant: { ...variant, props: nextProps }, refs };
}

function restoreRefs(variant: SnapshotVariant, refs: VariantRefs, variables: Map<string, SnapshotVariable>, index: number): SnapshotVariant {
  const props: Plain = { ...variant.props };
  const expectLiteral = (value: unknown, id: string) => {
    const variable = variables.get(id)!;
    if (!isPlainObject(value) || value.$$type !== 'color' || value.value !== variable.value) throw new Refusal('internal', index);
  };
  if (refs.color !== undefined) {
    expectLiteral(props.color, refs.color);
    props.color = { $$type: COLOR_VARIABLE_TYPE, value: refs.color } satisfies ColorVariableRef;
  }
  if (refs.background !== undefined) {
    const background = props.background as { value?: { color?: unknown } } | undefined;
    expectLiteral(background?.value?.color, refs.background);
    props.background = { $$type: 'background', value: { color: { $$type: COLOR_VARIABLE_TYPE, value: refs.background } satisfies ColorVariableRef } };
  }
  return { meta: { breakpoint: variant.meta.breakpoint, state: variant.meta.state }, props, custom_css: null };
}

function rebuildClass(
  id: string,
  raw: unknown,
  index: number,
  variables: Map<string, SnapshotVariable>,
  refCounts: Map<string, number>,
  normalized: Set<SnapshotNormalization>,
): SnapshotClass {
  if (!CLASS_ID.test(id)) throw new Refusal('class-id', index);
  if (!isPlainObject(raw) || !exactKeys(raw, ['id', 'label', 'type', 'variants'])) throw new Refusal('class-shape', index);
  if (raw.id !== id) throw new Refusal('class-key-mismatch', index);
  if (raw.type !== 'class') throw new Refusal('class-type', index);
  if (!validLabel(raw.label)) throw new Refusal('class-label', index);
  if (!Array.isArray(raw.variants)) throw new Refusal('variant-shape', index);

  const substituted = raw.variants.map(v => substituteRefs(v, variables, index, normalized));
  const synthetic = {
    id: SYNTHETIC_ELEMENT_ID,
    elType: 'e-div-block',
    settings: { classes: { $$type: 'classes', value: [SYNTHETIC_STYLE_ID] } },
    styles: {
      [SYNTHETIC_STYLE_ID]: { id: SYNTHETIC_STYLE_ID, label: 'local', type: 'class', variants: substituted.map(s => s.variant) },
    },
    elements: [],
  };
  const checked = sanitizeAtomicTree(synthetic);
  if (!checked.ok) throw new Refusal('class-style', index, checked.code);
  const style = checked.tree.styles[SYNTHETIC_STYLE_ID];
  if (!style || style.variants.length !== substituted.length) throw new Refusal('internal', index);

  const variants = style.variants.map((variant, i) => {
    const refs = substituted[i]!.refs;
    for (const ref of [refs.color, refs.background]) if (ref !== undefined) refCounts.set(ref, (refCounts.get(ref) ?? 0) + 1);
    return restoreRefs(variant, refs, variables, index);
  });
  return { id, label: raw.label, type: 'class', variants };
}

function assertUniqueLabels(labels: string[]): void {
  // Colisão por caixa também é recusa: o destino pode comparar labels sem distinguir caixa.
  const seen = new Set<string>();
  labels.forEach((label, index) => {
    const key = label.toLowerCase();
    if (seen.has(key)) throw new Refusal('duplicate-label', index);
    seen.add(key);
  });
}

function parse(input: unknown): Extract<SnapshotResult, { ok: true }> {
  const metadata = new Set<SnapshotMetadata>();
  const normalized = new Set<SnapshotNormalization>();

  if (!isPlainObject(input) || !exactKeys(input, ['global_classes', 'global_variables'])) throw new Refusal('envelope');
  const rawClasses = input.global_classes;
  const rawVariables = input.global_variables;
  if (!isPlainObject(rawClasses) || !exactKeys(rawClasses, ['items', 'order'])) throw new Refusal('classes-shape');
  if (!isPlainObject(rawVariables) || !exactKeys(rawVariables, ['data', 'watermark', 'version'])) throw new Refusal('variables-shape');
  if (rawVariables.version !== 1) throw new Refusal('variables-shape');
  const watermark = rawVariables.watermark;
  if (typeof watermark !== 'number' || !Number.isSafeInteger(watermark) || watermark < 0) throw new Refusal('variables-shape');

  // Variáveis primeiro: classes só podem referenciar variáveis já validadas deste snapshot.
  const variableEntries = mapEntries(rawVariables.data, 'variables-shape', normalized, 'empty-list-as-map:data');
  if (variableEntries.length > MAX_SNAPSHOT_VARIABLES) throw new Refusal('too-many-variables');
  const variables = new Map<string, SnapshotVariable>();
  variableEntries.forEach(([id, raw], index) => variables.set(id, rebuildVariable(id, raw, index, metadata)));
  assertUniqueLabels([...variables.values()].map(v => v.label));

  const classEntries = mapEntries(rawClasses.items, 'classes-shape', normalized, 'empty-list-as-map:items');
  if (classEntries.length > MAX_SNAPSHOT_CLASSES) throw new Refusal('too-many-classes');
  const order = rawClasses.order;
  if (!Array.isArray(order) || order.length !== classEntries.length) throw new Refusal('order');
  const itemIds = new Set(classEntries.map(([id]) => id));
  const orderSeen = new Set<string>();
  for (const id of order) {
    if (typeof id !== 'string' || !itemIds.has(id) || orderSeen.has(id)) throw new Refusal('order');
    orderSeen.add(id);
  }

  const refCounts = new Map<string, number>();
  const classes = new Map<string, SnapshotClass>();
  classEntries.forEach(([id, raw], index) => classes.set(id, rebuildClass(id, raw, index, variables, refCounts, normalized)));
  assertUniqueLabels([...classes.values()].map(c => c.label));

  const items: Record<string, SnapshotClass> = {};
  for (const id of order as string[]) items[id] = classes.get(id)!;
  const data: Record<string, SnapshotVariable> = {};
  for (const [id, variable] of variables) data[id] = variable;
  const refs: Record<string, number> = {};
  for (const [id, n] of refCounts) refs[id] = n;

  let variants = 0;
  for (const c of classes.values()) variants += c.variants.length;
  let variableRefs = 0;
  for (const n of refCounts.values()) variableRefs += n;

  return {
    ok: true,
    snapshot: {
      global_classes: { items, order: [...(order as string[])] },
      global_variables: { data, watermark, version: 1 },
    },
    counts: { classes: classes.size, variables: variables.size, variants, variableRefs },
    refs,
    unusedVariables: [...variables.keys()].filter(id => !refCounts.has(id)),
    metadata: [...metadata].sort(),
    normalized: [...normalized].sort(),
  };
}

/**
 * Valida e reconstrói campo a campo o envelope de snapshots. Nunca lança, nunca altera o input e
 * nunca ecoa conteúdo do input nos erros.
 */
export function parseGlobalsSnapshot(input: unknown): SnapshotResult {
  try {
    // Antes de qualquer acesso: recusa getters, ciclos, protótipos, funções, excesso de tamanho.
    assertBoundedJsonValue(input, SNAPSHOT_LIMITS);
  } catch {
    return { ok: false, code: 'limits' };
  }
  try {
    return parse(input);
  } catch (error) {
    if (error instanceof Refusal) {
      const out: SnapshotResult = { ok: false, code: error.code };
      if (error.index !== undefined) out.index = error.index;
      if (error.styleCode !== undefined) out.styleCode = error.styleCode;
      return out;
    }
    return { ok: false, code: 'internal' };
  }
}
