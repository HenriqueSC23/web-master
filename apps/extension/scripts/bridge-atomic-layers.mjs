// Assisted desktop experiment, not a universal converter. Input/assets stay private.
import { randomBytes } from 'node:crypto';
const str = value => ({ $$type: 'string', value });
const px = size => ({ $$type: 'size', value: { size, unit: 'px' } });
const fail = message => { throw new Error(message); };
// Every numeric style that reaches an emitted prop is finite and bounded; strings, NaN and Infinity are refused.
const num = (value, label, min, max) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fail(`Invalid ${label}`));
const FONT_WEIGHTS = new Set(['100', '200', '300', '400', '500', '600', '700', '800', '900']);
const fontWeight = value => {
  const weight = typeof value === 'number' ? String(value) : value;
  if (!FONT_WEIGHTS.has(weight)) fail('Invalid font weight');
  return str(weight);
};
const visiblePaints = paints => (paints ?? []).filter(paint => paint && paint.visible !== false);
/** Hex color with the paint opacity folded into the alpha channel. */
const color = (value, opacity = 1) => {
  if (typeof value !== 'string' || !/^#[a-f\d]{6}(?:[a-f\d]{2})?$/i.test(value)) fail('Unsupported color');
  num(opacity, 'paint opacity', 0, 1);
  if (opacity === 1) return { $$type: 'color', value };
  const alpha = Math.round((value.length === 9 ? parseInt(value.slice(7), 16) : 255) * opacity);
  return { $$type: 'color', value: value.slice(0, 7) + alpha.toString(16).padStart(2, '0') };
};
const paintColor = paint => color(paint.color, paint.opacity ?? 1);
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/\r\n|[\n\r\u2028\u2029]/g, '<br>');
const VECTOR_TYPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON']);

/**
 * media maps node IDs/image hashes to WordPress attachments already imported by the operator.
 * The map is operator-asserted: the URL check only bounds the declared origin/path and the URL is not
 * emitted. Nothing here proves that attachment `id` is that file; verify each attachment in WordPress
 * before using a map that comes from untrusted input.
 */
