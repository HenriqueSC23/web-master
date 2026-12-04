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
    const send = vi.fn().mockResolvedValueOnce({ ok: true, type: 'capture', tree: f01, siteurl: 'http://127.0.0.1:8086/index.php?rest_route=/', digest: '0123456789abcdef', elementCount: 4, types: ['e-flexbox'], omitted: [] }).mockResolvedValueOnce(failure('unsupported'));
    const client = createNativeClient({ postId: 69, send });
    expect((await client.capture(true)).ok).toBe(true); expect(client.hasCapture()).toBe(true);
    expect(await client.capture(true)).toEqual({ ok: false, code: 'unsupported' }); expect(client.hasCapture()).toBe(false);
  });
});

describe('clipboard no cliente isolado', () => {
  const captureReply = { ok: true, type: 'capture', tree: f01, siteurl: 'http://127.0.0.1:8086/index.php?rest_route=/', digest: '0123456789abcdef', elementCount: 4, types: ['e-flexbox', 'e-heading', 'e-paragraph', 'e-button'], omitted: [] };
  const pasteReply = { ok: true, type: 'paste', rootId: 'abc1234', index: 0, elementIds: ['abc1234'], styleIds: [], replayed: false, crossSite: true };
  const validText = JSON.stringify({ type: 'elementor', siteurl: 'http://127.0.0.1:8086/index.php?rest_route=/', elements: [f01] });

  it('cópia chama writeClipboard no mesmo turno do gesto, antes de qualquer await', async () => {
    const send = vi.fn().mockResolvedValue(captureReply);
    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    const client = createNativeClient({ postId: 9, send, writeClipboard });
    await client.capture(true);
    send.mockClear();
    const pending = client.copyCapture(true);
    expect(writeClipboard).toHaveBeenCalledTimes(1); // síncrono: ainda não houve await
    expect(send).not.toHaveBeenCalled(); // sem ida ao worker
    const text = writeClipboard.mock.calls[0]![0] as string;
    expect(JSON.parse(text)).toMatchObject({ type: 'elementor', siteurl: 'http://127.0.0.1:8086/index.php?rest_route=/' });
    expect(await pending).toMatchObject({ ok: true, value: { elementCount: 4, sourceOrigin: 'http://127.0.0.1:8086' } });
  });

  it('cópia sem gesto, sem captura ou recusada pelo navegador não é sucesso', async () => {
    const writeClipboard = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    const client = createNativeClient({ postId: 9, send: vi.fn().mockResolvedValue(captureReply), writeClipboard });
    expect(await client.copyCapture(true)).toEqual({ ok: false, code: 'no-capture' });
    await client.capture(true);
    expect(await client.copyCapture(false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(writeClipboard).not.toHaveBeenCalled();
    expect(await client.copyCapture(true)).toEqual({ ok: false, code: 'clipboard-write' });
  });

  it('colagem sintética não altera estado; inválida descarta a anterior; nada é enviado ao aceitar', () => {
    const send = vi.fn();
    const client = createNativeClient({ postId: 59, send, pageOrigin: 'http://127.0.0.1:8087' });
    expect(client.acceptPaste(validText, false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(client.hasPaste()).toBe(false);
    expect(client.acceptPaste(validText, true)).toMatchObject({ ok: true, value: { elementCount: 4, otherSite: true, sourceOrigin: 'http://127.0.0.1:8086' } });
    expect(client.hasPaste()).toBe(true);
    expect(client.acceptPaste('{"type":"page"}', false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(client.hasPaste()).toBe(true);
    expect(client.acceptPaste('{"type":"page"}', true)).toMatchObject({ ok: false, code: 'clipboard-invalid' });
    expect(client.hasPaste()).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('colar exige destino lido, consome a operação uma vez e respeita incerteza', async () => {
    const send = vi.fn().mockResolvedValueOnce(inspected).mockResolvedValueOnce(pasteReply).mockResolvedValueOnce(inspected).mockResolvedValueOnce(failure('timeout'));
    const client = createNativeClient({ postId: 59, send, pageOrigin: 'http://127.0.0.1:8087' });
    client.acceptPaste(validText, true);
    expect(await client.paste(true)).toEqual({ ok: false, code: 'no-target' });
    await client.inspect(true);
    const [a, b] = await Promise.all([client.paste(true), client.paste(true)]);
    expect(a).toMatchObject({ ok: true, value: { crossSite: true } });
    expect(b).toEqual({ ok: false, code: 'in-flight' });
    expect(await client.paste(true)).toEqual({ ok: false, code: 'already-done' });
    const sent = send.mock.calls[1]![0];
    expect(sent.action).toEqual({ type: 'paste', envelope: { siteurl: 'http://127.0.0.1:8086/index.php?rest_route=/', tree: expect.any(Object) }, target: { kind: 'document' } });
    await client.inspect(true);
    expect(await client.paste(true)).toEqual({ ok: false, code: 'timeout' });
    expect(client.hasPaste()).toBe(false);
    expect(await client.inspect(true)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('resposta de tipo trocado (insert no lugar de paste) é inválida e incerta', async () => {
    const send = vi.fn().mockResolvedValueOnce(inspected).mockResolvedValueOnce({ ...pasteReply, type: 'insert', crossSite: undefined });
    const client = createNativeClient({ postId: 59, send });
    client.acceptPaste(validText, true);
    await client.inspect(true);
    expect(await client.paste(true)).toEqual({ ok: false, code: 'invalid-reply' });
    expect(await client.inspect(true)).toEqual({ ok: false, code: 'uncertain' });
  });
});

describe('conferência no cliente', () => {
  const baselineReply = { ok: true, type: 'baseline', baseline: { nodes: [{ id: 'document', parent: '', children: [] }], styles: [] }, elementCount: 0 };
  const verifyReply = { ok: true, type: 'verify', rootId: 'abc1234', parent: 'document', index: 0, elementCount: 4, types: ['e-flexbox'], styleCount: 4, digest: '0123456789abcdef', omitted: [] };
  it('linha de base fica no content script; "nada colado" a mantém; conferência encontrada a consome', async () => {
    const send = vi.fn().mockResolvedValueOnce(baselineReply).mockResolvedValueOnce(failure('not-pasted')).mockResolvedValueOnce(verifyReply);
    const client = createNativeClient({ postId: 59, send });
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'no-baseline' });
    expect(await client.prepareVerify(false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect((await client.prepareVerify(true)).ok).toBe(true);
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'not-pasted' });
    expect(client.hasBaseline()).toBe(true);
    expect(await client.verifyPaste(true)).toMatchObject({ ok: true, value: { digest: '0123456789abcdef' } });
    expect(client.hasBaseline()).toBe(false);
    expect(send.mock.calls[2]![0].action).toEqual({ type: 'verify', baseline: baselineReply.baseline });
  });
});

describe('revisão QA: tipo de resposta, invalidação e preservação da base', () => {
  const baselineReply = { ok: true, type: 'baseline', baseline: { nodes: [{ id: 'document', parent: '', children: [] }], styles: [] }, elementCount: 0 };
  const verifyReply = { ok: true, type: 'verify', rootId: 'abc1234', parent: 'document', index: 0, elementCount: 4, types: ['e-flexbox'], styleCount: 4, digest: '0123456789abcdef', omitted: [] };
  const insertReply = { ok: true, type: 'insert', rootId: 'abc1234', index: 0, elementIds: ['abc1234'], styleIds: [], replayed: false };
  const capture = (siteurl: string | null) => ({ ok: true, type: 'capture', tree: f01, siteurl, digest: '0123456789abcdef', elementCount: 4, types: ['e-flexbox'], omitted: [] });

  it('inspect/capture/baseline/verify com resposta de outro tipo falham fechadas sem estado pronto', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(capture('http://127.0.0.1:8086/index.php?rest_route=/')) // inspect recebe capture
      .mockResolvedValueOnce(inspected) // capture recebe inspect
      .mockResolvedValueOnce(verifyReply) // baseline recebe verify
      .mockResolvedValueOnce(baselineReply) // baseline correta
      .mockResolvedValueOnce(baselineReply); // verify recebe baseline
    const client = createNativeClient({ postId: 59, send, writeClipboard: vi.fn() });
    expect(await client.inspect(true)).toEqual({ ok: false, code: 'invalid-reply' });
    expect(client.hasPrepared()).toBe(false);
    expect(await client.capture(true)).toEqual({ ok: false, code: 'invalid-reply' });
    expect(client.hasCapture()).toBe(false);
    expect(client.canCopy()).toBe(false);
    expect(await client.prepareVerify(true)).toEqual({ ok: false, code: 'invalid-reply' });
    expect(client.hasBaseline()).toBe(false);
    expect((await client.prepareVerify(true)).ok).toBe(true);
    expect(await client.verifyPaste(true)).toMatchObject({ ok: false, code: 'invalid-reply', detail: 'preparação mantida' });
    expect(client.hasBaseline()).toBe(true);
  });

  it('tentativa confiável de inserir/colar invalida a base; gesto sintético não', async () => {
    const send = vi.fn().mockResolvedValueOnce(baselineReply).mockResolvedValueOnce(inspected).mockResolvedValueOnce(insertReply);
    const client = createNativeClient({ postId: 59, send });
    await client.prepareVerify(true);
    expect(await client.insert({ kind: 'fixture', fixtureId: 'f01' }, false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(await client.paste(false)).toEqual({ ok: false, code: 'untrusted-gesture' });
    expect(client.hasBaseline()).toBe(true);
    await client.inspect(true);
    expect((await client.insert({ kind: 'fixture', fixtureId: 'f01' }, true)).ok).toBe(true);
    expect(client.hasBaseline()).toBe(false);
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'no-baseline' });
  });

  it('falhas transitórias mantêm a base e não criam incerteza; divergente consome', async () => {
    const send = vi.fn().mockResolvedValueOnce(baselineReply).mockResolvedValueOnce(failure('busy')).mockResolvedValueOnce(failure('timeout'))
      .mockRejectedValueOnce(new Error('worker')).mockResolvedValueOnce({ ok: false, type: 'failure', code: 'diverged', detail: 'roots 2' }).mockResolvedValue(inspected);
    const client = createNativeClient({ postId: 59, send });
    await client.prepareVerify(true);
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'busy', detail: 'preparação mantida' });
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'timeout', detail: 'preparação mantida' });
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'unreachable', detail: 'preparação mantida' });
    expect(client.hasBaseline()).toBe(true);
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'diverged', detail: 'roots 2' });
    expect(client.hasBaseline()).toBe(false);
    expect((await client.inspect(true)).ok).toBe(true); // leitura falha não travou escritas
  });

  it('incerteza de escrita já existente continua bloqueando a conferência', async () => {
    const send = vi.fn().mockResolvedValueOnce(baselineReply).mockResolvedValueOnce(inspected).mockResolvedValueOnce(failure('timeout'));
    const client = createNativeClient({ postId: 59, send });
    await client.prepareVerify(true);
    await client.inspect(true);
    expect(await client.insert({ kind: 'fixture', fixtureId: 'f01' }, true)).toEqual({ ok: false, code: 'timeout' });
    expect(await client.verifyPaste(true)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('captura sem siteurl serve para reinserir, mas a cópia entre sites é recusada sem escrever', async () => {
    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    const client = createNativeClient({ postId: 9, send: vi.fn().mockResolvedValue(capture(null)), writeClipboard });
    expect(await client.capture(true)).toMatchObject({ ok: true, value: { copyable: false } });
    expect(client.hasCapture()).toBe(true);
    expect(client.canCopy()).toBe(false);
    expect(await client.copyCapture(true)).toEqual({ ok: false, code: 'copy-unavailable' });
    expect(writeClipboard).not.toHaveBeenCalled();
  });
});
