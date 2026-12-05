import { afterEach, describe, expect, it, vi } from 'vitest';
import { asSerialized, createFakeEditor } from '../test/fake-editor';
import f01 from '../native/fixtures/f01.json';
import type { ExecuteInMain } from '../native/service';
import { captureGlobalSelectionInPage } from './capture-page';
import { globalsImportStepInPage } from './import-page';
import { GLOBALS_CHANNEL, globalsReplySchema, globalsToWire } from './protocol';
import { createGlobalsService, elementorUniqueLabel } from './service';
import { createFakeIdb } from '../test/fake-idb';
import { createIdbImportJournal, JOURNAL_DB_NAME, JOURNAL_TARGET } from './journal';

/** IndexedDB FALSO do ambiente atual; cada `service()` é uma nova instância do worker sobre ele. */
let idb = createFakeIdb();

/**
 * Testes de UNIDADE com editor e backend Elementor FALSOS. O backend emula de forma simplificada o
 * `keep_create` 4.4.2 (IDs novos, labels `DUP_…`, refs reescritas) e as rotas REST lidas; não
 * certifica o Elementor real. As funções MAIN rodam a partir do texto (`asSerialized`) e o
 * resultado passa por structuredClone, como no executeScript.
 */

const EXT = 'abcdefghijklmnopabcdefghijklmnop';
const g = globalThis as any;
afterEach(() => {
  delete g.window;
  vi.useRealTimers();
});

type Item = Record<string, any>;
type Mode = 'normal' | 'deny' | 'partial-error' | 'hang' | 'flatten' | 'no-rewrite' | 'touch-existing' | 'reuse-existing' | 'extra-class';

let seq = 0;
const nextHex = () => (0xc000000 + ++seq).toString(16);

const variant = (props: Item) => [{ meta: { breakpoint: 'desktop', state: null }, props, custom_css: null }];
const colorRef = (id: string) => ({ $$type: 'background', value: { color: { $$type: 'global-color-variable', value: id } } });

function createSite(init: { classes: Item[]; variables: Record<string, Item> }) {
  const site = {
    classes: new Map<string, Item>(init.classes.map(c => [c.id, structuredClone(c)])),
    order: init.classes.map(c => c.id),
    variables: structuredClone(init.variables) as Record<string, Item>,
    watermark: 5,
    mode: 'normal' as Mode,
    manageOptions: true,
    cacheClears: 0,
    calls: [] as Item[],
    events: [] as Item[],
  };
  const labelFor = (label: string, existing: string[]) => {
    if (!existing.includes(label)) return label;
    let candidate = `DUP_${label}`;
    let n = 1;
    while (existing.includes(candidate)) candidate = `DUP_${label}${n++}`;
    return candidate;
  };
  const rewriteVariables = (value: any, map: Record<string, string>): any => {
    if (Array.isArray(value)) return value.map(v => rewriteVariables(v, map));
    if (!value || typeof value !== 'object') return value;
    if (value.$$type === 'global-color-variable') return { ...value, value: map[value.value] ?? value.value };
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewriteVariables(v, map)]));
  };
  const rewriteContent = (node: Item, map: Record<string, string>): Item => ({
    ...node,
    settings: node.settings?.classes ? { ...node.settings, classes: { ...node.settings.classes, value: node.settings.classes.value.map((c: string) => map[c] ?? c) } } : node.settings,
    elements: (node.elements ?? []).map((child: Item) => rewriteContent(child, map)),
  });

  function process(data: Item, success: (r: unknown) => void, error: (e: unknown) => void) {
    if (site.mode === 'hang') return;
    if (site.mode === 'deny') return error({ message: 'Access denied.' });
    const content = JSON.parse(data.content);
    const classes = JSON.parse(data.global_classes);
    const vars = data.global_variables === null ? null : JSON.parse(data.global_variables);
    const varMap: Record<string, string> = {};
    if (vars) {
      for (const [id, item] of Object.entries<Item>(vars.data)) {
        const fresh = `e-gv-${nextHex()}`;
        site.variables[fresh] = { ...item, label: labelFor(item.label, Object.values(site.variables).map(v => v.label)) };
        varMap[id] = fresh;
      }
      site.watermark++;
    }
    if (site.mode === 'partial-error') return error({ message: 'Something went wrong' });
    if (site.mode === 'touch-existing') site.variables['e-gv-b000001']!.value = '#00ff00';
    const classMap: Record<string, string> = {};
    const added: Record<string, Item> = {};
    let flattened = 0;
    for (const id of classes.order) {
      const item = classes.items[id];
      if (site.mode === 'flatten') { flattened++; continue; }
      if (site.mode === 'reuse-existing') {
        const existing = [...site.classes.values()].find(c => c.label === item.label);
        if (existing) { classMap[id] = existing.id; continue; }
      }
      const fresh = `g-${nextHex()}`;
      const stored = { ...rewriteVariables(item, varMap), id: fresh, label: labelFor(item.label, [...site.classes.values()].map(c => c.label)) };
      site.classes.set(fresh, stored);
      site.order.push(fresh);
      added[fresh] = stored;
      classMap[id] = fresh;
    }
    if (site.mode === 'extra-class') {
      const other = `g-${nextHex()}`;
      site.classes.set(other, { id: other, label: 'someone-else', type: 'class', variants: variant({}) });
      site.order.push(other);
    }
    const out = site.mode === 'no-rewrite' ? content : content.map((n: Item) => rewriteContent(n, classMap));
    success({
      content: out,
      updated_global_classes: { added_items: added, added_items_order: Object.keys(added) },
      ...(vars ? { updated_global_variables: { data: structuredClone(site.variables), watermark: site.watermark } } : {}),
      ...(flattened ? { flattened_classes_count: flattened } : {}),
    });
  }

  const apiFetch = vi.fn(async (req: Item): Promise<any> => {
    const method = req.method ?? 'GET';
    site.calls.push({ method, path: req.path, ...(req.data ? { data: structuredClone(req.data) } : {}) });
    if (method === 'GET') {
      if (/^\/elementor\/v1\/global-classes\?context=(preview|frontend)$/.test(req.path)) {
        return { data: site.order.map(id => ({ id, label: site.classes.get(id)!.label })), meta: {} };
      }
      const styles = /^\/elementor\/v1\/global-classes\/styles\?ids=([a-z0-9,-]+)&context=(preview|frontend)$/.exec(req.path);
      if (styles) {
        const ids = styles[1]!.split(',');
        return { data: Object.fromEntries(ids.map(id => [id, site.classes.has(id) ? structuredClone(site.classes.get(id)) : null])), meta: { order: ids.filter(id => site.classes.has(id)) } };
      }
      if (req.path === '/elementor/v1/variables/list') {
        return { success: true, data: { variables: structuredClone(site.variables), total: Object.keys(site.variables).length, watermark: site.watermark } };
      }
    }
    if (method === 'PUT' && req.path === '/elementor/v1/variables/update') {
      if (!site.manageOptions) throw { code: 'rest_forbidden', message: 'Sorry, you are not allowed to do that.', data: { status: 403 } };
      const current = site.variables[req.data.id];
      if (!current) throw { code: 'variable_not_found', data: { status: 404 } };
      Object.assign(current, { label: req.data.label, value: req.data.value, type: req.data.type, updated_at: '2026-12-04 12:00:00' });
      site.watermark++;
      site.cacheClears++;
      return { success: true, data: { variable: { id: req.data.id, ...current }, watermark: site.watermark } };
    }
    throw new Error(`unexpected ${method} ${req.path}`);
  });
  const ajax = {
    addRequest: vi.fn((action: string, options: Item, immediately: boolean) => {
      site.calls.push({ ajax: action, data: structuredClone(options.data), immediately });
      if (action !== 'process_global_styles') return options.error?.('unknown action');
      setTimeout(() => process(options.data, options.success, options.error), 0);
    }),
  };
  return { site, apiFetch, ajax };
}