export function buildAtomicLayers(root, media, { roles = {} } = {}) {
  if (roles[root.id]) throw new Error('Root role must remain a layout container');
  // Known omissions detected by this helper. Not exhaustive: unsupported style fields that it does not
  // inspect (effects, blend modes, constraints, auto layout, etc.) are not listed per node.
  const losses = [
    'Desktop absolute layout only; responsive variants need a separate assisted plan (atomic-responsive-layout.mjs).',
    'Shadows, effects, clipping and image transforms are not converted; node-specific derived images can preserve a crop.',
    'Media IDs are operator-asserted; confirm each attachment ID before using untrusted input.',
  ];
  const visited = new Set();
  const families = new Set();
  const validate = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || visited.has(node) || visited.size >= 500 || depth > 20) throw new Error('Invalid or excessive layer tree');
    visited.add(node);
    const b = node.bounds;
    if (!b || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(b[key]) && Math.abs(b[key]) <= 10000) || b.width < 0 || b.height < 0) throw new Error('Invalid layer bounds');
    const family = node.styles?.fontFamily;
    if (family !== undefined) {
      if (typeof family !== 'string' || !/^[\p{L}\p{N} _-]{1,80}$/u.test(family)) throw new Error('Invalid font family');
      families.add(family);
    }
    for (const child of node.children ?? []) validate(child, depth + 1);
  };
  validate(root);
  if (families.size) losses.push(`Font families are referenced by name only (${families.size}); availability in the target site and usage rights must be verified outside this helper.`);
  const fontSize = s => num(s.fontSize ?? 16, 'font size', 1, 1000);
  const lineHeight = (s, node) => {
    const size = fontSize(s), lh = s.lineHeight;
    if (lh === undefined || lh?.unit === 'AUTO') {
      losses.push(`Line height approximated as 100% for node ${node.id}`);
      return px(size);
    }
    if (lh?.unit === 'PERCENT') return px(size * num(lh.value, 'line height', 1, 1000) / 100);
    if (lh?.unit === 'PIXELS') return px(num(lh.value, 'line height', 1, 10000));
    return fail('Invalid line height');
  };
  const radius = s => px(num(s.cornerRadius ?? 0, 'corner radius', 0, 10000));
  const strokeWidth = s => px(num(s.strokeWeight ?? 1, 'stroke weight', 0, 1000));
  const solidStroke = (node, s) => {
    const strokes = visiblePaints(s.strokes);
    const solid = strokes.find(p => p.type === 'SOLID');
    if (strokes.some(p => p !== solid)) losses.push(`Non-solid or extra stroke omitted on node ${node.id}`);
    return solid;
  };
  const textColor = (node, s, fallback) => {
    const fills = visiblePaints(s.fills);
    const solid = fills.find(p => p.type === 'SOLID');
    if (fills.some(p => p !== solid)) losses.push(`Non-solid or extra text fill omitted on node ${node.id}`);
    if (solid) return paintColor(solid);
    if (!fills.length && !visiblePaints(s.strokes).length) losses.push(`Text without visible fill uses fallback color on node ${node.id}`);
    return color(fallback);
  };
  const nodeOpacity = (node, s) => {
    if (s.opacity !== undefined && num(s.opacity, 'node opacity', 0, 1) < 1) losses.push(`Node opacity ignored on node ${node.id}`);
  };
  let count = 0;
  const element = (type, settings, props, elements = []) => {
    if (count >= 150) throw new Error('Element limit exceeded');
    const id = randomBytes(4).toString('hex'), style = `e-${id}-local`;
    count++;
    return { id, elType: type === 'e-flexbox' ? type : 'widget', ...(type === 'e-flexbox' ? {} : { widgetType: type }), isInner: false, version: '0.0', settings: { ...settings, classes: { $$type: 'classes', value: [style] } }, elements, editor_settings: [], styles: { [style]: { id: style, label: 'local', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props }] } } };
  };
  const children = [];
  const visit = (node, x = 0, y = 0, depth = 0) => {
    if (depth > 20 || count > 150) throw new Error('Layer limit exceeded');
    if (node.styles?.visible === false) return;
    const b = node.bounds, s = node.styles ?? {};
    if (!b) throw new Error('Missing layer bounds');
    nodeOpacity(node, s);
    x += b.x; y += b.y;
    const props = { position: str('absolute'), 'inset-inline-start': px(x), 'inset-block-start': px(y), width: px(b.width), height: px(b.height), padding: px(0), margin: px(0), 'z-index': { $$type: 'number', value: children.length } };
    if (roles[node.id]?.kind === 'button') {
      const labels = [];
      const collect = n => { if (n.type === 'TEXT') labels.push(n); for (const child of n.children ?? []) collect(child); };
      collect(node);
      if (labels.length !== 1) throw new Error('Button requires exactly one text label');
      const text = labels[0], ts = text.styles ?? {};
      Object.assign(props, { 'font-size': px(fontSize(ts)), 'font-family': { $$type: 'font-family', value: ts.fontFamily ?? 'sans-serif' }, 'font-weight': fontWeight(ts.fontWeight ?? 400), color: textColor(text, ts, '#ffffff'), 'border-radius': radius(s) });
      const fills = node.type === 'TEXT' ? [] : visiblePaints(s.fills);
      const fill = fills.find(p => p.type === 'SOLID');
      if (fills.some(p => p !== fill)) losses.push(`Non-solid or extra button fill omitted on node ${node.id}`);
      props.background = { $$type: 'background', value: { color: fill ? paintColor(fill) : color('#00000000') } };
      const stroke = node.type === 'TEXT' ? undefined : solidStroke(node, s);
      if (stroke) Object.assign(props, { 'border-width': strokeWidth(s), 'border-style': str('solid'), 'border-color': paintColor(stroke) });
      children.push(element('e-button', { text: { $$type: 'escaped-html', value: escape(text.characters ?? '') } }, props));
      losses.push(`Button action absent for node ${node.id}`);
      return;
    }
    const image = media[node.id] ?? media[visiblePaints(s.fills).find(p => p.type === 'IMAGE')?.imageHash];
    if (image) {
      const url = new URL(image.url);
      if (!Number.isSafeInteger(image.id) || image.id <= 0 || url.origin !== 'http://127.0.0.1:8087' || url.username || url.password || !url.pathname.startsWith('/wp-content/uploads/')) throw new Error('Media must belong to lab B uploads');
      props['object-fit'] = str('cover');
      if (node.type === 'ELLIPSE') props['border-radius'] = px(Math.min(b.width, b.height) / 2);
      else if (s.cornerRadius) props['border-radius'] = radius(s);
      if (visiblePaints(s.strokes).length) losses.push(`Stroke omitted on image node ${node.id}`);
      children.push(element('e-image', { image: { $$type: 'image', value: { src: { $$type: 'image-src', value: { id: { $$type: 'image-attachment-id', value: image.id } } }, size: str('full') } } }, props));
      return;
    }
    if (node.type === 'TEXT') {
      const stroke = solidStroke(node, s);
      Object.assign(props, { 'font-size': px(fontSize(s)), 'font-family': { $$type: 'font-family', value: s.fontFamily ?? 'sans-serif' }, 'font-weight': fontWeight(s.fontWeight ?? 400), color: textColor(node, s, stroke ? '#ffffff00' : '#ffffff'), 'line-height': lineHeight(s, node), 'text-align': str(s.textAlignHorizontal === 'CENTER' ? 'center' : 'start') });
      if (stroke) props.stroke = { $$type: 'stroke', value: { color: paintColor(stroke), width: strokeWidth(s) } };
      const role = roles[node.id];
      if (role?.kind === 'heading') {
        if (!/^h[1-6]$/.test(role.tag)) throw new Error('Invalid heading tag');
        children.push(element('e-heading', { title: { $$type: 'escaped-html', value: escape(node.characters ?? '') }, tag: str(role.tag) }, props));
      } else {
        const settings = { paragraph: { $$type: 'escaped-html', value: escape(node.characters ?? '') } };
        if (role?.kind === 'decorative') settings.attributes = { $$type: 'attributes', value: [{ $$type: 'key-value', value: { key: str('aria-hidden'), value: str('true') } }] };
        children.push(element('e-paragraph', settings, props));
      }
    } else if (node.type === 'LINE' && visiblePaints(s.strokes).length) {
      const stroke = solidStroke(node, s);
      if (!stroke) return;
      props.height = px(Math.max(b.height, num(s.strokeWeight ?? 1, 'stroke weight', 0, 1000)));
      props.background = { $$type: 'background', value: { color: paintColor(stroke) } };
      children.push(element('e-flexbox', {}, props));
    } else {
      if (visiblePaints(s.fills).some(p => p.type === 'IMAGE')) throw new Error(`Missing prepared image for node ${node.id}`);
      // Report what is dropped instead of letting shapes and fills disappear silently.
      if (VECTOR_TYPES.has(node.type) && (visiblePaints(s.fills).length || visiblePaints(s.strokes).length)) losses.push(`Vector shape omitted: node ${node.id} (${node.type})`);
      else {
        const kinds = [...new Set(visiblePaints(s.fills).map(p => p.type))];
        if (kinds.length) losses.push(`Fill omitted (${kinds.join('/')}) on ${node.type} node ${node.id}`);
        if (visiblePaints(s.strokes).length) losses.push(`Stroke omitted on ${node.type} node ${node.id}`);
      }
      for (const child of node.children ?? []) visit(child, x, y, depth + 1);
    }
  };
  const rootFills = visiblePaints(root.styles?.fills);
  const backgroundHash = rootFills.find(p => p.type === 'IMAGE')?.imageHash;
  const background = media[root.id] ?? media[backgroundHash];
  if (backgroundHash && !background) throw new Error('Missing prepared background image');
  const rootOmitted = [...new Set(rootFills.filter(p => p.type !== 'IMAGE').map(p => p.type))];
  if (rootOmitted.length) losses.push(`Root fill omitted (${rootOmitted.join('/')}) on node ${root.id}`);
  // Children are placed relative to the root origin, so the background layer starts at 0,0 too.
  if (background) visit({ ...root, bounds: { ...root.bounds, x: 0, y: 0 }, children: [] });
  for (const child of root.children ?? []) visit(child);
  // Keep paint order in explicit z-index props, while keyboard order follows visual rows.
  const propsOf = node => Object.values(node.styles)[0].variants[0].props;
  const buttons = children.filter(node => node.widgetType === 'e-button').sort((a, b) => {
    const first = propsOf(a), second = propsOf(b);
    const center = props => props['inset-block-start'].value.size + props.height.value.size / 2;
    return center(first) - center(second) || first['inset-inline-start'].value.size - second['inset-inline-start'].value.size;
  });
  let nextButton = 0;
  for (let index = 0; index < children.length; index++) {
    if (children[index].widgetType === 'e-button') children[index] = buttons[nextButton++];
  }
  return { content: [element('e-flexbox', {}, { position: str('relative'), width: px(root.bounds.width), height: px(root.bounds.height), padding: px(0), overflow: str('hidden') }, children)], report: { status: 'unverified', count, losses, lossesExhaustive: false } };
}
