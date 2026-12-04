// Offline verification only. No browser, Docker, WordPress or profile deletion.
// node --test apps/extension/scripts/global-tokens-cache.verify.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateCacheMarker, buildCacheReadExpression, cacheLedgerPath, reserveCacheClear, runCacheProbe } from './global-tokens-cache.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const artifacts = path.join(repository, '.local', `global-cache-verify-${randomUUID()}`);
fs.mkdirSync(artifacts, { recursive: true });
function marker() {
  return {
    ready: true, unit: 'Offline nonsecret cache fixture', snapshot: '20261204T163042414460Z', baseline: 'nonsecret-hashes-only.json',
    site: 'b', origin: 'http://127.0.0.1:8087', allowedNativeAction: 'Elementor Tools Clear Files and Data once', maxCacheClicks: 1,
    pageWrites: [], noGlobalStyleValueChanges: true, noNewResources: true,
    target: { post: 135, root: '60632476', classId: 'g-62dbf9b', variableId: 'e-gv-409c867', classLabel: 'DUP_wmf1-g0412-card7', variableLabel: 'DUP_wmf1-g0412-color7', color: '#1F6F5C' },
    control: { post: 134, root: 'dd64060', classId: 'g-2ba113f', variableId: 'e-gv-bacf386', color: '#B0261E' },
    counts: { bClasses: 9, bVariables: 9 }, stopOnUncertainCacheClick: true,
  };
}
function writeMarker(name, value = marker()) {
  const file = path.join(artifacts, name + '.json');
  fs.writeFileSync(file, JSON.stringify(value)); return file;
}
function forbiddenLauncher() {
  let calls = 0;
  return { dependencies: { launch: async () => { calls++; throw new Error('BROWSER_MUST_NOT_START'); } }, calls: () => calls };
}

test('import exposes helpers without opening a browser; valid marker is reconstructed and frozen', () => {
  const input = marker(); const normalized = validateCacheMarker(input);
  assert.deepEqual(normalized, input); assert.notEqual(normalized.target, input.target);
  assert.ok(Object.isFrozen(normalized) && Object.isFrozen(normalized.target) && Object.isFrozen(normalized.pageWrites));
  input.target.classId = 'g-aaaaaaa'; assert.equal(normalized.target.classId, 'g-62dbf9b');
});

