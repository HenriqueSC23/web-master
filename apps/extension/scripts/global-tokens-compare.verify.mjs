// Offline checks for the fail-closed keyed comparator (node --test; outside the Vitest glob).
// Synthetic snapshots only: no WordPress, browser, Docker, REST or private files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compareKeyed, keyedVerdict, parseAllow } from './global-tokens-journey.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'global-tokens-journey.mjs');
const h = c => ({ sha: c.repeat(64), bytes: 10 });
const post = (type, meta = {}) => ({ type, status: 'publish', parent: 0, titleSha: 'a'.repeat(64), contentSha: 'b'.repeat(64), meta });
const base = () => ({
  a: { kit: 4, posts: { 4: post('elementor_library', { _elementor_global_variables: [h('1')] }), 66: post('page', { _elementor_data: [h('2')] }) },
    options: { elementor_active_kit: h('3') } },
  b: { kit: 4, posts: { 4: post('elementor_library', { _elementor_global_variables: [h('4')], _elementor_css: [h('5')] }),
    134: post('page', { _elementor_data: [h('6')], _elementor_css: [h('7')] }), 135: post('page', { _elementor_data: [h('8')] }),
    136: post('e_global_class', { _elementor_global_class_data: [h('9')] }), 141: post('elementor_library', []) },
    options: { _elementor_design_system_sync_css_meta: h('a'), elementor_atomic_cache_validity__global: h('b') } },
});
const run = (mutate, allow = new Set()) => {
  const before = base(), after = base(); mutate(after);
  const result = compareKeyed(before, after, allow);
  return { result, ...keyedVerdict(result) };
};

test('repro 1: a new post b:999999 is FAIL, not exit 0', () => {
  const r = run(s => { s.b.posts['999999'] = post('page'); });
  assert.equal(r.verdict, 'FAIL'); assert.equal(r.exitCode, 2); assert.deepEqual(r.result.added, [{ key: 'b:999999', type: 'page' }]);
});

test('repro 2/3: foreign options containing design_system_sync/promotion are not swallowed', () => {
  for (const name of ['foreign_design_system_sync_config', 'foreign_promotion_security_config', 'x_upsell', '_elementor_global_css']) {
    const r = run(s => { s.b.options[name] = h('c'); });
    assert.equal(r.verdict, 'FAIL', name); assert.equal(r.exitCode, 2);
    assert.deepEqual(r.result.changed.map(e => e.key), [`b:option:${name}`]);
    assert.equal(r.result.derived.length + r.result.housekeeping.length, 0);
  }
});

test('repro: global store and housekeeping are REVIEW (exit 3), never PASS by absence of changed', () => {
  const store = run(s => { s.b.posts[4].meta._elementor_global_variables = [h('d')]; s.b.posts[4].meta._elementor_css = [h('e')]; });
  assert.equal(store.verdict, 'REVIEW'); assert.equal(store.exitCode, 3); assert.equal(store.result.globalStore.length, 1);
  const promo = run(s => { s.a.options._elementor_v4_promotions = h('d'); });
  assert.equal(promo.verdict, 'REVIEW'); assert.deepEqual(promo.result.housekeeping.map(e => e.key), ['a:option:_elementor_v4_promotions']);
  const migration = run(s => { s.b.posts[141].meta = { _elementor_migrations_state_d2a1: [h('d')] }; });
  assert.equal(migration.verdict, 'REVIEW'); assert.deepEqual(migration.result.housekeeping.map(e => e.key), ['b:141']);
  // Store meta outside the active kit, or mixed with an unknown meta, fails.
  assert.equal(run(s => { s.b.posts[141].meta = { _elementor_global_variables: [h('d')] }; }).verdict, 'FAIL');
  assert.equal(run(s => { Object.assign(s.b.posts[4].meta, { _elementor_global_variables: [h('d')], _foreign: [h('e')] }); }).verdict, 'FAIL');
  assert.equal(run(s => { s.b.posts[141].meta = { _elementor_migrations_state_foreign: [h('d')] }; }).verdict, 'FAIL');
});

test('unknown meta, removed post, active kit and missing site fail', () => {
  assert.equal(run(s => { s.b.posts[136].meta._elementor_global_class_data = [h('d')]; }).verdict, 'FAIL');
  assert.equal(run(s => { s.b.posts[136].meta._unknown = [h('d')]; }).verdict, 'FAIL');
  assert.equal(run(s => { s.b.posts[134].status = 'draft'; }).verdict, 'FAIL');
  const removed = run(s => { delete s.b.posts[136]; });
  assert.equal(removed.verdict, 'FAIL'); assert.deepEqual(removed.result.removed, [{ key: 'b:136', type: 'e_global_class' }]);
  assert.equal(run(s => { s.b.kit = 999; s.b.posts[999] = undefined; delete s.b.posts[999]; }).verdict, 'FAIL');
  assert.equal(run(s => { s.a.options.elementor_active_kit = h('d'); }).verdict, 'FAIL');
  const missing = run(s => { delete s.a; });
  assert.equal(missing.verdict, 'FAIL'); assert.deepEqual(missing.result.invalid, [{ key: 'a', reason: 'site-missing' }]);
  assert.equal(run(s => { s.c = base().a; }).verdict, 'FAIL');
});

