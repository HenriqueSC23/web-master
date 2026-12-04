// Missing real PNG cases of the F1 media pilot: (1) insert into an explicit container, (2) induced HTTP upload failure.
// Only A52/B111 are written; source PNG A53 (A->B) / B114 (B->A). No direct _elementor_data writes, DOM substitutes,
// destination media preload, server/plugin changes, retries or cleanup. Every run uses a fresh temporary profile.
//
// Usage from repo root (one WordPress operation per run; reconcile the report before the next run):
//   node apps/extension/scripts/media-native-cases.mjs --case container|http-403 --secrets-dir <lab-secrets>
//     [--browser chrome|edge] [--direction ab|ba] --existing-source-roots N --existing-destination-roots N
//     --acknowledge-a <ids> --acknowledge-b <ids>   (all own media already known on each site, comma separated)
//
// container: DECLARED NATIVE SETUP (not the feature under test) imports one new empty e-flexbox at the end of the
//   destination through document/elements/import and saves it with the real native button. Then the container is
//   selected by a real navigator click, and the WebMaster panel is driven by real clicks only.
// http-403: BROWSER FAULT INJECTION. CDP Fetch on the destination test tab pauses the exact async-upload.php URL once
//   and fulfills a 403 JSON error, so the multipart body never reaches the server. postData/headers/nonce are never
//   read, printed or stored. This is a controlled HTTP boundary on the real path, not a spontaneous server error.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {check,launch,login,newTab,openEditor,pause,publish,visibleFn} from './cdp-lab.mjs';

const args=process.argv.slice(2),arg=(name,otherwise)=>{const i=args.indexOf(name);return i<0?otherwise:args[i+1];};
const app=path.resolve('apps/extension'),build=path.join(app,'.output/chrome-mv3'),secrets=arg('--secrets-dir');
const kase=arg('--case');check(['container','verify-container','http-403'].includes(kase),'CASE');
const markerPath='C:/Users/henri/.codex/worktrees/wm-integration-fase-1/web-master/.local/claude-media-cases/lab-ready.json';
const HISTORICAL_SNAPSHOTS=['20261204T041213797252Z','20261204T044008160392Z'];
const APPROVED_BUILD='3c861b3d35bad404c72d8aa81e13c0da43d9b5e7ad47d56836496d73f27b5eda';
const SOURCE_SHA='d08ea158f14c474163c1128590963fc26c29626b88bf773aee8a17dcbe884b32',ALT='WebMaster PNG de teste';
const ORIGIN={a:'http://127.0.0.1:8086',b:'http://127.0.0.1:8087'},POST={a:52,b:111};

/** The coordinator's new marker is the only authorization for mutations; historical markers are not reused. */
export function markerAllows(marker){
  if(!marker||typeof marker!=='object'||marker.ready!==true||typeof marker.snapshot!=='string'||!/^\d{8}T\d{6,}Z$/.test(marker.snapshot)||HISTORICAL_SNAPSHOTS.includes(marker.snapshot))return false;
  const p=marker.allowedPages;return !!p&&Object.keys(p).sort().join()==='a,b'&&p.a===52&&p.b===111&&marker.ownBaseline?.a?.post===52&&marker.ownBaseline?.b?.post===111;
}
check(secrets&&fs.existsSync(path.join(secrets,'wp-a-admin-password'))&&fs.existsSync(markerPath),'NEW_LAB_MARKER_REQUIRED');
const marker=JSON.parse(fs.readFileSync(markerPath,'utf8'));check(markerAllows(marker),'MARKER_MISMATCH');
/** Review-round marker: ready must be exactly true, new snapshot distinct from lab-ready/historical, optional pages exact. */
export function reviewAllows(review,marker){return !!(review&&typeof review.snapshot==='string'&&/^\d{8}T\d{6,}Z$/.test(review.snapshot)&&review.snapshot!==marker.snapshot&&!HISTORICAL_SNAPSHOTS.includes(review.snapshot)&&review.ready===true&&(review.allowedPages===undefined||(Object.keys(review.allowedPages).sort().join()==='a,b'&&review.allowedPages.a===52&&review.allowedPages.b===111)));}
// Review round (2026-12-04): a NEW review-ready marker authorizes this round; lab-ready remains the original own baseline.
const reviewPath=path.join(path.dirname(markerPath),'review-ready.json');check(fs.existsSync(reviewPath),'REVIEW_MARKER_REQUIRED');
const review=JSON.parse(fs.readFileSync(reviewPath,'utf8'));
check(reviewAllows(review,marker),'REVIEW_MARKER_MISMATCH');
check(fs.readFileSync(path.join(app,'src/media/feature.ts'),'utf8').includes('MEDIA_TRANSPORT_ENABLED = true'),'ENABLED_BUILD_REQUIRED');

const direction=arg('--direction','ab');check(['ab','ba'].includes(direction),'DIRECTION');
const srcSite=direction==='ab'?'a':'b',dstSite=direction==='ab'?'b':'a',browser=arg('--browser','chrome');check(['chrome','edge'].includes(browser),'BROWSER');
const dir=path.join(app,'test-results',`media-case-${kase}-${browser}-${direction}-${Date.now()}`);fs.mkdirSync(dir,{recursive:true});
const report={checkedAt:new Date().toISOString(),case:kase,browser,direction,snapshot:marker.snapshot,reviewSnapshot:review.snapshot,steps:[],checks:{},findings:{},data:{},
  declaredNativeSetup:kase==='container'?'document/elements/import of one empty e-flexbox at destination end, saved by real native button; distinct from the panel insertion under test':null,
  faultInjection:kase==='http-403'?'CDP Fetch fulfill HTTP 403 JSON for the exact async-upload.php URL of the destination test tab, once; request never sent to server':null,
  source:{site:srcSite,origin:ORIGIN[srcSite],post:POST[srcSite],attachment:Number(arg('--source-attachment',direction==='ab'?'53':'114'))},
  destination:{site:dstSite,origin:ORIGIN[dstSite],post:POST[dstSite]}};
