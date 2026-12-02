import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildResponsiveLayout, toAtomicProps } from './atomic-responsive-layout.mjs';

// Synthetic inputs only. These tests do not certify the editor, save or rendered result.
const size = (value, unit = 'px') => ({ $$type: 'size', value: { size: value, unit } });
const layer = (id, widgetType, x, y, w, h, extra = {}) => ({
  id, elType: 'widget', widgetType, settings: { classes: { $$type: 'classes', value: [`e-${id}-a`] } }, elements: [],
  styles: { [`e-${id}-a`]: { id: `e-${id}-a`, label: 'local', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props: { position: { $$type: 'string', value: 'absolute' }, 'inset-inline-start': size(x), 'inset-block-start': size(y), width: size(w), height: size(h), ...extra } }] } },
});
const tree = (...children) => [{ id: 'aaaaaaa0', elType: 'e-flexbox', settings: {}, elements: children, styles: { 'e-root': { id: 'e-root', label: 'local', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props: { width: size(1920), height: size(900), overflow: { $$type: 'string', value: 'hidden' } } }] } } }];
const sample = () => tree(
  layer('aaaaaaa1', 'e-button', 960, 40, 100, 16, { 'font-size': size(16) }),
  layer('aaaaaaa2', 'e-button', 1100, 30, 200, 48),
  layer('aaaaaaa3', 'e-paragraph', 100, 400, 300, 40),
  layer('aaaaaaa4', 'e-divider', 100, 460, 300, 2),
);
let counter = 0;
const ids = () => (0xb0000000 + counter++).toString(16);
const variants = node => Object.values(node.styles)[0].variants;
const byBreakpoint = (node, bp) => variants(node).find(v => v.meta.breakpoint === bp)?.props;
const plan = (overrides = {}) => ({ designWidth: 1920, designHeight: 900, order: ['header', 'aaaaaaa3', 'aaaaaaa4'], groups: { header: { tag: 'header', z: 4, members: ['aaaaaaa1', 'aaaaaaa2'] } }, ...overrides });

test('scales the desktop composition to vw, with group-relative coordinates, preserving it at the design width', () => {
  const [root] = buildResponsiveLayout(sample(), plan(), { idFactory: ids }).content;
  const header = root.elements[0];
  assert.equal(header.settings.tag.value, 'header');
  assert.deepEqual(byBreakpoint(header, 'desktop')['inset-inline-start'].value, { size: 50, unit: 'vw' });
  assert.deepEqual(byBreakpoint(header, 'desktop').width.value, { size: round(340 / 19.2), unit: 'vw' });
  const second = header.elements[1];
  // 1100 - 960 = 140 px inside the group; 30 - 30 = 0.
  assert.deepEqual(byBreakpoint(second, 'desktop')['inset-inline-start'].value, { size: round(140 / 19.2), unit: 'vw' });
  assert.deepEqual(byBreakpoint(second, 'desktop')['inset-block-start'].value, { size: 0, unit: 'vw' });
  assert.deepEqual(byBreakpoint(header.elements[0], 'desktop')['font-size'].value, { size: round(16 / 19.2), unit: 'vw' });
  // A 2px hairline keeps its physical thickness.
  assert.deepEqual(byBreakpoint(root.elements[2], 'desktop').height.value, { size: 2, unit: 'px' });
});
const round = value => Math.round(value * 10000) / 10000;

test('root becomes fluid and loses overflow clipping; the input tree is not mutated', () => {
  const input = sample();
  const snapshot = JSON.stringify(input);
  const [root] = buildResponsiveLayout(input, plan(), { idFactory: ids }).content;
  const desktop = byBreakpoint(root, 'desktop');
  assert.deepEqual(desktop.width.value, { size: 100, unit: '%' });
  assert.deepEqual(desktop.height.value, { size: 46.875, unit: 'vw' });
  assert.equal(desktop.overflow, undefined);
  assert.equal(JSON.stringify(input), snapshot);
});