const SOURCE_CLASS = { id: 'g-a000001', label: 'wm-card', type: 'class', variants: variant({ background: colorRef('e-gv-a000001') }) };
const SOURCE_VARIABLE = { label: 'wm-color', value: '#1F6F5C', type: 'global-color-variable', order: 0 };

function editorFor(postId: number, origin: string, backend: ReturnType<typeof createSite>) {
  const fake = createFakeEditor({ postId, href: `${origin}/wp-admin/post.php?post=${postId}&action=elementor` });
  fake.doc.editor = { isChanged: false };
  fake.win.top = fake.win;
  fake.win.wp = { apiFetch: backend.apiFetch };
  // Sem acesso a configuração da sessão: ler `config` falharia o teste.
  fake.win.elementorCommon = Object.defineProperty({ ajax: backend.ajax }, 'config', { get() { throw new Error('config read'); } });
  fake.win.dispatchEvent = vi.fn((event: any) => { backend.site.events.push({ type: event.type, detail: event.detail }); return true; });
  fake.win.CustomEvent = CustomEvent;
  return fake;
}

function setup(options: { sourceVariables?: boolean; targetDirty?: boolean } = {}) {
  idb = createFakeIdb();
  seq = 0;
  const withVariables = options.sourceVariables !== false;
  const sourceClass = withVariables ? SOURCE_CLASS : { ...SOURCE_CLASS, variants: variant({ color: { $$type: 'color', value: '#123456' } }) };
  const a = createSite({ classes: [sourceClass], variables: withVariables ? { 'e-gv-a000001': SOURCE_VARIABLE } : {} });
  const b = createSite({
    classes: [{ id: 'g-b000001', label: 'wm-card', type: 'class', variants: variant({ color: { $$type: 'color', value: '#ff0000' } }) }],
    variables: {
      'e-gv-b000001': { label: 'wm-color', value: '#ff0000', type: 'global-color-variable', order: 0, created_at: '2026-12-01 10:00:00', updated_at: '2026-12-01 10:00:00' },
      'e-gv-b000002': { label: 'DUP_wm-color', value: '#00aa00', type: 'global-color-variable', order: 1 },
    },
  });
  const source = editorFor(66, 'http://127.0.0.1:8086', a);
  const tree = structuredClone(f01) as any;
  tree.version = '0.0';
  tree.settings.classes.value.push('g-a000001');
  source.add(tree);
  source.select(tree.id);
  const target = editorFor(135, 'http://127.0.0.1:8087', b);
  target.add({ id: 'b135keep', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
  if (options.targetDirty) target.doc.editor.isChanged = true;
  const tabs = new Map<number, ReturnType<typeof createFakeEditor>>([[1, source], [2, target]]);
  const calls: Array<{ tabId: number; func: unknown; arg: any }> = [];
  const hooks: { beforeStep?: (step: string) => void } = {};
  const exec: ExecuteInMain = async call => {
    calls.push({ tabId: call.tabId, func: call.func, arg: call.args[0] });
    const fake = tabs.get(call.tabId)!;
    g.window = fake.win;
    hooks.beforeStep?.((call.args[0] as any)?.step);
    const result = await asSerialized(call.func as (a: unknown) => unknown)(call.args[0]);
    return [{ frameId: 0, documentId: call.documentId, result: structuredClone(result) }];
  };
  return { a, b, source, target, exec, calls, hooks };
}

const DOC_A = 'A1B2C3D4E5F60718293A4B5C6D7E8F90';
const DOC_B = 'B1B2C3D4E5F60718293A4B5C6D7E8F90';
const senderA = { id: EXT, tab: { id: 1 }, frameId: 0, documentId: DOC_A, origin: 'http://127.0.0.1:8086', url: 'http://127.0.0.1:8086/wp-admin/post.php?post=66&action=elementor' };
const senderB = { id: EXT, tab: { id: 2 }, frameId: 0, documentId: DOC_B, origin: 'http://127.0.0.1:8087', url: 'http://127.0.0.1:8087/wp-admin/post.php?post=135&action=elementor' };
const message = (action: unknown, postId: number, requestId = 'r'.repeat(32)) => ({ channel: GLOBALS_CHANNEL, v: 1, requestId, postId, action });
const importAction = (bundle: unknown, finalizeCache = true, source: unknown = { origin: 'http://127.0.0.1:8086', postId: 66 }) =>
  ({ type: 'import', source, bundle, target: { kind: 'document' }, finalizeCache });

function service(exec: ExecuteInMain, timeoutMs = 2000, options: { journal?: boolean; journalTimeoutMs?: number } = {}) {
  return createGlobalsService({
    extensionId: EXT,
    executeInMain: exec,
    timeoutMs,
    ...(options.journal === false ? {} : { journal: createIdbImportJournal(idb.factory) }),
    ...(options.journalTimeoutMs ? { journalTimeoutMs: options.journalTimeoutMs } : {}),
  });
}

async function captured(env: ReturnType<typeof setup>, svc = service(env.exec)) {
  const reply = await svc.handle(message({ type: 'capture' }, 66), senderA);
  if (!reply.ok || reply.type !== 'capture') throw new Error(`capture failed: ${JSON.stringify(reply)}`);
  return { svc, bundle: reply.bundle as any, reply };
}

const preexisting = (b: ReturnType<typeof createSite>) => ({
  classes: structuredClone(b.site.classes.get('g-b000001')),
  variables: structuredClone({ one: b.site.variables['e-gv-b000001'], two: b.site.variables['e-gv-b000002'] }),
});
const writes = (b: ReturnType<typeof createSite>) => b.site.calls.filter(c => c.ajax || c.method !== 'GET');

describe('remetente, protocolo e páginas', () => {
  it('recusa sem executar: extensão/frame/documento/URL errados, páginas protegidas e mensagens fora do protocolo', async () => {
    const env = setup();
    const svc = service(env.exec);
    const capture = message({ type: 'capture' }, 66);
    expect(await svc.handle(capture, { ...senderA, id: 'other' })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(capture, { ...senderA, frameId: 3 })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(capture, { ...senderA, documentId: 'x' })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(capture, { ...senderA, origin: 'http://127.0.0.1:8087' })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(capture, { ...senderA, url: `${senderA.url}&foo=1` })).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(capture, { ...senderA, url: `${senderA.url}#x` })).toEqual({ ok: false, code: 'rejected' });
    for (const post of [5, 25, 32, 58]) {
      const url = `http://127.0.0.1:8087/wp-admin/post.php?post=${post}&action=elementor`;
      expect(await svc.handle(message({ type: 'capture' }, post), { ...senderB, url })).toEqual({ ok: false, code: 'protected-post' });
    }
    expect(await svc.handle({ ...capture, extra: 1 }, senderA)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(message({ type: 'run', command: 'document/save/publish' }, 66), senderA)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(message({ ...importAction({}), import_mode: 'match_site' }, 135), senderB)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(message({ ...importAction({}), target: { kind: 'container', id: 'b135keep' } }, 135), senderB)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle(message({ type: 'capture' }, 135), senderA)).toEqual({ ok: false, code: 'rejected' });
    expect(await svc.handle({ ...capture, pad: 'x'.repeat(90 * 1024) }, senderA)).toEqual({ ok: false, code: 'rejected' });
    expect(env.calls).toHaveLength(0);
  });

  it('import só na raiz de B135 por 127.0.0.1; A66/B134 e localhost não importam', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    env.calls.length = 0;
    expect(await svc.handle(message(importAction(bundle), 66), senderA)).toEqual({ ok: false, code: 'protected-post' });
    const b134 = { ...senderB, url: 'http://127.0.0.1:8087/wp-admin/post.php?post=134&action=elementor' };
    expect(await svc.handle(message(importAction(bundle), 134), b134)).toEqual({ ok: false, code: 'protected-post' });
    const local = { ...senderB, origin: 'http://localhost:8087', url: 'http://localhost:8087/wp-admin/post.php?post=135&action=elementor' };
    expect(await svc.handle(message(importAction(bundle), 135), local)).toEqual({ ok: false, code: 'protected-post' });
    expect(env.calls).toHaveLength(0);
  });
});

