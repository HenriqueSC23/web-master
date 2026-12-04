import { randomRequestId } from '../bridge-client';
import { MEDIA_CHANNEL, boundedMedia, mediaReplySchema, type MediaReply } from './protocol';
import type { NativeTarget } from '../native/protocol';

// Content-script module lifetime = this document. Also survives panel remounts and worker restarts.
// Reloading the document starts a new session; this is not a durable transaction journal.
const uncertainPosts = new Set<number>();
export function createMediaClient(deps: { postId: number; send: (message: unknown) => Promise<unknown> }) {
  let busy = false, uncertain = uncertainPosts.has(deps.postId), disposed = false;
  let prepared: { id: string; packetId: string; target: NativeTarget } | null = null;
  const lock = () => { uncertain = true; uncertainPosts.add(deps.postId); prepared = null; };
  async function call(type: 'capture' | 'prepare' | 'insert', trusted: boolean): Promise<MediaReply> {
    if (!trusted) return { ok: false, code: 'rejected', detail: 'O clique precisa ser real.' };
    if (disposed || uncertain || uncertainPosts.has(deps.postId)) return { ok: false, code: 'uncertain' };
    if (busy) return { ok: false, code: 'busy' };
    if (type === 'insert' && !prepared) return { ok: false, code: 'target' };
    const op = prepared;
    prepared = null; // consume before any await, including ambiguous responses and disposal
    busy = true;
    try {
      const raw = await deps.send({ channel: MEDIA_CHANNEL, requestId: type === 'insert' ? op!.id : randomRequestId(), postId: deps.postId,
        action: type === 'insert' ? { type, packetId: op!.packetId, target: op!.target } : { type } });
      if (disposed) { if (type === 'insert') lock(); return { ok: false, code: 'uncertain' }; }
      const parsed = boundedMedia(raw) ? mediaReplySchema.safeParse(raw) : null;
      if (!parsed?.success || parsed.data.ok && parsed.data.type !== type) {
        if (type === 'insert') lock();
        return { ok: false, code: 'uncertain', detail: 'Resposta inválida.' };
      }
      const reply = parsed.data;
      if (!reply.ok && ['uncertain', 'readback'].includes(reply.code)) lock();
      if (reply.ok && reply.type === 'prepare') prepared = { id: randomRequestId(), packetId: reply.meta.packetId, target: reply.target };
      return reply;
    } catch {
      if (type === 'insert') lock();
      return { ok: false, code: 'uncertain', detail: 'Extensão indisponível; confira o editor.' };
    } finally { busy = false; }
  }
  return {
    capture: (trusted: boolean) => call('capture', trusted), prepare: (trusted: boolean) => call('prepare', trusted), insert: (trusted: boolean) => call('insert', trusted),
    canInsert: () => !disposed && !busy && !uncertain && !uncertainPosts.has(deps.postId) && prepared !== null,
    dispose() { disposed = true; prepared = null; },
  };
}
export type MediaClient = ReturnType<typeof createMediaClient>;
