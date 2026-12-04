// Shared CDP helpers for lab journeys (Node 24, no third-party dependencies).
// Real input only: Input.dispatchMouseEvent/KeyEvent/insertText. Runtime.evaluate is used to
// observe state and, where a journey says so explicitly, to run the page's own native commands.
// Never prints passwords, cookies or nonces; protocol error text is not echoed.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

export const BROWSERS = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};
export const SITES = { a: 8086, b: 8087 };
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export function check(value, label) { if (!value) throw new Error(label); }

export class Cdp {
  next = 0;
  pending = new Map();
  listeners = new Set();
  constructor(ws) {
    this.ws = ws;
    ws.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      if (message.id === undefined) { for (const l of this.listeners) l(message); return; }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(`CDP_${pending.method}`));
      else pending.resolve(message.result);
    });
  }
  on(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  send(method, params = {}, sessionId, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const id = ++this.next;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`TIMEOUT_${method}`)); }, timeout);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  async read(expression, sessionId, contextId) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}) }, sessionId);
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
  async key(sessionId, key, code, windowsVirtualKeyCode, modifiers = 0, commands) {
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode, modifiers, ...(commands ? { commands } : {}) }, sessionId);
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers }, sessionId);
  }
  async point(expression, sessionId, label) {
    // Hit-test the actual target (also inside open shadow roots and the preview iframe offset).
    const point = await this.read(`(() => { const e=${expression}; if(!e) return null; const b=e.getBoundingClientRect(); if(!b.width||!b.height) return null;
      let x=b.left+b.width/2,y=b.top+b.height/2; const root=e.getRootNode(); const hit=root.elementFromPoint?.(x,y);
      if(!(hit && (hit===e||e.contains(hit)))) return null;
      const fe=e.ownerDocument.defaultView.frameElement; if(fe){const f=fe.getBoundingClientRect(); x+=f.left; y+=f.top;}
      return {x,y}; })()`, sessionId);
    check(point, label);
    return point;
  }
  async click(expression, sessionId, label, clickCount = 1) {
    const point = await this.point(expression, sessionId, label);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }, sessionId);
    for (let n = 1; n <= clickCount; n++) {
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: n }, sessionId);
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: n }, sessionId);
    }
    return point;
  }
}

export const visibleFn = `(e) => { const b=e.getBoundingClientRect(); const s=getComputedStyle(e); return b.width>0&&b.height>0&&s.visibility!=='hidden'&&s.display!=='none'; }`;

/** Launch an isolated, headless browser with its own temporary profile and a loopback CDP endpoint. */
export async function launch(browser, profileDir, { headless = true, size = '1600,1000' } = {}) {
  const exe = BROWSERS[browser];
  check(exe, 'UNKNOWN_BROWSER');
  fs.mkdirSync(profileDir, { recursive: true });
  const proc = spawn(exe, [`--user-data-dir=${profileDir}`, ...(headless ? ['--headless=new'] : []), '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', `--window-size=${size}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let n = 0; n < 150 && !fs.existsSync(portFile); n++) await pause(100);
  check(fs.existsSync(portFile), 'ISOLATED_BROWSER_NOT_READY');
  const [debugPort, endpoint] = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
  check(/^\d{1,5}$/.test(debugPort), 'INVALID_DEBUG_PORT');
  const addresses = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-NetTCPConnection -LocalPort ${debugPort} -State Listen).LocalAddress`], { windowsHide: true, encoding: 'utf8' }).trim().split(/\s+/);
  check(addresses.length && addresses.every(a => a === '127.0.0.1' || a === '::1'), 'DEBUG_ENDPOINT_NOT_LOOPBACK');
  const ws = new WebSocket(`ws://127.0.0.1:${debugPort}${endpoint}`);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('CDP_CONNECTION_FAILED')), { once: true }); });
  const cdp = new Cdp(ws);
  const close = async () => {
    try { await cdp.send('Browser.close'); } catch {}
    ws.close();
    await pause(300);
    if (proc.exitCode === null) proc.kill();
  };
  return { cdp, close, debugPort };
}

export async function newTab(cdp) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  return { targetId, sessionId };
}