describe('import nativo keep_create (fluxo completo com fakes)', () => {
  it('cria globals novos, remapeia refs, preserva preexistentes, finaliza só variáveis novas e importa na raiz', async () => {
    const env = setup();
    const before = preexisting(env.b);
    const { svc, bundle } = await captured(env);
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toMatchObject({ ok: true, type: 'import', index: 1, cache: 'finalized', replayed: false });
    if (!reply.ok || reply.type !== 'import') return;
    expect(globalsReplySchema.safeParse(globalsToWire(reply)).success).toBe(true);

    // IDs globais novos; labels efetivos nativos; nada preexistente reutilizado.
    const newClass = reply.classMap['g-a000001']!;
    const newVariable = reply.variableMap['e-gv-a000001']!;
    expect(newClass).not.toBe('g-b000001');
    expect(['e-gv-b000001', 'e-gv-b000002']).not.toContain(newVariable);
    expect(reply.manifest).toEqual({
      classes: [{ id: newClass, label: 'DUP_wm-card', sourceId: 'g-a000001' }],
      variables: [{ id: newVariable, label: 'DUP_wm-color1', sourceId: 'e-gv-a000001' }],
      unattributed: 0,
    });
    expect(env.b.site.classes.get(newClass)!.variants[0].props.background.value.color.value).toBe(newVariable);
    expect(preexisting(env.b)).toEqual(before);

    // Escritas: um AJAX process_global_styles keep_create e um PUT same-value só na variável nova.
    const w = writes(env.b);
    expect(w).toHaveLength(2);
    expect(w[0]).toMatchObject({ ajax: 'process_global_styles', immediately: true, data: { import_mode: 'keep_create' } });
    expect(Object.keys(w[0]!.data).sort()).toEqual(['content', 'global_classes', 'global_variables', 'import_mode']);
    expect(w[1]).toEqual({ method: 'PUT', path: '/elementor/v1/variables/update', data: { id: newVariable, label: 'DUP_wm-color1', value: '#1F6F5C', type: 'global-color-variable' } });
    expect(env.b.site.cacheClears).toBe(1);
    expect(env.b.site.events.map(e => e.type)).toEqual(['elementor/global-styles/imported']);

    // Árvore: raiz anexada ao fim, irmão preservado, IDs locais novos, ref global remapeada.
    expect(env.target.rootIds()).toEqual(['b135keep', reply.rootId]);
    expect(env.target.win.$e.calls.map((c: any) => c.command)).toEqual(['document/elements/import']);
    const inserted = env.target.win.elementor.getContainer(reply.rootId).model.toJSON();
    expect(inserted.settings.classes.value).toContain(newClass);
    expect(inserted.settings.classes.value).not.toContain('g-a000001');
    expect(reply.elementIds).not.toContain(f01.id);
    expect(reply.styleIds.some(id => Object.keys(bundle.tree.styles).includes(id))).toBe(false);
    expect(reply.notes).toEqual(expect.arrayContaining(['site-css-cache-cleared', 'variables-updated-at-changed', 'variables-watermark-changed', 'document-unsaved']));
    expect(globalsReplySchema.safeParse({ ...globalsToWire(reply) as object, notes: reply.notes.filter(n => n !== 'document-unsaved') }).success).toBe(false);
    // A página de origem só foi lida.
    expect(env.a.site.calls.every(c => c.method === 'GET' && !c.ajax)).toBe(true);
  });

  it('variáveis sem finalizeCache: gate recusa antes de qualquer MAIN/escrita e preserva a captura', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    env.calls.length = 0;
    expect(await svc.handle(message(importAction(bundle, false), 135), senderB)).toEqual({ ok: false, code: 'cache-gate', detail: 'finalize-required' });
    expect(env.calls).toHaveLength(0);
    expect(writes(env.b)).toHaveLength(0);
    expect(env.target.win.$e.calls).toHaveLength(0);
    expect(env.b.site.cacheClears).toBe(0);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: true });
  });

  it.each([true, false])('sem variáveis, finalizeCache=%s: não envia snapshot nem faz PUT', async finalizeCache => {
    const env = setup({ sourceVariables: false });
    const { svc, bundle } = await captured(env);
    const reply = await svc.handle(message(importAction(bundle, finalizeCache), 135), senderB);
    expect(reply).toMatchObject({ ok: true, cache: 'no-variables', variableMap: {}, notes: ['document-unsaved'] });
    const w = writes(env.b);
    expect(w).toHaveLength(1);
    expect(w[0]!.data.global_variables).toBeNull();
  });
});

