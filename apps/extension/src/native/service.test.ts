import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeEditor } from '../test/fake-editor';
import { sanitizeAtomicTree, styleIds } from './atomic-subset';
import f01 from './fixtures/f01.json';
import { captureSelectionInPage, insertTreeInPage, inspectTargetInPage, pasteEnvelopeInPage, snapshotDocumentInPage } from './page-functions';
import { contentDigest } from './clipboard';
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
    const svc = service(async call => [{ frameId: 0, documentId: call.documentId, result: { ok: true, documentId: 58, sourceId: 'x', treeJson: `{"a":"${'x'.repeat(70 * 1024)}"}`, rest: 'http://127.0.0.1:8087/index.php?rest_route=/' } }]);
    expect(await svc.handle(msg({ type: 'capture' }), sender)).toEqual({ ok: false, code: 'unsupported', detail: 'limits $' });
  });

  it('siteurl relatada pela página fora da lista ou de outro laboratório não vira siteurl da cópia', async () => {
    for (const rest of [null, 'http://127.0.0.1:8086/index.php?rest_route=/', 'https://evil.example/wp-json/', 'http://127.0.0.1:8087/wp-json', 'http://127.0.0.1:8087/index.php?rest_route=/&_wpnonce=1', 'http://127.0.0.1:8087/wp-json/']) {
      const fake = createFakeEditor({ rest });
      fake.add(f01);
      fake.select(f01.id);
      const { exec } = realisticExecutor(fake);
      // Captura segue útil para reinserir, mas sem `siteurl`: a cópia entre sites fica indisponível.
      expect(await service(exec).handle(msg({ type: 'capture' }), sender)).toMatchObject({ ok: true, type: 'capture', siteurl: null });
    }
    const fake = createFakeEditor({ rest: 'http://127.0.0.1:8087/index.php?rest_route=/' });
    fake.add(f01);
    fake.select(f01.id);
    const { exec } = realisticExecutor(fake);
    expect(await service(exec).handle(msg({ type: 'capture' }), sender)).toMatchObject({ ok: true, siteurl: 'http://127.0.0.1:8087/index.php?rest_route=/' });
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

describe('colagem do clipboard (paste nativo)', () => {
  const B59 = { ...sender, url: 'http://127.0.0.1:8087/wp-admin/post.php?post=59&action=elementor' };
  const A_REST = 'http://127.0.0.1:8086/index.php?rest_route=/';
  const pasteMsg = (siteurl = A_REST, tree: unknown = f01, requestId = 'p'.repeat(32), target: unknown = { kind: 'document' }) =>
    msg({ type: 'paste', envelope: { siteurl, tree }, target }, requestId, 59);
  const setup = (opts: Parameters<typeof createFakeEditor>[0] = {}) => {
    const fake = createFakeEditor({ postId: 59, ...opts });
    const { exec, calls } = realisticExecutor(fake);
    return { fake, calls, svc: service(exec) };
  };

  it('cross-site: comando paste fixo, envelope nativo, import_from_json nativo e readback com IDs novos', async () => {
    const { fake, calls, svc } = setup();
    const reply = await svc.handle(pasteMsg(), B59);
    expect(reply).toMatchObject({ ok: true, type: 'paste', index: 0, crossSite: true, replayed: false });
    expect(calls.map(c => c.func)).toEqual([pasteEnvelopeInPage]);
    const run = fake.win.$e.calls[0];
    expect(run.command).toBe('document/elements/paste');
    expect(run.args.storageType).toBe('rawdata');
    expect(run.args.rebuild).toBe(true);
    const env = JSON.parse(run.args.data);
    expect(Object.keys(env)).toEqual(['type', 'siteurl', 'elements']);
    expect(env).toMatchObject({ type: 'elementor', siteurl: A_REST });
    expect(fake.ajaxCalls).toEqual([{ action: 'import_from_json', count: 1 }]);
    if (!reply.ok || reply.type !== 'paste') return;
    expect(reply.elementIds).not.toContain(f01.id);
    expect(reply.styleIds.some(id => styleIds(f01 as any).includes(id) || styleIds(env.elements[0]).includes(id))).toBe(false);
    expect(nativeReplySchema.safeParse(toWire(reply)).success).toBe(true);
  });

  it('mesmo site: sem AJAX, crossSite false; duas colagens não colidem', async () => {
    const { fake, svc } = setup();
    const first = await svc.handle(pasteMsg('http://127.0.0.1:8087/index.php?rest_route=/'), B59);
    const second = await svc.handle(pasteMsg('http://127.0.0.1:8087/index.php?rest_route=/', f01, 'q'.repeat(32)), B59);
    expect(first).toMatchObject({ ok: true, crossSite: false });
    expect(second).toMatchObject({ ok: true, index: 1 });
    expect(fake.ajaxCalls).toHaveLength(0);
    if (!first.ok || !second.ok || first.type !== 'paste' || second.type !== 'paste') return;
    expect(second.elementIds.some(id => first.elementIds.includes(id))).toBe(false);
    expect(second.styleIds.some(id => first.styleIds.includes(id))).toBe(false);
  });

  it('só A9/B59 aceitam colagem; outras páginas-piloto e protegidas recusam sem executar', async () => {
    const { calls, svc } = setup();
    const b58 = { ...sender };
    expect(await svc.handle(msg({ type: 'paste', envelope: { siteurl: A_REST, tree: f01 }, target: { kind: 'document' } }), b58)).toEqual({ ok: false, code: 'protected-post' });
    expect(await svc.handle(pasteMsg(), { ...B59, url: 'http://127.0.0.1:8087/wp-admin/post.php?post=25&action=elementor' })).toEqual({ ok: false, code: 'protected-post' });
    expect(calls).toHaveLength(0);
  });

  it('siteurl fora da lista, árvore sem suporte e envelope com campos extras: recusa sem executar', async () => {
    const { calls, svc } = setup();
    expect(await svc.handle(pasteMsg('https://evil.example/wp-json/'), B59)).toEqual({ ok: false, code: 'unsupported', detail: 'siteurl' });
    const image = JSON.parse(JSON.stringify(f01));
    image.elements[0].widgetType = 'e-image';
    expect(await svc.handle(pasteMsg(A_REST, image), B59)).toMatchObject({ ok: false, code: 'unsupported' });
    expect(await svc.handle(msg({ type: 'paste', envelope: { siteurl: A_REST, tree: f01, type: 'elementor' }, target: { kind: 'document' } }, 'p'.repeat(32), 59), B59)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'paste', envelope: { siteurl: A_REST, tree: f01 }, target: { kind: 'document' }, command: 'x' }, 'p'.repeat(32), 59), B59)).toEqual({ ok: false, code: 'rejected' });
    expect(calls).toHaveLength(0);
  });

  it('recusa do import_from_json (paste devolve false) fica incerta e bloqueia o documento', async () => {
    const { fake, svc } = setup({ pasteMode: 'ajax-fail' });
    expect(await svc.handle(pasteMsg(), B59)).toEqual({ ok: false, code: 'no-change', detail: 'paste-refused' });
    expect(fake.rootIds()).toEqual([]);
    expect(await svc.handle(msg({ type: 'inspect' }, 'i'.repeat(32), 59), B59)).toEqual({ ok: false, code: 'uncertain' });
    expect(await svc.handle(pasteMsg(A_REST, f01, 'z'.repeat(32)), B59)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('sem hook after-paste ativo: falha antes de executar, sem incerteza', async () => {
    const { fake, svc } = setup({ pasteHook: false });
    expect(await svc.handle(pasteMsg(), B59)).toEqual({ ok: false, code: 'style-hook' });
    expect(fake.win.$e.calls).toHaveLength(0);
    expect(await svc.handle(msg({ type: 'inspect' }, 'i'.repeat(32), 59), B59)).toMatchObject({ ok: true });
  });

  it('estilos não remapeados, navegação e exceção após o comando: readback falha e fica incerto', async () => {
    for (const pasteMode of ['keep-style-ids', 'navigate', 'throw'] as const) {
      const { svc } = setup({ pasteMode });
      const reply = await svc.handle(pasteMsg(), B59);
      expect(reply.ok).toBe(false);
      expect(await svc.handle(msg({ type: 'inspect' }, 'i'.repeat(32), 59), B59)).toEqual({ ok: false, code: 'uncertain' });
    }
  });

  it('replay do mesmo requestId devolve o resultado lembrado sem colar de novo; conteúdo diferente é recusado', async () => {
    const { fake, svc } = setup();
    const first = await svc.handle(pasteMsg(), B59);
    const again = await svc.handle(pasteMsg(), B59);
    expect(again).toEqual({ ...first, replayed: true });
    expect(fake.rootIds()).toHaveLength(1);
    expect(await svc.handle(pasteMsg('http://127.0.0.1:8087/index.php?rest_route=/'), B59)).toEqual({ ok: false, code: 'rejected' });
  });

  it('concorrência: segunda escrita no mesmo documento enquanto a primeira está pendente recebe busy', async () => {
    const fake = createFakeEditor({ postId: 59 });
    g.window = fake.win;
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const exec: ExecuteInMain = async call => {
      await gate;
      return [{ frameId: 0, documentId: call.documentId, result: await (call.func as (a: unknown) => unknown)(call.args[0]) }];
    };
    const svc = service(exec);
    const first = svc.handle(pasteMsg(), B59);
    expect(await svc.handle(pasteMsg(A_REST, f01, 'k'.repeat(32)), B59)).toEqual({ ok: false, code: 'busy' });
    expect(await svc.handle(msg({ type: 'insert', source: { kind: 'fixture', fixtureId: 'f01' }, target: { kind: 'document' } }, 'm'.repeat(32), 59), B59)).toEqual({ ok: false, code: 'busy' });
    release();
    expect(await first).toMatchObject({ ok: true });
    expect(fake.rootIds()).toHaveLength(1);
  });

  it('destino removido entre leitura e colagem: falha fechada sem executar o comando', async () => {
    const { fake, svc } = setup();
    expect(await svc.handle(pasteMsg(A_REST, f01, 'p'.repeat(32), { kind: 'container', id: 'gone123' }), B59)).toEqual({ ok: false, code: 'target' });
    expect(fake.win.$e.calls).toHaveLength(0);
  });

  it('URL REST do destino relatada fora do laboratório do remetente invalida o readback', async () => {
    const { svc } = setup({ rest: 'http://127.0.0.1:8086/index.php?rest_route=/' });
    expect(await svc.handle(pasteMsg('http://127.0.0.1:8087/index.php?rest_route=/'), B59)).toEqual({ ok: false, code: 'readback', detail: 'page-rest' });
  });
});

describe('conferência só de leitura da colagem nativa', () => {
  const B59 = { ...sender, url: 'http://127.0.0.1:8087/wp-admin/post.php?post=59&action=elementor' };
  const A_REST = 'http://127.0.0.1:8086/index.php?rest_route=/';
  const at = (n: number) => String(n).padStart(32, 'v');
  const setup = (opts: Parameters<typeof createFakeEditor>[0] = {}) => {
    const fake = createFakeEditor({ postId: 59, ...opts });
    const { exec, calls } = realisticExecutor(fake);
    return { fake, calls, svc: service(exec) };
  };
  /** O que o diálogo "Paste from other site" faria: paste nativo rawdata, fora da extensão. */
  const nativePaste = (fake: ReturnType<typeof createFakeEditor>, container: any = fake.doc.container, tree: unknown = f01) =>
    fake.win.$e.run('document/elements/paste', { container, storageType: 'rawdata', data: JSON.stringify({ type: 'elementor', siteurl: A_REST, elements: [tree] }), at: container.model.children.length, rebuild: true });
  const base = async (svc: ReturnType<typeof service>) => {
    const reply = await svc.handle(msg({ type: 'baseline' }, at(1), 59), B59);
    if (!reply.ok || reply.type !== 'baseline') throw new Error('baseline');
    return reply.baseline;
  };

  it('aprova uma raiz nova com IDs novos, irmãos preservados e a mesma impressão da origem; sem $e.run', async () => {
    const { fake, calls, svc } = setup();
    fake.add({ id: 'old0001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    const b = await base(svc);
    await nativePaste(fake);
    const runsBefore = fake.win.$e.calls.length;
    const reply = await svc.handle(msg({ type: 'verify', baseline: b }, at(2), 59), B59);
    expect(reply).toMatchObject({ ok: true, type: 'verify', parent: 'document', index: 1, elementCount: 4, styleCount: 4 });
    expect(fake.win.$e.calls.length).toBe(runsBefore);
    expect(calls.every(c => c.func === snapshotDocumentInPage)).toBe(true);
    const sanitized = sanitizeAtomicTree(f01);
    if (!sanitized.ok || !reply.ok || reply.type !== 'verify') throw new Error('x');
    expect(reply.digest).toBe(await contentDigest(sanitized.tree));
    expect(nativeReplySchema.safeParse(toWire(reply)).success).toBe(true);
  });

  it('dentro de contêiner existente: pai e posição corretos', async () => {
    const { fake, svc } = setup();
    const host = fake.add({ id: 'host001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [{ id: 'kid0001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] }] });
    const b = await base(svc);
    await nativePaste(fake, host);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(2), 59), B59)).toMatchObject({ ok: true, parent: 'host001', index: 1 });
  });

  it('nada colado, duas colagens, remoção, reordenação e estilos repetidos não são aprovados', async () => {
    let { fake, svc } = setup();
    let b = await base(svc);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(2), 59), B59)).toEqual({ ok: false, code: 'not-pasted' });
    await nativePaste(fake);
    await nativePaste(fake);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(3), 59), B59)).toEqual({ ok: false, code: 'diverged', detail: 'roots 2' });

    ({ fake, svc } = setup());
    fake.add({ id: 'old0001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    fake.add({ id: 'old0002', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    b = await base(svc);
    fake.doc.container.model.children.reverse();
    await nativePaste(fake);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(4), 59), B59)).toEqual({ ok: false, code: 'diverged', detail: 'siblings' });
    fake.doc.container.model.children.splice(0, 1);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(5), 59), B59)).toEqual({ ok: false, code: 'diverged', detail: 'removed' });

    ({ fake, svc } = setup({ pasteMode: 'keep-style-ids' }));
    await nativePaste(fake);
    b = await base(svc);
    await nativePaste(fake);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(6), 59), B59)).toEqual({ ok: false, code: 'diverged', detail: 'style-id-reused' });
  });

  it('subárvore colada fora do subconjunto é recusada mesmo sem ter sido escrita pela extensão', async () => {
    const { fake, svc } = setup();
    const b = await base(svc);
    const image = JSON.parse(JSON.stringify(f01));
    image.elements[0].widgetType = 'e-image';
    await nativePaste(fake, fake.doc.container, image);
    expect(await svc.handle(msg({ type: 'verify', baseline: b }, at(2), 59), B59)).toMatchObject({ ok: false, code: 'unsupported' });
  });

  it('linha de base forjada/malformada e páginas fora do módulo são recusadas sem executar', async () => {
    const { calls, svc } = setup();
    expect(await svc.handle(msg({ type: 'verify', baseline: { nodes: [], styles: [] } }, at(2), 59), B59)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'verify', baseline: { nodes: [{ id: 'abc', parent: '', children: [] }], styles: [] } }, at(2), 59), B59)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'verify', baseline: { nodes: [{ id: 'document', parent: '', children: ['<x>'] }], styles: [] } }, at(2), 59), B59)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(msg({ type: 'baseline' }, at(3), 58), sender)).toEqual({ ok: false, code: 'protected-post' });
    expect(calls).toHaveLength(0);
  });
});

