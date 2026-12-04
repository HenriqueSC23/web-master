import { describe, it, expect } from 'vitest';
import { mediaReplySchema, mediaRequestSchema, MEDIA_CHANNEL, capturePageSchema, uploadPageSchema, inspectPageSchema, insertPageSchema, boundedMedia } from './protocol';
const meta = { packetId: 'a'.repeat(32), sourceOrigin: 'http://127.0.0.1:8086', sourcePostId: 52, sourceAttachmentId: 53, width: 1, height: 1, bytes: 100, sha256: 'a'.repeat(64), elementCount: 5 };
describe('media boundary schemas', () => {
  it('requires variant-specific success fields and refuses extra executable fields', () => {
    expect(mediaReplySchema.safeParse({ ok: true, type: 'capture', meta }).success).toBe(true);
    for (const type of ['prepare', 'insert']) expect(mediaReplySchema.safeParse({ ok: true, type, meta }).success).toBe(false);
    expect(mediaReplySchema.safeParse({ ok: true, type: 'capture', meta, target: { kind: 'document' } }).success).toBe(false);
    expect(mediaRequestSchema.safeParse({ channel: MEDIA_CHANNEL, requestId: 'b'.repeat(32), postId: 111, action: { type: 'insert', packetId: 'a'.repeat(32), target: { kind: 'document' }, code: 'run' } }).success).toBe(false);
  });
  it.each([{ packetId: '' }, { sourceOrigin: 'https://example.com' }, { sourcePostId: 111 }, { sourceAttachmentId: Number.MAX_SAFE_INTEGER + 1 }, { width: 513 }, { sha256: 'x'.repeat(64) }])('refuses forged metadata %j', patch => {
    expect(mediaReplySchema.safeParse({ ok: true, type: 'capture', meta: { ...meta, ...patch } }).success).toBe(false);
  });
  it('fails closed for MAIN envelopes before any tree parse', () => {
    expect(capturePageSchema.safeParse({ ok: 'true', postId: 52, treeJson: '{}' }).success).toBe(false);
    expect(uploadPageSchema.safeParse({ ok: false, code: 'upload' }).success).toBe(false);
    expect(uploadPageSchema.safeParse({ ok: false, code: 'upload', started: false, attachmentId: 1 }).success).toBe(false);
    expect(uploadPageSchema.safeParse({ ok: false, code: 'uncertain', started: false }).success).toBe(false);
    expect(inspectPageSchema.safeParse({ ok: true, documentId: 111, target: { kind: 'document', childCount: 0 }, selection: 'container' }).success).toBe(false);
    expect(insertPageSchema.safeParse({ ok: true, documentId: 111, index: 0, before: [], after: ['id'], idsBefore: [], stylesBefore: [], returned: ['id'], insertedJson: 'é'.repeat(32769) }).success).toBe(false);
  });
  it('bounds input without invoking getters or accepting cycles', () => {
    let calls = 0; expect(boundedMedia({ get action() { calls++; return 'capture'; } })).toBe(false); expect(calls).toBe(0);
    const cycle: any = {}; cycle.self = cycle; expect(boundedMedia(cycle)).toBe(false);
  });
});
