// Native proof for F1 global classes/variables (Node 24, no dependencies). See ../GLOBAL_TOKENS.md.
//
//   node scripts/global-tokens-journey.mjs compare --baseline <keyed.json> --current <keyed.json> [--allow b:135]
//   node scripts/global-tokens-journey.mjs journey --phase insert --secrets-dir <dir> --marker <ready.json> [--known-created <ids>]
//   node scripts/global-tokens-journey.mjs journey --phase frontend --b135-root <id> --b135-class-label <l> --b135-var-label <l> --secrets-dir <dir> --marker <ready.json>
//
// `compare` diffs two read-only keyed snapshots (posts by ID, metas by key, Elementor options) and
// classifies each change (allowed, derived | globalStore, housekeeping | changed, added, removed, invalid).
// Fail-closed exit: PASS 0, REVIEW 3, FAIL 2. It never prints values.
// `journey` drives an isolated headless Chrome (no extension, loopback CDP) through the native GUI:
// insert the already-imported local template into B135, undo/redo, save/reopen, anonymous frontend.
// The source-variable independence probe is intentionally not implemented until the frontend is positive.
// Runtime.evaluate is used for observation and for fixed GET readbacks via the page's own wp.apiFetch.
// No generic executor: every path is a literal below. Passwords/cookies/nonces are never read back.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SITES, check, launch, login, newTab, navigate, openEditor, pause, visibleFn } from './cdp-lab.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [command, ...args] = process.argv.slice(2);
const isMain = !!process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
const arg = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };

// ---- keyed snapshot comparison ---------------------------------------------------------------
// Fail-closed: only explicit keys/prefixes observed in the F1 labs are cache; everything unknown fails.
// Sources: Elementor 4.4.2 ZIP e767e637… (see docs/reviews/GLOBAL_TOKENS_NATIVE_REVIEW_2026-12-04.md).
const DERIVED_META = new Set(['_elementor_css', '_elementor_element_cache', '_elementor_page_assets']);
const DERIVED_OPTION = new Set(['_elementor_design_system_sync_css_meta', '_elementor_assets_data', 'elementor-custom-breakpoints-files']);
const DERIVED_OPTION_PREFIX = ['elementor_atomic_cache_validity__', 'elementor_atomic_styles_fonts-'];
// Kit metas holding the global classes/variables store. Never accepted here: they need an external
// readback of every preexisting ID (journey/manifest review), so they are REVIEW, never PASS.
const GLOBAL_STORE_META = new Set(['_elementor_global_variables', '_elementor_global_classes_labels',
  '_elementor_global_classes_labels_preview', '_elementor_global_classes_order', '_elementor_global_classes_order_preview',
  '_elementor_global_classes_post_ids', '_elementor_global_classes_post_ids_preview']);
// Known promotion/remote-asset options and migration-state metas: listed as REVIEW, no causality assumed.
const HOUSEKEEPING_OPTION = new Set(['_elementor_free_to_pro_upsell', '_elementor_v4_promotions',
  'elementor_conversion_banner_assets_data', 'elementor_pointer_assets_data', 'elementor_side_menu_assets_data',
  '_elementor_onboarding_account_screen_assets', 'elementor_pro_setup_panel_promotion_assets_data',
  'elementor_sticky_panel_promotion_assets_data', 'elementor_theme_builder_promotion_assets_data']);
const HOUSEKEEPING_META = /^_elementor_migrations_state_[0-9a-f]{4}$/;
const POST_FIELDS = ['type', 'status', 'parent', 'titleSha', 'contentSha'];
const SAFE_NAME = /^[A-Za-z0-9_.:-]{1,191}$/;
const POST_ID = /^[1-9][0-9]{0,18}$/;
const ALLOW = /^[a-z]{1,8}:[1-9][0-9]{0,18}$/;

const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v)
  && [Object.prototype, null].includes(Object.getPrototypeOf(v));
// PHP json_encode([]) gives a list for an empty meta map.
const metaOf = p => (Array.isArray(p.meta) && p.meta.length === 0 ? {} : p.meta);
const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
const isDerivedOption = name => DERIVED_OPTION.has(name) || DERIVED_OPTION_PREFIX.some(p => name.startsWith(p));

function siteShapeError(s) {
  if (!isPlain(s) || !Number.isSafeInteger(s.kit) || s.kit <= 0 || !isPlain(s.posts) || !isPlain(s.options)) return 'site-shape';
  for (const [id, p] of Object.entries(s.posts)) {
    if (!POST_ID.test(id) || !isPlain(p) || typeof p.type !== 'string' || !SAFE_NAME.test(p.type)) return 'post-shape';
    const m = metaOf(p);
    if (!isPlain(m) || Object.keys(m).some(k => !SAFE_NAME.test(k))) return 'meta-shape';
  }
  if (Object.keys(s.options).some(k => !SAFE_NAME.test(k))) return 'option-shape';
  return null;
}

