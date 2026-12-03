// Real-browser journey for the extension's native insertion/capture (Node 24, no dependencies).
// Usage: node scripts/native-insert-journey.mjs --secrets-dir <dir> --browser chrome|edge --site a|b --post <own page id>
//        [--protected-post 5]
// Only own lab pages registered by the operator are mutated; 5/25/32 are refused here as well.
// All panel/editor actions use CDP Input (real, trusted events). Runtime.evaluate only reads the
// model, except the explicit T15 negative probes (forged click/postMessage from the page realm).
// Saving uses a real click on the native Publish button (authorized for own test pages only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { SITES, check, launch, login, newTab, openEditor, pause, publish, visibleFn } from './cdp-lab.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };
const secrets = arg('--secrets-dir');
const browser = arg('--browser', 'chrome');
const site = arg('--site', 'b');
const post = Number(arg('--post'));
const protectedPost = Number(arg('--protected-post', '5'));
const PROTECTED = new Set([5, 25, 32]);
const PILOT_POSTS = { a: new Set([8, 9, 10]), b: new Set([57, 58, 59, 69, 70]) };
check(secrets, 'MISSING_SECRETS_DIR');
check(SITES[site], 'UNKNOWN_SITE');
check(Number.isInteger(post) && post > 0 && !PROTECTED.has(post) && PILOT_POSTS[site]?.has(post), 'POST_NOT_OWN_TEST_PAGE');
const origin = `http://127.0.0.1:${SITES[site]}`;
const build = path.join(app, '.output', 'chrome-mv3');
const evidence = path.join(app, 'test-results', `native-insert-${browser}-${site}-${Date.now()}`);
fs.mkdirSync(evidence, { recursive: true });
const buildHash = createHash('sha256');
(function hashBuild(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const f = path.join(dir, name);
    if (fs.statSync(f).isDirectory()) hashBuild(f); else buildHash.update(path.relative(build, f).replaceAll('\\', '/')).update(fs.readFileSync(f));
  }
})(build);
const report = { checkedAt: new Date().toISOString(), node: process.version, browser, site, origin, post, buildSha256: buildHash.digest('hex'), steps: [], checks: {}, data: {} };
const step = name => { report.steps.push(name); console.log(JSON.stringify({ browser, site, step: name })); };

// ---- page expressions -------------------------------------------------------------------------
const host = `document.querySelector('webmaster-panel')`;
const sroot = `${host}?.shadowRoot`;
const btn = text => `[...(${sroot}?.querySelectorAll('button')??[])].find(b=>b.textContent===${JSON.stringify(text)})`;
const statusText = id => `(${sroot}?.getElementById(${JSON.stringify(id)})?.textContent ?? '')`;
const rootIds = `elementor.elements.models.map(m=>String(m.get('id')))`;
const treeOf = id => `JSON.parse(JSON.stringify(elementor.getContainer(${JSON.stringify(id)}).model.toJSON({remove:['defaultEditSettings','editSettings']})))`;
const docHash = `(async () => { const t=JSON.stringify(elementor.elements.toJSON()); const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join(''); })()`;
const previewEl = id => `document.querySelector('#elementor-preview-iframe')?.contentDocument?.querySelector('[data-id=${JSON.stringify(id)}]')`;
const flat = t => [t, ...(t.elements ?? []).flatMap(flat)];
const ids = t => flat(t).map(e => e.id);
const styleKeys = t => flat(t).flatMap(e => Object.keys(e.styles ?? {}));
const shape = t => flat(t).map(e => e.widgetType ?? e.elType).join(',');

