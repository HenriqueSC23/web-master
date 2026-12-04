import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_MAX_CHARS, LAB_REST_URLS, buildClipboardText, labRestOrigin, parseClipboardEnvelope, scanJsonText } from './clipboard';
import f01 from './fixtures/f01.json';

const A = 'http://127.0.0.1:8086/index.php?rest_route=/';
const envelope = (over: Record<string, unknown> = {}, elements: unknown[] = [f01]) => JSON.stringify({ type: 'elementor', siteurl: A, elements, ...over });
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

afterEach(() => vi.restoreAllMocks());

describe('URL REST de origem', () => {
  it('lista fechada: só a forma instalada observada nos dois laboratórios', () => {
    expect(LAB_REST_URLS).toEqual(['http://127.0.0.1:8086/index.php?rest_route=/', 'http://127.0.0.1:8087/index.php?rest_route=/']);
    expect(labRestOrigin(A)).toBe('http://127.0.0.1:8086');
    expect(labRestOrigin('http://127.0.0.1:8087/index.php?rest_route=/')).toBe('http://127.0.0.1:8087');
    for (const bad of ['http://127.0.0.1:8086/wp-json/', 'http://localhost:8086/index.php?rest_route=/', 'http://127.0.0.1:8086/index.php?rest_route=/&_wpnonce=abc',
      'http://127.0.0.1:8086/index.php?rest_route=/#x', 'https://127.0.0.1:8086/index.php?rest_route=/', 'http://127.0.0.1:8088/index.php?rest_route=/',
      'http://evil.example/wp-json/', 'http://127.0.0.1:8086@evil.example/wp-json/', 'javascript:alert(1)', '', 42, null]) {
      expect(labRestOrigin(bad)).toBeNull();
    }
  });
});

describe('limites antes do JSON.parse', () => {
  it('texto grande é recusado por tamanho sem codificar nem fazer parse', () => {
    const parse = vi.spyOn(JSON, 'parse');
    const encode = vi.spyOn(TextEncoder.prototype, 'encode');
    expect(parseClipboardEnvelope('x'.repeat(CLIPBOARD_MAX_CHARS + 1))).toEqual({ ok: false, code: 'too-large' });
    expect(parse).not.toHaveBeenCalled();
    expect(encode).not.toHaveBeenCalled();
  });

  it('bytes UTF-8 acima do limite, mesmo com poucas unidades UTF-16, são recusados antes do parse', () => {
    const parse = vi.spyOn(JSON, 'parse');
    expect(parseClipboardEnvelope(`"${'€'.repeat(40 * 1024)}"`)).toEqual({ ok: false, code: 'too-large' });
    expect(parse).not.toHaveBeenCalled();
  });

  it('surrogate isolado é recusado (não é UTF-8 bem formado)', () => {
    expect(parseClipboardEnvelope(`{"a":"\uD800"}`)).toEqual({ ok: false, code: 'encoding' });
  });

  it('profundidade e quantidade de valores são limitadas por varredura, sem parse', () => {
    const parse = vi.spyOn(JSON, 'parse');
    expect(parseClipboardEnvelope('['.repeat(100) + ']'.repeat(100))).toEqual({ ok: false, code: 'too-deep' });
    expect(parseClipboardEnvelope(`[${'0,'.repeat(5000)}0]`)).toEqual({ ok: false, code: 'too-many-values' });
    expect(parse).not.toHaveBeenCalled();
  });

  it('a varredura ignora chaves/colchetes dentro de strings e escapes', () => {
    expect(scanJsonText(`{"a":"${'['.repeat(500)}\\"]"}`, { maxDepth: 2, maxNodes: 10 })).toBe('ok');
    expect(scanJsonText('[[[]]]', { maxDepth: 2, maxNodes: 10 })).toBe('too-deep');
  });

  it('vazio, não-texto e texto que não é JSON', () => {
    expect(parseClipboardEnvelope(undefined)).toEqual({ ok: false, code: 'not-text' });
    expect(parseClipboardEnvelope('   ')).toEqual({ ok: false, code: 'empty' });
    expect(parseClipboardEnvelope('olá, texto comum')).toEqual({ ok: false, code: 'not-json' });
    expect(parseClipboardEnvelope('<script>alert(1)</script>')).toEqual({ ok: false, code: 'not-json' });
  });
});