/** Pure, no I/O. Categories: derived/allowed pass; globalStore/housekeeping review; others fail. Never values. */
export function compareKeyed(before, after, allowedPosts = new Set()) {
  const out = { derived: [], allowed: [], globalStore: [], housekeeping: [], changed: [], added: [], removed: [], invalid: [] };
  if (!isPlain(before) || !isPlain(after)) { out.invalid.push({ key: 'snapshot', reason: 'snapshot-shape' }); return out; }
  for (const site of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!/^[a-z]{1,8}$/.test(site)) { out.invalid.push({ key: 'site', reason: 'site-name' }); continue; }
    if (!Object.hasOwn(before, site) || !Object.hasOwn(after, site)) { out.invalid.push({ key: site, reason: 'site-missing' }); continue; }
    const b = before[site], a = after[site];
    const bad = siteShapeError(b) ?? siteShapeError(a);
    if (bad) { out.invalid.push({ key: site, reason: bad }); continue; }
    if (b.kit !== a.kit) out.changed.push({ key: `${site}:active_kit`, fields: [], metas: [] });
    for (const id of new Set([...Object.keys(b.posts), ...Object.keys(a.posts)])) {
      const key = `${site}:${id}`;
      const pb = b.posts[id], pa = a.posts[id];
      // New/removed posts always fail here, including an --allow'ed ID: accept them only via manifest+readback.
      if (!pb) { out.added.push({ key, type: pa.type }); continue; }
      if (!pa) { out.removed.push({ key, type: pb.type }); continue; }
      const fields = POST_FIELDS.filter(f => !same(pb[f], pa[f]));
      const mb = metaOf(pb), ma = metaOf(pa);
      const metas = [...new Set([...Object.keys(mb), ...Object.keys(ma)])].filter(k => !same(mb[k], ma[k])).sort();
      if (!fields.length && !metas.length) continue;
      const real = metas.filter(k => !DERIVED_META.has(k));
      const entry = { key, type: pb.type, fields, metas };
      const isKit = Number(id) === b.kit && pb.type === 'elementor_library';
      if (allowedPosts.has(key) && !fields.includes('type')) out.allowed.push(entry);
      else if (!fields.length && !real.length) out.derived.push(entry);
      else if (!fields.length && isKit && real.every(k => GLOBAL_STORE_META.has(k))) out.globalStore.push(entry);
      else if (!fields.length && real.every(k => HOUSEKEEPING_META.test(k))) out.housekeeping.push(entry);
      else out.changed.push(entry);
    }
    for (const name of new Set([...Object.keys(b.options), ...Object.keys(a.options)])) {
      if (same(b.options[name], a.options[name])) continue;
      const state = !Object.hasOwn(b.options, name) ? 'added' : !Object.hasOwn(a.options, name) ? 'removed' : 'changed';
      const entry = { key: `${site}:option:${name}`, state, metas: [] };
      (name === 'elementor_active_kit' ? out.changed : isDerivedOption(name) ? out.derived
        : HOUSEKEEPING_OPTION.has(name) ? out.housekeeping : out.changed).push(entry);
    }
  }
  return out;
}

/** FAIL (exit 2) > REVIEW (exit 3) > PASS (exit 0). PASS only means "keyed scope preserved"; it is not readback. */
export function keyedVerdict(result) {
  const n = k => (Array.isArray(result?.[k]) ? result[k].length : 0);
  const counts = Object.fromEntries(['derived', 'allowed', 'globalStore', 'housekeeping', 'changed', 'added', 'removed', 'invalid'].map(k => [k, n(k)]));
  const fail = ['invalid', 'added', 'removed', 'changed'].filter(k => counts[k]);
  const review = ['globalStore', 'housekeeping'].filter(k => counts[k]);
  if (!result || typeof result !== 'object') return { verdict: 'FAIL', exitCode: 2, reasons: ['invalid'], counts };
  if (fail.length) return { verdict: 'FAIL', exitCode: 2, reasons: fail, counts };
  if (review.length) return { verdict: 'REVIEW', exitCode: 3, reasons: review, counts };
  return { verdict: 'PASS', exitCode: 0, reasons: [], counts };
}

export function parseAllow(text) {
  const items = String(text ?? '').split(',').filter(Boolean);
  if (items.some(x => !ALLOW.test(x))) throw new Error('ALLOW');
  return new Set(items);
}

if (isMain && command === 'compare') {
  let report;
  try {
    const read = f => { check(typeof f === 'string' && f.length > 0, 'ARGS'); return JSON.parse(fs.readFileSync(f, 'utf8')); };
    const result = compareKeyed(read(arg('--baseline')), read(arg('--current')), parseAllow(arg('--allow', '')));
    report = { ...keyedVerdict(result), result };
  } catch {
    // Unreadable/malformed input: closed, without echoing raw content or error text.
    report = { verdict: 'FAIL', exitCode: 2, reasons: ['input'], counts: {}, result: null };
  }
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.exitCode; // globalStore/housekeeping need external readback/review, never silence
}

