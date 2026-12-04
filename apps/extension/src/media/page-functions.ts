/** Packaged, one-shot MAIN functions. No listener, arbitrary URL/command or privileged config output. */
export async function captureMediaInPage(input:{postId:number}):Promise<any>{
 try{
  const w=window as any,u=new URL(w.location.href),href=w.location.href;
  if(!['http://127.0.0.1:8086','http://127.0.0.1:8087'].includes(u.origin)||u.pathname!=='/wp-admin/post.php'||u.hash||u.searchParams.getAll('post').length!==1||u.searchParams.getAll('action').length!==1||[...u.searchParams.keys()].some(k=>k!=='post'&&k!=='action')||u.searchParams.get('post')!==String(input.postId)||u.searchParams.get('action')!=='elementor')return {ok:false,code:'rejected'};
  const el=w.elementor,doc=el?.documents?.getCurrent?.();if(!doc||doc.id!==input.postId||!doc.container||!w.wp?.media?.attachment)return {ok:false,code:'unsupported'};
  const sel=el.selection?.getElements?.();if(!Array.isArray(sel)||sel.length!==1)return {ok:false,code:'selection'};
  const c=sel[0];let par=c,inside=false;for(let i=0;i<64&&par;i++,par=par.parent)if(par===doc.container){inside=true;break;}
  if(!inside||c===doc.container)return {ok:false,code:'selection'};
  const stack:[[any,number]]|any=[[c.model,1]];let count=0,imageId=0,images=0;
  const keys:any={'e-flexbox':['classes','tag'],'e-div-block':['classes','tag'],'e-heading':['classes','tag','title'],'e-paragraph':['classes','paragraph'],'e-button':['classes','text','link'],'e-image':['classes','image','link']};
  while(stack.length){const [m,d]=stack.pop();if(++count>40||d>6)return {ok:false,code:'unsupported'};
   const t=m.get('elType')==='widget'?m.get('widgetType'):m.get('elType');if(!Object.hasOwn(keys,t))return {ok:false,code:'unsupported'};
   const s=m.get('settings')?.toJSON?.()??m.get('settings')?.attributes??m.get('settings')??{};
   for(const k of Object.keys(s))if(!(k==='_element_id'&&s[k]==='')&&!keys[t].includes(k))return {ok:false,code:'unsupported'};
   if(t==='e-image'){images++;const v=s.image?.value?.src?.value;if(v?.url!==null||v?.id?.$$type!=='image-attachment-id'||!Number.isSafeInteger(v.id.value)||v.id.value<1)return {ok:false,code:'unsupported'};imageId=v.id.value;}
   for(const child of m.get('elements')?.models??[])stack.push([child,d+1]);
  }
  if(images!==1)return {ok:false,code:'unsupported'};
  const treeJson=JSON.stringify(c.model.toJSON({remove:['defaultEditSettings','editSettings']}));if(new TextEncoder().encode(treeJson).length>65536)return {ok:false,code:'unsupported'};
  const attachment=w.wp.media.attachment(imageId);await attachment.fetch();
  if(w.location.href!==href||el.documents.getCurrent()!==doc||el.getContainer(c.id)!==c)return {ok:false,code:'rejected'};
  return {ok:true,postId:doc.id,treeJson,attachment:{id:attachment.get('id'),url:attachment.get('url'),mime:attachment.get('mime'),width:attachment.get('width'),height:attachment.get('height'),alt:attachment.get('alt')??''}};
 }catch{return {ok:false,code:'exception'};}
}

/** The core wp.Uploader owns the request and existing session/nonce. Only validated PNG data enter.
 * Timeout/stop never claims rollback: a WordPress attachment may already exist. */
export async function uploadMediaInPage(input:{postId:number;base64:string;name:string;alt:string;target:{kind:'document'}|{kind:'container';id:string}}):Promise<any>{
 let started=false;let uploadedId:number|undefined;let node:HTMLElement|undefined;let own:any;
 try{
  const w=window as any,u=new URL(w.location.href),href=w.location.href;
  if(!['http://127.0.0.1:8086','http://127.0.0.1:8087'].includes(u.origin)||u.pathname!=='/wp-admin/post.php'||u.hash||u.searchParams.getAll('post').length!==1||u.searchParams.getAll('action').length!==1||[...u.searchParams.keys()].some(k=>k!=='post'&&k!=='action')||u.searchParams.get('post')!==String(input.postId)||u.searchParams.get('action')!=='elementor')return {ok:false,code:'rejected',started:false};
  const el=w.elementor,doc=el?.documents?.getCurrent?.();if(!doc||doc.id!==input.postId||typeof w.wp?.Uploader!=='function'||typeof w.File!=='function')return {ok:false,code:'unsupported',started:false};
  if(!/^webmaster-media-[a-f0-9]{16}-[a-f0-9]{8}\.png$/.test(input.name)||input.base64.length>87384||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.base64)||input.alt.length>160||/[<>\u0000-\u001f\u007f-\u009f]/.test(input.alt))return {ok:false,code:'rejected',started:false};
  if(input.target.kind==='container'){let t=el.getContainer(input.target.id),p=t,belongs=false;for(let n=0;n<64&&p;n++,p=p.parent)if(p===doc.container){belongs=true;break;}if(!belongs||!['e-flexbox','e-div-block'].includes(t?.model?.get('elType')))return {ok:false,code:'target',started:false};}
  if(w.wp.Uploader.queue?.models?.some((m:any)=>m.get('uploading')))return {ok:false,code:'busy',started:false};
  const text=atob(input.base64);if(!text.length||text.length>65536)return {ok:false,code:'rejected',started:false};const bytes=Uint8Array.from(text,c=>c.charCodeAt(0));
  node=document.createElement('div');node.hidden=true;const button=document.createElement('button');node.appendChild(button);document.body.appendChild(node);
  const attachment:any=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('timeout')),20000);
   own=new w.wp.Uploader({browser:button,container:node,params:{post_id:input.postId},plupload:{url:u.origin+'/wp-admin/async-upload.php',runtimes:'html5',resize:false,filters:{mime_types:[{title:'PNG',extensions:'png'}],max_file_size:'65536b'}},
    init:function(this:any){setTimeout(()=>{started=true;this.uploader.addFile(new w.File([bytes],input.name,{type:'image/png'}),input.name);},0);},
    success:(a:any)=>{uploadedId=Number(a.get('id'));clearTimeout(timer);resolve(a);},error:()=>{clearTimeout(timer);reject(new Error('upload'));}});

  });
  if(w.location.href!==href||el.documents.getCurrent()!==doc)return {ok:false,code:'uncertain',started:true,attachmentId:uploadedId};
  if(attachment.get('alt')!==input.alt)await attachment.save({alt:input.alt});
  await attachment.fetch();
  if(w.location.href!==href||el.documents.getCurrent()!==doc)return {ok:false,code:'uncertain',started:true,attachmentId:uploadedId};
  return {ok:true,postId:doc.id,attachment:{id:attachment.get('id'),url:attachment.get('url'),mime:attachment.get('mime'),width:attachment.get('width'),height:attachment.get('height'),alt:attachment.get('alt')??''}};
 }catch{return {ok:false,code:started?'uncertain':'upload',started,...(uploadedId?{attachmentId:uploadedId}:{})};}
 finally{try{own?.uploader?.stop();own?.uploader?.destroy();}catch{}node?.remove();}
}