const { cdp, close } = await launch(browser, path.join(evidence, 'profile'));
let s;
let stage = 'launch';
try {
  report.browserVersion = (await cdp.send('Browser.getVersion')).product;
  const { id: extensionId } = await cdp.send('Extensions.loadUnpacked', { path: build });
  check((await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === extensionId && e.enabled), 'EXTENSION_NOT_LOADED');
  const tab = await newTab(cdp);
  s = tab.sessionId;
  const action = async () => {
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab', exclude: false }] });
    const t = targetInfos.find(x => x.type === 'tab' && x.url.startsWith(`${origin}/`));
    check(t, 'LAB_TAB_NOT_FOUND');
    await cdp.send('Extensions.triggerAction', { id: extensionId, targetId: t.targetId });
  };
  const openPanel = async () => {
    if (await cdp.read(`!!${host}`, s)) return;
    await action();
    await cdp.until(`!!${sroot}?.querySelector('.wm-panel')`, s, 'PANEL_NOT_OPENED');
  };
  const clickPanel = async (text, clickCount = 1) => cdp.click(btn(text), s, `PANEL_BUTTON_${text}`, clickCount);
  const waitStatus = async (id, label, timeout = 20000) => {
    await cdp.until(`(() => { const t=${statusText(id)}; return t && t!=='Executando…'; })()`, s, label, timeout);
    return cdp.read(statusText(id), s);
  };
  const clickOutsidePanel = async () => {
    // Real click on a neutral native control so editor hotkeys receive the next keys.
    // Static title of the native left panel ("Elements"): no menu/popover attached.
    const target = `(document.querySelector('#elementor-panel-header-title') || [...document.querySelectorAll('#elementor-panel *')].find(e=>e.children.length===0 && e.textContent.trim()==='Elements'))`;
    await cdp.click(target, s, 'NEUTRAL_EDITOR_CONTROL');
  };

  const selectViaNavigator = async id => {
    // Native Structure panel item; a real click selects the element. Close our panel if it covers it.
    const item = `document.querySelector('#elementor-navigator [data-id=${JSON.stringify(id)}] > .elementor-navigator__item .elementor-navigator__element__title')`;
    const visible = async () => cdp.read(`(() => { const e=${item}; if(!e) return false; const b=e.getBoundingClientRect(); return b.width>0&&b.height>0; })()`, s);
    if (await cdp.read(`!!${host}`, s)) {
      await clickPanel('Fechar');
      await cdp.until(`!${host}`, s, 'PANEL_NOT_CLOSED', 3000);
    }
    if (!(await visible())) {
      await cdp.click(`document.querySelector('#elementor-navigator__toggle-all')`, s, 'NAVIGATOR_EXPAND');
      await pause(400);
    }
    if (!(await visible())) await cdp.click(`document.querySelector('#elementor-navigator__toggle-all')`, s, 'NAVIGATOR_EXPAND2');
    // Real mouse-wheel scrolling over the Structure list until the item is inside its viewport.
    const list = `document.querySelector('#elementor-navigator__elements')`;
    for (let n = 0; n < 15; n++) {
      const where = await cdp.read(`(() => { const e=${item}, l=${list}; if(!e||!l) return null; const b=e.getBoundingClientRect(), r=l.getBoundingClientRect();
        return {inside: b.top>=r.top && b.bottom<=r.bottom, below: b.bottom>r.bottom, x: r.left+r.width/2, y: r.top+r.height/2}; })()`, s);
      check(where, 'NAVIGATOR_ITEM_MISSING');
      if (where.inside) break;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: where.x, y: where.y, deltaX: 0, deltaY: where.below ? 120 : -120 }, s);
      await pause(150);
    }
    await cdp.click(item, s, 'NAVIGATOR_ITEM_BLOCKED');
    await cdp.until(`(() => { const sel=elementor.selection.getElements(); return sel.length===1 && sel[0].id===${JSON.stringify(id)}; })()`, s, `SELECT_${id}_FAILED`, 5000);
  };

  stage = 'login'; step(stage);
  await login(cdp, s, origin, secrets, site);

  // ---- protected page: real refusal, no execution -----------------------------------------
  stage = 'protected-post-refusal'; step(stage);
  await openEditor(cdp, s, origin, protectedPost);
  const protectedBefore = await cdp.read(docHash, s);
  await openPanel();
  await clickPanel('Ler destino');
  report.data.protectedStatus = await waitStatus('wm-target-status', 'PROTECTED_STATUS');
  check(/protegida/.test(report.data.protectedStatus), 'PROTECTED_POST_NOT_REFUSED');
  check(await cdp.read(`${btn('Inserir F01')}?.disabled===true`, s), 'PROTECTED_INSERT_ENABLED');
  check((await cdp.read(docHash, s)) === protectedBefore, 'PROTECTED_MODEL_CHANGED');
  report.checks.protectedPostRefused = true;

  // ---- own page -------------------------------------------------------------------------------
  stage = 'open-own-page'; step(stage);
  await openEditor(cdp, s, origin, post);
  const initialRoots = await cdp.read(rootIds, s);
  report.data.initialRootCount = initialRoots.length;
  await openPanel();

  stage = 'insert-disabled-before-target'; step(stage);
  check(await cdp.read(`${btn('Inserir F01')}?.disabled===true`, s), 'INSERT_ENABLED_WITHOUT_TARGET');

  stage = 'T15-forged-click'; step(stage);
  // Page-realm script clicking the open shadow root: isTrusted=false, must be refused.
  await cdp.read(`${btn('Ler destino')}.click(), true`, s);
  report.data.forgedClickStatus = await waitStatus('wm-target-status', 'FORGED_CLICK_STATUS');
  check(/gesto real/.test(report.data.forgedClickStatus), 'FORGED_CLICK_NOT_REFUSED');
  check(await cdp.read(`${btn('Inserir F01')}?.disabled===true`, s), 'FORGED_CLICK_PREPARED_OP');
  report.checks.forgedClickRefused = true;

  stage = 'T15-forged-bridge-message'; step(stage);
  const hashBeforeForged = await cdp.read(docHash, s);
  await cdp.read(`(() => { for (const command of ['insert','insert-fixture','import','run']) window.postMessage({channel:'webmaster.poc.bridge',v:1,kind:'request',id:'forgedforgedforged01',command}, location.origin);
    window.postMessage({channel:'webmaster.poc.native',v:1,requestId:'forgedforgedforged02',postId:${post},action:{type:'insert',source:{kind:'fixture',fixtureId:'f01'},target:{kind:'document'}}}, location.origin); return true; })()`, s);
  await pause(1500);
  check((await cdp.read(docHash, s)) === hashBeforeForged, 'FORGED_MESSAGE_MUTATED');
  check((await cdp.read(rootIds, s)).length === initialRoots.length, 'FORGED_MESSAGE_INSERTED');
  report.checks.forgedMessagesNoWrite = true;

  stage = 'T04-insert-first'; step(stage);
  await clickPanel('Ler destino');
  report.data.target1 = await waitStatus('wm-target-status', 'TARGET1_STATUS');
  check(/^Destino: fim do documento/.test(report.data.target1), 'TARGET1_NOT_DOCUMENT');
  // Double click on the insert button: one operation, one insertion.
  await clickPanel('Inserir F01', 2);
  report.data.insert1 = await waitStatus('wm-insert-status', 'INSERT1_STATUS');
  check(/^Inserido e conferido/.test(report.data.insert1), 'INSERT1_FAILED');
  await pause(500);
  const roots1 = await cdp.read(rootIds, s);
  check(roots1.length === initialRoots.length + 1, 'INSERT1_NOT_EXACTLY_ONE');
  const first = roots1.at(-1);
  const tree1 = await cdp.read(treeOf(first), s);
  check(shape(tree1) === 'e-flexbox,e-heading,e-paragraph,e-button', 'INSERT1_SHAPE');
  check(!ids(tree1).some(id => id.startsWith('f01')), 'INSERT1_REUSED_FIXTURE_IDS');
  check(!styleKeys(tree1).some(k => k.includes('-f01')), 'INSERT1_STYLE_IDS_NOT_REMAPPED');
  check(flat(tree1).every(e => (e.settings?.classes?.value ?? []).every(c => c in (e.styles ?? {}))), 'INSERT1_CLASSES_UNRESOLVED');
  report.checks.insertOnceWithReadback = true;
  check(await cdp.read(`${btn('Inserir F01')}?.disabled===true`, s), 'INSERT_REENABLED_SAME_OPERATION');
  report.checks.doubleClickSingleInsert = true;
  const rendered1 = await cdp.read(`(() => { const e=${previewEl(first)}; if(!e) return null; const h=e.querySelector('h2'); const b=e.querySelector('button, a'); const cs=getComputedStyle(e);
    return {h2:h?.textContent?.trim(), button:b?.textContent?.trim(), gap:cs.rowGap, padding:cs.paddingTop, bg:cs.backgroundColor, h2Size:h&&getComputedStyle(h).fontSize}; })()`, s);
  report.data.rendered1 = rendered1;
  check(rendered1?.h2 === 'WebMaster F01' && rendered1.gap === '16px' && rendered1.padding === '24px' && rendered1.h2Size === '32px', 'INSERT1_NOT_RENDERED_WITH_STYLES');

  stage = 'T04-insert-second'; step(stage);
  await clickPanel('Ler destino');
  await waitStatus('wm-target-status', 'TARGET2_STATUS');
  await clickPanel('Inserir F01');
  report.data.insert2 = await waitStatus('wm-insert-status', 'INSERT2_STATUS');
  check(/^Inserido e conferido/.test(report.data.insert2), 'INSERT2_FAILED');
  const roots2 = await cdp.read(rootIds, s);
  check(roots2.length === initialRoots.length + 2, 'INSERT2_COUNT');
  const second = roots2.at(-1);
  const tree2 = await cdp.read(treeOf(second), s);
  const overlapIds = ids(tree2).filter(id => ids(tree1).includes(id));
  const overlapStyles = styleKeys(tree2).filter(k => styleKeys(tree1).includes(k));
  check(overlapIds.length === 0 && overlapStyles.length === 0, 'INSERT2_COLLISION');
  report.checks.twoInsertionsDistinctIds = true;
  report.data.idCounts = { elements: ids(tree1).length, styles: styleKeys(tree1).length };

  stage = 'T11-undo-redo'; step(stage);
  await clickOutsidePanel();
  await cdp.key(s, 'z', 'KeyZ', 90, 2);
  await cdp.until(`${rootIds}.length===${initialRoots.length + 1}`, s, 'UNDO_DID_NOT_REMOVE', 5000);
  check((await cdp.read(rootIds, s)).at(-1) === first, 'UNDO_REMOVED_WRONG_ELEMENT');
  await cdp.key(s, 'z', 'KeyZ', 90, 2 | 8);
  await cdp.until(`${rootIds}.length===${initialRoots.length + 2}`, s, 'REDO_DID_NOT_RESTORE', 5000);
  const redone = await cdp.read(treeOf((await cdp.read(rootIds, s)).at(-1)), s);
  report.data.redoSameIds = JSON.stringify(ids(redone)) === JSON.stringify(ids(tree2));
  report.data.redoSameStyles = JSON.stringify(styleKeys(redone)) === JSON.stringify(styleKeys(tree2));
  // Finding to record, not to hide: does redo restore the pre-hook (fixture) local style IDs?
  report.data.redoStyleIds = styleKeys(redone);
  report.data.insertedStyleIds = styleKeys(tree2);
  report.data.redoRestoresFixtureStyleIds = styleKeys(redone).some(k => /-f01[a-z]+-s1$/.test(k));
  check(!report.data.redoRestoresFixtureStyleIds, 'REDO_RESTORED_FIXTURE_STYLE_IDS');
  // Every local style ID in the whole document must be unique after undo/redo.
  const allStyles = (await cdp.read(`JSON.stringify(elementor.elements.toJSON())`, s));
  const docStyleKeys = JSON.parse(allStyles).flatMap(t => styleKeys(t));
  report.data.docStyleIdsUnique = new Set(docStyleKeys).size === docStyleKeys.length;
  check(report.data.docStyleIdsUnique, 'DOC_STYLE_IDS_COLLIDE_AFTER_REDO');
  check(shape(redone) === shape(tree2), 'REDO_SHAPE');
  check(flat(redone).every(e => (e.settings?.classes?.value ?? []).every(c => c in (e.styles ?? {}))), 'REDO_CLASSES_UNRESOLVED');
  report.checks.undoRedoInsertion = true;
  const secondNow = (await cdp.read(rootIds, s)).at(-1);

  stage = 'T09-capture-select'; step(stage);
  // Select the first inserted flexbox by a real click on its native Structure (navigator) item.
  await selectViaNavigator(first);
  await openPanel();
  await clickPanel('Capturar seleção');
  report.data.capture = await waitStatus('wm-capture-status', 'CAPTURE_STATUS');
  check(/^Capturado: 4 elementos/.test(report.data.capture), 'CAPTURE_FAILED');
  report.checks.captureSubset = true;

  stage = 'T09-reinsert-into-selected-container'; step(stage);
  await clickPanel('Ler destino');
  report.data.target3 = await waitStatus('wm-target-status', 'TARGET3_STATUS');
  check(report.data.target3.includes(`contêiner e-flexbox ${first}`), 'TARGET3_NOT_SELECTED_CONTAINER');
  await clickPanel('Reinserir captura');
  report.data.reinsert = await waitStatus('wm-insert-status', 'REINSERT_STATUS');
  check(/^Inserido e conferido/.test(report.data.reinsert) && /posição 3/.test(report.data.reinsert), 'REINSERT_FAILED');
  const tree1b = await cdp.read(treeOf(first), s);
  check(shape(tree1b) === 'e-flexbox,e-heading,e-paragraph,e-button,e-flexbox,e-heading,e-paragraph,e-button', 'REINSERT_NOT_CHILD_OF_TARGET');
  const nested = tree1b.elements[3];
  check(!ids(nested).some(id => ids(tree1).includes(id)) && !styleKeys(nested).some(k => styleKeys(tree1).includes(k)), 'REINSERT_COLLISION');
  check((await cdp.read(rootIds, s)).length === initialRoots.length + 2, 'REINSERT_TOUCHED_ROOT');
  report.checks.reinsertIntoExplicitContainer = true;

  stage = 'stale-target-refused'; step(stage);
  // Destination read, then the container is deleted by the native Delete key: insert must fail closed.
  const nestedId = nested.id;
  await selectViaNavigator(nestedId);
  await openPanel();
  await clickPanel('Ler destino');
  check((await waitStatus('wm-target-status', 'TARGET4_STATUS')).includes(nestedId), 'TARGET4_NOT_NESTED');
  // Focus the native Structure item of the (still selected) container, then the native Delete key.
  await selectViaNavigator(nestedId);
  // Native context menu on the Structure item → Delete.
  const navItem = `document.querySelector('#elementor-navigator [data-id=${JSON.stringify(nestedId)}] > .elementor-navigator__item .elementor-navigator__element__title')`;
  const rp = await cdp.point(navItem, s, 'NAV_ITEM_FOR_CONTEXT');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...rp, button: 'right', clickCount: 1 }, s);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rp, button: 'right', clickCount: 1 }, s);
  const deleteItem = `[...document.querySelectorAll('body *')].find(e=>e.children.length===0 && e.textContent.trim()==='Delete' && (${visibleFn})(e))`;
  await cdp.until(`!!(${deleteItem})`, s, 'CONTEXT_MENU_DELETE_MISSING', 5000);
  await cdp.click(deleteItem, s, 'CONTEXT_MENU_DELETE_BLOCKED');
  await cdp.until(`!elementor.getContainer(${JSON.stringify(nestedId)})`, s, 'NATIVE_DELETE_FAILED', 5000);
  const beforeStale = await cdp.read(docHash, s);
  await openPanel();
  await clickPanel('Inserir F01');
  report.data.staleInsert = await waitStatus('wm-insert-status', 'STALE_STATUS');
  check(/destino não existe/.test(report.data.staleInsert), 'STALE_TARGET_NOT_REFUSED');
  check((await cdp.read(docHash, s)) === beforeStale, 'STALE_TARGET_MUTATED');
  report.checks.staleTargetFailsClosed = true;

  stage = 'save-reopen'; step(stage);
  const beforeSave = await cdp.read(`JSON.stringify(elementor.elements.toJSON())`, s);
  await publish(cdp, s);
  await openEditor(cdp, s, origin, post);
  const afterReopen = await cdp.read(`JSON.stringify(elementor.elements.toJSON())`, s);
  fs.writeFileSync(path.join(evidence, 'model-before-save.json'), beforeSave);
  fs.writeFileSync(path.join(evidence, 'model-after-reopen.json'), afterReopen);
  // Semantic comparison: key order, empty `interactions` ({} in session, [] from PHP), empty
  // `_element_id`, empty `editor_settings` and editor UI state are not content.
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
          // Free (site A) persists variants without `custom_css`; PRO Elements keeps `null`.
          if (k === 'custom_css' && x === null) continue;
          out[k] = walk(x);
        }
        return out;
      }
      return v;
    };
    return JSON.stringify(walk(JSON.parse(text)));
  };
  report.data.reopenTextEqual = beforeSave === afterReopen;
  report.data.reopenSemanticEqual = semantic(beforeSave) === semantic(afterReopen);
  report.data.reopenCustomCssKeyDropped = /"custom_css":null/.test(beforeSave) && !/"custom_css"/.test(afterReopen);
  check(report.data.reopenSemanticEqual, 'REOPEN_SEMANTIC_DIFF');
  check((await cdp.read(rootIds, s)).length === initialRoots.length + 2, 'REOPEN_ROOT_COUNT');
  check(shape(await cdp.read(treeOf(first), s)) === 'e-flexbox,e-heading,e-paragraph,e-button', 'REOPEN_SHAPE');
  report.checks.saveReopen = true;
  report.data.final = { roots: (await cdp.read(rootIds, s)).slice(initialRoots.length), first, second: secondNow };
  report.data.finalModelSha256 = await cdp.read(docHash, s);

  stage = 'T13-extension-removed-frontend'; step(stage);
  await cdp.send('Extensions.uninstall', { id: extensionId });
  check(!(await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === extensionId), 'EXTENSION_STILL_INSTALLED');
  // Anonymous frontend: separate browser context without the editor session cookies.
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId: anonTarget } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId: anon } = await cdp.send('Target.attachToTarget', { targetId: anonTarget, flatten: true });
  await cdp.send('Page.enable', {}, anon);
  await cdp.send('Runtime.enable', {}, anon);
  await cdp.send('Page.navigate', { url: `${origin}/?page_id=${post}` }, anon);
  await cdp.until(`document.readyState==='complete' && !!document.querySelector('[data-id=${JSON.stringify(first)}]')`, anon, 'FRONTEND_MISSING_INSERTED', 30000);
  report.data.frontendAnonymous = await cdp.read(`!document.querySelector('#wpadminbar') && !document.cookie.includes('wordpress_logged_in')`, anon);
  const sMain = s;
  s = anon;
  report.data.frontend = await cdp.read(`(() => { const e=document.querySelector('[data-id=${JSON.stringify(first)}]'); const h=e.querySelector('h2'); const cs=getComputedStyle(e);
    return {h2:h?.textContent?.trim(), gap:cs.rowGap, padding:cs.paddingTop, bg:cs.backgroundColor, h2Size:getComputedStyle(h).fontSize, buttons:e.querySelectorAll('button, a.e-button, .e-button').length,
      panel:!!document.querySelector('webmaster-panel'), extResources:performance.getEntriesByType('resource').filter(r=>!r.name.startsWith(location.origin)).map(r=>new URL(r.name).host)}; })()`, s);
  check(report.data.frontend.h2 === 'WebMaster F01' && report.data.frontend.gap === '16px' && report.data.frontend.h2Size === '32px' && !report.data.frontend.panel && report.data.frontendAnonymous, 'FRONTEND_NOT_INDEPENDENT');
  s = sMain;
  await openEditor(cdp, s, origin, post);
  check(!(await cdp.read(`!!${host}`, s)) && (await cdp.read(rootIds, s)).length === initialRoots.length + 2, 'EDITOR_WITHOUT_EXTENSION');
  report.checks.independentAfterRemoval = true;
  report.passed = true;
  step('passed');
} catch (error) {
  report.passed = false;
  report.failure = { stage, code: error.message };
  try { report.failure.panel = await cdp.read(`({target:${statusText('wm-target-status')},insert:${statusText('wm-insert-status')},capture:${statusText('wm-capture-status')}})`, s); } catch {}
  try { const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, s); fs.writeFileSync(path.join(evidence, 'failure.png'), Buffer.from(shot.data, 'base64')); } catch {}
  console.log(JSON.stringify({ browser, site, failedStage: stage, code: error.message }));
} finally {
  await close();
  fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ evidence: path.relative(app, evidence), passed: report.passed, checks: report.checks }));
process.exitCode = report.passed ? 0 : 1;
