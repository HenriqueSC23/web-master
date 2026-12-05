// Real IndexedDB proof of a fixed journal commit in a PRIVATE MV3 test extension. No WordPress.
// node apps/extension/scripts/global-journal-browser.mjs <clean-source-worktree> <commit> [chrome|edge]
// Requires installed workspace Vite and Windows browsers/CDP helpers. Profiles/reports stay ignored.
// Builds only journal.ts and dependencies in a temporary wrapper; does not test production import.
// Explicit stop/start verifies a fresh worker nonce, never targetId (Chromium can reuse targetIds).
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url)), source=process.argv[2], commit=process.argv[3], browserName=process.argv[4]??'chrome';
if(!['chrome','edge'].includes(browserName))throw Error('BROWSER_NOT_ALLOWED');
if(!source||!commit)throw Error('SOURCE_AND_COMMIT_REQUIRED');
const git='C:/Program Files/Git/cmd/git.exe';
const head=execFileSync(git,['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim();
if(!head.startsWith(commit))throw Error('WRONG_COMMIT');
execFileSync(git,['diff','--exit-code','HEAD','--','apps/extension/src/globals/journal.ts','apps/extension/src/globals/protocol.ts'],{cwd:source});
const {build}=await import(pathToFileURL(path.join(root,'apps/extension/node_modules/vite/dist/node/index.js')));
const {launch,newTab,pause,check}=await import(pathToFileURL(path.join(root,'apps/extension/scripts/cdp-lab.mjs')));
const out=path.join(root,'apps/extension/test-results/globals',`journal-browser-${browserName}-${Date.now()}`), ext=path.join(out,'extension');
fs.mkdirSync(ext,{recursive:true});
await build({configFile:false,logLevel:'error',build:{outDir:ext,emptyOutDir:false,minify:false,lib:{entry:path.join(source,'apps/extension/src/globals/journal.ts'),formats:['es'],fileName:()=> 'journal.js'}}});
fs.writeFileSync(path.join(ext,'manifest.json'),JSON.stringify({manifest_version:3,name:'WebMaster private IndexedDB proof',version:'0.0.0',background:{service_worker:'worker.js',type:'module'},action:{default_title:'Private journal proof'}}));
fs.writeFileSync(path.join(ext,'worker.js'),`import {createIdbImportJournal,JOURNAL_TARGET,JOURNAL_DB_NAME} from './journal.js';
const a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32);
globalThis.__wmWorkerInstance=crypto.randomUUID();
const observedDurability=[];const originalTransaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){const t=originalTransaction.apply(this,args);if(Array.isArray(args[0])&&args[0].includes('targets')&&args[0].includes('operations'))observedDurability.push({requested:args[2]?.durability??null,effective:t.durability});return t;};
const factory=suffix=>({open:(name,version)=>indexedDB.open(name+suffix,version)});
const j=createIdbImportJournal(indexedDB);
chrome.action.onClicked.addListener(()=>{});
globalThis.__wmIdbProof=async name=>{
 if(name==='durability')return observedDurability;
 if(name==='claim')return j.claim(JOURNAL_TARGET,a);
 if(name==='blocked')return j.claim(JOURNAL_TARGET,b);
 if(name==='uncertain')return j.settle(JOURNAL_TARGET,a,'uncertain');
 if(name==='cannot-release')return j.settle(JOURNAL_TARGET,a,'complete');
 if(name==='concurrent'){const f=factory('-concurrent');return Promise.all([createIdbImportJournal(f).claim(JOURNAL_TARGET,a),createIdbImportJournal(f).claim(JOURNAL_TARGET,b)]);}
 if(name==='complete'){const q=createIdbImportJournal(factory('-complete'));return [await q.claim(JOURNAL_TARGET,a),await q.settle(JOURNAL_TARGET,a,'complete'),await q.claim(JOURNAL_TARGET,a),await q.claim(JOURNAL_TARGET,b)];}
 if(name==='aborted'){const q=createIdbImportJournal(factory('-aborted'));return [await q.claim(JOURNAL_TARGET,a),await q.settle(JOURNAL_TARGET,a,'aborted'),await q.claim(JOURNAL_TARGET,b)];}
 if(name==='unavailable')return createIdbImportJournal({open(){throw Error('private fault injection')}}).claim(JOURNAL_TARGET,a);
 if(name==='corrupt'){const f=factory('-corrupt'),q=createIdbImportJournal(f);await q.claim(JOURNAL_TARGET,a);const db=await new Promise((r,e)=>{const k=f.open(JOURNAL_DB_NAME,1);k.onsuccess=()=>r(k.result);k.onerror=()=>e(Error('OPEN'));});await new Promise((r,e)=>{const tx=db.transaction('targets','readwrite');tx.oncomplete=r;tx.onabort=()=>e(Error('ABORT'));tx.objectStore('targets').put({v:1,target:JOURNAL_TARGET,state:'complete',operationId:a,extra:true},JOURNAL_TARGET);});return q.claim(JOURNAL_TARGET,b);}
 throw Error('UNKNOWN_CASE');
};`);
const journalSource=fs.readFileSync(path.join(source,'apps/extension/src/globals/journal.ts'));
const report={checkedAt:new Date().toISOString(),commit:head,journalSha256:createHash('sha256').update(journalSource).digest('hex'),scope:'Private extension wrapper of the fixed journal source. Real IndexedDB and explicit worker stop/restart; no WordPress, no production background or import.',checks:{},data:{}};
let browser,workerSession,extensionId,pageSession,failure,workerVersion;
const save=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
try{
 browser=await launch(browserName,path.join(out,'profile'));const {cdp}=browser;
 report.browser=(await cdp.send('Browser.getVersion')).product;
 extensionId=(await cdp.send('Extensions.loadUnpacked',{path:ext})).id;
 const tab=await newTab(cdp);pageSession=tab.sessionId;
 cdp.on(e=>{if(e.method==='ServiceWorker.workerVersionUpdated'){const v=e.params.versions.find(v=>v.scriptURL==='chrome-extension://'+extensionId+'/worker.js'&&v.runningStatus==='running');if(v)workerVersion=v.versionId;}});
 await cdp.send('ServiceWorker.enable',{},pageSession);
 async function restart(){for(let n=0;n<50&&!workerVersion;n++)await pause(100);check(workerVersion,'WORKER_VERSION_MISSING');const version=workerVersion;workerVersion=null;await cdp.send('Target.detachFromTarget',{sessionId:workerSession});await cdp.send('ServiceWorker.stopWorker',{versionId:version},pageSession);await pause(700);}
 async function attach(){
  const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false}]});
  const t=targetInfos.find(x=>x.type==='tab');check(t,'TAB_MISSING');
  try { await cdp.send('ServiceWorker.startWorker',{scopeURL:'chrome-extension://'+extensionId+'/'},pageSession); } catch {}
  let worker;for(let n=0;n<80;n++){worker=(await cdp.send('Target.getTargets')).targetInfos.find(x=>x.type==='service_worker'&&x.url.startsWith('chrome-extension://'+extensionId+'/'));if(worker)break;await pause(100);}
  check(worker,'WORKER_MISSING');workerSession=(await cdp.send('Target.attachToTarget',{targetId:worker.targetId,flatten:true})).sessionId;
  await cdp.send('Runtime.enable',{},workerSession);await cdp.until('typeof globalThis.__wmIdbProof === "function"',workerSession,'PROOF_NOT_READY');
  return {targetId:worker.targetId,instance:await cdp.read('globalThis.__wmWorkerInstance',workerSession)};
 }
 const run=name=>cdp.read('globalThis.__wmIdbProof('+JSON.stringify(name)+')',workerSession);
 const first=await attach();report.data.firstTarget=first;
 report.data.claim=await run('claim');check(report.data.claim.ok,'FIRST_CLAIM_FAILED');report.checks.claimCommitted=true;
 report.data.beforeReload=await run('blocked');check(report.data.beforeReload.reason==='blocked','NOT_BLOCKED');report.checks.pendingBlocks=true;
 await restart();
 const second=await attach();check(first.instance!==second.instance,'WORKER_NOT_RECREATED');report.checks.workerRecreated=true;
 report.data.afterReload=await run('blocked');check(report.data.afterReload.reason==='blocked','PENDING_LOST');report.checks.pendingSurvivesWorkerRestart=true;
 check(await run('uncertain')===true,'SETTLE_UNCERTAIN_FAILED');
 await restart();
 const third=await attach();check(second.instance!==third.instance,'SECOND_WORKER_NOT_RECREATED');
 report.data.afterSecondReload=await run('blocked');check(report.data.afterSecondReload.reason==='blocked','UNCERTAIN_LOST');report.checks.uncertainSurvivesWorkerRestart=true;
 check(await run('cannot-release')===false,'UNCERTAIN_RELEASED');report.checks.noUncertainRelease=true;
 const concurrent=report.data.concurrent=await run('concurrent');check(concurrent.filter(x=>x.ok).length===1&&concurrent.filter(x=>x.reason==='blocked').length===1,'CONCURRENT_CLAIMS');report.checks.atomicClaim=true;
 const complete=report.data.complete=await run('complete');check(complete[0].ok&&complete[1]===true&&complete[2].reason==='request-used'&&complete[3].ok,'COMPLETE_REPLAY');report.checks.completedReplayRefused=true;
 const aborted=report.data.aborted=await run('aborted');check(aborted[0].ok&&aborted[1]===true&&aborted[2].ok,'ABORTED');report.checks.confirmedAbortPermitsNewOperation=true;
 check((await run('unavailable')).reason==='unavailable','OPEN_NOT_CLOSED');report.checks.openFailureClosed=true;
 check((await run('corrupt')).reason==='corrupt','CORRUPT_NOT_CLOSED');report.checks.corruptionClosed=true;
 const durability=report.data.durability=await run('durability');check(durability.length>0&&durability.every(d=>d.requested==='strict'&&d.effective==='strict'),'STRICT_DURABILITY_NOT_OBSERVED');report.checks.strictDurabilityObserved=true;
}catch(e){failure=String(e?.message??e).replace(/[^A-Z0-9_]/g,'').slice(0,100)||'ERROR';}
finally{if(browser)await browser.close();report.failure=failure??null;report.passed=!failure;save();}
console.log(JSON.stringify({passed:report.passed,checks:report.checks,evidence:out,failure:report.failure}));
process.exitCode=report.passed?0:1;
