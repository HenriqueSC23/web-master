import { assertBoundedJsonValue } from '@webmaster/contracts';
import { describe, expect, it } from 'vitest';
import { SNAPSHOT_LIMITS, parseGlobalsSnapshot } from './snapshot';

/**
 * QA independente (Claude QA, 2026-12-04). Testa contrato observável da guarda pura, não o
 * algoritmo: restauração por caminho com valores coincidentes, ponto fixo da saída, saída aceita
 * pela própria fronteira, ordinal de erro e entradas de borda. Unitário; não homologa integração.
 */

const ref = (id: string) => ({ $$type: 'global-color-variable', value: id });
const bg = (color: unknown) => ({ $$type: 'background', value: { color } });
const variant = (props: unknown, breakpoint = 'desktop', state: string | null = null) => ({ meta: { breakpoint, state }, props, custom_css: null });
const cls = (id: string, label: string, variants: unknown[]) => ({ id, label, type: 'class', variants });
const color = (label: string, value: string) => ({ label, value, type: 'global-color-variable' });
const envelope = (items: Record<string, unknown>, data: Record<string, unknown> = {}, order = Object.keys(items)) =>
  ({ global_classes: { items, order }, global_variables: { data, watermark: 3, version: 1 } });

function ok(input: unknown) {
  const result = parseGlobalsSnapshot(input);
  if (!result.ok) throw new Error(`expected ok, got ${result.code}`);
  return result;
}

describe('QA — oráculo ref → literal → restaurada', () => {
  it('duas variáveis com o MESMO HEX em color e background da mesma variante: cada caminho volta para seu ID', () => {
    const result = ok(envelope(
      { 'g-a': cls('g-a', 'a', [variant({ color: ref('e-gv-one'), background: bg(ref('e-gv-two')) })]) },
      { 'e-gv-one': color('one', '#1F6F5C'), 'e-gv-two': color('two', '#1F6F5C') },
    ));
    const props = result.snapshot.global_classes.items['g-a']!.variants[0]!.props;
    expect(props.color).toEqual(ref('e-gv-one'));
    expect(props.background).toEqual(bg(ref('e-gv-two')));
    expect(result.refs).toEqual({ 'e-gv-one': 1, 'e-gv-two': 1 });
    expect(result.unusedVariables).toEqual([]);
  });

  it('nenhum literal da variável sobra na saída quando a entrada só tinha refs (sem flatten vazando)', () => {
    const result = ok(envelope(
      { 'g-a': cls('g-a', 'a', [variant({ color: ref('e-gv-one') }), variant({ background: bg(ref('e-gv-one')) }, 'mobile', 'focus')]) },
      { 'e-gv-one': color('one', '#ABCDEF') },
    ));
    const classesJson = JSON.stringify(result.snapshot.global_classes);
    expect(classesJson).not.toContain('#ABCDEF');
    expect(classesJson).not.toContain('"$$type":"color"');
  });

  it('literal numa variante e ref de mesmo valor em outra variante continuam distintos', () => {
    const result = ok(envelope(
      { 'g-a': cls('g-a', 'a', [variant({ color: { $$type: 'color', value: '#123456' } }), variant({ color: ref('e-gv-one') }, 'desktop', 'hover')]) },
      { 'e-gv-one': color('one', '#123456') },
    ));
    const [first, second] = result.snapshot.global_classes.items['g-a']!.variants;
    expect(first!.props.color).toEqual({ $$type: 'color', value: '#123456' });
    expect(second!.props.color).toEqual(ref('e-gv-one'));
  });
});

