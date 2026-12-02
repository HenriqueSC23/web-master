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
