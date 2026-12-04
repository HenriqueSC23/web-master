import { readFileSync } from 'node:fs';
import { parsePocComponent, PayloadBoundaryError } from '@webmaster/contracts';
import { describe, expect, it } from 'vitest';
import { convertSnapshot, escapeText } from './convert.ts';
import { LIMITS, parseSnapshotBytes, SnapshotInputError, snapshotSchema, type SnapshotNode } from './snapshot.ts';

const FIXTURE = new URL('./fixtures/synthetic-hero.snapshot.json', import.meta.url);
const raw = () => JSON.parse(readFileSync(FIXTURE, 'utf8'));
const convert = (value: unknown) => convertSnapshot(snapshotSchema.parse(value));
const codes = (r: ReturnType<typeof convert>, severity = 'error') => r.diagnostic.issues.filter(i => i.severity === severity).map(i => i.code);
type El = Record<string, any>;
const props = (el: El) => (Object.values(el.styles)[0] as El).variants[0].props;

describe('synthetic hero mapping (shape evidenced by pinned Elementor sources)', () => {
  const result = convert(raw());
  const root = result.component!.implementation.document.content[0] as El;
  const [heading, paragraph, button] = root.elements as El[];

  it('generates a contract-valid package that stays unverified and synthetic', () => {
    expect(result.diagnostic.status).toBe('generated-unverified');
    expect(result.diagnostic.elementorExecution).toBe('not-executed');
    expect(() => parsePocComponent(result.component)).not.toThrow();
    expect(result.component!.evidence.status).toBe('unverified');
    expect(result.component!.source).toMatchObject({ kind: 'synthetic', nodeId: '1:2' });
    expect(result.component!.assets).toEqual([]);
    expect(result.component!.requirements.features).toEqual(['atomic:e-button', 'atomic:e-flexbox', 'atomic:e-heading', 'atomic:e-paragraph']);
    expect(result.component!.implementation.document).toMatchObject({ type: 'page', version: '0.4' });
  });

  it('maps linear Auto Layout to e-flexbox with explicit padding/alignment', () => {
    expect(root).toMatchObject({ elType: 'e-flexbox', isInner: false, version: '0.0', editor_settings: [] });
    expect(root.widgetType).toBeUndefined();
    const p = props(root);
    expect(p['flex-direction']).toEqual({ $$type: 'string', value: 'column' });
    expect(p.gap).toEqual({ $$type: 'size', value: { size: 24, unit: 'px' } });
    expect(p['justify-content'].value).toBe('flex-start');
    expect(p['align-items'].value).toBe('flex-start');
    expect(p.padding).toEqual({ $$type: 'dimensions', value: {
      'block-start': { $$type: 'size', value: { size: 64, unit: 'px' } },
      'inline-end': { $$type: 'size', value: { size: 48, unit: 'px' } },
      'block-end': { $$type: 'size', value: { size: 64, unit: 'px' } },
      'inline-start': { $$type: 'size', value: { size: 48, unit: 'px' } },
    } });
    expect(p.background).toEqual({ $$type: 'background', value: { color: { $$type: 'color', value: '#f4f4f5' } } });
    const styleId = Object.keys(root.styles)[0]!;
    expect(root.settings.classes).toEqual({ $$type: 'classes', value: [styleId] });
    expect(styleId).toMatch(new RegExp(`^e-${root.id}-[0-9a-f]{7}$`));
  });

  it('keeps text editable and escaped, with heading semantics only from annotation', () => {
    expect(heading).toMatchObject({ elType: 'widget', widgetType: 'e-heading' });
    expect(heading.settings.tag).toEqual({ $$type: 'string', value: 'h1' });
    expect(heading.settings.title).toEqual({ $$type: 'escaped-html', value: 'Componentes Atomic &lt;editaveis&gt;' });
    expect(props(heading)['font-family']).toEqual({ $$type: 'font-family', value: 'Inter' });
    expect(props(heading)['font-weight'].value).toBe('700');
    expect(props(heading)['line-height']).toEqual({ $$type: 'size', value: { size: 120, unit: '%' } });
    expect(props(heading)['letter-spacing']).toEqual({ $$type: 'size', value: { size: -0.02, unit: 'em' } });
    expect(paragraph.widgetType).toBe('e-paragraph');
    expect(paragraph.settings.paragraph.value).toBe('Texto de apoio<br>em duas linhas.');
    expect(props(paragraph).color.value).toBe('rgba(63, 63, 70, 0.9)');
    expect(result.diagnostic.missing.semanticsInferred).toEqual(['1:4']);
  });

  it('maps annotated button without inventing link or action', () => {
    expect(button.widgetType).toBe('e-button');
    expect(button.settings.text.value).toBe('Saiba mais');
    expect(button.settings.link).toBeUndefined();
    expect(button.settings.tag).toBeUndefined();
    expect(props(button)['border-radius'].value).toEqual({ size: 8, unit: 'px' });
    expect(codes(result, 'info')).toContain('button-action-missing');
  });

  it('overrides the native button base radius for explicitly square Figma corners', () => {
    const input = raw();
    input.root.children[2].styles.cornerRadius = 0;
    const converted = convert(input);
    const convertedButton = (converted.component!.implementation.document.content[0] as El).elements[2];
    // Elementor 4.4.2 atomic-button.php:125-128 supplies 2px when this prop is omitted.
    expect(props(convertedButton)['border-radius']).toEqual({ $$type: 'size', value: { size: 0, unit: 'px' } });
    expect(converted.component!.evidence.status).toBe('unverified');

    delete input.root.children[2].styles.cornerRadius;
    const withoutRadius = convert(input);
    const withoutRadiusButton = (withoutRadius.component!.implementation.document.content[0] as El).elements[2];
    expect(props(withoutRadiusButton)['border-radius']).toBeUndefined();
  });

  it('reports missing fonts, mobile and serializer gaps', () => {
    expect(result.diagnostic.missing.fonts.map(f => f.style)).toEqual(['Bold', 'Regular', 'Semi Bold']);
    expect(result.diagnostic.missing.fonts.every(f => !f.binaryProvided && !f.licenseKnown)).toBe(true);
    expect(result.diagnostic.missing.mobile).toBe('absent-adaptation-required');
    expect(codes(result, 'warning')).toEqual(expect.arrayContaining(['mobile-reference-absent', 'layout-positioning-not-serialized', 'fixed-size-not-applied', 'font-binary-missing']));
  });

  it('is deterministic', () => {
    expect(convert(raw()).component).toEqual(result.component);
  });
});

