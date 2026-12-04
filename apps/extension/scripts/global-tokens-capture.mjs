// F1 globals: READ-ONLY real proof of captureGlobalSelectionInPage (src/globals/capture-page.ts).
// node scripts/global-tokens-capture.mjs --secrets-dir <dir> --snapshot-script <keyed-snapshot.py>
// Isolated headless Chrome (cdp-lab.mjs, loopback CDP, temporary profile, no extension/clipboard).
// Per site: native login, open the own page, select the own root by a REAL click in the native Navigator,
// run the function serialized from its source (no module closures, as executeScript would), and
// keep its JSON PRIVATE under test-results/globals. No save/publish/import/cache clear/write call.
// A keyed read-only DB snapshot (existing script, new names, never overwritten) runs before/after.
// Never reads or prints passwords, cookies, nonces, ElementorConfig or wpApiSettings.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { check, launch, login, newTab, openEditor, pause, visibleFn } from './cdp-lab.mjs';
import { captureGlobalSelectionInPage } from '../src/globals/capture-page.ts';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), arg = name => { const i = args.indexOf(name); check(i >= 0 && args[i + 1], `ARG_${name}`); return args[i + 1]; };
const secretsDir = arg('--secrets-dir'), snapshotScript = fs.realpathSync(arg('--snapshot-script'));
check(path.basename(snapshotScript) === 'keyed-snapshot.py', 'SNAPSHOT_SCRIPT');

