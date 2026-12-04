import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asSerialized, createFakeEditor } from '../test/fake-editor';
import f01 from '../native/fixtures/f01.json';
import { captureGlobalSelectionInPage } from './capture-page';
import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { SUBSET_LIMITS } from '../native/atomic-subset';
import { BUNDLE_LIMITS, parseGlobalBundle } from './bundle';
import { SNAPSHOT_LIMITS } from './snapshot';

const g = globalThis as any;
const capture = asSerialized(captureGlobalSelectionInPage);
const classId = 'g-123abcd';
const classId2 = 'g-123abce';
const variableId = 'e-gv-123abcd';
const unusedId = 'e-gv-123abce';
const variable = { label: 'wm-blue', type: 'global-color-variable', value: '#123456', order: 0 };
const style = (id = classId, props: Record<string, any> = {}) => ({
  id, label: 'wm-card', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props, custom_css: null }],
});
const withVariable = () => style(classId, { color: { $$type: 'global-color-variable', value: variableId } });

function setup(options: { postId?: number; href?: string; globals?: boolean } = {}) {
  const postId = options.postId ?? 66;
  const fake = createFakeEditor({
    postId,
    href: options.href ?? `http://127.0.0.1:${postId === 66 ? 8086 : 8087}/wp-admin/post.php?post=${postId}&action=elementor`,
  });
  fake.doc.editor = { isChanged: false };
  fake.win.top = fake.win;
  const tree = structuredClone(f01) as any;
  tree.version = '0.0';
  tree.editSettings = { secret: 'editor-only' };
  if (options.globals !== false) tree.settings.classes.value.push(classId);
  const selected = fake.add(tree);
  fake.select(tree.id);
  const api = vi.fn(async ({ path }: { path: string }): Promise<any> => {
    if (path.startsWith('/elementor/v1/global-classes/styles?ids=')) {
      return { data: { [classId]: withVariable() }, meta: { order: [classId] } };
    }
    if (path === '/elementor/v1/variables/list') {
      return { success: true, data: { variables: { [variableId]: variable, [unusedId]: { ...variable, label: 'unused' } }, watermark: 73, total: 2 } };
    }
    throw new Error('unexpected read');
  });
  fake.win.wp = { apiFetch: api };
  g.window = fake.win;
  return { ...fake, selected, api };
}

afterEach(() => { delete g.window; vi.useRealTimers(); });

