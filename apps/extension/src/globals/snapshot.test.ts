import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sanitizeAtomicTree } from '../native/atomic-subset';
import * as snapshotModule from './snapshot';
import { MAX_SNAPSHOT_CLASSES, MAX_SNAPSHOT_VARIABLES, SNAPSHOT_LIMITS, parseGlobalsSnapshot } from './snapshot';

/**
 * Envelope com a forma exata do export nativo A74 (Elementor 4.4.2, 2026-12-04): mesma classe,
 * mesma variável, refs e metadados. Acrescida de uma variante hover LITERAL (não estava no export)
 * para cobrir estilo literal ao lado da referência. Isso é fixture; não homologa integração real.
 */
function realLike(): any {
  return {
    global_classes: {
      items: {
        'g-7882e1d': {
          id: 'g-7882e1d',
          label: 'wmf1-g0412-card',
          type: 'class',
          variants: [
            {
              meta: { breakpoint: 'desktop', state: null },
              props: { background: { $$type: 'background', value: { color: { $$type: 'global-color-variable', value: 'e-gv-7c25e70' } } } },
              custom_css: null,
            },
            {
              meta: { breakpoint: 'desktop', state: 'hover' },
              props: { background: { $$type: 'background', value: { color: { $$type: 'color', value: '#0E3B30' } } } },
              custom_css: null,
            },
          ],
        },
      },
      order: ['g-7882e1d'],
    },
    global_variables: {
      data: {
        'e-gv-7c25e70': {
          label: 'wmf1-g0412-color',
          value: '#1F6F5C',
          type: 'global-color-variable',
          order: 1,
          created_at: '2026-12-04 12:06:27',
          updated_at: '2026-12-04 12:06:27',
        },
      },
      watermark: 0,
      version: 1,
    },
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

function cls(id: string, label: string, variants: unknown[]) {
  return { id, label, type: 'class', variants };
}

function variant(props: unknown, breakpoint = 'desktop', state: string | null = null) {
  return { meta: { breakpoint, state }, props, custom_css: null };
}

function envelope(items: Record<string, unknown>, data: Record<string, unknown> = {}, order = Object.keys(items)) {
  return { global_classes: { items, order }, global_variables: { data, watermark: 0, version: 1 } };
}

const GREEN = { label: 'brand', value: '#1F6F5C', type: 'global-color-variable' };

function refusal(input: unknown) {
  const result = parseGlobalsSnapshot(input);
  if (result.ok) throw new Error('expected refusal');
  return result;
}

describe('parseGlobalsSnapshot — envelope real', () => {
  it('aceita o envelope do export, preserva refs/IDs/labels e reporta metadados', () => {
    const input = deepFreeze(realLike());
    const before = JSON.stringify(input);
    const result = parseGlobalsSnapshot(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.stringify(input)).toBe(before);
    // Reconstrução fiel: igual ao input (que já estava na forma normalizada).
    expect(result.snapshot).toEqual(realLike());
    expect(result.snapshot.global_classes.items['g-7882e1d']!.variants[0]!.props.background).toEqual({
      $$type: 'background',
      value: { color: { $$type: 'global-color-variable', value: 'e-gv-7c25e70' } },
    });
    expect(result.counts).toEqual({ classes: 1, variables: 1, variants: 2, variableRefs: 1 });
    expect(result.refs).toEqual({ 'e-gv-7c25e70': 1 });
    expect(result.unusedVariables).toEqual([]);
    expect(result.metadata).toEqual(['created_at', 'order', 'updated_at']);
    expect(result.normalized).toEqual([]);
  });

  it('não compartilha referências com o input', () => {
    const input = realLike();
    const result = parseGlobalsSnapshot(input);
    if (!result.ok) throw new Error('expected ok');
    const out = result.snapshot.global_classes.items['g-7882e1d']!;
    expect(out).not.toBe(input.global_classes.items['g-7882e1d']);
    expect(out.variants[1]!.props).not.toBe(input.global_classes.items['g-7882e1d'].variants[1].props);
    (out.variants[0]!.props as any).background.value.color.value = 'e-gv-mutated';
    expect(input.global_classes.items['g-7882e1d'].variants[0].props.background.value.color.value).toBe('e-gv-7c25e70');
  });

  it('recusa o export completo (content/page_settings) e o readback REST', () => {
    expect(refusal({ ...realLike(), content: [], page_settings: [], version: '0.4', title: 't', type: 'container' }).code).toBe('envelope');
    const readback = {
      classes: { data: realLike().global_classes.items, meta: { order: ['g-7882e1d'] } },
      variables: { success: true, data: { variables: realLike().global_variables.data, total: 1, watermark: 2 } },
    };
    expect(refusal(readback).code).toBe('envelope');
  });

  // Opcional: valida o dump real local sem commitá-lo. WM_GLOBAL_SNAPSHOT_FILE=<export.json>
  const realFile = process.env.WM_GLOBAL_SNAPSHOT_FILE;
  it.skipIf(!realFile)('aceita o par global_* extraído do export real local', () => {
    const exported = JSON.parse(readFileSync(realFile!, 'utf8'));
    const result = parseGlobalsSnapshot({ global_classes: exported.global_classes, global_variables: exported.global_variables });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.counts.variableRefs).toBeGreaterThan(0);
  });
});

describe('variantes e caminhos de referência', () => {
  it('aceita as seis variantes atuais com ref em color e background.value.color', () => {
    // Objetos independentes: a guarda recusa a mesma instância em dois lugares (shared-reference).
    const mk = () => ({ $$type: 'global-color-variable', value: 'e-gv-a1' });
    const ref = mk();
    const combos: Array<[string, string | null]> = [['desktop', null], ['tablet', null], ['mobile', null], ['desktop', 'hover'], ['desktop', 'focus'], ['desktop', 'active']];
    const variants = combos.map(([bp, st], i) =>
      variant(i % 2 === 0 ? { color: mk(), padding: { $$type: 'size', value: { size: 24, unit: 'px' } } } : { background: { $$type: 'background', value: { color: mk() } } }, bp, st));
    const result = parseGlobalsSnapshot(envelope({ 'g-card': cls('g-card', 'Card_Primary', variants) }, { 'e-gv-a1': GREEN }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const out = result.snapshot.global_classes.items['g-card']!;
    expect(out.label).toBe('Card_Primary'); // caixa preservada
    expect(out.variants.map(v => [v.meta.breakpoint, v.meta.state])).toEqual(combos);
    expect(out.variants[0]!.props.color).toEqual(ref);
    expect(out.variants[1]!.props.background).toEqual({ $$type: 'background', value: { color: ref } });
    expect(result.counts.variableRefs).toBe(6);
  });

  it('literal igual ao valor da variável não vira ref (restauração por caminho, não por valor)', () => {
    const result = parseGlobalsSnapshot(envelope(
      { 'g-a': cls('g-a', 'a', [variant({ color: { $$type: 'color', value: '#1F6F5C' } })]) },
      { 'e-gv-a1': GREEN },
    ));
    if (!result.ok) throw new Error('expected ok');
    expect(result.snapshot.global_classes.items['g-a']!.variants[0]!.props.color).toEqual({ $$type: 'color', value: '#1F6F5C' });
    expect(result.unusedVariables).toEqual(['e-gv-a1']);
    expect(result.refs).toEqual({});
  });

  it('normaliza explicitamente props/items/data vazios como lista e custom_css ausente', () => {
    const result = parseGlobalsSnapshot({ global_classes: { items: [], order: [] }, global_variables: { data: [], watermark: 0, version: 1 } });
    if (!result.ok) throw new Error('expected ok');
    expect(result.normalized).toEqual(['empty-list-as-map:data', 'empty-list-as-map:items']);
    expect(result.snapshot.global_classes.items).toEqual({});

    const withEmptyProps = parseGlobalsSnapshot(envelope({ 'g-a': cls('g-a', 'a', [{ meta: { breakpoint: 'desktop', state: null }, props: [] }]) }));
    if (!withEmptyProps.ok) throw new Error('expected ok');
    expect(withEmptyProps.normalized).toEqual(['custom-css-null-added', 'empty-list-as-map:props']);
    expect(withEmptyProps.snapshot.global_classes.items['g-a']!.variants[0]).toEqual({ meta: { breakpoint: 'desktop', state: null }, props: {}, custom_css: null });
  });

  it.each([
    ['lista não vazia como mapa', (s: any) => { s.global_classes.items = [s.global_classes.items['g-7882e1d']]; }, 'classes-shape'],
    ['data como lista não vazia', (s: any) => { s.global_variables.data = [1]; }, 'variables-shape'],
  ])('recusa %s', (_name, mutate, code) => {
    const s = realLike();
    mutate(s);
    expect(refusal(s).code).toBe(code);
  });

  it.each([
    ['ref para variável ausente', { color: { $$type: 'global-color-variable', value: 'e-gv-zz' } }, 'variable-ref-missing'],
    ['ref com chave extra', { color: { $$type: 'global-color-variable', value: 'e-gv-a1', fallback: '#fff' } }, 'variable-ref'],
    ['ref com ID inválido', { color: { $$type: 'global-color-variable', value: 'e-gv-A1;}' } }, 'variable-ref'],
    ['ref em padding', { padding: { $$type: 'global-color-variable', value: 'e-gv-a1' } }, 'variable-ref-location'],
    ['ref aninhada em background fora de value.color', { background: { $$type: 'background', value: { 'background-overlay': { $$type: 'global-color-variable', value: 'e-gv-a1' } } } }, 'variable-ref-location'],
    ['variável de fonte em color', { color: { $$type: 'global-font-variable', value: 'e-gv-a1' } }, 'variable-ref-location'],
    ['background com $$type trocado', { background: { $$type: 'string', value: { color: { $$type: 'global-color-variable', value: 'e-gv-a1' } } } }, 'class-style'],
  ])('recusa %s', (_name, props, code) => {
    const result = refusal(envelope({ 'g-a': cls('g-a', 'a', [variant(props)]) }, { 'e-gv-a1': GREEN }));
    expect(result.code).toBe(code);
    expect(result.index).toBe(0);
  });

  it('recusa ref escondida fora de props (meta/custom_css)', () => {
    const v = { meta: { breakpoint: 'desktop', state: null }, props: {}, custom_css: { $$type: 'global-color-variable', value: 'e-gv-a1' } };
    expect(refusal(envelope({ 'g-a': cls('g-a', 'a', [v]) }, { 'e-gv-a1': GREEN })).code).toBe('variable-ref-location');
  });

  it('não aceita g-ref de classe dentro de props (tarefa de parser de árvore)', () => {
    const props = { color: { $$type: 'classes', value: ['g-b'] } };
    const result = refusal(envelope({ 'g-a': cls('g-a', 'a', [variant(props)]), 'g-b': cls('g-b', 'b', [variant({})]) }));
    expect(result.code).toBe('class-style');
  });
});

describe('CSS injection, URL, fontes, custom_css e props desconhecidas', () => {
  it.each([
    ['custom_css', { meta: { breakpoint: 'desktop', state: null }, props: {}, custom_css: { raw: 'Ym9keXt9' } }, 'custom-css'],
    ['font-family', variant({ 'font-family': { $$type: 'string', value: 'Inter' } }), 'font-reference'],
    ['background-image url()', variant({ background: { $$type: 'background', value: { 'background-overlay': { $$type: 'background-overlay', value: [{ $$type: 'background-image-overlay', value: { image: { $$type: 'image', value: { src: { $$type: 'image-src', value: { url: { $$type: 'url', value: 'https://x.test/a.png' } } } } } } }] } } } }), 'style-value'],
    ['cor com ; e }', variant({ color: { $$type: 'color', value: '#fff;}body{color:red' } }), 'style-value'],
    ['cor var()', variant({ color: { $$type: 'color', value: 'var(--x)' } }), 'style-value'],
    ['unidade custom', variant({ width: { $$type: 'size', value: { size: 1, unit: 'custom' } } }), 'style-value'],
    ['prop desconhecida', variant({ 'z-index': { $$type: 'number', value: 1 } }), 'style-prop'],
    ['estado desconhecido', variant({}, 'desktop', 'visited'), 'style-variant'],
    ['breakpoint desconhecido', variant({}, 'widescreen'), 'style-variant'],
    ['variante duplicada', null, 'style-variant'],
  ])('recusa %s via sanitizador Atomic', (_name, v, styleCode) => {
    const variants = v === null ? [variant({}), variant({})] : [v];
    const result = refusal(envelope({ 'g-a': cls('g-a', 'a', variants) }));
    expect(result).toEqual({ ok: false, code: 'class-style', index: 0, styleCode });
  });

  it('recusa sete variantes (limite do sanitizador) e variante não-objeto', () => {
    const seven = ['desktop', 'tablet', 'mobile'].flatMap(bp => [variant({}, bp), variant({}, bp, 'hover')]).concat([variant({}, 'desktop', 'focus')]);
    expect(refusal(envelope({ 'g-a': cls('g-a', 'a', seven) }))).toMatchObject({ code: 'class-style', styleCode: 'style-variant' });
    expect(refusal(envelope({ 'g-a': cls('g-a', 'a', ['x']) })).code).toBe('variant-shape');
  });

  it('erro não ecoa conteúdo do input', () => {
    const secret = 'SECRET-TOKEN-123';
    const result = parseGlobalsSnapshot(envelope({ 'g-a': cls('g-a', 'a', [variant({ color: { $$type: 'color', value: secret } })]) }));
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(Object.keys(result).sort()).toEqual(['code', 'index', 'ok', 'styleCode']);
  });
});

describe('classes: IDs, chaves, labels e ordem', () => {
  const one = (id: string, label = 'a', key = id) => envelope({ [key]: cls(id, label, [variant({})]) });

  it.each([
    ['ID sem prefixo g-', one('x-1'), 'class-id'],
    ['ID com maiúscula', one('g-AB'), 'class-id'],
    ['chave ≠ id', one('g-b', 'a', 'g-a'), 'class-key-mismatch'],
    ['label com espaço', one('g-a', 'a b'), 'class-label'],
    ['label iniciando com dígito', one('g-a', '1card'), 'class-label'],
    ['label iniciando com -dígito', one('g-a', '-1card'), 'class-label'],
    ['label com --', one('g-a', '--card'), 'class-label'],
    ['label com } e ;', one('g-a', 'a;}b'), 'class-label'],
    ['label não-ASCII', one('g-a', 'cartão'), 'class-label'],
    ['label reservado', one('g-a', 'Inherit'), 'class-label'],
    ['label > 50', one('g-a', 'a'.repeat(51)), 'class-label'],
  ])('recusa %s', (_name, input, code) => {
    expect(refusal(input).code).toBe(code);
  });

  it('aceita label com exatamente 50 e prefixo DUP_ nativo', () => {
    expect(parseGlobalsSnapshot(one('g-a', 'a'.repeat(50))).ok).toBe(true);
    expect(parseGlobalsSnapshot(one('g-a', 'DUP_wmf1-g0412-card')).ok).toBe(true);
  });

  it('recusa tipo ≠ class, chaves extras e campos de export não suportados', () => {
    const base = () => envelope({ 'g-a': cls('g-a', 'a', [variant({})]) }) as any;
    let s = base();
    s.global_classes.items['g-a'].type = 'id';
    expect(refusal(s).code).toBe('class-type');
    for (const extra of ['sync_to_v3', 'deleted', 'custom_css', 'script']) {
      s = base();
      s.global_classes.items['g-a'][extra] = false;
      expect(refusal(s).code).toBe('class-shape');
    }
    s = base();
    s.global_classes.meta = {};
    expect(refusal(s).code).toBe('classes-shape');
  });

  it('ordem deve cobrir exatamente todos os itens, sem duplicatas', () => {
    const items = { 'g-a': cls('g-a', 'a', [variant({})]), 'g-b': cls('g-b', 'b', [variant({})]) };
    expect(refusal(envelope(items, {}, ['g-a'])).code).toBe('order');
    expect(refusal(envelope(items, {}, ['g-a', 'g-a'])).code).toBe('order');
    expect(refusal(envelope(items, {}, ['g-a', 'g-c'])).code).toBe('order');
    expect(refusal(envelope(items, {}, ['g-a', 'g-b', 'g-c'])).code).toBe('order');
    const ok = parseGlobalsSnapshot(envelope(items, {}, ['g-b', 'g-a']));
    if (!ok.ok) throw new Error('expected ok');
    expect(ok.snapshot.global_classes.order).toEqual(['g-b', 'g-a']);
    expect(Object.keys(ok.snapshot.global_classes.items)).toEqual(['g-b', 'g-a']);
  });

  it('recusa labels duplicados (inclusive por caixa) entre classes e entre variáveis', () => {
    const items = { 'g-a': cls('g-a', 'Card', [variant({})]), 'g-b': cls('g-b', 'card', [variant({})]) };
    expect(refusal(envelope(items)).code).toBe('duplicate-label');
    expect(refusal(envelope({}, { 'e-gv-a': GREEN, 'e-gv-b': { ...GREEN } })).code).toBe('duplicate-label');
  });
});

describe('variáveis de cor', () => {
  const vars = (v: unknown, id = 'e-gv-a1') => envelope({}, { [id]: v });

  it.each([
    ['ID sem e-gv-', vars(GREEN, 'gv-a1'), 'variable-id'],
    ['tipo fonte', vars({ ...GREEN, type: 'global-font-variable' }), 'variable-type'],
    ['tipo desconhecido', vars({ ...GREEN, type: 'global-size-variable' }), 'variable-type'],
    ['valor nome de cor', vars({ ...GREEN, value: 'red' }), 'variable-value'],
    ['valor rgb()', vars({ ...GREEN, value: 'rgb(1,2,3)' }), 'variable-value'],
    ['valor var()', vars({ ...GREEN, value: 'var(--e-gv-b)' }), 'variable-value'],
    ['valor url()', vars({ ...GREEN, value: 'url(https://x.test)' }), 'variable-value'],
    ['valor com ;}', vars({ ...GREEN, value: '#fff;}' }), 'variable-value'],
    ['valor comentário', vars({ ...GREEN, value: '#fff/**/' }), 'variable-value'],
    ['alias para outra variável', vars({ ...GREEN, value: { $$type: 'global-color-variable', value: 'e-gv-b' } }), 'variable-value'],
    ['HEX de 5 dígitos', vars({ ...GREEN, value: '#12345' }), 'variable-value'],
    ['deleted', vars({ ...GREEN, deleted: true }), 'variable-shape'],
    ['deleted_at', vars({ ...GREEN, deleted_at: '2026-12-04 12:00:00' }), 'variable-shape'],
    ['sync_to_v3 true', vars({ ...GREEN, sync_to_v3: true }), 'variable-sync'],
    ['sync_to_v3 string', vars({ ...GREEN, sync_to_v3: 'false' }), 'variable-sync'],
    ['order negativo', vars({ ...GREEN, order: -1 }), 'variable-metadata'],
    ['timestamp livre', vars({ ...GREEN, created_at: 'yesterday' }), 'variable-metadata'],
    ['timestamp mês 13', vars({ ...GREEN, updated_at: '2026-13-04 12:00:00' }), 'variable-metadata'],
    ['label com espaço', vars({ ...GREEN, label: 'a b' }), 'variable-label'],
  ])('recusa %s', (_name, input, code) => {
    expect(refusal(input).code).toBe(code);
  });

  it('aceita #rgb/#rgba/#rrggbb/#rrggbbaa e sync_to_v3 false preservado e relatado', () => {
    for (const value of ['#abc', '#abcd', '#A1B2C3', '#a1b2c3d4']) expect(parseGlobalsSnapshot(vars({ ...GREEN, value })).ok).toBe(true);
    const result = parseGlobalsSnapshot(vars({ ...GREEN, sync_to_v3: false }));
    if (!result.ok) throw new Error('expected ok');
    expect(result.snapshot.global_variables.data['e-gv-a1']!.sync_to_v3).toBe(false);
    expect(result.metadata).toEqual(['sync_to_v3']);
  });

  it('recusa version ≠ 1, watermark inválido e chaves extras no envelope de variáveis', () => {
    const s = () => envelope({}, { 'e-gv-a1': GREEN }) as any;
    let x = s(); x.global_variables.version = 2; expect(refusal(x).code).toBe('variables-shape');
    x = s(); x.global_variables.watermark = -1; expect(refusal(x).code).toBe('variables-shape');
    x = s(); x.global_variables.total = 1; expect(refusal(x).code).toBe('variables-shape');
    x = s(); delete x.global_variables.watermark; expect(refusal(x).code).toBe('variables-shape');
  });
});

describe('limites fixos e valores hostis', () => {
  it('limites são fixos, congelados e não configuráveis pela API', () => {
    expect(SNAPSHOT_LIMITS).toEqual({ maxBytes: 32 * 1024, maxNodes: 4000, maxDepth: 40 });
    expect(Object.isFrozen(SNAPSHOT_LIMITS)).toBe(true);
    expect(parseGlobalsSnapshot.length).toBe(1);
    // Sem utilitário de flatten/inserção exportado.
    expect(Object.keys(snapshotModule).sort()).toEqual(['COLOR_VARIABLE_TYPE', 'MAX_SNAPSHOT_CLASSES', 'MAX_SNAPSHOT_VARIABLES', 'SNAPSHOT_LIMITS', 'parseGlobalsSnapshot']);
  });

  it(`aceita ${MAX_SNAPSHOT_CLASSES} classes/${MAX_SNAPSHOT_VARIABLES} variáveis e recusa uma a mais`, () => {
    const items: Record<string, unknown> = {};
    const data: Record<string, unknown> = {};
    for (let i = 0; i < 10; i++) {
      items[`g-c${i}`] = cls(`g-c${i}`, `c${i}`, [variant({ color: { $$type: 'global-color-variable', value: `e-gv-v${i}` } })]);
      data[`e-gv-v${i}`] = { ...GREEN, label: `v${i}` };
    }
    expect(parseGlobalsSnapshot(envelope(items, data)).ok).toBe(true);
    expect(refusal(envelope({ ...items, 'g-c10': cls('g-c10', 'c10', [variant({})]) }, data)).code).toBe('too-many-classes');
    expect(refusal(envelope(items, { ...data, 'e-gv-v10': { ...GREEN, label: 'v10' } })).code).toBe('too-many-variables');
  });

  it('recusa string enorme e payload acima de 32 KiB antes de interpretar', () => {
    expect(refusal(envelope({ 'g-a': cls('g-a', 'x'.repeat(40 * 1024), [variant({})]) })).code).toBe('limits');
  });

  it('recusa profundidade acima de 40', () => {
    let deep: any = {};
    const root = deep;
    for (let i = 0; i < 45; i++) deep = deep.x = {};
    expect(refusal({ global_classes: root, global_variables: {} }).code).toBe('limits');
  });

  it('getter não é executado', () => {
    let calls = 0;
    const s = realLike();
    Object.defineProperty(s.global_variables.data['e-gv-7c25e70'], 'value', { enumerable: true, get: () => { calls++; return '#000'; } });
    expect(refusal(s).code).toBe('limits');
    expect(calls).toBe(0);
  });

  it('recusa ciclos, protótipo customizado, função, símbolo e __proto__', () => {
    const cyclic = realLike();
    cyclic.global_classes.items['g-7882e1d'].variants[0].props.self = cyclic;
    expect(refusal(cyclic).code).toBe('limits');

    const proto = realLike();
    proto.global_variables.data['e-gv-7c25e70'] = Object.assign(Object.create({ evil: 1 }), GREEN);
    expect(refusal(proto).code).toBe('limits');

    const fn = realLike();
    fn.global_variables.data['e-gv-7c25e70'].value = () => '#000';
    expect(refusal(fn).code).toBe('limits');

    const sym = realLike();
    sym.global_classes[Symbol('x')] = 1;
    expect(refusal(sym).code).toBe('limits');

    const polluted = JSON.parse('{"global_classes":{"items":{},"order":[],"__proto__":{"x":1}},"global_variables":{"data":{},"watermark":0,"version":1}}');
    expect(refusal(polluted).code).toBe('limits');
  });

  it('referência compartilhada (mesmo objeto em dois lugares) é recusada', () => {
    const shared = variant({});
    expect(refusal(envelope({ 'g-a': cls('g-a', 'a', [shared]), 'g-b': cls('g-b', 'b', [shared]) })).code).toBe('limits');
  });

  it('aceita objetos null-proto', () => {
    const s = realLike();
    const v = Object.assign(Object.create(null), s.global_variables.data['e-gv-7c25e70']);
    s.global_variables.data = Object.assign(Object.create(null), { 'e-gv-7c25e70': v });
    expect(parseGlobalsSnapshot(s).ok).toBe(true);
  });

  it('recusa não-objetos e envelope incompleto', () => {
    for (const x of [null, 1, 'x', [], {}, { global_classes: { items: {}, order: [] } }]) expect(parseGlobalsSnapshot(x).ok).toBe(false);
  });
});

describe('sanitizador Atomic DEFAULT continua recusando globals', () => {
  const tree = (settings: unknown, props: unknown) => ({
    id: 'root1',
    elType: 'e-div-block',
    settings,
    styles: { 'e-root1-s1': { id: 'e-root1-s1', label: 'local', type: 'class', variants: [variant(props)] } },
    elements: [],
  });

  it('classe global g- na árvore → class-reference', () => {
    const result = sanitizeAtomicTree(tree({ classes: { $$type: 'classes', value: ['e-root1-s1', 'g-7882e1d'] } }, {}));
    expect(result).toMatchObject({ ok: false, code: 'class-reference' });
  });

  it('variável de cor em estilo local → style-value', () => {
    const ref = { $$type: 'global-color-variable', value: 'e-gv-7c25e70' };
    const classes = { classes: { $$type: 'classes', value: ['e-root1-s1'] } };
    expect(sanitizeAtomicTree(tree(classes, { color: ref }))).toMatchObject({ ok: false, code: 'style-value' });
    expect(sanitizeAtomicTree(tree(classes, { background: { $$type: 'background', value: { color: ref } } }))).toMatchObject({ ok: false, code: 'style-value' });
  });
});