const SCOPES = [
  { key: 'A66', site: 'a', origin: 'http://127.0.0.1:8086', post: 66, root: '779ee20', classId: 'g-7882e1d', variableId: 'e-gv-7c25e70', variableLabel: 'wmf1-g0412-color', value: '#1F6F5C' },
  { key: 'B135', site: 'b', origin: 'http://127.0.0.1:8087', post: 135, root: '60632476', classId: 'g-62dbf9b', variableId: 'e-gv-409c867', variableLabel: 'DUP_wmf1-g0412-color7', value: '#1F6F5C' },
];
// Function source exactly as Node type-stripping leaves it; evaluated standalone in the page.
const fnSource = captureGlobalSelectionInPage.toString();
check(/^async function captureGlobalSelectionInPage\(/.test(fnSource) && !/\bimport\b|require\(/.test(fnSource), 'FUNCTION_NOT_STANDALONE');

const stamp = Date.now();
const evidence = path.join(app, 'test-results', 'globals', `capture-${stamp}`);
fs.mkdirSync(evidence, { recursive: true });
const sha = text => createHash('sha256').update(text).digest('hex');
const report = { checkedAt: new Date().toISOString(), functionSha256: sha(fnSource), steps: [], sites: {}, snapshots: {} };
const save = () => fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
const step = name => { report.steps.push(name); save(); console.log(JSON.stringify({ step: name })); };

function keyedSnapshot(name) {
  const out = JSON.parse(execFileSync('python', ['-I', snapshotScript, name], { windowsHide: true, encoding: 'utf8', timeout: 120000 }));
  return { name, file: out.snapshot, records: JSON.parse(fs.readFileSync(out.snapshot, 'utf8')) };
}
function diffSnapshots(before, after) {
  const changes = [];
  for (const site of ['a', 'b']) {
    const b = before[site], a = after[site];
    if (b.kit !== a.kit) changes.push({ site, key: 'kit' });
    for (const id of new Set([...Object.keys(b.posts), ...Object.keys(a.posts)])) {
      const pb = b.posts[id], pa = a.posts[id];
      if (!pb || !pa) { changes.push({ site, post: id, key: pb ? 'post-removed' : 'post-added' }); continue; }
      for (const field of ['type', 'status', 'parent', 'titleSha', 'contentSha']) if (pb[field] !== pa[field]) changes.push({ site, post: id, key: field });
      for (const meta of new Set([...Object.keys(pb.meta), ...Object.keys(pa.meta)]))
        if (JSON.stringify(pb.meta[meta] ?? null) !== JSON.stringify(pa.meta[meta] ?? null)) changes.push({ site, post: id, meta, before: pb.meta[meta]?.map(m => m.bytes) ?? null, after: pa.meta[meta]?.map(m => m.bytes) ?? null });
    }
    for (const option of new Set([...Object.keys(b.options), ...Object.keys(a.options)]))
      if (JSON.stringify(b.options[option] ?? null) !== JSON.stringify(a.options[option] ?? null)) changes.push({ site, option });
  }
  return changes;
}

const STATE = `(() => { const d=elementor.documents.getCurrent(); const s=elementor.selection.getElements();
  return { doc: d?.id ?? null, isChangedType: typeof d?.editor?.isChanged, isChanged: d?.editor?.isChanged, selection: Array.isArray(s) ? s.map(c=>c.id) : null }; })()`;
// Native Structure (Navigator) panel: real clicks/wheel only, as proven in clipboard-journey.mjs.
const navItem = id => `document.querySelector('#elementor-navigator [data-id=${JSON.stringify(id)}] > .elementor-navigator__item .elementor-navigator__element__title')`;
async function selectViaNavigator(cdp, s, id) {
  const navVisible = `(() => { const n=document.querySelector('#elementor-navigator'); return !!n && (${visibleFn})(n); })()`;
  if (!(await cdp.read(navVisible, s))) {
    await cdp.click(`[...document.querySelectorAll('button')].find(b=>(${visibleFn})(b)&&/^(Structure|Navigator)$/i.test(b.getAttribute('aria-label')||''))`, s, 'STRUCTURE_BUTTON');
    await cdp.until(navVisible, s, 'NAVIGATOR_NOT_OPEN', 5000);
  }
  const itemVisible = async () => cdp.read(`(() => { const e=${navItem(id)}; if(!e) return false; const b=e.getBoundingClientRect(); return b.width>0&&b.height>0; })()`, s);
  for (let n = 0; n < 2 && !(await itemVisible()); n++) {
    await cdp.click(`document.querySelector('#elementor-navigator__toggle-all')`, s, 'NAVIGATOR_EXPAND');
    await pause(400);
  }
  const list = `document.querySelector('#elementor-navigator__elements')`;
  for (let n = 0; n < 20; n++) {
    const where = await cdp.read(`(() => { const e=${navItem(id)}, l=${list}; if(!e||!l) return null; const b=e.getBoundingClientRect(), r=l.getBoundingClientRect();
      return {inside: b.top>=r.top && b.bottom<=r.bottom, below: b.bottom>r.bottom, x: r.left+r.width/2, y: r.top+r.height/2}; })()`, s);
    check(where, 'NAVIGATOR_ITEM_MISSING');
    if (where.inside) break;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: where.x, y: where.y, deltaX: 0, deltaY: where.below ? 120 : -120 }, s);
    await pause(150);
  }
  await cdp.click(navItem(id), s, 'NAVIGATOR_ITEM_BLOCKED');
}
function inspectBundle(scope, result) {
  const c = {};
  c.ok = result?.ok === true;
  c.documentId = result?.documentId === scope.post;
  c.sourceId = result?.sourceId === scope.root;
  c.watermarkInteger = Number.isSafeInteger(result?.sourceWatermark);
  const bundle = JSON.parse(result.bundleJson);
  c.topKeys = JSON.stringify(Object.keys(bundle)) === '["tree","globals"]';
  c.treeRoot = bundle.tree?.id === scope.root;
  const ids = [], versions = [], classRefs = [];
  const walk = node => { ids.push(node.id); versions.push(node.version ?? null); for (const id of node.settings?.classes?.value ?? []) if (id.startsWith('g-')) classRefs.push(id); node.elements.forEach(walk); };
  walk(bundle.tree);
  const items = bundle.globals?.global_classes?.items ?? {}, order = bundle.globals?.global_classes?.order;
  const data = bundle.globals?.global_variables?.data ?? {};
  const varRefs = [];
  const refs = v => { if (v && typeof v === 'object') { if (v.$$type === 'global-color-variable') varRefs.push(v.value); Object.values(v).forEach(refs); } };
  refs(items);
  c.fourElements = ids.length === 4;
  c.singleClassClosure = JSON.stringify(Object.keys(items)) === JSON.stringify([scope.classId]) && JSON.stringify(order) === JSON.stringify([scope.classId]);
  c.classReferencedByTree = JSON.stringify([...new Set(classRefs)]) === JSON.stringify([scope.classId]);
  c.singleVariableClosure = JSON.stringify(Object.keys(data)) === JSON.stringify([scope.variableId]);
  c.classRefsVariable = JSON.stringify([...new Set(varRefs)]) === JSON.stringify([scope.variableId]);
  c.variableValue = data[scope.variableId]?.value === scope.value && data[scope.variableId]?.label === scope.variableLabel && data[scope.variableId]?.type === 'global-color-variable';
  c.envelope = bundle.globals?.global_variables?.watermark === 0 && bundle.globals?.global_variables?.version === 1;
  c.noSessionMaterial = !/nonce|wpApiSettings|ElementorConfig|wordpress_logged_in|password/i.test(result.bundleJson);
  return { checks: c, summary: { elements: ids.length, elementIds: ids, elementVersions: versions, classRefs, variableRefs: varRefs, classLabel: items[scope.classId]?.label ?? null,
    variable: data[scope.variableId] ? { label: data[scope.variableId].label, value: data[scope.variableId].value } : null, bundleBytes: Buffer.byteLength(result.bundleJson), bundleSha256: sha(result.bundleJson) } };
}

