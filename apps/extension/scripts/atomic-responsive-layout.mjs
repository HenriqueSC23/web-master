// Assisted responsive regrouping of a flat, absolute desktop Atomic tree (output of
// bridge-atomic-layers.mjs). It is not a universal converter: the operator supplies an explicit
// plan with semantic groups and tablet/mobile adaptations. Mobile/tablet are declared adaptations,
// never a reproduction of an absent design. Output still has to be imported, saved and verified
// in the real editor; status stays "unverified" here.
import { randomBytes } from 'node:crypto';

const BREAKPOINTS = ['tablet', 'mobile'];
const SIZE_PROPS = new Set(['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'inset-block-start', 'inset-inline-start', 'inset-block-end', 'inset-inline-end', 'font-size', 'line-height', 'letter-spacing', 'border-radius']);
const BOX_PROPS = new Set(['padding', 'margin']);
const ENUMS = {
  position: ['static', 'relative', 'absolute'],
  // "none" is deliberately absent: an adaptation must not hide designed content.
  display: ['flex', 'block', 'inline-flex', 'inline-block'],
  'flex-direction': ['row', 'column'],
  'flex-wrap': ['wrap', 'nowrap'],
  'justify-content': ['flex-start', 'center', 'flex-end', 'space-between'],
  'align-items': ['flex-start', 'center', 'flex-end', 'stretch'],
  'align-self': ['flex-start', 'center', 'flex-end', 'stretch'],
  'text-align': ['start', 'center', 'end'],
  // Clipping must not mask a layout failure, so only "visible" is accepted.
  overflow: ['visible'],
  'object-fit': ['cover', 'contain'],
};
const NUMBER_PROPS = new Set(['order', 'z-index']);
const TAGS = new Set(['div', 'header', 'section', 'aside']);
const UNITS = new Set(['px', '%', 'vw', 'vh', 'em', 'rem']);
const DESKTOP_SCALED = new Set(['width', 'height', 'inset-block-start', 'inset-inline-start', 'font-size', 'line-height', 'border-radius']);
const AUTO_HEIGHT_WIDGETS = new Set(['e-heading', 'e-paragraph']);
const FLOORED = ['font-size', 'line-height', 'width', 'height'];
const FLOW_JUSTIFY = new Set(['flex-start', 'space-between']);
const MAX_ELEMENTS = 150;
const MAX_GROUPS = 30;
const MAX_DEPTH = 4;

const fail = message => { throw new Error(message); };
const round = value => Math.round(value * 10000) / 10000;
const str = value => ({ $$type: 'string', value });
const sizeOf = (size, unit) => ({ $$type: 'size', value: { size, unit } });
const auto = () => ({ $$type: 'size', value: { size: '', unit: 'auto' } });
// The only "custom" size this helper emits: max(<finite px>, <finite vw>), built from validated numbers.
// It uses the native custom unit of the installed size control; no free CSS text is accepted.
const fluidFloor = (floorPx, scaledVw) => {
  if (!Number.isFinite(floorPx) || floorPx <= 0 || floorPx > 10000 || !Number.isFinite(scaledVw) || scaledVw <= 0 || scaledVw > 1000) fail('Invalid fluid floor');
  return { $$type: 'size', value: { size: `max(${round(floorPx)}px, ${round(scaledVw)}vw)`, unit: 'custom' } };
};

function parseSize(raw, label) {
  if (raw === 'auto') return { $$type: 'size', value: { size: '', unit: 'auto' } };
  const match = typeof raw === 'string' && /^(-?\d{1,5}(?:\.\d{1,4})?)(px|%|vw|vh|em|rem)$/.exec(raw);
  if (!match || !UNITS.has(match[2]) || Math.abs(Number(match[1])) > 10000) fail(`Invalid size for ${label}`);
  return sizeOf(Number(match[1]), match[2]);
}

function parseBox(raw, label) {
  const parts = typeof raw === 'string' ? raw.trim().split(/\s+/) : [];
  if (parts.length < 1 || parts.length > 4) fail(`Invalid box for ${label}`);
  if (parts.length === 1) return parseSize(parts[0], label);
  const [top, right = top, bottom = top, left = right] = parts.map(part => parseSize(part, label));
  return { $$type: 'dimensions', value: { 'block-start': top, 'inline-end': right, 'block-end': bottom, 'inline-start': left } };
}

/** Compact plan values ("16px", "auto", "flex", 2) -> typed Atomic style props, strictly allowlisted. */
export function toAtomicProps(compact, label = 'variant') {
  if (!compact || typeof compact !== 'object' || Array.isArray(compact)) fail(`Invalid props for ${label}`);
  const props = {};
  for (const [key, raw] of Object.entries(compact)) {
    const where = `${label}.${key}`;
    if (SIZE_PROPS.has(key)) props[key] = parseSize(raw, where);
    else if (BOX_PROPS.has(key)) props[key] = parseBox(raw, where);
    else if (key === 'gap') {
      const parts = typeof raw === 'string' ? raw.trim().split(/\s+/) : [];
      if (parts.length === 1) props.gap = parseSize(parts[0], where);
      else if (parts.length === 2) props.gap = { $$type: 'layout-direction', value: { row: parseSize(parts[0], where), column: parseSize(parts[1], where) } };
      else fail(`Invalid gap for ${where}`);
    } else if (ENUMS[key]) {
      if (!ENUMS[key].includes(raw)) fail(`Unsupported value for ${where}`);
      props[key] = str(raw);
    } else if (NUMBER_PROPS.has(key)) {
      if (!Number.isInteger(raw) || raw < -100 || raw > 1000) fail(`Invalid number for ${where}`);
      props[key] = { $$type: 'number', value: raw };
    } else if (key === 'aspect-ratio') {
      if (typeof raw !== 'string' || !/^\d{1,5}(?:\.\d{1,4})? \/ \d{1,5}(?:\.\d{1,4})?$/.test(raw)) fail(`Invalid aspect ratio for ${where}`);
      props[key] = str(raw);
    } else fail(`Unsupported prop ${where}`);
  }
  return props;
}

function localStyle(node) {
  const styles = Object.values(node.styles ?? {});
  if (styles.length !== 1) fail(`Element ${node.id} must have exactly one local style`);
  const [style] = styles;
  if (style.type !== 'class' || !Array.isArray(style.variants) || style.variants.length !== 1 || style.variants[0].meta?.breakpoint !== 'desktop' || style.variants[0].meta?.state) fail(`Element ${node.id} must have a single desktop variant`);
  return style;
}

function pxOf(props, key, id) {
  const value = props[key]?.value;
  if (props[key]?.$$type !== 'size' || value?.unit !== 'px' || !Number.isFinite(value.size) || Math.abs(value.size) > 10000) fail(`Element ${id} needs px ${key}`);
  return value.size;
}

function validateTree(tree) {
  if (!Array.isArray(tree) || tree.length !== 1) fail('Expected exactly one root');
  const [root] = tree;
  if (root?.elType !== 'e-flexbox' || !Array.isArray(root.elements)) fail('Root must be an e-flexbox');
  if (root.elements.length === 0 || root.elements.length > MAX_ELEMENTS) fail('Invalid number of layers');
  localStyle(root);
  const ids = new Set([root.id]);
  const boxes = new Map();
  for (const node of root.elements) {
    if (typeof node?.id !== 'string' || !/^[a-f0-9]{7,8}$/.test(node.id) || ids.has(node.id)) fail('Invalid or duplicate element id');
    ids.add(node.id);
    if (Array.isArray(node.elements) && node.elements.length) fail(`Layer ${node.id} must be flat`);
    const props = localStyle(node).variants[0].props;
    if (props.position?.value !== 'absolute') fail(`Layer ${node.id} must be absolute`);
    boxes.set(node.id, { x: pxOf(props, 'inset-inline-start', node.id), y: pxOf(props, 'inset-block-start', node.id), w: pxOf(props, 'width', node.id), h: pxOf(props, 'height', node.id) });
  }
  return { root, boxes };
}

/**
 * @param tree   Saved/reopened Elementor tree: one root e-flexbox with flat absolute px layers.
 * @param plan   { designWidth, designHeight, order, groups, elements, root } — see tests.
 * @param idFactory deterministic IDs for tests; random 8-hex IDs otherwise.
 */
export function buildResponsiveLayout(tree, plan, { idFactory = () => randomBytes(4).toString('hex') } = {}) {
  const { root, boxes } = validateTree(tree);
  const { designWidth, designHeight } = plan ?? {};
  if (!Number.isFinite(designWidth) || designWidth < 320 || designWidth > 4000 || !Number.isFinite(designHeight) || designHeight < 100 || designHeight > 4000) fail('Invalid design size');
  const groups = plan.groups ?? {};
  const keys = Object.keys(groups);
  if (keys.length > MAX_GROUPS) fail('Too many groups');
  for (const key of keys) {
    if (!/^[a-z][a-z0-9-]{0,30}$/.test(key) || boxes.has(key)) fail(`Invalid group key ${key}`);
    const group = groups[key];
    if (!Array.isArray(group.members) || !group.members.length) fail(`Group ${key} needs members`);
    if (!TAGS.has(group.tag ?? 'div')) fail(`Unsupported tag for ${key}`);
    if (group.z !== undefined && (!Number.isInteger(group.z) || group.z < 0 || group.z > 1000)) fail(`Invalid z for ${key}`);
    const flow = group.desktopFlow;
    if (flow !== undefined && (!flow || !FLOW_JUSTIFY.has(flow.justify) || !Number.isFinite(flow.gap) || flow.gap < 0 || flow.gap > 400)) fail(`Invalid desktop flow for ${key}`);
    if (group.minWidthPx !== undefined && (!flow || !Number.isFinite(group.minWidthPx) || group.minWidthPx < 1)) fail(`Invalid minWidthPx for ${key}`);
  }
  for (const [id, spec] of Object.entries(plan.elements ?? {})) {
    if (!boxes.has(id)) fail(`Unknown element ${id}`);
    if (spec.minFontPx === undefined) continue;
    // A floor only makes sense below the design size; at the design width max() returns the design value.
    const font = localStyle(root.elements.find(node => node.id === id)).variants[0].props['font-size']?.value;
    if (!Number.isFinite(spec.minFontPx) || spec.minFontPx < 8 || spec.minFontPx > 32 || font?.unit !== 'px' || !(spec.minFontPx < font.size)) fail(`Invalid minFontPx for ${id}`);
  }
  // Text boxes measured in the design tool can be a few px shorter than the real font metrics.
  // A text block starts at its box top either way, so auto height keeps position and removes overflow.
  const autoHeight = new Set(plan.autoHeightWidgets ?? []);
  for (const type of autoHeight) if (!AUTO_HEIGHT_WIDGETS.has(type)) fail(`Auto height not allowed for ${type}`);

  // Every layer and group is placed exactly once; no cycles, bounded depth.
  const placed = new Set();
  const place = (ref, depth, trail) => {
    if (depth > MAX_DEPTH) fail('Groups nested too deeply');
    if (placed.has(ref)) fail(`Reference placed twice: ${ref}`);
    if (!boxes.has(ref) && !groups[ref]) fail(`Unknown reference ${ref}`);
    if (trail.includes(ref)) fail('Group cycle');
    placed.add(ref);
    for (const member of groups[ref]?.members ?? []) place(member, depth + 1, [...trail, ref]);
  };
  if (!Array.isArray(plan.order) || !plan.order.length) fail('Plan needs a root order');
  for (const ref of plan.order) place(ref, 0, []);
  for (const id of boxes.keys()) if (!placed.has(id)) fail(`Layer not placed: ${id}`);
  for (const key of keys) if (!placed.has(key)) fail(`Group not placed: ${key}`);

  const bboxCache = new Map();
  const bbox = ref => {
    if (boxes.has(ref)) return boxes.get(ref);
    if (bboxCache.has(ref)) return bboxCache.get(ref);
    const parts = groups[ref].members.map(bbox);
    const x = Math.min(...parts.map(p => p.x)), y = Math.min(...parts.map(p => p.y));
    const box = { x, y, w: Math.max(...parts.map(p => p.x + p.w)) - x, h: Math.max(...parts.map(p => p.y + p.h)) - y };
    bboxCache.set(ref, box);
    return box;
  };
  const vw = px => sizeOf(round(px / designWidth * 100), 'vw');
  const variantsFrom = (spec, label) => BREAKPOINTS.filter(bp => spec?.[bp]).map(bp => ({ meta: { breakpoint: bp, state: null }, props: toAtomicProps(spec[bp], `${label}.${bp}`), custom_css: null }));
  const merge = (...specs) => Object.fromEntries(BREAKPOINTS.map(bp => [bp, Object.assign({}, ...specs.map(s => s?.[bp] ?? {}))]).filter(([, v]) => Object.keys(v).length));
  const byId = new Map(root.elements.map(node => [node.id, node]));
  const used = new Set([root.id, ...boxes.keys()]);
  const nextId = () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const id = idFactory();
      if (/^[a-f0-9]{8}$/.test(id) && !used.has(id)) { used.add(id); return id; }
    }
    fail('Could not allocate a unique id');
  };

  // Inside a desktop flow group, members are static flex items; their vertical design offset becomes a top margin.
  const flowPlacement = (box, origin) => ({ position: str('static'), margin: { $$type: 'dimensions', value: { 'block-start': vw(box.y - origin.y), 'inline-end': sizeOf(0, 'px'), 'block-end': sizeOf(0, 'px'), 'inline-start': sizeOf(0, 'px') } } });
  const build = (ref, origin, inherited, inFlow = false) => {
    const box = bbox(ref);
    const position = inFlow ? flowPlacement(box, origin) : { 'inset-inline-start': vw(box.x - origin.x), 'inset-block-start': vw(box.y - origin.y) };
    if (boxes.has(ref)) {
      const source = byId.get(ref), style = localStyle(source), desktop = { ...style.variants[0].props }, designPx = {};
      for (const key of DESKTOP_SCALED) {
        const value = desktop[key]?.value;
        if (desktop[key]?.$$type !== 'size' || value?.unit !== 'px') continue;
        // Hairlines keep their px thickness so they do not vanish when the composition scales down.
        if (key === 'height' && value.size <= 4) continue;
        designPx[key] = value.size;
        desktop[key] = vw(value.size);
      }
      if (inFlow) { delete desktop['inset-inline-start']; delete desktop['inset-block-start']; delete desktop['z-index']; }
      Object.assign(desktop, position);
      if (autoHeight.has(source.widgetType)) desktop.height = auto();
      const override = plan.elements?.[ref];
      if (override?.minFontPx !== undefined) {
        const ratio = override.minFontPx / designPx['font-size'];
        for (const key of FLOORED) if (designPx[key] !== undefined && desktop[key]?.value?.unit === 'vw') desktop[key] = fluidFloor(designPx[key] * ratio, desktop[key].value.size);
      }
      if (override?.desktop) Object.assign(desktop, toAtomicProps(override.desktop, `${ref}.desktop`));
      if (desktop.overflow && desktop.overflow.value !== 'visible') delete desktop.overflow;
      const spec = merge(inherited, override);
      return { ...structuredClone(source), styles: { [style.id]: { ...style, variants: [{ ...style.variants[0], props: desktop }, ...variantsFrom(spec, ref)] } } };
    }
    const group = groups[ref], id = nextId(), styleId = `e-${id}-local`;
    const flow = group.desktopFlow;
    const desktop = inFlow
      ? { ...position, width: auto(), height: auto(), padding: sizeOf(0, 'px') }
      : { position: str('absolute'), ...position, width: vw(box.w), height: vw(box.h), padding: sizeOf(0, 'px'), margin: sizeOf(0, 'px') };
    if (group.z !== undefined && !inFlow) desktop['z-index'] = { $$type: 'number', value: group.z };
    if (group.minWidthPx !== undefined && !inFlow) {
      // Floor must not exceed the design width, so max() still equals the design at the design width.
      if (group.minWidthPx > box.w) fail(`minWidthPx above design width for ${ref}`);
      desktop.width = fluidFloor(group.minWidthPx, desktop.width.value.size);
    }
    if (flow) Object.assign(desktop, { display: str('flex'), 'flex-direction': str('row'), 'flex-wrap': str('wrap'), 'justify-content': str(flow.justify), 'align-items': str('flex-start'), gap: vw(flow.gap), height: auto() });
    const elements = group.members.map(member => build(member, box, group.children, Boolean(flow)));
    return { id, elType: 'e-flexbox', isInner: false, version: '0.0', settings: { classes: { $$type: 'classes', value: [styleId] }, ...(group.tag && group.tag !== 'div' ? { tag: str(group.tag) } : {}) }, elements, editor_settings: [], styles: { [styleId]: { id: styleId, label: 'local', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props: desktop, custom_css: null }, ...variantsFrom(merge(inherited, group), ref)] } } };
  };

  const rootStyle = localStyle(root);
  const rootDesktop = { position: str('relative'), width: sizeOf(100, '%'), height: vw(designHeight), padding: sizeOf(0, 'px') };
  if (plan.root?.desktop) Object.assign(rootDesktop, toAtomicProps(plan.root.desktop, 'root.desktop'));
  const content = [{
    ...structuredClone(root),
    elements: plan.order.map(ref => build(ref, { x: 0, y: 0 }, plan.rootChildren)),
    styles: { [rootStyle.id]: { ...rootStyle, variants: [{ ...rootStyle.variants[0], props: rootDesktop }, ...variantsFrom(plan.root, 'root')] } },
  }];
  return {
    content,
    report: {
      status: 'unverified',
      layers: boxes.size,
      groups: keys.length,
      breakpoints: ['desktop', ...BREAKPOINTS],
      notes: [
        'Desktop keeps the design composition and scales it proportionally with the viewport width (vw); declared desktop-flow groups become native flex rows and minFontPx floors stop text and its box from shrinking below the floor.',
        'Tablet/mobile are operator-declared adaptations; the source design has no such frames.',
        'Requires import, native save, reopen and rendered verification before any claim.',
      ],
    },
  };
}
