// Assisted desktop experiment, not a universal converter. Input/assets stay private.
import { randomBytes } from 'node:crypto';
const str = value => ({ $$type: 'string', value });
const px = size => ({ $$type: 'size', value: { size, unit: 'px' } });
const color = value => {
  if (typeof value !== 'string' || !/^#[a-f\d]{6}(?:[a-f\d]{2})?$/i.test(value)) throw new Error('Unsupported color');
  return { $$type: 'color', value };
};
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/[\n\r\u2028]/g, '<br>');

/** media maps node IDs/image hashes to WordPress attachments already imported by the operator. */
export function buildAtomicLayers(root, media, { roles = {} } = {}) {
  if (roles[root.id]) throw new Error('Root role must remain a layout container');
  const losses = ['Desktop absolute layout only; responsive variants need a separate assisted plan (atomic-responsive-layout.mjs).', 'Font families are referenced by name only; this helper never handles font files, and usage rights must be confirmed per input before installing them.', 'Shadows, clipping and image transforms require separate review; node-specific derived images can preserve a crop.'];
  const visited = new Set();
  const validate = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || visited.has(node) || visited.size >= 500 || depth > 20) throw new Error('Invalid or excessive layer tree');
    visited.add(node);
    const b = node.bounds;
    if (!b || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(b[key]) && Math.abs(b[key]) <= 10000) || b.width < 0 || b.height < 0) throw new Error('Invalid layer bounds');
    const family = node.styles?.fontFamily;
    if (family && !/^[\p{L}\p{N} _-]{1,80}$/u.test(family)) throw new Error('Invalid font family');
    for (const child of node.children ?? []) validate(child, depth + 1);
  };
  validate(root);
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
    x += b.x; y += b.y;
    const props = { position: str('absolute'), 'inset-inline-start': px(x), 'inset-block-start': px(y), width: px(b.width), height: px(b.height), padding: px(0), margin: px(0), 'z-index': { $$type: 'number', value: children.length } };
    if (roles[node.id]?.kind === 'button') {
      const labels = [];
      const collect = n => { if (n.type === 'TEXT') labels.push(n); for (const child of n.children ?? []) collect(child); };
      collect(node);
      if (labels.length !== 1) throw new Error('Button requires exactly one text label');
      const text = labels[0];
      Object.assign(props, { 'font-size': px(text.styles?.fontSize ?? 16), 'font-family': { $$type: 'font-family', value: text.styles?.fontFamily ?? 'sans-serif' }, 'font-weight': str(String(text.styles?.fontWeight ?? 400)), color: color(text.styles?.fills?.find(p => p.type === 'SOLID')?.color ?? '#ffffff'), 'border-radius': px(s.cornerRadius ?? 0) });
      const fill = node.type === 'TEXT' ? undefined : s.fills?.find(p => p.type === 'SOLID');
      props.background = { $$type: 'background', value: { color: color(fill?.color ?? '#00000000') } };
      if (s.strokes?.length) Object.assign(props, { 'border-width': px(s.strokeWeight ?? 1), 'border-style': str('solid'), 'border-color': color(s.strokes[0].color) });
      children.push(element('e-button', { text: { $$type: 'escaped-html', value: escape(text.characters ?? '') } }, props));
      losses.push(`Button action absent for node ${node.id}`);
      return;
    }
    const image = media[node.id] ?? media[s.fills?.find(p => p.type === 'IMAGE')?.imageHash];
    if (image) {
      const url = new URL(image.url);
      if (!Number.isSafeInteger(image.id) || image.id <= 0 || url.origin !== 'http://127.0.0.1:8087' || url.username || url.password || !url.pathname.startsWith('/wp-content/uploads/')) throw new Error('Media must belong to lab B uploads');
      props['object-fit'] = str('cover');
      if (node.type === 'ELLIPSE') props['border-radius'] = px(Math.min(b.width, b.height) / 2);
      else if (s.cornerRadius) props['border-radius'] = px(s.cornerRadius);
      children.push(element('e-image', { image: { $$type: 'image', value: { src: { $$type: 'image-src', value: { id: { $$type: 'image-attachment-id', value: image.id } } }, size: str('full') } } }, props));
      return;
    }
    if (node.type === 'TEXT') {
      Object.assign(props, { 'font-size': px(s.fontSize ?? 16), 'font-family': { $$type: 'font-family', value: s.fontFamily ?? 'sans-serif' }, 'font-weight': str(String(s.fontWeight ?? 400)), color: color(s.fills?.find(p => p.type === 'SOLID')?.color ?? (s.strokes?.length ? '#ffffff00' : '#ffffff')), 'line-height': px((s.fontSize ?? 16) * (s.lineHeight?.value ?? 100) / 100), 'text-align': str(s.textAlignHorizontal === 'CENTER' ? 'center' : 'start') });
      if (s.strokes?.length) props.stroke = { $$type: 'stroke', value: { color: color(s.strokes[0].color), width: px(s.strokeWeight ?? 1) } };
      const role = roles[node.id];
      if (role?.kind === 'heading') {
        if (!/^h[1-6]$/.test(role.tag)) throw new Error('Invalid heading tag');
        children.push(element('e-heading', { title: { $$type: 'escaped-html', value: escape(node.characters ?? '') }, tag: str(role.tag) }, props));
      } else {
        const settings = { paragraph: { $$type: 'escaped-html', value: escape(node.characters ?? '') } };
        if (role?.kind === 'decorative') settings.attributes = { $$type: 'attributes', value: [{ $$type: 'key-value', value: { key: str('aria-hidden'), value: str('true') } }] };
        children.push(element('e-paragraph', settings, props));
      }
    } else if (node.type === 'LINE' && s.strokes?.length) {
      props.height = px(Math.max(b.height, s.strokeWeight ?? 1));
      props.background = { $$type: 'background', value: { color: color(s.strokes[0].color) } };
      children.push(element('e-flexbox', {}, props));
    } else {
      if (s.fills?.some(p => p.type === 'IMAGE')) throw new Error(`Missing prepared image for node ${node.id}`);
      for (const child of node.children ?? []) visit(child, x, y, depth + 1);
    }
  };
  const backgroundHash = root.styles?.fills?.find(p => p.type === 'IMAGE')?.imageHash;
  const background = media[root.id] ?? media[backgroundHash];
  if (backgroundHash && !background) throw new Error('Missing prepared background image');
  if (background) visit({ ...root, children: [] });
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
  return { content: [element('e-flexbox', {}, { position: str('relative'), width: px(root.bounds.width), height: px(root.bounds.height), padding: px(0), overflow: str('hidden') }, children)], report: { status: 'unverified', count, losses } };
}
