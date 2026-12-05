// F1 globals: READ-ONLY real proof of the PACKAGED panel capture (client → runtime → background →
// executeScript MAIN → parser outside MAIN → UI summary), on A66 and B135.
// node scripts/global-tokens-panel.mjs --secrets-dir <dir> --snapshot-script <keyed-snapshot.py> [--browser chrome|edge]
//
// The capture gate is forced true ONLY for the temporary test build; `finally` restores the
// exact original feature.ts and rebuilds its original gate (enabled or disabled). Both trees are hashed. Isolated headless Chrome (cdp-lab.mjs), new loopback profile, Extensions.loadUnpacked
// + triggerAction. Native login; root selected by a real click in the native Navigator; real clicks
// on the panel button. No save/publish/import/upload/cache clear/$e.run; the only REST calls issued by
// the flow are the two fixed capture GETs. Passwords/cookies/nonces/config are never read or printed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { check, launch, login, newTab, openEditor, pause, visibleFn } from './cdp-lab.mjs';
import { classifySnapshotChanges } from './global-snapshot-policy.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), arg = name => { const i = args.indexOf(name); check(i >= 0 && args[i + 1], `ARG_${name}`); return args[i + 1]; };
const secretsDir = arg('--secrets-dir'), snapshotScript = fs.realpathSync(arg('--snapshot-script'));
check(path.basename(snapshotScript) === 'keyed-snapshot.py', 'SNAPSHOT_SCRIPT');
// Closed enum; default chrome. Only the browser binary changes, never the GUI/parsers/gate.
const browserName = args.includes('--browser') ? arg('--browser') : 'chrome';
check(browserName === 'chrome' || browserName === 'edge', 'BROWSER_NOT_ALLOWED');

const SCOPES = [
  { key: 'A66', site: 'a', origin: 'http://127.0.0.1:8086', post: 66, root: '779ee20', ui: true },
  { key: 'B135', site: 'b', origin: 'http://127.0.0.1:8087', post: 135, root: '60632476', ui: false },
];
const stamp = Date.now();
const evidence = path.join(app, 'test-results', 'globals', `panel-${stamp}`);
fs.mkdirSync(evidence, { recursive: true });
const sha = data => createHash('sha256').update(data).digest('hex');
const report = { checkedAt: new Date().toISOString(), browserName, steps: [], builds: {}, sites: {}, snapshots: {} };
const save = () => fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
const step = name => { report.steps.push(name); save(); console.log(JSON.stringify({ step: name })); };

// ---------- build (gate on only for the test build) ----------
const featureFile = path.join(app, 'src', 'globals', 'feature.ts');
const output = path.join(app, '.output', 'chrome-mv3');
function treeHash(dir) {
  const lines = [];
  const walk = rel => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(r); else lines.push(`${r} ${sha(fs.readFileSync(path.join(dir, r)))}`);
    }
  };
  walk('');
  return { sha256: sha(lines.join('\n')), files: lines.length };
}
const wxtBuild = () => execFileSync(process.execPath, [path.join(app, 'node_modules', 'wxt', 'bin', 'wxt.mjs'), 'build'], { cwd: app, windowsHide: true, stdio: 'ignore', timeout: 300000 });
const grepBuild = (file, text) => fs.readFileSync(path.join(output, file), 'utf8').includes(text);

function keyedSnapshot(name) {
  const out = JSON.parse(execFileSync('python', ['-I', snapshotScript, name], { windowsHide: true, encoding: 'utf8', timeout: 120000 }));
  return { name, records: JSON.parse(fs.readFileSync(out.snapshot, 'utf8')) };
}
function diffSnapshots(before, after) {
  const changes = [];
  for (const site of ['a', 'b']) {
    const b = before[site], a = after[site];
    if (b.kit !== a.kit) changes.push({ site, key: 'kit' });
    for (const id of new Set([...Object.keys(b.posts), ...Object.keys(a.posts)])) {
      const pb = b.posts[id], pa = a.posts[id];
      if (!pb || !pa) { changes.push({ site, post: id, key: pb ? 'post-removed' : 'post-added' }); continue; }
      for (const f of ['type', 'status', 'parent', 'titleSha', 'contentSha']) if (pb[f] !== pa[f]) changes.push({ site, post: id, key: f });
      for (const meta of new Set([...Object.keys(pb.meta), ...Object.keys(pa.meta)]))
        if (JSON.stringify(pb.meta[meta] ?? null) !== JSON.stringify(pa.meta[meta] ?? null)) changes.push({ site, post: id, meta });
    }
    for (const option of new Set([...Object.keys(b.options), ...Object.keys(a.options)]))
      if (JSON.stringify(b.options[option] ?? null) !== JSON.stringify(a.options[option] ?? null)) changes.push({ site, option });
  }
  return changes;
}
// Snapshot policy: closed set of 4 observed options → explicit REVIEW; anything else → FAIL
// (scripts/global-snapshot-policy.mjs).

