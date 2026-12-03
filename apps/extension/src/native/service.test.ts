import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeEditor } from '../test/fake-editor';
import { styleIds } from './atomic-subset';
import f01 from './fixtures/f01.json';
import { captureSelectionInPage, insertTreeInPage, inspectTargetInPage } from './page-functions';
import { NATIVE_CHANNEL, nativeReplySchema, toWire } from './protocol';
import { createNativeService, type ExecuteInMain, type InjectionResultLike } from './service';

const EXT = 'abcdefghijklmnopabcdefghijklmnop';
const DOC = '2F1B3D4C5E6F708192A3B4C5D6E7F801';
const sender = { id: EXT, tab: { id: 7 }, frameId: 0, documentId: DOC, origin: 'http://127.0.0.1:8087', url: 'http://127.0.0.1:8087/wp-admin/post.php?post=58&action=elementor' };
const g = globalThis as any;
afterEach(() => {
  delete g.window;
});

const msg = (action: unknown, requestId = 'r'.repeat(32), postId = 58) => ({ channel: NATIVE_CHANNEL, v: 1, requestId, postId, action });
const insertFixture = (requestId = 'r'.repeat(32), target: unknown = { kind: 'document' }) =>
  msg({ type: 'insert', source: { kind: 'fixture', fixtureId: 'f01' }, target }, requestId);

/** Executa a função pedida contra o editor falso, como o Chrome faria no frame 0 do documento. */
function realisticExecutor(fake = createFakeEditor()) {
  g.window = fake.win;
  const calls: Array<{ tabId: number; documentId: string; func: unknown; args: unknown[] }> = [];
  const exec: ExecuteInMain = async call => {
    calls.push(call);
    const result = await (call.func as (a: unknown) => unknown)(call.args[0]);
    return [{ frameId: 0, documentId: call.documentId, result }];
  };
  return { fake, calls, exec };
}

function service(exec: ExecuteInMain, timeoutMs = 1000) {
  return createNativeService({ extensionId: EXT, executeInMain: exec, fixtures: { f01 }, timeoutMs });
}

describe('remetente e mensagem', () => {
  it('recusa sem executar: remetente errado, mensagem forjada, campos extras, post divergente e excesso', async () => {
    const { exec, calls } = realisticExecutor();
    const svc = service(exec);
    expect(await svc.handle(msg({ type: 'inspect' }), { ...sender, frameId: 2 })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'inspect' }), { ...sender, id: 'other' })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle({ ...msg({ type: 'inspect' }), extra: 1 }, sender)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'run', command: 'document/save/default' }), sender)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'insert', source: { kind: 'script', code: 'x' }, target: { kind: 'document' } }), sender)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'insert', source: { kind: 'fixture', fixtureId: '../f01' }, target: { kind: 'document' } }), sender)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'inspect' }, 'r'.repeat(32), 59), sender)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle({ ...msg({ type: 'inspect' }), pad: 'x'.repeat(90 * 1024) }, sender)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'inspect' }), { ...sender, url: 'http://127.0.0.1:8087/wp-admin/post.php?post=25&action=elementor' })).toEqual({ ok: false, code: 'protected-post' });
    expect(calls).toHaveLength(0);
  });

  it('executa só funções empacotadas, no mundo do documento do remetente', async () => {
    const { exec, calls } = realisticExecutor();
    const svc = service(exec);
    await svc.handle(msg({ type: 'inspect' }), sender);
    await svc.handle(insertFixture(), sender);
    await svc.handle(msg({ type: 'capture' }), sender);
    expect(calls.map(c => c.func)).toEqual([inspectTargetInPage, insertTreeInPage, captureSelectionInPage]);
    expect(calls.every(c => c.tabId === 7 && c.documentId === DOC)).toBe(true);
  });
});

