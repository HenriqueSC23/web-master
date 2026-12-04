import { z } from 'zod';
import { assertBoundedJsonValue } from '@webmaster/contracts';
import { targetSchema } from '../native/protocol';
export const MEDIA_CHANNEL='webmaster.poc.media';
export const mediaRequestSchema=z.strictObject({channel:z.literal(MEDIA_CHANNEL),requestId:z.string().regex(/^[a-z0-9]{16,64}$/),postId:z.number().int().positive(),action:z.discriminatedUnion('type',[
 z.strictObject({type:z.literal('capture')}),z.strictObject({type:z.literal('prepare')}),z.strictObject({type:z.literal('insert'),packetId:z.string().regex(/^[a-z0-9]{16,64}$/),target:targetSchema}),
])});
export type MediaRequest=z.infer<typeof mediaRequestSchema>;
export const MEDIA_CODES=['rejected','busy','uncertain','expired','selection','unsupported','image','fetch','upload','target','readback','exception'] as const;
export type MediaCode=typeof MEDIA_CODES[number];
const meta=z.strictObject({packetId:z.string(),sourceOrigin:z.string(),sourcePostId:z.number().int().positive(),sourceAttachmentId:z.number().int().positive(),width:z.number().int().positive().max(512),height:z.number().int().positive().max(512),bytes:z.number().int().positive().max(65536),sha256:z.string().regex(/^[a-f0-9]{64}$/),elementCount:z.number().int().positive().max(40)});
export const mediaReplySchema=z.discriminatedUnion('ok',[
 z.strictObject({ok:z.literal(false),code:z.enum(MEDIA_CODES),detail:z.string().max(160).optional(),attachmentId:z.number().int().positive().optional()}),
 z.strictObject({ok:z.literal(true),type:z.enum(['capture','prepare','insert']),meta,target:targetSchema.optional(),rootId:z.string().optional(),attachmentId:z.number().int().positive().optional(),url:z.string().max(300).optional()}),
]);
export type MediaReply=z.infer<typeof mediaReplySchema>;
export type MediaMeta=z.infer<typeof meta>;
export function boundedMedia(v:unknown):boolean{try{assertBoundedJsonValue(v,{maxBytes:8192,maxNodes:128,maxDepth:10});return true;}catch{return false;}}