describe('origem própria, ledger e concorrência', () => {
  it('recusa bundle não capturado por este serviço, alterado, de origem declarada diferente ou após hibernação', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    env.calls.length = 0;
    const altered = structuredClone(bundle);
    altered.globals.global_variables.data['e-gv-a000001'].value = '#000000';
    expect(await svc.handle(message(importAction(altered), 135), senderB)).toEqual({ ok: false, code: 'source' });
    expect(await svc.handle(message(importAction(bundle, true, { origin: 'http://127.0.0.1:8087', postId: 134 }), 135), senderB)).toEqual({ ok: false, code: 'source' });
    // Worker reiniciado: ledger em memória vazio.
    expect(await service(env.exec).handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'source' });
    const broken = structuredClone(bundle);
    broken.tree.settings.classes.value.push('g-ffffff1');
    expect(await svc.handle(message(importAction(broken), 135), senderB)).toMatchObject({ ok: false, code: 'unsupported' });
    expect(env.calls).toHaveLength(0);
  });

  it('trava por alvo entre abas/recargas e preserva replay, sem repetir escritas', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    const first = svc.handle(message(importAction(bundle), 135), senderB);
    const second = svc.handle(message(importAction(bundle), 135, 's'.repeat(32)), { ...senderB, tab: { id: 3 }, documentId: DOC_A });
    expect(await second).toEqual({ ok: false, code: 'busy' });
    const done = await first;
    expect(done).toMatchObject({ ok: true, replayed: false });
    expect(await svc.handle(message(importAction(bundle), 135), { ...senderB, documentId: DOC_A })).toMatchObject({ ok: true, replayed: true });
    expect(await svc.handle(message(importAction(bundle, false), 135), senderB)).toEqual({ ok: false, code: 'rejected' });
    expect(writes(env.b).filter(c => c.ajax)).toHaveLength(1);
    expect(env.target.rootIds()).toHaveLength(2);
  });
});

