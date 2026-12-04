import { afterEach, describe, expect, it } from 'vitest';
import { asSerialized, createFakeEditor } from '../test/fake-editor';
import f01 from './fixtures/f01.json';
import { captureSelectionInPage, insertTreeInPage, inspectTargetInPage, pasteEnvelopeInPage } from './page-functions';

// Funções MAIN executadas a partir do texto serializado (como `executeScript({func})`), contra um
// editor falso. Prova autocontenção e falha fechada; não prova o Elementor real.
const g = globalThis as any;
afterEach(() => {
  delete g.window;
});
const install = (fake: ReturnType<typeof createFakeEditor>) => {
  g.window = fake.win;
};
const inspect = asSerialized(inspectTargetInPage);
const insert = asSerialized(insertTreeInPage);
const capture = asSerialized(captureSelectionInPage);
const treeJson = JSON.stringify(f01);

describe('autocontenção', () => {
  it.each([
    ['inspect', inspectTargetInPage],
    ['insert', insertTreeInPage],
    ['capture', captureSelectionInPage],
    ['paste', pasteEnvelopeInPage],
  ])('%s não referencia identificadores do módulo nem executa texto', (_name, fn) => {
    const text = fn.toString();
    expect(() => asSerialized(fn)).not.toThrow();
    for (const forbidden of ['eval(', 'new Function', 'import(', 'fetch(', 'XMLHttpRequest', 'postMessage', 'addEventListener', 'chrome.', 'browser.']) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('o único comando nativo é fixo no corpo', () => {
    const text = insertTreeInPage.toString();
    expect(text.match(/\$e\.run\(/g)).toHaveLength(1);
    expect(text).toMatch(/\$e\.run\(\s*["']document\/elements\/import["']/);
    const pasteText = pasteEnvelopeInPage.toString();
    expect(pasteText.match(/\$e\.run\(/g)).toHaveLength(1);
    expect(pasteText).toMatch(/\$e\.run\(\s*["']document\/elements\/paste["']/);
    // Não lê nem escreve clipboard, nonce, cookie ou ajax por conta própria.
    for (const forbidden of ['clipboard', 'nonce', 'cookie', 'ajax', 'execCommand', 'localStorage']) expect(pasteText).not.toContain(forbidden);
  });

  it('paste serializado: envelope recusado pelo comando sem mudança vira refused; destino ausente não executa', async () => {
    const paste = asSerialized(pasteEnvelopeInPage);
    const fake = createFakeEditor({ postId: 59, href: 'http://127.0.0.1:8087/wp-admin/post.php?post=59&action=elementor' });
    install(fake);
    expect(await paste({ postId: 59, target: { kind: 'document' }, envelopeJson: JSON.stringify({ type: 'page', elements: [f01] }), maxIds: 256 })).toEqual({ ok: false, code: 'refused' });
    // Raiz widget criaria wrapper no ramo rebuild: recusada antes do comando.
    const widgetRoot = JSON.stringify({ type: 'elementor', siteurl: 'x', elements: [{ ...f01.elements[0] }] });
    expect(await paste({ postId: 59, target: { kind: 'document' }, envelopeJson: widgetRoot, maxIds: 256 })).toEqual({ ok: false, code: 'target' });
    expect(fake.win.$e.calls.filter((c: any) => c.command === 'document/elements/paste')).toHaveLength(1);
    expect(await paste({ postId: 59, target: { kind: 'container', id: 'nope' }, envelopeJson: '{}', maxIds: 256 })).toEqual({ ok: false, code: 'target' });
    expect(await paste({ postId: 58, target: { kind: 'document' }, envelopeJson: '{}', maxIds: 256 })).toEqual({ ok: false, code: 'location' });
  });
});

describe('inspectTargetInPage', () => {
  it('documento sem seleção', () => {
    const fake = createFakeEditor();
    install(fake);
    expect(inspect({ postId: 58 })).toEqual({ ok: true, documentId: 58, target: { kind: 'document', childCount: 0 }, selection: 'none' });
  });

  it('contêiner selecionado do documento corrente', () => {
    const fake = createFakeEditor();
    fake.add({ id: 'aaa1111', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    fake.select('aaa1111');
    install(fake);
    expect(inspect({ postId: 58 })).toMatchObject({ ok: true, target: { kind: 'container', id: 'aaa1111', elType: 'e-flexbox', childCount: 0 }, selection: 'container' });
  });

  it('widget selecionado cai para o documento e informa', () => {
    const fake = createFakeEditor();
    fake.add({ id: 'aaa1111', elType: 'widget', widgetType: 'e-heading', settings: {}, styles: {} });
    fake.select('aaa1111');
    install(fake);
    expect(inspect({ postId: 58 })).toMatchObject({ ok: true, target: { kind: 'document' }, selection: 'unsupported' });
  });

  it('URL ou documento de outro post é recusado', () => {
    install(createFakeEditor({ href: 'http://127.0.0.1:8087/wp-admin/post.php?post=59&action=elementor' }));
    expect(inspect({ postId: 58 })).toEqual({ ok: false, code: 'location' });
    const fake = createFakeEditor();
    fake.switchDocument();
    install(fake);
    expect(inspect({ postId: 58 })).toEqual({ ok: false, code: 'document' });
  });

  it('globais ausentes ou hostis falham fechado', () => {
    g.window = { location: { href: 'http://127.0.0.1:8087/wp-admin/post.php?post=58&action=elementor' } };
    expect(inspect({ postId: 58 })).toEqual({ ok: false, code: 'capability' });
    g.window = { location: { href: 'http://127.0.0.1:8087/wp-admin/post.php?post=58&action=elementor' }, get elementor() { throw new Error('x'); } };
    expect(inspect({ postId: 58 })).toEqual({ ok: false, code: 'exception' });
  });
});

describe('insertTreeInPage', () => {
  it('insere no fim do destino e devolve readback em texto JSON', async () => {
    const fake = createFakeEditor();
    fake.add({ id: 'pre0001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    install(fake);
    const out = await insert({ postId: 58, target: { kind: 'document' }, treeJson, maxIds: 100 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.index).toBe(1);
    expect(out.before).toEqual(['pre0001']);
    expect(out.after).toHaveLength(2);
    expect(out.after[0]).toBe('pre0001');
    expect(out.returned).toEqual([out.after[1]]);
    const inserted = JSON.parse(out.insertedJson!);
    expect(inserted.id).toBe(out.after[1]);
    const call = fake.win.$e.calls[0];
    expect(call.args.options).toEqual({ at: 1, clone: true, edit: false });
    expect(call.args.container).toBe(fake.win.elementor.getContainer('document'));
  });

  it('insere dentro do contêiner explícito', async () => {
    const fake = createFakeEditor();
    fake.add({ id: 'box0001', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    install(fake);
    const out = await insert({ postId: 58, target: { kind: 'container', id: 'box0001' }, treeJson, maxIds: 100 });
    expect(out).toMatchObject({ ok: true, index: 0, before: [] });
    expect(fake.rootIds()).toEqual(['box0001']);
  });

  it.each([
    ['hook de remapeamento ausente', { hook: false }, 'style-hook'],
    ['comando lança antes de alterar', { importMode: 'throw' as const }, 'exception-after-run'],
    ['comando não altera', { importMode: 'noop' as const }, 'no-change'],
    ['documento troca durante a operação', { importMode: 'navigate' as const }, 'navigated'],
  ])('%s', async (_label, options, code) => {
    const fake = createFakeEditor(options);
    install(fake);
    const out = await insert({ postId: 58, target: { kind: 'document' }, treeJson, maxIds: 100 });
    expect(out).toEqual({ ok: false, code });
  });

  it('destino inexistente, de outro documento ou que não é contêiner é recusado sem executar', async () => {
    const fake = createFakeEditor();
    fake.add({ id: 'wid0001', elType: 'widget', widgetType: 'e-heading', settings: {}, styles: {} });
    install(fake);
    for (const id of ['gone001', 'wid0001']) {
      expect(await insert({ postId: 58, target: { kind: 'container', id }, treeJson, maxIds: 100 })).toEqual({ ok: false, code: 'target' });
    }
    expect(fake.win.$e.calls).toHaveLength(0);
  });

  it('documento grande demais para conferência é recusado antes de executar', async () => {
    const fake = createFakeEditor();
    for (let i = 0; i < 5; i++) fake.add({ id: `big000${i}`, elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
    install(fake);
    expect(await insert({ postId: 58, target: { kind: 'document' }, treeJson, maxIds: 3 })).toEqual({ ok: false, code: 'target' });
    expect(fake.win.$e.calls).toHaveLength(0);
  });
});

describe('captureSelectionInPage', () => {
  it('serializa só a seleção única, sem cache HTML nem estado de UI', () => {
    const fake = createFakeEditor();
    fake.add({ ...f01, htmlCache: '<div>render</div>', editSettings: { a: 1 } });
    fake.select(f01.id);
    install(fake);
    const out = capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 65536 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.sourceId).toBe(f01.id);
    expect(out.treeJson).not.toContain('render');
    expect(out.treeJson).not.toContain('editSettings');
  });

  it('sem seleção, seleção múltipla, limites e documento errado falham fechado', () => {
    const fake = createFakeEditor();
    fake.add(f01);
    install(fake);
    expect(capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 65536 })).toEqual({ ok: false, code: 'selection' });
    fake.select(f01.id);
    expect(capture({ postId: 58, maxElements: 3, maxDepth: 6, maxBytes: 65536 })).toEqual({ ok: false, code: 'too-large' });
    expect(capture({ postId: 58, maxElements: 40, maxDepth: 1, maxBytes: 65536 })).toEqual({ ok: false, code: 'too-large' });
    expect(capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 100 })).toEqual({ ok: false, code: 'too-large' });
    fake.select('document');
    expect(capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 65536 })).toEqual({ ok: false, code: 'selection' });
    fake.switchDocument();
    expect(capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 65536 })).toEqual({ ok: false, code: 'document' });
  });
});


it('funções MAIN recusam caminho/origem alterados, não apenas os parâmetros post/action', async () => {
  for (const href of ['http://127.0.0.1:8087/not-editor?post=58&action=elementor', 'http://example.test/wp-admin/post.php?post=58&action=elementor']) {
    const fake = createFakeEditor({ href }); install(fake);
    expect(inspect({ postId: 58 })).toEqual({ ok: false, code: 'location' });
    expect(await insert({ postId: 58, treeJson, target: { kind: 'document' }, maxIds: 100 })).toEqual({ ok: false, code: 'location' });
    expect(capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 65536 })).toEqual({ ok: false, code: 'location' });
    expect(fake.win.$e.calls).toHaveLength(0);
  }
});
it('widget sem suporte é recusado antes de serializar dados potencialmente sensíveis', () => {
  const fake = createFakeEditor(); const t: any = JSON.parse(treeJson); t.elements[0].widgetType = 'form';
  const c = fake.add(t); fake.select(t.id); install(fake);
  let serialized = false; const original = c.model.toJSON.bind(c.model);
  c.model.toJSON = (...args: any[]) => { serialized = true; return original(...args); };
  expect(capture({ postId: 58, maxElements: 40, maxDepth: 6, maxBytes: 65536 })).toEqual({ ok: false, code: 'unsupported' });
  expect(serialized).toBe(false);
});
