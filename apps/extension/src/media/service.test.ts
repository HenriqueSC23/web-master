import { describe, it, expect, vi } from 'vitest';
import { deflateSync } from 'node:zlib';
import fixture from '../native/fixtures/f01.json';
import { createMediaService, fetchValidatedImage } from './service';
import { MEDIA_CHANNEL, MEDIA_TTL_MS } from './protocol';
import { imageValue } from './packet';
import type { ExecuteInMain } from '../native/service';

// Synthetic, own RGB8 2x2 PNG; independent bitwise CRC fixture, no client assets.
function png(): Uint8Array {
  const join = (...a: Uint8Array[]) => { const b = new Uint8Array(a.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of a) { b.set(p, i); i += p.length; } return b; };
  const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
  const chunk = (name: string, data: Uint8Array = new Uint8Array()) => {
    const body = join(new TextEncoder().encode(name), data); let crc = 0xffffffff;
    for (const n of body) { crc ^= n; for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
    return join(u32(data.length), body, u32((crc ^ 0xffffffff) >>> 0));
  };
  return join(Uint8Array.of(137,80,78,71,13,10,26,10), chunk('IHDR', join(u32(2),u32(2),Uint8Array.of(8,2,0,0,0))), chunk('IDAT', deflateSync(new Uint8Array(14))), chunk('IEND'));
}
const bytes = png();
const aOrigin = 'http://127.0.0.1:8086', bOrigin = 'http://127.0.0.1:8087';
const attachment = (origin = aOrigin, id = 12) => ({ id, url: origin + '/wp-content/uploads/2026/12/test.png', mime: 'image/png', width: 2, height: 2, alt: 'Synthetic test' });
function tree() { const t = structuredClone(fixture) as any; t.elements.push({ id: 'media01', elType: 'widget', widgetType: 'e-image', settings: { classes: { $$type: 'classes', value: [] }, image: imageValue(12) }, elements: [], styles: {} }); return t; }
function response(url: string, body: BodyInit | Uint8Array | null = bytes, headers: Record<string, string> = { 'content-type': 'image/png' }) {
  const r = new Response(body instanceof Uint8Array ? body.slice() : body, { headers }); Object.defineProperty(r, 'url', { value: url }); return r;
}
function sender(port = 8086, doc = 'documentA', tab = 1) {
  const origin = `http://127.0.0.1:${port}`;
  return { id: 'extension', tab: { id: tab }, frameId: 0, documentId: doc, origin, url: `${origin}/wp-admin/post.php?post=${port === 8086 ? 52 : 111}&action=elementor` };
}
let sequence = 0;
function request(type: 'capture' | 'prepare' | 'insert', postId = 52, fields: object = {}, requestId = (++sequence).toString(16).padStart(32, 'a')) { return { channel: MEDIA_CHANNEL, postId, requestId, action: { type, ...fields } }; }
function remapReadback(raw: any): any {
  let next = 0;
  const walk = (node: any): any => {
    const id = `new${++next}`;
    const mapping = new Map(Object.keys(node.styles).map((key, i) => [key, `e-${id}-s${i}`]));
    return { ...node, id, settings: { ...node.settings, classes: { $$type: 'classes', value: node.settings.classes.value.map((key: string) => mapping.get(key) ?? key) } },
      styles: Object.fromEntries(Object.entries(node.styles).map(([key, value]: [string, any]) => [mapping.get(key), { ...value, id: mapping.get(key) }])), elements: node.elements.map(walk) };
  };
  return walk(structuredClone(raw));
}
function harness(options: { timeoutMs?: number; fetch?: typeof fetch } = {}) {
  const calls: Array<{ name: string; arg: any; documentId: string }> = [];
  const clock = { value: 0 };
  const hooks: Record<string, (arg: any, count: number) => unknown> = {};
  const inspect = () => ({ ok: true, documentId: 111, target: { kind: 'document', childCount: 0 }, selection: 'none' });
  const fetcher = options.fetch ?? vi.fn(async (url: string | URL | Request) => response(String(url))) as typeof fetch;
  const execute: ExecuteInMain = async call => {
    const name = call.func.name, arg = call.args[0] as any;
    calls.push({ name, arg, documentId: call.documentId });
    const count = calls.filter(c => c.name === name).length;
    let result: unknown;
    if (hooks[name]) result = await hooks[name]!(arg, count);
    else if (name === 'captureMediaInPage') result = { ok: true, postId: arg.postId, treeJson: JSON.stringify(tree()), attachment: attachment() };
    else if (name === 'inspectTargetInPage') result = inspect();
    else if (name === 'uploadMediaInPage') result = { ok: true, postId: 111, attachment: attachment(bOrigin, 44) };
    else if (name === 'insertTreeInPage') {
      const read = remapReadback(JSON.parse(arg.treeJson));
      result = { ok: true, documentId: 111, index: 0, before: [], after: [read.id], idsBefore: [], stylesBefore: [], returned: [read.id], insertedJson: JSON.stringify(read) };
    } else throw Error('unexpected MAIN function');
    return [{ frameId: 0, documentId: call.documentId, result }];
  };
  const service = createMediaService({ extensionId: 'extension', executeInMain: execute, fetch: fetcher, now: () => clock.value, timeoutMs: options.timeoutMs });
  const start = async () => {
    const captured = await service.handle(request('capture'), sender());
    expect(captured).toMatchObject({ ok: true, type: 'capture' }); if (!captured.ok) throw Error('capture failed');
    const prepared = await service.handle(request('prepare', 111), sender(8087));
    expect(prepared).toMatchObject({ ok: true, type: 'prepare' });
    return request('insert', 111, { packetId: captured.meta.packetId, target: { kind: 'document' } });
  };
  return { service, calls, hooks, clock, start, execute, fetcher };
}
const writes = (h: ReturnType<typeof harness>) => h.calls.filter(c => ['uploadMediaInPage', 'insertTreeInPage'].includes(c.name));

describe('media worker adversarial invariants (boundary mocks, not Elementor integration)', () => {
  it('validates both byte downloads, remapped tree and exact readback; duplicate request cannot upload twice', async () => {
    const h = harness(), req = await h.start(); const first = await h.service.handle(req, sender(8087));
    expect(first).toMatchObject({ ok: true, type: 'insert', attachmentId: 44 });
    expect(writes(h).map(c => c.name)).toEqual(['uploadMediaInPage', 'insertTreeInPage']);
    const calls = h.calls.length; expect(await h.service.handle(req, sender(8087))).toEqual(first); expect(h.calls).toHaveLength(calls);
    const changed = { ...structuredClone(req), action: { ...req.action, target: { kind: 'container', id: 'different' } } };
    expect(await h.service.handle(changed, sender(8087))).toMatchObject({ code: 'rejected' });
  });
  it.each(['selected-container', 'unsupported-selection', 'child-count'])('refuses stale target %s before creating attachment', async scenario => {
    const h = harness(), req = await h.start();
    h.hooks.inspectTargetInPage = () => ({ ok: true, documentId: 111, target: scenario === 'selected-container' ? { kind: 'container', id: 'other', elType: 'e-flexbox', childCount: 0 } : { kind: 'document', childCount: scenario === 'child-count' ? 1 : 0 }, selection: scenario === 'selected-container' ? 'container' : scenario === 'unsupported-selection' ? 'multiple' : 'none' });
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'target' }); expect(writes(h)).toHaveLength(0);
  });
  it('checks target again after PNG validation await and consumes the failed preparation', async () => {
    const h = harness(), req = await h.start(); let n = 0;
    h.hooks.inspectTargetInPage = () => ({ ok: true, documentId: 111, target: { kind: 'document', childCount: ++n === 1 ? 0 : 1 }, selection: 'none' });
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'target' }); expect(writes(h)).toHaveLength(0);
    expect(await h.service.handle({ ...req, requestId: 'b'.repeat(32) }, sender(8087))).toMatchObject({ code: 'target' }); expect(writes(h)).toHaveLength(0);
  });
  it('worker restart and packet TTL require recapture instead of retrying an old write', async () => {
    const h = harness(), req = await h.start();
    const restarted = createMediaService({ extensionId: 'extension', executeInMain: h.execute });
    expect(await restarted.handle(req, sender(8087))).toMatchObject({ code: 'expired' });
    h.clock.value = MEDIA_TTL_MS;
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'expired' }); expect(writes(h)).toHaveLength(0);
  });
  it('forged capture attachment URL never invokes privileged fetch', async () => {
    const h = harness(); h.hooks.captureMediaInPage = () => ({ ok: true, postId: 52, treeJson: JSON.stringify(tree()), attachment: { ...attachment(), url: 'https://example.com/secret.png' } });
    expect(await h.service.handle(request('capture'), sender())).toMatchObject({ ok: false }); expect(h.fetcher).not.toHaveBeenCalled();
  });
  it('recapture checks attachment metadata too, not only equal tree JSON', async () => {
    const h = harness(); h.hooks.captureMediaInPage = (_arg, n) => ({ ok: true, postId: 52, treeJson: JSON.stringify(tree()), attachment: { ...attachment(), alt: n === 1 ? 'first' : 'changed' } });
    expect(await h.service.handle(request('capture'), sender())).toMatchObject({ code: 'selection' }); expect(await h.service.handle(request('prepare', 111), sender(8087))).toMatchObject({ code: 'expired' });
  });
  it.each(['missing-started', 'wrong-post', 'unknown-field', 'unbounded-tree', 'wrong-new-id', 'reused-source-id'])('uncertain write %s stays blocked even after TTL', async scenario => {
    const h = harness(), req = await h.start();
    if (scenario === 'missing-started') h.hooks.uploadMediaInPage = () => ({ ok: false, code: 'upload' });
    if (scenario === 'wrong-post') h.hooks.uploadMediaInPage = () => ({ ok: true, postId: 52, attachment: attachment(bOrigin, 44) });
    if (scenario === 'unknown-field') h.hooks.uploadMediaInPage = () => ({ ok: true, postId: 111, attachment: { ...attachment(bOrigin, 44), nonce: 'untrusted' } });
    if (['unbounded-tree', 'wrong-new-id', 'reused-source-id'].includes(scenario)) h.hooks.insertTreeInPage = arg => {
      const read = remapReadback(JSON.parse(arg.treeJson));
      if (scenario === 'reused-source-id') read.id = 'f01root';
      return { ok: true, documentId: 111, index: 0, before: [], after: [read.id], idsBefore: [], stylesBefore: [], returned: [scenario === 'wrong-new-id' ? 'different' : read.id], insertedJson: scenario === 'unbounded-tree' ? 'x'.repeat(65537) : JSON.stringify(read) };
    };
    const result = await h.service.handle(req, sender(8087)); expect(result.ok).toBe(false);
    const count = writes(h).length; h.clock.value += MEDIA_TTL_MS * 2;
    expect(await h.service.handle(request('prepare', 111), sender(8087))).toMatchObject({ code: 'uncertain' });
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'uncertain' }); expect(writes(h)).toHaveLength(count);
  });
  it('upload timeout blocks the document; late settlement never triggers insertion or another write', async () => {
    const h = harness({ timeoutMs: 10 }), req = await h.start(); let settle!: (v: unknown) => void;
    h.hooks.uploadMediaInPage = () => new Promise(r => { settle = r; });
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'uncertain' });
    settle({ ok: true, postId: 111, attachment: attachment(bOrigin, 44) }); await Promise.resolve();
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'uncertain' }); expect(writes(h)).toHaveLength(1);
  });
  it('known upload preflight refusal creates no sticky uncertainty, yet repeated ID remains consumed', async () => {
    const h = harness(), req = await h.start(); h.hooks.uploadMediaInPage = () => ({ ok: false, code: 'busy', started: false });
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'busy' }); const count = writes(h).length;
    expect(await h.service.handle(req, sender(8087))).toMatchObject({ code: 'busy' }); expect(writes(h)).toHaveLength(count);
    expect(await h.service.handle(request('prepare', 111), sender(8087))).toMatchObject({ ok: true });
  });
  it('safe readonly document lifetimes do not exhaust the worker after 16 reloads', async () => {
    const h = harness();
    for (let n = 0; n < 40; n++) expect(await h.service.handle(request('prepare', 111), sender(8087, `doc${n.toString().padStart(8, '0')}`))).toMatchObject({ code: 'expired' });
    expect(h.calls).toHaveLength(0);
  });
  it('wrong sender/request post is refused before executing MAIN', async () => {
    const h = harness(); expect(await h.service.handle(request('capture', 52), sender(8087))).toMatchObject({ code: 'rejected' }); expect(h.calls).toHaveLength(0);
  });
});

