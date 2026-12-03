import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_ELEMENTS,
  isPlainTextWithBreaks,
  normalizeTree,
  sanitizeAtomicTree,
  styleIds,
  withFreshLocalStyleIds,
  type AtomicElement,
} from './atomic-subset';
import f01 from './fixtures/f01.json';
import meta from './fixtures/f01.meta.json';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const fixture = () => clone(f01) as unknown as AtomicElement & Record<string, any>;
const refused = (input: unknown) => {
  const r = sanitizeAtomicTree(input);
  if (r.ok) throw new Error('expected refusal');
  return r;
};
let counter = 0;
const fakeHex = (n: number) => (++counter).toString(16).padStart(n, '0').slice(-n);

describe('fixture F01 empacotada', () => {
  it('tem o hash registrado na proveniência e passa pelo subconjunto sem mudanças', () => {
    const text = readFileSync(new URL('./fixtures/f01.json', import.meta.url), 'utf8');
    expect(createHash('sha256').update(text).digest('hex')).toBe(meta.treeSha256);
    const r = sanitizeAtomicTree(fixture());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.types).toEqual(['e-flexbox', 'e-heading', 'e-paragraph', 'e-button']);
    expect(r.tree).toEqual(fixture());
    expect(r.omitted).toEqual([]);
  });

  it('não contém mídia, link, classe global, fonte nem CSS customizado', () => {
    const text = JSON.stringify(f01);
    for (const forbidden of ['e-image', '"link"', 'g-', 'font-family', 'image-attachment-id', 'http']) expect(text).not.toContain(forbidden);
  });
});