let failure, browser, before;
try {
  step('snapshot-before'); before = keyedSnapshot(`capture-before-${stamp}`);
  report.snapshots.before = before.name;
  browser = await launch('chrome', path.join(evidence, 'profile'));
  const { cdp } = browser;
  report.browser = (await cdp.send('Browser.getVersion')).product;
  for (const scope of SCOPES) {
    step(`${scope.key}-open`);
    const { sessionId: s } = await newTab(cdp);
    await login(cdp, s, scope.origin, secretsDir, scope.site);
    await openEditor(cdp, s, scope.origin, scope.post);
    const site = report.sites[scope.key] = { scope: { post: scope.post, root: scope.root, classId: scope.classId, variableId: scope.variableId } };
    site.stateOpened = await cdp.read(STATE, s);
    check(site.stateOpened.doc === scope.post && site.stateOpened.isChangedType === 'boolean' && site.stateOpened.isChanged === false, 'DOCUMENT_NOT_CLEAN');
    step(`${scope.key}-select-gui`);
    await cdp.until(`!!document.querySelector('#elementor-preview-iframe').contentDocument?.querySelector('[data-id=${JSON.stringify(scope.root)}]')`, s, 'ROOT_NOT_RENDERED');
    await selectViaNavigator(cdp, s, scope.root);
    await cdp.until(`(() => { const x=elementor.selection.getElements(); return x.length===1 && x[0].id===${JSON.stringify(scope.root)}; })()`, s, 'ROOT_NOT_SELECTED', 8000);
    await pause(400);
    site.stateSelected = await cdp.read(STATE, s);
    check(site.stateSelected.isChangedType === 'boolean' && site.stateSelected.isChanged === false && JSON.stringify(site.stateSelected.selection) === JSON.stringify([scope.root]), 'SELECTION_STATE');
    step(`${scope.key}-capture`);
    const result = await cdp.read(`(${fnSource})(${JSON.stringify({ postId: scope.post })})`, s);
    site.stateAfter = await cdp.read(STATE, s);
    check(result && typeof result === 'object', 'NO_RESULT');
    if (!result.ok) { site.refusal = result.code; throw new Error(`CAPTURE_REFUSED_${String(result.code).toUpperCase()}`); }
    const privateFile = path.join(evidence, `${scope.key}.private.json`);
    fs.writeFileSync(privateFile, JSON.stringify(result, null, 2));
    site.privateFile = path.relative(app, privateFile);
    Object.assign(site, inspectBundle(scope, result));
    site.checks.afterClean = site.stateAfter.isChangedType === 'boolean' && site.stateAfter.isChanged === false && JSON.stringify(site.stateAfter.selection) === JSON.stringify([scope.root]);
    site.sourceWatermark = result.sourceWatermark;
    check(Object.values(site.checks).every(Boolean), 'BUNDLE_CHECKS');
    save();
  }
} catch (error) {
  failure = String(error.message).replace(/[^A-Z0-9_]/g, '').slice(0, 80) || 'ERROR';
} finally {
  if (browser) await browser.close();
  if (before) {
    try {
      step('snapshot-after'); const after = keyedSnapshot(`capture-after-${stamp}`);
      report.snapshots.after = after.name;
      report.snapshots.changes = diffSnapshots(before.records, after.records);
    } catch { report.snapshotAfterFailure = 'SNAPSHOT_AFTER_FAILED'; }
  }
  report.failure = failure ?? null;
  report.passed = !failure && !report.snapshotAfterFailure && SCOPES.every(scope => report.sites[scope.key]?.checks && Object.values(report.sites[scope.key].checks).every(Boolean));
  save();
}
console.log(JSON.stringify({ evidence: path.relative(app, evidence), passed: report.passed, failure: report.failure, snapshotChanges: report.snapshots.changes?.length ?? null }));
process.exitCode = report.passed ? 0 : 1;