describe('revisão QA: dependência oculta, estilos preexistentes, códigos honestos, localhost', () => {
  const B59 = { ...sender, url: 'http://127.0.0.1:8087/wp-admin/post.php?post=59&action=elementor' };
  const A_REST = 'http://127.0.0.1:8086/index.php?rest_route=/';
  const at = (n: number) => String(n).padStart(32, 'w');

  it('colagem assistida em contêiner explícito sem clipboard nativo no destino: rebuild, dentro do contêiner, sem wrapper', async () => {
    const fake = createFakeEditor({ postId: 59, nativeClipboard: false });
    const host = fake.add({ id: 'host001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [{ id: 'kid0001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] }] });
    const { exec } = realisticExecutor(fake);
    const reply = await service(exec).handle(msg({ type: 'paste', envelope: { siteurl: A_REST, tree: f01 }, target: { kind: 'container', id: 'host001' } }, at(1), 59), B59);
    expect(reply).toMatchObject({ ok: true, type: 'paste', index: 1 });
    const run = fake.win.$e.calls.at(-1);
    expect(run.args.rebuild).toBe(true);
    expect(run.args.container).toBe(host);
    expect(host.model.children.map((m: any) => m.get('elType'))).toEqual(['e-flexbox', 'e-flexbox']);
    expect(fake.rootIds()).toEqual(['host001']);
  });

  it('o mesmo comando sem rebuild seria recusado pelo estado oculto do destino (modelo da dependência)', async () => {
    const fake = createFakeEditor({ postId: 59, nativeClipboard: false });
    const data = JSON.stringify({ type: 'elementor', siteurl: A_REST, elements: [f01] });
    expect(await fake.win.$e.run('document/elements/paste', { container: fake.doc.container, storageType: 'rawdata', data, at: 0 })).toBe(false);
    const primed = createFakeEditor({ postId: 59, nativeClipboard: true });
    expect(await primed.win.$e.run('document/elements/paste', { container: primed.doc.container, storageType: 'rawdata', data, at: 0 })).not.toBe(false);
  });

  it('duplicatas de estilo PREEXISTENTES não reprovam uma colagem nova com estilos únicos', async () => {
    const fake = createFakeEditor({ postId: 59 });
    const dup = { 'e-old0001-dup0001': { id: 'e-old0001-dup0001', label: 'local', type: 'class', variants: [] } };
    fake.add({ id: 'old0001', elType: 'e-flexbox', settings: {}, styles: dup, elements: [] });
    fake.add({ id: 'old0002', elType: 'e-flexbox', settings: {}, styles: dup, elements: [] });
    const { exec } = realisticExecutor(fake);
    const svc = service(exec);
    const base = await svc.handle(msg({ type: 'baseline' }, at(1), 59), B59);
    if (!base.ok || base.type !== 'baseline') throw new Error('baseline');
    await fake.win.$e.run('document/elements/paste', { container: fake.doc.container, storageType: 'rawdata', data: JSON.stringify({ type: 'elementor', siteurl: A_REST, elements: [f01] }), at: 2, rebuild: true });
    expect(await svc.handle(msg({ type: 'verify', baseline: base.baseline }, at(2), 59), B59)).toMatchObject({ ok: true, type: 'verify', index: 2 });
  });

  it('subárvore nova grande demais vira too-large; ID preexistente fora do formato vira unsupported, não too-large', async () => {
    const fake = createFakeEditor({ postId: 59 });
    const { exec } = realisticExecutor(fake);
    const svc = service(exec);
    const base = await svc.handle(msg({ type: 'baseline' }, at(1), 59), B59);
    if (!base.ok || base.type !== 'baseline') throw new Error('baseline');
    const big = JSON.parse(JSON.stringify(f01));
    big.elements[1].settings.paragraph.value = 'x'.repeat(70 * 1024);
    fake.add(big);
    expect(await svc.handle(msg({ type: 'verify', baseline: base.baseline }, at(2), 59), B59)).toEqual({ ok: false, code: 'too-large', detail: 'fresh-subtree' });
    const odd = createFakeEditor({ postId: 59 });
    odd.add({ id: 'Bad_Id', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    const r2 = realisticExecutor(odd);
    expect(await service(r2.exec).handle(msg({ type: 'baseline' }, at(3), 59), B59)).toEqual({ ok: false, code: 'unsupported', detail: 'snapshot-ids' });
  });

  it('clipboard só por 127.0.0.1: localhost recusa colagem/conferência antes de executar', async () => {
    const { calls, exec } = realisticExecutor(createFakeEditor({ postId: 59, href: 'http://localhost:8087/wp-admin/post.php?post=59&action=elementor' }));
    const svc = service(exec);
    const local = { ...B59, origin: 'http://localhost:8087', url: 'http://localhost:8087/wp-admin/post.php?post=59&action=elementor' };
    expect(await svc.handle(msg({ type: 'baseline' }, at(1), 59), local)).toEqual({ ok: false, code: 'protected-post' });
    expect(await svc.handle(msg({ type: 'paste', envelope: { siteurl: A_REST, tree: f01 }, target: { kind: 'document' } }, at(2), 59), local)).toEqual({ ok: false, code: 'protected-post' });
    expect(calls).toHaveLength(0);
  });
});
