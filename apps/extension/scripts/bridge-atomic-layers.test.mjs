import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildAtomicLayers } from './bridge-atomic-layers.mjs';

// Synthetic inputs only. These tests do not certify WordPress/editor integration.
const layer = (id, type, children = []) => ({ id, type, bounds: { x: 0, y: 0, width: 100, height: 40 }, styles: {}, children });
const text = id => ({ ...layer(id, 'TEXT'), characters: 'Synthetic text' });
const frame = children => layer('root', 'FRAME', children);
const props = node => Object.values(node.styles)[0].variants[0].props;

test('escapes active markup and keeps ordinary text as a native paragraph', () => {
  const input = text('label'); input.characters = '<script>test</script>&\nnext';
  const output = buildAtomicLayers(frame([input]), {});
  const child = output.content[0].elements[0];
  assert.equal(child.widgetType, 'e-paragraph');
  assert.equal(child.settings.paragraph.value, '&lt;script&gt;test&lt;/script&gt;&amp;<br>next');
  assert.equal(output.report.status, 'unverified');
});

test('requires an explicit valid heading level, preventing the observed invalid-tag save failure', () => {
  assert.throws(() => buildAtomicLayers(frame([text('title')]), {}, { roles: { title: { kind: 'heading', tag: 'div' } } }), /Invalid heading/);
  const result = buildAtomicLayers(frame([text('title')]), {}, { roles: { title: { kind: 'heading', tag: 'h1' } } });
  assert.equal(result.content[0].elements[0].settings.tag.value, 'h1');
});

test('uses native attachment IDs and circle geometry without embedding image bytes', () => {
  const image = layer('image', 'ELLIPSE');
  const result = buildAtomicLayers(frame([image]), { image: { id: 7, url: 'http://127.0.0.1:8087/wp-content/uploads/example.png' } });
  const node = result.content[0].elements[0];
  assert.equal(node.widgetType, 'e-image');
  assert.equal(node.settings.image.value.src.value.id.value, 7);
  assert.equal(props(node)['border-radius'].value.size, 20);
  assert(!JSON.stringify(result).includes('http://'));
});

test('rejects external/admin media references and missing backgrounds', () => {
  for (const url of ['https://example.test/image.png', 'http://127.0.0.1:8086/wp-content/uploads/image.png', 'http://127.0.0.1:8087/wp-admin/image.png']) {
    assert.throws(() => buildAtomicLayers(frame([layer('image', 'RECTANGLE')]), { image: { id: 7, url } }), /lab B uploads/);
  }
  const input = frame([]); input.styles.fills = [{ type: 'IMAGE', imageHash: 'missing' }];
  assert.throws(() => buildAtomicLayers(input, {}), /Missing prepared background/);
});

test('rejects invalid bounds, CSS injection and cyclic/deep trees', () => {
  const invalid = text('invalid'); invalid.bounds.x = Infinity;
  assert.throws(() => buildAtomicLayers(frame([invalid]), {}), /bounds/);
  const font = text('font'); font.styles.fontFamily = 'name; background:url(x)';
  assert.throws(() => buildAtomicLayers(frame([font]), {}), /font/);
  const cycle = frame([]); cycle.children.push(cycle);
  assert.throws(() => buildAtomicLayers(cycle, {}), /layer tree/);
  let deep = text('leaf');
  for (let i = 0; i < 22; i++) deep = layer(`nested-${i}`, 'FRAME', [deep]);
  assert.throws(() => buildAtomicLayers(deep, {}), /layer tree/);
});

test('bounds generated elements and does not silently output a partial package', () => {
  const many = Array.from({ length: 150 }, (_, i) => text(`label-${i}`));
  assert.throws(() => buildAtomicLayers(frame(many), {}), /Element limit/);
});

test('button keyboard order follows visual rows while explicit paint order remains unchanged', () => {
  const bottom = text('bottom'); bottom.bounds.y = 300;
  const right = text('right'); right.bounds.x = 200;
  const left = text('left');
  const roles = Object.fromEntries(['bottom', 'right', 'left'].map(id => [id, { kind: 'button' }]));
  const result = buildAtomicLayers(frame([bottom, right, left]), {}, { roles });
  const children = result.content[0].elements;
  assert.deepEqual(children.map(node => props(node)['inset-block-start'].value.size), [0, 0, 300]);
  assert.deepEqual(children.map(node => props(node)['z-index'].value), [2, 1, 0]);
  assert.deepEqual(children.map(node => node.widgetType), ['e-button', 'e-button', 'e-button']);
});

test('does not turn a multi-label frame into one button', () => {
  assert.throws(() => buildAtomicLayers(frame([text('a'), text('b')]), {}, { roles: { root: { kind: 'button' } } }), /./);
  const group = layer('group', 'FRAME', [text('a'), text('b')]);
  assert.throws(() => buildAtomicLayers(frame([group]), {}, { roles: { group: { kind: 'button' } } }), /exactly one/);
});