test('read expression is limited to five fixed GET paths', () => {
  const expression = buildCacheReadExpression(marker());
  const paths = JSON.parse(expression.match(/Promise\.all\((\[.*\])\.map/)[1]);
  assert.deepEqual(paths, [
    '/elementor/v1/global-classes?context=frontend', '/elementor/v1/global-classes?context=preview', '/elementor/v1/variables/list',
    '/elementor/v1/global-classes/styles?context=frontend&ids=g-62dbf9b,g-2ba113f',
    '/elementor/v1/global-classes/styles?context=preview&ids=g-62dbf9b,g-2ba113f',
  ]);
  assert.match(expression, /method:'GET'/); assert.doesNotMatch(expression, /nonce|cookie|POST|PUT|DELETE|eval\(/i);
});

const malformed = [
  ['false ready', m => { m.ready = false; }], ['string boolean', m => { m.noNewResources = 'true'; }],
  ['page write', m => { m.pageWrites = [{ site: 'b', post: 135 }]; }], ['wrong origin', m => { m.origin = 'https://example.invalid'; }],
  ['another post', m => { m.target.post = 25; }], ['wrong root', m => { m.target.root = 'abcdef1'; }],
  ['script in ID', m => { m.target.classId = "g-x');throw Error('INJECTED');//"; }],
  ['other variable ID', m => { m.control.variableId = 'e-gv-aaaaaaa'; }], ['other label', m => { m.target.variableLabel += '1'; }],
  ['CSS payload', m => { m.target.color = 'red;}body{display:none}'; }], ['wrong count', m => { m.counts.bClasses = 10; }],
  ['missing stop guard', m => { m.stopOnUncertainCacheClick = false; }], ['another action', m => { m.allowedNativeAction = 'arbitrary'; }],
  ['extra command', m => { m.code = 'anything'; }], ['bad snapshot', m => { m.snapshot = '../another'; }],
];
for (const [name, mutate] of malformed) test(`malformed marker refuses before launch: ${name}`, async () => {
  const input = marker(); mutate(input); const file = writeMarker('invalid-' + name.replace(/\W/g, '-'), input);
  const spy = forbiddenLauncher();
  await assert.rejects(runCacheProbe({ mode: 'read', markerFile: file, secretsDir: 'NOT_A_REAL_SECRET_DIR' }, spy.dependencies), /INVALID_CACHE_MARKER/);
  assert.equal(spy.calls(), 0);
});

test('own getter is rejected without invocation', () => {
  const m = marker(); let calls = 0; Object.defineProperty(m.target, 'classId', { enumerable: true, get() { calls++; return 'g-62dbf9b'; } });
  assert.throws(() => validateCacheMarker(m), /INVALID_CACHE_MARKER/); assert.equal(calls, 0);
});

test('malformed JSON and oversize files refuse before launch and do not echo input', async () => {
  for (const [name, content, expected] of [['json', '{PRIVATE_NOT_TO_ECHO', 'INVALID_MARKER_JSON'], ['large', 'PRIVATE_NOT_TO_ECHO'.repeat(600), 'INVALID_MARKER_FILE']]) {
    const file = path.join(artifacts, name + '.json'); fs.writeFileSync(file, content); const spy = forbiddenLauncher();
    await assert.rejects(runCacheProbe({ mode: 'read', markerFile: file, secretsDir: 'NOT_A_REAL_SECRET_DIR' }, spy.dependencies), error => error.message === expected);
    assert.equal(spy.calls(), 0);
  }
});

test('claim is next to canonical marker, exclusive and never overwritten by a repeated claim', async () => {
  const file = writeMarker('once'); const first = reserveCacheClear(file, { evidence: 'first-click' });
  assert.equal(first, fs.realpathSync.native(file) + '.cache-clear-once.json'); const bytes = fs.readFileSync(first, 'utf8');
  assert.throws(() => reserveCacheClear(file, { evidence: 'second-click' }), /CACHE_ALREADY_CLAIMED/);
  assert.equal(fs.readFileSync(first, 'utf8'), bytes);
  const spy = forbiddenLauncher();
  await assert.rejects(runCacheProbe({ mode: 'clear', markerFile: file, secretsDir: 'NOT_A_REAL_SECRET_DIR' }, spy.dependencies), /CACHE_ALREADY_CLAIMED/);
  assert.equal(spy.calls(), 0);
});

test('relative directory aliases from another working directory share the same durable claim', () => {
  const file = writeMarker('alias'); fs.mkdirSync(path.join(artifacts, 'other-worktree'), { recursive: true });
  const alias = path.join(artifacts, 'other-worktree', '..', path.basename(file));
  assert.equal(cacheLedgerPath(file), cacheLedgerPath(alias));
  reserveCacheClear(file, { evidence: 'alias-first', reconciled: true });
  assert.throws(() => reserveCacheClear(alias, { evidence: 'alias-second' }), /CACHE_ALREADY_CLAIMED/);
});

test('an uncertain empty claim stays reserved; no cleanup or retry is attempted', () => {
  const file = writeMarker('uncertain'); const ledger = cacheLedgerPath(file);
  fs.writeFileSync(ledger, '', { flag: 'wx' });
  assert.throws(() => reserveCacheClear(file, { evidence: 'retry' }), /CACHE_ALREADY_CLAIMED/); assert.equal(fs.readFileSync(ledger, 'utf8'), '');
});

test('marker changed after inspection refuses before reserving the click', () => {
  const file = writeMarker('changed');
  assert.throws(() => reserveCacheClear(file, { expectedMarkerSha256: '0'.repeat(64) }), /MARKER_CHANGED/);
  assert.equal(fs.existsSync(cacheLedgerPath(file)), false);
});

test('hard-linked marker aliases are rejected rather than producing independent claims', () => {
  const file = writeMarker('hard-link-source'); const alias = path.join(artifacts, 'hard-link-alias.json');
  fs.linkSync(file, alias);
  assert.throws(() => cacheLedgerPath(file), /INVALID_MARKER_FILE/); assert.throws(() => cacheLedgerPath(alias), /INVALID_MARKER_FILE/);
});