describe('anonymous finite PNG fetch', () => {
  it('omits credentials and fails redirects, credentials and queries before fetch', async () => {
    const fetcher = vi.fn(async (url: any) => response(String(url))) as unknown as typeof fetch;
    await fetchValidatedImage(attachment().url, aOrigin, fetcher);
    expect(fetcher).toHaveBeenCalledWith(attachment().url, expect.objectContaining({ credentials: 'omit', redirect: 'error', cache: 'no-store' }));
    await expect(fetchValidatedImage(attachment().url + '?token=x', aOrigin, fetcher)).rejects.toThrow('url'); expect(fetcher).toHaveBeenCalledTimes(1);
    const redirected = vi.fn(async () => { const r = response(attachment().url); Object.defineProperty(r, 'redirected', { value: true }); return r; }) as unknown as typeof fetch;
    await expect(fetchValidatedImage(attachment().url, aOrigin, redirected)).rejects.toThrow('fetch');
  });
  it.each([{ 'content-type': 'text/html' }, { 'content-type': 'image/png', 'content-length': '65537' }, { 'content-type': 'image/png', 'content-length': '2' }] as Array<Record<string, string>>)('refuses forged MIME/length %j', async headers => {
    await expect(fetchValidatedImage(attachment().url, aOrigin, vi.fn(async () => response(attachment().url, bytes, headers)) as unknown as typeof fetch)).rejects.toThrow();
  });
  it('cancels a chunked body as soon as the byte limit is exceeded', async () => {
    const cancel = vi.fn(); const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(65536)); c.enqueue(Uint8Array.of(1)); }, cancel });
    await expect(fetchValidatedImage(attachment().url, aOrigin, vi.fn(async () => response(attachment().url, stream)) as unknown as typeof fetch)).rejects.toThrow('size'); expect(cancel).toHaveBeenCalled();
  });
  it('explicit deadline also bounds a fetch/body that ignores AbortSignal', async () => {
    await expect(fetchValidatedImage(attachment().url, aOrigin, (() => new Promise(() => {})) as typeof fetch, 5)).rejects.toThrow('timeout');
    const cancel = vi.fn(); const stream = new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}), cancel });
    await expect(fetchValidatedImage(attachment().url, aOrigin, vi.fn(async () => response(attachment().url, stream)) as unknown as typeof fetch, 5)).rejects.toThrow('timeout'); expect(cancel).toHaveBeenCalled();
  });
});