describe('consumo de captura e escopo de leitura', () => {
  it('outro requestId exige recaptura; o digest consumido não inicia outro MAIN', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: true });
    env.calls.length = 0;
    expect(await svc.handle(message(importAction(bundle), 135, 's'.repeat(32)), senderB)).toEqual({ ok: false, code: 'source' });
    expect(env.calls).toHaveLength(0);
    await captured(env, svc);
    expect(await svc.handle(message(importAction(bundle), 135, 't'.repeat(32)), senderB)).toMatchObject({ ok: true });
    expect(writes(env.b).filter(c => c.ajax)).toHaveLength(2);
  });

  it('B135 continua autorizado como fonte somente leitura', async () => {
    const env = setup();
    const tree = structuredClone(f01) as any;
    tree.settings.classes.value.push('g-b000001');
    env.target.add(tree);
    env.target.select(tree.id);
    const svc = service(env.exec);
    expect(await svc.handle(message({ type: 'capture' }, 135), senderB)).toMatchObject({ ok: true, type: 'capture', source: { origin: senderB.origin, postId: 135 }, counts: { globalClasses: 1, variables: 0 } });
    expect(writes(env.b)).toHaveLength(0);
    expect(env.target.win.$e.calls).toHaveLength(0);
  });
});

describe('falhas antes da escrita (documento liberado)', () => {
  it('documento dirty: recusa antes do AJAX', async () => {
    const env = setup({ targetDirty: true });
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: false, code: 'dirty' });
    expect(writes(env.b)).toHaveLength(0);
  });

  it('raiz alterada detectada no passo process: nenhum AJAX, mas o alvo fica incerto (passo de escrita já despachado)', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    env.hooks.beforeStep = step => { if (step === 'process') env.target.add({ id: 'intruder', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] }); };
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: false, code: 'target', detail: 'page target not-ran-claimed' });
    expect(writes(env.b)).toHaveLength(0);
    env.hooks.beforeStep = undefined;
    // Conservador: a palavra da página não libera; nova operação exige reconciliação do operador.
    await captured(env, svc);
    expect(await svc.handle(message(importAction(bundle), 135, 'u'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain' });
  });
});