// ---------- page expressions ----------
const host = `document.querySelector('webmaster-panel')`, sroot = `${host}?.shadowRoot`;
const gbutton = `[...(${sroot}?.querySelectorAll('button')??[])].find(b=>b.textContent==='Capturar com globais')`;
const gstatus = `(${sroot}?.querySelector('#wm-globals-status')?.textContent??'')`;
const deepFocus = `(() => { let e=document.activeElement; while(e?.shadowRoot?.activeElement) e=e.shadowRoot.activeElement; return e; })()`;
const STATE = `(() => { const d=elementor.documents.getCurrent(); const s=elementor.selection.getElements();
  return { doc: d?.id ?? null, isChangedType: typeof d?.editor?.isChanged, isChanged: d?.editor?.isChanged, selection: Array.isArray(s) ? s.map(c=>c.id) : null }; })()`;
const MODEL_SHA_SRC = `JSON.stringify(elementor.elements.toJSON({remove:['editSettings','defaultEditSettings']}))`;
const navItem = id => `document.querySelector('#elementor-navigator [data-id=${JSON.stringify(id)}] > .elementor-navigator__item .elementor-navigator__element__title')`;

async function selectViaNavigator(cdp, s, id) {
  const navVisible = `(() => { const n=document.querySelector('#elementor-navigator'); return !!n && (${visibleFn})(n); })()`;
  if (!(await cdp.read(navVisible, s))) {
    await cdp.click(`[...document.querySelectorAll('button')].find(b=>(${visibleFn})(b)&&/^(Structure|Navigator)$/i.test(b.getAttribute('aria-label')||''))`, s, 'STRUCTURE_BUTTON');
    await cdp.until(navVisible, s, 'NAVIGATOR_NOT_OPEN', 5000);
  }
  const itemVisible = () => cdp.read(`(() => { const e=${navItem(id)}; if(!e) return false; const b=e.getBoundingClientRect(); return b.width>0&&b.height>0; })()`, s);
  for (let n = 0; n < 2 && !(await itemVisible()); n++) { await cdp.click(`document.querySelector('#elementor-navigator__toggle-all')`, s, 'NAVIGATOR_EXPAND'); await pause(400); }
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
  await cdp.until(`(() => { const x=elementor.selection.getElements(); return x.length===1 && x[0].id===${JSON.stringify(id)}; })()`, s, 'ROOT_NOT_SELECTED', 8000);
}

/** Real wheel inside the panel body until the globals button is fully visible in body and viewport. */
async function revealButton(cdp, s) {
  for (let n = 0; n < 40; n++) {
    const where = await cdp.read(`(() => { const b=${gbutton}, body=${sroot}?.querySelector('.wm-body'); if(!b||!body) return null; const r=b.getBoundingClientRect(), q=body.getBoundingClientRect();
      return {inside: r.top>=q.top && r.bottom<=q.bottom && r.top>=0 && r.bottom<=innerHeight, below: r.bottom>q.bottom, x:q.left+q.width/2, y:q.top+q.height/2}; })()`, s);
    check(where, 'GLOBALS_SECTION_MISSING');
    if (where.inside) return;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: where.x, y: where.y, deltaX: 0, deltaY: where.below ? 120 : -120 }, s);
    await pause(120);
  }
  throw new Error('GLOBALS_BUTTON_NOT_REVEALED');
}

