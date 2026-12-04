// Narrow native cache probe for the owned F1 globals B135/B134 slice (Node 24, no dependencies).
// Importing this module never opens a browser. The CLI supports only `read` and one `clear` claim.
// The durable ledger lives beside the canonical marker, so separate worktrees share the claim.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { check, launch, login, navigate, newTab, openEditor, pause, visibleFn } from './cdp-lab.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_MARKER_BYTES = 8 * 1024;
const EXPECTED_TARGET = Object.freeze({ post: 135, root: '60632476', classId: 'g-62dbf9b', variableId: 'e-gv-409c867', classLabel: 'DUP_wmf1-g0412-card7', variableLabel: 'DUP_wmf1-g0412-color7', color: '#1F6F5C' });
const EXPECTED_CONTROL = Object.freeze({ post: 134, root: 'dd64060', classId: 'g-2ba113f', variableId: 'e-gv-bacf386', color: '#B0261E' });
const MARKER_KEYS = ['ready', 'unit', 'snapshot', 'baseline', 'site', 'origin', 'allowedNativeAction', 'maxCacheClicks', 'pageWrites', 'noGlobalStyleValueChanges', 'noNewResources', 'target', 'control', 'counts', 'stopOnUncertainCacheClick'];
const sha = value => createHash('sha256').update(value).digest('hex');
const failure = code => { throw new Error(code); };
const closedCode = error => error instanceof Error && /^[A-Z][A-Z0-9_]{0,63}$/.test(error.message) ? error.message : 'UNEXPECTED_FAILURE';

function record(value, keys) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && own.every(key => typeof key === 'string' && keys.includes(key)
    && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value'));
}
function exactRecord(value, expected) {
  return record(value, Object.keys(expected)) && Object.entries(expected).every(([key, required]) => value[key] === required);
}