// ---- page expressions (literal, read-only) -----------------------------------------------------
const visible = sel => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(${visibleFn})`;
const visibleText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>(${visibleFn})(e)&&e.textContent.trim()===${JSON.stringify(text)})`;
const iframeVisible = sel => `[...(document.querySelector('#elementor-preview-iframe')?.contentDocument?.querySelectorAll(${JSON.stringify(sel)})??[])].find(${visibleFn})`;
const editorState = id => `(() => { const d=elementor.documents.getCurrent(); return {id:d.id, roots:elementor.elements.length, changed:!!d.editor.isChanged, status:d.config.status?.value, source:elementor.templates.getFilter('source')}; })()`;
const modelJson = `JSON.stringify(elementor.elements.toJSON({remove:['defaultEditSettings','editSettings']}))`;
// Fixed GET routes only, through the editor's own authenticated wp.apiFetch; nothing else is called.
const READ_GLOBALS = `(async () => { const get=p=>wp.apiFetch({path:p,method:'GET'});
  const [frontend, preview, variables] = await Promise.all([get('/elementor/v1/global-classes?context=frontend'), get('/elementor/v1/global-classes?context=preview'), get('/elementor/v1/variables/list')]);
  const ids = frontend.data.map(c=>c.id).filter(id=>/^g-[a-z0-9]+$/.test(id)).join(',');
  const [styles, stylesPreview] = ids ? await Promise.all([get('/elementor/v1/global-classes/styles?context=frontend&ids='+ids), get('/elementor/v1/global-classes/styles?context=preview&ids='+ids)]) : [{data:{}},{data:{}}];
  return {frontend:frontend.data, preview:preview.data, variables:variables.data.variables, styles:styles.data, stylesPreview:stylesPreview.data}; })()`;
// Diagnostics only: is the class rule / custom property present in the preview document?
const previewDiag = (id, classId, varLabel) => `(() => { const d=document.querySelector('#elementor-preview-iframe').contentDocument; const e=d.querySelector('[data-id=${JSON.stringify(id)}]');
  const rules=[...d.styleSheets].flatMap(ss=>{ try { return [...ss.cssRules].map(r=>r.cssText); } catch { return []; } });
  return {background:e&&getComputedStyle(e).backgroundColor, hasClassAttr:!!e&&e.classList.contains(${JSON.stringify(classId)}), classRule:rules.some(r=>r.includes(${JSON.stringify(classId)})),
    customProperty:getComputedStyle(d.documentElement).getPropertyValue('--'+${JSON.stringify(varLabel)}).trim(), varRule:rules.some(r=>r.includes('--'+${JSON.stringify(varLabel)}))}; })()`;
const previewBox = id => `(() => { const e=document.querySelector('#elementor-preview-iframe').contentDocument.querySelector('[data-id=${JSON.stringify(id)}]'); if(!e) return null; const s=getComputedStyle(e); return {background:s.backgroundColor, padding:s.paddingTop, classes:e.className}; })()`;

// ---- semantic helpers ------------------------------------------------------------------------
const flat = t => [t, ...(t.elements ?? []).flatMap(flat)];
const shapeOf = roots => roots.flatMap(flat).map(e => e.widgetType ?? e.elType).join(',');
const classRefs = roots => roots.flatMap(flat).flatMap(e => e.settings?.classes?.value ?? []);
const varRefs = value => [...JSON.stringify(value).matchAll(/"\$\$type":"global-color-variable","value":"(e-gv-[a-z0-9]+)"/g)].map(m => m[1]);
// Same normalization as native-insert-journey: editor-only/empty keys are not content.
const semantic = text => JSON.stringify((function walk(v) {
  if (Array.isArray(v)) return v.map(walk);
  if (!v || typeof v !== 'object') return v;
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
})(JSON.parse(text)));
// Paths where two semantic trees differ (values are not printed, only locations).
const diffPaths = (a, b, at = '$') => {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [at];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diffPaths(a[k], b[k], `${at}.${k}`));
};
const ids = roots => roots.flatMap(flat).map(e => e.id);
// Every non-global class ref of an element must be one of that element's own local styles.
const localRefsResolve = roots => roots.flatMap(flat).every(e => (e.settings?.classes?.value ?? []).filter(r => !r.startsWith('g-')).every(r => r in (e.styles ?? {})));
// Replace each element's local style IDs by positional tokens (in refs, style keys and style.id).
const renameLocalStyles = roots => JSON.parse(JSON.stringify(roots), function (key, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !value.styles || !value.id) return value;
  const map = Object.fromEntries(Object.keys(value.styles).map((k, i) => [k, `local#${i}`]));
  const styles = Object.fromEntries(Object.entries(value.styles).map(([k, st]) => [map[k], { ...st, id: map[k] }]));
  const classes = value.settings?.classes?.value?.map(r => map[r] ?? r);
  return { ...value, styles, settings: classes ? { ...value.settings, classes: { ...value.settings.classes, value: classes } } : value.settings };
});
const pick = (obj, ids) => Object.fromEntries(ids.map(id => [id, obj[id] ?? null]));
// keep_create renames colliding labels: DUP_<label>, then DUP_<label>1, 2... (server-side).
const OWN_DUP_LABEL = /^DUP_wmf1-g0412-(card|color)\d*$/;
const GREEN = 'rgb(31, 111, 92)', RED = 'rgb(176, 38, 30)';