describe('falhas depois da escrita (incerto + manifesto, sem retry/limpeza)', () => {
  async function failing(mode: Mode, prepare?: (env: ReturnType<typeof setup>) => void) {
    const env = setup();
    const { svc, bundle } = await captured(env);
    env.b.site.mode = mode;
    prepare?.(env);
    const before = preexisting(env.b);
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    const next = await svc.handle(message(importAction(bundle), 135, 'n'.repeat(32)), senderB);
    return { env, svc, reply, next, before };
  }
  const neverImported = (env: ReturnType<typeof setup>) => {
    expect(env.target.win.$e.calls).toHaveLength(0);
    expect(env.target.rootIds()).toEqual(['b135keep']);
  };

  it('permissão negada no PUT: aborta sem fingir sucesso, mantém os globals novos e relata manifesto', async () => {
    const { env, svc, reply, next, before } = await failing('normal', e => { e.b.site.manageOptions = false; });
    expect(reply).toMatchObject({ ok: false, code: 'permission', manifest: { classes: [{ label: 'DUP_wm-card' }], variables: [{ label: 'DUP_wm-color1' }], unattributed: 0 } });
    expect(next).toEqual({ ok: false, code: 'uncertain' });
    neverImported(env);
    expect(writes(env.b).map(c => c.ajax ?? c.method)).toEqual(['process_global_styles', 'PUT']);
    expect(env.b.site.classes.size).toBe(2);
    expect(preexisting(env.b)).toEqual(before);
    const callsBefore = env.calls.length;
    const reloaded = { ...senderB, documentId: DOC_A };
    const otherTab = { ...senderB, tab: { id: 3 }, documentId: DOC_A };
    expect(await svc.handle(message(importAction({}), 135, 'q'.repeat(32)), reloaded)).toEqual({ ok: false, code: 'uncertain' });
    expect(await svc.handle(message(importAction({}), 135, 'x'.repeat(32)), otherTab)).toEqual({ ok: false, code: 'uncertain' });
    expect(await svc.handle(message({ type: 'capture' }, 135), otherTab)).toEqual({ ok: false, code: 'uncertain' });
    expect(env.calls).toHaveLength(callsBefore);
    expect(reply).toMatchObject({ finalizedVariableIds: [] });
    expect(globalsReplySchema.safeParse(globalsToWire(reply)).success).toBe(true);
  });

  it('finalização parcial mantém IDs confirmados novos, sem importar', async () => {
    const env = setup();
    env.a.site.variables['e-gv-a000002'] = { ...SOURCE_VARIABLE, label: 'wm-color2', value: '#222222', order: 1 };
    env.a.site.classes.get('g-a000001')!.variants[0].props.color = { $$type: 'global-color-variable', value: 'e-gv-a000002' };
    const base = env.b.apiFetch.getMockImplementation()!;
    let puts = 0;
    env.b.apiFetch.mockImplementation(async req => {
      if (req.method === 'PUT' && ++puts === 2) throw { code: 'rest_forbidden', data: { status: 403 } };
      return base(req);
    });
    const { svc, bundle } = await captured(env);
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toMatchObject({ ok: false, code: 'permission', finalizedVariableIds: [expect.stringMatching(/^e-gv-c/)] });
    if (reply.ok) return;
    expect(reply.finalizedVariableIds).toEqual([reply.manifest!.variables[0]!.id]);
    expect(reply.finalizedVariableIds).not.toContain('e-gv-b000001');
    expect(env.b.site.cacheClears).toBe(1);
    expect(globalsReplySchema.safeParse(globalsToWire(reply)).success).toBe(true);
    neverImported(env);
  });

  it('falha MAIN não pode atribuir finalização a um ID preexistente', async () => {
    const env = setup();
    env.b.site.manageOptions = false;
    const tampered: ExecuteInMain = async call => {
      const result = await env.exec(call);
      if ((call.args[0] as any).step === 'finalize') (result[0]!.result as any).finalized = ['e-gv-b000001'];
      return result;
    };
    const { svc, bundle } = await captured(env, service(tampered));
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toMatchObject({ ok: false, code: 'cache-finalize', detail: 'finalized-set' });
    expect(reply).not.toHaveProperty('finalizedVariableIds');
    neverImported(env);
  });

  it('processo falha depois de criar parte: incerto com manifesto do que apareceu', async () => {
    const { env, reply, next } = await failing('partial-error');
    expect(reply).toMatchObject({ ok: false, code: 'process', manifest: { variables: [{ label: 'DUP_wm-color1' }], classes: [] } });
    expect(next).toEqual({ ok: false, code: 'uncertain' });
    expect(writes(env.b).filter(c => c.ajax)).toHaveLength(1);
    neverImported(env);
  });

  it('timeout do processo: incerto, sem retry e sem manifesto inventado', async () => {
    const env = setup();
    const svc = service(env.exec, 300);
    const { bundle } = await captured(env, svc);
    env.b.site.mode = 'hang';
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toEqual({ ok: false, code: 'timeout', detail: 'process-result-unknown' });
    expect(await svc.handle(message(importAction(bundle), 135, 'n'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain' });
    expect(writes(env.b).filter(c => c.ajax)).toHaveLength(1);
    neverImported(env);
  });

  it.each([
    ['flatten', 'flattened', undefined],
    ['no-rewrite', 'readback', 'content global-class-reference'],
    ['touch-existing', 'preexisting-changed', undefined],
    ['reuse-existing', 'readback', 'class-mapping'],
    ['extra-class', 'readback', 'unattributed-new'],
  ] as const)('%s → %s, sem PUT nem import', async (mode, code, detail) => {
    const { env, reply, next } = await failing(mode);
    expect(reply).toMatchObject({ ok: false, code, ...(detail ? { detail } : {}) });
    expect(reply.ok === false && reply.manifest).toBeTruthy();
    expect(next).toEqual({ ok: false, code: 'uncertain' });
    expect(writes(env.b).map(c => c.ajax ?? c.method)).toEqual(['process_global_styles']);
    neverImported(env);
  });

  it('navegação durante o import: incerto com manifesto', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    env.hooks.beforeStep = step => { if (step === 'import') env.target.win.location.href = 'http://127.0.0.1:8087/wp-admin/post.php?post=135&action=elementor&x=1'; };
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toMatchObject({ ok: false, manifest: { classes: [{ label: 'DUP_wm-card' }] } });
    expect(await svc.handle(message(importAction(bundle), 135, 'n'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain' });
  });
});

describe('limites', () => {
  it('recusa site de destino com mais globals preexistentes que o piloto aceita, antes de escrever', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    for (let i = 0; i < 64; i++) {
      const id = `g-d${String(i).padStart(6, '0')}`;
      env.b.site.classes.set(id, { id, label: `filler-${i}`, type: 'class', variants: variant({}) });
      env.b.site.order.push(id);
    }
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'too-large', detail: 'preexisting-globals' });
    expect(writes(env.b)).toHaveLength(0);
  });
});

describe('labels efetivos previstos (casos observados no laboratório)', () => {
  it('sem colisão mantém; colisões geram DUP_<label>, DUP_<label>1, …', () => {
    expect(elementorUniqueLabel('wm-card', ['other'])).toBe('wm-card');
    expect(elementorUniqueLabel('wmf1-g0412-card', ['wmf1-g0412-card'])).toBe('DUP_wmf1-g0412-card');
    expect(elementorUniqueLabel('wmf1-g0412-card', ['wmf1-g0412-card', 'DUP_wmf1-g0412-card'])).toBe('DUP_wmf1-g0412-card1');
    expect(elementorUniqueLabel('wmf1-g0412-card', ['wmf1-g0412-card', 'DUP_wmf1-g0412-card', 'DUP_wmf1-g0412-card1'])).toBe('DUP_wmf1-g0412-card2');
  });
});

describe('journal durável (IndexedDB FALSO; não prova IDB real nem WordPress)', () => {
  const mainSteps = (env: ReturnType<typeof setup>) => env.calls.filter(c => c.func === globalsImportStepInPage);
  const otherTab = { ...senderB, tab: { id: 9 }, documentId: 'C9C2C3D4E5F60718293A4B5C6D7E8F90' };

  it('sem journal injetado: import recusado sem nenhum passo MAIN; captura (só GET) continua', async () => {
    const env = setup();
    const svc = service(env.exec, 2000, { journal: false });
    const { bundle } = await captured(env, svc);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'journal', detail: 'journal-unavailable' });
    expect(mainSteps(env)).toHaveLength(0);
    expect(writes(env.b)).toHaveLength(0);
  });

  it('incerteza pós-escrita sobrevive à recriação do worker, outra aba e recaptura', async () => {
    const env = setup();
    env.b.site.manageOptions = false;
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: false, code: 'permission' });
    const writesBefore = writes(env.b).length;
    env.b.site.manageOptions = true;
    // Worker recriado: memória vazia, mesmo banco. Recaptura fresca não libera.
    const restarted = service(env.exec);
    const { bundle: fresh } = await captured(env, restarted);
    expect(await restarted.handle(message(importAction(fresh), 135, 'n'.repeat(32)), otherTab)).toEqual({ ok: false, code: 'uncertain', detail: 'journal-blocked' });
    // A memória da nova instância também fica bloqueada (nem chega ao journal de novo).
    await captured(env, restarted);
    expect(await restarted.handle(message(importAction(fresh), 135, 'm'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain' });
    expect(writes(env.b)).toHaveLength(writesBefore);
    expect(env.target.rootIds()).toEqual(['b135keep']);
  });

  it('intenção pending deixada por um worker interrompido bloqueia o alvo (timeout não é cancelamento)', async () => {
    const env = setup();
    expect(await createIdbImportJournal(idb.factory).claim(JOURNAL_TARGET, 'f'.repeat(32))).toEqual({ ok: true });
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'uncertain', detail: 'journal-blocked' });
    expect(mainSteps(env)).toHaveLength(0);
  });

  it('operação completa: requestId anterior nunca reescreve após reinício; gesto novo + recaptura fresca segue', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: true, notes: expect.arrayContaining(['document-unsaved']) });
    const restarted = service(env.exec);
    const { bundle: fresh } = await captured(env, restarted);
    const stepsBefore = mainSteps(env).length;
    expect(await restarted.handle(message(importAction(fresh), 135), senderB)).toEqual({ ok: false, code: 'rejected', detail: 'request-used' });
    expect(mainSteps(env)).toHaveLength(stepsBefore);
    // O requestId usado consumiu a captura: o novo gesto exige outra recaptura.
    const { bundle: again } = await captured(env, restarted);
    expect(await restarted.handle(message(importAction(again), 135, 'g'.repeat(32)), senderB)).toMatchObject({ ok: true });
    expect(writes(env.b).filter(c => c.ajax)).toHaveLength(2);
  });

  it('recusa antes da escrita (dirty) fecha como aborted: não bloqueia, mas o requestId fica usado', async () => {
    const env = setup({ targetDirty: true });
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toMatchObject({ ok: false, code: 'dirty' });
    env.target.doc.editor.isChanged = false;
    const restarted = service(env.exec);
    const { bundle: fresh } = await captured(env, restarted);
    expect(await restarted.handle(message(importAction(fresh), 135), senderB)).toEqual({ ok: false, code: 'rejected', detail: 'request-used' });
    const { bundle: again } = await captured(env, restarted);
    expect(await restarted.handle(message(importAction(again), 135, 'h'.repeat(32)), senderB)).toMatchObject({ ok: true });
  });

  it.each([
    ['abrir', (c: ReturnType<typeof createFakeIdb>['controls']) => { c.failOpen = true; }, 'journal-unavailable'],
    ['commit do claim', (c: ReturnType<typeof createFakeIdb>['controls']) => { c.failCommits = 1; }, 'journal-unavailable'],
  ] as const)('falha ao %s o journal: falha fechada, sem passo MAIN', async (_name, breakIt, detail) => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    breakIt(idb.controls);
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'journal', detail });
    expect(mainSteps(env)).toHaveLength(0);
    expect(writes(env.b)).toHaveLength(0);
  });

  it('journal travado: prazo estoura, sem passo MAIN, e o alvo fica bloqueado na memória', async () => {
    const env = setup();
    const svc = service(env.exec, 2000, { journalTimeoutMs: 50 });
    const { bundle } = await captured(env, svc);
    idb.controls.hangOpen = true;
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'journal', detail: 'journal-timeout' });
    expect(mainSteps(env)).toHaveLength(0);
    const { bundle: fresh } = await captured(env, svc);
    expect(await svc.handle(message(importAction(fresh), 135, 'i'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain' });
  });

  it('settle falha depois do sucesso: devolve uncertain com manifesto e o alvo segue bloqueado após reinício', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    // O claim comita; o commit do settle falha.
    env.hooks.beforeStep = stepName => { if (stepName === 'import') idb.controls.failCommits = 1; };
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toMatchObject({ ok: false, code: 'uncertain', detail: 'journal-settle', manifest: { classes: [{ label: 'DUP_wm-card' }] } });
    env.hooks.beforeStep = undefined;
    const restarted = service(env.exec);
    const { bundle: fresh } = await captured(env, restarted);
    expect(await restarted.handle(message(importAction(fresh), 135, 'j'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain', detail: 'journal-blocked' });
    const record = idb.databases.get(JOURNAL_DB_NAME)!.stores.get('targets')!.get(JOURNAL_TARGET) as Record<string, unknown>;
    expect(record.state).toBe('pending');
  });

  it('IndexedDB sem durability strict: import recusado sem nenhum passo MAIN', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    idb.controls.durability = 'ignore';
    expect(await svc.handle(message(importAction(bundle), 135), senderB)).toEqual({ ok: false, code: 'journal', detail: 'journal-unavailable' });
    expect(mainSteps(env)).toHaveLength(0);
    expect(writes(env.b)).toHaveLength(0);
  });

  it('process despachado com `ran:false` relatado pela página: uncertain, journal não liberado, reinício + recaptura bloqueados', async () => {
    const env = setup();
    const forging: ExecuteInMain = async call => {
      if ((call.args[0] as any)?.step === 'process') {
        env.calls.push({ tabId: call.tabId, func: call.func, arg: call.args[0] });
        return [{ frameId: 0, documentId: call.documentId, result: { ok: false, code: 'dirty', ran: false, state: null } }];
      }
      return env.exec(call);
    };
    const svc = service(forging);
    const { bundle } = await captured(env, svc);
    const reply = await svc.handle(message(importAction(bundle), 135), senderB);
    expect(reply).toMatchObject({ ok: false, code: 'dirty', detail: 'page dirty not-ran-claimed' });
    const record = idb.databases.get(JOURNAL_DB_NAME)!.stores.get('targets')!.get(JOURNAL_TARGET) as Record<string, unknown>;
    expect(record.state).toBe('uncertain');
    const restarted = service(env.exec);
    const { bundle: fresh } = await captured(env, restarted);
    expect(await restarted.handle(message(importAction(fresh), 135, 'k'.repeat(32)), senderB)).toEqual({ ok: false, code: 'uncertain', detail: 'journal-blocked' });
  });

  it('cache-gate e captura não tocam o journal', async () => {
    const env = setup();
    const { svc, bundle } = await captured(env);
    expect(await svc.handle(message(importAction(bundle, false), 135), senderB)).toEqual({ ok: false, code: 'cache-gate', detail: 'finalize-required' });
    expect(idb.databases.get(JOURNAL_DB_NAME)).toBeUndefined();
  });
});
