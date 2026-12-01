import { createHash } from 'node:crypto';
import { parsePocComponent, type PocComponent } from '@webmaster/contracts';
import type { AssetCheck } from './assets.ts';
import type { Annotation, Paint, Snapshot, SnapshotNode } from './snapshot.ts';
import { SOURCES, sourceNotes } from './sources.ts';

export type Severity = 'error' | 'warning' | 'info';
export type Issue = { severity: Severity; code: string; message: string; nodeId?: string };

export type Diagnostic = {
  format: 'webmaster.figma-import-diagnostic';
  formatVersion: 1;
  status: 'generated-unverified' | 'refused';
  componentId: string;
  elementorExecution: 'not-executed';
  input: { sha256?: string | undefined; bytes?: number | undefined; nodes?: number | undefined; depth?: number | undefined; provenance: Snapshot['provenance'] };
  sources: { elementorTarget: string; elementorCommit: string; elementorComparedCommit: string; bridgeCommit: string };
  counts: { errors: number; warnings: number; info: number };
  issues: Issue[];
  mapping: Array<{ nodeId: string; name: string; figmaType: string; target: string }>;
  missing: {
    fonts: Array<{ family: string; style?: string | undefined; weight?: number | undefined; binaryProvided: false; licenseKnown: false }>;
    images: Array<{ nodeId: string; name: string; asset: 'none' | 'signature-hash-inspected' | 'invalid'; structureValidated: false; pixelsValidated: false; transported: false }>;
    mobile: 'absent-adaptation-required' | 'frame-provided-not-supported';
    semanticsInferred: string[];
    tokenReferences: string[];
  };
};

export type ConvertOptions = {
  componentId?: string | undefined;
  assetChecks?: AssetCheck[] | undefined;
  input?: { sha256?: string; bytes?: number; nodes?: number; depth?: number } | undefined;
};

export type ConvertResult = { diagnostic: Diagnostic; component?: PocComponent };

type StyleProps = Record<string, unknown>;
type ElementorNode = Record<string, unknown>;

const CONTAINER_TYPES = new Set(['FRAME', 'COMPONENT', 'INSTANCE']);
const FONT_WEIGHTS = new Set([100, 200, 300, 400, 500, 600, 700, 800, 900]);

const str = (value: string) => ({ $$type: 'string', value });
const px = (size: number) => ({ $$type: 'size', value: { size: round(size), unit: 'px' } });
const size = (value: number, unit: string) => ({ $$type: 'size', value: { size: round(value), unit } });
const color = (value: string) => ({ $$type: 'color', value });
const round = (n: number) => Math.round(n * 1000) / 1000;

export function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/\r\n|\r|\n|\u2028/g, '<br>');
}

function slugify(value: string): string {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}

class Converter {
  readonly issues: Issue[] = [];
  readonly mapping: Diagnostic['mapping'] = [];
  readonly fonts = new Map<string, Diagnostic['missing']['fonts'][number]>();
  readonly images: Diagnostic['missing']['images'] = [];
  readonly inferred: string[] = [];
  readonly tokens = new Set<string>();
  readonly widgets = new Set<string>();
  readonly visited = new Set<string>();
  private readonly ids = new Set<string>();

  private readonly snapshot: Snapshot;

  constructor(snapshot: Snapshot) {
    this.snapshot = snapshot;
  }

  issue(severity: Severity, code: string, message: string, nodeId?: string) {
    this.issues.push(nodeId === undefined ? { severity, code, message } : { severity, code, message, nodeId });
  }

  private hash(nodeId: string, salt: string, length: number): string {
    return createHash('sha256').update(`${this.snapshot.root.id}\u0000${nodeId}\u0000${salt}`).digest('hex').slice(0, length);
  }

  private newId(nodeId: string): string {
    const id = this.hash(nodeId, 'element', 8);
    if (this.ids.has(id)) throw new Error(`Element id collision for node ${nodeId}`);
    this.ids.add(id);
    return id;
  }