function mutate(fn: (s: any) => void) {
  const s = raw();
  fn(s);
  return convert(s);
}
const child = (s: any, i: number) => s.root.children[i];

describe('refusals produce a diagnostic and no package', () => {
  it.each<[string, (s: any) => void, string]>([
    ['grid layout', s => { s.root.styles.autoLayout.direction = 'GRID'; }, 'unsupported-layout-mode'],
    ['wrapping layout', s => { s.root.styles.autoLayout.wrap = 'WRAP'; }, 'unsupported-layout-wrap'],
    ['absolute container', s => { delete child(s, 2).styles.autoLayout; delete s.annotations['1:5']; }, 'no-auto-layout'],
    ['vector node', s => { s.root.children.push({ id: '1:9', name: 'Icon', type: 'VECTOR' }); }, 'unsupported-node-type'],
    ['image fill', s => { s.root.children.push({ id: '1:9', name: 'Foto', type: 'RECTANGLE', styles: { fills: [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: 'abc' }] } }); }, 'image-media-unresolved'],
    ['truncated subtree', s => { delete child(s, 2).children; child(s, 2).childCount = 1; }, 'truncated-subtree'],
    ['mixed font', s => { child(s, 0).styles.fontFamily = 'mixed'; }, 'mixed-text-style'],
    ['mixed fills on text', s => { child(s, 1).styles.fills = 'mixed'; }, 'mixed-fills'],
    ['missing characters', s => { delete child(s, 1).characters; }, 'text-content-missing'],
    ['annotation for unknown node', s => { s.annotations['9:9'] = { role: 'paragraph' }; }, 'annotation-unknown-node'],
    ['heading annotation on frame', s => { s.annotations['1:5'] = { role: 'heading', level: 2 }; }, 'annotation-mismatch'],
    ['button with two children', s => { child(s, 2).children.push({ ...child(s, 2).children[0], id: '1:7' }); }, 'button-structure-unsupported'],
    ['selection mismatch', s => { s.provenance.selection.nodeId = '1:99'; }, 'selection-mismatch'],
    ['mobile frame', s => { s.mobile = { kind: 'frame', nodeId: '2:1' }; }, 'mobile-frame-unsupported'],
    ['hidden root', s => { s.root.styles.visible = false; }, 'hidden-node'],
  ])('%s', (_name, fn, code) => {
    const r = mutate(fn);
    expect(r.component).toBeUndefined();
    expect(r.diagnostic.status).toBe('refused');
    expect(codes(r)).toContain(code);
  });

  it('refuses a TEXT root', () => {
    const s = raw();
    s.root = { ...child(s, 1), id: '1:2' };
    s.annotations = {};
    expect(codes(convert(s))).toContain('root-not-container');
  });

  it('lists image nodes as missing originals', () => {
    const r = mutate(s => { s.root.children.push({ id: '1:9', name: 'Foto', type: 'RECTANGLE', styles: { fills: [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: 'abc' }] } }); });
    expect(r.diagnostic.missing.images).toEqual([{ nodeId: '1:9', name: 'Foto', asset: 'none', structureValidated: false, pixelsValidated: false, transported: false }]);
  });

  it('reports unmapped visuals as losses instead of flattening them', () => {
    const r = mutate(s => { s.root.styles.effects = [{ type: 'LAYER_BLUR', radius: 4 }]; s.root.styles.fills = [{ type: 'GRADIENT_LINEAR', gradientStops: [], gradientTransform: [[1, 0, 0], [0, 1, 0]] }]; });
    expect(r.component).toBeDefined();
    expect(codes(r, 'warning')).toEqual(expect.arrayContaining(['unsupported-effects', 'unsupported-fill']));
    expect(props(r.component!.implementation.document.content[0] as El).background).toBeUndefined();
  });

  it('flags unaudited Bridge versions for real snapshots', () => {
    const r = mutate(s => {
      s.provenance = { ...s.provenance, kind: 'bridge', tool: { name: 'get_node', options: {} }, fileKey: 'abc123', selection: { nodeId: '1:2', confirmedBy: 'user' }, bridge: { serverVersion: '0.0.22' } };
    });
    expect(codes(r, 'warning')).toContain('bridge-version-unaudited');
    expect(r.component?.source.kind).toBe('figma');
    expect(r.component?.evidence.status).toBe('unverified');
  });
});