const save=()=>fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
const step=t=>{report.steps.push(t);console.log(t);save();};
const hash=b=>createHash('sha256').update(b).digest('hex');
const buildHash=createHash('sha256');report.buildFiles={};
(function walk(d){for(const name of fs.readdirSync(d).sort()){const f=path.join(d,name);if(fs.statSync(f).isDirectory())walk(f);else{const rel=path.relative(build,f).split(path.sep).join('/'),buf=fs.readFileSync(f);report.buildFiles[rel]=hash(buf);buildHash.update(rel).update(buf);}}})(build);
report.harnessSha256=hash(fs.readFileSync(new URL(import.meta.url)));report.buildSha256=buildHash.digest('hex');report.findings.buildEqualsApprovedJourneyBuild=report.buildSha256===APPROVED_BUILD;
report.manifest=JSON.parse(fs.readFileSync(path.join(build,'manifest.json'),'utf8'));

// Read-only WP-CLI/filesystem observation of own data. Only IDs, titles, file names and hashes leave the containers.
const docker='C:/Program Files/Docker/Docker/resources/bin/docker.exe',compose=['compose','-p','webmaster-poc','-f','C:/Users/henri/.codex/worktrees/c03b/web-master/infra/poc/compose.yaml'];
const wp=(site,cli)=>execFileSync(docker,[...compose,'run','--rm','--no-deps','cli-'+site,...cli],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore'],maxBuffer:8<<20});
function observe(site){
  const all=JSON.parse(wp(site,['post','list','--post_type=attachment','--post_status=any,trash,auto-draft','--fields=ID,post_title,post_parent','--format=json']));
  const own=all.filter(p=>p.post_title.startsWith('webmaster-media-')||(site==='a'&&p.ID===53));
  const files=execFileSync(docker,[...compose,'exec','-T','wp-'+site,'find','/var/www/html/wp-content/uploads','-type','f','-name','webmaster-media-*'],{encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/).filter(Boolean).map(f=>f.replace('/var/www/html/wp-content/uploads/','')).sort();
  const post=POST[site];
  return{allAttachmentIds:all.map(p=>p.ID).sort((x,y)=>x-y),own,files,
    elementorDataSha256:hash(wp(site,['post','meta','get',String(post),'_elementor_data'])),
    postModifiedGmt:wp(site,['post','get',String(post),'--field=post_modified_gmt']).trim(),
    revisionIds:wp(site,['post','list','--post_type=revision','--post_parent='+post,'--post_status=inherit','--format=ids']).trim().split(/\s+/).filter(Boolean).map(Number).sort((x,y)=>x-y)};
}
function reconcileBoth(label){const out={a:observe('a'),b:observe('b')};report.data[label]=out;save();return out;}
const before=reconcileBoth('reconciledBefore');
for(const site of ['a','b']){
  const ack=String(arg('--acknowledge-'+site,'')).split(',').filter(Boolean).map(Number).sort((x,y)=>x-y);
  const own=before[site].own.map(p=>p.ID).sort((x,y)=>x-y);
  check(isDeepStrictEqual(own,ack),'PREVIOUS_MEDIA_REQUIRES_RECONCILIATION_'+site.toUpperCase());
  check(before[site].files.every(f=>before[site].own.some(p=>f.endsWith('/'+p.post_title+'.png')||(site==='a'&&p.ID===53&&f.endsWith('/webmaster-media-own.png')))),'UNRECONCILED_FILE_'+site.toUpperCase());
}
// Coordinator baseline must be intact; any extra own media must be explicitly acknowledged (created by this front).
for(const site of ['a','b'])check(marker.ownBaseline[site].ownMedia.every(m=>before[site].own.some(p=>p.ID===m.id)),'MARKER_MEDIA_MISSING_'+site.toUpperCase());
if(review.ownPreexisting)for(const site of ['a','b'])check(isDeepStrictEqual(before[site].own.map(p=>p.ID).sort((x,y)=>x-y),[...review.ownPreexisting[site].ownMediaIds].sort((x,y)=>x-y)),'MEDIA_DIFFERS_FROM_REVIEW_MARKER_'+site.toUpperCase());
report.findings.ownMediaBeyondMarker={a:before.a.own.map(p=>p.ID).filter(id=>!marker.ownBaseline.a.ownMedia.some(m=>m.id===id)),b:before.b.own.map(p=>p.ID).filter(id=>!marker.ownBaseline.b.ownMedia.some(m=>m.id===id))};
report.findings.acknowledgedMedia={a:before.a.own.map(p=>p.ID),b:before.b.own.map(p=>p.ID)};

const sourceMeta=await fetch(report.source.origin+'/index.php?rest_route=/wp/v2/media/'+report.source.attachment,{redirect:'error'}).then(r=>r.json());
const sourceBytes=Buffer.from(await fetch(sourceMeta.source_url,{redirect:'error'}).then(r=>r.arrayBuffer()));
check(hash(sourceBytes)===SOURCE_SHA&&sourceBytes.length===1791,'SOURCE_BYTES_CHANGED');

const {cdp,close}=await launch(browser,path.join(dir,'profile'));let stage='launch';
const host=`document.querySelector('webmaster-panel')`,root=`${host}?.shadowRoot`,btn=t=>`[...(${root}?.querySelectorAll('button')??[])].find(b=>b.textContent===${JSON.stringify(t)})`,status=`(${root}?.querySelector('#wm-media-status')?.textContent??'')`;
const roots=`elementor.elements.models.map(m=>String(m.get('id')))`,tree=id=>`elementor.getContainer(${JSON.stringify(id)}).model.toJSON({remove:['defaultEditSettings','editSettings']})`,docJson=`JSON.stringify(elementor.elements.toJSON())`;
// Normalizes only local element/style IDs (and the attachment ID when requested); everything else must match.
const semantic=(t,{attachment}={})=>{let seq=0;const walk=e=>{const styleMap=new Map(Object.keys(e.styles??{}).map((key,i)=>[key,'local'+i]));const settings=structuredClone(e.settings??{});if(settings.classes?.value)settings.classes.value=settings.classes.value.map(v=>styleMap.get(v)??v);if(attachment&&settings.image?.value?.src?.value?.id)settings.image.value.src.value.id.value='attachment';return{...e,id:'element'+seq++,settings,styles:Object.fromEntries(Object.entries(e.styles??{}).map(([id,value])=>[styleMap.get(id),{...value,id:styleMap.get(id)}])),elements:(e.elements??[]).map(walk)};};return walk(t);};
// Editor of Free+PRO Elements loads style variants with custom_css:null where the Free editor omits the key; the persisted
// _elementor_data of both is equal. Only null is treated as absent; any non-null custom_css still fails the comparison.
const nullCss=t=>{const c=structuredClone(t);for(const e of flat(c))for(const st of Object.values(e.styles??{}))for(const v of st.variants??[])if(v.custom_css===null)delete v.custom_css;return c;};
const flat=t=>[t,...(t.elements??[]).flatMap(flat)],ids=t=>flat(t).map(e=>e.id),styles=t=>flat(t).flatMap(e=>Object.keys(e.styles??{}));
const shell=t=>{const {elements,...rest}=t;return rest;};
const diffs=(a,b)=>{const out=[];const d=(x,y,p)=>{if(isDeepStrictEqual(x,y))return;if(!x||!y||typeof x!=='object'||typeof y!=='object'){if(out.length<16)out.push({path:p,before:x,after:y});return;}for(const k of new Set([...Object.keys(x),...Object.keys(y)]))d(x[k],y[k],p+'.'+k);};d(a,b,'root');return out;};
async function use(t){await cdp.send('Target.activateTarget',{targetId:t.targetId});await cdp.send('Page.bringToFront',{},t.sessionId);}
async function panel(tab,origin,ext){await use(tab);if(await cdp.read(`!!${host}`,tab.sessionId))return;const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false}]});const t=targetInfos.find(t=>t.type==='tab'&&t.url.startsWith(origin+'/'));check(t,'LAB_TAB');await cdp.send('Extensions.triggerAction',{id:ext,targetId:t.targetId});await cdp.until(`!!${root}?.querySelector('.wm-panel')`,tab.sessionId,'PANEL');}
async function closePanel(tab){if(await cdp.read(`!!${host}`,tab.sessionId))await cdp.click(btn('Fechar'),tab.sessionId,'CLOSE_PANEL');}
async function reveal(tab,label){for(let i=0;i<40;i++){const p=await cdp.read(`(()=>{const e=${btn(label)},body=${root}?.querySelector('.wm-body');if(!e||!body)return null;const r=e.getBoundingClientRect(),a=body.getBoundingClientRect();return{ok:r.top>=a.top&&r.bottom<=a.bottom,x:a.left+a.width/2,y:a.top+a.height/2,d:r.bottom>a.bottom?160:-160}})()`,tab.sessionId);check(p,'PANEL_BUTTON');if(p.ok)return;await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:p.x,y:p.y,deltaX:0,deltaY:p.d},tab.sessionId);await pause(60);}throw Error('PANEL_SCROLL');}
async function clickStatus(tab,label,{double=false,allowSame=false}={}){await reveal(tab,label);const prior=await cdp.read(status,tab.sessionId);await cdp.click(btn(label),tab.sessionId,'CLICK_'+label,double?2:1);if(allowSame){await pause(2500);await cdp.until(`!(${root}?.querySelector('.wm-media')?.getAttribute('aria-busy')==='true')`,tab.sessionId,'STATUS_'+label,40000);return cdp.read(status,tab.sessionId);}await cdp.until(`${status}!==${JSON.stringify(prior)}&&!(${root}?.querySelector('.wm-media')?.getAttribute('aria-busy')==='true')`,tab.sessionId,'STATUS_'+label,40000);return cdp.read(status,tab.sessionId);}
async function click(tab,label,expected,opts){const text=await clickStatus(tab,label,opts);check(text.startsWith(expected),'REFUSED_'+label+':'+text.slice(0,160));return text;}
async function select(tab,id){await use(tab);await closePanel(tab);const item=`document.querySelector('#elementor-navigator [data-id=${JSON.stringify(id)}] > .elementor-navigator__item .elementor-navigator__element__title')`;if(!(await cdp.read(`!!(${item})&&(${visibleFn})(${item})`,tab.sessionId))){await cdp.key(tab.sessionId,'i','KeyI',73,2);await pause(500);}await cdp.until(`!!(${item})&&(${visibleFn})(${item})`,tab.sessionId,'NAVIGATOR_ITEM');await cdp.click(item,tab.sessionId,'SELECT_NATIVE_CONTAINER');await cdp.until(`elementor.selection.getElements().length===1&&elementor.selection.getElements()[0].id===${JSON.stringify(id)}`,tab.sessionId,'NATIVE_SELECTION');}
const measure=id=>`(()=>{const p=document.querySelector('#elementor-preview-iframe').contentDocument;const e=p.querySelector('[data-id="'+${JSON.stringify(id)}+'"]');if(!e)return null;const s=e.ownerDocument.defaultView.getComputedStyle(e);return{display:s.display,direction:s.flexDirection,gap:s.gap,padding:s.padding,background:s.backgroundColor}})()`;
async function readback(tab,attachmentId){
  const m=await cdp.read(`(async()=>{const a=wp.media.attachment(${attachmentId});await a.fetch();return{url:a.get('url'),width:a.get('width'),height:a.get('height'),alt:a.get('alt')}})()`,tab.sessionId);
  const bytes=Buffer.from(await fetch(m.url,{redirect:'error',credentials:'omit'}).then(r=>r.arrayBuffer()));
  report.destination.attachment=attachmentId;report.destination.url=m.url;report.destination.sha256=hash(bytes);
  return{bytesEqual:bytes.equals(sourceBytes),alt:m.alt===ALT,dimensions:m.width===32&&m.height===32,local:m.url.startsWith(report.destination.origin+'/wp-content/uploads/')};
}
async function anonymousFrontend(ext,containerId,items){
  await cdp.send('Extensions.uninstall',{id:ext});
  const ctx=(await cdp.send('Target.createBrowserContext')).browserContextId,targetId=(await cdp.send('Target.createTarget',{url:'about:blank',browserContextId:ctx})).targetId,s=(await cdp.send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  await cdp.send('Page.enable',{},s);await cdp.send('Runtime.enable',{},s);await cdp.send('Network.enable',{},s);await cdp.send('Network.setBlockedURLs',{urls:[report.source.origin+'/*']},s);
  await cdp.send('Page.navigate',{url:report.destination.origin+'/?page_id='+report.destination.post},s);
  report.findings.frontendNesting={};
  for(const {rootId,url} of items){
    const img=`[...document.images].find(i=>i.src===${JSON.stringify(url)})`;
    await cdp.until(`document.readyState==='complete'&&!!(${img})&&${img}.complete&&${img}.naturalWidth===32&&${img}.naturalHeight===32&&${img}.alt===${JSON.stringify(ALT)}`,s,'FRONTEND_IMAGE');
    const n=await cdp.read(`(()=>{const i=${img},c=document.querySelectorAll('[data-id=${JSON.stringify(containerId)}]'),r=document.querySelectorAll('[data-id=${JSON.stringify(rootId)}]');return{imagesWithUrl:[...document.images].filter(x=>x.src===${JSON.stringify(url)}).length,containerElements:c.length,rootElements:r.length,insideContainer:!!i.closest('[data-id=${JSON.stringify(containerId)}]'),insideInsertedRoot:!!i.closest('[data-id=${JSON.stringify(rootId)}]'),rootInsideContainer:r.length===1&&c.length===1&&c[0]!==r[0]&&c[0].contains(r[0])}})()`,s);
    report.findings.frontendNesting[rootId]=n;
    report.checks['frontendImageNestedInContainer_'+rootId]=n.imagesWithUrl===1&&n.containerElements===1&&n.rootElements===1&&n.insideContainer&&n.insideInsertedRoot&&n.rootInsideContainer;
  }
  report.checks.anonymousFrontendWithoutExtensionSourceBlocked=true;
  report.checks.frontendNoLoggedInClass=await cdp.read(`!document.body.classList.contains('logged-in')&&!document.querySelector('#wpadminbar')`,s);
}

const booleanChecks=()=>Object.values(report.checks).every(v=>typeof v==='boolean');
try{
  report.browserVersion=(await cdp.send('Browser.getVersion')).product;
  const {id:ext}=await cdp.send('Extensions.loadUnpacked',{path:build});const a=await newTab(cdp),b=await newTab(cdp);
  const src=srcSite==='a'?a:b,dst=srcSite==='a'?b:a;
  stage='login';await login(cdp,src.sessionId,report.source.origin,secrets,srcSite);await login(cdp,dst.sessionId,report.destination.origin,secrets,dstSite);
  await openEditor(cdp,src.sessionId,report.source.origin,report.source.post);await openEditor(cdp,dst.sessionId,report.destination.origin,report.destination.post);step('editors-ready');
  const beforeSrc=await cdp.read(docJson,src.sessionId),sourceRoots=await cdp.read(roots,src.sessionId);
  check(sourceRoots.length===Number(arg('--existing-source-roots'))&&isDeepStrictEqual(sourceRoots,marker.ownBaseline[srcSite].rootIds),'SOURCE_BASELINE_CHANGED');
  for(const id of sourceRoots){const t=await cdp.read(tree(id),src.sessionId);check(flat(t).filter(e=>e.widgetType==='e-image').length===1,'SOURCE_ROOT_NOT_CAPTURABLE_'+id);}
  const srcTree=await cdp.read(tree(sourceRoots[0]),src.sessionId);
  check(flat(srcTree).find(e=>e.widgetType==='e-image').settings.image.value.src.value.id.value===report.source.attachment,'SOURCE_NOT_OWN_IMAGE');
  const knownOwnRoots=String(arg('--known-own-roots','')).split(',').filter(Boolean),reuse=arg('--setup-container');check(!reuse||knownOwnRoots.at(-1)===reuse,'SETUP_CONTAINER_MUST_BE_LAST_KNOWN_ROOT');
  const currentIds=await cdp.read(roots,dst.sessionId);check(currentIds.length===Number(arg('--existing-destination-roots'))&&isDeepStrictEqual(currentIds,[...marker.ownBaseline[dstSite].rootIds,...knownOwnRoots]),'DESTINATION_BASELINE_CHANGED');
  if(review.ownPreexisting)check(isDeepStrictEqual(currentIds,review.ownPreexisting[dstSite].rootIds),'ROOTS_DIFFER_FROM_REVIEW_MARKER');
  const baseIds=reuse?currentIds.slice(0,-1):currentIds,baseTrees=(await cdp.read('elementor.elements.toJSON()',dst.sessionId)).slice(0,baseIds.length);report.data.preexistingDestinationIds=baseIds;report.data.knownOwnRoots=knownOwnRoots;

  if(kase==='verify-container'){
    stage='verify-saved';const containerId=arg('--setup-container'),pairs=String(arg('--inserted-pairs','')).split(',').filter(Boolean).map(p=>{const [rootId,att]=p.split(':');return{rootId,attachmentId:Number(att)};});
    check(containerId&&knownOwnRoots.includes(containerId)&&pairs.length>0&&pairs.every(p=>/^[a-z0-9]{7}$/.test(p.rootId)&&p.attachmentId>0),'VERIFY_ARGS');
    report.data.setupContainerId=containerId;report.data.readOnly=true;report.data.insertedPairs=pairs;report.data.readbacks={};
    const cReopen=await cdp.read(tree(containerId),dst.sessionId);
    report.checks.reopenedPreexistingUnchanged=isDeepStrictEqual(currentIds,[...marker.ownBaseline[dstSite].rootIds,...knownOwnRoots]);
    report.checks.reopenedContainerChildrenExact=cReopen.elType==='e-flexbox'&&isDeepStrictEqual(cReopen.elements.map(e=>e.id),pairs.map(p=>p.rootId));
    const items=[];
    for(const [i,p] of pairs.entries()){
      const child=cReopen.elements[i];check(child,'VERIFY_CHILD_MISSING');
      report.checks['childReferencesAttachment_'+p.rootId]=flat(child).filter(e=>e.widgetType==='e-image').map(e=>e.settings.image.value.src.value.id.value).join()===String(p.attachmentId);
      report.checks['childEqualsPersistedSource_'+p.rootId]=isDeepStrictEqual(nullCss(semantic(child,{attachment:true})),nullCss(semantic(srcTree,{attachment:true})));
      report.checks['childIdsIndependent_'+p.rootId]=!ids(srcTree).some(id=>ids(child).includes(id))&&!styles(srcTree).some(id=>styles(child).includes(id));
      const rb=await readback(dst,p.attachmentId);report.data.readbacks[p.rootId]={attachmentId:p.attachmentId,url:report.destination.url,sha256:report.destination.sha256,...rb};
      report.checks['readback_'+p.rootId]=Object.values(rb).every(Boolean);items.push({rootId:p.rootId,url:report.destination.url});
    }
    const all=await cdp.read('elementor.elements.toJSON()',dst.sessionId),allIds=all.flatMap(ids),allStyles=all.flatMap(styles);report.checks.reopenedDocumentIdsUnique=new Set(allIds).size===allIds.length&&new Set(allStyles).size===allStyles.length;
    report.checks.editorNotDirty=await cdp.read('!elementor.documents.getCurrent().editor.isChanged',dst.sessionId);
    report.checks.sourceUnchanged=await cdp.read(docJson,src.sessionId)===beforeSrc;
    check(Object.values(report.checks).every(Boolean),'REOPEN_MISMATCH');step('fresh-reopen-verified-read-only');
    stage='frontend';await anonymousFrontend(ext,containerId,items);
    check(booleanChecks()&&Object.values(report.checks).every(Boolean),'FINAL_CHECK_FALSE');report.ok=true;step('frontend-independent-passed');
  } else if(kase==='container'){
    let containerId,setupIds,containerBefore;
    if(reuse){
      // Reuse the empty own container already created and saved by an earlier declared setup of this front.
      stage='reuse-declared-setup';containerId=reuse;setupIds=currentIds;containerBefore=await cdp.read(tree(containerId),dst.sessionId);
      check(containerBefore.elType==='e-flexbox'&&containerBefore.elements.length<=4,'SETUP_CONTAINER_UNEXPECTED');report.data.setupContainerId=containerId;report.data.setupReused=true;report.data.setupContainer=containerBefore;step('declared-native-setup-reused');
    } else {
    // ---- Declared native setup: one new empty own container, saved natively, before any panel action. ----
    stage='declared-native-setup';
    const setupOut=await cdp.read(`(async()=>{const doc=elementor.documents.getCurrent();const n=doc.container.model.get('elements').length;
      const r=await Promise.resolve($e.run('document/elements/import',{container:doc.container,model:new Backbone.Model({title:'WebMaster native setup'}),data:{content:[{id:'wmsetup0',elType:'e-flexbox',isInner:false,settings:{},styles:{},elements:[]}]},options:{at:n,clone:true,edit:false}}));
      return{returned:(Array.isArray(r)?r:[r]).map(c=>c?.id).filter(Boolean)}})()`,dst.sessionId);
    setupIds=await cdp.read(roots,dst.sessionId);check(setupIds.length===baseIds.length+1&&baseIds.every((id,i)=>setupIds[i]===id),'SETUP_IMPORT_UNEXPECTED');
    containerId=setupIds.at(-1);report.data.setupContainerId=containerId;report.findings.setupReturned=setupOut.returned;
    const c=await cdp.read(tree(containerId),dst.sessionId);check(c.elType==='e-flexbox'&&c.elements.length===0,'SETUP_CONTAINER_SHAPE');
    await publish(cdp,dst.sessionId);await openEditor(cdp,dst.sessionId,report.destination.origin,report.destination.post);
    check(isDeepStrictEqual(await cdp.read(roots,dst.sessionId),setupIds),'SETUP_NOT_PERSISTED');
    containerBefore=await cdp.read(tree(containerId),dst.sessionId);check(containerBefore.elType==='e-flexbox'&&containerBefore.elements.length===0,'SETUP_CONTAINER_REOPEN');
    report.checks.setupPreservedPreexisting=JSON.stringify((await cdp.read('elementor.elements.toJSON()',dst.sessionId)).slice(0,baseIds.length))===JSON.stringify(baseTrees);
    check(report.checks.setupPreservedPreexisting,'SETUP_CHANGED_PREEXISTING');
    report.data.setupContainer=containerBefore;step('declared-native-setup-saved-and-reopened');
    }
    const pre=containerBefore.elements.length,siblingsBefore=JSON.stringify(containerBefore.elements);report.data.containerChildrenBefore=containerBefore.elements.map(e=>e.id);
    const beforeDst=await cdp.read(docJson,dst.sessionId),treesBefore=await cdp.read('elementor.elements.toJSON()',dst.sessionId);

    // ---- Feature under test: real navigator click selects the container; real panel clicks capture/prepare/transport. ----
    stage='capture';await select(src,sourceRoots[0]);await panel(src,report.source.origin,ext);report.data.capture=await click(src,'Capturar com imagem','Captura de imagem pronta');step('panel-capture-passed');
    stage='select-container';await use(dst);await select(dst,containerId);step('container-selected-by-real-navigator-click');
    stage='prepare';await panel(dst,report.destination.origin,ext);report.data.prepare=await click(dst,'Preparar destino da imagem','Destino de imagem preparado');
    report.checks.prepareShowsContainerId=report.data.prepare.includes(`contêiner ${containerId}.`);check(report.checks.prepareShowsContainerId,'PREPARE_TARGET_NOT_CONTAINER');step('panel-prepare-container-passed');
    stage='transport';report.data.transport=await click(dst,'Transportar imagem','Imagem transportada',{double:true});step('panel-transport-confirmed');

    const afterIds=await cdp.read(roots,dst.sessionId),after=await cdp.read('elementor.elements.toJSON()',dst.sessionId);
    report.checks.rootListUnchanged=isDeepStrictEqual(afterIds,setupIds);
    report.checks.preexistingRootsUnchanged=JSON.stringify(after.slice(0,baseIds.length))===JSON.stringify(baseTrees);
    const cAfter=await cdp.read(tree(containerId),dst.sessionId);
    report.checks.containerOwnPropertiesUnchanged=isDeepStrictEqual(shell(cAfter),shell(containerBefore));
    report.checks.containerHasExactlyOneNewChild=cAfter.elements.length===pre+1;report.checks.containerSiblingsUnchanged=JSON.stringify(cAfter.elements.slice(0,pre))===siblingsBefore;
    const inserted=cAfter.elements.at(-1);report.data.insertedRootId=inserted?.id;
    report.checks.statusNamesInsertedRoot=report.data.transport.includes(`raiz ${inserted?.id},`);
    report.checks.noExtraWrapper=inserted?.elType===srcTree.elType&&flat(inserted).length===flat(srcTree).length;
    const kinds=t=>flat(t).map(e=>e.elType+':'+(e.widgetType??''));report.checks.sameElementSequenceAsSource=isDeepStrictEqual(kinds(inserted),kinds(srcTree));
    const semEq=isDeepStrictEqual(semantic(inserted,{attachment:true}),semantic(srcTree,{attachment:true}));report.findings.insertedSemanticallyEqualsSource=semEq;if(!semEq)report.findings.insertedDifferences=diffs(semantic(srcTree,{attachment:true}),semantic(inserted,{attachment:true}));
    const img=flat(inserted).find(e=>e.widgetType==='e-image'),attachmentId=img.settings.image.value.src.value.id.value;
    report.checks.attachmentNew=attachmentId!==report.source.attachment&&!before[dstSite].allAttachmentIds.includes(attachmentId);
    report.checks.elementIdsIndependent=!ids(srcTree).some(id=>ids(inserted).includes(id));report.checks.styleIdsIndependent=!styles(srcTree).some(id=>styles(inserted).includes(id));
    const allIds=after.flatMap(ids),allStyles=after.flatMap(styles);report.checks.documentIdsUnique=new Set(allIds).size===allIds.length&&new Set(allStyles).size===allStyles.length;
    report.checks.sourceUnchanged=await cdp.read(docJson,src.sessionId)===beforeSrc;
    Object.assign(report.checks,await readback(dst,attachmentId));check(Object.values(report.checks).every(Boolean),'READBACK_MISMATCH');
    report.data.sourceVisual=await cdp.read(measure(sourceRoots[0]),src.sessionId);
    await cdp.until(`JSON.stringify(${measure(inserted.id)})===${JSON.stringify(JSON.stringify(report.data.sourceVisual))}`,dst.sessionId,'LOCAL_STYLE_TRANSITION_DID_NOT_SETTLE',8000);
    report.data.destinationVisual=await cdp.read(measure(inserted.id),dst.sessionId);report.checks.localStylesRendered=report.data.destinationVisual?.padding==='24px';
    check(report.checks.localStylesRendered,'LOCAL_STYLES_NOT_RENDERED');step('container-insert-readback-passed');

    stage='native-undo-redo';await closePanel(dst);
    const neutral=`([...document.querySelectorAll('#elementor-navigator *')].find(e=>e.children.length===0&&e.textContent.trim()==='Structure'&&(${visibleFn})(e))||document.querySelector('#elementor-panel-header-title'))`;
    await cdp.click(neutral,dst.sessionId,'HISTORY_NEUTRAL');await cdp.key(dst.sessionId,'z','KeyZ',90,2);
    await cdp.until(`elementor.getContainer(${JSON.stringify(containerId)})?.model.get('elements').length===${pre}`,dst.sessionId,'UNDO_CHILD');
    report.checks.undoRestoresExactPreInsertDocument=await cdp.read(docJson,dst.sessionId)===beforeDst;
    const remaining=await fetch(report.destination.url,{redirect:'error',credentials:'omit'});report.checks.undoKeepsAttachment=remaining.ok&&hash(Buffer.from(await remaining.arrayBuffer()))===SOURCE_SHA;
    await cdp.click(neutral,dst.sessionId,'REDO_NEUTRAL');await cdp.key(dst.sessionId,'z','KeyZ',90,10);
    await cdp.until(`elementor.getContainer(${JSON.stringify(containerId)})?.model.get('elements').length===${pre+1}`,dst.sessionId,'REDO_CHILD');
    const redone=await cdp.read('elementor.elements.toJSON()',dst.sessionId),cRedo=await cdp.read(tree(containerId),dst.sessionId);
    report.checks.redoRootListUnchanged=isDeepStrictEqual(await cdp.read(roots,dst.sessionId),setupIds);
    report.checks.redoContainerPreserved=isDeepStrictEqual(shell(cRedo),shell(containerBefore))&&cRedo.elements.length===pre+1&&JSON.stringify(cRedo.elements.slice(0,pre))===siblingsBefore;
    report.checks.redoContentEqual=isDeepStrictEqual(semantic(cRedo.elements.at(-1)),semantic(inserted));
    report.findings.redoLiteralEqual=isDeepStrictEqual(cRedo.elements.at(-1),inserted);if(!report.findings.redoLiteralEqual)report.findings.redoDifferences=diffs(inserted,cRedo.elements.at(-1));
    report.checks.redoKeepsAttachmentReference=flat(cRedo.elements.at(-1)).find(e=>e.widgetType==='e-image')?.settings.image.value.src.value.id.value===attachmentId;
    report.checks.redoPreexistingUnchanged=JSON.stringify(redone.slice(0,baseIds.length))===JSON.stringify(treesBefore.slice(0,baseIds.length));
    const rIds=redone.flatMap(ids),rStyles=redone.flatMap(styles);report.checks.redoIdsUnique=new Set(rIds).size===rIds.length&&new Set(rStyles).size===rStyles.length;
    check(Object.values(report.checks).every(Boolean),'HISTORY_DIVERGENCE');step('native-history-passed');

    stage='save-reopen';await publish(cdp,dst.sessionId);await openEditor(cdp,dst.sessionId,report.destination.origin,report.destination.post);
    report.checks.reopenedRoots=isDeepStrictEqual(await cdp.read(roots,dst.sessionId),setupIds);
    const cReopen=await cdp.read(tree(containerId),dst.sessionId);
    report.checks.reopenedContainerChild=cReopen.elements.length===pre+1&&flat(cReopen.elements.at(-1)).find(e=>e.widgetType==='e-image')?.settings.image.value.src.value.id.value===attachmentId&&isDeepStrictEqual(nullCss(semantic(cReopen.elements.at(-1),{attachment:true})),nullCss(semantic(srcTree,{attachment:true})));
    report.checks.reopenedSiblingsUnchanged=isDeepStrictEqual(cReopen.elements.slice(0,pre).map(e=>nullCss(semantic(e))),containerBefore.elements.map(e=>nullCss(semantic(e))));
    report.findings.reopenedEqualsInMemoryRedo=isDeepStrictEqual(semantic(cReopen.elements.at(-1)),semantic(cRedo.elements.at(-1)));if(!report.findings.reopenedEqualsInMemoryRedo)report.findings.memoryToPersistedDifferences=diffs(semantic(cRedo.elements.at(-1)),semantic(cReopen.elements.at(-1)));
    report.checks.reopenedPreexistingUnchanged=JSON.stringify((await cdp.read('elementor.elements.toJSON()',dst.sessionId)).slice(0,baseIds.length))===JSON.stringify(baseTrees);
    check(Object.values(report.checks).every(Boolean),'REOPEN_MISMATCH');step('save-and-reopen-passed');
    stage='frontend';await anonymousFrontend(ext,containerId,[{rootId:cReopen.elements.at(-1).id,url:report.destination.url}]);
    check(booleanChecks()&&Object.values(report.checks).every(Boolean),'FINAL_CHECK_FALSE');report.ok=true;step('frontend-independent-passed');
  } else {
    // ---- HTTP 403 fault injection at the browser boundary, one operation, document-end target. ----
    const uploadUrl=report.destination.origin+'/wp-admin/async-upload.php',beforeDst=await cdp.read(docJson,dst.sessionId);
    report.checks.noSelectionBeforePrepare=await cdp.read('elementor.selection.getElements().length===0',dst.sessionId);
    stage='capture';await select(src,sourceRoots[0]);await panel(src,report.source.origin,ext);report.data.capture=await click(src,'Capturar com imagem','Captura de imagem pronta');step('panel-capture-passed');
    stage='prepare';await panel(dst,report.destination.origin,ext);report.data.prepare=await click(dst,'Preparar destino da imagem','Destino de imagem preparado: fim do documento');step('panel-prepare-document-passed');
    const fault={paused:0,fulfilled403:0,blockedExtra:0,unexpected:0,events:[]};report.data.fault=fault;
    const net={requests:0,responses:[],adminAjaxPostsDuringWindow:0};report.data.uploadNetwork=net;
    const pathOf=u=>{try{return new URL(u).pathname;}catch{return '';}};
    cdp.on(m=>{
      if(m.sessionId!==dst.sessionId)return;
      // Only URL path and method are read; request headers and postData are never read or stored.
      if(m.method==='Network.requestWillBeSent'&&pathOf(m.params.request.url)==='/wp-admin/async-upload.php')net.requests++;
      if(m.method==='Network.requestWillBeSent'&&pathOf(m.params.request.url)==='/wp-admin/admin-ajax.php'&&m.params.request.method==='POST')net.adminAjaxPostsDuringWindow++;
      if(m.method==='Network.responseReceived'&&pathOf(m.params.response.url)==='/wp-admin/async-upload.php')net.responses.push(m.params.response.status);
      if(m.method!=='Fetch.requestPaused')return;
      // Only the URL and method are inspected; request headers and postData are never read or stored.
      const {requestId,request}=m.params,exact=request.url===uploadUrl&&request.method==='POST';fault.paused++;
      if(exact&&fault.fulfilled403===0){fault.fulfilled403++;fault.events.push({at:Date.now(),path:'/wp-admin/async-upload.php',method:'POST',action:'fulfill-403'});
        cdp.send('Fetch.fulfillRequest',{requestId,responseCode:403,responseHeaders:[{name:'Content-Type',value:'application/json; charset=UTF-8'}],body:Buffer.from(JSON.stringify({success:false,data:{message:'WebMaster browser fault injection 403',filename:null}})).toString('base64')},dst.sessionId).catch(()=>{fault.unexpected++;});}
      else{exact?fault.blockedExtra++:fault.unexpected++;fault.events.push({at:Date.now(),path:exact?'/wp-admin/async-upload.php':'variant',method:request.method==='POST'?'POST':'other',action:'blocked'});cdp.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'},dst.sessionId).catch(()=>{});}
    });
    await cdp.send('Network.enable',{},dst.sessionId);
    // Fail closed: every variation of the endpoint pauses; only the exact local POST is fulfilled, all others fail in the browser.
    await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/wp-admin/async-upload.php*',requestStage:'Request'}]},dst.sessionId);step('fault-injection-armed');
    stage='transport-with-403';report.data.transport=await clickStatus(dst,'Transportar imagem',{double:true});step('transport-returned');
    await pause(4000);
    report.checks.oneInterceptedUploadOnly=fault.paused===1&&fault.fulfilled403===1&&fault.blockedExtra===0&&fault.unexpected===0&&net.requests===1&&isDeepStrictEqual(net.responses,[403]);
    report.checks.conservativeRefusal=report.data.transport.startsWith('Recusado:')&&!report.data.transport.includes('transportada');
    report.findings.replyClassifiedUncertain=report.data.transport.includes('Resultado incerto');
    report.findings.replyMentionsAttachment=/Mídia possivelmente criada/.test(report.data.transport);
    report.checks.noElementInserted=await cdp.read(docJson,dst.sessionId)===beforeDst;
    report.checks.editorNotDirty=await cdp.read('!elementor.documents.getCurrent().editor.isChanged',dst.sessionId);
    report.checks.sourceUnchanged=await cdp.read(docJson,src.sessionId)===beforeSrc;
    report.data.wpUploaderErrors=await cdp.read('(wp.Uploader.errors?.length??null)',dst.sessionId);
    step('post-failure-state-observed');
    // Repetition attempts: real click on the (expected disabled) button, synthetic events, and a new real Prepare.
    stage='repeat-attempts';const statusAfter=await cdp.read(status,dst.sessionId);
    report.data.transportDisabledAfterFailure=await cdp.read(`${btn('Transportar imagem')}.disabled`,dst.sessionId);
    await reveal(dst,'Transportar imagem');await cdp.click(btn('Transportar imagem'),dst.sessionId,'REPEAT_REAL_CLICK',2);await pause(1500);
    report.checks.repeatRealClickNoChange=await cdp.read(status,dst.sessionId)===statusAfter;
    await cdp.read(`(()=>{for(const l of ['Transportar imagem','Preparar destino da imagem']){const b=${btn('__L__').replace('"__L__"','l')};b.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));}return true})()`,dst.sessionId);await pause(1500);
    report.checks.syntheticClicksIgnored=await cdp.read(status,dst.sessionId)===statusAfter&&await cdp.read(`${root}.querySelector('.wm-media').getAttribute('aria-busy')`,dst.sessionId)==='false';
    report.data.prepareAfterFailure=await clickStatus(dst,'Preparar destino da imagem',{allowSame:true});
    report.checks.uncertainContextNotReused=report.data.prepareAfterFailure.startsWith('Recusado:');
    report.findings.prepareAfterFailureUncertain=report.data.prepareAfterFailure.includes('Resultado incerto');
    report.data.transportEnabledAfterPrepare=!(await cdp.read(`${btn('Transportar imagem')}.disabled`,dst.sessionId));
    await pause(3000);
    report.checks.noFurtherUploadRequests=fault.paused===1&&fault.fulfilled403===1&&fault.blockedExtra===0&&fault.unexpected===0&&net.requests===1&&isDeepStrictEqual(net.responses,[403]);
    report.findings.adminAjaxPostsDuringWindow=net.adminAjaxPostsDuringWindow; // noise (heartbeat/editor) possible; not evidence of zero internal actions
    report.checks.stillNoElementInserted=await cdp.read(docJson,dst.sessionId)===beforeDst;
    report.checks.stillNotDirty=await cdp.read('!elementor.documents.getCurrent().editor.isChanged',dst.sessionId);
    await cdp.send('Fetch.disable',{},dst.sessionId);step('repeat-attempts-observed');
    check(Object.values(report.checks).every(Boolean),'HTTP_CASE_CHECK_FALSE');report.ok=true;
  }
}catch(e){report.ok=false;report.failure={stage,code:String(e.message).slice(0,200)};console.log(JSON.stringify(report.failure));}
finally{
  try{await close();}catch{}
  try{
    const after=reconcileBoth('reconciledAfter'),b4=report.data.reconciledBefore;
    const newIds=s=>after[s].allAttachmentIds.filter(id=>!b4[s].allAttachmentIds.includes(id));
    report.findings.newAttachments={a:newIds('a'),b:newIds('b')};
    report.findings.newOwnFiles={a:after.a.files.filter(f=>!b4.a.files.includes(f)),b:after.b.files.filter(f=>!b4.b.files.includes(f))};
    report.findings.sourceDataUnchanged=after[srcSite].elementorDataSha256===b4[srcSite].elementorDataSha256&&after[srcSite].postModifiedGmt===b4[srcSite].postModifiedGmt;
    if(kase==='http-403'||kase==='verify-container'){
      report.checks.noNewAttachmentAnySite=!newIds('a').length&&!newIds('b').length;
      report.checks.noNewFileAnySite=!report.findings.newOwnFiles.a.length&&!report.findings.newOwnFiles.b.length;
      report.checks.destinationNotSaved=after[dstSite].elementorDataSha256===b4[dstSite].elementorDataSha256&&after[dstSite].postModifiedGmt===b4[dstSite].postModifiedGmt;
      report.checks.destinationRevisionsAndAutosavesUnchanged=isDeepStrictEqual(after[dstSite].revisionIds,b4[dstSite].revisionIds);
      report.checks.sourceDataUnchanged=report.findings.sourceDataUnchanged;
      if(report.ok)report.ok=Object.values(report.checks).every(Boolean);
    } else if(report.ok){
      report.checks.exactlyOneNewAttachment=isDeepStrictEqual(newIds(dstSite),[report.destination.attachment])&&!newIds(srcSite).length;
      report.checks.exactlyOneNewFileForIt=report.findings.newOwnFiles[dstSite].length===1&&report.destination.url.endsWith('/'+report.findings.newOwnFiles[dstSite][0])&&!report.findings.newOwnFiles[srcSite].length;
      report.checks.sourceDataUnchanged=report.findings.sourceDataUnchanged;report.ok=Object.values(report.checks).every(Boolean);
    }
  }catch{report.findings.reconciliationFailed=true;report.ok=false;}
  save();console.log(JSON.stringify({ok:report.ok,report:path.relative(process.cwd(),path.join(dir,'report.json'))}));
}
if(!report.ok)process.exitCode=1;
