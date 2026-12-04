import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import f01 from '../native/fixtures/f01.json';
import { sanitizeAtomicTree } from '../native/atomic-subset';
import { BUNDLE_LIMITS, parseGlobalBundle } from './bundle';

function bundle(): any {
  const tree = structuredClone(f01) as any;
  tree.settings.classes.value = ['g-brand0', ...tree.settings.classes.value];
  tree.styles['e-f01root-s1'].variants[0].props.background = { $$type: 'background', value: [] };
  return {
    tree,
    globals: {
      global_classes: {
        items: {
          'g-brand0': {
            id: 'g-brand0', label: 'brand-card', type: 'class',
            variants: [{ meta: { breakpoint: 'desktop', state: null }, props: { background: { $$type: 'background', value: { color: { $$type: 'global-color-variable', value: 'e-gv-brand0' } } } } }],
          },
        },
        order: ['g-brand0'],
      },
      global_variables: { data: { 'e-gv-brand0': { label: 'brand-color', value: '#1F6F5C', type: 'global-color-variable' } }, watermark: 0, version: 1 },
    },
  };
}

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}

function failure(input: unknown) {
  const parsed = parseGlobalBundle(input);
  if (parsed.ok) throw Error('expected refusal');
  return parsed;
}

describe('global bundle — preservation and closure', () => {
  it('rebuilds a frozen tree without flattening refs or changing the input', () => {
    const input = freeze(bundle());
    const before = JSON.stringify(input);
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(JSON.stringify(input)).toBe(before);
    expect(parsed.bundle.tree.settings.classes).toEqual({ $$type: 'classes', value: ['g-brand0', 'e-f01root-s1'] });
    expect(parsed.bundle.globals.global_classes.items['g-brand0']!.variants[0]!.props.background).toEqual({
      $$type: 'background', value: { color: { $$type: 'global-color-variable', value: 'e-gv-brand0' } },
    });
    expect(parsed.bundle.globals.global_variables.data['e-gv-brand0']!.value).toBe('#1F6F5C');
    expect(parsed.counts).toEqual({ elements: 4, globalClasses: 1, variables: 1, globalClassReferences: 1, variableReferences: 1 });
    expect(parsed.types).toEqual(['e-flexbox', 'e-heading', 'e-paragraph', 'e-button']);
    expect(parsed.bundle.tree).not.toBe(input.tree);
    expect(parsed.bundle.tree.elements[0]).not.toBe(input.tree.elements[0]);
    expect(parsed.bundle.globals).not.toBe(input.globals);
    expect(parsed.bundle.tree.styles['e-f01root-s1']!.variants[0]!.props).not.toBe(input.tree.styles['e-f01root-s1'].variants[0].props);
  });

  it('preserves interleaved local/global order on different elements', () => {
    const input = bundle();
    input.tree.settings.classes.value.reverse();
    input.tree.elements[0].settings.classes.value.push('g-brand0');
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.bundle.tree.settings.classes).toEqual(input.tree.settings.classes);
    expect(parsed.bundle.tree.elements[0]!.settings.classes).toEqual(input.tree.elements[0].settings.classes);
    expect(parsed.counts.globalClassReferences).toBe(2);
    expect(parsed.counts.variableReferences).toBe(1);
  });

  it('supports an exact empty global closure for a local-only tree', () => {
    const input = { tree: structuredClone(f01), globals: { global_classes: { items: [], order: [] }, global_variables: { data: [], watermark: 0, version: 1 } } };
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.counts.globalClasses).toBe(0);
    expect(parsed.bundle.tree).toEqual(sanitizeAtomicTree(input.tree).ok ? (sanitizeAtomicTree(input.tree) as any).tree : undefined);
    expect(parsed.normalized.snapshot).toEqual(['empty-list-as-map:data', 'empty-list-as-map:items']);
  });

  it('supports a global-only class list without introducing a synthetic local style', () => {
    const input = bundle();
    input.tree.styles = {};
    input.tree.settings.classes.value = ['g-brand0'];
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(Object.keys(parsed.bundle.tree.styles)).toEqual([]);
    expect(parsed.bundle.tree.settings.classes).toEqual({ $$type: 'classes', value: ['g-brand0'] });
  });

  it('preserves only the known per-element version metadata and reports it separately', () => {
    const input = bundle(); input.tree.version = '0.0'; input.tree.elements[0].version = '0.0';
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.bundle.tree.version).toBe('0.0');
    expect(parsed.bundle.tree.elements[0]!.version).toBe('0.0');
    expect(parsed.bundle.tree.elements[1]).not.toHaveProperty('version');
    expect(parsed.elementVersions).toEqual([{ element: 0, version: '0.0' }, { element: 1, version: '0.0' }]);
    expect(input.tree.version).toBe('0.0');
  });

  it.each(['0.4', '4.4.2', '0.1', 0, null, {}])('does not confuse per-element metadata with another version %j', version => {
    const input = bundle(); input.tree.version = version;
    expect(failure(input).code).toBe('element-version');
  });

  it('does not synthesize version metadata when absent', () => {
    const parsed = parseGlobalBundle(bundle());
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.elementVersions).toEqual([]);
    expect(parsed.bundle.tree).not.toHaveProperty('version');
  });

  it('refuses a g-ref without its definition', () => {
    const input = bundle(); input.tree.settings.classes.value[0] = 'g-missing';
    expect(failure(input).code).toBe('global-class-reference');
  });

  it.each(['g-bad-id-with-dash', 'g-bad\u0000', 'g-brand0<script>'])('refuses invalid g-ref %s', ref => {
    const input = bundle(); input.tree.settings.classes.value[0] = ref;
    expect(failure(input).code).toBe('global-class-reference');
  });

  it('refuses a class definition not used by the tree', () => {
    const input = bundle(); const extra = structuredClone(input.globals.global_classes.items['g-brand0']);
    extra.id = 'g-extra'; extra.label = 'other-card';
    input.globals.global_classes.items['g-extra'] = extra; input.globals.global_classes.order.push('g-extra');
    expect(failure(input).code).toBe('unused-global-class');
  });

  it('refuses an unused variable even if its type and color are valid', () => {
    const input = bundle();
    input.globals.global_variables.data['e-gv-extra'] = { label: 'spare', value: '#fff', type: 'global-color-variable' };
    expect(failure(input).code).toBe('unused-variable');
  });

  it('refuses a variable missing from the snapshot class dependency', () => {
    const input = bundle(); input.globals.global_variables.data = {};
    expect(failure(input)).toMatchObject({ code: 'snapshot', snapshotCode: 'variable-ref-missing' });
  });

  it.each(['local', 'global'])('does not hide duplicate %s refs while stripping globals', kind => {
    const input = bundle(); input.tree.settings.classes.value.push(kind === 'global' ? 'g-brand0' : 'e-f01root-s1');
    expect(failure(input)).toMatchObject({ code: 'tree', treeCode: 'classes' });
  });

  it('checks the original class count, not just the local refs left for validation', () => {
    const input = bundle();
    input.tree.settings.classes.value.push('g-2', 'g-3', 'g-4');
    expect(failure(input)).toMatchObject({ code: 'tree', treeCode: 'classes' });
  });

  it('refuses duplicate element IDs without relying on restoration lookup', () => {
    const input = bundle(); input.tree.elements[1].id = input.tree.elements[0].id;
    expect(failure(input).code).toBe('duplicate-element-id');
  });

  it('refuses globals hidden in local style values instead of flattening them', () => {
    const input = bundle(); input.tree.styles['e-f01root-s1'].variants[0].props.background = {
      $$type: 'background', value: { color: { $$type: 'global-color-variable', value: 'e-gv-brand0' } },
    };
    expect(failure(input).code).toBe('local-variable-unsupported');
  });
});