export async function navigate(cdp, sessionId, origin, pathname) {
  const destination = new URL(pathname, origin);
  await cdp.send('Page.navigate', { url: destination.href }, sessionId);
  await cdp.until(`location.origin===${JSON.stringify(origin)} && location.pathname===${JSON.stringify(destination.pathname)} && location.search===${JSON.stringify(destination.search)} && document.readyState==='complete'`, sessionId, 'LAB_NAVIGATION_NOT_READY', 60000);
}

/** Native WordPress login form; the password is read here and typed, never logged or returned. */
export async function login(cdp, sessionId, origin, secretsDir, site) {
  await navigate(cdp, sessionId, origin, '/wp-login.php');
  await cdp.until(`!!document.querySelector('#user_login')`, sessionId, 'LOGIN_FORM_MISSING');
  await pause(300);
  await cdp.click(`document.querySelector('#user_login')`, sessionId, 'LOGIN_USER_NOT_INTERACTABLE');
  await cdp.until(`document.activeElement===document.querySelector('#user_login')`, sessionId, 'LOGIN_USER_NOT_FOCUSED');
  await cdp.send('Input.insertText', { text: 'wmpoc-admin' }, sessionId);
  await cdp.click(`document.querySelector('#user_pass')`, sessionId, 'LOGIN_PASSWORD_NOT_INTERACTABLE');
  await cdp.until(`document.activeElement===document.querySelector('#user_pass')`, sessionId, 'LOGIN_PASSWORD_NOT_FOCUSED');
  check(await cdp.read(`location.origin===${JSON.stringify(origin)} && location.pathname==='/wp-login.php'`, sessionId), 'LOGIN_ORIGIN_CHANGED');
  await cdp.send('Input.insertText', { text: fs.readFileSync(path.join(secretsDir, `wp-${site}-admin-password`), 'utf8').trim() }, sessionId);
  await cdp.click(`document.querySelector('#wp-submit')`, sessionId, 'LOGIN_SUBMIT_NOT_INTERACTABLE');
  await cdp.until(`location.origin===${JSON.stringify(origin)} && location.pathname.startsWith('/wp-admin/') && document.readyState==='complete'`, sessionId, 'LOGIN_FAILED', 60000);
}

export async function openEditor(cdp, sessionId, origin, postId) {
  await navigate(cdp, sessionId, origin, `/wp-admin/post.php?post=${postId}&action=elementor`);
  await cdp.until(`typeof window.elementor==='object' && !!document.querySelector('#elementor-preview-iframe') && typeof window.elementor.elements?.toJSON==='function' && elementor.documents?.getCurrent?.()?.id===${Number(postId)}`, sessionId, 'EDITOR_MODEL_NOT_READY', 90000);
  await cdp.until(`![...document.querySelectorAll('#elementor-loading')].some(${visibleFn})`, sessionId, 'EDITOR_LOADING_OVERLAY', 60000);
  // Dismiss only native onboarding dialogs through their own Close/Skip controls.
  const dismiss = `(() => { const isVisible=${visibleFn};
    for(const dialog of [...document.querySelectorAll('[role="dialog"],.dialog-widget,.MuiModal-root')].filter(isVisible))
      for(const b of dialog.querySelectorAll('button,[role="button"],.dialog-close-button')) {
        const name=(b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim();
        if(isVisible(b)&&(/^(close|skip|fechar|pular)$/i.test(name)||b.classList.contains('dialog-close-button'))) return b;
      } return null; })()`;
  for (let n = 0; n < 6; n++) {
    if (!(await cdp.read(`!!(${dismiss})`, sessionId))) break;
    await cdp.click(dismiss, sessionId, 'NATIVE_CLOSE_NOT_INTERACTABLE');
    await pause(400);
  }
}

/** Real click on the native Publish/Update button; waits for the editor to report a clean save. */
export async function publish(cdp, sessionId) {
  const saveButton = `[...document.querySelectorAll('button')].find(b=>/^(Publish|Update|Save)$/.test(b.textContent.trim())&&!b.disabled)`;
  await cdp.until(`!!(${saveButton})`, sessionId, 'SAVE_BUTTON_UNAVAILABLE', 15000);
  await cdp.click(saveButton, sessionId, 'SAVE_BUTTON_BLOCKED');
  await cdp.until(`!elementor.saver?.isSaving && !elementor.documents.getCurrent().editor.isChanged`, sessionId, 'SAVE_NOT_CONFIRMED', 60000);
}