test('appends native tablet/mobile variants; element overrides win over inherited group defaults', () => {
  const result = buildResponsiveLayout(sample(), plan({
    root: { tablet: { height: 'auto', padding: '24px 32px' }, mobile: { padding: '16px' } },
    groups: { header: { tag: 'header', members: ['aaaaaaa1', 'aaaaaaa2'], children: { tablet: { position: 'static', width: 'auto', 'font-size': '14px' } }, tablet: { display: 'flex', gap: '8px 16px' } } },
    elements: { aaaaaaa2: { tablet: { 'font-size': '18px' } } },
  }), { idFactory: ids });
  const [root] = result.content;
  assert.deepEqual(variants(root).map(v => v.meta.breakpoint), ['desktop', 'tablet', 'mobile']);
  assert.deepEqual(byBreakpoint(root, 'tablet').padding, { $$type: 'dimensions', value: { 'block-start': size(24), 'inline-end': size(32), 'block-end': size(24), 'inline-start': size(32) } });
  const [first, second] = root.elements[0].elements;
  assert.deepEqual(byBreakpoint(first, 'tablet')['font-size'], size(14));
  assert.deepEqual(byBreakpoint(second, 'tablet')['font-size'], size(18));
  assert.deepEqual(byBreakpoint(second, 'tablet').width, { $$type: 'size', value: { size: '', unit: 'auto' } });
  assert.deepEqual(byBreakpoint(root.elements[0], 'tablet').gap, { $$type: 'layout-direction', value: { row: size(8), column: size(16) } });
  assert.equal(result.report.status, 'unverified');
});

test('every layer must be placed exactly once, without unknown references or cycles', () => {
  assert.throws(() => buildResponsiveLayout(sample(), plan({ order: ['header', 'aaaaaaa3'] })), /Layer not placed: aaaaaaa4/);
  assert.throws(() => buildResponsiveLayout(sample(), plan({ order: ['header', 'aaaaaaa3', 'aaaaaaa4', 'aaaaaaa1'] })), /placed twice/);
  assert.throws(() => buildResponsiveLayout(sample(), plan({ order: ['header', 'aaaaaaa3', 'aaaaaaa4', 'ghost'] })), /Unknown reference/);
  assert.throws(() => buildResponsiveLayout(sample(), plan({ groups: { header: { members: ['aaaaaaa1', 'aaaaaaa2', 'loop'] }, loop: { members: ['header'] } } })), /placed twice|cycle/);
  assert.throws(() => buildResponsiveLayout(sample(), plan({ elements: { deadbeef: { tablet: { width: '1px' } } } })), /Unknown element/);
});

test('refuses adaptations that would hide content or mask overflow, and unknown props/units', () => {
  for (const bad of [{ display: 'none' }, { overflow: 'hidden' }, { overflow: 'clip' }, { visibility: 'hidden' }, { width: '10pt' }, { width: 'calc(100% - 2px)' }, { order: 1.5 }, { 'aspect-ratio': '1/1;color:red' }]) {
    assert.throws(() => toAtomicProps(bad), /Unsupported|Invalid/, JSON.stringify(bad));
  }
  assert.throws(() => buildResponsiveLayout(sample(), plan({ autoHeightWidgets: ['e-button'] })), /Auto height not allowed/);
  assert.throws(() => buildResponsiveLayout(sample(), plan({ groups: { header: { tag: 'script', members: ['aaaaaaa1', 'aaaaaaa2'] } } })), /Unsupported tag/);
});

test('rejects trees that are not a single flat absolute desktop layer set', () => {
  const nested = sample(); nested[0].elements[0].elements = [layer('aaaaaaa9', 'e-paragraph', 0, 0, 1, 1)];
  assert.throws(() => buildResponsiveLayout(nested, plan()), /must be flat/);
  const relative = sample(); Object.values(relative[0].elements[2].styles)[0].variants[0].props.position.value = 'relative';
  assert.throws(() => buildResponsiveLayout(relative, plan()), /must be absolute/);
  const duplicate = sample(); duplicate[0].elements[3].id = 'aaaaaaa3';
  assert.throws(() => buildResponsiveLayout(duplicate, plan()), /duplicate/);
  const responsive = sample(); Object.values(responsive[0].elements[0].styles)[0].variants.push({ meta: { breakpoint: 'mobile', state: null }, props: {} });
  assert.throws(() => buildResponsiveLayout(responsive, plan()), /single desktop variant/);
  assert.throws(() => buildResponsiveLayout([...sample(), ...sample()], plan()), /exactly one root/);
});

test('auto height applies only to allowlisted text widgets and keeps the top position', () => {
  const [root] = buildResponsiveLayout(sample(), plan({ autoHeightWidgets: ['e-paragraph'] }), { idFactory: ids }).content;
  const paragraph = byBreakpoint(root.elements[1], 'desktop');
  assert.deepEqual(paragraph.height, { $$type: 'size', value: { size: '', unit: 'auto' } });
  assert.deepEqual(paragraph['inset-block-start'].value, { size: round(400 / 19.2), unit: 'vw' });
  assert.deepEqual(byBreakpoint(root.elements[0].elements[1], 'desktop').height.value, { size: 2.5, unit: 'vw' });
});

