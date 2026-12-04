import { z } from 'zod';
import { assertBoundedJsonValue } from '@webmaster/contracts';
import { containerIdSchema, targetSchema } from '../native/protocol';

export const MEDIA_CHANNEL = 'webmaster.poc.media';
export const MEDIA_TTL_MS = 5 * 60_000;
export const mediaIdSchema = z.string().regex(/^[a-z0-9]{16,64}$/);
const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const postId = positiveId.max(9_999_999_999);
const sourceOrigin = z.enum(['http://127.0.0.1:8086', 'http://127.0.0.1:8087']);
const boundedTreeJson = z.string().max(65536).refine(s => new TextEncoder().encode(s).length <= 65536);
export const mediaRequestSchema = z.strictObject({
  channel: z.literal(MEDIA_CHANNEL), requestId: mediaIdSchema, postId,
  action: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('capture') }),
    z.strictObject({ type: z.literal('prepare') }),
    z.strictObject({ type: z.literal('insert'), packetId: mediaIdSchema, target: targetSchema }),
  ]),
});
export type MediaRequest = z.infer<typeof mediaRequestSchema>;
export const MEDIA_CODES = ['rejected', 'busy', 'uncertain', 'expired', 'selection', 'unsupported', 'image', 'fetch', 'upload', 'target', 'readback', 'exception'] as const;
export type MediaCode = typeof MEDIA_CODES[number];
const meta = z.strictObject({
  packetId: mediaIdSchema, sourceOrigin, sourcePostId: postId, sourceAttachmentId: positiveId,
  width: z.number().int().positive().max(512), height: z.number().int().positive().max(512),
  bytes: z.number().int().positive().max(65536), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  elementCount: z.number().int().positive().max(40),
}).refine(m => m.sourcePostId === (m.sourceOrigin.endsWith(':8086') ? 52 : 111));
const failure = z.strictObject({
  ok: z.literal(false), code: z.enum(MEDIA_CODES), detail: z.string().max(160).optional(), attachmentId: positiveId.optional(),
});
/** Success variants require their own fields; no insert-shaped capture or target-less prepare. */
export const mediaReplySchema = z.union([
  failure,
  z.strictObject({ ok: z.literal(true), type: z.literal('capture'), meta }),
  z.strictObject({ ok: z.literal(true), type: z.literal('prepare'), meta, target: targetSchema }),
  z.strictObject({ ok: z.literal(true), type: z.literal('insert'), meta, rootId: containerIdSchema, attachmentId: positiveId, url: z.string().max(512) }),
]);
export type MediaReply = z.infer<typeof mediaReplySchema>;
export type MediaMeta = z.infer<typeof meta>;
export function boundedMedia(value: unknown): boolean {
  try { assertBoundedJsonValue(value, { maxBytes: 8192, maxNodes: 128, maxDepth: 10 }); return true; }
  catch { return false; }
}

// MAIN results are hostile observations, not trusted return types. Bound the envelope before parsing.
export const attachmentSchema = z.strictObject({
  id: positiveId, url: z.string().max(512), mime: z.literal('image/png'),
  width: z.number().int().positive().max(512), height: z.number().int().positive().max(512),
  alt: z.string().max(160).regex(/^[^<>\u0000-\u001f\u007f-\u009f]*$/),
});
export const capturePageSchema = z.union([
  z.strictObject({ ok: z.literal(false), code: z.enum(['rejected', 'unsupported', 'selection', 'exception']) }),
  z.strictObject({ ok: z.literal(true), postId, treeJson: boundedTreeJson, attachment: attachmentSchema }),
]);
export const uploadPageSchema = z.union([
  z.strictObject({ ok: z.literal(false), code: z.enum(['rejected', 'unsupported', 'target', 'busy', 'upload', 'uncertain']), started: z.boolean(), attachmentId: positiveId.optional() })
    .refine(r => (r.started || r.attachmentId === undefined) && (r.code !== 'uncertain' || r.started)),
  z.strictObject({ ok: z.literal(true), postId, attachment: attachmentSchema }),
]);
export const inspectPageSchema = z.union([
  z.strictObject({ ok: z.literal(false), code: z.enum(['location', 'capability', 'document', 'exception']) }),
  z.strictObject({ ok: z.literal(true), documentId: postId,
    target: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('document'), childCount: z.number().int().min(0).max(256) }),
      z.strictObject({ kind: z.literal('container'), id: containerIdSchema, elType: z.enum(['e-flexbox', 'e-div-block']), childCount: z.number().int().min(0).max(256) }),
    ]), selection: z.enum(['none', 'container', 'unsupported', 'multiple']),
  }).refine(r => r.target.kind === 'container' ? r.selection === 'container' : r.selection !== 'container'),
]);
const elementIds = z.array(containerIdSchema).max(256);
export const insertPageSchema = z.union([
  z.strictObject({ ok: z.literal(false), code: z.enum(['location', 'capability', 'style-hook', 'document', 'target', 'navigated', 'no-change', 'exception-before-run', 'exception-after-run']) }),
  z.strictObject({ ok: z.literal(true), documentId: postId, index: z.number().int().min(0).max(255),
    before: elementIds, after: elementIds, idsBefore: elementIds,
    stylesBefore: z.array(z.string().regex(/^[A-Za-z0-9-]{1,64}$/)).max(1024),
    returned: z.array(containerIdSchema).length(1), insertedJson: boundedTreeJson,
  }),
]);