describe('global bundle — exact native unset normalization', () => {
  it.each([[], {}, { color: null }])('removes only the native empty background %j and reports its ordinal', value => {
    const input = bundle(); input.tree.styles['e-f01root-s1'].variants[0].props.background.value = value;
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.normalized.tree).toEqual([{ code: 'empty-background-unset', element: 0, style: 0, variant: 0 }]);
    expect(parsed.bundle.tree.styles['e-f01root-s1']!.variants[0]!.props).not.toHaveProperty('background');
    expect(parsed.bundle.tree.styles['e-f01root-s1']!.variants[0]!.props.padding).toEqual({ $$type: 'size', value: { size: 24, unit: 'px' } });
    expect(input.tree.styles['e-f01root-s1'].variants[0].props.background.value).toEqual(value);
  });

  it.each([
    null, { color: null, image: 'https://example.test/x' }, ['unexpected'], { color: '' }, { color: null, extra: null },
  ])('does not discard unknown background %j', value => {
    const input = bundle(); input.tree.styles['e-f01root-s1'].variants[0].props.background.value = value;
    expect(failure(input).code).toBe('tree');
  });

  it('does not discard an unknown field on an otherwise empty background wrapper', () => {
    const input = bundle(); input.tree.styles['e-f01root-s1'].variants[0].props.background.extra = null;
    expect(failure(input).code).toBe('tree');
  });

  it('keeps literal background values and does not report them as unset', () => {
    const input = bundle(); input.tree.styles['e-f01root-s1'].variants[0].props.background.value = { color: { $$type: 'color', value: '#123456' } };
    const parsed = parseGlobalBundle(input);
    expect(parsed.ok).toBe(true); if (!parsed.ok) return;
    expect(parsed.normalized.tree).toEqual([]);
    expect(parsed.bundle.tree.styles['e-f01root-s1']!.variants[0]!.props.background).toEqual(input.tree.styles['e-f01root-s1'].variants[0].props.background);
  });

  it('does not strip other nullable properties as a generic cleanup', () => {
    const input = bundle(); input.tree.styles['e-f01root-s1'].variants[0].props.width = null;
    expect(failure(input).code).toBe('tree');
  });
});

