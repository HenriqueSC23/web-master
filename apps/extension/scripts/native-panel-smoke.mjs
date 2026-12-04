// Real-browser regression for the diagnostic panel only. Node 24; no third-party dependencies.
// All mouse/keyboard actions use CDP Input. Runtime.evaluate only observes state/keeps focus refs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function arg(name, fallback) {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}
const secrets = arg('--secrets-dir');
if (!secrets) throw new Error('Supply --secrets-dir (local lab directory, never a password).');
const browsers = [
  ['chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'],
  ['edge', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'],
].filter(([name]) => !arg('--browser') || arg('--browser') === name);
const sites = [['a', 8086], ['b', 8087]].filter(([name]) => !arg('--site') || arg('--site') === name);
if (!browsers.length || !sites.length) throw new Error('Unknown browser or site.');
const evidence = path.join(app, 'test-results', `native-panel-${Date.now()}`);
fs.mkdirSync(evidence, { recursive: true });
const build = path.join(app, '.output', 'chrome-mv3');
const manifest = JSON.parse(fs.readFileSync(path.join(build, 'manifest.json'), 'utf8'));
// A path on disk is not an attestation that the expected build is loaded; also record its bytes.
const buildHash = createHash('sha256');
function hashBuild(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const filename = path.join(dir, name);
    if (fs.statSync(filename).isDirectory()) hashBuild(filename);
    else buildHash.update(path.relative(build, filename).replaceAll('\\', '/')).update(fs.readFileSync(filename));
  }
}
hashBuild(build);
const report = { checkedAt: new Date().toISOString(), node: process.version, manifestVersion: manifest.manifest_version, buildSha256: buildHash.digest('hex'), runs: [] };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function check(value, label) { if (!value) throw new Error(label); }
function contrast(foreground, background) {
  const luminance = color => {
    const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1).map(Number);
    check(rgb, 'UNSUPPORTED_COMPUTED_COLOR');
    const linear = rgb.map(value => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

class Cdp {
  next = 0;
  pending = new Map();
  constructor(ws) {
    this.ws = ws;
    ws.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      // Do not print protocol error text: input commands can contain secrets.
      if (message.error) pending.reject(new Error(`CDP_${pending.method}`));
      else pending.resolve(message.result);
    });
  }
  send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++this.next;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`TIMEOUT_${method}`)); }, 20000);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  async read(expression, sessionId) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (result.exceptionDetails) throw new Error('PAGE_OBSERVATION_FAILED');
    return result.result.value;
  }
  async until(expression, sessionId, label, timeout = 30000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try { if (await this.read(expression, sessionId)) return; } catch {}
      await pause(100);
    }
    throw new Error(label);
  }
  async key(sessionId, key, code, windowsVirtualKeyCode, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, modifiers }, sessionId);
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers }, sessionId);
  }
  async click(expression, sessionId, label) {
    // Hit-test the actual target; never invoke .click(), focus() or dispatchEvent() in the page.
    const point = await this.read(`(() => { const e=${expression}; if(!e) return null; const b=e.getBoundingClientRect(); if(!b.width||!b.height) return null; const x=b.left+b.width/2,y=b.top+b.height/2; const root=e.getRootNode(); const hit=root.elementFromPoint?.(x,y); return hit && (hit===e||e.contains(hit)) ? {x,y} : null; })()`, sessionId);
    check(point, label);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }, sessionId);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 }, sessionId);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 }, sessionId);
  }
}

