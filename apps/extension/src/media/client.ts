import { randomRequestId } from '../bridge-client';
import { MEDIA_CHANNEL,boundedMedia,mediaReplySchema,type MediaReply } from './protocol';
import type { NativeTarget } from '../native/protocol';
export function createMediaClient(deps:{postId:number;send:(message:unknown)=>Promise<unknown>}){
 let busy=false,uncertain=false,disposed=false;let prepared:{id:string;packetId:string;target:NativeTarget}|null=null;
 async function call(type:'capture'|'prepare'|'insert',trusted:boolean):Promise<MediaReply>{
  if(!trusted)return {ok:false,code:'rejected',detail:'O clique precisa ser real.'};
  if(disposed||uncertain)return {ok:false,code:'uncertain'};if(busy)return {ok:false,code:'busy'};
  if(type==='insert'&&!prepared)return {ok:false,code:'target'};
  const op=prepared;prepared=null;
  busy=true;
  try{
   const raw=await deps.send({channel:MEDIA_CHANNEL,requestId:type==='insert'?op!.id:randomRequestId(),postId:deps.postId,action:type==='insert'?{type,packetId:op!.packetId,target:op!.target}:{type}});
   if(!boundedMedia(raw)){if(type==='insert')uncertain=true;return {ok:false,code:'uncertain',detail:'Resposta inválida.'};}
   const r=mediaReplySchema.safeParse(raw);if(!r.success||r.data.ok&&r.data.type!==type){if(type==='insert')uncertain=true;return {ok:false,code:'uncertain',detail:'Resposta inválida.'};}
   const reply=r.data;if(!reply.ok&&['uncertain','readback'].includes(reply.code))uncertain=true;
   if(reply.ok&&type==='prepare'&&reply.target)prepared={id:randomRequestId(),packetId:reply.meta.packetId,target:reply.target};
   return reply;
  }catch{if(type==='insert')uncertain=true;return {ok:false,code:'uncertain',detail:'Extensão indisponível; confira o editor.'};}
  finally{busy=false;}
 }
 return {capture:(trusted:boolean)=>call('capture',trusted),prepare:(trusted:boolean)=>call('prepare',trusted),insert:(trusted:boolean)=>call('insert',trusted),canInsert:()=>!disposed&&!busy&&!uncertain&&prepared!==null,dispose(){disposed=true;prepared=null;}};
}
export type MediaClient=ReturnType<typeof createMediaClient>;