function loadMarker(file) {
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  check(m.ready === true && m.noNewPagesOrReimport && m.noDirectElementorMetaWrite && m.noGlobalsDeleteOrPreexistingOverwrite, 'MARKER_NOT_READY');
  check(m.allowedPages.destination.site === 'b' && m.allowedPages.destination.post === 135, 'MARKER_DESTINATION');
  check(m.pageWrites.length === 1 && m.pageWrites[0].site === 'b' && m.pageWrites[0].post === 135, 'MARKER_PAGE_WRITES');
  return m;
}

export async function anonymousFrontend(cdp, pages) {
  const validPages = new Set(['a:66', 'b:134', 'b:135']);
  check(Array.isArray(pages) && pages.length === 3 && new Set(pages.map(p => `${p.site}:${p.post}`)).size === 3 && pages.every(p =>
    validPages.has(`${p.site}:${p.post}`) && /^[0-9a-f]{7,8}$/.test(p.root) &&
    [GREEN, RED, 'rgb(41, 85, 217)'].includes(p.expected) &&
    [p.classLabel, p.varLabel].every(l => l === undefined || (typeof l === 'string' && /^[A-Za-z_][A-Za-z0-9_-]{0,49}$/.test(l)))), 'FRONTEND_PAGE_SCOPE');
  // Fresh separate browser context (anonymous by construction, admin bar must be absent); HTTPS and the opposite lab origin blocked.
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const result = {};
  try {
    for (const { site, post, root, expected, classLabel, varLabel } of pages) {
      const origin = `http://127.0.0.1:${SITES[site]}`;
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await cdp.send('Page.enable', {}, sessionId); await cdp.send('Runtime.enable', {}, sessionId); await cdp.send('Network.enable', {}, sessionId);
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId);
      await cdp.send('Network.setBlockedURLs', { urls: ['https://*/*', `http://127.0.0.1:${SITES[site === 'a' ? 'b' : 'a']}/*`] }, sessionId);
      await navigate(cdp, sessionId, origin, `/?page_id=${post}`);
      const measures = [];
      for (const width of [1440, 768, 390]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
        await pause(300);
        measures.push(await cdp.read(`(() => { const e=document.querySelector('[data-id=${JSON.stringify(root)}]'); if(!e) return {width:innerWidth, missing:true}; const s=getComputedStyle(e);
          return {width:innerWidth, background:s.backgroundColor, padding:s.paddingTop, classes:e.className, adminBar:!!document.querySelector('#wpadminbar'), overflow:document.documentElement.scrollWidth>innerWidth, panel:!!document.querySelector('webmaster-panel')}; })()`, sessionId));
      }
      // CSS diagnostics: same-origin stylesheets only; reports presence, never CSS text.
      const css = await cdp.read(`(() => { const sheets=[...document.styleSheets]; const rules=sheets.flatMap(ss=>{ try { return [...ss.cssRules].map(r=>r.cssText); } catch { return []; } });
        const cls=${JSON.stringify(classLabel ?? '')}, v=${JSON.stringify(varLabel ?? '')};
        return { classRule: !!cls && rules.some(r=>r.includes('.'+cls)), varDefined: !!v && rules.some(r=>r.includes('--'+v+':')), varValue: v ? getComputedStyle(document.documentElement).getPropertyValue('--'+v).trim() : '',
          elementorSheets: sheets.map(ss=>ss.href).filter(h=>h && h.includes('/elementor/')).map(h=>new URL(h).pathname.split('/wp-content/').pop()) }; })()`, sessionId);
      result[`${site}${post}`] = { root, expected, measures, css, ok: measures.every(m => !m.missing && m.background === expected && !m.adminBar && !m.overflow && !m.panel) };
      await cdp.send('Target.closeTarget', { targetId });
    }
  } finally { await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); }
  return result;
}