describe('inserção', () => {
  it('insere a fixture com IDs de estilo novos no payload e confere o readback', async () => {
    const { exec, calls, fake } = realisticExecutor();
    const svc = service(exec);
    const reply = await svc.handle(insertFixture(), sender);
    expect(reply).toMatchObject({ ok: true, type: 'insert', index: 0, replayed: false });
    if (!reply.ok || reply.type !== 'insert') return;
    expect(reply.elementIds).toHaveLength(4);
    expect(reply.elementIds).not.toContain(f01.id);
    expect(fake.rootIds()).toEqual([reply.rootId]);
    const sent = JSON.parse((calls[0]!.args[0] as { treeJson: string }).treeJson);
    const fixtureStyles = styleIds(f01 as any);
    expect(styleIds(sent).some(id => fixtureStyles.includes(id))).toBe(false);
    expect(reply.styleIds.some(id => fixtureStyles.includes(id) || styleIds(sent).includes(id))).toBe(false);
    expect(nativeReplySchema.safeParse(toWire(reply)).success).toBe(true);
  });

  it('mesma operação repetida devolve o resultado guardado sem executar de novo', async () => {
    const { exec, calls, fake } = realisticExecutor();
    const svc = service(exec);
    const first = await svc.handle(insertFixture('a'.repeat(32)), sender);
    const again = await svc.handle(insertFixture('a'.repeat(32)), sender);
    expect(again).toEqual({ ...first, replayed: true });
    expect(calls).toHaveLength(1);
    expect(fake.rootIds()).toHaveLength(1);
    const second = await svc.handle(insertFixture('b'.repeat(32)), sender);
    expect(second.ok).toBe(true);
    expect(fake.rootIds()).toHaveLength(2);
  });

  it('segunda operação concorrente no mesmo documento: busy, sem executar', async () => {
    let release!: (v: InjectionResultLike[]) => void;
    const exec: ExecuteInMain = vi.fn(() => new Promise<InjectionResultLike[]>(resolve => { release = resolve; }));
    const svc = service(exec);
    const pending = svc.handle(insertFixture('a'.repeat(32)), sender);
    await Promise.resolve();
    expect(await svc.handle(insertFixture('b'.repeat(32)), sender)).toEqual({ ok: false, code: 'busy' });
    expect(await svc.handle(insertFixture('a'.repeat(32)), sender)).toEqual({ ok: false, code: 'busy' });
    expect(exec).toHaveBeenCalledTimes(1);
    release([{ frameId: 0, documentId: DOC, result: { ok: false, code: 'no-change' } }]);
    expect(await pending).toEqual({ ok: false, code: 'no-change' });
  });

  it('timeout permanece bloqueado depois de inspeção e até se o resultado tardio chegar', async () => {
    vi.useFakeTimers();
    try {
      let release!: (value: InjectionResultLike[]) => void;
      const exec: ExecuteInMain = vi.fn(() => new Promise<InjectionResultLike[]>(resolve => { release = resolve; }));
      const svc = service(exec, 50);
      const pending = svc.handle(insertFixture('a'.repeat(32)), sender);
      await vi.advanceTimersByTimeAsync(60);
      expect(await pending).toEqual({ ok: false, code: 'timeout' });
      expect(await svc.handle(msg({ type: 'inspect' }), sender)).toEqual({ ok: false, code: 'uncertain' });
      expect(await svc.handle(insertFixture('b'.repeat(32)), sender)).toEqual({ ok: false, code: 'uncertain' });
      release([{ frameId: 0, documentId: DOC, result: { ok: false, code: 'no-change' } }]);
      await Promise.resolve();
      expect(await svc.handle(msg({ type: 'inspect' }), sender)).toEqual({ ok: false, code: 'uncertain' });
      expect(exec).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it.each([
    ['frame diferente de 0', [{ frameId: 1, documentId: DOC, result: {} }]],
    ['outro documento', [{ frameId: 0, documentId: 'OTHERDOC00000000', result: {} }]],
    ['nenhum resultado', []],
    ['vários resultados', [{ frameId: 0, documentId: DOC, result: {} }, { frameId: 0, documentId: DOC, result: {} }]],
  ])('InjectionResult inválido (%s) → incerto', async (_label, results) => {
    const exec: ExecuteInMain = vi.fn(async () => results as InjectionResultLike[]);
    const svc = service(exec);
    expect(await svc.handle(insertFixture('a'.repeat(32)), sender)).toEqual({ ok: false, code: 'injection' });
    expect(await svc.handle(insertFixture('b'.repeat(32)), sender)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('falha de injeção (documento navegou, aba fechou) → incerto', async () => {
    const svc = service(async () => { throw new Error('No frame with id'); });
    expect(await svc.handle(insertFixture(), sender)).toEqual({ ok: false, code: 'injection' });
  });

  it.each([
    ['estilos não remapeados pelo hook', 'keep-style-ids', 'style-id-not-remapped'],
    ['mais de uma raiz nova', 'two-roots', 'child-count'],
  ])('readback divergente: %s → falha + incerto', async (_label, importMode, detail) => {
    const { exec } = realisticExecutor(createFakeEditor({ importMode: importMode as any }));
    const svc = service(exec);
    expect(await svc.handle(insertFixture('a'.repeat(32)), sender)).toEqual({ ok: false, code: 'readback', detail });
    expect(await svc.handle(insertFixture('b'.repeat(32)), sender)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('readback com conteúdo diferente do enviado é falha', async () => {
    const svc = service(async call => {
      const input = call.args[0] as { treeJson: string };
      const tree = JSON.parse(input.treeJson);
      tree.id = 'new0001';
      tree.elements[0].settings.title.value = 'Adulterado';
      tree.elements.forEach((e: any, i: number) => { e.id = `new000${i + 2}`; });
      const restyle = (e: any) => { const s: any = {}; for (const [k, v] of Object.entries<any>(e.styles)) { const n = `${k}x`; s[n] = { ...v, id: n }; e.settings.classes.value = [n]; } e.styles = s; e.elements.forEach(restyle); };
      restyle(tree);
      return [{ frameId: 0, documentId: DOC, result: { ok: true, documentId: 58, index: 0, before: [], after: ['new0001'], idsBefore: [], stylesBefore: [], returned: ['new0001'], insertedJson: JSON.stringify(tree) } }];
    });
    expect(await svc.handle(insertFixture(), sender)).toEqual({ ok: false, code: 'readback', detail: 'tree' });
  });

  it('recusa antes de executar não deixa o documento incerto', async () => {
    const { exec } = realisticExecutor(createFakeEditor({ hook: false }));
    const svc = service(exec);
    expect(await svc.handle(insertFixture('a'.repeat(32)), sender)).toEqual({ ok: false, code: 'style-hook' });
    expect(await svc.handle(insertFixture('b'.repeat(32)), sender)).toEqual({ ok: false, code: 'style-hook' });
  });

  it('exceção depois do comando nativo → incerto', async () => {
    const { exec } = realisticExecutor(createFakeEditor({ importMode: 'throw' }));
    const svc = service(exec);
    expect(await svc.handle(insertFixture('a'.repeat(32)), sender)).toEqual({ ok: false, code: 'uncertain' });
    expect(await svc.handle(insertFixture('b'.repeat(32)), sender)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('captura reinserida passa de novo pelo sanitizador', async () => {
    const { exec, calls } = realisticExecutor();
    const svc = service(exec);
    const bad = JSON.parse(JSON.stringify(f01));
    bad.elements[0].widgetType = 'e-image';
    expect(await svc.handle(msg({ type: 'insert', source: { kind: 'capture', tree: bad }, target: { kind: 'document' } }), sender)).toEqual({ ok: false, code: 'unsupported', detail: 'widget-type $.elements[0]' });
    expect(calls).toHaveLength(0);
    expect((await svc.handle(msg({ type: 'insert', source: { kind: 'capture', tree: f01 }, target: { kind: 'document' } }), sender)).ok).toBe(true);
  });
});

describe('captura', () => {
  it('sanitiza fora do realm da página e recusa conteúdo sem suporte com motivo', async () => {
    const fake = createFakeEditor();
    const image = JSON.parse(JSON.stringify(f01));
    image.id = 'img0001';
    image.elements[0].widgetType = 'e-image';
    fake.add(f01);
    fake.add(image);
    const { exec } = realisticExecutor(fake);
    const svc = service(exec);
    fake.select(f01.id);
    expect(await svc.handle(msg({ type: 'capture' }), sender)).toMatchObject({ ok: true, type: 'capture', elementCount: 4, types: ['e-flexbox', 'e-heading', 'e-paragraph', 'e-button'] });
    fake.select('img0001');
    expect(await svc.handle(msg({ type: 'capture' }), sender)).toMatchObject({ ok: false, code: 'unsupported' });
  });

  it('JSON forjado pela página maior que o limite é recusado antes do parse', async () => {
    const svc = service(async call => [{ frameId: 0, documentId: call.documentId, result: { ok: true, documentId: 58, sourceId: 'x', treeJson: `{"a":"${'x'.repeat(70 * 1024)}"}` } }]);
    expect(await svc.handle(msg({ type: 'capture' }), sender)).toEqual({ ok: false, code: 'unsupported', detail: 'limits $' });
  });
});


describe('regressões do ledger e do readback', () => {
  it('mesmo requestId com destino diferente é recusado, sem reutilizar sucesso antigo', async () => {
    const { exec, calls } = realisticExecutor(); const svc = service(exec);
    expect((await svc.handle(insertFixture(), sender)).ok).toBe(true);
    expect(await svc.handle(insertFixture('r'.repeat(32), { kind: 'container', id: 'different' }), sender)).toEqual({ ok: false, code: 'rejected' });
    expect(calls).toHaveLength(1);
  });
  it('resultado de injeção excessivo é recusado antes de percorrer os campos', async () => {
    const svc = service(async () => [{ frameId: 0, documentId: DOC, result: { ok: true, pad: 'x'.repeat(90*1024) } }]);
    expect(await svc.handle(insertFixture(), sender)).toEqual({ ok: false, code: 'injection' });
    expect(await svc.handle(msg({ type: 'inspect' }), sender)).toEqual({ ok: false, code: 'uncertain' });
  });
  it('ID de estilo que já existia na página não confirma inserção', async () => {
    const { exec } = realisticExecutor();
    const svc = service(async call => {
      const rows = await exec(call); const result: any = rows[0]!.result;
      if (result.ok && result.insertedJson) result.stylesBefore = styleIds(JSON.parse(result.insertedJson));
      return rows;
    });
    expect(await svc.handle(insertFixture(), sender)).toMatchObject({ ok: false, code: 'readback', detail: 'style-id-not-remapped' });
  });
  it('pressão no limite de documentos não expulsa operações incertas', async () => {
    vi.useFakeTimers();
    try {
      const exec: ExecuteInMain = vi.fn(() => new Promise<InjectionResultLike[]>(() => {})); const svc = service(exec, 1);
      for (let i=0;i<64;i++) {
        const who = { ...sender, documentId: String(i).padStart(32, 'D') };
        const pending = svc.handle(insertFixture(), who);
        await vi.advanceTimersByTimeAsync(2); expect(await pending).toMatchObject({ ok: false, code: 'timeout' });
      }
      expect(await svc.handle(msg({ type: 'inspect' }), { ...sender, documentId: 'Z'.repeat(32) })).toEqual({ ok: false, code: 'busy' });
      expect(await svc.handle(insertFixture('b'.repeat(32)), { ...sender, documentId: String(0).padStart(32, 'D') })).toEqual({ ok: false, code: 'uncertain' });
      expect(exec).toHaveBeenCalledTimes(64);
    } finally { vi.useRealTimers(); }
  });
});