test('original equality passes; explicit derived cache passes and is listed', () => {
  const same = run(() => {});
  assert.equal(same.verdict, 'PASS'); assert.equal(same.exitCode, 0);
  const derived = run(s => {
    s.b.posts[134].meta._elementor_css = [h('d')]; s.b.posts[135].meta._elementor_element_cache = [h('d')];
    s.b.posts[134].meta._elementor_page_assets = [h('d')];
    s.b.options.elementor_atomic_cache_validity__global = h('d'); s.b.options.elementor_atomic_styles_fonts_x = h('d');
    s.b.options['elementor_atomic_styles_fonts-abc'] = h('d'); s.b.options._elementor_assets_data = h('d');
    s.b.options['elementor-custom-breakpoints-files'] = h('d'); delete s.b.options._elementor_design_system_sync_css_meta;
  });
  // elementor_atomic_styles_fonts_x is not the exact "elementor_atomic_styles_fonts-" prefix.
  assert.equal(derived.verdict, 'FAIL'); assert.deepEqual(derived.result.changed.map(e => e.key), ['b:option:elementor_atomic_styles_fonts_x']);
  const clean = run(s => {
    s.b.posts[134].meta._elementor_css = [h('d')]; s.b.options['elementor_atomic_styles_fonts-abc'] = h('d');
    s.b.options._elementor_assets_data = h('d'); delete s.b.options._elementor_design_system_sync_css_meta;
  });
  assert.equal(clean.verdict, 'PASS'); assert.equal(clean.exitCode, 0);
  assert.deepEqual(clean.result.derived.map(e => [e.key, e.state ?? e.metas.join()]).sort(), [
    ['b:134', '_elementor_css'], ['b:option:_elementor_assets_data', 'added'],
    ['b:option:_elementor_design_system_sync_css_meta', 'removed'], ['b:option:elementor_atomic_styles_fonts-abc', 'added']]);
});

test('--allow accepts only the declared existing page and never new posts', () => {
  const allow = parseAllow('b:135');
  const target = run(s => { s.b.posts[135].meta._elementor_data = [h('d')]; s.b.posts[135].status = 'draft'; }, allow);
  assert.equal(target.verdict, 'PASS'); assert.deepEqual(target.result.allowed.map(e => e.key), ['b:135']);
  assert.equal(run(s => { s.b.posts[134].meta._elementor_data = [h('d')]; }, allow).verdict, 'FAIL');
  assert.equal(run(s => { s.a.posts[66].meta._elementor_data = [h('d')]; }, parseAllow('b:66')).verdict, 'FAIL');
  assert.equal(run(s => { s.b.posts[135].type = 'post'; }, allow).verdict, 'FAIL');
  assert.equal(run(s => { s.b.posts[999] = post('page'); }, parseAllow('b:999')).verdict, 'FAIL');
  for (const bad of ['b135', 'b:0', 'b:1x', 'B:135', 'b:135;rm']) assert.throws(() => parseAllow(bad));
  assert.equal(parseAllow('').size, 0);
});

test('malformed snapshots close without echoing raw values', () => {
  const secret = 'RAW_SECRET_VALUE_should_not_echo';
  const cases = [
    s => { s.b.posts[134].meta = secret; },
    s => { s.b.posts[secret] = post('page'); },
    s => { s.b.kit = secret; },
    s => { s.b.options = [secret]; },
    s => { s.b.options[`${secret} with spaces`] = h('d'); },
    s => { s.b.posts[135].type = { x: secret }; },
  ];
  for (const mutate of cases) {
    const r = run(mutate);
    assert.equal(r.verdict, 'FAIL'); assert.equal(r.result.invalid.length, 1);
    assert.ok(!JSON.stringify(r).includes(secret));
  }
  for (const bad of [null, [], 'x', 5]) assert.equal(keyedVerdict(compareKeyed(bad, base())).verdict, 'FAIL');
  assert.equal(keyedVerdict(null).verdict, 'FAIL');
});

test('CLI exit codes: PASS 0, REVIEW 3, FAIL 2, malformed input 2 without raw content', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-compare-verify-'));
  try {
    const write = (name, value) => { const f = path.join(dir, name); fs.writeFileSync(f, typeof value === 'string' ? value : JSON.stringify(value)); return f; };
    const b = write('before.json', base());
    const cli = (current, ...extra) => spawnSync(process.execPath, [script, 'compare', '--baseline', b, '--current', current, ...extra], { encoding: 'utf8', windowsHide: true });
    const store = base(); store.b.posts[4].meta._elementor_global_variables = [h('d')];
    const added = base(); added.b.posts['999999'] = post('page');
    const page = base(); page.b.posts[135].meta._elementor_data = [h('d')];
    const cases = [[write('same.json', base()), [], 0, 'PASS'], [write('store.json', store), [], 3, 'REVIEW'],
      [write('added.json', added), ['--allow', 'b:135'], 2, 'FAIL'], [write('page.json', page), ['--allow', 'b:135'], 0, 'PASS'],
      [write('page2.json', page), [], 2, 'FAIL'], [write('bad.json', '{"RAW_SECRET_VALUE":'), [], 2, 'FAIL'],
      [path.join(dir, 'missing.json'), [], 2, 'FAIL'], [write('same2.json', base()), ['--allow', 'b:135;x'], 2, 'FAIL']];
    for (const [file, extra, code, verdict] of cases) {
      const p = cli(file, ...extra);
      assert.equal(p.status, code, path.basename(file)); assert.equal(JSON.parse(p.stdout).verdict, verdict);
      assert.ok(!p.stdout.includes('RAW_SECRET_VALUE') && !p.stderr.includes('RAW_SECRET_VALUE'));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