/** Fixed slice, not a general cache/URL executor. Malformed fields are rejected before any launch. */
export function validateCacheMarker(input) {
  try {
    if (!record(input, MARKER_KEYS)) failure('INVALID_CACHE_MARKER');
    if (input.ready !== true || input.site !== 'b' || input.origin !== 'http://127.0.0.1:8087'
      || input.allowedNativeAction !== 'Elementor Tools Clear Files and Data once' || input.maxCacheClicks !== 1
      || input.noGlobalStyleValueChanges !== true || input.noNewResources !== true || input.stopOnUncertainCacheClick !== true) failure('INVALID_CACHE_MARKER');
    if (typeof input.unit !== 'string' || !input.unit.length || input.unit.length > 200
      || typeof input.baseline !== 'string' || !input.baseline.length || input.baseline.length > 1024
      || typeof input.snapshot !== 'string' || !/^\d{8}T\d{12}Z$/.test(input.snapshot)) failure('INVALID_CACHE_MARKER');
    if (!Array.isArray(input.pageWrites) || Object.getPrototypeOf(input.pageWrites) !== Array.prototype
      || input.pageWrites.length !== 0 || Reflect.ownKeys(input.pageWrites).length !== 1) failure('INVALID_CACHE_MARKER');
    if (!exactRecord(input.target, EXPECTED_TARGET) || !exactRecord(input.control, EXPECTED_CONTROL)
      || !exactRecord(input.counts, { bClasses: 9, bVariables: 9 })) failure('INVALID_CACHE_MARKER');
    for (const resource of [input.target, input.control]) {
      if (!/^g-[a-f0-9]{7}$/.test(resource.classId) || !/^e-gv-[a-f0-9]{7}$/.test(resource.variableId)
        || !/^[a-f0-9]{7,8}$/.test(resource.root)) failure('INVALID_CACHE_MARKER');
    }
    return Object.freeze({
      ready: true, unit: input.unit, snapshot: input.snapshot, baseline: input.baseline,
      site: 'b', origin: 'http://127.0.0.1:8087', allowedNativeAction: input.allowedNativeAction,
      maxCacheClicks: 1, pageWrites: Object.freeze([]), noGlobalStyleValueChanges: true, noNewResources: true,
      target: Object.freeze({ ...EXPECTED_TARGET }), control: Object.freeze({ ...EXPECTED_CONTROL }),
      counts: Object.freeze({ bClasses: 9, bVariables: 9 }), stopOnUncertainCacheClick: true,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_CACHE_MARKER') throw error;
    failure('INVALID_CACHE_MARKER');
  }
}

/** Literal allowed routes, safely serialized even after the independent marker validation. */
export function buildCacheReadExpression(input) {
  const marker = validateCacheMarker(input);
  const ids = [marker.target.classId, marker.control.classId].join(',');
  const paths = ['/elementor/v1/global-classes?context=frontend', '/elementor/v1/global-classes?context=preview', '/elementor/v1/variables/list',
    '/elementor/v1/global-classes/styles?context=frontend&ids=' + ids, '/elementor/v1/global-classes/styles?context=preview&ids=' + ids];
  return `(async()=>{const [fr,pr,vars,st,sp]=await Promise.all(${JSON.stringify(paths)}.map(path=>wp.apiFetch({path,method:'GET'})));return {classesFrontend:fr.data,classesPreview:pr.data,variables:vars.data.variables,styles:st.data,stylesPreview:sp.data};})()`;
}

function loadMarker(file) {
  try {
    const canonical = fs.realpathSync.native(file);
    const stat = fs.statSync(canonical);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_MARKER_BYTES) failure('INVALID_MARKER_FILE');
    const bytes = fs.readFileSync(canonical);
    if (bytes.length > MAX_MARKER_BYTES) failure('INVALID_MARKER_FILE');
    let parsed;
    try { parsed = JSON.parse(bytes.toString('utf8')); } catch { failure('INVALID_MARKER_JSON'); }
    return { marker: validateCacheMarker(parsed), canonical, markerSha256: sha(bytes) };
  } catch (error) {
    if (['INVALID_MARKER_FILE', 'INVALID_MARKER_JSON', 'INVALID_CACHE_MARKER'].includes(closedCode(error))) throw error;
    failure('INVALID_MARKER_FILE');
  }
}

export function cacheLedgerPath(markerFile) {
  return loadMarker(markerFile).canonical + '.cache-clear-once.json';
}

/** Atomic, durable claim. It is deliberately retained after a failed or uncertain click. */
export function reserveCacheClear(markerFile, { evidence = 'coordinator', reconciled = false, expectedMarkerSha256 } = {}) {
  const { marker, canonical, markerSha256 } = loadMarker(markerFile);
  if (typeof evidence !== 'string' || !evidence.length || evidence.length > 160 || typeof reconciled !== 'boolean') failure('INVALID_CLAIM_METADATA');
  if (expectedMarkerSha256 !== undefined && expectedMarkerSha256 !== markerSha256) failure('MARKER_CHANGED');
  const ledger = canonical + '.cache-clear-once.json';
  let fd;
  try { fd = fs.openSync(ledger, 'wx', 0o600); }
  catch (error) { failure(error?.code === 'EEXIST' ? 'CACHE_ALREADY_CLAIMED' : 'CACHE_CLAIM_FAILED'); }
  try {
    fs.writeFileSync(fd, JSON.stringify({ at: new Date().toISOString(), marker: marker.snapshot, markerSha256, evidence, reconciled }));
    fs.fsyncSync(fd);
  } catch { failure('CACHE_CLAIM_UNCERTAIN'); }
  finally { fs.closeSync(fd); }
  return ledger;
}

/** The optional launcher is a test seam; malformed markers must never reach it. No browser on import. */
export async function runCacheProbe(options, dependencies = {}) {
  const { mode, markerFile, secretsDir } = options ?? {};
  check(['read', 'clear'].includes(mode), 'UNKNOWN_MODE');
  const loaded = loadMarker(markerFile);
  const marker = loaded.marker;
  check(typeof secretsDir === 'string' && secretsDir.length > 0, 'MISSING_SECRETS_DIR');
  const readExpression = buildCacheReadExpression(marker);
  const ledger = loaded.canonical + '.cache-clear-once.json';
  if (mode === 'clear') check(!fs.existsSync(ledger), 'CACHE_ALREADY_CLAIMED');
  const root = path.join(app, 'test-results', 'globals');
  const evidence = path.join(root, `cache-${mode}-${Date.now()}`);
  fs.mkdirSync(evidence, { recursive: true });
  const report = { mode, checkedAt: new Date().toISOString(), node: process.version, marker: marker.snapshot, markerSha256: loaded.markerSha256, steps: [], checks: {} };
  const step = name => { report.steps.push(name); console.log(JSON.stringify({ mode, step: name })); };
  const { cdp, close } = await (dependencies.launch ?? launch)('chrome', path.join(evidence, 'profile'));
  let s;
  try {
    report.browser = (await cdp.send('Browser.getVersion')).product;
    ({ sessionId: s } = await newTab(cdp));
    step('login'); await login(cdp, s, marker.origin, secretsDir, 'b');
    step('readback'); await navigate(cdp, s, marker.origin, '/wp-admin/admin.php?page=elementor-tools');
    report.readbackFrom = await cdp.read(`typeof window.wp?.apiFetch==='function'`, s) ? 'tools-page' : 'b135-editor-no-save';
    if (report.readbackFrom !== 'tools-page') { await openEditor(cdp, s, marker.origin, marker.target.post); check(!(await cdp.read(`elementor.documents.getCurrent().editor.isChanged`, s)), 'EDITOR_DIRTY'); }
    const g = await cdp.read(readExpression, s);
    report.readback = g;
    report.counts = { classes: g.classesFrontend.length, variables: Object.keys(g.variables).length };
    check(report.counts.classes === marker.counts.bClasses && report.counts.variables === marker.counts.bVariables, 'COUNTS_DIFFER_FROM_MARKER');
    check(g.variables[marker.target.variableId]?.label === marker.target.variableLabel && g.variables[marker.target.variableId].value === marker.target.color, 'TARGET_VARIABLE');
    check(g.variables[marker.control.variableId]?.value === marker.control.color, 'CONTROL_VARIABLE');
    const ref = value => [...JSON.stringify(value ?? null).matchAll(/"global-color-variable","value":"(e-gv-[a-z0-9]+)"/g)].map(m => m[1]).join();
    check(ref(g.styles[marker.target.classId]) === marker.target.variableId && ref(g.styles[marker.control.classId]) === marker.control.variableId, 'CLASS_REFS');
    report.checks.readbackMatchesMarker = true;
    if (mode === 'clear') {
      step('open-tools'); await navigate(cdp, s, marker.origin, '/wp-admin/admin.php?page=elementor-tools');
      const button = `[...document.querySelectorAll('#elementor-clear-cache-button')].find(b=>(${visibleFn})(b)&&b.tagName==='BUTTON'&&b.textContent.trim()==='Clear Files & Data'&&b.dataset.id==='elementor-tools-general-button-clear-files-data')`;
      check(await cdp.read(`[...document.querySelectorAll('#elementor-clear-cache-button')].filter(${visibleFn}).length`, s) === 1, 'CLEAR_BUTTON_NOT_UNIQUE_VISIBLE');
      for (let n = 0; n < 10 && !(await cdp.read(`(()=>{const b=${button};const r=b.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})()`, s)); n++) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: 200 }, s); await pause(200);
      }
      check(!(await cdp.read(`${button}.classList.contains('success')||${button}.classList.contains('loading')`, s)), 'BUTTON_NOT_IDLE');
      step('claim-clear-once');
      // A concurrent process may have claimed after the early existence check. Only this exclusive
      // reservation authorizes the real click; no failure path removes or overwrites the ledger.
      reserveCacheClear(loaded.canonical, { evidence: path.basename(evidence), expectedMarkerSha256: loaded.markerSha256 });
      await cdp.click(button, s, 'CLEAR_BUTTON_BLOCKED'); report.clicks = 1;
      await cdp.until(`${button}.classList.contains('success')`, s, 'CLEAR_NOT_CONFIRMED', 60000);
      report.checks.clearConfirmedByButton = true;
    }
    report.passed = true;
  } catch (error) {
    report.passed = false; report.failure = { step: report.steps.at(-1), code: closedCode(error) };
    try { const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, s); fs.writeFileSync(path.join(evidence, 'failure.png'), Buffer.from(shot.data, 'base64')); } catch {}
  } finally { await close(); fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2)); }
  return { ...report, evidence: path.relative(app, evidence) };
}

async function cli() {
  try {
    const [mode, ...args] = process.argv.slice(2);
    const flags = [args[0], args[2]];
    if (args.length !== 4 || new Set(flags).size !== 2 || !flags.every(flag => ['--secrets-dir', '--marker'].includes(flag))) failure('INVALID_ARGUMENTS');
    const value = flag => args[args.indexOf(flag) + 1];
    const report = await runCacheProbe({ mode, markerFile: value('--marker'), secretsDir: value('--secrets-dir') });
    console.log(JSON.stringify({ evidence: report.evidence, passed: report.passed, counts: report.counts, clicks: report.clicks ?? 0, failure: report.failure }));
    process.exitCode = report.passed ? 0 : 1;
  } catch (error) { console.log(JSON.stringify({ passed: false, failure: { code: closedCode(error) } })); process.exitCode = 1; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli();