describe('sanitizeAtomicTree recusa o que está fora do subconjunto', () => {
  it.each([
    ['widget sem suporte (imagem)', (t: any) => { t.elements[0].widgetType = 'e-image'; }, 'widget-type'],
    ['widget HTML', (t: any) => { t.elements[0].widgetType = 'html'; }, 'widget-type'],
    ['elType clássico', (t: any) => { t.elType = 'container'; }, 'el-type'],
    ['link no botão', (t: any) => { t.elements[2].settings.link = { $$type: 'link', value: { destination: null } }; }, 'setting-value'],
    ['atributos', (t: any) => { t.elements[1].settings.attributes = { $$type: 'attributes', value: [] }; }, 'setting-key'],
    ['classe global', (t: any) => { t.elements[0].settings.classes.value.push('g-1234567'); }, 'class-reference'],
    ['classe de outro elemento', (t: any) => { t.elements[0].settings.classes.value = ['e-f01root-s1']; }, 'class-reference'],
    ['fonte', (t: any) => { t.elements[0].styles['e-f01head-s1'].variants[0].props['font-family'] = { $$type: 'font-family', value: 'X' }; }, 'font-reference'],
    ['CSS customizado', (t: any) => { t.styles['e-f01root-s1'].variants[0].custom_css = { raw: 'Ym9keXt9' }; }, 'custom-css'],
    ['unidade custom', (t: any) => { t.styles['e-f01root-s1'].variants[0].props.gap = { $$type: 'size', value: { size: 'calc(1px)', unit: 'custom' } }; }, 'style-value'],
    ['prop de estilo desconhecida', (t: any) => { t.styles['e-f01root-s1'].variants[0].props.transform = { $$type: 'string', value: 'none' }; }, 'style-prop'],
    ['cor que não é hex', (t: any) => { t.elements[0].styles['e-f01head-s1'].variants[0].props.color = { $$type: 'color', value: 'var(--x)' }; }, 'style-value'],
    ['variável global como cor', (t: any) => { t.elements[0].styles['e-f01head-s1'].variants[0].props.color = { $$type: 'global-color-variable', value: 'e-gv-1' }; }, 'style-value'],
    ['interação', (t: any) => { t.interactions = [{ trigger: 'click' }]; }, 'interactions'],
    ['script no texto', (t: any) => { t.elements[0].settings.title.value = '<script>x()</script>'; }, 'text-content'],
    ['markup no texto', (t: any) => { t.elements[1].settings.paragraph.value = '<a href="https://x">x</a>'; }, 'text-content'],
    ['tag inválida', (t: any) => { t.elements[0].settings.tag.value = 'script'; }, 'setting-value'],
    ['chave de elemento desconhecida', (t: any) => { t.dynamic = {}; }, 'element-key'],
    ['ID HTML preenchido', (t: any) => { t.settings._element_id = 'hero'; }, 'setting-value'],
    ['filho em widget', (t: any) => { t.elements[0].elements = [clone(t.elements[1])]; }, 'children'],
    ['variante duplicada', (t: any) => { const v = t.styles['e-f01root-s1'].variants; v.push(clone(v[0])); }, 'style-variant'],
    ['breakpoint desconhecido', (t: any) => { t.styles['e-f01root-s1'].variants[0].meta.breakpoint = 'widescreen'; }, 'style-variant'],
    ['flag isLocked', (t: any) => { t.isLocked = true; }, 'element-flag'],
  ])('%s', (_label, mutate, code) => {
    const t = fixture();
    mutate(t);
    expect(refused(t).code).toBe(code);
  });

  it('IDs repetidos na árvore', () => {
    const t = fixture();
    t.elements[1]!.id = t.elements[0]!.id;
    expect(refused(t).code).toBe('element-id');
  });

  it('raiz que não é contêiner', () => {
    expect(refused(fixture().elements[0]).code).toBe('el-type');
  });

  it('limites antes de percorrer: bytes, ciclos, protótipos e getters', () => {
    const big: any = fixture();
    big.elements[1].settings.paragraph.value = 'x'.repeat(70 * 1024);
    expect(refused(big).code).toBe('limits');
    const cyclic: any = fixture();
    cyclic.elements[0].settings.self = cyclic;
    expect(refused(cyclic).code).toBe('limits');
    const proto = Object.assign(Object.create({ evil: true }), fixture());
    expect(refused(proto).code).toBe('limits');
    let read = 0;
    const getter = fixture();
    Object.defineProperty(getter, 'settings', { enumerable: true, get: () => { read++; return {}; } });
    expect(refused(getter).code).toBe('limits');
    expect(read).toBe(0);
  });

  it('número de elementos e profundidade', () => {
    const wide: any = fixture();
    wide.elements = Array.from({ length: MAX_ELEMENTS }, (_, i) => ({ ...clone(f01.elements[1]), id: `p${i}`, styles: {}, settings: { paragraph: { $$type: 'escaped-html', value: 'x' } } }));
    expect(refused(wide).code).toBe('too-many-elements');
    let deep: any = { id: 'leaf', elType: 'e-flexbox', settings: {}, styles: {}, elements: [] };
    for (let i = 0; i < 7; i++) deep = { id: `d${i}`, elType: 'e-flexbox', settings: {}, styles: {}, elements: [deep] };
    expect(refused(deep).code).toBe('too-deep');
  });

  it('caminho da recusa não ecoa chaves arbitrárias', () => {
    const t = fixture();
    (t as any)['<img src=x onerror=alert(1)>'] = 1;
    const r = refused(t);
    expect(r.path).toBe('$.?');
  });
});

describe('sanitizeAtomicTree aceita formas reais do editor', () => {
  it('estado de UI, cache HTML, interações vazias {} e _element_id vazio são descartados e relatados', () => {
    const t: any = fixture();
    t.editSettings = { defaultEditRoute: 'content' };
    t.defaultEditSettings = { defaultEditRoute: 'content' };
    t.htmlCache = '<div>render</div>';
    t.interactions = {};
    t.isInner = false;
    t.editor_settings = [];
    t.settings._element_id = '';
    const r = sanitizeAtomicTree(t);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.omitted).toEqual(['_element_id', 'defaultEditSettings', 'editSettings', 'htmlCache']);
    expect(JSON.stringify(r.tree)).not.toContain('render');
    expect(r.tree).toEqual(fixture());
  });

  it('variante sem custom_css (persistência do site Free) é aceita', () => {
    const t: any = fixture();
    delete t.styles['e-f01root-s1'].variants[0].custom_css;
    expect(sanitizeAtomicTree(t).ok).toBe(true);
  });

  it('texto simples com <br> é aceito', () => {
    expect(isPlainTextWithBreaks('linha<br>linha<br/>fim & mais')).toBe(true);
    expect(isPlainTextWithBreaks('a < b')).toBe(false);
    expect(isPlainTextWithBreaks('')).toBe(false);
  });
});