test('generated group ids never collide with existing ids', () => {
  const sequence = ['aaaaaaa1', 'aaaaaaa1', 'c0ffee01'];
  const [root] = buildResponsiveLayout(sample(), plan(), { idFactory: () => sequence.shift() }).content;
  assert.equal(root.elements[0].id, 'c0ffee01');
  assert.throws(() => buildResponsiveLayout(sample(), plan(), { idFactory: () => 'aaaaaaa1' }), /unique id/);
});

const custom = value => ({ $$type: 'size', value: { size: value, unit: 'custom' } });
// Evaluates the only custom form the helper may emit, to check what it resolves to at a viewport width.
const resolve = (prop, viewport) => {
  const match = /^max\((\d+(?:\.\d+)?)px, (\d+(?:\.\d+)?)vw\)$/.exec(prop.value.size);
  assert(match, `unexpected custom size ${prop.value.size}`);
  return Math.max(Number(match[1]), Number(match[2]) * viewport / 100);
};

test('minFontPx emits a strict max(px, vw) floor that equals the design at the design width', () => {
  const [root] = buildResponsiveLayout(sample(), plan({ elements: { aaaaaaa1: { minFontPx: 12 } } }), { idFactory: ids }).content;
  const desktop = byBreakpoint(root.elements[0].elements[0], 'desktop');
  assert.deepEqual(desktop['font-size'], custom('max(12px, 0.8333vw)'));
  // Box grows with the same ratio (12/16) so a floored label still fits its box.
  assert.deepEqual(desktop.width, custom('max(75px, 5.2083vw)'));
  assert.deepEqual(desktop.height, custom('max(12px, 0.8333vw)'));
  assert.ok(Math.abs(resolve(desktop['font-size'], 1920) - 16) < 0.01);
  assert.equal(resolve(desktop['font-size'], 1025), 12);
  assert.equal(resolve(desktop['font-size'], 1440), 12);
});

test('minFontPx is refused when it is not a finite floor below the design font size', () => {
  for (const minFontPx of [16, 20, 7, 33, Number.NaN, '12px']) {
    assert.throws(() => buildResponsiveLayout(sample(), plan({ elements: { aaaaaaa1: { minFontPx } } }), { idFactory: ids }), /Invalid minFontPx/, String(minFontPx));
  }
  // An element without a px font size cannot receive a font floor.
  assert.throws(() => buildResponsiveLayout(sample(), plan({ elements: { aaaaaaa3: { minFontPx: 12 } } }), { idFactory: ids }), /Invalid minFontPx/);
});

test('desktopFlow turns a group into a native flex row; members keep design offsets as top margins', () => {
  const [root] = buildResponsiveLayout(sample(), plan({ groups: { header: { tag: 'header', desktopFlow: { justify: 'space-between', gap: 24 }, minWidthPx: 200, members: ['aaaaaaa1', 'aaaaaaa2'] } } }), { idFactory: ids }).content;
  const header = byBreakpoint(root.elements[0], 'desktop');
  assert.equal(header.display.value, 'flex');
  assert.equal(header['justify-content'].value, 'space-between');
  assert.deepEqual(header.gap.value, { size: 1.25, unit: 'vw' });
  assert.deepEqual(header.width, custom(`max(200px, ${round(340 / 19.2)}vw)`));
  const first = byBreakpoint(root.elements[0].elements[0], 'desktop');
  assert.equal(first.position.value, 'static');
  assert.equal(first['inset-inline-start'], undefined);
  // First member sits 10 px below the group top (40 vs 30) in the design.
  assert.deepEqual(first.margin.value['block-start'].value, { size: round(10 / 19.2), unit: 'vw' });
});

test('desktop flow options are validated', () => {
  const withHeader = header => plan({ groups: { header: { members: ['aaaaaaa1', 'aaaaaaa2'], ...header } } });
  for (const header of [{ desktopFlow: { justify: 'center', gap: 0 } }, { desktopFlow: { justify: 'flex-start', gap: -1 } }, { desktopFlow: { justify: 'flex-start', gap: '8px' } }, { minWidthPx: 100 }, { desktopFlow: { justify: 'flex-start', gap: 0 }, minWidthPx: Number.NaN }]) {
    assert.throws(() => buildResponsiveLayout(sample(), withHeader(header), { idFactory: ids }), /Invalid/, JSON.stringify(header));
  }
  // A width floor above the design width would change the composition at the design width.
  assert.throws(() => buildResponsiveLayout(sample(), withHeader({ desktopFlow: { justify: 'flex-start', gap: 0 }, minWidthPx: 341 }), { idFactory: ids }), /above design width/);
});