describe('captureGlobalSelectionInPage (serialized MAIN function, not WordPress integration)', () => {
  it('captures only referenced dependencies and preserves per-node version, not editor state', async () => {
    const fake = setup();
    const result = await capture({ postId: 66 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.documentId).toBe(66);
    expect(result.sourceId).toBe('f01root');
    expect(result.sourceWatermark).toBe(73);
    const bundle = JSON.parse(result.bundleJson);
    expect(bundle.tree.version).toBe('0.0');
    expect(bundle.tree.editSettings).toBeUndefined();
    expect(bundle.globals.global_classes).toEqual({ items: { [classId]: withVariable() }, order: [classId] });
    expect(bundle.globals.global_variables).toEqual({ data: { [variableId]: variable }, watermark: 0, version: 1 });
    expect(result.bundleJson).not.toContain('unused');
    expect(fake.api.mock.calls.map(([arg]) => arg)).toEqual([
      { path: `/elementor/v1/global-classes/styles?ids=${classId}&context=preview`, method: 'GET', signal: expect.any(AbortSignal) },
      { path: '/elementor/v1/variables/list', method: 'GET', signal: expect.any(AbortSignal) },
    ]);
    expect(fake.win.$e.calls).toEqual([]);
  });

  it('does not fetch a collection when the selection has no global dependencies', async () => {
    const fake = setup({ globals: false });
    const result = await capture({ postId: 66 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.parse(result.bundleJson).globals).toEqual({
      global_classes: { items: {}, order: [] }, global_variables: { data: {}, watermark: 0, version: 1 },
    });
    expect(result.sourceWatermark).toBeNull();
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('uses authoritative order and excludes unrelated classes returned by the page', async () => {
    const fake = setup();
    fake.selected.model.attrs.settings.classes.value.push(classId2);
    fake.api.mockResolvedValueOnce({ data: { [classId]: style(), [classId2]: style(classId2), 'g-fffffff': style('g-fffffff') }, meta: { order: [classId2, classId] } });
    const result = await capture({ postId: 66 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.parse(result.bundleJson).globals.global_classes).toEqual({ items: { [classId2]: style(classId2), [classId]: style() }, order: [classId2, classId] });
    expect(fake.api).toHaveBeenCalledTimes(1);
  });

  it('refuses a variable in a used local style before any request (not supported in this cut)', async () => {
    const fake = setup({ globals: false });
    fake.selected.model.attrs.styles['e-f01root-s1'].variants[0].props.color = { $$type: 'global-color-variable', value: variableId };
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'unsupported' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('refuses a variable even in an unused local style, as the bundle does', async () => {
    const fake = setup({ globals: false });
    fake.selected.model.attrs.styles['e-unused-style'] = {
      ...style('e-unused-style'),
      variants: [{ meta: { breakpoint: 'desktop', state: null }, props: { color: { $$type: 'global-color-variable', value: unusedId } }, custom_css: null }],
    };
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'unsupported' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it.each([
    [66, 'http://localhost:8086/wp-admin/post.php?action=elementor&post=66'],
    [134, 'http://127.0.0.1:8087/wp-admin/post.php?post=134&action=elementor'],
    [135, 'http://localhost:8087/wp-admin/post.php?post=135&action=elementor'],
  ])('allows only fixed owned lab targets (%i)', async (postId, href) => {
    setup({ postId, href, globals: false });
    expect((await capture({ postId })).ok).toBe(true);
  });

  it.each([
    'https://127.0.0.1:8086/wp-admin/post.php?post=66&action=elementor',
    'http://127.0.0.1:8087/wp-admin/post.php?post=66&action=elementor',
    'http://127.0.0.1:8086/wp-admin/post.php?post=66&post=66&action=elementor',
    'http://127.0.0.1:8086/wp-admin/post.php?post=066&action=elementor',
    'http://127.0.0.1:8086/wp-admin/post.php?post=66&action=elementor&extra=1',
    'http://127.0.0.1:8086/wp-admin/post.php?post=66&action=elementor#x',
    'http://user@127.0.0.1:8086/wp-admin/post.php?post=66&action=elementor',
    'http://evil.test:8086/wp-admin/post.php?post=66&action=elementor',
    'http://127.0.0.1:8086/wp-admin/post.php/?post=66&action=elementor',
  ])('refuses a widened location before any request (%s)', async href => {
    const fake = setup({ href });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'location' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('refuses frames, missing capabilities, wrong documents and dirty documents', async () => {
    const fake = setup();
    fake.win.top = {};
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'frame' });
    fake.win.top = fake.win;
    fake.doc.editor.isChanged = true;
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'dirty' });
    fake.doc.editor.isChanged = false;
    delete fake.win.wp;
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'capability' });
    fake.win.wp = { apiFetch: fake.api };
    fake.switchDocument();
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'document' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('never reads cookie, session configuration or a generic native command', async () => {
    const fake = setup();
    for (const key of ['document', 'wpApiSettings', 'elementorCommon', '$e']) {
      Object.defineProperty(fake.win, key, { get: () => { throw new Error(`secret ${key}`); } });
    }
    expect((await capture({ postId: 66 })).ok).toBe(true);
  });

  it('rejects extra input, accessors and unsafe class IDs without requests', async () => {
    const fake = setup();
    expect(await capture({ postId: 66, command: 'anything' } as any)).toEqual({ ok: false, code: 'input' });
    const getter = vi.fn(() => 66);
    expect(await capture(Object.defineProperty({}, 'postId', { get: getter, enumerable: true }) as any)).toEqual({ ok: false, code: 'input' });
    expect(getter).not.toHaveBeenCalled();
    fake.selected.model.attrs.settings.classes.value = ['g-x&context=frontend'];
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'class-reference' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('requires one owned container, not a widget, document root or foreign selection', async () => {
    const fake = setup();
    fake.select('f01head');
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'selection' });
    fake.select('document');
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'selection' });
    fake.select(null);
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'selection' });
    fake.select('f01root');
    fake.selected.parent = { parent: null };
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'selection' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it.each([
    { data: { [classId]: null }, meta: { order: [classId] } },
    { data: { [classId]: style() }, meta: { order: [] } },
    { data: { [classId]: style() }, meta: { order: [classId, classId] } },
    { data: { [classId]: style() }, meta: { order: ['g-fffffff'] } },
  ])('does not resurrect missing/deleted preview classes using frontend', async response => {
    const fake = setup();
    fake.api.mockResolvedValueOnce(response);
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'class-reference' });
    expect(fake.api).toHaveBeenCalledTimes(1);
    expect(fake.api.mock.calls[0]![0].path).toContain('context=preview');
  });

  it.each([
    {},
    { [variableId]: { ...variable, deleted_at: '2026-01-01' } },
    { [variableId]: { ...variable, type: 'global-font-variable' } },
  ])('refuses missing, deleted or unsupported referenced variables', async variables => {
    const fake = setup();
    fake.api.mockResolvedValueOnce({ data: { [classId]: withVariable() }, meta: { order: [classId] } });
    fake.api.mockResolvedValueOnce({ success: true, data: { variables, watermark: 1 } });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'variable-reference' });
  });

  it('refuses unsupported widget, active link, custom CSS, media and font references before RPC', async () => {
    const cases = [
      (f: ReturnType<typeof setup>) => { f.selected.model.children[0].attrs.widgetType = 'e-image'; },
      (f: ReturnType<typeof setup>) => { f.selected.model.children[2].attrs.settings.link = { $$type: 'link', value: { destination: 'https://evil.test' } }; },
      (f: ReturnType<typeof setup>) => { f.selected.model.attrs.styles['e-f01root-s1'].variants[0].custom_css = 'body{}'; },
      (f: ReturnType<typeof setup>) => { f.selected.model.attrs.styles['e-f01root-s1'].variants[0].props.font = { $$type: 'global-font-variable', value: variableId }; },
    ];
    for (const change of cases) {
      const fake = setup();
      change(fake);
      expect((await capture({ postId: 66 })).ok).toBe(false);
      expect(fake.api).not.toHaveBeenCalled();
    }
  });

  it('bounds model count, depth, tree bytes and class count before requests', async () => {
    let fake = setup();
    for (let i = 0; i < 40; i++) fake.add({ id: `child${i}`, elType: 'e-div-block', settings: {}, elements: [] }, 'f01root');
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    fake = setup();
    let parent = 'f01root';
    for (let i = 0; i < 6; i++) { fake.add({ id: `deep${i}`, elType: 'e-div-block', settings: {}, elements: [] }, parent); parent = `deep${i}`; }
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    fake = setup();
    fake.selected.model.children[0].attrs.settings.title.value = 'é'.repeat(40_000);
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    fake = setup();
    fake.selected.model.attrs.settings.classes.value = Array.from({ length: 11 }, (_, i) => `g-${i.toString(16).padStart(7, '0')}`);
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('does not invoke JSON accessors or custom toJSON on a returned graph', async () => {
    const fake = setup();
    const getter = vi.fn(() => 'unsafe');
    fake.selected.model.toJSON = () => Object.defineProperty({}, 'id', { get: getter, enumerable: true });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'unsupported' });
    expect(getter).not.toHaveBeenCalled();
    fake.selected.model.toJSON = () => ({ toJSON: getter });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'unsupported' });
    expect(getter).not.toHaveBeenCalled();
  });

  it('refuses cycles, sparse arrays, prototypes and a forged JSON tree exceeding model depth', async () => {
    const bad: any[] = [];
    const cycle: any = { value: null };
    cycle.value = cycle;
    bad.push(cycle, new Date(), { elements: new Array(4) }, { value: Number.POSITIVE_INFINITY });
    for (const value of bad) {
      const fake = setup();
      fake.selected.model.toJSON = () => value;
      expect((await capture({ postId: 66 })).ok).toBe(false);
      expect(fake.api).not.toHaveBeenCalled();
    }
    const fake = setup();
    const tree: any = structuredClone(f01);
    let cursor = tree;
    for (let i = 0; i < 6; i++) {
      cursor.elements = [{ id: `deep${i}`, elType: 'e-div-block', settings: {}, elements: [] }];
      cursor = cursor.elements[0];
    }
    fake.selected.model.toJSON = () => tree;
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    expect(fake.api).not.toHaveBeenCalled();
  });

  it('bounds used variable count and the portable globals independently from API bytes', async () => {
    let fake = setup();
    const props = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [
      `prop${i}`, { $$type: 'global-color-variable', value: `e-gv-${i.toString(16).padStart(7, '0')}` },
    ]));
    fake.api.mockResolvedValueOnce({ data: { [classId]: style(classId, props) }, meta: { order: [classId] } });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    expect(fake.api).toHaveBeenCalledTimes(1);
    fake = setup();
    fake.api.mockResolvedValueOnce({ data: { [classId]: { ...style(), label: 'x'.repeat(33 * 1024) } }, meta: { order: [classId] } });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
    expect(fake.api).toHaveBeenCalledTimes(1);
  });

  it('bounds the combined envelope even when tree and globals each fit their budgets', async () => {
    const fake = setup();
    fake.selected.model.children[0].attrs.settings.title.value = 'x'.repeat(52 * 1024);
    fake.api.mockResolvedValueOnce({ data: { [classId]: { ...style(), label: 'x'.repeat(29 * 1024) } }, meta: { order: [classId] } });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
  });

  it('bounds hostile API responses and returns no raw error content', async () => {
    const fake = setup();
    fake.api.mockRejectedValueOnce(new Error('private response content'));
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'readback' });
    fake.api.mockResolvedValueOnce({ data: { [classId]: { ...style(), label: 'x'.repeat(90_000) } }, meta: { order: [classId] } });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'too-large' });
  });

  it.each(['document', 'selection', 'dirty', 'tree', 'href'])('rejects a changed %s while the read was pending', async change => {
    const fake = setup();
    fake.api.mockImplementationOnce(async () => {
      if (change === 'document') fake.switchDocument();
      if (change === 'selection') fake.select('f01head');
      if (change === 'dirty') fake.doc.editor.isChanged = true;
      if (change === 'tree') fake.selected.model.children[0].attrs.settings.title.value = 'changed';
      if (change === 'href') fake.win.location.href += '#changed';
      return { data: { [classId]: style() }, meta: { order: [classId] } };
    });
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'navigated' });
  });

  it('times out even when the native API ignores AbortSignal', async () => {
    vi.useFakeTimers();
    const fake = setup();
    fake.api.mockImplementationOnce(() => new Promise(() => {}));
    const pending = capture({ postId: 66 });
    await vi.advanceTimersByTimeAsync(8_001);
    expect(await pending).toEqual({ ok: false, code: 'timeout' });
    expect((fake.api.mock.calls[0]![0] as any).signal.aborted).toBe(true);
  });

  it('has no generic executor, rendered DOM reconstruction, imports or session extraction', () => {
    const source = captureGlobalSelectionInPage.toString();
    expect(source).not.toMatch(/\b(?:eval|fetch|XMLHttpRequest|postMessage|querySelector)\s*\(|\b(?:cookie|wpApiSettings)\b|\bimport\s*\(/);
    expect(source).not.toContain('$e.run');
    expect(source).not.toContain('elementorCommon');
  });

  // Real artifacts from scripts/global-tokens-capture.mjs stay private/ignored; never committed.
  // WM_GLOBAL_CAPTURE_FILES=<A66.private.json>;<B135.private.json> (path-delimited list).
  it.skipIf(!process.env.WM_GLOBAL_CAPTURE_FILES)('optionally re-runs the current MAIN function over the real captured shapes (offline)', async () => {
    // No browser: the real tree is the model, the real class/variable the GET answers. The current
    // (tightened) rules must still accept them and reproduce the same bundle.
    for (const file of process.env.WM_GLOBAL_CAPTURE_FILES!.split(';').filter(Boolean)) {
      const captured = JSON.parse(readFileSync(file, 'utf8'));
      const real = JSON.parse(captured.bundleJson);
      const postId = captured.documentId;
      const fake = createFakeEditor({ postId, href: `http://127.0.0.1:${postId === 66 ? 8086 : 8087}/wp-admin/post.php?post=${postId}&action=elementor` });
      fake.doc.editor = { isChanged: false };
      fake.win.top = fake.win;
      fake.add(structuredClone(real.tree));
      fake.select(real.tree.id);
      const [variableKey] = Object.keys(real.globals.global_variables.data);
      fake.win.wp = { apiFetch: vi.fn(async ({ path }: { path: string }) => path.startsWith('/elementor/v1/global-classes/styles?ids=')
        ? { data: structuredClone(real.globals.global_classes.items), meta: { order: [...real.globals.global_classes.order] } }
        : { success: true, data: { variables: { [variableKey!]: structuredClone(real.globals.global_variables.data[variableKey!]) }, watermark: captured.sourceWatermark } }) };
      g.window = fake.win;
      const again = await capture({ postId });
      if (!again.ok) throw Error(again.code);
      expect(again.sourceId).toBe(captured.sourceId);
      expect(JSON.parse(again.bundleJson)).toEqual(real);
    }
  });

  it.skipIf(!process.env.WM_GLOBAL_CAPTURE_FILES)('optionally validates the real captured bundles without committing their bytes', () => {
    const files = process.env.WM_GLOBAL_CAPTURE_FILES!.split(';').filter(Boolean);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const captured = JSON.parse(readFileSync(file, 'utf8'));
      expect(captured.ok).toBe(true);
      const input = JSON.parse(captured.bundleJson);
      const result = parseGlobalBundle(input);
      if (!result.ok) throw Error(JSON.stringify(result));
      expect(result.counts).toMatchObject({ elements: 4, globalClasses: 1, variables: 1, globalClassReferences: 1 });
      // No silent normalization: only the documented native empty-background wrapper may be
      // dropped, exactly where reported (pre-order element / style / variant ordinals).
      expect(result.normalized.snapshot).toEqual([]);
      const expected = structuredClone(input);
      const nodes: any[] = [];
      const walk = (node: any) => { nodes.push(node); node.elements.forEach(walk); };
      walk(expected.tree);
      for (const n of result.normalized.tree) {
        expect(n.code).toBe('empty-background-unset');
        const props = (Object.values(nodes[n.element].styles) as any[])[n.style].variants[n.variant].props;
        expect([{ $$type: 'background', value: [] }, { $$type: 'background', value: {} }, { $$type: 'background', value: { color: null } }])
          .toContainEqual(props.background);
        delete props.background;
      }
      const diffs: string[] = [];
      const compare = (a: any, b: any, at: string): void => {
        if (a && b && typeof a === 'object' && typeof b === 'object') {
          for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
            if (!Object.hasOwn(b, key)) diffs.push(`-${at}.${key}=${JSON.stringify(a[key])}`);
            else if (!Object.hasOwn(a, key)) diffs.push(`+${at}.${key}=${JSON.stringify(b[key])}`);
            else compare(a[key], b[key], `${at}.${key}`);
          }
        } else if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`~${at}`);
      };
      compare(expected, result.bundle, '');
      // The unchanged sanitizer rebuilds elements: default-only editor flags are dropped and
      // absent custom_css becomes null (non-default values are refused, never dropped). It is NOT
      // listed in `omitted`; assert the closed set so nothing else (and nothing in globals) differs.
      const allowed = /^(?:-\.tree(?:\.elements\.\d+)*\.(?:isInner=false|isLocked=false|interactions=\[\]|editor_settings=\[\])|\+\.tree(?:\.elements\.\d+)*\.styles\.e-[a-z0-9]+-[a-z0-9]+\.variants\.\d+\.custom_css=null)$/;
      expect(diffs.filter(d => !allowed.test(d))).toEqual([]);
      expect(result.bundle.globals).toEqual(input.globals);
      expect(result.omitted).toEqual([]);
      console.info(JSON.stringify({ omittedDefaults: diffs.length }));
      expect(result.bundle.tree.id).toBe(captured.sourceId);
      console.info(JSON.stringify({ file: file.split(/[\/]/).pop(), counts: result.counts, normalized: result.normalized, elementVersions: result.elementVersions.length, types: result.types }));
    }
  });

});