describe('forma do envelope nativo', () => {
  it('aceita o envelope com uma raiz F01 e devolve a árvore reconstruída', () => {
    const parsed = parseClipboardEnvelope(envelope());
    expect(parsed).toMatchObject({ ok: true, siteurl: A, elementCount: 4, types: ['e-flexbox', 'e-heading', 'e-paragraph', 'e-button'] });
  });

  it('aceita o que o copy nativo escreve: htmlCache e campos de editor vazios são descartados e relatados', () => {
    const native = clone(f01) as any;
    native.htmlCache = '<div>render</div>';
    native.isInner = false;
    native.editor_settings = [];
    native.elements[0].htmlCache = '<h2>x</h2>';
    const parsed = parseClipboardEnvelope(envelope({}, [native]));
    expect(parsed).toMatchObject({ ok: true, omitted: ['htmlCache'] });
  });

  it.each([
    ['tipo de documento/template', envelope({ type: 'page' }), 'envelope-type'],
    ['content em vez de elements', JSON.stringify({ type: 'elementor', siteurl: A, content: [f01] }), 'not-envelope'],
    ['chave extra', envelope({ nonce: 'abc' }), 'not-envelope'],
    ['lista de envelope', JSON.stringify([{ type: 'elementor' }]), 'not-envelope'],
    ['sem elementos', envelope({}, []), 'not-envelope'],
    ['duas raízes', envelope({}, [f01, f01]), 'multiple'],
    ['siteurl externa', envelope({ siteurl: 'https://evil.example/wp-json/' }), 'siteurl'],
    ['siteurl com credencial', envelope({ siteurl: 'http://user:pw@127.0.0.1:8086/index.php?rest_route=/' }), 'siteurl'],
    ['siteurl não string', envelope({ siteurl: { href: A } }), 'siteurl'],
  ])('recusa %s', (_label, text, code) => {
    expect(parseClipboardEnvelope(text)).toMatchObject({ ok: false, code });
  });

  it.each([
    ['imagem', (t: any) => { t.elements[0].widgetType = 'e-image'; }],
    ['classe global', (t: any) => { t.settings.classes.value.push('g-1234567'); }],
    ['fonte', (t: any) => { const k = Object.keys(t.styles)[0]!; t.styles[k].variants[0].props['font-family'] = { $$type: 'string', value: 'Roboto' }; }],
    ['CSS customizado', (t: any) => { const k = Object.keys(t.styles)[0]!; t.styles[k].variants[0].custom_css = { raw: 'Ym9keXt9' }; }],
    ['script no título', (t: any) => { t.elements[0].settings.title.value = '<script>alert(1)</script>'; }],
    ['link com destino', (t: any) => { t.elements[2].settings.link = { $$type: 'link', value: { destination: { $$type: 'url', value: 'https://evil.example' }, isTargetBlank: null } }; }],
    ['interação', (t: any) => { t.interactions = [{ trigger: 'load' }]; }],
    ['texto sem limite', (t: any) => { t.elements[1].settings.paragraph.value = 'a'.repeat(5000); }],
  ])('recusa nó/setting sem suporte: %s', (_label, mutate) => {
    const tree = clone(f01) as any;
    mutate(tree);
    expect(parseClipboardEnvelope(envelope({}, [tree]))).toMatchObject({ ok: false, code: 'subset' });
  });
});

describe('texto escrito pela cópia', () => {
  it('é exatamente o envelope nativo e o destino o aceita', () => {
    const text = buildClipboardText(A, f01)!;
    const value = JSON.parse(text);
    expect(Object.keys(value)).toEqual(['type', 'siteurl', 'elements']);
    expect(value.type).toBe('elementor');
    expect(value.siteurl).toBe(A);
    expect(value.elements).toHaveLength(1);
    expect(parseClipboardEnvelope(text)).toMatchObject({ ok: true, elementCount: 4 });
  });

  it('não escreve siteurl fora da lista nem árvore fora do subconjunto', () => {
    expect(buildClipboardText('https://evil.example/wp-json/', f01)).toBeNull();
    expect(buildClipboardText('http://127.0.0.1:8086/wp-json/', f01)).toBeNull();
    const tree = clone(f01) as any;
    tree.elements[0].widgetType = 'e-image';
    expect(buildClipboardText(A, tree)).toBeNull();
  });
});