const host = `document.querySelector('webmaster-panel')`;
const root = `${host}?.shadowRoot`;
const panel = `${root}?.querySelector('.wm-panel')`;
const count = `document.querySelectorAll('webmaster-panel').length`;
// WXT's isolated-element creates a nested body; recursively follow focus through shadow roots.
const focus = `(() => { let e=document.activeElement; while(e?.shadowRoot?.activeElement) e=e.shadowRoot.activeElement; return e; })()`;
const closeButton = `[...(${root}?.querySelectorAll('button')??[])].find(e=>e.textContent==='Fechar')`;
const observeButton = `[...(${root}?.querySelectorAll('button')??[])].find(e=>e.textContent==='Observar ambiente')`;
const visible = `(e) => { const b=e.getBoundingClientRect(); const s=getComputedStyle(e); return b.width>0&&b.height>0&&s.visibility!=='hidden'&&s.display!=='none'; }`;
const modalSnapshot = `(() => {
  const isVisible=${visible};
  return [...document.querySelectorAll('[role="dialog"],.dialog-widget,.MuiModal-root,#elementor-loading')].filter(isVisible).slice(0,12).map(e=>({
    tag:e.tagName,id:e.id,role:e.getAttribute('role'),classes:[...e.classList].slice(0,6),
    controls:[...e.querySelectorAll('button,[role="button"],.dialog-close-button')].filter(isVisible).slice(0,15).map(b=>({tag:b.tagName,role:b.getAttribute('role'),label:(b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim().slice(0,60),classes:[...b.classList].slice(0,4)}))
  }));
})()`;

// Read only editor data, hash inside the page, return no document content/credentials.
const modelFingerprint = `(async () => {
  if(typeof window.elementor?.elements?.toJSON!=='function') return null;
  const text=JSON.stringify(window.elementor.elements.toJSON());
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return {sha256:[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join(''),bytes:new TextEncoder().encode(text).length};
})()`;