// Contract: what MAIN returns must be what the worker-side parser accepts, and both must refuse
// the same shapes/limits. MAIN cannot import these constants; the suite pins them instead.
const REMOVE = { remove: ['defaultEditSettings', 'editSettings', 'htmlCache'] };
const countValues = (v: any): number => v !== null && typeof v === 'object'
  ? 1 + Object.values(v).reduce<number>((n, c) => n + countValues(c), 0) : 1;
const depthOf = (v: any): number => v !== null && typeof v === 'object'
  ? 1 + Math.max(0, ...Object.values(v).map(depthOf)) : 0;
const fits = (value: unknown, limits: PayloadLimits): boolean => {
  try { assertBoundedJsonValue(value, limits); return true; } catch { return false; }
};
const snapshotOf = () => ({
  global_classes: { items: { [classId]: withVariable() }, order: [classId] },
  global_variables: { data: { [variableId]: variable }, watermark: 0, version: 1 },
});

describe('capture → parseGlobalBundle contract (unit, not WordPress integration)', () => {
  it('a captured bundle with a class and its variable parses with exact closure and references', async () => {
    setup();
    const result = await capture({ postId: 66 });
    if (!result.ok) throw Error(result.code);
    const captured = JSON.parse(result.bundleJson);
    const parsed = parseGlobalBundle(captured);
    if (!parsed.ok) throw Error(JSON.stringify(parsed));
    expect(parsed.counts).toEqual({ elements: 4, globalClasses: 1, variables: 1, globalClassReferences: 1, variableReferences: 1 });
    expect(parsed.bundle.globals).toEqual(captured.globals);
    expect((parsed.bundle.tree.settings as any).classes?.value).toEqual(['e-f01root-s1', classId]);
    expect(parsed.elementVersions).toEqual([{ element: 0, version: '0.0' }]);
    expect(parsed.normalized).toEqual({ tree: [], snapshot: [] });
  });

  it('a capture without global dependencies also parses', async () => {
    setup({ globals: false });
    const result = await capture({ postId: 66 });
    if (!result.ok) throw Error(result.code);
    const parsed = parseGlobalBundle(JSON.parse(result.bundleJson));
    expect(parsed.ok && parsed.counts).toMatchObject({ elements: 4, globalClasses: 0, variables: 0 });
  });

  it.each(['used', 'unused'])('local-style variable (%s): capture refuses early, parser refuses the same tree', async which => {
    const fake = setup();
    const styles = fake.selected.model.attrs.styles;
    const ref = { $$type: 'global-color-variable', value: variableId };
    if (which === 'used') styles['e-f01root-s1'].variants[0].props.color = ref;
    else styles['e-f01root-x1'] = { ...style('e-f01root-x1', { color: ref }), label: 'local' };
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'unsupported' });
    expect(fake.api).not.toHaveBeenCalled();
    expect(parseGlobalBundle({ tree: fake.selected.model.toJSON(REMOVE), globals: snapshotOf() }))
      .toMatchObject({ ok: false, code: 'local-variable-unsupported' });
  });

  it('a global reference in element settings is refused early and by the parser', async () => {
    const fake = setup();
    fake.selected.model.children[0].attrs.settings.title = { $$type: 'global-color-variable', value: variableId };
    expect(await capture({ postId: 66 })).toEqual({ ok: false, code: 'unsupported' });
    expect(fake.api).not.toHaveBeenCalled();
    expect(parseGlobalBundle({ tree: fake.selected.model.toJSON(REMOVE), globals: snapshotOf() }).ok).toBe(false);
  });

  it('per-element class references: four pass both sides, five or duplicates are refused by both', async () => {
    const four = ['e-f01root-s1', 'e-f01root-a', 'e-f01root-b', classId];
    let fake = setup();
    fake.selected.model.attrs.settings.classes.value = four;
    const ok = await capture({ postId: 66 });
    expect(ok.ok).toBe(true);
    for (const [value, code] of [[[...four, 'e-f01root-c'], 'too-large'], [['e-f01root-s1', classId, classId], 'class-reference']] as const) {
      fake = setup();
      fake.selected.model.attrs.settings.classes.value = [...value];
      expect(await capture({ postId: 66 })).toEqual({ ok: false, code });
      expect(fake.api).not.toHaveBeenCalled();
      expect(parseGlobalBundle({ tree: fake.selected.model.toJSON(REMOVE), globals: snapshotOf() }))
        .toMatchObject({ ok: false, code: 'tree', treeCode: 'classes' });
    }
  });

  it('pins the inline MAIN caps to the exported worker limits', () => {
    expect(SUBSET_LIMITS).toEqual({ maxBytes: 64 * 1024, maxNodes: 4000, maxDepth: 40 });
    expect(BUNDLE_LIMITS).toEqual({ maxBytes: 80 * 1024, maxNodes: 5000, maxDepth: 48 });
    // MAIN keeps portable globals at 32 KiB/3000/40: same bytes/depth, stricter value count.
    expect(SNAPSHOT_LIMITS).toEqual({ maxBytes: 32 * 1024, maxNodes: 4000, maxDepth: 40 });
    // The MAIN literals are pinned behaviourally by the exact-boundary tests below.
  });

  it.each([0, 1])('tree values: exactly SUBSET_LIMITS.maxNodes passes, +1 is refused (extra %i)', async extra => {
    const fake = setup({ globals: false });
    const styles = fake.selected.model.attrs.styles;
    styles['e-f01root-pad'] = { pad: [] };
    const base = countValues(fake.selected.model.toJSON(REMOVE));
    styles['e-f01root-pad'].pad = Array(SUBSET_LIMITS.maxNodes - base + extra).fill(0);
    const tree = fake.selected.model.toJSON(REMOVE);
    expect(countValues(tree)).toBe(SUBSET_LIMITS.maxNodes + extra);
    expect(fits(tree, SUBSET_LIMITS)).toBe(extra === 0);
    expect(await capture({ postId: 66 })).toEqual(extra === 0 ? expect.objectContaining({ ok: true }) : { ok: false, code: 'too-large' });
  });

  it.each([[0, {}], [1, {}], [0, 0], [1, 0]])('tree depth: SUBSET_LIMITS.maxDepth boundary agrees with the contract (extra %i, leaf %j)', async (extra, leaf) => {
    const fake = setup({ globals: false });
    const styles = fake.selected.model.attrs.styles;
    let k = 0;
    const chain = (n: number): any => (n === 0 ? structuredClone(leaf) : { p: chain(n - 1) });
    do { styles['e-f01root-pad'] = chain(k++); } while (depthOf(fake.selected.model.toJSON(REMOVE)) < SUBSET_LIMITS.maxDepth + extra);
    const tree = fake.selected.model.toJSON(REMOVE);
    expect(depthOf(tree)).toBe(SUBSET_LIMITS.maxDepth + extra);
    expect(fits(tree, SUBSET_LIMITS)).toBe(extra === 0);
    expect((await capture({ postId: 66 })).ok).toBe(extra === 0);
  });

  it.each([0, 1])('tree bytes: exactly SUBSET_LIMITS.maxBytes passes, +1 is refused (extra %i)', async extra => {
    const fake = setup({ globals: false });
    const styles = fake.selected.model.attrs.styles;
    styles['e-f01root-pad'] = { pad: '' };
    const base = new TextEncoder().encode(JSON.stringify(fake.selected.model.toJSON(REMOVE))).length;
    styles['e-f01root-pad'].pad = 'x'.repeat(SUBSET_LIMITS.maxBytes - base + extra);
    const tree = fake.selected.model.toJSON(REMOVE);
    expect(new TextEncoder().encode(JSON.stringify(tree)).length).toBe(SUBSET_LIMITS.maxBytes + extra);
    expect(fits(tree, SUBSET_LIMITS)).toBe(extra === 0);
    expect((await capture({ postId: 66 })).ok).toBe(extra === 0);
  });

  it.each([0, 1])('envelope values: exactly BUNDLE_LIMITS.maxNodes passes, +1 is refused (extra %i)', async extra => {
    const fake = setup();
    fake.selected.model.attrs.styles['e-f01root-pad'] = { pad: Array(2500).fill(0) };
    const tree = fake.selected.model.toJSON(REMOVE);
    const item: any = { ...withVariable(), pad: [] };
    const envelope = () => ({ tree, globals: { global_classes: { items: { [classId]: item }, order: [classId] }, global_variables: { data: { [variableId]: variable }, watermark: 0, version: 1 } } });
    item.pad = Array(BUNDLE_LIMITS.maxNodes - countValues(envelope()) + extra).fill(0);
    const expected = envelope();
    expect(countValues(expected)).toBe(BUNDLE_LIMITS.maxNodes + extra);
    expect(countValues(tree)).toBeLessThanOrEqual(SUBSET_LIMITS.maxNodes);
    expect(countValues(expected.globals)).toBeLessThanOrEqual(3000);
    expect(fits(expected, BUNDLE_LIMITS)).toBe(extra === 0);
    fake.api.mockResolvedValueOnce({ data: { [classId]: item }, meta: { order: [classId] } });
    const result = await capture({ postId: 66 });
    if (extra) expect(result).toEqual({ ok: false, code: 'too-large' });
    else { if (!result.ok) throw Error(result.code); expect(JSON.parse(result.bundleJson)).toEqual(expected); }
  });
});
