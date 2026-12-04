// Real-browser journey for T03: copy in one lab site through the WebMaster panel, paste in the other
// through Elementor's own "Paste from other site" dialog with a real Ctrl+V, verify through the panel.
// Usage: node scripts/clipboard-journey.mjs --secrets-dir <dir> --browser chrome|edge --direction ab|ba
//        [--paste-commands]   (send Ctrl+V/Ctrl+C with CDP `commands`, only if plain keys do not paste)
//
// Clipboard: the isolated headless browser's own clipboard, shared by its tabs. The harness never
// writes or reads it through Runtime.evaluate, CDP clipboard APIs, permission grants or mocks:
// writes come from the extension button (real click) or a real Ctrl+C in a plain textarea tab;
// reads come only from real Ctrl+V into Elementor's dialog or the panel's paste field.
// The Windows clipboard sequence number (not its content) is compared before/after.
// Runtime.evaluate only reads state, except the explicitly labelled negative probes.
// Writes: only A9/B59. Saving (native Publish/Update by real click): destination page only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { check, launch, login, newTab, openEditor, pause, publish, visibleFn } from './cdp-lab.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };
const secrets = arg('--secrets-dir');
const browser = arg('--browser', 'chrome');
const direction = arg('--direction', 'ab');
const pasteCommands = args.includes('--paste-commands');
check(secrets, 'MISSING_SECRETS_DIR');
check(['chrome', 'edge'].includes(browser), 'UNKNOWN_BROWSER');
check(['ab', 'ba'].includes(direction), 'UNKNOWN_DIRECTION');
// The only pages this module may write. 5/25/32 are protected everywhere.
const OWN = { a: { origin: 'http://127.0.0.1:8086', post: 9 }, b: { origin: 'http://127.0.0.1:8087', post: 59 } };
const PROTECTED = new Set([5, 25, 32]);
const [srcKey, dstKey] = direction === 'ab' ? ['a', 'b'] : ['b', 'a'];
const SRC = OWN[srcKey];
const DST = OWN[dstKey];
check(!PROTECTED.has(SRC.post) && !PROTECTED.has(DST.post), 'PROTECTED_POST');

const build = path.join(app, '.output', 'chrome-mv3');
const evidence = path.join(app, 'test-results', `clipboard-${browser}-${direction}-${Date.now()}`);
fs.mkdirSync(evidence, { recursive: true });
const buildHash = createHash('sha256');
(function hashBuild(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const f = path.join(dir, name);
    if (fs.statSync(f).isDirectory()) hashBuild(f); else buildHash.update(path.relative(build, f).replaceAll('\\', '/')).update(fs.readFileSync(f));
  }
})(build);
const report = { checkedAt: new Date().toISOString(), node: process.version, browser, direction, src: SRC, dst: DST, buildSha256: buildHash.digest('hex'), pasteCommands, steps: [], checks: {}, findings: {}, data: {} };
const step = name => { report.steps.push(name); console.log(JSON.stringify({ browser, direction, step: name })); };

/** Windows clipboard change counter (user32), never the content. */
function windowsClipboardSequence() {
  const ps = 'Add-Type -Namespace WmPoc -Name Clip -MemberDefinition \'[DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();\'; [WmPoc.Clip]::GetClipboardSequenceNumber()';
  return Number(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, encoding: 'utf8' }).trim());
}

// ---- page expressions (read-only) -------------------------------------------------------------
const host = `document.querySelector('webmaster-panel')`;
const sroot = `${host}?.shadowRoot`;
const btn = text => `[...(${sroot}?.querySelectorAll('button')??[])].find(b=>b.textContent===${JSON.stringify(text)})`;
const statusText = id => `(${sroot}?.getElementById(${JSON.stringify(id)})?.textContent ?? '')`;
const rootIds = `elementor.elements.models.map(m=>String(m.get('id')))`;
const treeOf = id => `JSON.parse(JSON.stringify(elementor.getContainer(${JSON.stringify(id)}).model.toJSON({remove:['defaultEditSettings','editSettings']})))`;
const docJson = `JSON.stringify(elementor.elements.toJSON())`;
const docHash = `(async () => { const t=${docJson}; const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join(''); })()`;
const preview = `document.querySelector('#elementor-preview-iframe')?.contentDocument`;
const flat = t => [t, ...(t.elements ?? []).flatMap(flat)];
const ids = t => flat(t).map(e => e.id);
const styleKeys = t => flat(t).flatMap(e => Object.keys(e.styles ?? {}));
const shape = t => flat(t).map(e => e.widgetType ?? e.elType).join(',');
const classesResolve = t => flat(t).every(e => (e.settings?.classes?.value ?? []).every(c => c in (e.styles ?? {})));
const digestOf = text => (/(?:Impressão do conteúdo:|compare a impressão)\s*([0-9a-f]{16})/i.exec(text) ?? [])[1] ?? null;