describe('QA — saída como entrada de um consumidor futuro', () => {
  const sample = () => envelope(
    {
      'g-b': cls('g-b', 'Second', [variant({ padding: { $$type: 'size', value: { size: 8, unit: 'px' } } })]),
      'g-a': cls('g-a', 'First', [variant({ color: ref('e-gv-one') }), variant({ background: bg(ref('e-gv-one')) }, 'tablet')]),
    },
    { 'e-gv-one': { ...color('one', '#0e3b30'), order: 2, created_at: '2026-12-04 12:00:00', sync_to_v3: false }, 'e-gv-two': color('two', '#fff') },
    ['g-a', 'g-b'],
  );

  it('saída passa na fronteira com os MESMOS limites (sem referência compartilhada entre caminhos)', () => {
    const result = ok(sample());
    expect(() => assertBoundedJsonValue(result.snapshot, SNAPSHOT_LIMITS)).not.toThrow();
  });

  it('é ponto fixo: reparsear a saída (objeto e JSON) devolve snapshot, refs e relatórios iguais', () => {
    const first = ok(sample());
    const again = ok(first.snapshot);
    const viaJson = ok(JSON.parse(JSON.stringify(first.snapshot)));
    for (const next of [again, viaJson]) {
      expect(next.snapshot).toEqual(first.snapshot);
      expect(JSON.stringify(next.snapshot)).toBe(JSON.stringify(first.snapshot)); // inclui ordem de chaves
      expect(next.refs).toEqual(first.refs);
      expect(next.unusedVariables).toEqual(['e-gv-two']);
      expect(next.metadata).toEqual(first.metadata);
    }
  });

  it('variável não usada é relatada, não removida nem recusada (decisão fica para o consumidor)', () => {
    const result = ok(sample());
    expect(Object.keys(result.snapshot.global_variables.data)).toEqual(['e-gv-one', 'e-gv-two']);
    expect(result.unusedVariables).toEqual(['e-gv-two']);
    expect(result.snapshot.global_variables.watermark).toBe(3);
  });
});

describe('QA — ordinal de erro e imutabilidade no caminho de recusa', () => {
  it('index aponta o ordinal do item em items, não a posição em order', () => {
    const items = { 'g-a': cls('g-a', 'a', [variant({})]), 'g-b': cls('g-b', 'b', [variant({ color: ref('e-gv-missing') })]) };
    const result = parseGlobalsSnapshot(envelope(items, {}, ['g-b', 'g-a']));
    expect(result).toEqual({ ok: false, code: 'variable-ref-missing', index: 1 });
  });

  it('entrada congelada recusada no meio da validação não lança nem é alterada', () => {
    const input = envelope(
      { 'g-a': cls('g-a', 'a', [variant({ color: ref('e-gv-one') })]), 'g-b': cls('g-b', 'b', [variant({ 'z-index': { $$type: 'number', value: 1 } })]) },
      { 'e-gv-one': color('one', '#000') },
    );
    const freeze = (v: any): any => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
    freeze(input);
    const before = JSON.stringify(input);
    expect(parseGlobalsSnapshot(input)).toMatchObject({ ok: false, code: 'class-style', index: 1, styleCode: 'style-prop' });
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('QA — bordas de valor', () => {
  it.each([
    ['newline final', '#fff\n'],
    ['espaço final', '#fff '],
    ['espaço inicial', ' #fff'],
    ['dígito Unicode de largura total', '#ｆｆｆ'],
    ['vazio', ''],
  ])('recusa cor %s', (_name, value) => {
    expect(parseGlobalsSnapshot(envelope({}, { 'e-gv-one': color('one', value) }))).toMatchObject({ ok: false, code: 'variable-value' });
  });

  it('ref com $$type de cor mas valor numérico ou com espaço é recusada antes do sanitizador', () => {
    for (const bad of [1, 'e-gv-one ', ' e-gv-one']) {
      const result = parseGlobalsSnapshot(envelope({ 'g-a': cls('g-a', 'a', [variant({ color: { $$type: 'global-color-variable', value: bad } })]) }, { 'e-gv-one': color('one', '#000') }));
      expect(result).toMatchObject({ ok: false, code: 'variable-ref' });
    }
  });

  it('ref `global-*` dentro de meta é recusada como localização, não aceita', () => {
    const v = { meta: { breakpoint: 'desktop', state: ref('e-gv-one') }, props: {}, custom_css: null };
    expect(parseGlobalsSnapshot(envelope({ 'g-a': cls('g-a', 'a', [v]) }, { 'e-gv-one': color('one', '#000') })))
      .toMatchObject({ ok: false, code: 'variable-ref-location' });
  });

  it('variável e classe podem ter o mesmo label (namespaces distintos); duplicata só dentro do mesmo tipo', () => {
    expect(parseGlobalsSnapshot(envelope({ 'g-a': cls('g-a', 'brand', [variant({})]) }, { 'e-gv-one': color('brand', '#000') })).ok).toBe(true);
  });
});
