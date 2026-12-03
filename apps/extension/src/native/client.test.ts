import { describe, expect, it, vi } from 'vitest';
import { createNativeClient } from './client';
import f01 from './fixtures/f01.json';
const inspected = { ok: true, type: 'inspect', target: { kind: 'document', childCount: 0 }, selection: 'none' };
const failure = (code: string) => ({ ok: false, type: 'failure', code });
describe('cliente nativo isolado', () => {
  it('gesto sintético nunca envia pedidos privilegiados', async () => {
    const send = vi.fn(); const client = createNativeClient({ postId: 69, send });
    expect(await client.inspect(false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(await client.capture(false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(await client.insert({ kind: 'fixture', fixtureId: 'f01' }, false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(send).not.toHaveBeenCalled();
  });
  it('timeout não é liberado por nova inspeção, mesmo se o worker agora responder', async () => {
    const send = vi.fn().mockResolvedValueOnce(inspected).mockResolvedValueOnce(failure('timeout')).mockResolvedValue(inspected);
    const client = createNativeClient({ postId: 69, send });
    expect((await client.inspect(true)).ok).toBe(true);
    expect(await client.insert({ kind: 'fixture', fixtureId: 'f01' }, true)).toEqual({ ok: false, code: 'timeout' });
    expect(await client.inspect(true)).toEqual({ ok: false, code: 'uncertain' });
    expect(client.hasPrepared()).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('captura recusada limpa a anterior em vez de reinserir conteúdo antigo silenciosamente', async () => {
    const send = vi.fn().mockResolvedValueOnce({ ok: true, type: 'capture', tree: f01, elementCount: 4, types: ['e-flexbox'], omitted: [] }).mockResolvedValueOnce(failure('unsupported'));
    const client = createNativeClient({ postId: 69, send });
    expect((await client.capture(true)).ok).toBe(true); expect(client.hasCapture()).toBe(true);
    expect(await client.capture(true)).toEqual({ ok: false, code: 'unsupported' }); expect(client.hasCapture()).toBe(false);
  });
});