async function waitColor(cdp, s, expr, expected, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if ((await cdp.read(expr, s).catch(() => null))?.background === expected) return true; await pause(250); }
  return false;
}
async function clickNeutral(cdp, s) {
  // Static, non-interactive editor surface so the next Ctrl+Z goes to the editor's hotkeys.
  // Legacy header title when nothing is selected; the V4 editing panel's PanelHeaderTitle
  // ("Edit Flexbox", plain typography) when an atomic element is selected.
  const target = `(${visible('#elementor-panel-header-title')} || (() => { const left=document.querySelector('#elementor-preview-iframe').getBoundingClientRect().left;
    return [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,span,p,div')].find(e=>e.children.length===0 && /^(Elements|Edit [A-Za-z ]+)$/.test(e.textContent.trim())
      && e.getBoundingClientRect().right<=left && !e.closest('button,a,input,[role=button],[role=tab],[role=dialog]') && (${visibleFn})(e)); })())`;
  await cdp.click(target, s, 'NEUTRAL_EDITOR_CONTROL');
  await pause(200);
  check(await cdp.read(`(() => { const a=document.activeElement; return !!a && !['INPUT','TEXTAREA','SELECT'].includes(a.tagName) && !a.isContentEditable; })()`, s), 'FOCUS_STILL_IN_INPUT');
}

async function saveDocument(cdp, s) {
  const save = `[...document.querySelectorAll('button')].find(b=>/^(Publish|Update|Save)$/.test(b.textContent.trim())&&!b.disabled&&(${visibleFn})(b)&&!b.closest('#elementor-template-library-modal'))`;
  await cdp.until(`!!(${save})`, s, 'SAVE_BUTTON_UNAVAILABLE', 15000);
  await cdp.click(save, s, 'SAVE_BUTTON_BLOCKED');
  await cdp.until(`!elementor.saver?.isSaving && !elementor.documents.getCurrent().editor.isChanged`, s, 'SAVE_NOT_CONFIRMED', 60000);
}

