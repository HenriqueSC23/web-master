import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';

/**
 * Subconjunto Atomic aceito pela PoC para inserir/capturar/reinserir.
 *
 * Reconstrói cada objeto campo a campo a partir de uma allowlist (tipos de elemento, settings por
 * tipo, `$$type`, props de estilo e enums). Qualquer coisa fora dela é RECUSA com código fechado;
 * não há "limpeza" genérica que finja tornar seguro um conteúdo sem suporte. As únicas chaves
 * descartadas sem recusa são estado do editor (`editSettings`, `defaultEditSettings`) e o cache
 * HTML de render (`htmlCache`), que o próprio Elementor remove no `toJSON` padrão; isso é relatado.
 *
 * Fora do subconjunto (recusado): mídia (`e-image` etc.), links, atributos, interações, classes
 * globais/variáveis, fontes (`font-family`), `custom_css`, unidade `custom`, outros widgets.
 */

export const SUBSET_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 64 * 1024, maxNodes: 4000, maxDepth: 40 });
export const MAX_ELEMENTS = 40;
export const MAX_ELEMENT_DEPTH = 6;
const MAX_TEXT = 1000;
const MAX_VARIANTS = 6;
const MAX_CLASSES = 4;

export type ContainerType = 'e-flexbox' | 'e-div-block';
export type WidgetType = 'e-heading' | 'e-paragraph' | 'e-button';
export const CONTAINER_TYPES: readonly ContainerType[] = ['e-flexbox', 'e-div-block'];
export const WIDGET_TYPES: readonly WidgetType[] = ['e-heading', 'e-paragraph', 'e-button'];

export interface LocalStyle {
  id: string;
  label: 'local';
  type: 'class';
  variants: Array<{ meta: { breakpoint: string; state: string | null }; props: Record<string, unknown>; custom_css: null }>;
}

export interface AtomicElement {
  id: string;
  elType: ContainerType | 'widget';
  widgetType?: WidgetType;
  settings: Record<string, unknown>;
  styles: Record<string, LocalStyle>;
  elements: AtomicElement[];
}

export type SubsetRefusal =
  | 'limits'
  | 'not-object'
  | 'too-many-elements'
  | 'too-deep'
  | 'element-key'
  | 'element-id'
  | 'el-type'
  | 'widget-type'
  | 'element-flag'
  | 'interactions'
  | 'editor-settings'
  | 'setting-key'
  | 'setting-value'
  | 'text-content'
  | 'classes'
  | 'class-reference'
  | 'style-key'
  | 'style-shape'
  | 'style-variant'
  | 'style-prop'
  | 'style-value'
  | 'custom-css'
  | 'font-reference'
  | 'children';

export type SubsetResult =
  | { ok: true; tree: AtomicElement; elementCount: number; types: string[]; omitted: string[] }
  | { ok: false; code: SubsetRefusal; path: string };

class Refusal extends Error {
  constructor(readonly code: SubsetRefusal, readonly path: string) {
    super(code);
  }
}

const ELEMENT_ID = /^[a-z0-9]{1,16}$/;
const STYLE_ID = /^e-[a-z0-9]{1,16}-[a-z0-9]{1,16}$/;
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_KEY = /^[A-Za-z0-9_$-]{1,40}$/;
const UNITS = new Set(['px', 'em', 'rem', '%', 'vw', 'vh']);
const BREAKPOINTS = new Set(['desktop', 'tablet', 'mobile']);
const STATES = new Set(['hover', 'focus', 'active']);

const ELEMENT_KEYS = new Set(['id', 'elType', 'widgetType', 'settings', 'styles', 'elements', 'isInner', 'isLocked', 'interactions', 'editor_settings']);
const IGNORED_ELEMENT_KEYS = new Set(['editSettings', 'defaultEditSettings', 'htmlCache']);

