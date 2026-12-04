import { assertBoundedJsonValue } from '@webmaster/contracts';
import { z } from 'zod';
import { randomHex, elementIds, styleIds } from '../native/atomic-subset';
import { inspectTargetInPage, insertTreeInPage } from '../native/page-functions';
import type { NativeSender } from '../native/sender';
import type { ExecuteInMain } from '../native/service';
import type { NativeTarget } from '../native/protocol';
import { captureMediaInPage, uploadMediaInPage } from './page-functions';
import { sanitizeMediaTree, freshMediaStyles, rewriteMedia, projectMedia, mediaShape, type MediaSelection } from './packet';
import { validatePng, MAX_IMAGE_BYTES } from './png';
import { validateSourceImageUrl } from './url';
import { boundedMedia, mediaRequestSchema, capturePageSchema, uploadPageSchema, inspectPageSchema, insertPageSchema, MEDIA_TTL_MS, type MediaReply, type MediaMeta, type MediaCode } from './protocol';
import { mediaSender } from './sender';

const fail = (code: MediaCode, detail?: string, attachmentId?: number): MediaReply => ({ ok: false, code,
  ...(detail ? { detail: detail.slice(0, 160) } : {}), ...(attachmentId ? { attachmentId } : {}) });
interface Packet { meta: MediaMeta; selection: MediaSelection; bytes: Uint8Array; alt: string; expires: number }
interface Prepared { packetId: string; target: NativeTarget; childCount: number; expires: number }
interface DocState {
  pending: boolean; uncertain: boolean; prepared: Prepared | null; expires: number;
  done: Map<string, { fingerprint: string; reply: MediaReply }>;
}
export interface MediaServiceDeps { extensionId: string; executeInMain: ExecuteInMain; fetch?: typeof fetch; now?: () => number; timeoutMs?: number }
/** Anonymous, finite download. The MIME is only an additional refusal; bytes are independently validated. */
export async function fetchValidatedImage(url: string, origin: string, fetcher: typeof fetch = fetch, timeoutMs = 8000) {
  const checked = validateSourceImageUrl(url, origin);
  if (!checked.ok) throw new Error('url');
  const abort = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error('timeout')); abort.abort(); void reader?.cancel().catch(() => {}); }, timeoutMs);
  });
  const bounded = <T>(promise: Promise<T>) => Promise.race([promise, deadline]);
  try {
    const response = await bounded(fetcher(checked.url, { credentials: 'omit', redirect: 'error', cache: 'no-store', signal: abort.signal }));
    if (!response.ok || response.redirected || !response.body || response.url !== checked.url) throw new Error('fetch');
    if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'image/png') throw new Error('mime');
    const header = response.headers.get('content-length');
    if (header !== null && (!/^[0-9]{1,7}$/.test(header) || Number(header) > MAX_IMAGE_BYTES || Number(header) < 1)) throw new Error('size');
    reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const result = await bounded(reader.read());
      if (result.done) break;
      if (!(result.value instanceof Uint8Array) || result.value.length > MAX_IMAGE_BYTES - total) throw new Error('size');
      total += result.value.length;
      if (chunks.length >= 1024) throw new Error('chunks');
      chunks.push(result.value.slice()); // stream may reuse its backing buffer
    }
    if (header !== null && total !== Number(header)) throw new Error('length');
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const valid = await bounded(validatePng(bytes));
    if (!valid.ok) throw new Error('png');
    return valid;
  } finally {
    clearTimeout(timer);
    abort.abort();
    if (reader) { void reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
}

/** Worker memory is not durable. Restart discards the packet, so an old insert fails expired.
 * The content-script document additionally retains uncertain writes and never retries them. */
export function createMediaService(deps: MediaServiceDeps) {
  let packet: Packet | null = null, captureGeneration = 0;
  const now = deps.now ?? Date.now;
  const docs = new Map<string, DocState>();
  type Who = NonNullable<ReturnType<typeof mediaSender>>;
  async function execute<T>(who: Who, func: (...args: any[]) => unknown, arg: unknown, schema: z.ZodType<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const out = await Promise.race([
        deps.executeInMain({ tabId: who.tabId, documentId: who.documentId, func, args: [arg] }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), deps.timeoutMs ?? 25000); }),
      ]);
      if (!Array.isArray(out) || out.length !== 1 || out[0]?.frameId !== 0 || out[0]?.documentId !== who.documentId) throw new Error('injection');
      assertBoundedJsonValue(out[0].result, { maxBytes: 80 * 1024, maxNodes: 5000, maxDepth: 48 });
      return schema.parse(out[0].result);
    } finally { clearTimeout(timer); }
  }
  const current = (p: Packet) => packet === p && p.expires > now();
  const targetOf = (out: Extract<z.infer<typeof inspectPageSchema>, { ok: true }>): NativeTarget =>
    out.target.kind === 'container' ? { kind: 'container', id: out.target.id } : { kind: 'document' };
  const targetMatches = (out: z.infer<typeof inspectPageSchema>, who: Who, prepared: Prepared): boolean =>
    out.ok && out.documentId === who.postId && ['none', 'container'].includes(out.selection) &&
    JSON.stringify(targetOf(out)) === JSON.stringify(prepared.target) && out.target.childCount === prepared.childCount;
  function stateFor(key: string): DocState | null {
    const timestamp = now();
    for (const [id, state] of docs) {
      if (state.prepared && state.prepared.expires <= timestamp) state.prepared = null;
      if (!state.pending && !state.uncertain && state.expires <= timestamp) docs.delete(id);
    }
    let state = docs.get(key);
    if (!state) {
      if (docs.size >= 16) {
        // Evict only read-only idle sessions; never forget a live write/replay or uncertain result.
        const idle = [...docs].find(([, s]) => !s.pending && !s.uncertain && !s.prepared && !s.done.size);
        if (!idle) return null;
        docs.delete(idle[0]);
      }
      state = { pending: false, uncertain: false, prepared: null, expires: timestamp + MEDIA_TTL_MS, done: new Map() };
      docs.set(key, state);
    }
    return state;
  }
  return { async handle(message: unknown, sender: NativeSender): Promise<MediaReply> {
    const who = mediaSender(sender, deps.extensionId);
    if (!who || !boundedMedia(message)) return fail('rejected');
    const parsed = mediaRequestSchema.safeParse(message);
    if (!parsed.success || parsed.data.postId !== who.postId) return fail('rejected');
    const req = parsed.data, state = stateFor(`${who.tabId}:${who.documentId}`);
    if (!state) return fail('busy');
    if (state.pending) return fail('busy');
    if (state.uncertain) return fail('uncertain');
    const fingerprint = JSON.stringify({ postId: req.postId, action: req.action });
    const replay = state.done.get(req.requestId);
    if (replay) return replay.fingerprint === fingerprint ? structuredClone(replay.reply) : fail('rejected');
    if (state.done.size >= 32) return fail('busy', 'O limite de operações deste documento foi atingido.');
    state.pending = true;
    state.expires = now() + MEDIA_TTL_MS;
    let writing = false, uploadedId: number | undefined;
    try {
      if (req.action.type === 'capture') {
        state.prepared = null;
        packet = null;
        const generation = ++captureGeneration;
        const out = await execute(who, captureMediaInPage, { postId: who.postId }, capturePageSchema);
        if (!out.ok || out.postId !== who.postId) return fail(!out.ok && out.code === 'selection' ? 'selection' : 'unsupported');
        const selected = sanitizeMediaTree(JSON.parse(out.treeJson)), a = out.attachment;
        if (!selected || selected.attachmentId !== a.id || !validateSourceImageUrl(a.url, who.origin).ok) return fail('unsupported');
        const png = await fetchValidatedImage(a.url, who.origin, deps.fetch);
        if (png.width !== a.width || png.height !== a.height) return fail('image');
        const again = await execute(who, captureMediaInPage, { postId: who.postId }, capturePageSchema);
        if (!again.ok || again.postId !== who.postId || again.treeJson !== out.treeJson || JSON.stringify(again.attachment) !== JSON.stringify(a)) return fail('selection');
        if (generation !== captureGeneration) return fail('expired');
        const meta: MediaMeta = { packetId: randomHex(32), sourceOrigin: who.origin as MediaMeta['sourceOrigin'], sourcePostId: who.postId, sourceAttachmentId: a.id,
          width: png.width, height: png.height, bytes: png.bytes.length, sha256: png.sha256, elementCount: selected.elementCount };
        packet = { meta, selection: selected, bytes: png.bytes, alt: a.alt, expires: now() + MEDIA_TTL_MS };
        return { ok: true, type: 'capture', meta };
      }
      const p = packet;
      if (!p || !current(p)) { packet = null; state.prepared = null; return fail('expired'); }
      if (req.action.type === 'prepare') {
        state.prepared = null;
        if (who.origin === p.meta.sourceOrigin) return fail('rejected', 'Escolha o outro laboratório como destino.');
        const out = await execute(who, inspectTargetInPage, { postId: who.postId }, inspectPageSchema);
        if (!out.ok || out.documentId !== who.postId || !['none', 'container'].includes(out.selection)) return fail('target');
        if (!current(p)) return fail('expired');
        const target = targetOf(out);
        state.prepared = { packetId: p.meta.packetId, target, childCount: out.target.childCount, expires: p.expires };
        return { ok: true, type: 'prepare', meta: p.meta, target };
      }
      const prepared = state.prepared;
      state.prepared = null; // each preparation permits a single attempt, including failed preflight
      const action = req.action;
      if (action.packetId !== p.meta.packetId) return fail('expired');
      if (who.origin === p.meta.sourceOrigin || !prepared || prepared.packetId !== action.packetId || JSON.stringify(prepared.target) !== JSON.stringify(action.target)) return fail('target');
      // Record the request before awaiting. Any retry of this ID is blocked or returns the prior result.
      state.done.set(req.requestId, { fingerprint, reply: fail('target') });
      const preflight = await execute(who, inspectTargetInPage, { postId: who.postId }, inspectPageSchema);
      if (!targetMatches(preflight, who, prepared)) return fail('target');
      const validated = await validatePng(p.bytes);
      if (!validated.ok || validated.sha256 !== p.meta.sha256) return fail('image');
      const lastCheck = await execute(who, inspectTargetInPage, { postId: who.postId }, inspectPageSchema);
      if (!targetMatches(lastCheck, who, prepared)) return fail('target');
      if (!current(p)) return fail('expired');
      writing = true;
      const base64 = btoa(Array.from(validated.bytes, c => String.fromCharCode(c)).join(''));
      const uploaded = await execute(who, uploadMediaInPage, { postId: who.postId, base64,
        name: `webmaster-media-${p.meta.sha256.slice(0, 16)}-${randomHex(8)}.png`, alt: p.alt, target: action.target }, uploadPageSchema);
      if (!uploaded.ok) {
        if (!uploaded.started) { writing = false; const reply = fail(uploaded.code === 'busy' ? 'busy' : 'upload'); state.done.set(req.requestId, { fingerprint, reply }); return reply; }
        uploadedId = uploaded.attachmentId;
        return fail('uncertain', 'O upload pode ter criado mídia; confira a biblioteca antes de recarregar.', uploadedId);
      }
      uploadedId = uploaded.attachment.id;
      const a = uploaded.attachment;
      if (uploaded.postId !== who.postId || !validateSourceImageUrl(a.url, who.origin).ok || a.alt !== p.alt || a.width !== p.meta.width || a.height !== p.meta.height) return fail('readback', 'Metadados do upload divergentes.', uploadedId);
      const destination = await fetchValidatedImage(a.url, who.origin, deps.fetch);
      if (destination.sha256 !== p.meta.sha256 || destination.width !== p.meta.width || destination.height !== p.meta.height) return fail('readback', 'Bytes da mídia de destino divergentes.', uploadedId);
      const afterUpload = await execute(who, inspectTargetInPage, { postId: who.postId }, inspectPageSchema);
      if (!targetMatches(afterUpload, who, prepared) || !current(p)) return fail('readback', 'Destino alterado durante o upload.', uploadedId);
      const tree = freshMediaStyles(rewriteMedia(p.selection.tree, a.id), randomHex);
      const inserted = await execute(who, insertTreeInPage, { postId: who.postId, target: action.target, treeJson: JSON.stringify(tree), maxIds: 256 }, insertPageSchema);
      if (!inserted.ok || inserted.documentId !== who.postId || inserted.before.length !== prepared.childCount || inserted.after.length !== inserted.before.length + 1 || inserted.index !== inserted.before.length || !inserted.before.every((id, i) => inserted.after[i] === id)) return fail('readback', 'Importação não conferida; mídia permanece na biblioteca.', uploadedId);
      const read = sanitizeMediaTree(JSON.parse(inserted.insertedJson));
      if (!read || read.attachmentId !== a.id || mediaShape(read.tree) !== mediaShape(p.selection.tree)) return fail('readback', 'Árvore importada divergente.', uploadedId);
      const newIds = elementIds(projectMedia(read.tree)), oldIds = [...elementIds(projectMedia(tree)), ...elementIds(projectMedia(p.selection.tree)), ...inserted.idsBefore, ...inserted.before];
      const newStyles = styleIds(projectMedia(read.tree)), oldStyles = [...styleIds(projectMedia(tree)), ...styleIds(projectMedia(p.selection.tree)), ...inserted.stylesBefore];
      if (new Set(inserted.idsBefore).size !== inserted.idsBefore.length || new Set(inserted.before).size !== inserted.before.length || !inserted.before.every(id => inserted.idsBefore.includes(id)) || newIds.some(id => oldIds.includes(id)) || newStyles.some(id => oldStyles.includes(id)) || inserted.returned[0] !== read.tree.id || inserted.after[inserted.index] !== read.tree.id) return fail('readback', 'IDs/referências divergentes.', uploadedId);
      const reply: MediaReply = { ok: true, type: 'insert', meta: p.meta, rootId: read.tree.id, attachmentId: a.id, url: a.url };
      state.done.set(req.requestId, { fingerprint, reply: structuredClone(reply) });
      state.expires = now() + MEDIA_TTL_MS;
      writing = false;
      return reply;
    } catch { return fail(writing ? 'uncertain' : 'fetch', writing ? 'O upload/importação pode ter ocorrido; confira o documento e a biblioteca.' : undefined, uploadedId); }
    finally { if (writing) state.uncertain = true; state.pending = false; }
  } };
}