  private annotation(node: SnapshotNode): Annotation | undefined {
    return this.snapshot.annotations[node.id];
  }

  private record(node: SnapshotNode, target: string) {
    this.mapping.push({ nodeId: node.id, name: node.name, figmaType: node.type, target });
  }

  /** Builds the element; style props are kept on a single local class (desktop, normal state). */
  private element(node: SnapshotNode, base: { elType: string; widgetType?: string }, settings: Record<string, unknown>, props: StyleProps, children: ElementorNode[]): ElementorNode {
    const id = this.newId(node.id);
    const out: ElementorNode = { id, elType: base.elType };
    if (base.widgetType) {
      out.widgetType = base.widgetType;
      this.widgets.add(base.widgetType);
    } else {
      this.widgets.add(base.elType);
    }
    let styles: unknown = [];
    if (Object.keys(props).length > 0) {
      const styleId = `e-${id}-${this.hash(node.id, 'style', 7)}`;
      settings = { classes: { $$type: 'classes', value: [styleId] }, ...settings };
      styles = { [styleId]: { id: styleId, label: 'local', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props }] } };
    }
    Object.assign(out, { isInner: false, settings, elements: children, styles, editor_settings: [], version: '0.0' });
    return out;
  }

  /** Common visual properties that this unit does not map: reported, never flattened. */
  private reportCommonLosses(node: SnapshotNode) {
    const s = node.styles ?? {};
    if (s.effects?.length) this.issue('warning', 'unsupported-effects', `Effects (${s.effects.map(e => e.type).join(', ')}) not mapped; manual review required`, node.id);
    if (s.strokes === 'mixed' || (s.strokes && s.strokes.length > 0)) this.issue('warning', 'unsupported-strokes', 'Strokes/borders not mapped in this unit', node.id);
    if (s.opacity !== undefined && s.opacity < 1) this.issue('warning', 'unsupported-opacity', `Layer opacity ${s.opacity} not mapped`, node.id);
    if (s.rotation) this.issue('warning', 'unsupported-rotation', `Rotation ${s.rotation} not mapped`, node.id);
    if (s.blendMode && !['PASS_THROUGH', 'NORMAL'].includes(s.blendMode)) this.issue('warning', 'unsupported-blend-mode', `Blend mode ${s.blendMode} not mapped`, node.id);
    if (s.fillStyleId) {
      this.tokens.add(s.fillStyleId);
      this.issue('warning', 'style-token-unresolved', 'Fill style reference present but its definition was not supplied; raw value used, binding lost', node.id);
    }
  }

  /** Single visible SOLID paint → CSS color. Anything else is reported. */
  private paintColor(node: SnapshotNode, paints: Paint[] | 'mixed' | undefined, what: string): string | undefined {
    if (paints === undefined || paints.length === 0) return undefined;
    if (paints === 'mixed') {
      this.issue('error', 'mixed-fills', `${what} has mixed fills; cannot be represented by one value`, node.id);
      return undefined;
    }
    const solids = paints.filter(p => p.type === 'SOLID');
    if (paints.length !== 1 || solids.length !== 1) {
      this.issue('warning', 'unsupported-fill', `${what} fills (${paints.map(p => p.type).join(', ')}) not mapped; only a single solid fill is supported`, node.id);
      return undefined;
    }
    const paint = solids[0]!;
    if (paint.opacity === undefined || paint.opacity >= 1) return paint.color.toLowerCase();
    const n = parseInt(paint.color.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${round(paint.opacity)})`;
  }

  private hasImageFill(node: SnapshotNode): boolean {
    const fills = node.styles?.fills;
    return Array.isArray(fills) && fills.some(p => p.type === 'IMAGE');
  }

  private boxProps(node: SnapshotNode): StyleProps {
    const s = node.styles ?? {};
    const props: StyleProps = {};
    const bg = this.paintColor(node, s.fills, 'Container');
    if (bg) props.background = { $$type: 'background', value: { color: color(bg) } };
    // e-button has a native 2px base radius; an explicit Figma zero must override it.
    if (typeof s.cornerRadius === 'number') props['border-radius'] = px(s.cornerRadius);
    if (s.cornerRadius === 'mixed' || s.cornerRadii) this.issue('warning', 'unsupported-corner-radii', 'Per-corner radii not mapped', node.id);
    // Bridge omits padding when all sides are 0; e-flexbox has a 10px base padding, so 0 is explicit.
    const p = s.padding ?? { top: 0, right: 0, bottom: 0, left: 0 };
    props.padding = p.top === p.right && p.right === p.bottom && p.bottom === p.left
      ? px(p.top)
      : { $$type: 'dimensions', value: { 'block-start': px(p.top), 'inline-end': px(p.right), 'block-end': px(p.bottom), 'inline-start': px(p.left) } };
    if (s.clipsContent) this.issue('info', 'clip-not-mapped', 'clipsContent (overflow) not mapped', node.id);
    return props;
  }

  private flexProps(node: SnapshotNode): StyleProps | undefined {
    const layout = node.styles?.autoLayout!;
    const direction = ({ HORIZONTAL: 'row', VERTICAL: 'column' } as Record<string, string>)[layout.direction];
    if (!direction) {
      this.issue('error', 'unsupported-layout-mode', `Auto Layout mode ${layout.direction} is outside the linear scope`, node.id);
      return undefined;
    }
    if (layout.wrap && layout.wrap !== 'NO_WRAP') {
      this.issue('error', 'unsupported-layout-wrap', `Auto Layout wrap ${layout.wrap} is outside the linear scope`, node.id);
      return undefined;
    }
    const props: StyleProps = { 'flex-direction': str(direction) };
    const justify = ({ MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between' } as Record<string, string>)[layout.primaryAxisAlign];
    if (justify) props['justify-content'] = str(justify);
    else this.issue('warning', 'unmapped-primary-align', `Primary axis alignment ${layout.primaryAxisAlign} not mapped`, node.id);
    const align = ({ MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end' } as Record<string, string>)[layout.counterAxisAlign];
    if (align) props['align-items'] = str(align);
    else this.issue('warning', 'unmapped-counter-align', `Counter axis alignment ${layout.counterAxisAlign} not mapped`, node.id);
    if (layout.primaryAxisAlign === 'SPACE_BETWEEN') {
      this.issue('info', 'gap-auto', 'Spacing is "auto" (space-between); itemSpacing not emitted', node.id);
    } else if (layout.gap !== 0) {
      props.gap = px(layout.gap);
    }
    if (layout.primaryAxisSizing === 'FIXED' || layout.counterAxisSizing === 'FIXED') {
      const b = node.bounds;
      this.issue('warning', 'fixed-size-not-applied',
        `Fixed sizing${b ? ` (${round(b.width)}×${round(b.height)}px)` : ''} not emitted; the element stays fluid and needs responsive review`, node.id);
    }
    return { ...props, ...this.boxProps(node) };
  }

  private textProps(node: SnapshotNode): StyleProps | undefined {
    const s = node.styles ?? {};
    const props: StyleProps = {};
    let blocked = false;
    const mixedError = (field: string) => {
      this.issue('error', 'mixed-text-style', `Text ${field} is mixed; rich text ranges are not converted`, node.id);
      blocked = true;
    };
    if (s.fontFamily === 'mixed') mixedError('font family');
    else if (s.fontFamily) props['font-family'] = { $$type: 'font-family', value: s.fontFamily };
    else this.issue('warning', 'font-missing', 'Font family not present in snapshot', node.id);
    if (s.fontWeight === 'mixed') mixedError('weight');
    else if (typeof s.fontWeight === 'number') {
      if (FONT_WEIGHTS.has(s.fontWeight)) props['font-weight'] = str(String(s.fontWeight));
      else this.issue('warning', 'unmapped-font-weight', `Font weight ${s.fontWeight} not in the Atomic enum`, node.id);
    }
    if (s.fontFamily && s.fontFamily !== 'mixed') {
      const key = `${s.fontFamily}|${s.fontStyle ?? ''}|${typeof s.fontWeight === 'number' ? s.fontWeight : ''}`;
      this.fonts.set(key, { family: s.fontFamily, style: s.fontStyle, weight: typeof s.fontWeight === 'number' ? s.fontWeight : undefined, binaryProvided: false, licenseKnown: false });
    }
    if (s.fontStyle && /italic/i.test(s.fontStyle)) {
      props['font-style'] = str('italic');
      this.issue('info', 'font-style-from-name', `Italic inferred from Figma style name "${s.fontStyle}"`, node.id);
    }
    if (s.fontSize === 'mixed') mixedError('size');
    else if (typeof s.fontSize === 'number') props['font-size'] = px(s.fontSize);
    const textColor = this.paintColor(node, s.fills, 'Text');
    if (textColor) props.color = color(textColor);
    if (s.fills === 'mixed') blocked = true;
    if (s.lineHeight === 'mixed') mixedError('line height');
    else if (s.lineHeight?.unit === 'PIXELS' && s.lineHeight.value !== undefined) props['line-height'] = px(s.lineHeight.value);
    else if (s.lineHeight?.unit === 'PERCENT' && s.lineHeight.value !== undefined) props['line-height'] = size(s.lineHeight.value, '%');
    else if (s.lineHeight && s.lineHeight.unit !== 'AUTO') this.issue('warning', 'unmapped-line-height', `Line height unit ${s.lineHeight.unit} not mapped`, node.id);
    if (s.letterSpacing === 'mixed') mixedError('letter spacing');
    else if (s.letterSpacing && s.letterSpacing.value !== 0) {
      if (s.letterSpacing.unit === 'PIXELS') props['letter-spacing'] = px(s.letterSpacing.value);
      else if (s.letterSpacing.unit === 'PERCENT') props['letter-spacing'] = size(s.letterSpacing.value / 100, 'em');
      else this.issue('warning', 'unmapped-letter-spacing', `Letter spacing unit ${s.letterSpacing.unit} not mapped`, node.id);
    }
    if (s.textAlignHorizontal === 'mixed') mixedError('alignment');
    else if (s.textAlignHorizontal) {
      const a = ({ LEFT: 'start', CENTER: 'center', RIGHT: 'end', JUSTIFIED: 'justify' } as Record<string, string>)[s.textAlignHorizontal];
      if (a) props['text-align'] = str(a);
      else this.issue('warning', 'unmapped-text-align', `Text alignment ${s.textAlignHorizontal} not mapped`, node.id);
    }
    if (s.textDecoration === 'mixed') mixedError('decoration');
    else if (s.textDecoration === 'UNDERLINE') props['text-decoration'] = str('underline');
    else if (s.textDecoration === 'STRIKETHROUGH') props['text-decoration'] = str('line-through');
    if (s.textAlignVertical && s.textAlignVertical !== 'TOP') this.issue('warning', 'unmapped-vertical-align', `Vertical text alignment ${s.textAlignVertical} not mapped`, node.id);
    if (s.textAutoResize && s.textAutoResize !== 'WIDTH_AND_HEIGHT') this.issue('warning', 'fixed-size-not-applied', `Text box sizing ${s.textAutoResize} not emitted; text width stays fluid`, node.id);
    this.reportCommonLosses(node);
    return blocked ? undefined : props;
  }

  private textContent(node: SnapshotNode): string | undefined {
    if (node.characters === undefined) {
      this.issue('error', 'text-content-missing', 'TEXT node has no characters in snapshot', node.id);
      return undefined;
    }
    if (node.characters.trim() === '') {
      this.issue('error', 'text-empty', 'TEXT node is empty; nothing editable to generate', node.id);
      return undefined;
    }
    return escapeText(node.characters);
  }

  private text(node: SnapshotNode, annotation: Annotation | undefined): ElementorNode | undefined {
    const content = this.textContent(node);
    const props = this.textProps(node);
    if (content === undefined || props === undefined) return undefined;
    if (annotation?.role === 'heading') {
      this.record(node, `e-heading(h${annotation.level})`);
      return this.element(node, { elType: 'widget', widgetType: 'e-heading' }, { tag: str(`h${annotation.level}`), title: { $$type: 'escaped-html', value: content } }, props, []);
    }
    if (annotation?.role === 'button') {
      this.issue('info', 'button-action-missing', 'Button has no link/action in the snapshot; none was invented', node.id);
      this.record(node, 'e-button');
      return this.element(node, { elType: 'widget', widgetType: 'e-button' }, { text: { $$type: 'escaped-html', value: content } }, props, []);
    }
    if (!annotation) {
      this.inferred.push(node.id);
      this.issue('warning', 'semantic-inferred', 'No semantic annotation; text mapped to paragraph (p). Annotate headings/buttons for correct semantics', node.id);
    }
    this.record(node, 'e-paragraph');
    return this.element(node, { elType: 'widget', widgetType: 'e-paragraph' }, { paragraph: { $$type: 'escaped-html', value: content } }, props, []);
  }

  private button(node: SnapshotNode): ElementorNode | undefined {
    const children = node.children ?? [];
    const only = children[0];
    if (!node.styles?.autoLayout || children.length !== 1 || only?.type !== 'TEXT') {
      this.issue('error', 'button-structure-unsupported', 'Annotated button must be an Auto Layout container with exactly one TEXT child', node.id);
      return undefined;
    }
    this.visited.add(only.id);
    if (this.annotation(only)) this.issue('error', 'annotation-conflict', 'Text inside an annotated button cannot carry its own annotation', only.id);
    const layout = this.flexProps(node);
    const content = this.textContent(only);
    const textProps = this.textProps(only);
    this.reportCommonLosses(node);
    if (!layout || content === undefined || !textProps) return undefined;
    const props: StyleProps = { ...textProps };
    for (const key of ['background', 'border-radius', 'padding'] as const) if (layout[key]) props[key] = layout[key];
    this.issue('info', 'button-layout-simplified', 'Button inner Auto Layout (direction/gap/alignment) folded into the e-button box; check text alignment', node.id);
    this.issue('info', 'button-action-missing', 'Button has no link/action in the snapshot; none was invented', node.id);
    this.record(node, 'e-button');
    return this.element(node, { elType: 'widget', widgetType: 'e-button' }, { text: { $$type: 'escaped-html', value: content } }, props, []);
  }

  private container(node: SnapshotNode): ElementorNode | undefined {
    if (!node.styles?.autoLayout) {
      this.issue('error', 'no-auto-layout', 'Container without Auto Layout (absolute positioning) is outside the linear scope', node.id);
      return undefined;
    }
    const props = this.flexProps(node);
    this.reportCommonLosses(node);
    const children: ElementorNode[] = [];
    for (const child of node.children ?? []) {
      const el = this.visit(child);
      if (el) children.push(el);
    }
    if (!props) return undefined;
    this.record(node, 'e-flexbox');
    return this.element(node, { elType: 'e-flexbox' }, {}, props, children);
  }

  visit(node: SnapshotNode, isRoot = false): ElementorNode | undefined {
    this.visited.add(node.id);
    if (node.styles?.visible === false) {
      this.issue(isRoot ? 'error' : 'info', 'hidden-node', 'Hidden node skipped', node.id);
      return undefined;
    }
    if (node.childCount !== undefined && node.children === undefined) {
      this.issue('error', 'truncated-subtree', `Children truncated by the read tool (childCount ${node.childCount}); request a deeper snapshot`, node.id);
      return undefined;
    }
    const annotation = this.annotation(node);
    if (this.hasImageFill(node)) {
      this.images.push({ nodeId: node.id, name: node.name, asset: 'none', structureValidated: false, pixelsValidated: false, transported: false });
      this.issue('error', 'image-media-unresolved',
        'Image fill needs a WordPress media item (id/url) created by the editor adapter; imageHash/screenshot is not the original. No e-image emitted', node.id);
      return undefined;
    }
    if (node.type === 'TEXT') {
      if (isRoot) {
        this.issue('error', 'root-not-container', 'Selected root must be an Auto Layout container', node.id);
        return undefined;
      }
      return this.text(node, annotation);
    }
    if (CONTAINER_TYPES.has(node.type)) {
      if (node.type === 'INSTANCE' || node.type === 'COMPONENT') this.issue('info', 'component-link-not-preserved', `${node.type} converted as a plain container; Figma component link is not preserved`, node.id);
      if (annotation && annotation.role !== 'button') {
        this.issue('error', 'annotation-mismatch', `Annotation ${annotation.role} only applies to TEXT nodes`, node.id);
        return undefined;
      }
      if (annotation?.role === 'button') {
        if (isRoot) {
          this.issue('error', 'root-not-container', 'Selected root cannot be a button', node.id);
          return undefined;
        }
        return this.button(node);
      }
      return this.container(node);
    }
    this.issue('error', 'unsupported-node-type', `Node type ${node.type} has no mapping in this unit; not flattened to image/HTML`, node.id);
    return undefined;
  }
}

export function convertSnapshot(snapshot: Snapshot, options: ConvertOptions = {}): ConvertResult {
  const c = new Converter(snapshot);
  const p = snapshot.provenance;

  if (p.kind === 'synthetic') c.issue('info', 'synthetic-input', 'Input is a labelled synthetic fixture, not data extracted from Figma');
  if (p.kind === 'bridge' && p.bridge?.serverVersion !== SOURCES.bridge.declaredVersion) {
    c.issue('warning', 'bridge-version-unaudited',
      `Node format evidence is pinned to Bridge ${SOURCES.bridge.declaredVersion} (${SOURCES.bridge.commit.slice(0, 7)}); server ${p.bridge?.serverVersion ?? 'unknown'} not audited`);
  }
  if (p.selection.nodeId !== snapshot.root.id) c.issue('error', 'selection-mismatch', `Selected node ${p.selection.nodeId} differs from snapshot root ${snapshot.root.id}`);
  c.issue('warning', 'layout-positioning-not-serialized',
    'The Bridge serializer does not include layoutPositioning/layoutGrow/layoutAlign/layoutSizing; absolute children and fill/hug child sizing cannot be detected');
  c.issue('info', 'variables-not-serialized', 'Variable bindings are not part of the node snapshot; tokens output stays empty');
  if (snapshot.mobile.kind === 'absent') {
    c.issue('warning', 'mobile-reference-absent', 'No mobile frame: only a desktop variant is emitted; any mobile behaviour is an adaptation, not a reproduction');
  } else {
    c.issue('error', 'mobile-frame-unsupported', 'Mobile frame conversion is not implemented in this unit', snapshot.mobile.nodeId);
  }

  let root: ElementorNode | undefined;
  try {
    root = c.visit(snapshot.root, true);
  } catch (error) {
    c.issue('error', 'internal-id-collision', (error as Error).message);
  }

  for (const nodeId of Object.keys(snapshot.annotations)) {
    if (!c.visited.has(nodeId)) c.issue('error', 'annotation-unknown-node', 'Annotation targets a node absent from the snapshot', nodeId);
  }
  const imageIds = new Set(c.images.map(i => i.nodeId));
  for (const check of options.assetChecks ?? []) {
    const image = c.images.find(i => i.nodeId === check.nodeId);
    if (!imageIds.has(check.nodeId) || !image) {
      c.issue('error', 'asset-unreferenced', `Asset ${check.path} is not attached to an image node`, check.nodeId);
    } else if (check.ok) {
      image.asset = 'signature-hash-inspected';
      c.issue('warning', 'asset-signature-hash-only',
        `Asset ${check.path}: ${check.signature} signature and SHA-256 ${check.sha256} inspected (${check.bytes} bytes, origin ${check.origin}). Image structure and pixels NOT validated (not decoded); not transported to WordPress`, check.nodeId);
    } else {
      image.asset = 'invalid';
      c.issue('error', 'asset-invalid', `Asset ${check.path} rejected: ${check.reason}`, check.nodeId);
    }
  }
  for (const font of c.fonts.values()) {
    c.issue('warning', 'font-binary-missing', `Font ${font.family}${font.style ? ` ${font.style}` : ''}: binary and license not provided; must be installed in WordPress`);
  }

  const componentId = options.componentId ?? (slugify(snapshot.root.name) || 'figma-import');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(componentId) || componentId.length > 80) {
    c.issue('error', 'invalid-component-id', `Component id "${componentId}" must be kebab-case up to 80 chars`);
  }

  let component: PocComponent | undefined;
  if (root && !c.issues.some(i => i.severity === 'error')) {
    const name = (snapshot.root.name.trim() || 'Figma import').slice(0, 120);
    try {
      component = parsePocComponent({
        schemaVersion: 1,
        id: componentId,
        name,
        source: {
          kind: p.kind === 'synthetic' ? 'synthetic' : 'figma',
          label: p.label,
          ...(p.fileKey ? { fileKey: p.fileKey } : {}),
          nodeId: snapshot.root.id,
        },
        implementation: {
          technology: 'elementor',
          family: 'atomic',
          document: { title: name, type: 'page', version: '0.4', page_settings: [], content: [root] },
        },
        assets: [],
        tokens: {},
        requirements: { provider: 'free', features: [...c.widgets].sort().map(w => `atomic:${w}`) },
        evidence: {
          status: 'unverified',
          notes: [
            'Gerado por @webmaster/figma-import; não importado, renderizado nem editado no Elementor.',
            ...sourceNotes(),
            `Diagnóstico: ${c.issues.filter(i => i.severity === 'warning').length} perdas/avisos exigem revisão manual.`,
          ],
        },
      });
    } catch (error) {
      c.issue('error', 'contract-rejected', `Shared contract rejected the package: ${(error as Error).message.slice(0, 500)}`);
    }
  }

  const count = (s: Severity) => c.issues.filter(i => i.severity === s).length;
  const diagnostic: Diagnostic = {
    format: 'webmaster.figma-import-diagnostic',
    formatVersion: 1,
    status: component ? 'generated-unverified' : 'refused',
    componentId,
    elementorExecution: 'not-executed',
    input: { ...options.input, provenance: p },
    sources: { elementorTarget: SOURCES.elementor.tag, elementorCommit: SOURCES.elementor.commit, elementorComparedCommit: SOURCES.elementor.comparedNightly.commit, bridgeCommit: SOURCES.bridge.commit },
    counts: { errors: count('error'), warnings: count('warning'), info: count('info') },
    issues: c.issues,
    mapping: c.mapping,
    missing: {
      fonts: [...c.fonts.values()],
      images: c.images,
      mobile: snapshot.mobile.kind === 'absent' ? 'absent-adaptation-required' : 'frame-provided-not-supported',
      semanticsInferred: c.inferred,
      tokenReferences: [...c.tokens],
    },
  };
  return component ? { diagnostic, component } : { diagnostic };
}