const ENUM_PROPS: Record<string, ReadonlySet<string>> = {
  display: new Set(['flex', 'block', 'inline-block', 'inline-flex']),
  'flex-direction': new Set(['row', 'column', 'row-reverse', 'column-reverse']),
  'flex-wrap': new Set(['nowrap', 'wrap']),
  'align-items': new Set(['flex-start', 'center', 'flex-end', 'stretch', 'start', 'end']),
  'justify-content': new Set(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly', 'start', 'end']),
  'text-align': new Set(['start', 'center', 'end', 'left', 'right', 'justify']),
  'font-weight': new Set(['100', '200', '300', '400', '500', '600', '700', '800', '900', 'normal', 'bold']),
  'font-style': new Set(['normal', 'italic']),
};
const SIZE_PROPS = new Set([
  'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'font-size', 'line-height',
  'letter-spacing', 'gap', 'border-radius', 'padding', 'margin',
]);
const CONTAINER_TAGS = new Set(['div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav']);
const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/** Texto `escaped-html` limitado a texto simples com quebras `<br>`; nenhum outro markup. */
export function isPlainTextWithBreaks(value: string): boolean {
  if (value.length === 0 || value.length > MAX_TEXT) return false;
  // Subset de texto: entidades que possam representar markup ficam fora até prova de render.
  // '&' comum e '&amp;' continuam aceitos; não alegamos sanitização universal de HTML.
  if (/&(?:amp;)*(?:lt|gt|#)/i.test(value)) return false;
  if (/[\u0080-\u009f\u202a-\u202e\u2066-\u2069]/.test(value)) return false;
  const withoutBreaks = value.replace(/<br\s*\/?>/g, '\n');
  if (/[<>]/.test(withoutBreaks)) return false;
  // Controle exceto \n e \t; não confundir com conteúdo de página.
  return !/[\u0000-\u0008\u000B-\u001F\u007F]/.test(withoutBreaks);
}

function safeKey(key: string): string {
  return SAFE_KEY.test(key) ? key : '?';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.every(k => allowed.includes(k)) && allowed.every(k => Object.hasOwn(value, k));
}

function typed(value: unknown, type: string, path: string, code: SubsetRefusal = 'setting-value'): unknown {
  if (!isPlainObject(value) || !exactKeys(value, ['$$type', 'value']) || value.$$type !== type) throw new Refusal(code, path);
  return value.value;
}

function sizeValue(value: unknown, path: string): { $$type: 'size'; value: { size: number; unit: string } } {
  const inner = typed(value, 'size', path, 'style-value');
  if (!isPlainObject(inner) || !exactKeys(inner, ['size', 'unit'])) throw new Refusal('style-value', path);
  const { size, unit } = inner;
  if (typeof size !== 'number' || !Number.isFinite(size) || size < -10000 || size > 10000) throw new Refusal('style-value', path);
  if (typeof unit !== 'string' || !UNITS.has(unit)) throw new Refusal('style-value', path);
  return { $$type: 'size', value: { size, unit } };
}

function colorValue(value: unknown, path: string): { $$type: 'color'; value: string } {
  const inner = typed(value, 'color', path, 'style-value');
  if (typeof inner !== 'string' || !HEX.test(inner)) throw new Refusal('style-value', path);
  return { $$type: 'color', value: inner };
}

function styleProp(name: string, value: unknown, path: string): unknown {
  if (name === 'font-family') throw new Refusal('font-reference', path);
  if (SIZE_PROPS.has(name)) {
    const parsed = sizeValue(value, path);
    if (parsed.value.size < 0 && name !== 'margin' && name !== 'letter-spacing') throw new Refusal('style-value', path);
    return parsed;
  }
  if (name === 'color') return colorValue(value, path);
  if (name === 'background') {
    const inner = typed(value, 'background', path, 'style-value');
    if (!isPlainObject(inner) || !exactKeys(inner, ['color'])) throw new Refusal('style-value', path);
    return { $$type: 'background', value: { color: colorValue(inner.color, `${path}.color`) } };
  }
  const allowed = Object.hasOwn(ENUM_PROPS, name) ? ENUM_PROPS[name] : undefined;
  if (allowed) {
    const inner = typed(value, 'string', path, 'style-value');
    if (typeof inner !== 'string' || !allowed.has(inner)) throw new Refusal('style-value', path);
    return { $$type: 'string', value: inner };
  }
  throw new Refusal('style-prop', path);
}

function localStyle(key: string, value: unknown, path: string): LocalStyle {
  if (!STYLE_ID.test(key)) throw new Refusal('style-key', path);
  if (!isPlainObject(value) || !exactKeys(value, ['id', 'label', 'type', 'variants'])) throw new Refusal('style-shape', path);
  if (value.id !== key || value.label !== 'local' || value.type !== 'class') throw new Refusal('style-shape', path);
  const variants = value.variants;
  if (!Array.isArray(variants) || variants.length === 0 || variants.length > MAX_VARIANTS) throw new Refusal('style-variant', path);
  const seen = new Set<string>();
  const rebuilt = variants.map((variant, index) => {
    const vpath = `${path}.variants[${index}]`;
    if (!isPlainObject(variant)) throw new Refusal('style-variant', vpath);
    const keys = Object.keys(variant);
    if (!keys.every(k => k === 'meta' || k === 'props' || k === 'custom_css') || !('meta' in variant) || !('props' in variant)) {
      throw new Refusal('style-variant', vpath);
    }
    if ('custom_css' in variant && variant.custom_css !== null) throw new Refusal('custom-css', vpath);
    const meta = variant.meta;
    if (!isPlainObject(meta) || !exactKeys(meta, ['breakpoint', 'state'])) throw new Refusal('style-variant', vpath);
    if (typeof meta.breakpoint !== 'string' || !BREAKPOINTS.has(meta.breakpoint)) throw new Refusal('style-variant', vpath);
    if (meta.state !== null && (typeof meta.state !== 'string' || !STATES.has(meta.state))) throw new Refusal('style-variant', vpath);
    const metaKey = `${meta.breakpoint}|${meta.state}`;
    if (seen.has(metaKey)) throw new Refusal('style-variant', vpath);
    seen.add(metaKey);
    const props = variant.props;
    // Elementor/PHP serializa mapa vazio como lista vazia.
    const entries = Array.isArray(props) && props.length === 0 ? [] : isPlainObject(props) ? Object.entries(props) : null;
    if (!entries) throw new Refusal('style-variant', vpath);
    const rebuiltProps: Record<string, unknown> = {};
    for (const [name, prop] of entries) rebuiltProps[name] = styleProp(name, prop, `${vpath}.props.${safeKey(name)}`);
    return { meta: { breakpoint: meta.breakpoint, state: meta.state as string | null }, props: rebuiltProps, custom_css: null as null };
  });
  return { id: key, label: 'local', type: 'class', variants: rebuilt };
}

function textSetting(value: unknown, path: string) {
  const inner = typed(value, 'escaped-html', path);
  if (typeof inner !== 'string' || !isPlainTextWithBreaks(inner)) throw new Refusal('text-content', path);
  return { $$type: 'escaped-html', value: inner };
}

function tagSetting(value: unknown, allowed: ReadonlySet<string>, path: string) {
  const inner = typed(value, 'string', path);
  if (typeof inner !== 'string' || !allowed.has(inner)) throw new Refusal('setting-value', path);
  return { $$type: 'string', value: inner };
}

const SETTINGS_BY_TYPE: Record<ContainerType | WidgetType, readonly string[]> = {
  'e-flexbox': ['classes', 'tag'],
  'e-div-block': ['classes', 'tag'],
  'e-heading': ['classes', 'tag', 'title'],
  'e-paragraph': ['classes', 'paragraph'],
  'e-button': ['classes', 'text'],
};

function rebuildElement(input: unknown, path: string, depth: number, counter: { n: number }, omitted: Set<string>): AtomicElement {
  if (!isPlainObject(input)) throw new Refusal('not-object', path);
  counter.n += 1;
  if (counter.n > MAX_ELEMENTS) throw new Refusal('too-many-elements', path);
  if (depth > MAX_ELEMENT_DEPTH) throw new Refusal('too-deep', path);

  for (const key of Object.keys(input)) {
    if (IGNORED_ELEMENT_KEYS.has(key)) {
      omitted.add(key);
      continue;
    }
    if (!ELEMENT_KEYS.has(key)) throw new Refusal('element-key', `${path}.${safeKey(key)}`);
  }
  const { id, elType, widgetType } = input;
  if (typeof id !== 'string' || !ELEMENT_ID.test(id)) throw new Refusal('element-id', path);
  if ('isInner' in input && input.isInner !== false) throw new Refusal('element-flag', `${path}.isInner`);
  if ('isLocked' in input && input.isLocked !== false) throw new Refusal('element-flag', `${path}.isLocked`);
  // Vazio como lista (readback do PHP) ou objeto (modelo em sessão, 4.4.2). Interação real: recusa.
  if ('interactions' in input) {
    const it = input.interactions;
    const empty = (Array.isArray(it) && it.length === 0) || (isPlainObject(it) && Object.keys(it).length === 0);
    if (!empty) throw new Refusal('interactions', `${path}.interactions`);
  }
  if ('editor_settings' in input) {
    const es = input.editor_settings;
    const empty = (Array.isArray(es) && es.length === 0) || (isPlainObject(es) && Object.keys(es).length === 0);
    if (!empty) throw new Refusal('editor-settings', `${path}.editor_settings`);
  }

  let kind: ContainerType | WidgetType;
  if (elType === 'widget') {
    if (typeof widgetType !== 'string' || !(WIDGET_TYPES as readonly string[]).includes(widgetType)) throw new Refusal('widget-type', path);
    kind = widgetType as WidgetType;
  } else {
    if (typeof elType !== 'string' || !(CONTAINER_TYPES as readonly string[]).includes(elType)) throw new Refusal('el-type', path);
    if (widgetType !== undefined) throw new Refusal('widget-type', path);
    kind = elType as ContainerType;
  }

  // Estilos primeiro: classes só podem apontar para estilos locais deste elemento.
  const rawStyles = input.styles ?? {};
  const styleEntries = Array.isArray(rawStyles) && rawStyles.length === 0 ? [] : isPlainObject(rawStyles) ? Object.entries(rawStyles) : null;
  if (!styleEntries) throw new Refusal('style-shape', `${path}.styles`);
  const styles: Record<string, LocalStyle> = Object.create(null);
  for (const [key, style] of styleEntries) styles[key] = localStyle(key, style, `${path}.styles.${safeKey(key)}`);

  const rawSettings = input.settings ?? {};
  const settingEntries = Array.isArray(rawSettings) && rawSettings.length === 0 ? [] : isPlainObject(rawSettings) ? Object.entries(rawSettings) : null;
  if (!settingEntries) throw new Refusal('setting-key', `${path}.settings`);
  const allowed = SETTINGS_BY_TYPE[kind];
  const settings: Record<string, unknown> = {};
  for (const [key, value] of settingEntries) {
    const spath = `${path}.settings.${safeKey(key)}`;
    // A clonagem nativa zera o ID HTML (`_element_id: ''`). Vazio é descartado; valor real duplicaria
    // o atributo id a cada reinserção e é recusado.
    if (key === '_element_id') {
      if (value !== '') throw new Refusal('setting-value', spath);
      omitted.add('_element_id');
      continue;
    }
    if (kind === 'e-button' && key === 'link') {
      const empty = isPlainObject(value) && exactKeys(value, ['$$type', 'value']) && value.$$type === 'link' &&
        isPlainObject(value.value) && exactKeys(value.value, ['isTargetBlank']) && value.value.isTargetBlank === null;
      if (!empty) throw new Refusal('setting-value', spath);
      omitted.add('empty-link');
      continue;
    }
    if (!allowed.includes(key)) throw new Refusal('setting-key', spath);
    if (key === 'classes') {
      const list = typed(value, 'classes', spath, 'classes');
      if (!Array.isArray(list) || list.length > MAX_CLASSES || new Set(list).size !== list.length) throw new Refusal('classes', spath);
      for (const ref of list) {
        // Global (g-…), variável ou classe de outro elemento: referência sem suporte → recusa.
        if (typeof ref !== 'string' || !STYLE_ID.test(ref) || !Object.hasOwn(styles, ref)) throw new Refusal('class-reference', spath);
      }
      settings.classes = { $$type: 'classes', value: [...list] };
    } else if (key === 'tag') {
      settings.tag = tagSetting(value, kind === 'e-heading' ? HEADING_TAGS : CONTAINER_TAGS, spath);
    } else {
      settings[key] = textSetting(value, spath);
    }
  }
  const referenced = new Set((settings.classes as { value: string[] } | undefined)?.value ?? []);
  for (const key of Object.keys(styles)) if (!referenced.has(key)) throw new Refusal('class-reference', `${path}.styles.${safeKey(key)}`);

  const rawChildren = input.elements ?? [];
  if (!Array.isArray(rawChildren)) throw new Refusal('children', `${path}.elements`);
  if (kind !== 'e-flexbox' && kind !== 'e-div-block' && rawChildren.length > 0) throw new Refusal('children', `${path}.elements`);
  const elements = rawChildren.map((child, index) => rebuildElement(child, `${path}.elements[${index}]`, depth + 1, counter, omitted));

  const element: AtomicElement = { id, elType: elType as AtomicElement['elType'], settings, styles, elements };
  if (elType === 'widget') element.widgetType = kind as WidgetType;
  return element;
}

function typesOf(element: AtomicElement, out: string[] = []): string[] {
  out.push(element.widgetType ?? element.elType);
  for (const child of element.elements) typesOf(child, out);
  return out;
}

/** Valida limites ANTES de percorrer e reconstrói a árvore. Nunca lança. */
export function sanitizeAtomicTree(input: unknown): SubsetResult {
  try {
    assertBoundedJsonValue(input, SUBSET_LIMITS);
  } catch {
    return { ok: false, code: 'limits', path: '$' };
  }
  try {
    const omitted = new Set<string>();
    const counter = { n: 0 };
    const tree = rebuildElement(input, '$', 1, counter, omitted);
    const ids = new Set<string>();
    const styleIds = new Set<string>();
    const walk = (e: AtomicElement) => {
      if (ids.has(e.id)) throw new Refusal('element-id', '$');
      ids.add(e.id);
      for (const key of Object.keys(e.styles)) {
        if (styleIds.has(key)) throw new Refusal('style-key', '$');
        styleIds.add(key);
      }
      e.elements.forEach(walk);
    };
    walk(tree);
    if (tree.elType === 'widget') throw new Refusal('el-type', '$');
    return { ok: true, tree, elementCount: counter.n, types: typesOf(tree), omitted: [...omitted].sort() };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, code: error.code, path: error.path };
    return { ok: false, code: 'not-object', path: '$' };
  }
}

export function elementIds(tree: AtomicElement): string[] {
  const out: string[] = [];
  const walk = (e: AtomicElement) => {
    out.push(e.id);
    e.elements.forEach(walk);
  };
  walk(tree);
  return out;
}

export function styleIds(tree: AtomicElement): string[] {
  const out: string[] = [];
  const walk = (e: AtomicElement) => {
    out.push(...Object.keys(e.styles));
    e.elements.forEach(walk);
  };
  walk(tree);
  return out;
}

/**
 * Cópia com IDs de estilo locais aleatórios por operação (`classes` traduzidas pelo mesmo mapa).
 *
 * Motivo observado no editor 4.4.2: o histórico registra o modelo criado ANTES do hook Atomic que
 * remapeia estilos; um redo restaura esses IDs. Se o payload trouxesse os IDs fixos da fixture,
 * redos de inserções diferentes compartilhariam classes locais. Com IDs novos por operação, até o
 * modelo pré-hook é único. Não são IDs fixos entre sites: são gerados a cada inserção.
 */
export function withFreshLocalStyleIds(tree: AtomicElement, randomHex: (length: number) => string): AtomicElement {
  const walk = (e: AtomicElement): AtomicElement => {
    const map = new Map<string, string>();
    for (const key of Object.keys(e.styles)) {
      let fresh = `e-${randomHex(7)}-${randomHex(7)}`;
      while (map.has(fresh) || !STYLE_ID.test(fresh)) fresh = `e-${randomHex(7)}-${randomHex(7)}`;
      map.set(key, fresh);
    }
    const styles = Object.fromEntries(Object.entries(e.styles).map(([key, style]) => [map.get(key)!, { ...style, id: map.get(key)! }]));
    const settings = { ...e.settings };
    const classes = settings.classes as { $$type: 'classes'; value: string[] } | undefined;
    if (classes) settings.classes = { $$type: 'classes', value: classes.value.map(c => map.get(c) ?? c) };
    const out: AtomicElement = { id: e.id, elType: e.elType, settings, styles, elements: e.elements.map(walk) };
    if (e.widgetType) out.widgetType = e.widgetType;
    return out;
  };
  return walk(tree);
}

export function randomHex(length: number): string {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').slice(0, length);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value as object).sort().map(k => [k, canonical((value as Record<string, unknown>)[k])]));
  }
  return value;
}

/**
 * Forma comparável independente de IDs: elementos viram E<n> em pré-ordem e estilos S<n>.<k>,
 * com as referências de `classes` traduzidas pelo mesmo mapa. Ordem de chaves canônica.
 */
export function normalizeTree(tree: AtomicElement): string {
  let n = 0;
  const walk = (e: AtomicElement): unknown => {
    const index = n++;
    const map = new Map<string, string>();
    Object.keys(e.styles).forEach((key, k) => map.set(key, `S${index}.${k}`));
    const styles = Object.fromEntries(Object.entries(e.styles).map(([key, s]) => [map.get(key)!, { ...s, id: map.get(key)! }]));
    const settings = { ...e.settings };
    const classes = settings.classes as { $$type: string; value: string[] } | undefined;
    if (classes) settings.classes = { $$type: 'classes', value: classes.value.map(c => map.get(c) ?? c) };
    return { id: `E${index}`, elType: e.elType, widgetType: e.widgetType ?? null, settings, styles, elements: e.elements.map(walk) };
  };
  return JSON.stringify(canonical(walk(tree)));
}