describe('IDs locais', () => {
  it('normalizeTree ignora IDs de elemento e de estilo, mas não conteúdo', () => {
    const fresh = withFreshLocalStyleIds(fixture(), fakeHex);
    fresh.id = 'abc1234';
    expect(normalizeTree(fresh)).toBe(normalizeTree(fixture()));
    const changed = clone(fresh);
    (changed.elements[0]!.settings.title as any).value = 'Outro';
    expect(normalizeTree(changed)).not.toBe(normalizeTree(fixture()));
  });

  it('withFreshLocalStyleIds gera IDs novos por operação com classes coerentes', () => {
    const a = withFreshLocalStyleIds(fixture(), fakeHex);
    const b = withFreshLocalStyleIds(fixture(), fakeHex);
    const original = styleIds(fixture());
    expect(styleIds(a).some(id => original.includes(id))).toBe(false);
    expect(styleIds(a).some(id => styleIds(b).includes(id))).toBe(false);
    const r = sanitizeAtomicTree(a);
    expect(r.ok).toBe(true);
  });
});


describe('regressões da revisão de captura', () => {
  it.each(['toString', 'hasOwnProperty', 'constructor'])('recusa referência herdada %s como classe local', ref => {
    const t: any = fixture();
    t.settings.classes.value.push(ref);
    expect(sanitizeAtomicTree(t)).toMatchObject({ ok: false, code: 'class-reference' });
    const empty: any = fixture(); empty.styles = {}; empty.settings.classes.value = [ref];
    expect(sanitizeAtomicTree(empty)).toMatchObject({ ok: false, code: 'class-reference' });
  });
  it('descarta apenas o link vazio exato criado pelo painel nativo', () => {
    const t: any = fixture(); t.elements[2].settings.link = { $$type: 'link', value: { isTargetBlank: null } };
    const result = sanitizeAtomicTree(t);
    expect(result.ok).toBe(true);
    if (result.ok) { expect(result.omitted).toContain('empty-link'); expect(result.tree.elements[2]!.settings).not.toHaveProperty('link'); }
    t.elements[2].settings.link.value.url = 'https://example.test';
    expect(sanitizeAtomicTree(t).ok).toBe(false);
  });
  it.each(['width', 'font-size', 'padding'])('recusa tamanho negativo em %s, preservando margem negativa', name => {
    const t: any = fixture(); t.styles['e-f01root-s1'].variants[0].props[name] = { $$type: 'size', value: { size: -1, unit: 'px' } };
    expect(sanitizeAtomicTree(t)).toMatchObject({ ok: false, code: 'style-value' });
    delete t.styles['e-f01root-s1'].variants[0].props[name];
    t.styles['e-f01root-s1'].variants[0].props.margin = { $$type: 'size', value: { size: -1, unit: 'px' } };
    expect(sanitizeAtomicTree(t).ok).toBe(true);
  });
  it('recusa entidades de markup e controles de formatação sem bloquear ampersand comum', () => {
    for (const text of ['&lt;img src=x onerror=x&gt;', '&#60;script&#62;', '&amp;lt;img', 'a'+String.fromCharCode(0x202e)+'b', 'a'+String.fromCharCode(0x85)+'b']) expect(isPlainTextWithBreaks(text)).toBe(false);
    expect(isPlainTextWithBreaks('A & B e R&amp;D')).toBe(true);
  });
});