// Q10: numeric/style values that reach emitted props are validated, never passed through raw.
test('refuses CSS strings, NaN, Infinity and out-of-range values in emitted styles', () => {
  const cases = [
    ['fontSize', '16px;}body{x:y'], ['fontSize', Number.NaN], ['fontSize', Infinity], ['fontSize', 0], ['fontSize', 1001],
    ['fontWeight', '400;}*{display:none'], ['fontWeight', 450], ['fontWeight', 1000], ['fontWeight', Number.NaN], ['fontWeight', 'bold'],
    ['lineHeight', { unit: 'PERCENT', value: '120%;x' }], ['lineHeight', { unit: 'PERCENT', value: Infinity }], ['lineHeight', { unit: 'PIXELS', value: -1 }], ['lineHeight', { unit: 'EM', value: 1 }],
    ['strokeWeight', Number.NaN], ['strokeWeight', '2px'], ['strokeWeight', 1001],
  ];
  for (const [key, value] of cases) {
    const input = text('t'); input.styles = { [key]: value, ...(key === 'strokeWeight' ? { strokes: [{ type: 'SOLID', color: '#ffffff' }] } : {}) };
    assert.throws(() => buildAtomicLayers(frame([input]), {}), /Invalid/, `${key}=${String(value)}`);
  }
  const rounded = layer('button', 'FRAME', [text('label')]); rounded.styles.cornerRadius = '8px;x';
  assert.throws(() => buildAtomicLayers(frame([rounded]), {}, { roles: { button: { kind: 'button' } } }), /corner radius/);
  const opacity = text('t'); opacity.styles = { fills: [{ type: 'SOLID', color: '#ffffff', opacity: 2 }] };
  assert.throws(() => buildAtomicLayers(frame([opacity]), {}), /paint opacity/);
});

test('accepts strict font weights and converts line height by unit, reporting AUTO approximation', () => {
  const sample = (styles) => { const input = text('t'); input.styles = styles; return buildAtomicLayers(frame([input]), {}); };
  assert.equal(props(sample({ fontWeight: 700 }).content[0].elements[0])['font-weight'].value, '700');
  assert.equal(props(sample({ fontWeight: '300' }).content[0].elements[0])['font-weight'].value, '300');
  assert.equal(props(sample({ fontSize: 20, lineHeight: { unit: 'PERCENT', value: 150 } }).content[0].elements[0])['line-height'].value.size, 30);
  assert.equal(props(sample({ fontSize: 20, lineHeight: { unit: 'PIXELS', value: 26 } }).content[0].elements[0])['line-height'].value.size, 26);
  const automatic = sample({ fontSize: 20, lineHeight: { unit: 'AUTO' } });
  assert.equal(props(automatic.content[0].elements[0])['line-height'].value.size, 20);
  assert(automatic.report.losses.some(loss => loss.startsWith('Line height approximated')));
});

test('uses only visible paints and folds paint opacity into the color alpha', () => {
  const input = text('t');
  input.styles = { fills: [{ type: 'SOLID', color: '#ff0000', visible: false }, { type: 'SOLID', color: '#00ff00', opacity: 0.5 }] };
  assert.equal(props(buildAtomicLayers(frame([input]), {}).content[0].elements[0]).color.value, '#00ff0080');
});

test('converts CRLF to a single break and Unicode line/paragraph separators to breaks', () => {
  const input = text('t'); input.characters = `a\r\nb${String.fromCharCode(0x2029)}c${String.fromCharCode(0x2028)}d`;
  assert.equal(buildAtomicLayers(frame([input]), {}).content[0].elements[0].settings.paragraph.value, 'a<br>b<br>c<br>d');
});

test('places the root background at the local origin used by its children', () => {
  const root = frame([text('child')]);
  root.bounds = { x: 500, y: 300, width: 800, height: 400 };
  root.styles.fills = [{ type: 'IMAGE', imageHash: 'bg' }];
  const [background, child] = buildAtomicLayers(root, { bg: { id: 3, url: 'http://127.0.0.1:8087/wp-content/uploads/bg.png' } }).content[0].elements;
  assert.deepEqual([props(background)['inset-inline-start'].value.size, props(background)['inset-block-start'].value.size], [0, 0]);
  assert.deepEqual([props(child)['inset-inline-start'].value.size, props(child)['inset-block-start'].value.size], [0, 0]);
});

// Q11: unsupported shapes/fills are reported per node instead of disappearing silently.
test('reports omitted solid shapes, vectors, gradient text and root fills per node, without claiming completeness', () => {
  const root = frame([]);
  root.styles.fills = [{ type: 'SOLID', color: '#ff0000' }];
  const rectangle = layer('rect', 'RECTANGLE'); rectangle.styles.fills = [{ type: 'SOLID', color: '#00ff00' }];
  const vector = layer('vec', 'VECTOR'); vector.styles.fills = [{ type: 'SOLID', color: '#0000ff' }];
  const hidden = layer('hidden-fill', 'RECTANGLE'); hidden.styles.fills = [{ type: 'SOLID', color: '#0000ff', visible: false }];
  const gradient = text('grad'); gradient.styles.fills = [{ type: 'GRADIENT_LINEAR' }];
  root.children.push(rectangle, vector, hidden, gradient);
  const { content, report } = buildAtomicLayers(root, {});
  assert.equal(content[0].elements.length, 1);
  for (const expected of ['Root fill omitted (SOLID) on node root', 'Fill omitted (SOLID) on RECTANGLE node rect', 'Vector shape omitted: node vec (VECTOR)', 'Non-solid or extra text fill omitted on node grad']) {
    assert(report.losses.includes(expected), expected);
  }
  assert(!report.losses.some(loss => loss.includes('hidden-fill')));
  assert.equal(report.lossesExhaustive, false);
});

test('mentions fonts only when referenced and never presumes font files are absent or licensed', () => {
  assert(!buildAtomicLayers(frame([text('t')]), {}).report.losses.some(loss => /font/i.test(loss)));
  const input = text('t'); input.styles.fontFamily = 'Example Sans';
  const losses = buildAtomicLayers(frame([input]), {}).report.losses;
  assert(losses.some(loss => /verified outside this helper/.test(loss)));
  assert(!losses.some(loss => /not supplied|licensed/i.test(loss)));
  assert(losses.some(loss => /operator-asserted/.test(loss)));
});