async function runSite(cdp, ext, scope) {
  const site = report.sites[scope.key] = { post: scope.post, root: scope.root, checks: {} };
  const c = site.checks;
  const { sessionId: s } = await newTab(cdp);
  await login(cdp, s, scope.origin, secretsDir, scope.site);
  await openEditor(cdp, s, scope.origin, scope.post);
  // Network log (classification only; no URLs, headers or bodies are stored).
  const requests = [];
  const off = cdp.on(m => {
    if (m.sessionId !== s || m.method !== 'Network.requestWillBeSent') return;
    const { method, url } = m.params.request;
    let decoded = url; try { decoded = decodeURIComponent(url); } catch {}
    const kind = /elementor\/v1\/global-classes\/styles/.test(decoded) ? 'global-classes-styles'
      : /elementor\/v1\/variables\/list/.test(decoded) ? 'variables-list'
      : /wp-json|rest_route/.test(decoded) ? 'other-rest' : /admin-ajax\.php/.test(decoded) ? 'admin-ajax' : 'other';
    // Record only public script basenames from the initiator stack, never URLs, headers or bodies.
    const scripts = [];
    for (let st = m.params.initiator?.stack, depth = 0; st && depth < 4; st = st.parent, depth++) {
      for (const f of st.callFrames ?? []) {
        try { const u = new URL(f.url); const name = u.pathname.split('/').at(-1); if (name && /^[A-Za-z0-9._-]{1,77}\.js$/.test(name) && !scripts.includes(name)) scripts.push(name); } catch {}
      }
    }
    requests.push({ t: Date.now(), method, kind, initiatorScripts: scripts.slice(0, 12) });
  });
  await cdp.send('Network.enable', {}, s);
  const window = from => requests.filter(r => r.t >= from);

  site.stateOpened = await cdp.read(STATE, s);
  check(site.stateOpened.doc === scope.post && site.stateOpened.isChangedType === 'boolean' && site.stateOpened.isChanged === false, 'DOCUMENT_NOT_CLEAN');
  step(`${scope.key}-select`);
  await selectViaNavigator(cdp, s, scope.root);
  const modelBefore = sha(await cdp.read(MODEL_SHA_SRC, s));
  site.stateSelected = await cdp.read(STATE, s);
  check(site.stateSelected.isChanged === false && JSON.stringify(site.stateSelected.selection) === JSON.stringify([scope.root]), 'SELECTION_STATE');

  step(`${scope.key}-panel`);
  // triggerAction needs the TAB target (not the page target returned by createTarget).
  const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab', exclude: false }] });
  const tab = targetInfos.filter(t => t.type === 'tab' && t.url.startsWith(`${scope.origin}/wp-admin/post.php?post=${scope.post}&`));
  check(tab.length === 1, 'LAB_TAB_TARGET');
  await cdp.send('Extensions.triggerAction', { id: ext, targetId: tab[0].targetId });
  await cdp.until(`!!${sroot}?.querySelector('.wm-panel')`, s, 'PANEL_NOT_OPEN');
  await cdp.until(`!!(${gbutton})`, s, 'GLOBALS_SECTION_ABSENT_GATE_ON');
  c.statusAccessible = await cdp.read(`(() => { const e=${sroot}.querySelector('#wm-globals-status'); return e?.getAttribute('role')==='status' && e.getAttribute('aria-live')==='polite' && e.getAttribute('aria-atomic')==='true'; })()`, s);
  await revealButton(cdp, s);

  // Forged click from the page world: must not request anything nor change the status.
  step(`${scope.key}-forged-click`);
  let t0 = Date.now();
  check(await cdp.read(`(() => { (${gbutton}).click(); return true; })()`, s), 'FORGED_CLICK');
  await pause(1500);
  c.forgedClickNoGet = window(t0).filter(r => r.kind === 'global-classes-styles' || r.kind === 'variables-list').length === 0;
  c.forgedClickNoStatus = (await cdp.read(gstatus, s)) === '' && (await cdp.read(`${sroot}.querySelector('.wm-globals').getAttribute('aria-busy')`, s)) === 'false';

  // Real click with the classes GET held at Response stage; a second real click while pending.
  step(`${scope.key}-real-click`);
  const paused = [];
  const offFetch = cdp.on(m => { if (m.sessionId === s && m.method === 'Fetch.requestPaused') paused.push(m.params.requestId); });
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*global-classes*', requestStage: 'Response' }] }, s);
  t0 = Date.now();
  await cdp.click(gbutton, s, 'GLOBALS_BUTTON_BLOCKED');
  const deadline = Date.now() + 15000;
  while (!paused.length && Date.now() < deadline) await pause(50);
  check(paused.length === 1, 'CLASSES_GET_NOT_PAUSED');
  c.busyWhilePending = await cdp.read(`(() => { const sec=${sroot}.querySelector('.wm-globals'); const b=${gbutton}; return sec.getAttribute('aria-busy')==='true' && b.getAttribute('aria-disabled')==='true' && !b.disabled; })()`, s);
  c.pendingText = (await cdp.read(gstatus, s)) === 'Capturando…';
  c.focusOnButtonWhilePending = await cdp.read(`${deepFocus}===${gbutton}`, s);
  await cdp.click(gbutton, s, 'GLOBALS_BUTTON_SECOND_CLICK');
  await pause(1000);
  c.doubleClickNoSecondGet = paused.length === 1 && window(t0).filter(r => r.kind === 'global-classes-styles').length === 1;
  await cdp.send('Fetch.continueRequest', { requestId: paused[0] }, s);
  await cdp.send('Fetch.disable', {}, s);
  offFetch();
  await cdp.until(`${gstatus}.startsWith('Capturado:') || ${gstatus}.startsWith('Recusado:')`, s, 'STATUS_NOT_FINAL', 20000);
  await pause(500);
  const text = await cdp.read(gstatus, s);
  site.status = text;
  const m = /^Capturado: (\d+) elementos, (\d+) classes?, (\d+) variáve(?:l|is)\. Digest ([0-9a-f]+)\. Omissões: ([^.]+)\./.exec(text);
  c.captured = !!m;
  if (m) {
    site.summary = { elements: +m[1], globalClasses: +m[2], variables: +m[3], digest: m[4], omissions: m[5] };
    c.fourElementsOneClassOneVariable = +m[1] === 4 && +m[2] === 1 && +m[3] === 1;
    c.digest32Hex = /^[0-9a-f]{32}$/.test(m[4]);
    c.noOmissionsReported = m[5] === 'nenhuma';
    c.temporaryNoSendNoImport = text.endsWith('Temporário na extensão; nada enviado nem importado.');
  }
  const captureRequests = window(t0);
  site.captureWindowRequests = captureRequests.map(({ method, kind, initiatorScripts }) => ({ method, kind, initiatorScripts }));
  c.exactlyTwoCaptureGets = captureRequests.filter(r => r.kind === 'global-classes-styles').length === 1 && captureRequests.filter(r => r.kind === 'variables-list').length === 1
    && captureRequests.filter(r => r.kind === 'global-classes-styles' || r.kind === 'variables-list').every(r => r.method === 'GET');
  c.noNonGetDuringCapture = captureRequests.every(r => r.method === 'GET');
  c.focusAfterResponse = await cdp.read(`${deepFocus}===${gbutton}`, s);
  site.stateAfter = await cdp.read(STATE, s);
  c.cleanAndSelectionKept = site.stateAfter.isChangedType === 'boolean' && site.stateAfter.isChanged === false && JSON.stringify(site.stateAfter.selection) === JSON.stringify([scope.root]);
  c.modelUnchanged = sha(await cdp.read(MODEL_SHA_SRC, s)) === modelBefore;

  if (scope.ui) {
    step(`${scope.key}-390-dark`);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false }, s);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }, s);
    await pause(500);
    await revealButton(cdp, s);
    const ui = await cdp.read(`(() => { const p=${sroot}.querySelector('.wm-panel'), b=${gbutton}; const r=p.getBoundingClientRect(), q=b.getBoundingClientRect();
      const bg=getComputedStyle(p).backgroundColor; return { panel:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}, button:{left:q.left,right:q.right,top:q.top,bottom:q.bottom}, vw:innerWidth, vh:innerHeight, bg,
      overflowX: p.scrollWidth>p.clientWidth+1 }; })()`, s);
    site.ui390 = ui;
    c.panelInside390 = ui.panel.left >= 0 && ui.panel.right <= ui.vw && ui.panel.top >= 0 && ui.panel.bottom <= ui.vh && ui.button.left >= ui.panel.left && ui.button.right <= ui.panel.right && !ui.overflowX;
    c.darkTheme = ui.bg === 'rgb(31, 31, 30)';
    await cdp.click(gbutton, s, 'FOCUS_BUTTON_390'); // real click focuses; it also re-runs a read-only capture
    await cdp.until(`${gstatus}.startsWith('Capturado:') || ${gstatus}.startsWith('Recusado:')`, s, 'STATUS_390', 20000);
    c.recapture390 = (await cdp.read(gstatus, s)).startsWith('Capturado:');
    c.focusOn390Button = await cdp.read(`${deepFocus}===${gbutton}`, s);
    await cdp.key(s, 'Tab', 'Tab', 9);
    const afterTab = await cdp.read(`(() => { const e=${deepFocus}; return { inPanel: !!e && ${sroot}.contains(e), same: e===${gbutton}, tag: e?.tagName ?? null }; })()`, s);
    await cdp.key(s, 'Tab', 'Tab', 9, 8);
    c.tabMovesAndShiftTabReturns = afterTab.same === false && (await cdp.read(`${deepFocus}===${gbutton}`, s));
    site.afterTab = afterTab;
    await cdp.key(s, 'Escape', 'Escape', 27);
    await pause(400);
    c.escapeCloses = await cdp.read(`!${sroot}?.querySelector('.wm-panel')`, s);
    c.cleanAfterUi = (await cdp.read(STATE, s)).isChanged === false;
    await cdp.send('Emulation.clearDeviceMetricsOverride', {}, s);
    await cdp.send('Emulation.setEmulatedMedia', { features: [] }, s);
  }
  off();
  await cdp.send('Network.disable', {}, s);
  save();
}