describe('envelope and reader limits (payload boundary, then Figma tree, then schema)', () => {
  const bytes = (v: unknown) => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
  const boundaryCode = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return error instanceof PayloadBoundaryError ? error.code : `other:${(error as Error).name}`;
    }
    return 'no-error';
  };

  it('accepts the fixture through the bounded reader', () => {
    expect(parseSnapshotBytes(bytes(raw()))).toMatchObject({ nodes: 5, depth: 3 });
  });
  it('rejects more than 2 MiB before decoding', () => {
    const big = new Uint8Array(LIMITS.maxBytes + 1).fill(0xff); // invalid UTF-8: proves size is checked first
    expect(boundaryCode(() => parseSnapshotBytes(big))).toBe('payload-too-large');
  });
  it('rejects invalid UTF-8, a BOM, invalid JSON and non-object roots', () => {
    expect(boundaryCode(() => parseSnapshotBytes(new Uint8Array([0x7b, 0xff, 0x7d])))).toBe('invalid-encoding');
    expect(boundaryCode(() => parseSnapshotBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes(raw())])))).toBe('invalid-encoding');
    expect(boundaryCode(() => parseSnapshotBytes(bytes('{')))).toBe('invalid-json');
    expect(() => parseSnapshotBytes(bytes('[]'))).toThrow(SnapshotInputError);
  });
  it('rejects more than 5000 JSON values before JSON.parse builds the tree', () => {
    const s = raw();
    s.provenance.tool.options = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, i]));
    expect(boundaryCode(() => parseSnapshotBytes(bytes(s)))).toBe('too-many-nodes');
  });
  it('rejects JSON nesting deeper than 50 anywhere, not only in children', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 50; i += 1) deep = [deep];
    const s = raw();
    s.provenance.tool.options = { deep };
    expect(boundaryCode(() => parseSnapshotBytes(bytes(s)))).toBe('too-deep');
  });
  it('rejects prototype keys at the boundary', () => {
    const text = JSON.stringify(raw()).replace('"annotations":{', '"annotations":{"__proto__":{"role":"paragraph"},');
    expect(boundaryCode(() => parseSnapshotBytes(bytes(text)))).toBe('forbidden-key');
  });
  it('rejects more than 1000 Figma nodes within the JSON budget', () => {
    const s = raw();
    s.root.children = Array.from({ length: 1000 }, (_, i) => ({ id: `${i}:1`, name: '', type: 'TEXT' }));
    expect(() => parseSnapshotBytes(bytes(s))).toThrow(/1000 Figma nodes/);
  });
  it('rejects Figma depth above 20 while JSON depth is still legal', () => {
    const s = raw();
    let node: SnapshotNode = { id: 'd:0', name: 'd', type: 'FRAME' };
    for (let i = 1; i < 20; i += 1) node = { id: `d:${i}`, name: 'd', type: 'FRAME', children: [node] };
    s.root.children.push(node);
    expect(() => parseSnapshotBytes(bytes(s))).toThrow(/Figma depth 20/);
  });
  it('reaches the schema only after both boundaries; schema issues do not echo values or controls', () => {
    const s = raw();
    s.provenance.kind = 'SECRET-VALUE';
    child(s, 2).styles['x\u0007y'.padEnd(80, 'z')] = 'SECRET-VALUE-2';
    try {
      parseSnapshotBytes(bytes(s));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(SnapshotInputError);
      const text = (error as SnapshotInputError).issues.join('\n');
      expect(text).toMatch(/provenance/);
      expect(text).not.toContain('SECRET-VALUE');
      for (const issue of (error as SnapshotInputError).issues) {
        expect(issue).not.toMatch(/[\u0000-\u001f\u007f-\uffff]/);
        expect(issue.length).toBeLessThanOrEqual(410);
      }
    }
  });

  it('rejects synthetic data disguised as a Bridge read', () => {
    const s = raw();
    s.provenance.tool.name = 'get_node';
    expect(() => parseSnapshotBytes(bytes(s))).toThrow(SnapshotInputError);
  });
  it('requires fileKey and user selection for Bridge snapshots', () => {
    const s = raw();
    s.provenance = { ...s.provenance, kind: 'bridge', tool: { name: 'get_node', options: {} }, selection: { nodeId: '1:2', confirmedBy: 'user' } };
    expect(() => parseSnapshotBytes(bytes(s))).toThrow(SnapshotInputError);
  });
  it('rejects client-declared hashes/MIME on assets', () => {
    const s = raw();
    s.assets = [{ nodeId: '1:2', path: 'a.png', origin: 'original', sha256: 'a'.repeat(64), mimeType: 'image/png' }];
    expect(() => parseSnapshotBytes(bytes(s))).toThrow(SnapshotInputError);
  });
});

describe('escapeText', () => {
  it('escapes markup and keeps line breaks as <br>', () => {
    expect(escapeText('<script>a & "b"</script>\r\nc\u2028d')).toBe('&lt;script&gt;a &amp; &quot;b&quot;&lt;/script&gt;<br>c<br>d');
  });
});