const seqBefore = windowsClipboardSequence();
const { cdp, close } = await launch(browser, path.join(evidence, 'profile'));
let stage = 'launch';
let current;
try {
  const version = await cdp.send('Browser.getVersion');
  report.browserVersion = version.product;
  report.headlessUserAgent = /Headless/.test(version.userAgent);
  const { id: extensionId } = await cdp.send('Extensions.loadUnpacked', { path: build });
  check((await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === extensionId && e.enabled), 'EXTENSION_NOT_LOADED');
  const srcTab = await newTab(cdp);
  const dstTab = await newTab(cdp);
  const pageTab = await newTab(cdp); // plain textarea for real Ctrl+C of negative payloads
  // Network observation on the destination only: request URLs/flags, never bodies in the report.
  await cdp.send('Network.enable', {}, dstTab.sessionId);
  const net = { importFromJson: 0, srcOriginRequests: 0, results: [] };
  const importRequests = new Set();
  cdp.on(m => {
    if (m.sessionId !== dstTab.sessionId) return;
    if (m.method === 'Network.requestWillBeSent') {
      const { url, postData } = m.params.request;
      if (url.startsWith(SRC.origin)) net.srcOriginRequests += 1;
      if (url.includes('admin-ajax.php') && typeof postData === 'string' && postData.includes('import_from_json')) { net.importFromJson += 1; importRequests.add(m.params.requestId); }
    }
    if (m.method === 'Network.loadingFinished' && importRequests.has(m.params.requestId)) {
      // Only HTTP status and per-action success/code are kept; the body is never stored or printed.
      cdp.send('Network.getResponseBody', { requestId: m.params.requestId }, dstTab.sessionId).then(({ body }) => {
        try {
          const json = JSON.parse(body);
          const actions = Object.entries(json?.data?.responses ?? {}).filter(([k]) => k.startsWith('import_from_json')).map(([, v]) => ({ success: v?.success === true, code: typeof v?.code === 'number' ? v.code : null }));
          net.results.push({ success: json?.success === true, actions });
        } catch { net.results.push({ parse: false }); }
      }, () => net.results.push({ body: false }));
    }
  });

  const use = async tab => {
    current = tab.sessionId;
    await cdp.send('Target.activateTarget', { targetId: tab.targetId });
    await cdp.send('Page.bringToFront', {}, tab.sessionId);
  };
  const s = () => current;
  const action = async origin => {
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab', exclude: false }] });
    // `tab` targets have their own ids; each lab origin is open in exactly one tab here.
    const matches = targetInfos.filter(x => x.type === 'tab' && x.url.startsWith(`${origin}/`));
    check(matches.length === 1, 'LAB_TAB_NOT_FOUND');
    const t = matches[0];
    await cdp.send('Extensions.triggerAction', { id: extensionId, targetId: t.targetId });
  };
  const openPanel = async origin => {
    if (await cdp.read(`!!${host}`, s())) return;
    await action(origin);
    await cdp.until(`!!${sroot}?.querySelector('.wm-panel')`, s(), 'PANEL_NOT_OPENED');
  };
  const closePanel = async () => {
    if (!(await cdp.read(`!!${host}`, s()))) return;
    await cdp.click(btn('Fechar'), s(), 'PANEL_CLOSE');
    await cdp.until(`!${host}`, s(), 'PANEL_NOT_CLOSED', 3000);
  };
  /** Real wheel scrolling inside the panel body until the control is fully visible. */
  const revealInPanel = async expression => {
    for (let n = 0; n < 30; n++) {
      const where = await cdp.read(`(() => { const e=${expression}, body=${sroot}?.querySelector('.wm-body'); if(!e||!body) return null; const b=e.getBoundingClientRect(), r=body.getBoundingClientRect();
        return {inside: b.top>=r.top && b.bottom<=r.bottom, below: b.bottom>r.bottom, x: r.left+r.width/2, y: r.top+r.height/2}; })()`, s());
      check(where, 'PANEL_CONTROL_MISSING');
      if (where.inside) return;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: where.x, y: where.y, deltaX: 0, deltaY: where.below ? 120 : -120 }, s());
      await pause(80);
    }
  };
  const clickPanel = async (text, clickCount = 1) => {
    await revealInPanel(btn(text));
    return cdp.click(btn(text), s(), `PANEL_BUTTON_${text}`, clickCount);
  };
  const waitStatus = async (id, label, timeout = 30000) => {
    await cdp.until(`(() => { const t=${statusText(id)}; return t && t!=='Executando…'; })()`, s(), label, timeout);
    return cdp.read(statusText(id), s());
  };
  const keyCtrl = async (key, code, vk, command) =>
    cdp.key(s(), key, code, vk, 2, pasteCommands && command ? [command] : undefined);
  const clickNeutral = async () => {
    // Static title of the native Structure panel (or of the left panel): no menu/popover attached.
    const target = `([...document.querySelectorAll('#elementor-navigator *')].find(e=>e.children.length===0 && e.textContent.trim()==='Structure' && (${visibleFn})(e)) || [...document.querySelectorAll('#elementor-panel-header-title')].find(${visibleFn}))`;
    await cdp.click(target, s(), 'NEUTRAL_EDITOR_CONTROL');
  };
  const visibleMenuItem = text => `[...document.querySelectorAll('body *')].find(e=>e.children.length===0 && e.textContent.trim()===${JSON.stringify(text)} && (${visibleFn})(e))`;
  const navItem = id => `document.querySelector('#elementor-navigator [data-id=${JSON.stringify(id)}] > .elementor-navigator__item .elementor-navigator__element__title')`;
  const revealNavigator = async id => {
    await closePanel();
    const visible = async () => cdp.read(`(() => { const e=${navItem(id)}; if(!e) return false; const b=e.getBoundingClientRect(); return b.width>0&&b.height>0; })()`, s());
    for (let n = 0; n < 2 && !(await visible()); n++) {
      await cdp.click(`document.querySelector('#elementor-navigator__toggle-all')`, s(), 'NAVIGATOR_EXPAND');
      await pause(400);
    }
    const list = `document.querySelector('#elementor-navigator__elements')`;
    for (let n = 0; n < 20; n++) {
      const where = await cdp.read(`(() => { const e=${navItem(id)}, l=${list}; if(!e||!l) return null; const b=e.getBoundingClientRect(), r=l.getBoundingClientRect();
        return {inside: b.top>=r.top && b.bottom<=r.bottom, below: b.bottom>r.bottom, x: r.left+r.width/2, y: r.top+r.height/2}; })()`, s());
      check(where, `NAVIGATOR_ITEM_MISSING_${id}`);
      if (where.inside) return;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: where.x, y: where.y, deltaX: 0, deltaY: where.below ? 120 : -120 }, s());
      await pause(150);
    }
  };
  const selectViaNavigator = async id => {
    await revealNavigator(id);
    await cdp.click(navItem(id), s(), 'NAVIGATOR_ITEM_BLOCKED');
    await cdp.until(`(() => { const sel=elementor.selection.getElements(); return sel.length===1 && sel[0].id===${JSON.stringify(id)}; })()`, s(), `SELECT_${id}_FAILED`, 5000);
  };
  const rightClick = async (expression, label) => {
    const p = await cdp.point(expression, s(), label);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }, s());
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'right', clickCount: 1 }, s());
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'right', clickCount: 1 }, s());
  };
  /** Native "Paste from other site": context menu on the add-section area, then a real Ctrl+V. */
  const nativePasteFromOtherSite = async () => {
    await closePanel();
    const area = `${preview}?.querySelector('#elementor-add-new-section .elementor-add-section-inner, #elementor-add-new-section')`;
    // Real wheel scrolling over the preview until the add-section area is inside the viewport.
    for (let n = 0; n < 40; n++) {
      const where = await cdp.read(`(() => { const e=${area}; if(!e) return null; const f=document.querySelector('#elementor-preview-iframe').getBoundingClientRect(); const b=e.getBoundingClientRect();
        return { inside: b.top>=0 && b.bottom<=f.height && b.height>0, x: f.left+f.width/2, y: f.top+f.height/2 }; })()`, s());
      check(where, 'ADD_SECTION_AREA_MISSING');
      if (where.inside) break;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: where.x, y: where.y, deltaX: 0, deltaY: 240 }, s());
      await pause(120);
    }
    await rightClick(area, 'ADD_SECTION_AREA_BLOCKED');
    await cdp.until(`!!(${visibleMenuItem('Paste from other site')})`, s(), 'PASTE_FROM_OTHER_SITE_MISSING', 5000);
    await cdp.click(visibleMenuItem('Paste from other site'), s(), 'PASTE_FROM_OTHER_SITE_BLOCKED');
    await cdp.until(`document.activeElement?.id==='elementor-paste-area-dialog__input'`, s(), 'PASTE_DIALOG_NOT_FOCUSED', 5000);
    const before = (await cdp.read(rootIds, s())).length;
    await keyCtrl('v', 'KeyV', 86, 'paste');
    await cdp.until(`(${rootIds}).length>${before} || [...document.querySelectorAll('#elementor-paste-area-dialog__error')].some(${visibleFn})`, s(), 'NATIVE_PASTE_NO_EFFECT', 20000);
    const error = await cdp.read(`[...document.querySelectorAll('#elementor-paste-area-dialog__error')].some(${visibleFn})`, s());
    check(!error, 'NATIVE_PASTE_DIALOG_ERROR');
    await cdp.until(`![...document.querySelectorAll('#elementor-paste-area-dialog')].some(${visibleFn})`, s(), 'PASTE_DIALOG_STILL_OPEN', 5000);
    await pause(300);
  };
  const prepareVerify = async origin => {
    await openPanel(origin);
    await clickPanel('Preparar conferência');
    const text = await waitStatus('wm-baseline-status', 'BASELINE_STATUS');
    check(/^Pronto para conferir/.test(text), `BASELINE_FAILED ${text.slice(0, 80)}`);
  };
  const verifyPaste = async origin => {
    await openPanel(origin);
    await clickPanel('Conferir colagem');
    return waitStatus('wm-verify-status', 'VERIFY_STATUS');
  };
  /** Real copy of an arbitrary payload: plain textarea, Input.insertText, Ctrl+A, Ctrl+C. */
  const copyPayloadFromTextarea = async payload => {
    const back = current;
    await use(pageTab);
    await cdp.click(`document.querySelector('textarea')`, s(), 'PAYLOAD_TEXTAREA');
    await keyCtrl('a', 'KeyA', 65, 'selectAll');
    await cdp.key(s(), 'Delete', 'Delete', 46);
    await cdp.send('Input.insertText', { text: payload }, s());
    await keyCtrl('a', 'KeyA', 65, 'selectAll');
    await keyCtrl('c', 'KeyC', 67, 'copy');
    await pause(150);
    await use(back === srcTab.sessionId ? srcTab : dstTab);
  };

  // ---- sessions -------------------------------------------------------------------------------
  stage = 'login'; step(stage);
  await use(srcTab); await login(cdp, s(), SRC.origin, secrets, srcKey);
  await use(dstTab); await login(cdp, s(), DST.origin, secrets, dstKey);
  await use(pageTab);
  await cdp.send('Page.navigate', { url: 'data:text/html,<meta charset=utf-8><title>payload</title><textarea style="width:600px;height:200px"></textarea>' }, s());
  await cdp.until(`!!document.querySelector('textarea')`, s(), 'PAYLOAD_PAGE');

  // ---- protected page refusal on the destination (read-only) ------------------------------------
  stage = 'protected-refusal'; step(stage);
  await use(dstTab);
  await openEditor(cdp, s(), DST.origin, 5);
  const protectedHash = await cdp.read(docHash, s());
  await openPanel(DST.origin);
  await clickPanel('Preparar conferência');
  report.data.protectedStatus = await waitStatus('wm-baseline-status', 'PROTECTED_STATUS');
  check(/protegida/.test(report.data.protectedStatus), 'PROTECTED_NOT_REFUSED');
  check((await cdp.read(docHash, s())) === protectedHash, 'PROTECTED_CHANGED');
  report.checks.protectedRefused = true;

  // ---- source: setup F01 (not T03), capture, copy ---------------------------------------------
  stage = 'source-setup-insert'; step(stage);
  await use(srcTab);
  await openEditor(cdp, s(), SRC.origin, SRC.post);
  report.data.srcRest = await cdp.read(`elementorCommon.config.urls.rest`, s());
  check(report.data.srcRest === `${SRC.origin}/index.php?rest_route=/`, 'SRC_REST_FORM_UNEXPECTED');
  const srcInitial = await cdp.read(rootIds, s());
  await openPanel(SRC.origin);
  await clickPanel('Ler destino');
  check(/^Destino: fim do documento/.test(await waitStatus('wm-target-status', 'SRC_TARGET')), 'SRC_TARGET_NOT_DOCUMENT');
  await clickPanel('Inserir F01');
  check(/^Inserido e conferido/.test(await waitStatus('wm-insert-status', 'SRC_INSERT')), 'SRC_SETUP_INSERT_FAILED');
  const srcRoot = (await cdp.read(rootIds, s())).at(-1);
  check((await cdp.read(rootIds, s())).length === srcInitial.length + 1, 'SRC_SETUP_COUNT');
  const srcTree = await cdp.read(treeOf(srcRoot), s());

  stage = 'source-capture'; step(stage);
  await selectViaNavigator(srcRoot);
  await openPanel(SRC.origin);
  await clickPanel('Capturar seleção');
  const captureStatus = await waitStatus('wm-capture-status', 'CAPTURE_STATUS');
  check(/^Capturado: 4 elementos/.test(captureStatus), 'CAPTURE_FAILED');
  const srcDigest = digestOf(captureStatus);
  check(srcDigest, 'CAPTURE_DIGEST_MISSING');
  report.data.srcDigest = srcDigest;

  stage = 'T15-forged-copy-click'; step(stage);
  const seqBeforeForged = windowsClipboardSequence();
  await cdp.read(`${btn('Copiar captura')}.click(), true`, s()); // NEGATIVE PROBE: page-realm click
  report.data.forgedCopyStatus = await waitStatus('wm-copy-status', 'FORGED_COPY_STATUS');
  check(/gesto real/.test(report.data.forgedCopyStatus), 'FORGED_COPY_NOT_REFUSED');
  report.checks.forgedCopyRefused = true;
  report.data.windowsSequenceUnchangedByForged = windowsClipboardSequence() === seqBeforeForged;

  stage = 'copy'; step(stage);
  const srcHashBeforeCopy = await cdp.read(docHash, s());
  await clickPanel('Copiar captura');
  const copyStatus = await waitStatus('wm-copy-status', 'COPY_STATUS');
  report.data.copyStatus = copyStatus.replace(/\(\d+ bytes\)/, '(n bytes)');
  check(/^O navegador aceitou a cópia/.test(copyStatus), 'COPY_NOT_ACCEPTED');
  check(digestOf(copyStatus) === srcDigest, 'COPY_DIGEST_DIFFERS');
  check((await cdp.read(docHash, s())) === srcHashBeforeCopy, 'COPY_CHANGED_SOURCE');
  report.checks.copyByRealClickNoNewPermission = true;

  // ---- destination: native paste #1 -----------------------------------------------------------
  stage = 'T03-native-paste-1'; step(stage);
  await use(dstTab);
  await openEditor(cdp, s(), DST.origin, DST.post);
  report.data.dstRest = await cdp.read(`elementorCommon.config.urls.rest`, s());
  check(report.data.dstRest === `${DST.origin}/index.php?rest_route=/`, 'DST_REST_FORM_UNEXPECTED');
  const dstInitial = await cdp.read(rootIds, s());
  report.data.dstInitialRootCount = dstInitial.length;
  const dstInitialTrees = await cdp.read(docJson, s());
  await prepareVerify(DST.origin);
  net.importFromJson = 0; net.srcOriginRequests = 0; net.results = [];
  await nativePasteFromOtherSite();
  await pause(300);
  report.data.paste1Network = { count: net.importFromJson, srcOriginRequests: net.srcOriginRequests, results: [...net.results] };
  check(net.importFromJson === 1, 'IMPORT_FROM_JSON_NOT_OBSERVED');
  check(net.srcOriginRequests === 0, 'DESTINATION_REQUESTED_SOURCE_ORIGIN');
  const verify1 = await verifyPaste(DST.origin);
  report.data.verify1 = verify1;
  check(/^Estrutura conferida/.test(verify1), 'VERIFY1_FAILED');
  check(digestOf(verify1) === srcDigest, 'VERIFY1_DIGEST_MISMATCH');
  const roots1 = await cdp.read(rootIds, s());
  check(roots1.length === dstInitial.length + 1 && roots1.slice(0, dstInitial.length).every((id, i) => id === dstInitial[i]), 'PASTE1_NOT_ONE_ROOT_AT_END');
  const p1 = roots1.at(-1);
  const tree1 = await cdp.read(treeOf(p1), s());
  check(shape(tree1) === shape(srcTree), 'PASTE1_SHAPE');
  check(!ids(tree1).some(id => ids(srcTree).includes(id)) && !styleKeys(tree1).some(k => styleKeys(srcTree).includes(k)), 'PASTE1_REUSED_SOURCE_IDS');
  check(classesResolve(tree1), 'PASTE1_CLASSES_UNRESOLVED');
  const rendered1 = await cdp.read(`(() => { const e=${preview}?.querySelector('[data-id=${JSON.stringify(p1)}]'); if(!e) return null; const h=e.querySelector('h2'); const cs=getComputedStyle(e);
    return {h2:h?.textContent?.trim(), gap:cs.rowGap, padding:cs.paddingTop, h2Size:h&&getComputedStyle(h).fontSize}; })()`, s());
  report.data.rendered1 = rendered1;
  check(rendered1?.h2 === 'WebMaster F01' && rendered1.gap === '16px' && rendered1.padding === '24px' && rendered1.h2Size === '32px', 'PASTE1_NOT_RENDERED_WITH_STYLES');
  report.checks.nativePasteCrossSiteVerified = true;

  // ---- native paste #2 (same clipboard) ---------------------------------------------------------
  stage = 'T03-native-paste-2'; step(stage);
  await prepareVerify(DST.origin);
  await nativePasteFromOtherSite();
  const verify2 = await verifyPaste(DST.origin);
  report.data.verify2 = verify2;
  check(/^Estrutura conferida/.test(verify2) && digestOf(verify2) === srcDigest, 'VERIFY2_FAILED');
  const p2 = (await cdp.read(rootIds, s())).at(-1);
  const tree2 = await cdp.read(treeOf(p2), s());
  check(!ids(tree2).some(id => ids(tree1).includes(id)) && !styleKeys(tree2).some(k => styleKeys(tree1).includes(k)), 'PASTE2_COLLIDES_WITH_PASTE1');
  report.checks.twoPastesDistinctIds = true;

  // ---- undo x2 / redo x2: measure, then undo back to a clean document ---------------------------
  stage = 'T11-undo-redo'; step(stage);
  const historyItems = `(elementor.documents.getCurrent().history.getItems?.()?.models ?? []).map(m=>[m.get('type'),m.get('title'),m.get('status')].join('/'))`;
  report.data.historyBeforeUndo = await cdp.read(historyItems, s());
  const history = async (redo, count, expectRoots, label) => {
    await closePanel();
    for (let n = 1; n <= count; n++) {
      await pause(500);
      await clickNeutral();
      await cdp.key(s(), 'z', 'KeyZ', 90, redo ? 2 | 8 : 2);
      await cdp.until(`${rootIds}.length===${expectRoots(n)}`, s(), `${label}${n}`, 5000);
    }
  };
  /** Two pastes of the same clipboard, undo both, redo both: record style-ID behaviour, then undo both. */
  const measureRedo = async (pA, pB, baseRoots, baseJson, label) => {
    const tA = await cdp.read(treeOf(pA), s());
    const tB = await cdp.read(treeOf(pB), s());
    await history(false, 2, n => baseRoots + 2 - n, `${label}_UNDO`);
    check((await cdp.read(docJson, s())) === baseJson, `${label}_UNDO_NOT_RESTORING_PREEXISTING`);
    await history(true, 2, n => baseRoots + n, `${label}_REDO`);
    const now = await cdp.read(rootIds, s());
    const rA = await cdp.read(treeOf(now.at(-2)), s());
    const rB = await cdp.read(treeOf(now.at(-1)), s());
    const docStyles = JSON.parse(await cdp.read(docJson, s())).flatMap(t => styleKeys(t));
    const finding = {
      rootIdsRestored: now.at(-2) === pA && now.at(-1) === pB,
      shapeRestored: shape(rA) === shape(tA) && shape(rB) === shape(tB),
      classesResolve: classesResolve(rA) && classesResolve(rB),
      styleIdsSameAsBeforeUndo: JSON.stringify(styleKeys(rA)) === JSON.stringify(styleKeys(tA)) && JSON.stringify(styleKeys(rB)) === JSON.stringify(styleKeys(tB)),
      redoneStyleIdsEqualBetweenPastes: JSON.stringify(styleKeys(rA)) === JSON.stringify(styleKeys(rB)),
      docStyleIdsUnique: new Set(docStyles).size === docStyles.length,
      preexistingUnchanged: JSON.stringify(JSON.parse(await cdp.read(docJson, s())).slice(0, baseRoots)) === JSON.stringify(JSON.parse(baseJson)),
    };
    // Independence of local styles after redo, measured on every style ID and class reference.
    finding.stylesIndependentAfterRedo = finding.docStyleIdsUnique && !finding.redoneStyleIdsEqualBetweenPastes && finding.classesResolve && finding.preexistingUnchanged;
    check(finding.rootIdsRestored && finding.shapeRestored && finding.classesResolve, `${label}_REDO_STRUCTURE`);
    // Do not keep (or save) a redone state with colliding local style IDs: undo back to the base.
    await history(false, 2, n => baseRoots + 2 - n, `${label}_UNDO_AGAIN`);
    check((await cdp.read(docJson, s())) === baseJson, `${label}_CLEANUP_NOT_RESTORING`);
    return finding;
  };
  report.findings.redoExtensionCopy = await measureRedo(p1, p2, dstInitial.length, dstInitialTrees, 'EXT');

  // ---- T03 again on the clean document: the two pastes that are kept and saved ---------------
  stage = 'T03-native-paste-3-4'; step(stage);
  const keep = [];
  for (const n of [3, 4]) {
    await prepareVerify(DST.origin);
    net.importFromJson = 0; net.srcOriginRequests = 0; net.results = [];
    await nativePasteFromOtherSite();
    await pause(300);
    report.data[`paste${n}Network`] = { count: net.importFromJson, results: [...net.results] };
    const v = await verifyPaste(DST.origin);
    report.data[`verify${n}`] = v;
    check(/^Estrutura conferida/.test(v) && digestOf(v) === srcDigest && net.importFromJson === 1 && net.srcOriginRequests === 0, `VERIFY${n}_FAILED`);
    keep.push((await cdp.read(rootIds, s())).at(-1));
  }
  const [k1, k2] = keep;
  const keptTrees = [await cdp.read(treeOf(k1), s()), await cdp.read(treeOf(k2), s())];
  check(!ids(keptTrees[1]).some(id => ids(keptTrees[0]).includes(id)) && !styleKeys(keptTrees[1]).some(k => styleKeys(keptTrees[0]).includes(k)), 'KEPT_PASTES_COLLIDE');
  check(!ids(keptTrees[0]).some(id => ids(tree1).includes(id) || ids(tree2).includes(id)), 'KEPT_REUSED_UNDONE_IDS');

  // ---- native edit of the first kept paste's title (independence) -----------------------------
  stage = 'T05-native-title-edit'; step(stage);
  const heading1 = keptTrees[0].elements.find(e => e.widgetType === 'e-heading').id;
  const edited = `WebMaster F01 editado ${dstKey.toUpperCase()}`;
  await selectViaNavigator(heading1);
  const titleField = `[...document.querySelectorAll('#elementor-panel [contenteditable="true"]')].find(e=>(${visibleFn})(e) && e.textContent.trim()==='WebMaster F01')`;
  await cdp.until(`!!(${titleField})`, s(), 'NATIVE_TITLE_CONTROL_MISSING', 10000);
  await cdp.click(titleField, s(), 'NATIVE_TITLE_CONTROL_BLOCKED');
  await keyCtrl('a', 'KeyA', 65, 'selectAll');
  await cdp.send('Input.insertText', { text: edited }, s());
  await cdp.until(`String(elementor.getContainer(${JSON.stringify(heading1)}).model.get('settings').get('title')?.value ?? '').includes(${JSON.stringify(edited)})`, s(), 'NATIVE_TITLE_NOT_APPLIED', 8000);
  report.data.editedTitleValue = await cdp.read(`elementor.getContainer(${JSON.stringify(heading1)}).model.get('settings').get('title')?.value`, s());
  check((await cdp.read(treeOf(k2), s())).elements.find(e => e.widgetType === 'e-heading').settings.title.value === 'WebMaster F01', 'EDIT_LEAKED_TO_OTHER_PASTE');
  const editedPreview = await cdp.read(`${preview}?.querySelector('[data-id=${JSON.stringify(k1)}] h2')?.textContent?.trim()`, s());
  check(editedPreview === edited, 'EDIT_NOT_RENDERED');
  report.checks.nativeTitleEditIndependent = true;
  const p1Final = k1;
  const p2Final = k2;

  // ---- control: Elementor's own copy in the source, two native pastes, same redo measurement --
  stage = 'control-native-copy'; step(stage);
  await use(srcTab);
  await revealNavigator(srcRoot);
  await rightClick(navItem(srcRoot), 'SRC_NAV_ITEM_FOR_COPY');
  await cdp.until(`!!(${visibleMenuItem('Copy')})`, s(), 'NATIVE_COPY_MENU_MISSING', 5000);
  await cdp.click(visibleMenuItem('Copy'), s(), 'NATIVE_COPY_BLOCKED');
  await pause(300);
  await use(dstTab);
  const ctrlBaseRoots = (await cdp.read(rootIds, s())).length;
  const ctrlBaseJson = await cdp.read(docJson, s());
  const ctrl = [];
  for (const n of [1, 2]) {
    await prepareVerify(DST.origin);
    await nativePasteFromOtherSite();
    const v = await verifyPaste(DST.origin);
    report.data[`controlVerify${n}`] = v;
    ctrl.push({ verified: /^Estrutura conferida/.test(v), digestMatchesExtensionCopy: digestOf(v) === srcDigest });
  }
  check(ctrl.every(c => c.verified), 'NATIVE_CONTROL_NOT_VERIFIED');
  const ctrlRoots = (await cdp.read(rootIds, s())).slice(-2);
  report.findings.nativeCopyControl = { pastes: ctrl, redo: await measureRedo(ctrlRoots[0], ctrlRoots[1], ctrlBaseRoots, ctrlBaseJson, 'CTRL') };

  // ---- assisted paste (alternative, NOT T03): our own copy again, panel field, Ctrl+V ----------
  stage = 'assisted-paste'; step(stage);
  // Observation only: the destination origin has no native Elementor clipboard in localStorage
  // (no native Copy ever happened in this profile on this origin). The assisted flow must not need it.
  const nativeStorage = `(() => { const v=elementorCommon.storage.get('clipboard'); return !!(v && v.elements && v.elements.length); })()`;
  report.data.dstNativeClipboardBeforeAssisted = await cdp.read(nativeStorage, s());
  check(report.data.dstNativeClipboardBeforeAssisted === false, 'DST_NATIVE_CLIPBOARD_NOT_EMPTY');
  await use(srcTab);
  await openPanel(SRC.origin);
  await clickPanel('Copiar captura');
  check(/^O navegador aceitou a cópia/.test(await waitStatus('wm-copy-status', 'COPY2_STATUS')), 'COPY2_NOT_ACCEPTED');
  await use(dstTab);
  await openPanel(DST.origin);
  const pasteField = `${sroot}?.getElementById('wm-paste-input')`;
  const hashBeforeField = await cdp.read(docHash, s());
  await revealInPanel(pasteField);
  await cdp.click(pasteField, s(), 'PASTE_FIELD');
  await keyCtrl('v', 'KeyV', 86, 'paste');
  const clipStatus = await waitStatus('wm-clipboard-status', 'ASSISTED_CLIPBOARD_STATUS', 5000);
  check(/^Conteúdo válido: 4 elementos/.test(clipStatus) && clipStatus.includes(`${SRC.origin} (outro site)`), 'ASSISTED_CLIPBOARD_NOT_ACCEPTED');
  check((await cdp.read(`${pasteField}.value`, s())) === '', 'PASTE_FIELD_KEPT_TEXT');
  await pause(500);
  check((await cdp.read(docHash, s())) === hashBeforeField, 'CTRL_V_IN_FIELD_CHANGED_DOCUMENT');
  /** One assisted paste of the text already accepted in the field; double click = one operation. */
  const assistedPaste = async (label, expectTarget, clicks = 1) => {
    if (expectTarget.source.includes('fim do documento')) {
      const selected = await cdp.read(`elementor.selection.getElements().map(c=>c.id)`, s());
      for (const id of selected) {
        await revealNavigator(id);
        const point = await cdp.point(navItem(id), s(), 'DESELECT_NAV_ITEM');
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1, modifiers: 2 }, s());
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1, modifiers: 2 }, s());
      }
      await cdp.until(`elementor.selection.getElements().length===0`, s(), 'DOCUMENT_NOT_DESELECTED', 3000);
    }
    await openPanel(DST.origin);
    await clickPanel('Ler destino');
    const target = await waitStatus('wm-target-status', `${label}_TARGET`);
    check(expectTarget.test(target), `${label}_TARGET_UNEXPECTED`);
    net.importFromJson = 0; net.results = [];
    await clickPanel('Colar no destino', clicks);
    const text = await waitStatus('wm-paste-status', `${label}_STATUS`);
    await pause(500);
    check(/^Colado e conferido no modelo/.test(text) && /A origem difere da URL REST/.test(text), `${label}_FAILED`);
    check(net.importFromJson === 1, `${label}_IMPORT_FROM_JSON_COUNT_${net.importFromJson}`);
    check(await cdp.read(`${btn('Colar no destino')}?.disabled===true`, s()), `${label}_REENABLED`);
    return { text, network: { count: net.importFromJson, results: [...net.results] } };
  };
  const assistedBaseRoots = (await cdp.read(rootIds, s())).length;
  const assistedBaseJson = await cdp.read(docJson, s());
  const ap1 = await assistedPaste('ASSISTED1', /^Destino: fim do documento/, 2);
  check((await cdp.read(rootIds, s())).length === assistedBaseRoots + 1, 'ASSISTED_DOUBLE_CLICK_NOT_SINGLE');
  const ap2 = await assistedPaste('ASSISTED2', /^Destino: fim do documento/);
  report.data.assisted = { first: ap1, second: ap2 };
  const [a1, a2] = (await cdp.read(rootIds, s())).slice(-2);
  const ta1 = await cdp.read(treeOf(a1), s());
  const ta2 = await cdp.read(treeOf(a2), s());
  check(!styleKeys(ta2).some(k => styleKeys(ta1).includes(k)) && !ids(ta2).some(id => ids(ta1).includes(id)), 'ASSISTED_PASTES_COLLIDE');
  report.checks.assistedTwoPastesSameTextDistinct = true;

  stage = 'T11-assisted-undo-redo'; step(stage);
  report.findings.redoAssisted = await measureRedo(a1, a2, assistedBaseRoots, assistedBaseJson, 'ASSISTED');
  check(report.findings.redoAssisted.docStyleIdsUnique && report.findings.redoAssisted.classesResolve, 'ASSISTED_REDO_STYLES_INVALID');

  stage = 'assisted-into-explicit-container'; step(stage);
  // Clean document again (measureRedo undid both). Keep one document paste, then one inside it.
  const ap3 = await assistedPaste('ASSISTED3', /^Destino: fim do documento/);
  const a3 = (await cdp.read(rootIds, s())).at(-1);
  const a3ChildrenBefore = (await cdp.read(treeOf(a3), s())).elements.map(e => e.id);
  const rootsBeforeNested = await cdp.read(rootIds, s());
  await selectViaNavigator(a3);
  const ap4 = await assistedPaste('ASSISTED4', new RegExp(`contêiner e-flexbox ${a3}`));
  report.data.assisted.third = ap3;
  report.data.assisted.nested = ap4;
  const a3After = await cdp.read(treeOf(a3), s());
  const nestedNew = a3After.elements.slice(a3ChildrenBefore.length);
  check(JSON.stringify(await cdp.read(rootIds, s())) === JSON.stringify(rootsBeforeNested), 'ASSISTED_NESTED_ESCAPED_TO_ROOT');
  check(JSON.stringify(a3After.elements.slice(0, a3ChildrenBefore.length).map(e => e.id)) === JSON.stringify(a3ChildrenBefore), 'ASSISTED_NESTED_SIBLINGS');
  check(nestedNew.length === 1 && nestedNew[0].elType === 'e-flexbox' && shape(nestedNew[0]) === shape(srcTree), 'ASSISTED_NESTED_WRAPPER_OR_SHAPE');
  check(/posição 3/.test(ap4.text), 'ASSISTED_NESTED_INDEX');
  report.checks.assistedExplicitContainerNoWrapper = true;
  report.checks.assistedWithoutNativeLocalStorage = true;

  // ---- negatives through the real clipboard (assisted field) ------------------------------------
  stage = 'T15-clipboard-negatives'; step(stage);
  const f01Raw = JSON.parse(fs.readFileSync(path.join(app, 'src/native/fixtures/f01.json'), 'utf8'));
  const env = (tree, extra = {}) => JSON.stringify({ type: 'elementor', siteurl: `${SRC.origin}/index.php?rest_route=/`, elements: [tree], ...extra });
  const mutate = fn => { const t = JSON.parse(JSON.stringify(f01Raw)); fn(t); return t; };
  const negatives = {
    notJson: 'texto comum sem JSON',
    wrongType: JSON.stringify({ type: 'page', siteurl: `${SRC.origin}/index.php?rest_route=/`, elements: [f01Raw] }),
    tooLarge: 'x'.repeat(100 * 1024),
    tooDeep: '['.repeat(60) + ']'.repeat(60),
    foreignSiteurl: JSON.stringify({ type: 'elementor', siteurl: 'https://evil.example/wp-json/', elements: [f01Raw] }),
    twoRoots: JSON.stringify({ type: 'elementor', siteurl: `${SRC.origin}/index.php?rest_route=/`, elements: [f01Raw, f01Raw] }),
    imageWidget: env(mutate(t => { t.elements[0].widgetType = 'e-image'; })),
    globalClass: env(mutate(t => { t.settings.classes.value.push('g-1234567'); })),
    scriptInTitle: env(mutate(t => { t.elements[0].settings.title.value = '<script>alert(1)</script>'; })),
  };
  report.data.negatives = {};
  const dstHashBeforeNegatives = await cdp.read(docHash, s());
  for (const [name, payload] of Object.entries(negatives)) {
    await copyPayloadFromTextarea(payload);
    await openPanel(DST.origin);
    await revealInPanel(pasteField);
    await cdp.click(pasteField, s(), 'PASTE_FIELD');
    await keyCtrl('v', 'KeyV', 86, 'paste');
    const text = await waitStatus('wm-clipboard-status', `NEGATIVE_${name}`, 5000);
    const refused = /^Recusado: o conteúdo colado/.test(text);
    report.data.negatives[name] = { refused, reason: (/\(([^)]*)\)\s*$/.exec(text) ?? [])[1] ?? null };
    check(refused, `NEGATIVE_NOT_REFUSED_${name}`);
    check(await cdp.read(`${btn('Colar no destino')}?.disabled===true`, s()), `NEGATIVE_ENABLED_PASTE_${name}`);
  }
  check((await cdp.read(docHash, s())) === dstHashBeforeNegatives, 'NEGATIVES_CHANGED_DOCUMENT');
  report.checks.invalidClipboardRefused = true;

  stage = 'T15-synthetic-paste-event'; step(stage);
  // NEGATIVE PROBE: page-realm synthetic paste event carrying a valid envelope (isTrusted=false).
  await cdp.read(`(() => { const dt=new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(env(f01Raw))}); const e=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,composed:true,cancelable:true}); ${pasteField}.dispatchEvent(e); return true; })()`, s());
  const synthetic = await waitStatus('wm-clipboard-status', 'SYNTHETIC_PASTE_STATUS', 5000);
  check(/gesto real/.test(synthetic), 'SYNTHETIC_PASTE_NOT_REFUSED');
  check(await cdp.read(`${btn('Colar no destino')}?.disabled===true`, s()), 'SYNTHETIC_PASTE_ENABLED');
  // NEGATIVE PROBE: forged bridge/native messages from the page for the new commands.
  const hashBeforeForged = await cdp.read(docHash, s());
  await cdp.read(`(() => { for (const command of ['paste','baseline','verify','copy']) window.postMessage({channel:'webmaster.poc.bridge',v:1,kind:'request',id:'forgedforgedforged0'+command.length,command}, location.origin);
    window.postMessage({channel:'webmaster.poc.native',v:1,requestId:'forgedforgedforged09',postId:${DST.post},action:{type:'paste',envelope:{siteurl:'${SRC.origin}/index.php?rest_route=/',tree:{}},target:{kind:'document'}}}, location.origin); return true; })()`, s());
  await pause(1500);
  check((await cdp.read(docHash, s())) === hashBeforeForged, 'FORGED_MESSAGE_MUTATED');
  report.checks.syntheticPasteAndForgedMessagesRefused = true;

  // ---- Ctrl+V in the panel field with a selection and an OLD native clipboard in localStorage ----
  stage = 'ctrl-v-field-with-native-storage'; step(stage);
  // Prime the destination's native storage with a REAL native Copy (context menu), not by evaluate.
  await revealNavigator(k2);
  await rightClick(navItem(k2), 'DST_NAV_ITEM_FOR_COPY');
  await cdp.until(`!!(${visibleMenuItem('Copy')})`, s(), 'DST_NATIVE_COPY_MENU_MISSING', 5000);
  await cdp.click(visibleMenuItem('Copy'), s(), 'DST_NATIVE_COPY_BLOCKED');
  await pause(300);
  report.data.dstNativeClipboardPrimed = await cdp.read(nativeStorage, s());
  check(report.data.dstNativeClipboardPrimed === true, 'DST_NATIVE_CLIPBOARD_NOT_PRIMED');
  await selectViaNavigator(a3);
  await openPanel(DST.origin);
  check(await cdp.read(`elementor.selection.getElements().length===1`, s()), 'SELECTION_LOST');
  const hashPrimed = await cdp.read(docHash, s());
  await revealInPanel(pasteField);
  await cdp.click(pasteField, s(), 'PASTE_FIELD_PRIMED');
  await keyCtrl('v', 'KeyV', 86, 'paste');
  report.data.primedFieldStatus = (await waitStatus('wm-clipboard-status', 'PRIMED_FIELD_STATUS', 5000)).slice(0, 60);
  await pause(1000);
  check((await cdp.read(docHash, s())) === hashPrimed, 'CTRL_V_FIELD_TRIGGERED_NATIVE_PASTE');
  check(await cdp.read(`${btn('Colar no destino')}?.disabled===true`, s()), 'CTRL_V_FIELD_ENABLED_WRITE_WITHOUT_TARGET');
  report.checks.ctrlVInFieldNoNativePasteWithPrimedStorage = true;

  // ---- save destination, reopen, frontend without extension -----------------------------------
  stage = 'save-reopen'; step(stage);
  await closePanel();
  const beforeSave = await cdp.read(docJson, s());
  await publish(cdp, s());
  await openEditor(cdp, s(), DST.origin, DST.post);
  const afterReopen = await cdp.read(docJson, s());
  fs.writeFileSync(path.join(evidence, 'dst-model-before-save.json'), beforeSave);
  fs.writeFileSync(path.join(evidence, 'dst-model-after-reopen.json'), afterReopen);
  const semantic = text => {
    const walk = v => {
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') {
        const out = {};
        for (const k of Object.keys(v).sort()) {
          const x = v[k];
          if (k === 'editSettings' || k === 'defaultEditSettings') continue;
          if ((k === 'interactions' || k === 'editor_settings') && x && typeof x === 'object' && Object.keys(x).length === 0) continue;
          if (k === '_element_id' && x === '') continue;
          if (k === 'custom_css' && x === null) continue;
          out[k] = walk(x);
        }
        return out;
      }
      return v;
    };
    return JSON.stringify(walk(JSON.parse(text)));
  };
  report.data.reopenSemanticEqual = semantic(beforeSave) === semantic(afterReopen);
  check(report.data.reopenSemanticEqual, 'REOPEN_SEMANTIC_DIFF');
  const finalRoots = await cdp.read(rootIds, s());
  report.data.addedRoots = finalRoots.slice(dstInitial.length);
  check(JSON.stringify(report.data.addedRoots) === JSON.stringify([p1Final, p2Final, a3]), 'REOPEN_ROOT_COUNT');
  report.checks.saveReopen = true;

  stage = 'T13-frontend-without-extension'; step(stage);
  await cdp.send('Extensions.uninstall', { id: extensionId });
  check(!(await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === extensionId), 'EXTENSION_STILL_INSTALLED');
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId: anonTarget } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId: anon } = await cdp.send('Target.attachToTarget', { targetId: anonTarget, flatten: true });
  await cdp.send('Page.enable', {}, anon);
  await cdp.send('Runtime.enable', {}, anon);
  await cdp.send('Page.navigate', { url: `${DST.origin}/?page_id=${DST.post}` }, anon);
  await cdp.until(`document.readyState==='complete' && !!document.querySelector('[data-id=${JSON.stringify(p2Final)}]')`, anon, 'FRONTEND_MISSING_PASTE', 30000);
  report.data.frontend = await cdp.read(`(() => { const e=document.querySelector('[data-id=${JSON.stringify(p2Final)}]'); const h=e.querySelector('h2'); const cs=getComputedStyle(e);
    const e1=document.querySelector('[data-id=${JSON.stringify(p1Final)}]');
    return {h2:h?.textContent?.trim(), edited:e1?.querySelector('h2')?.textContent?.trim(), gap:cs.rowGap, padding:cs.paddingTop, h2Size:getComputedStyle(h).fontSize,
      anonymous: !document.querySelector('#wpadminbar'), panel:!!document.querySelector('webmaster-panel'),
      htmlMentionsSource: document.documentElement.outerHTML.includes(${JSON.stringify(SRC.origin)}),
      sourceRequests: performance.getEntriesByType('resource').filter(r=>r.name.startsWith(${JSON.stringify(SRC.origin)})).length,
      externalHosts:[...new Set(performance.getEntriesByType('resource').filter(r=>!r.name.startsWith(location.origin)).map(r=>new URL(r.name).host))]}; })()`, anon);
  const fe = report.data.frontend;
  check(fe.h2 === 'WebMaster F01' && fe.edited === edited && fe.gap === '16px' && fe.padding === '24px' && fe.h2Size === '32px' && fe.anonymous && !fe.panel && !fe.htmlMentionsSource && fe.sourceRequests === 0, 'FRONTEND_NOT_INDEPENDENT');
  report.checks.frontendIndependent = true;
  report.passed = true;
  // Journey completed = no assertion failed. Not every requirement is approved: redo is a finding.
  report.verdict = {
    transportT03NativeDialog: 'aprovado nesta jornada (cópia WebMaster + diálogo nativo + conferência estrutural + impressão igual)',
    nativeDialogRedoTwoPastes: report.findings.redoExtensionCopy.stylesIndependentAfterRedo ? 'estilos independentes' : 'FALHOU: estilos locais colidem após undo×2/redo×2 (Elementor 4.4.2)',
    nativeCopyControlRedo: report.findings.nativeCopyControl.redo.stylesIndependentAfterRedo ? 'estilos independentes' : 'FALHOU igual (controle com Copy nativo)',
    assistedRedoTwoPastes: report.findings.redoAssisted.stylesIndependentAfterRedo ? 'estilos independentes' : 'FALHOU: estilos locais colidem',
    t11: 'parcial',
  };
  step('passed');
} catch (error) {
  report.passed = false;
  report.failure = { stage, code: String(error.message).slice(0, 200) };
  try { report.failure.panel = await cdp.read(`({copy:${statusText('wm-copy-status')},baseline:${statusText('wm-baseline-status')},verify:${statusText('wm-verify-status')},clip:${statusText('wm-clipboard-status')},paste:${statusText('wm-paste-status')}})`, current); } catch {}
  try { const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, current); fs.writeFileSync(path.join(evidence, 'failure.png'), Buffer.from(shot.data, 'base64')); } catch {}
  console.log(JSON.stringify({ browser, direction, failedStage: stage, code: report.failure.code }));
} finally {
  await close();
  report.windowsClipboardSequenceUnchanged = windowsClipboardSequence() === seqBefore;
  fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ evidence: path.relative(app, evidence), passed: report.passed, checks: report.checks, findings: report.findings, windowsClipboardSequenceUnchanged: report.windowsClipboardSequenceUnchanged }));
process.exitCode = report.passed ? 0 : 1;
