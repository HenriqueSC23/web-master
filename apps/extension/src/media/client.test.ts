import { describe, it, expect, vi } from 'vitest';
import { createMediaClient } from './client';
const meta = { packetId: 'a'.repeat(32), sourceOrigin: 'http://127.0.0.1:8086', sourcePostId: 52, sourceAttachmentId: 53, width: 1, height: 1, bytes: 100, sha256: 'a'.repeat(64), elementCount: 5 };
const prepare = { ok: true, type: 'prepare', meta, target: { kind: 'document' } };
describe('media client operation lifecycle', () => {
  it('consumes preparation before await, refuses reentry and retains an uncertain write across panel remount/worker loss', async () => {
    let resolve!: (v: unknown) => void;
    const send = vi.fn().mockResolvedValueOnce(prepare).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const client = createMediaClient({ postId: 200, send });
    await client.prepare(true); const pending = client.insert(true);
    expect(client.canInsert()).toBe(false); expect(await client.insert(true)).toMatchObject({ ok: false, code: 'busy' });
    resolve({ ok: true, type: 'insert', meta }); // missing evidence cannot become success
    expect(await pending).toMatchObject({ ok: false, code: 'uncertain' });
    expect(await client.prepare(true)).toMatchObject({ ok: false, code: 'uncertain' }); expect(send).toHaveBeenCalledTimes(2);
    const remounted = createMediaClient({ postId: 200, send }); expect(await remounted.capture(true)).toMatchObject({ code: 'uncertain' });
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('a disposed client cannot resurrect its prepared target from a late response', async () => {
    let resolve!: (v: unknown) => void; const send = vi.fn(() => new Promise<unknown>(r => { resolve = r; }));
    const c = createMediaClient({ postId: 201, send }); const pending = c.prepare(true); c.dispose(); resolve(prepare);
    expect(await pending).toMatchObject({ ok: false }); expect(c.canInsert()).toBe(false); await c.insert(true); expect(send).toHaveBeenCalledTimes(1);
  });
  it('invalid readonly responses do not authorize writes, but allow a fresh explicit preparation', async () => {
    const send = vi.fn().mockResolvedValueOnce({ ok: true, type: 'prepare', meta }).mockResolvedValueOnce(prepare);
    const c = createMediaClient({ postId: 202, send }); expect(await c.prepare(true)).toMatchObject({ ok: false }); expect(c.canInsert()).toBe(false);
    await c.prepare(true); expect(c.canInsert()).toBe(true);
  });
  it('neither synthetic gestures nor unprepared insert send messages', async () => {
    const send = vi.fn(); const c = createMediaClient({ postId: 203, send }); await c.capture(false); await c.insert(true); expect(send).not.toHaveBeenCalled();
  });
});
