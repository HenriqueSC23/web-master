import { afterEach, describe, expect, it, vi } from 'vitest';
import { asSerialized, createFakeEditor } from '../test/fake-editor';
import { globalsImportStepInPage, type GlobalsPageInput } from './import-page';

/**
 * Invariantes da função MAIN executada a partir do TEXTO (sem closures do módulo), contra um
 * editor/REST falsos mínimos. Não homologa o Elementor real; o fluxo completo fica em service.test.ts.
 */

const g = globalThis as any;
const step = asSerialized(globalsImportStepInPage);
afterEach(() => {
  delete g.window;
  vi.useRealTimers();
});

const HREF = 'http://127.0.0.1:8087/wp-admin/post.php?post=135&action=elementor';

function setup(options: { href?: string; postId?: number; hook?: boolean } = {}) {
  const fake = createFakeEditor({ postId: options.postId ?? 135, href: options.href ?? HREF, hook: options.hook });
  fake.doc.editor = { isChanged: false };
  fake.win.top = fake.win;
  fake.add({ id: 'b135keep', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] });
  const variables: Record<string, any> = {
    'e-gv-b000001': { label: 'wm-color', value: '#ff0000', type: 'global-color-variable' },
    'e-gv-c000001': { label: 'DUP_wm-color', value: '#1F6F5C', type: 'global-color-variable' },
  };
  const apiFetch = vi.fn(async (req: any): Promise<any> => {
    if ((req.method ?? 'GET') === 'GET') {
      if (/^\/elementor\/v1\/global-classes\?context=(preview|frontend)$/.test(req.path)) return { data: [{ id: 'g-b000001', label: 'wm-card' }], meta: {} };
      if (/^\/elementor\/v1\/global-classes\/styles\?ids=g-b000001&context=(preview|frontend)$/.test(req.path)) {
        return { data: { 'g-b000001': { id: 'g-b000001', label: 'wm-card', type: 'class', variants: [] } }, meta: { order: ['g-b000001'] } };
      }
      if (req.path === '/elementor/v1/variables/list') return { success: true, data: { variables: structuredClone(variables), watermark: 3, total: 2 } };
    }
    if (req.method === 'PUT' && req.path === '/elementor/v1/variables/update') return { success: true, data: { variable: { id: req.data.id, ...req.data }, watermark: 4 } };
    throw new Error('unexpected');
  });
  const addRequest = vi.fn();
  fake.win.wp = { apiFetch };
  fake.win.elementorCommon = Object.defineProperty({ ajax: { addRequest } }, 'config', { get() { throw new Error('config read'); } });
  fake.win.dispatchEvent = vi.fn();
  fake.win.CustomEvent = CustomEvent;
  Object.defineProperty(fake.win, 'document', { get() { throw new Error('document access'); } });
  g.window = fake.win;
  return { fake, apiFetch, addRequest, variables };
}

const input = (over: Partial<GlobalsPageInput> = {}): GlobalsPageInput => ({
  postId: 135,
  step: 'read',
  expectedRoot: null,
  knownClassIds: null,
  knownVariableIds: null,
  payloadJson: null,
  ...over,
});
const writeInput = (stepName: 'process' | 'finalize' | 'import', payload: unknown, over: Partial<GlobalsPageInput> = {}) => input({
  step: stepName,
  expectedRoot: ['b135keep'],
  knownClassIds: ['g-b000001'],
  knownVariableIds: ['e-gv-b000001'],
  payloadJson: JSON.stringify(payload),
  ...over,
});
const processPayload = { content: '[]', global_classes: '{"items":{},"order":[]}', global_variables: null };