let failure, browser, before, original, restored = false, originalGate;
try {
  original = fs.readFileSync(featureFile, 'utf8');
  const declarations = [...original.matchAll(/export const GLOBALS_CAPTURE_ENABLED = (true|false);/g)];
  check(declarations.length === 1, 'GATE_SOURCE_UNEXPECTED');
  originalGate = declarations[0][1] === 'true';
  report.builds.originalGate = originalGate;
  step('build-gate-on');
  fs.writeFileSync(featureFile, original.replace(/export const GLOBALS_CAPTURE_ENABLED = (true|false);/, 'export const GLOBALS_CAPTURE_ENABLED = true;'));
  wxtBuild();
  const build = path.join(evidence, 'build-gate-on');
  fs.cpSync(output, build, { recursive: true });
  report.builds.gateOn = { ...treeHash(build), backgroundHasService: grepBuild('background.js', 'keep_create'), contentHasSection: grepBuild('content-scripts/editor.js', 'Capturar com globais') };
  check(report.builds.gateOn.backgroundHasService && report.builds.gateOn.contentHasSection, 'GATE_ON_BUILD_SHAPE');
  // Restore the source immediately; the copied build is what gets loaded.
  fs.writeFileSync(featureFile, original); restored = true;

  step('snapshot-before'); before = keyedSnapshot(`panel-before-${stamp}`); report.snapshots.before = before.name;
  browser = await launch(browserName, path.join(evidence, 'profile'));
  const { cdp } = browser;
  report.browser = (await cdp.send('Browser.getVersion')).product;
  const { id: ext } = await cdp.send('Extensions.loadUnpacked', { path: build });
  check((await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === ext && e.enabled), 'EXTENSION_NOT_LOADED');
  for (const scope of SCOPES) { step(`${scope.key}-open`); await runSite(cdp, ext, scope); }
  try { await cdp.send('Extensions.uninstall', { id: ext }); } catch {}
} catch (error) {
  failure = String(error.message).replace(/[^A-Z0-9_]/g, '').slice(0, 80) || 'ERROR';
} finally {
  if (browser) await browser.close();
  if (original !== undefined && !restored) fs.writeFileSync(featureFile, original);
  try {
    step('build-restored-source');
    check(fs.readFileSync(featureFile, 'utf8') === original, 'GATE_SOURCE_NOT_RESTORED');
    wxtBuild();
    report.builds.restored = { ...treeHash(output), backgroundHasService: grepBuild('background.js', 'keep_create'), contentHasSection: grepBuild('content-scripts/editor.js', 'Capturar com globais') };
    report.builds.originalSourceRestored = true;
  } catch (error) { report.buildRestoreFailure = String(error.message).replace(/[^A-Z0-9_]/g, '').slice(0, 80) || 'ERROR'; }
  if (before) {
    try {
      step('snapshot-after'); const after = keyedSnapshot(`panel-after-${stamp}`);
      report.snapshots.after = after.name;
      const changes = diffSnapshots(before.records, after.records);
      report.snapshots.changes = changes;
      const policy = classifySnapshotChanges(changes);
      report.snapshots.verdict = policy.verdict; // unchanged | review | fail
      report.snapshots.review = policy.review;
      report.snapshots.unknownCount = policy.unknown.length;
    } catch { report.snapshotAfterFailure = 'SNAPSHOT_AFTER_FAILED'; }
  }
  report.failure = failure ?? null;
  report.passed = !failure && !report.buildRestoreFailure && !report.snapshotAfterFailure && report.snapshots.verdict !== undefined && report.snapshots.verdict !== 'fail'
    && report.builds.restored?.backgroundHasService === originalGate
    && SCOPES.every(sc => report.sites[sc.key] && Object.values(report.sites[sc.key].checks).length && Object.values(report.sites[sc.key].checks).every(Boolean));
  save();
}
console.log(JSON.stringify({ evidence: path.relative(app, evidence), browserName, passed: report.passed, snapshotVerdict: report.snapshots.verdict ?? null, failure: report.failure, buildRestoreFailure: report.buildRestoreFailure ?? null, snapshotChanges: report.snapshots.changes?.length ?? null }));
process.exitCode = report.passed ? 0 : 1;