describe('global bundle — hostile values, bounds and unchanged defaults', () => {
  it('has fixed frozen limits and no options argument', () => {
    expect(Object.isFrozen(BUNDLE_LIMITS)).toBe(true);
    expect(BUNDLE_LIMITS).toEqual({ maxBytes: 81920, maxNodes: 5000, maxDepth: 48 });
    expect(parseGlobalBundle.length).toBe(1);
  });

  it.each([undefined, null, [], {}, { tree: {} }, { tree: {}, globals: {}, verified: true }])('rejects a non-envelope %j', input => {
    expect(failure(input).code).toMatch(/^(limits|envelope)$/);
  });

  it('does not accept the full export envelope', () => {
    const input = bundle();
    expect(failure({ content: [input.tree], ...input.globals, page_settings: {}, version: '0.4' }).code).toBe('envelope');
  });

  it('does not execute getters before refusing the payload', () => {
    let calls = 0; const input = bundle();
    Object.defineProperty(input.tree, 'settings', { get() { calls++; throw Error('secret'); }, enumerable: true });
    expect(failure(input)).toEqual({ ok: false, code: 'limits' }); expect(calls).toBe(0);
  });

  it.each(['cycle', 'alias', 'function', 'prototype', 'symbol', 'sparse'])('refuses %s values before traversal', kind => {
    const input = bundle();
    if (kind === 'cycle') input.tree.elements.push(input.tree);
    if (kind === 'alias') input.tree.elements.push(input.tree.elements[0]);
    if (kind === 'function') input.tree.bad = () => {};
    if (kind === 'prototype') Object.setPrototypeOf(input.tree, { inherited: true });
    if (kind === 'symbol') input.tree.bad = Symbol('secret');
    if (kind === 'sparse') input.tree.elements = Array(2);
    expect(failure(input).code).toBe('limits');
  });

  it('applies the smaller raw tree budget even to content the sanitizer would discard', () => {
    const input = bundle(); input.tree.htmlCache = 'x'.repeat(65 * 1024);
    expect(failure(input).code).toBe('tree-limits');
  });

  it('enforces the combined byte budget', () => {
    const input = bundle(); input.tree.htmlCache = 'x'.repeat(81 * 1024);
    expect(failure(input).code).toBe('limits');
  });

  it('keeps the snapshot budget independent from the total budget', () => {
    const input = bundle(); input.globals.extra = 'x'.repeat(33 * 1024);
    expect(failure(input)).toMatchObject({ code: 'snapshot', snapshotCode: 'limits' });
  });

  it('enforces total value count', () => {
    const input = bundle(); input.tree.htmlCache = Array(5001).fill(0);
    expect(failure(input).code).toBe('limits');
  });

  it('enforces the native element count', () => {
    const input = bundle(); input.tree.elements = Array.from({ length: 40 }, (_, n) => ({ id: `n${n}`, elType: 'e-div-block', settings: {}, styles: {}, elements: [] }));
    expect(failure(input).code).toBe('too-many-elements');
  });

  it('enforces element depth separately from JSON depth', () => {
    const input = bundle(); let node = input.tree;
    for (let n = 0; n < 6; n++) { const child = { id: `d${n}`, elType: 'e-div-block', settings: {}, styles: {}, elements: [] }; node.elements = [child]; node = child; }
    expect(failure(input).code).toBe('too-deep');
  });

  it.each(['image', 'link', 'font', 'css', 'unknown'])('does not widen the tree for %s', kind => {
    const input = bundle();
    if (kind === 'image') input.tree.elements[0].widgetType = 'e-image';
    if (kind === 'link') input.tree.elements[2].settings.link = { $$type: 'link', value: { url: 'https://example.test' } };
    if (kind === 'font') input.tree.styles['e-f01root-s1'].variants[0].props['font-family'] = { $$type: 'string', value: 'Paid' };
    if (kind === 'css') input.tree.styles['e-f01root-s1'].variants[0].custom_css = 'body{display:none}';
    if (kind === 'unknown') input.tree.run = 'script';
    expect(failure(input).code).toBe('tree');
  });

  it('default sanitizer still refuses global class refs and the bundle-only unset shape', () => {
    const input = bundle();
    expect(sanitizeAtomicTree(input.tree).ok).toBe(false);
    delete input.tree.styles['e-f01root-s1'].variants[0].props.background;
    expect(sanitizeAtomicTree(input.tree)).toMatchObject({ ok: false, code: 'class-reference' });
    expect(parseGlobalBundle(input).ok).toBe(true);
  });

  it('returns closed errors without echoing unknown payload names or text', () => {
    const input = bundle(); input.tree['SECRET_PAYLOAD_NAME'] = 'SECRET_TEXT';
    const result = failure(input);
    expect(result).toEqual({ ok: false, code: 'tree', treeCode: 'element-key' });
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });

  it.skipIf(!process.env.WM_GLOBAL_BUNDLE_FILE)('optionally validates the own native export without committing its bytes', () => {
    const exported = JSON.parse(readFileSync(process.env.WM_GLOBAL_BUNDLE_FILE!, 'utf8'));
    const result = parseGlobalBundle({ tree: exported.content[0], globals: { global_classes: exported.global_classes, global_variables: exported.global_variables } });
    if (!result.ok) throw Error(JSON.stringify(result));
    expect(result.counts).toMatchObject({ elements: 4, globalClasses: 1, variables: 1, globalClassReferences: 1 });
    expect(result.normalized.tree.length).toBe(1);
    expect(result.elementVersions).toHaveLength(4);
    expect(result.bundle.tree.version).toBe('0.0');
  });
});
