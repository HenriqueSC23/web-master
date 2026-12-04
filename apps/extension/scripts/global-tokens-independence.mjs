// F1: one native GUI edit of the OWN source variable, restored in finally; no page save.
// node scripts/global-tokens-independence.mjs --mode inspect|probe --marker <ready.json> --secrets-dir <dir>
// Only A66's e-gv-7c25e70 can change (#1F6F5C -> #2955D9 -> #1F6F5C).
// B135/B134 and all class definitions are read-only. No nonce/cookie/config is read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { check, launch, login, newTab, openEditor, pause, visibleFn } from './cdp-lab.mjs';
import { anonymousFrontend } from './global-tokens-journey.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), arg = name => args[args.indexOf(name) + 1];
const mode = arg('--mode'); check(['inspect', 'probe'].includes(mode), 'MODE');
check(args.includes('--marker') && args.includes('--secrets-dir'), 'ARGS');
const markerFile = fs.realpathSync(arg('--marker')), marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
check(marker.ready === true && marker.noNewResources === true && marker.noDirectMetaWrite === true && marker.restoreSourceBeforeExit === true && marker.maxTemporaryChanges === 1 && Array.isArray(marker.pageWrites) && marker.pageWrites.length === 0, 'PROBE_MARKER');
const source = marker.source, copy = marker.copy, control = marker.control;
check(source?.site === 'a' && source.post === 66 && source.root === '779ee20' && source.classId === 'g-7882e1d' && source.variableId === 'e-gv-7c25e70' && source.variableLabel === 'wmf1-g0412-color' && source.value === '#1F6F5C' && source.temporaryValue === '#2955D9', 'SOURCE_SCOPE');
check(copy?.site === 'b' && copy.post === 135 && copy.root === '60632476' && copy.classId === 'g-62dbf9b' && copy.variableId === 'e-gv-409c867' && copy.variableLabel === 'DUP_wmf1-g0412-color7' && copy.value === '#1F6F5C', 'COPY_SCOPE');
check(control?.site === 'b' && control.post === 134 && control.root === 'dd64060' && control.classId === 'g-2ba113f' && control.variableId === 'e-gv-bacf386' && control.variableLabel === 'wmf1-g0412-color' && control.value === '#B0261E', 'CONTROL_SCOPE');
const positive = JSON.parse(fs.readFileSync(marker.cachePositiveReport, 'utf8'));
check(positive.passed === true && positive.checks?.anonymousFrontend === true, 'CACHE_POSITIVE_REQUIRED');
const ledger = path.join(path.dirname(markerFile), path.basename(markerFile, '.json') + '.attempted.json');
if (mode === 'probe') check(!fs.existsSync(ledger), 'PROBE_ALREADY_ATTEMPTED');
const evidence = path.join(app, 'test-results', 'globals', `independence-${mode}-${Date.now()}`);
fs.mkdirSync(evidence, { recursive: true });
const report = { mode, checkedAt: new Date().toISOString(), snapshot: marker.snapshot, steps: [], checks: {}, data: {} };
const save = () => fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(report, null, 2));
const step = name => { report.steps.push(name); save(); console.log(JSON.stringify({ mode, step: name })); };
const visible = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(${visibleFn})`;
const button = text => `[...document.querySelectorAll('button')].find(e=>(${visibleFn})(e)&&e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled)`;
const row = `[...document.querySelectorAll('tr')].find(e=>(${visibleFn})(e)&&[...e.querySelectorAll('td')].some(t=>t.textContent.trim()==='wmf1-g0412-color'))`;
const SOURCE_VARS = `wp.apiFetch({path:'/elementor/v1/variables/list',method:'GET'}).then(x=>x.data)`;
const SOURCE_CLASS = `wp.apiFetch({path:'/elementor/v1/global-classes/styles?context=frontend&ids=g-7882e1d',method:'GET'}).then(x=>x.data)`;
const B_GLOBALS = `(async()=>{const get=path=>wp.apiFetch({path,method:'GET'});const labels=await get('/elementor/v1/global-classes?context=frontend');
  if(!Array.isArray(labels.data)||labels.data.length!==9||labels.data.some(c=>!/^g-[0-9a-f]{7}$/.test(c.id)))throw Error('B_CLASSES');
  const classes=await get('/elementor/v1/global-classes/styles?context=frontend&ids='+labels.data.map(c=>c.id).join(','));
  const vars=await get('/elementor/v1/variables/list');return{labels:labels.data,classes:classes.data,variables:vars.data};})()`;
const sourceModel = `JSON.stringify(elementor.elements.toJSON({remove:['editSettings','defaultEditSettings']}))`;
const sha = value => createHash('sha256').update(value).digest('hex');
const frontend = (cdp, sourceExpected) => anonymousFrontend(cdp, [
  { ...copy, expected: 'rgb(31, 111, 92)', classLabel: 'DUP_wmf1-g0412-card7', varLabel: copy.variableLabel },
  { ...control, expected: 'rgb(176, 38, 30)', classLabel: 'wmf1-g0412-card', varLabel: control.variableLabel },
  { ...source, expected: sourceExpected, classLabel: 'wmf1-g0412-card', varLabel: source.variableLabel },
]);
const allPass = values => Object.values(values).every(v => v.ok);

const { cdp, close } = await launch('chrome', path.join(evidence, 'profile'));
let sourceTab, bTab, beforeSource, beforeClass, beforeB, beforeModel;
let writeAttempted = false, failure;
async function changeColor(expected, value, temporary) {
  check([source.value, source.temporaryValue].includes(value), 'COLOR_SCOPE');
  const sid = sourceTab.sessionId;
  const current = await cdp.read(SOURCE_VARS, sid);
  check(Object.keys(current.variables).join() === source.variableId && current.variables[source.variableId]?.label === source.variableLabel && current.variables[source.variableId]?.value === expected, 'SOURCE_VALUE_CHANGED');
  const cell = `[...(${row})?.querySelectorAll('td [role="button"]')??[]].find(e=>(${visibleFn})(e)&&e.textContent.trim().toUpperCase()===${JSON.stringify(expected)})`;
  await cdp.until(`!!(${cell})`, sid, 'VALUE_CELL_VISIBLE');
  await cdp.click(cell, sid, 'SOURCE_COLOR_CELL', 2);
  const input = `[...(${row})?.querySelectorAll('input')??[]].find(e=>(${visibleFn})(e)&&e.value.toUpperCase()===${JSON.stringify(expected)})`;
  await cdp.until(`!!(${input})`, sid, 'VALUE_INPUT_VISIBLE');
  await cdp.click(input, sid, 'SOURCE_COLOR_INPUT'); await cdp.key(sid, 'a', 'KeyA', 65, 2);
  await cdp.send('Input.insertText', { text: value }, sid); await cdp.key(sid, 'Enter', 'Enter', 13);
  await cdp.until(`!!(${button('Save changes')})`, sid, 'GLOBAL_SAVE_READY');
  if (temporary) {
    const fd = fs.openSync(ledger, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ at: new Date().toISOString(), variable: source.variableId, evidence })); fs.closeSync(fd);
    writeAttempted = true; // uncertain clicks still require reconciliation/restoration in finally.
  }
  await cdp.click(button('Save changes'), sid, 'SAVE_GLOBAL_VARIABLE');
  await cdp.until(`${SOURCE_VARS}.then(d=>d.variables['e-gv-7c25e70']?.value===${JSON.stringify(value)})`, sid, 'SOURCE_VARIABLE_NOT_PERSISTED', 30000);
  await pause(300);
  return cdp.read(SOURCE_VARS, sid);
}
try {
  report.browser = (await cdp.send('Browser.getVersion')).product;
  step('source-login'); sourceTab = await newTab(cdp);
  await login(cdp, sourceTab.sessionId, 'http://127.0.0.1:8086', arg('--secrets-dir'), 'a');
  await openEditor(cdp, sourceTab.sessionId, 'http://127.0.0.1:8086', 66);
  beforeSource = await cdp.read(SOURCE_VARS, sourceTab.sessionId); beforeClass = await cdp.read(SOURCE_CLASS, sourceTab.sessionId);
  beforeModel = sha(await cdp.read(sourceModel, sourceTab.sessionId));
  check(Object.keys(beforeSource.variables).join() === source.variableId && beforeSource.variables[source.variableId]?.value === source.value && beforeSource.variables[source.variableId]?.label === source.variableLabel, 'SOURCE_PREFLIGHT');
  check(beforeClass[source.classId]?.label === 'wmf1-g0412-card' && beforeClass[source.classId]?.variants?.[0]?.props?.background?.value?.color?.value === source.variableId, 'SOURCE_CLASS_REFERENCE');
  report.data.sourceBefore = beforeSource;
  check(await cdp.read(`elementor.documents.getCurrent().id===66&&!elementor.documents.getCurrent().editor.isChanged`, sourceTab.sessionId), 'SOURCE_PAGE_SCOPE');
  step('variable-manager');
  await cdp.click(visible('button[aria-label="Design System"]'), sourceTab.sessionId, 'DESIGN_SYSTEM');
  await cdp.until(`!!(${button('Variables')})`, sourceTab.sessionId, 'VARIABLES_TAB_READY');
  await cdp.click(button('Variables'), sourceTab.sessionId, 'VARIABLES_TAB');
  await cdp.until(`!!(${row})`, sourceTab.sessionId, 'SOURCE_VARIABLE_ROW');
  report.data.sourceRow = await cdp.read(`({text:(${row}).innerText,buttons:[...(${row}).querySelectorAll('[role="button"]')].map(e=>e.textContent.trim())})`, sourceTab.sessionId);
  if (mode === 'probe') {
    step('b-readback'); bTab = await newTab(cdp);
    await login(cdp, bTab.sessionId, 'http://127.0.0.1:8087', arg('--secrets-dir'), 'b');
    await openEditor(cdp, bTab.sessionId, 'http://127.0.0.1:8087', 135);
    beforeB = await cdp.read(B_GLOBALS, bTab.sessionId);
    check(Object.keys(beforeB.variables.variables).length === 9 && beforeB.variables.variables[copy.variableId]?.value === copy.value && beforeB.variables.variables[control.variableId]?.value === control.value, 'B_PREFLIGHT');
    check(beforeB.classes[copy.classId]?.variants?.[0]?.props?.background?.value?.color?.value === copy.variableId && beforeB.classes[control.classId]?.variants?.[0]?.props?.background?.value?.color?.value === control.variableId, 'B_CLASS_REFERENCES');
    report.data.frontendBefore = await frontend(cdp, 'rgb(31, 111, 92)'); check(allPass(report.data.frontendBefore), 'FRONTEND_BEFORE');
    step('temporary-source-blue'); report.data.sourceBlue = await changeColor(source.value, source.temporaryValue, true);
    report.data.frontendBlue = await frontend(cdp, 'rgb(41, 85, 217)');
    check(allPass(report.data.frontendBlue), 'INDEPENDENCE_FRONTEND');
    check(isDeepStrictEqual(await cdp.read(B_GLOBALS, bTab.sessionId), beforeB), 'B_GLOBALS_CHANGED');
    check(isDeepStrictEqual(await cdp.read(SOURCE_CLASS, sourceTab.sessionId), beforeClass), 'SOURCE_CLASS_CHANGED');
    report.checks.sourceBlueCopyGreenControlRed = true;
  }
  report.checks.inspection = true;
} catch (error) { failure = String(error.message).replace(/[^A-Z0-9_]/g, '').slice(0, 80) || 'ERROR'; }
finally {
  try {
    if (writeAttempted) {
      step('restore-source-green'); const current = await cdp.read(SOURCE_VARS, sourceTab.sessionId);
      const value = current.variables[source.variableId]?.value;
      if (value === source.temporaryValue) report.data.sourceRestored = await changeColor(source.temporaryValue, source.value, false);
      else { check(value === source.value, 'RESTORE_RECONCILE_REQUIRED'); report.data.sourceRestored = current; }
      const original = { ...beforeSource.variables[source.variableId] }, restored = { ...report.data.sourceRestored.variables[source.variableId] };
      delete original.updated_at; delete restored.updated_at;
      // Native storage may materialize false for its absent/false "not synced" default.
      if (original.sync_to_v3 === undefined) original.sync_to_v3 = false;
      if (restored.sync_to_v3 === undefined) restored.sync_to_v3 = false;
      check(isDeepStrictEqual(original, restored), 'SOURCE_RESTORE_FIELDS');
      check(sha(await cdp.read(sourceModel, sourceTab.sessionId)) === beforeModel, 'SOURCE_PAGE_MODEL_CHANGED');
      check(isDeepStrictEqual(await cdp.read(SOURCE_CLASS, sourceTab.sessionId), beforeClass), 'SOURCE_CLASS_CHANGED_AFTER_RESTORE');
      check(isDeepStrictEqual(await cdp.read(B_GLOBALS, bTab.sessionId), beforeB), 'B_GLOBALS_CHANGED_AFTER_RESTORE');
      report.data.frontendRestored = await frontend(cdp, 'rgb(31, 111, 92)'); check(allPass(report.data.frontendRestored), 'FRONTEND_RESTORED');
      report.checks.sourceRestoredAndCopyUnchanged = true;
    }
  } catch (error) { report.restoreFailure = String(error.message).replace(/[^A-Z0-9_]/g, '').slice(0, 80) || 'ERROR'; }
  await close();
  report.failure = failure ?? null;
  report.passed = !failure && !report.restoreFailure && (mode === 'inspect' || (report.checks.sourceBlueCopyGreenControlRed && report.checks.sourceRestoredAndCopyUnchanged));
  save();
}
console.log(JSON.stringify({ evidence: path.relative(app, evidence), passed: report.passed, checks: report.checks, failure: report.failure, restoreFailure: report.restoreFailure }));
process.exitCode = report.passed ? 0 : 1;
