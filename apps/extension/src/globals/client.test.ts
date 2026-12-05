import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createGlobalsService } from './service';
import { EXT, realService, sender, testBundle, VARIABLE_ID } from '../test/globals-capture-fixture';
import { createGlobalsCaptureClient } from './client';
import { routeGlobalsCapture } from './feature';

const A = 'http://127.0.0.1:8086';

/** Cadeia real cliente → roteador fechado → serviço real (MAIN falso). */
async function realReply(): Promise<any> {
  const { service } = realService();
  let captured: any;
  const client = createGlobalsCaptureClient({ postId: 66, pageOrigin: A, send: async m => (captured = await routeGlobalsCapture(m, sender(), { enabled: true, service })) });
  const result = await client.capture(true);
  return { result, reply: captured };
}

const clientWith = (reply: unknown, postId = 66, pageOrigin = A) => {
  const send = vi.fn(async () => structuredClone(reply));
  return { send, client: createGlobalsCaptureClient({ postId, pageOrigin, send }) };
};

describe('globals capture client (isolated world; unit, not WordPress)', () => {
  it('sends exactly one closed capture request and returns only a summary, never the bundle', async () => {
    const { result, reply } = await realReply();
    expect(result).toEqual({ ok: true, value: { elements: 4, globalClasses: 1, variables: 1, digest: reply.digest, omitted: [] } });
    const { send, client } = clientWith(reply);
    await client.capture(true);
    expect(send).toHaveBeenCalledTimes(1);
    const sent = (send.mock.calls[0] as unknown as [any])[0];
    expect(Object.keys(sent).sort()).toEqual(['action', 'channel', 'postId', 'requestId', 'v']);
    expect(sent.action).toEqual({ type: 'capture' });
    expect(JSON.stringify(await client.capture(true))).not.toContain(VARIABLE_ID);
  });

  it('a forged (untrusted) gesture and a non-source/protected page never send', async () => {
    const { reply } = await realReply();
    let c = clientWith(reply);
    expect(await c.client.capture(false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(c.send).not.toHaveBeenCalled();
    for (const [origin, postId] of [[A, 25], [A, 134], ['http://127.0.0.1:8087', 59], ['http://evil.test', 66]] as const) {
      c = clientWith(reply, postId, origin);
      expect(await c.client.capture(true)).toEqual({ ok: false, code: 'protected-post' });
      expect(c.send).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['digest', (r: any) => { r.digest = 'f'.repeat(32); }],
    ['bundle value with original digest', (r: any) => { r.bundle.globals.global_variables.data[VARIABLE_ID].value = '#000000'; }],
    ['counts', (r: any) => { r.counts.variables = 0; }],
    ['source origin', (r: any) => { r.source.origin = 'http://localhost:8086'; }],
    ['source post', (r: any) => { r.source = { origin: 'http://127.0.0.1:8087', postId: 135 }; }],
    ['extra field', (r: any) => { r.note = 'hi'; }],
    ['bundle outside the subset', (r: any) => { r.bundle.tree.settings.classes.value.push('e-x1', 'e-x2', 'e-x3'); }],
    ['import-typed success', () => ({ ok: true, type: 'import' })],
  ])('tampered reply (%s) is refused as invalid-reply', async (_name, tamper) => {
    const { reply } = await realReply();
    const forged = structuredClone(reply);
    const replaced = tamper(forged);
    const { client } = clientWith(replaced ?? forged);
    expect(await client.capture(true)).toEqual({ ok: false, code: 'invalid-reply' });
  });

  it('a failure exposes only the closed code, never the worker detail', async () => {
    const { client } = clientWith({ ok: false, type: 'failure', code: 'unsupported', detail: 'bundle tree' });
    expect(await client.capture(true)).toEqual({ ok: false, code: 'unsupported' });
  });

  it('busy is claimed before the await: a second request while pending sends nothing', async () => {
    const { reply } = await realReply();
    let resolve!: (v: unknown) => void;
    const send = vi.fn(() => new Promise<unknown>(r => { resolve = r; }));
    const client = createGlobalsCaptureClient({ postId: 66, pageOrigin: A, send });
    const first = client.capture(true);
    expect(client.isBusy()).toBe(true);
    expect(await client.capture(true)).toEqual({ ok: false, code: 'in-flight' });
    resolve(reply);
    expect((await first).ok).toBe(true);
    expect(client.isBusy()).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a late reply after dispose is discarded and nothing more is sent', async () => {
    const { reply } = await realReply();
    let resolve!: (v: unknown) => void;
    const send = vi.fn(() => new Promise<unknown>(r => { resolve = r; }));
    const client = createGlobalsCaptureClient({ postId: 66, pageOrigin: A, send });
    const pending = client.capture(true);
    client.dispose();
    resolve(reply);
    expect(await pending).toEqual({ ok: false, code: 'disposed' });
    expect(await client.capture(true)).toEqual({ ok: false, code: 'disposed' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('an unreachable worker is reported without retry', async () => {
    const send = vi.fn(async () => { throw new Error('Could not establish connection'); });
    const client = createGlobalsCaptureClient({ postId: 66, pageOrigin: A, send });
    expect(await client.capture(true)).toEqual({ ok: false, code: 'unreachable' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(testBundle().tree.id).toBe('f01root');
  });

  // Private real artifacts (never committed): WM_GLOBAL_CAPTURE_FILES=<A66>;<B135> and the digests
  // shown by the real packaged panel, WM_GLOBAL_PANEL_DIGESTS=<a>;<b>. Same pipeline, offline.
  it.skipIf(!process.env.WM_GLOBAL_CAPTURE_FILES || !process.env.WM_GLOBAL_PANEL_DIGESTS)('optionally reproduces the panel digests from the real captured outputs', async () => {
    const files = process.env.WM_GLOBAL_CAPTURE_FILES!.split(';').filter(Boolean);
    const digests = process.env.WM_GLOBAL_PANEL_DIGESTS!.split(';').filter(Boolean);
    expect(files).toHaveLength(digests.length);
    for (const [i, file] of files.entries()) {
      const output = JSON.parse(readFileSync(file, 'utf8'));
      const origin = output.documentId === 66 ? A : 'http://127.0.0.1:8087';
      const service = createGlobalsService({ extensionId: EXT, executeInMain: (async ({ documentId }: { documentId: string }) => [{ frameId: 0, documentId, result: output }]) as any });
      const client = createGlobalsCaptureClient({ postId: output.documentId, pageOrigin: origin, send: m => routeGlobalsCapture(m, sender(origin, output.documentId), { enabled: true, service }) });
      expect(await client.capture(true)).toMatchObject({ ok: true, value: { elements: 4, globalClasses: 1, variables: 1, omitted: [], digest: digests[i] } });
    }
  });
});
