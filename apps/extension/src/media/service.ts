import { assertBoundedJsonValue } from '@webmaster/contracts';
import { randomHex, elementIds, styleIds } from '../native/atomic-subset';
import { inspectTargetInPage, insertTreeInPage } from '../native/page-functions';
import type { NativeSender } from '../native/sender';
import type { ExecuteInMain } from '../native/service';
import { captureMediaInPage, uploadMediaInPage } from './page-functions';
import { sanitizeMediaTree, freshMediaStyles, rewriteMedia, projectMedia, mediaShape, type MediaSelection } from './packet';
import { validatePng, MAX_IMAGE_BYTES } from './png';
import { validateSourceImageUrl } from './url';
import { boundedMedia, mediaRequestSchema, type MediaReply, type MediaMeta, type MediaCode } from './protocol';
import { mediaSender } from './sender';

const TTL=5*60_000;
const fail=(code:MediaCode,detail?:string,attachmentId?:number):MediaReply=>({ok:false,code,...(detail?{detail:detail.slice(0,160)}:{}),...(attachmentId?{attachmentId}:{})});
interface Packet {meta:MediaMeta;selection:MediaSelection;bytes:Uint8Array;alt:string;expires:number;sourceDocument:string}
export interface MediaServiceDeps {extensionId:string;executeInMain:ExecuteInMain;fetch?:typeof fetch;now?:()=>number;timeoutMs?:number}
/** Anonymous bounded asset download only. Redirects, credentials, private/query URLs and non-PNG fail closed. */
export async function fetchValidatedImage(url:string,origin:string,fetcher:typeof fetch=fetch){
 const checked=validateSourceImageUrl(url,origin);if(!checked.ok)throw new Error('url');
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
 try{
  const r=await fetcher(checked.url,{credentials:'omit',redirect:'error',cache:'no-store',signal:abort.signal});
  if(!r.ok||r.redirected||!r.body||r.url!==checked.url)throw new Error('fetch');
  const len=r.headers.get('content-length');if(len&&(!/^\d+$/.test(len)||Number(len)>MAX_IMAGE_BYTES))throw new Error('size');
  const chunks:Uint8Array[]=[];let total=0;const reader=r.body.getReader();
  try{while(true){const v=await reader.read();if(v.done)break;total+=v.value.length;if(total>MAX_IMAGE_BYTES){await reader.cancel();throw new Error('size');}chunks.push(v.value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
  const valid=await validatePng(bytes);if(!valid.ok)throw new Error('png');return valid;
 }finally{clearTimeout(timer);}
}
function attachment(raw:any,origin:string){
 if(!raw||!Number.isSafeInteger(raw.id)||raw.id<1||raw.mime!=='image/png'||!Number.isInteger(raw.width)||!Number.isInteger(raw.height)||raw.width<1||raw.height<1||raw.width>512||raw.height>512||typeof raw.alt!=='string'||raw.alt.length>160||/[<>\u0000-\u001f\u007f-\u009f]/.test(raw.alt)||!validateSourceImageUrl(raw.url,origin).ok)return null;
 return {id:raw.id as number,url:raw.url as string,width:raw.width as number,height:raw.height as number,alt:raw.alt as string};
}
export function createMediaService(deps:MediaServiceDeps){
 let packet:Packet|null=null;const now=deps.now??Date.now;
 const docs=new Map<string,{pending:boolean;uncertain:boolean;done:Map<string,{fingerprint:string;reply:MediaReply}>}>();
 async function execute(who:NonNullable<ReturnType<typeof mediaSender>>,func:any,arg:unknown):Promise<any>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   const out=await Promise.race([deps.executeInMain({tabId:who.tabId,documentId:who.documentId,func,args:[arg]}),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),deps.timeoutMs??25000);})]);
   if(!Array.isArray(out)||out.length!==1||out[0]?.frameId!==0||out[0]?.documentId!==who.documentId)throw new Error('injection');
   assertBoundedJsonValue(out[0].result,{maxBytes:80*1024,maxNodes:5000,maxDepth:48});return out[0].result;
  }finally{clearTimeout(timer);}
 }
 return {async handle(message:unknown,sender:NativeSender):Promise<MediaReply>{
  const who=mediaSender(sender,deps.extensionId);if(!who||!boundedMedia(message))return fail('rejected');
  const parsed=mediaRequestSchema.safeParse(message);if(!parsed.success||parsed.data.postId!==who.postId)return fail('rejected');
  const req=parsed.data,key=`${who.tabId}:${who.documentId}`;let state=docs.get(key);
  if(!state){if(docs.size>=16)return fail('busy');state={pending:false,uncertain:false,done:new Map()};docs.set(key,state);}
  if(state.pending)return fail('busy');if(state.uncertain)return fail('uncertain');
  const fingerprint=JSON.stringify(req.action),replay=state.done.get(req.requestId);if(replay)return replay.fingerprint===fingerprint?replay.reply:fail('rejected');
  if(state.done.size>=32)return fail('busy','O limite de operações deste documento foi atingido.');
  state.pending=true;let writing=false,uploadedId:number|undefined;
  try{
   if(req.action.type==='capture'){
    packet=null;const out=await execute(who,captureMediaInPage,{postId:who.postId});
    if(!out?.ok||out.postId!==who.postId)return fail(out?.code==='selection'?'selection':'unsupported');
    if(typeof out.treeJson!=='string'||new TextEncoder().encode(out.treeJson).length>65536)return fail('unsupported');
    const selected=sanitizeMediaTree(JSON.parse(out.treeJson)),a=attachment(out.attachment,who.origin);if(!selected||!a||selected.attachmentId!==a.id)return fail('unsupported');
    const png=await fetchValidatedImage(a.url,who.origin,deps.fetch);if(png.width!==a.width||png.height!==a.height)return fail('image');
    // Revalidate the current document/selection after network waits without trusting any stored page config.
    const again=await execute(who,captureMediaInPage,{postId:who.postId});if(!again?.ok||again.postId!==who.postId||again.treeJson!==out.treeJson)return fail('selection');
    const meta:MediaMeta={packetId:randomHex(32),sourceOrigin:who.origin,sourcePostId:who.postId,sourceAttachmentId:a.id,width:png.width,height:png.height,bytes:png.bytes.length,sha256:png.sha256,elementCount:selected.elementCount};
    packet={meta,selection:selected,bytes:png.bytes,alt:a.alt,expires:now()+TTL,sourceDocument:who.documentId};return {ok:true,type:'capture',meta};
   }
   const p=packet;if(!p||p.expires<now()){packet=null;return fail('expired');}
   if(req.action.type==='prepare'){
    const out=await execute(who,inspectTargetInPage,{postId:who.postId});if(!out?.ok||out.documentId!==who.postId||!['none','container'].includes(out.selection))return fail('target');
    return {ok:true,type:'prepare',meta:p.meta,target:out.target.kind==='container'?{kind:'container',id:out.target.id}:{kind:'document'}};
   }
   if(req.action.packetId!==p.meta.packetId)return fail('expired');
   if(who.origin===p.meta.sourceOrigin)return fail('rejected','Escolha o outro laboratório como destino.');
   const target=req.action.target;
   const targetCheck=await execute(who,inspectTargetInPage,{postId:who.postId});if(!targetCheck?.ok||targetCheck.documentId!==who.postId)return fail('target');
   // A container prepared earlier must still exist; import revalidates identity after upload as well.
   const validated=await validatePng(p.bytes);if(!validated.ok||validated.sha256!==p.meta.sha256)return fail('image');
   writing=true;
   const base64=btoa(Array.from(validated.bytes,c=>String.fromCharCode(c)).join(''));
   const uploaded=await execute(who,uploadMediaInPage,{postId:who.postId,base64,name:`webmaster-media-${p.meta.sha256.slice(0,16)}-${randomHex(8)}.png`,alt:p.alt,target});
   if(!uploaded?.ok){if(uploaded?.started===false){writing=false;return fail(uploaded.code==='busy'?'busy':'upload');}state.uncertain=true;return fail('uncertain','O upload pode ter criado mídia; confira a biblioteca antes de recarregar.',uploaded?.attachmentId);}
   if(Number.isSafeInteger(uploaded.attachment?.id)&&uploaded.attachment.id>0)uploadedId=uploaded.attachment.id;
   const a=attachment(uploaded.attachment,who.origin);
   if(!a||uploaded.postId!==who.postId||a.alt!==p.alt)return fail('readback','Metadados do upload divergentes.',uploadedId);
   const destination=await fetchValidatedImage(a.url,who.origin,deps.fetch);
   if(destination.sha256!==p.meta.sha256||destination.width!==p.meta.width||destination.height!==p.meta.height)return fail('readback','Bytes da mídia de destino divergentes.',uploadedId);
   const tree=freshMediaStyles(rewriteMedia(p.selection.tree,a.id),randomHex);
   const inserted=await execute(who,insertTreeInPage,{postId:who.postId,target,treeJson:JSON.stringify(tree),maxIds:256});
   const stringIds=(v:unknown,max:number):v is string[]=>Array.isArray(v)&&v.length<=max&&v.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(id));
   if(!inserted?.ok||!stringIds(inserted.idsBefore,256)||!stringIds(inserted.stylesBefore,1024)||!stringIds(inserted.returned,256)||!stringIds(inserted.before,256)||!stringIds(inserted.after,256)||inserted.documentId!==who.postId||!Array.isArray(inserted.before)||!Array.isArray(inserted.after)||inserted.after.length!==inserted.before.length+1||inserted.index!==inserted.before.length||!inserted.before.every((id:string,i:number)=>inserted.after[i]===id))return fail('readback','Importação não conferida; mídia criada permanece na biblioteca.',uploadedId);
   const read=sanitizeMediaTree(JSON.parse(inserted.insertedJson));if(!read||read.attachmentId!==a.id||mediaShape(read.tree)!==mediaShape(p.selection.tree))return fail('readback','Árvore importada divergente.',uploadedId);
   const newIds=elementIds(projectMedia(read.tree)),oldIds=[...elementIds(projectMedia(tree)),...elementIds(projectMedia(p.selection.tree)),...inserted.idsBefore,...inserted.before];const newStyles=styleIds(projectMedia(read.tree)),oldStyles=[...styleIds(projectMedia(tree)),...styleIds(projectMedia(p.selection.tree)),...inserted.stylesBefore];
   if(newIds.some(id=>oldIds.includes(id))||newStyles.some(id=>oldStyles.includes(id))||inserted.returned?.length!==1||inserted.returned[0]!==read.tree.id||inserted.after[inserted.index]!==read.tree.id)return fail('readback','IDs/referências divergentes.',uploadedId);
   const reply:MediaReply={ok:true,type:'insert',meta:p.meta,rootId:read.tree.id,attachmentId:a.id,url:a.url};state.done.set(req.requestId,{fingerprint,reply});writing=false;return reply;
  }catch{return fail(writing?'uncertain':'fetch',writing?'O upload/importação pode ter ocorrido; confira o documento e a biblioteca.':undefined,uploadedId);}
  finally{if(writing)state.uncertain=true;state.pending=false;}
 }};
}