// ---- phase: insert the imported local template into B135 --------------------------------------
async function insertPhase(cdp, s, marker, report, step) {
  const origin = `http://127.0.0.1:${SITES.b}`;
  const { control, destination } = { control: marker.controlGlobals, destination: marker.allowedPages.destination };
  const imported = marker.importedGlobals;

  step('login-b'); await login(cdp, s, origin, report.secretsDir, 'b');
  step('open-b135'); await openEditor(cdp, s, origin, destination.post);
  const before = await cdp.read(editorState(), s);
  report.data.before = before;
  check(before.id === 135 && before.roots === 0 && !before.changed, 'B135_NOT_EMPTY_OR_DIRTY');

  step('readback-before');
  const g0 = await cdp.read(READ_GLOBALS, s);
  report.data.globalsBefore = { classes: g0.frontend, variables: Object.keys(g0.variables) };
  // Resources created by an earlier aborted attempt must be declared explicitly (manifest), never guessed.
  const known = report.knownCreated;
  check(known.every(id => g0.frontend.some(c => c.id === id && OWN_DUP_LABEL.test(c.label)) || (OWN_DUP_LABEL.test(g0.variables[id]?.label ?? '') && g0.variables[id].value === imported.value)), 'KNOWN_CREATED_MISMATCH');
  const knownClasses = known.filter(id => id.startsWith('g-')).length, knownVariables = known.filter(id => id.startsWith('e-gv-')).length;
  check(g0.frontend.length === 2 + knownClasses && Object.keys(g0.variables).length === 2 + knownVariables, 'B_GLOBAL_COUNTS_UNEXPECTED');
  for (const id of known.filter(i => i.startsWith('g-'))) check(g0.variables[varRefs(g0.styles[id]).join()]?.value === imported.value, 'KNOWN_CLASS_REF');
  check(g0.variables[control.variable]?.value === control.value && g0.variables[imported.variable]?.value === imported.value, 'B_VARIABLES_DIVERGE_FROM_MARKER');
  check(varRefs(g0.styles[control.class]).join() === control.variable && varRefs(g0.styles[imported.class]).join() === imported.variable, 'B_CLASS_REFS_DIVERGE');
  const protectedClasses = [control.class, imported.class, ...known.filter(i => i.startsWith('g-'))];
  const protectedVariables = [control.variable, imported.variable, ...known.filter(i => i.startsWith('e-gv-'))];
  const protectedOf = g => JSON.stringify({ styles: pick(g.styles, protectedClasses), stylesPreview: pick(g.stylesPreview, protectedClasses), variables: pick(g.variables, protectedVariables) });
  const protectedBefore = protectedOf(g0);

  step('open-library-site-templates');
  await cdp.click(iframeVisible('.elementor-add-template-button'), s, 'ADD_TEMPLATE_BUTTON');
  await cdp.until(`!!(${visible('#elementor-template-library-modal')})`, s, 'LIBRARY_MODAL', 20000);
  await cdp.click(`[...document.querySelectorAll('.elementor-template-library-menu-item')].find(e=>e.dataset.tab==='templates/my-templates'&&(${visibleFn})(e))`, s, 'TEMPLATES_TAB');
  await cdp.until(`elementor.templates.getFilter('source')==='local' && !!(${visibleText('.elementor-template-library-template-local .elementor-template-library-template-name', 'wmf1-g0412-template')})`, s, 'LOCAL_TEMPLATE_ROW', 20000);
  const rows = await cdp.read(`[...document.querySelectorAll('.elementor-template-library-template-local')].filter(${visibleFn}).map(r=>r.querySelector('.elementor-template-library-template-name')?.textContent.trim())`, s);
  report.data.libraryRows = rows;
  check(rows.length === 1 && rows[0] === 'wmf1-g0412-template', 'LOCAL_LIBRARY_NOT_SINGLE_OWN_TEMPLATE');
  check(await cdp.read(`elementor.templates.getFilter('source')`, s) === 'local', 'SOURCE_NOT_LOCAL');

  step('insert-template');
  await cdp.click(`[...document.querySelectorAll('.elementor-template-library-template-local')].find(${visibleFn}).querySelector('.elementor-template-library-template-insert')`, s, 'INSERT_BUTTON');
  // The native styles dialog appears because local get_data re-attaches the DUP snapshots.
  await cdp.until(`!!(${visible('#elementor-global-styles-insert')})`, s, 'STYLES_DIALOG', 20000);
  report.data.stylesDialog = true;
  await pause(400);
  check(await cdp.read(`document.querySelector('#elementor-global-styles-match').checked`, s), 'DIALOG_DEFAULT_CHANGED');
  await cdp.click(visible('.elementor-global-styles-dialog__radio-card--keep .elementor-global-styles-dialog__radio-label'), s, 'KEEP_OPTION');
  await cdp.until(`document.querySelector('#elementor-global-styles-keep').checked && !!(${visible('#elementor-global-styles-create')})`, s, 'KEEP_NOT_SELECTED', 5000);
  check(await cdp.read(`document.querySelector('#elementor-global-styles-create').checked && !document.querySelector('#elementor-global-styles-match').checked`, s), 'NOT_KEEP_CREATE');
  report.data.importMode = 'keep_create';
  await cdp.click(visible('#elementor-global-styles-insert'), s, 'DIALOG_INSERT');
  for (let n = 0; n < 40; n++) {
    if (await cdp.read(`!!(${visibleText('button', 'Import Without Enabling')})`, s)) {
      await cdp.click(visibleText('button', 'Import Without Enabling'), s, 'IMPORT_WITHOUT_ENABLING');
      report.data.importWithoutEnabling = true;
    }
    if (await cdp.read(`elementor.elements.length===1 && !(${visible('#elementor-template-library-modal')})`, s)) break;
    await pause(250);
  }
  await cdp.until(`elementor.elements.length===1 && !(${visible('#elementor-template-library-modal')})`, s, 'INSERT_NOT_APPLIED', 20000);
  await pause(800);
  report.data.dialogsAfterInsert = await cdp.read(`[...document.querySelectorAll('.dialog-widget, [role=dialog]')].filter(${visibleFn}).map(d=>d.innerText.slice(0,160))`, s);

  step('readback-after-insert');
  const inserted = JSON.parse(await cdp.read(modelJson, s));
  const g1 = await cdp.read(READ_GLOBALS, s);
  const newClasses = g1.frontend.filter(c => !g0.frontend.some(o => o.id === c.id));
  const newVariables = Object.entries(g1.variables).filter(([id]) => !(id in g0.variables)).map(([id, v]) => ({ id, label: v.label, value: v.value }));
  report.data.manifest = { site: 'b', createdBy: 'library-insert keep_create B135', classes: newClasses, variables: newVariables };
  check(newClasses.length === 1 && newVariables.length === 1, 'UNEXPECTED_NEW_GLOBAL_COUNT');
  check([...newClasses, ...newVariables].every(x => OWN_DUP_LABEL.test(x.label)), 'NEW_GLOBAL_NOT_OWN_LABEL');
  const nc = newClasses[0].id, nv = newVariables[0].id;
  check(newVariables[0].value === imported.value, 'NEW_VARIABLE_VALUE');
  check(varRefs(g1.styles[nc]).join() === nv && varRefs(g1.stylesPreview[nc]).join() === nv, 'NEW_CLASS_NOT_REMAPPED_TO_NEW_VARIABLE');
  const refs = classRefs(inserted);
  report.data.inserted = { shape: shapeOf(inserted), roots: inserted.map(r => r.id), classRefs: refs, varRefs: varRefs(inserted) };
  check(refs.filter(r => r.startsWith('g-')).join() === nc, 'TREE_NOT_REFERENCING_NEW_CLASS');
  check(!refs.some(r => protectedClasses.includes(r)) && !varRefs(inserted).some(v => protectedVariables.includes(v)), 'TREE_REFERENCES_PREEXISTING_GLOBAL');
  check(protectedOf(g1) === protectedBefore, 'PREEXISTING_GLOBALS_CHANGED');
  const root = inserted[0].id;
  // Measured, not gated: the session preview may not receive CSS for globals created mid-session.
  const diag = previewDiag(root, nc, newVariables[0].label);
  report.data.previewAfterInsert = { green: await waitColor(cdp, s, diag, GREEN, 10000), ...(await cdp.read(diag, s)) };
  report.checks.insertedWithKeepCreate = true;

  step('undo-redo');
  const insertedSemantic = semantic(JSON.stringify(inserted));
  fs.writeFileSync(path.join(report.evidenceDir, 'model-after-insert.json'), JSON.stringify(inserted, null, 1));
  await clickNeutral(cdp, s);
  await cdp.key(s, 'z', 'KeyZ', 90, 2);
  await cdp.until(`elementor.elements.length===0`, s, 'UNDO_DID_NOT_REMOVE', 8000);
  const gUndo = await cdp.read(READ_GLOBALS, s);
  report.data.undo = { roots: 0, classesAfterUndo: gUndo.frontend.length, variablesAfterUndo: Object.keys(gUndo.variables).length };
  check(gUndo.frontend.some(c => c.id === nc) && nv in gUndo.variables, 'UNDO_REMOVED_SITE_GLOBALS_UNEXPECTEDLY');
  // After undo the Elements panel autofocuses its search input; native shortcuts exclude inputs.
  await clickNeutral(cdp, s);
  await cdp.key(s, 'z', 'KeyZ', 90, 2 | 8);
  await cdp.until(`elementor.elements.length===1`, s, 'REDO_DID_NOT_RESTORE', 8000);
  const redone = await cdp.read(modelJson, s);
  fs.writeFileSync(path.join(report.evidenceDir, 'model-after-redo.json'), JSON.stringify(JSON.parse(redone), null, 1));
  const redoneTree = JSON.parse(redone);
  const globalRefs = t => classRefs(t).filter(r => r.startsWith('g-'));
  report.data.redo = { semanticEqual: semantic(redone) === insertedSemantic, diffPaths: diffPaths(JSON.parse(insertedSemantic), JSON.parse(semantic(redone))),
    sameIds: ids(redoneTree).join() === ids(inserted).join(), sameShape: shapeOf(redoneTree) === shapeOf(inserted),
    sameGlobalClassRefs: globalRefs(redoneTree).join() === globalRefs(inserted).join(), sameVarRefs: varRefs(redoneTree).join() === varRefs(inserted).join(),
    localRefsResolve: localRefsResolve(redoneTree),
    equalModuloLocalStyleIds: semantic(JSON.stringify(renameLocalStyles(redoneTree))) === semantic(JSON.stringify(renameLocalStyles(inserted))) };
  // Native redo regenerates local style IDs (e-<element>-<random>); everything else must be identical.
  check(Object.entries(report.data.redo).every(([k, v]) => k === 'semanticEqual' || k === 'diffPaths' || v === true), 'REDO_TREE_OR_REFS_DIFFER');
  report.data.previewAfterRedo = { green: await waitColor(cdp, s, diag, GREEN, 5000), ...(await cdp.read(diag, s)) };
  const gRedo = await cdp.read(READ_GLOBALS, s);
  check(gRedo.frontend.length === g1.frontend.length && Object.keys(gRedo.variables).length === Object.keys(g1.variables).length, 'REDO_CHANGED_GLOBAL_COUNTS');
  report.checks.undoRedoKeepsGlobals = true;

  step('save-reopen');
  const beforeSave = await cdp.read(modelJson, s);
  await saveDocument(cdp, s);
  report.data.afterSaveDialogs = await cdp.read(`[...document.querySelectorAll('.dialog-widget, [role=dialog]')].filter(${visibleFn}).map(d=>d.innerText.slice(0,160))`, s);
  await openEditor(cdp, s, origin, destination.post);
  const reopened = await cdp.read(modelJson, s);
  const afterState = await cdp.read(editorState(), s);
  fs.writeFileSync(path.join(report.evidenceDir, 'model-before-save.json'), JSON.stringify(JSON.parse(beforeSave), null, 1));
  fs.writeFileSync(path.join(report.evidenceDir, 'model-after-reopen.json'), JSON.stringify(JSON.parse(reopened), null, 1));
  const [bs, ro] = [JSON.parse(beforeSave), JSON.parse(reopened)];
  report.data.reopen = { state: afterState, textEqual: reopened === beforeSave, semanticEqual: semantic(reopened) === semantic(beforeSave),
    diffPaths: diffPaths(JSON.parse(semantic(beforeSave)), JSON.parse(semantic(reopened))), sameIds: ids(ro).join() === ids(bs).join(),
    localRefsResolve: localRefsResolve(ro), equalModuloLocalStyleIds: semantic(JSON.stringify(renameLocalStyles(ro))) === semantic(JSON.stringify(renameLocalStyles(bs))) };
  check(afterState.roots === 1 && !afterState.changed && report.data.reopen.sameIds && report.data.reopen.localRefsResolve && report.data.reopen.equalModuloLocalStyleIds, 'REOPEN_DIFFERS');
  report.data.previewAfterReopen = { green: await waitColor(cdp, s, diag, GREEN, 20000), ...(await cdp.read(diag, s)) };
  check(report.data.previewAfterReopen.green, 'PREVIEW_NOT_GREEN_AFTER_REOPEN');
  const g2 = await cdp.read(READ_GLOBALS, s);
  check(protectedOf(g2) === protectedBefore, 'PREEXISTING_GLOBALS_CHANGED_AFTER_SAVE');
  check(g2.frontend.length === g1.frontend.length && Object.keys(g2.variables).length === Object.keys(g1.variables).length, 'GLOBAL_COUNTS_AFTER_SAVE');
  check(varRefs(g2.styles[nc]).join() === nv && g2.variables[nv]?.value === imported.value, 'NEW_GLOBALS_AFTER_SAVE');
  report.data.globalsAfterSave = { classes: g2.frontend, variables: Object.fromEntries(Object.entries(g2.variables).map(([id, v]) => [id, { label: v.label, value: v.value }])), newClassStyle: g2.styles[nc] };
  report.checks.saveReopen = true;
  return { root, nc, nv };
}