describe('autocontenção e superfície fixa', () => {
  it('o texto da função não acessa cookie, nonce, configuração, storage nem rede crua, e não tem executor genérico', () => {
    const source = globalsImportStepInPage.toString();
    for (const forbidden of ['cookie', 'nonce', '.config', 'localStorage', 'sessionStorage', 'XMLHttpRequest', 'fetch(', 'eval(', 'Function(', 'import(', 'document/save', 'match_site', 'keep_flatten', '/delete', '_elementor_data', 'innerHTML', 'postMessage']) {
      expect(source).not.toContain(forbidden);
    }
    // Uma única operação AJAX, um único modo e um único comando de escrita do editor, todos literais.
    expect(source.match(/addRequest\(/g)).toHaveLength(1);
    expect(source).toMatch(/addRequest\(\s*["']process_global_styles["']/);
    expect(source).toMatch(/import_mode:\s*["']keep_create["']/);
    expect(source.match(/\$e\.run\(/g)).toHaveLength(1);
    expect(source).toMatch(/\$e\.run\(\s*["']document\/elements\/import["']/);
    expect(source.match(/method:\s*["']PUT["']/g)).toHaveLength(1);
    expect(source).toMatch(/path:\s*["']\/elementor\/v1\/variables\/update["']/);
  });
});

describe('entrada fechada e local exato', () => {
  it('recusa entrada com chaves extras, accessors, outro post, passo desconhecido ou payload fora do formato', async () => {
    const { apiFetch, addRequest } = setup();
    expect(await step({ ...input(), extra: 1 } as any)).toMatchObject({ ok: false, code: 'input', ran: false });
    const getter = input();
    Object.defineProperty(getter, 'postId', { get: () => 135, enumerable: true });
    expect(await step(getter)).toMatchObject({ ok: false, code: 'input' });
    expect(await step(input({ postId: 134 }))).toMatchObject({ ok: false, code: 'input' });
    expect(await step(input({ step: 'save' as any }))).toMatchObject({ ok: false, code: 'input' });
    expect(await step(writeInput('process', { ...processPayload, import_mode: 'match_site' }))).toMatchObject({ ok: false, code: 'input' });
    expect(await step(writeInput('process', processPayload, { expectedRoot: null }))).toMatchObject({ ok: false, code: 'input' });
    expect(await step(writeInput('process', processPayload, { knownClassIds: ['../x'] }))).toMatchObject({ ok: false, code: 'input' });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(addRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['http://localhost:8087/wp-admin/post.php?post=135&action=elementor', 'location'],
    ['http://127.0.0.1:8087/wp-admin/post.php?post=135&action=elementor&x=1', 'location'],
    ['http://127.0.0.1:8087/wp-admin/post.php?post=135&action=elementor#f', 'location'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=135&action=elementor', 'location'],
  ])('recusa %s', async (href, code) => {
    const { apiFetch } = setup({ href });
    expect(await step(input())).toMatchObject({ ok: false, code });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('recusa iframe e documento diferente', async () => {
    const env = setup();
    env.fake.win.top = {};
    expect(await step(input())).toMatchObject({ ok: false, code: 'frame' });
    env.fake.win.top = env.fake.win;
    env.fake.switchDocument();
    expect(await step(input())).toMatchObject({ ok: false, code: 'document' });
  });
});

describe('passos', () => {
  it('read: só GETs fixos; devolve raiz e digests, sem itens completos', async () => {
    const { apiFetch, addRequest, fake } = setup();
    const out = await step(input());
    expect(out).toMatchObject({ ok: true, step: 'read', root: ['b135keep'] });
    expect(apiFetch.mock.calls.map(([r]) => [r.method, r.path])).toEqual([
      ['GET', '/elementor/v1/global-classes?context=preview'],
      ['GET', '/elementor/v1/global-classes/styles?ids=g-b000001&context=preview'],
      ['GET', '/elementor/v1/global-classes?context=frontend'],
      ['GET', '/elementor/v1/global-classes/styles?ids=g-b000001&context=frontend'],
      ['GET', '/elementor/v1/variables/list'],
    ]);
    if (!out.ok || out.step !== 'read') return;
    expect(out.state.fresh).toEqual({ classes: {}, variables: {}, overflow: false });
    expect(out.state.variables.entries.map(e => e.digest)).toEqual([expect.stringMatching(/^[0-9a-f]{32}$/), expect.stringMatching(/^[0-9a-f]{32}$/)]);
    expect(addRequest).not.toHaveBeenCalled();
    expect(fake.win.$e.calls).toHaveLength(0);
  });

  it('read: ID preexistente fora do formato não é interpolado em caminho', async () => {
    const env = setup();
    env.apiFetch.mockImplementationOnce(async () => ({ data: [{ id: 'g-x&context=frontend', label: 'x' }], meta: {} }));
    expect(await step(input())).toMatchObject({ ok: false, code: 'unsupported' });
    expect(env.apiFetch).toHaveBeenCalledTimes(1);
  });

  it('process: documento dirty ou raiz alterada recusam ANTES do AJAX', async () => {
    const env = setup();
    env.fake.doc.editor.isChanged = true;
    expect(await step(writeInput('process', processPayload))).toEqual({ ok: false, code: 'dirty', ran: false, state: null });
    env.fake.doc.editor.isChanged = false;
    expect(await step(writeInput('process', processPayload, { expectedRoot: ['other'] }))).toEqual({ ok: false, code: 'target', ran: false, state: null });
    expect(env.addRequest).not.toHaveBeenCalled();
  });

  it('process: AJAX sem resposta vira timeout com escrita iniciada, sem readback nem retry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const env = setup();
    const pending = step(writeInput('process', processPayload));
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await pending).toEqual({ ok: false, code: 'timeout', ran: true, state: null });
    expect(env.addRequest).toHaveBeenCalledTimes(1);
    expect(env.addRequest.mock.calls[0]![2]).toBe(true);
    expect(env.apiFetch).not.toHaveBeenCalled();
  });

  it('finalize: nunca toca variável preexistente nem uma variável cujo readback diverge', async () => {
    const env = setup();
    const target = { id: 'e-gv-c000001', label: 'DUP_wm-color', value: '#1F6F5C' };
    expect(await step(writeInput('finalize', [{ ...target, id: 'e-gv-b000001' }]))).toMatchObject({ ok: false, code: 'input', ran: false });
    expect(await step(writeInput('finalize', [{ ...target, value: '#000000' }]))).toMatchObject({ ok: false, code: 'readback', ran: false });
    expect(await step(writeInput('finalize', [{ ...target, value: 'red' }]))).toMatchObject({ ok: false, code: 'input' });
    expect(env.apiFetch.mock.calls.filter(([r]) => r.method === 'PUT')).toHaveLength(0);
    const ok = await step(writeInput('finalize', [target]));
    expect(ok).toMatchObject({ ok: true, step: 'finalize', finalized: ['e-gv-c000001'] });
    expect(env.apiFetch.mock.calls.filter(([r]) => r.method === 'PUT').map(([r]) => r.data)).toEqual([{ ...target, type: 'global-color-variable' }]);
  });

  it('finalize: permissão negada vira `permission` com escrita marcada, sem segundo PUT', async () => {
    const env = setup();
    const base = env.apiFetch.getMockImplementation()!;
    env.apiFetch.mockImplementation(async (req: any) => {
      if (req.method === 'PUT') throw { code: 'rest_forbidden', data: { status: 403 } };
      return base(req);
    });
    env.variables['e-gv-c000002'] = { label: 'DUP_wm-color2', value: '#222222', type: 'global-color-variable' };
    const out = await step(writeInput('finalize', [
      { id: 'e-gv-c000001', label: 'DUP_wm-color', value: '#1F6F5C' },
      { id: 'e-gv-c000002', label: 'DUP_wm-color2', value: '#222222' },
    ]));
    expect(out).toMatchObject({ ok: false, code: 'permission', ran: true });
    expect(env.apiFetch.mock.calls.filter(([r]) => r.method === 'PUT')).toHaveLength(1);
  });

  it('import: sem hook de remapeamento de estilos não roda; não há comando de save', async () => {
    const env = setup({ hook: false });
    const tree = { id: 'x1', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] };
    expect(await step(writeInput('import', tree))).toMatchObject({ ok: false, code: 'style-hook', ran: false });
    expect(env.fake.win.$e.calls).toHaveLength(0);
  });

  it('import: insere ao fim da raiz e devolve só IDs e o JSON do elemento inserido', async () => {
    const env = setup();
    const tree = { id: 'x1', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] };
    const out = await step(writeInput('import', tree));
    expect(out).toMatchObject({ ok: true, step: 'import', index: 1, before: ['b135keep'] });
    expect(env.fake.win.$e.calls.map((c: any) => [c.command, c.args.options])).toEqual([['document/elements/import', { at: 1, clone: true, edit: false }]]);
    expect(env.apiFetch).not.toHaveBeenCalled();
    expect(env.addRequest).not.toHaveBeenCalled();
  });
});