for (const [browser, exe] of browsers) for (const [site, port] of sites) {
  const item = { browser, site, origin: `http://127.0.0.1:${port}`, steps: [], checks: {} };
  report.runs.push(item);
  // One profile per browser AND site: WP cookies are not isolated by TCP port.
  const profile = fs.mkdtempSync(path.join(evidence, `${browser}-${site}-`));
  const proc = spawn(exe, [`--user-data-dir=${profile}`, '--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--window-size=1440,900', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let cdp;
  let sessionId;
  let stage = 'launch';
  const step = name => { stage = name; item.steps.push(name); console.log(JSON.stringify({ browser, site, stage: name })); };
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let n = 0; n < 150 && !fs.existsSync(portFile); n++) await pause(100);
    check(fs.existsSync(portFile), 'ISOLATED_BROWSER_NOT_READY');
    const [debugPort, endpoint] = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
    check(/^\d{1,5}$/.test(debugPort), 'INVALID_DEBUG_PORT');
    const addresses = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-NetTCPConnection -LocalPort ${debugPort} -State Listen).LocalAddress`], { windowsHide: true, encoding: 'utf8' }).trim().split(/\s+/);
    check(addresses.length && addresses.every(a => a === '127.0.0.1' || a === '::1'), 'DEBUG_ENDPOINT_NOT_LOOPBACK');
    const ws = new WebSocket(`ws://127.0.0.1:${debugPort}${endpoint}`);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('CDP_CONNECTION_FAILED')), { once: true }); });
    cdp = new Cdp(ws);
    item.browserVersion = (await cdp.send('Browser.getVersion')).product;
    const protocol = await (await fetch(`http://127.0.0.1:${debugPort}/json/protocol`)).json();
    const uninstallSupported = protocol.domains.find(d => d.domain === 'Extensions')?.commands.some(c => c.name === 'uninstall');
    check(uninstallSupported, 'EXTENSION_UNINSTALL_PROTOCOL_UNAVAILABLE');
    const { id: extensionId } = await cdp.send('Extensions.loadUnpacked', { path: build });
    item.checks.extensionLoaded = (await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === extensionId && e.enabled);
    check(item.checks.extensionLoaded, 'EXTENSION_NOT_LOADED');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    ({ sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }));
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    const action = async () => {
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab', exclude: false }] });
      const tab = targetInfos.find(t => t.type === 'tab' && t.url.startsWith(`${item.origin}/`));
      check(tab, 'LAB_TAB_NOT_FOUND');
      await cdp.send('Extensions.triggerAction', { id: extensionId, targetId: tab.targetId });
    };
    const navigate = async pathname => {
      const destination = new URL(pathname, item.origin);
      await cdp.send('Page.navigate', { url: `${item.origin}${pathname}` }, sessionId);
      await cdp.until(`location.origin===${JSON.stringify(item.origin)} && location.pathname===${JSON.stringify(destination.pathname)} && location.search===${JSON.stringify(destination.search)} && document.readyState==='complete'`, sessionId, 'LAB_NAVIGATION_NOT_READY', 60000);
    };
    step('native-login');
    await navigate('/wp-login.php');
    await cdp.until(`!!document.querySelector('#user_login')`, sessionId, 'LOGIN_FORM_MISSING');
    // WordPress schedules its own initial focus shortly after the form is rendered.
    await pause(300);
    await cdp.click(`document.querySelector('#user_login')`, sessionId, 'LOGIN_USER_NOT_INTERACTABLE');
    await cdp.until(`document.activeElement===document.querySelector('#user_login')`, sessionId, 'LOGIN_USER_NOT_FOCUSED');
    await cdp.send('Input.insertText', { text: 'wmpoc-admin' }, sessionId);
    check(await cdp.read(`document.querySelector('#user_login')?.value==='wmpoc-admin'`, sessionId), 'LOGIN_USER_INPUT_FAILED');
    await cdp.click(`document.querySelector('#user_pass')`, sessionId, 'LOGIN_PASSWORD_NOT_INTERACTABLE');
    await cdp.until(`document.activeElement===document.querySelector('#user_pass')`, sessionId, 'LOGIN_PASSWORD_NOT_FOCUSED');
    check(await cdp.read(`location.origin===${JSON.stringify(item.origin)} && location.pathname==='/wp-login.php'`, sessionId), 'LOGIN_ORIGIN_CHANGED');
    await cdp.send('Input.insertText', { text: fs.readFileSync(path.join(secrets, `wp-${site}-admin-password`), 'utf8').trim() }, sessionId);
    check(await cdp.read(`document.querySelector('#user_login')?.value==='wmpoc-admin' && document.querySelector('#user_pass')?.value.length>0`, sessionId), 'LOGIN_INPUT_FOCUS_CHANGED');
    await cdp.click(`document.querySelector('#wp-submit')`, sessionId, 'LOGIN_SUBMIT_NOT_INTERACTABLE');
    await cdp.until(`location.origin===${JSON.stringify(item.origin)} && location.pathname.startsWith('/wp-admin/') && document.readyState==='complete'`, sessionId, 'LOGIN_FAILED', 60000);
    item.checks.login = true;
    step('outside-editor');
    await action();
    await pause(350);
    item.checks.outsideEditorNoPanel = await cdp.read(`${count}===0`, sessionId);
    check(item.checks.outsideEditorNoPanel, 'PANEL_OUTSIDE_EDITOR');

    step('native-editor-ready');
    await navigate('/wp-admin/post.php?post=5&action=elementor');
    await cdp.until(`typeof window.elementor==='object' && !!document.querySelector('#elementor-preview-iframe') && typeof window.elementor.elements?.toJSON==='function'`, sessionId, 'EDITOR_MODEL_NOT_READY', 60000);
    // Wait for the actual loading overlay; arbitrary sleep does not establish editor readiness.
    await cdp.until(`![...document.querySelectorAll('#elementor-loading')].some(${visible})`, sessionId, 'EDITOR_LOADING_OVERLAY', 60000);
    item.overlaysBefore = await cdp.read(modalSnapshot, sessionId);
    step('native-onboarding');
    const dismiss = `(() => { const isVisible=${visible};
      const dialogs=[...document.querySelectorAll('[role="dialog"],.dialog-widget,.MuiModal-root')].filter(isVisible);
      for(const dialog of dialogs) for(const b of dialog.querySelectorAll('button,[role="button"],.dialog-close-button')) {
        const name=(b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim();
        if(isVisible(b)&&(/^(close|skip|fechar|pular)$/i.test(name)||b.classList.contains('dialog-close-button'))) return b;
      } return null;
    })()`;
    item.onboardingDismissals = 0;
    for (let n = 0; n < 6; n++) {
      if (!(await cdp.read(`!!(${dismiss})`, sessionId))) break;
      await cdp.click(dismiss, sessionId, 'NATIVE_CLOSE_NOT_INTERACTABLE');
      item.onboardingDismissals++;
      await pause(400);
    }
    item.overlaysAfter = await cdp.read(modalSnapshot, sessionId);
    check(item.overlaysAfter.length === 0, 'NATIVE_MODAL_REQUIRES_MANUAL_DISMISSAL');
    item.checks.noPanelInPreviewFrame = await cdp.read(`document.querySelector('#elementor-preview-iframe')?.contentDocument?.querySelectorAll('webmaster-panel').length===0`, sessionId);
    check(item.checks.noPanelInPreviewFrame, 'PANEL_IN_PREVIEW_FRAME');
    item.modelBefore = await cdp.read(modelFingerprint, sessionId);
    check(item.modelBefore, 'MODEL_FINGERPRINT_UNAVAILABLE');

    step('focus-and-open');
    // Search input is a real, harmless editor control; no canvas edit or publication.
    const editorControl = `document.querySelector('#elementor-panel-elements-search-input, input[placeholder="Search Widget..."], input[placeholder="Search Widget…"]')`;
    await cdp.until(`!!(${editorControl})`, sessionId, 'EDITOR_FOCUS_CONTROL_MISSING');
    await cdp.click(editorControl, sessionId, 'EDITOR_FOCUS_CONTROL_BLOCKED');
    check(await cdp.read(`document.activeElement===${editorControl}`, sessionId), 'EDITOR_CONTROL_NOT_FOCUSED');
    await cdp.read(`window.__wmTestPreviousFocus=document.activeElement; true`, sessionId);
    await action();
    await cdp.until(`!!(${panel})`, sessionId, 'PANEL_NOT_OPENED');
    await cdp.until(`${focus}===${panel}`, sessionId, 'PANEL_INITIAL_FOCUS');
    item.checks.onePanel = await cdp.read(`${count}===1`, sessionId);
    item.checks.initialFocus = true;

    step('real-keyboard');
    await cdp.key(sessionId, 'Tab', 'Tab', 9);
    check(await cdp.read(`${focus}===${closeButton}`, sessionId), 'TAB_TO_CLOSE_FAILED');
    await cdp.key(sessionId, 'Tab', 'Tab', 9);
    check(await cdp.read(`${focus}===${observeButton}`, sessionId), 'TAB_TO_OBSERVE_FAILED');
    // The panel grew (insertion, capture, clipboard): walk every enabled control in DOM order with
    // real Tab presses until focus leaves the non-modal panel, then come back with Shift+Tab.
    const enabled = `[...(${root}?.querySelectorAll('button:not([disabled]), input:not([disabled])')??[])]`;
    const expected = await cdp.read(`${enabled}.map(e=>e.id || e.textContent)`, sessionId);
    const visited = ['Fechar', 'Observar ambiente'];
    for (let n = 0; n < expected.length + 2; n++) {
      await cdp.key(sessionId, 'Tab', 'Tab', 9);
      if (!(await cdp.read(`document.activeElement===${host}`, sessionId))) break;
      visited.push(await cdp.read(`(() => { const e=${focus}; return e?.id || e?.textContent; })()`, sessionId));
    }
    item.data = { ...(item.data ?? {}), tabOrder: visited };
    check(JSON.stringify(visited) === JSON.stringify(expected), 'TAB_ORDER_NOT_ALL_ENABLED_CONTROLS');
    check(await cdp.read(`document.activeElement!==${host}`, sessionId), 'NONMODAL_PANEL_TRAPPED_TAB');
    const last = `${enabled}.at(-1)`;
    await cdp.key(sessionId, 'Tab', 'Tab', 9, 8);
    check(await cdp.read(`${focus}===${last}`, sessionId), 'SHIFT_TAB_BACK_TO_PANEL_FAILED');
    for (let n = 0; n < expected.length - 1; n++) await cdp.key(sessionId, 'Tab', 'Tab', 9, 8);
    check(await cdp.read(`${focus}===${closeButton}`, sessionId), 'SHIFT_TAB_TO_CLOSE_FAILED');
    item.checks.tabAndShiftTab = true;
    item.checks.nonModalTabExit = true;
    await cdp.key(sessionId, 'Escape', 'Escape', 27);
    await cdp.until(`${count}===0`, sessionId, 'ESCAPE_NOT_CLOSED');
    await cdp.until(`document.activeElement===window.__wmTestPreviousFocus`, sessionId, 'ESCAPE_FOCUS_NOT_RESTORED');
    item.checks.escapeAndRestore = true;

    step('reopen-and-diagnose');
    await action();
    await cdp.until(`${focus}===${panel} && ${count}===1`, sessionId, 'REOPEN_FAILED');
    item.checks.reopen = true;
    await cdp.click(observeButton, sessionId, 'OBSERVE_NOT_INTERACTABLE');
    // Terminal success/error only: 'Observando…' and the disabled button are NOT terminal.
    await cdp.until(`!!${root}?.querySelector('table') || (${root}?.querySelector('[role="status"]')?.textContent.trim() && !${observeButton}?.disabled)`, sessionId, 'DIAGNOSIS_NOT_TERMINAL', 10000);
    item.diagnostic = await cdp.read(`(() => { const r=${root}; return {table:!!r?.querySelector('table'),running:!!(${observeButton})?.disabled,rowCount:r?.querySelectorAll('tr').length??0}; })()`, sessionId);
    check(item.diagnostic.table && item.diagnostic.rowCount === 10 && !item.diagnostic.running, 'DIAGNOSIS_FAILED');
    item.checks.diagnosticTerminal = true;
    step('semantics-contrast-and-reduced-motion');
    const { nodes } = await cdp.send('Accessibility.getFullAXTree', {}, sessionId);
    item.accessibility = {
      namedDialog: nodes.some(n => !n.ignored && n.role?.value === 'dialog' && n.name?.value === 'WebMaster'),
      closeButton: nodes.some(n => !n.ignored && n.role?.value === 'button' && n.name?.value === 'Fechar'),
      observeButton: nodes.some(n => !n.ignored && n.role?.value === 'button' && n.name?.value === 'Observar ambiente'),
    };
    check(Object.values(item.accessibility).every(Boolean), 'ACCESSIBILITY_ROLES_MISSING');
    item.colorSchemes = [];
    for (const scheme of ['light', 'dark']) {
      await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }, { name: 'prefers-reduced-motion', value: 'reduce' }] }, sessionId);
      const styles = await cdp.read(`(() => {const p=getComputedStyle(${panel}),b=getComputedStyle(${observeButton});return {panelColor:p.color,panelBackground:p.backgroundColor,buttonColor:b.color,buttonBackground:b.backgroundColor,noMotion:[p,b].every(s=>s.animationName==='none'&&s.transitionDuration.split(',').every(v=>parseFloat(v)===0)),reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches};})()`, sessionId);
      const ratios = { body: contrast(styles.panelColor, styles.panelBackground), button: contrast(styles.buttonColor, styles.buttonBackground) };
      check(ratios.body >= 4.5 && ratios.button >= 4.5 && styles.noMotion && styles.reducedMotion, 'CONTRAST_OR_REDUCED_MOTION');
      item.colorSchemes.push({ scheme, contrast: ratios, noMotion: styles.noMotion, reducedMotion: styles.reducedMotion });
    }
    item.checks.semanticsContrastReducedMotion = true;
    item.viewports = [];
    for (const width of [1440, 768, 390]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
      await pause(150);
      const bounds = await cdp.read(`(() => {const e=${panel},b=e.getBoundingClientRect();const body=e.querySelector('.wm-body');return {width:innerWidth,left:b.left,right:b.right,top:b.top,bottom:b.bottom,panelWidth:b.width,noHorizontalOverflow:body.scrollWidth<=body.clientWidth};})()`, sessionId);
      check(bounds.left >= 0 && bounds.right <= width && bounds.top >= 0 && bounds.bottom <= 900 && bounds.noHorizontalOverflow, 'PANEL_VIEWPORT_OVERFLOW');
      item.viewports.push(bounds);
    }
    item.checks.viewportBounds = true;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    fs.writeFileSync(path.join(evidence, `${browser}-${site}.png`), Buffer.from(screenshot.data, 'base64'));
    await cdp.click(closeButton, sessionId, 'CLOSE_NOT_INTERACTABLE');
    await cdp.until(`${count}===0 && document.activeElement===window.__wmTestPreviousFocus`, sessionId, 'CLOSE_FOCUS_NOT_RESTORED');
    item.checks.closeAndRestore = true;

    step('action-toggle-and-navigation-cleanup');
    await action();
    await cdp.until(`${focus}===${panel} && ${count}===1`, sessionId, 'ACTION_REOPEN_FAILED');
    await action();
    await cdp.until(`${count}===0 && document.activeElement===window.__wmTestPreviousFocus`, sessionId, 'ACTION_CLOSE_FAILED');
    item.checks.actionToggle = true;
    await action();
    await cdp.until(`${count}===1`, sessionId, 'CLEANUP_OPEN_FAILED');
    item.modelAfter = await cdp.read(modelFingerprint, sessionId);
    check(item.modelBefore.sha256 === item.modelAfter?.sha256, 'EDITOR_MODEL_CHANGED');
    item.checks.modelUnchanged = true;
    await navigate('/wp-admin/index.php');
    await action();
    await pause(350);
    check(await cdp.read(`${count}===0`, sessionId), 'NAVIGATION_CLEANUP_FAILED');
    item.checks.navigationCleanup = true;

    step('extension-removal-cleanup');
    await navigate('/wp-admin/post.php?post=5&action=elementor');
    await cdp.until(`typeof window.elementor?.elements?.toJSON==='function' && ![...document.querySelectorAll('#elementor-loading')].some(${visible})`, sessionId, 'EDITOR_RELOAD_NOT_READY', 60000);
    await cdp.click(editorControl, sessionId, 'REMOVAL_FOCUS_CONTROL_BLOCKED');
    check(await cdp.read(`document.activeElement===${editorControl}`, sessionId), 'REMOVAL_CONTROL_NOT_FOCUSED');
    await cdp.read(`window.__wmTestPreviousFocus=document.activeElement; true`, sessionId);
    await action();
    await cdp.until(`${focus}===${panel} && ${count}===1`, sessionId, 'REMOVAL_PANEL_NOT_READY');
    await cdp.send('Extensions.uninstall', { id: extensionId });
    await cdp.until(`${count}===0`, sessionId, 'EXTENSION_REMOVAL_PANEL_REMAINED', 5000);
    check(!(await cdp.send('Extensions.getExtensions')).extensions.some(e => e.id === extensionId), 'EXTENSION_STILL_INSTALLED');
    await cdp.until(`document.activeElement===window.__wmTestPreviousFocus`, sessionId, 'REMOVAL_FOCUS_NOT_RESTORED');
    item.checks.extensionRemovalCleanup = true;
    item.passed = true;
    step('passed');
  } catch (error) {
    item.passed = false;
    item.failure = { stage, code: error.message };
    if (cdp && sessionId) {
      try { item.failure.page = await cdp.read(`({origin:location.origin,pathname:location.pathname,readyState:document.readyState,loginForm:!!document.querySelector('#loginform'),loginError:!!document.querySelector('#login_error')})`, sessionId); } catch {}
    }
    if (cdp && sessionId && stage !== 'native-login') {
      try { item.failure.overlays = await cdp.read(modalSnapshot, sessionId); } catch {}
      try { item.failure.focus = await cdp.read(`(() => {const e=${focus};return e?{tag:e.tagName,id:e.id,classes:[...e.classList].slice(0,5)}:null;})()`, sessionId); } catch {}
    }
    console.log(JSON.stringify({ browser, site, failedStage: stage, code: error.message }));
  } finally {
    if (cdp) { try { await cdp.send('Browser.close'); } catch {} cdp.ws.close(); }
    await pause(200);
    if (proc.exitCode === null) proc.kill();
    fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
  }
}
console.log(JSON.stringify({ evidence, passed: report.runs.filter(r => r.passed).length, total: report.runs.length }));
process.exitCode = report.runs.every(r => r.passed) ? 0 : 1;