if (isMain && command === 'journey') {
  const marker = loadMarker(arg('--marker'));
  const phase = arg('--phase', 'insert');
  check(['insert', 'frontend'].includes(phase), 'UNKNOWN_PHASE');
  const evidence = path.join(app, 'test-results', 'globals', `${phase}-${Date.now()}`);
  fs.mkdirSync(evidence, { recursive: true });
  const report = { phase, checkedAt: new Date().toISOString(), node: process.version, marker: { snapshot: marker.snapshot }, steps: [], checks: {}, data: {} };
  report.knownCreated = String(arg('--known-created', '')).split(',').filter(Boolean);
  check(report.knownCreated.every(id => /^(g|e-gv)-[a-z0-9]{7}$/.test(id)), 'KNOWN_CREATED_FORMAT');
  Object.defineProperty(report, 'evidenceDir', { value: evidence, enumerable: false });
  Object.defineProperty(report, 'secretsDir', { value: arg('--secrets-dir'), enumerable: false });
  check(report.secretsDir, 'MISSING_SECRETS_DIR');
  const step = name => { report.steps.push(name); console.log(JSON.stringify({ phase, step: name })); };
  const { cdp, close } = await launch('chrome', path.join(evidence, 'profile'));
  let s;
  try {
    report.browser = (await cdp.send('Browser.getVersion')).product;
    report.extensions = 'none loaded (isolated profile, no --load-extension)';
    ({ sessionId: s } = await newTab(cdp));
    let root = arg('--b135-root');
    if (phase === 'insert') ({ root } = await insertPhase(cdp, s, marker, report, step));
    check(/^[0-9a-f]{7,8}$/.test(root ?? ''), 'MISSING_B135_ROOT');
    step('anonymous-frontend');
    report.data.frontend = await anonymousFrontend(cdp, [
      { site: 'b', post: 135, root, expected: GREEN, classLabel: arg('--b135-class-label', report.data.manifest?.classes?.[0]?.label), varLabel: arg('--b135-var-label', report.data.manifest?.variables?.[0]?.label) },
      { site: 'b', post: 134, root: 'dd64060', expected: RED, classLabel: 'wmf1-g0412-card', varLabel: 'wmf1-g0412-color' },
      { site: 'a', post: 66, root: '779ee20', expected: GREEN, classLabel: 'wmf1-g0412-card', varLabel: 'wmf1-g0412-color' },
    ]);
    check(Object.values(report.data.frontend).every(p => p.ok), 'FRONTEND_COLORS');
    report.checks.anonymousFrontend = true;
    report.passed = true;
    step('passed');
  } catch (error) {
    report.passed = false;
    report.failure = { step: report.steps.at(-1), code: error.message };
    try { const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, s); fs.writeFileSync(path.join(evidence, 'failure.png'), Buffer.from(shot.data, 'base64')); } catch {}
    console.log(JSON.stringify({ phase, failed: report.failure }));
  } finally {
    await close();
    fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify({ evidence: path.relative(app, evidence), passed: report.passed, checks: report.checks }));
  process.exitCode = report.passed ? 0 : 1;
}
