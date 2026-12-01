import { parseBoundedJson } from '@webmaster/contracts';
import { z } from 'zod';

/**
 * Assisted snapshot envelope (WebMaster format, version 1).
 *
 * `root` follows the node shape written by the Figma MCP Bridge plugin serializer
 * (see SOURCES.bridge). Only fields observed in that source are accepted; any other
 * key is rejected instead of being guessed. This is not a universal Figma tree.
 */
export const LIMITS = {
  /** Payload boundary (parseBoundedJson), stricter-or-equal to DEFAULT_PAYLOAD_LIMITS. */
  maxBytes: 2 * 1024 * 1024,
  maxJsonValues: 5000,
  maxJsonDepth: 50,
  /** Figma tree boundary, checked on the bounded value before the schema. */
  maxNodes: 1000,
  /**
   * Each node level adds two JSON levels (object + children array) and a node's
   * styles reach five more (styles, fills, paint, transform, row). 20 keeps the
   * deepest legal node inside maxJsonDepth so this limit is reachable and explicit.
   */
  maxDepth: 20,
  maxChildren: 200,
  maxCharacters: 5000,
} as const;

const finite = z.number().finite();
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
const transform = z.array(z.array(finite).length(3)).length(2);
const mixed = z.literal('mixed');

const solidPaint = z.object({ type: z.literal('SOLID'), color: hexColor, opacity: finite.min(0).max(1).optional() }).strict();
const gradientPaint = z.object({
  type: z.enum(['GRADIENT_LINEAR', 'GRADIENT_RADIAL', 'GRADIENT_ANGULAR', 'GRADIENT_DIAMOND']),
  gradientStops: z.array(z.object({ color: hexColor, opacity: finite, position: finite }).strict()).max(32),
  gradientTransform: transform,
  opacity: finite.min(0).max(1).optional(),
}).strict();
const imagePaint = z.object({
  type: z.literal('IMAGE'),
  scaleMode: z.string().max(20),
  imageHash: z.string().max(128).nullable().optional(),
  imageTransform: transform.optional(),
  opacity: finite.min(0).max(1).optional(),
}).strict();
export const paintSchema = z.discriminatedUnion('type', [solidPaint, gradientPaint, imagePaint]);

const effectSchema = z.union([
  z.object({
    type: z.enum(['DROP_SHADOW', 'INNER_SHADOW']),
    color: hexColor, opacity: finite,
    offset: z.object({ x: finite, y: finite }).strict(),
    radius: finite, spread: finite.optional(), blendMode: z.string().max(40),
  }).strict(),
  z.object({ type: z.enum(['LAYER_BLUR', 'BACKGROUND_BLUR']), radius: finite }).strict(),
]);

const autoLayoutSchema = z.object({
  direction: z.string().max(20),
  gap: finite,
  primaryAxisAlign: z.string().max(20),
  counterAxisAlign: z.string().max(20),
  primaryAxisSizing: z.string().max(20),
  counterAxisSizing: z.string().max(20),
  wrap: z.string().max(20).optional(),
  counterAxisSpacing: finite.optional(),
}).strict();

const stylesSchema = z.object({
  opacity: finite.optional(),
  blendMode: z.string().max(40).optional(),
  visible: z.boolean().optional(),
  fills: z.union([z.array(paintSchema).max(20), mixed]).optional(),
  fillStyleId: z.string().max(200).optional(),
  strokes: z.union([z.array(paintSchema).max(20), mixed]).optional(),
  strokeStyleId: z.string().max(200).optional(),
  strokeWeight: z.union([finite, mixed]).optional(),
  strokeAlign: z.string().max(20).optional(),
  dashPattern: z.array(finite).max(20).optional(),
  effects: z.array(effectSchema).max(20).optional(),
  cornerRadius: z.union([finite, mixed]).optional(),
  cornerRadii: z.object({ topLeft: finite, topRight: finite, bottomRight: finite, bottomLeft: finite }).strict().optional(),
  cornerSmoothing: finite.optional(),
  autoLayout: autoLayoutSchema.optional(),
  padding: z.object({ top: finite, right: finite, bottom: finite, left: finite }).strict().optional(),
  clipsContent: z.boolean().optional(),
  rotation: finite.optional(),
  constraints: z.object({ horizontal: z.string().max(20), vertical: z.string().max(20) }).strict().optional(),
  // TEXT-only fields written by serializeText.
  fontSize: z.union([finite.positive(), mixed]).optional(),
  fontFamily: z.string().max(120).optional(),
  fontStyle: z.string().max(120).optional(),
  fontWeight: z.union([finite, mixed]).optional(),
  textDecoration: z.string().max(20).optional(),
  lineHeight: z.union([z.object({ unit: z.string().max(20), value: finite.optional() }).strict(), mixed]).optional(),
  letterSpacing: z.union([z.object({ unit: z.string().max(20), value: finite }).strict(), mixed]).optional(),
  textAlignHorizontal: z.string().max(20).optional(),
  textAlignVertical: z.string().max(20).optional(),
  textAutoResize: z.string().max(30).optional(),
}).strict();

export type SnapshotNode = {
  id: string;
  name: string;
  type: string;
  bounds?: { x: number; y: number; width: number; height: number } | undefined;
  characters?: string | undefined;
  styles?: z.infer<typeof stylesSchema> | undefined;
  children?: SnapshotNode[] | undefined;
  childCount?: number | undefined;
};

const nodeId = z.string().min(1).max(64).regex(/^[A-Za-z0-9:;_-]+$/);

export const nodeSchema: z.ZodType<SnapshotNode> = z.lazy(() => z.object({
  id: nodeId,
  name: z.string().max(300),
  type: z.string().min(1).max(40),
  bounds: z.object({ x: finite, y: finite, width: finite.min(0), height: finite.min(0) }).strict().optional(),
  characters: z.string().max(LIMITS.maxCharacters).optional(),
  styles: stylesSchema.optional(),
  children: z.array(nodeSchema).max(LIMITS.maxChildren).optional(),
  childCount: z.number().int().min(0).optional(),
}).strict());

const annotationSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('heading'), level: z.number().int().min(1).max(6) }).strict(),
  z.object({ role: z.literal('paragraph') }).strict(),
  z.object({ role: z.literal('button') }).strict(),
]);

const bridgeTools = ['get_node', 'get_design_context', 'get_selection'] as const;

export const snapshotSchema = z.object({
  format: z.literal('webmaster.figma-assisted-snapshot'),
  formatVersion: z.literal(1),
  provenance: z.object({
    kind: z.enum(['synthetic', 'bridge']),
    label: z.string().min(1).max(300),
    capturedAt: z.iso.datetime({ offset: true }),
    tool: z.object({
      name: z.enum([...bridgeTools, 'synthetic-fixture']),
      options: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()])).default({}),
    }).strict(),
    bridge: z.object({
      serverVersion: z.string().max(40).optional(),
      pluginVersion: z.string().max(40).optional(),
    }).strict().optional(),
    fileKey: z.string().regex(/^[A-Za-z0-9]{1,64}$/).optional(),
    selection: z.object({ nodeId, confirmedBy: z.enum(['user', 'fixture']) }).strict(),
  }).strict().superRefine((p, ctx) => {
    if (p.kind === 'synthetic' && (p.tool.name !== 'synthetic-fixture' || p.selection.confirmedBy !== 'fixture')) {
      ctx.addIssue({ code: 'custom', message: 'Synthetic snapshots must use tool synthetic-fixture and selection confirmed by fixture' });
    }
    if (p.kind === 'bridge' && (p.tool.name === 'synthetic-fixture' || p.selection.confirmedBy !== 'user' || !p.fileKey)) {
      ctx.addIssue({ code: 'custom', message: 'Bridge snapshots need a Bridge read tool, fileKey and a user-confirmed selection' });
    }
  }),
  root: nodeSchema,
  annotations: z.record(nodeId, annotationSchema).default({}),
  assets: z.array(z.object({
    nodeId,
    path: z.string().min(1).max(256),
    origin: z.enum(['original', 'derived-export', 'manual']),
  }).strict()).max(100).default([]),
  mobile: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('absent') }).strict(),
    z.object({ kind: z.literal('frame'), nodeId }).strict(),
  ]).default({ kind: 'absent' }),
}).strict();

export type Snapshot = z.infer<typeof snapshotSchema>;
export type Annotation = z.infer<typeof annotationSchema>;
export type Paint = z.infer<typeof paintSchema>;

export class SnapshotInputError extends Error {
  readonly issues: string[];
  constructor(message: string, issues: string[] = []) {
    super(message);
    this.name = 'SnapshotInputError';
    this.issues = issues;
  }
}

const printable = (text: string, max: number) => {
  const clean = text.replace(/[^ -~]/g, '?');
  return clean.length > max ? `${clean.slice(0, max)}...` : clean;
};

/**
 * Counts Figma nodes/depth on a value already bounded by parseBoundedJson,
 * iteratively, before the recursive (lazy) schema runs.
 */
export function measureTree(root: unknown): { nodes: number; depth: number } {
  let nodes = 0;
  let depth = 0;
  const stack: Array<[unknown, number]> = [[root, 1]];
  while (stack.length) {
    const [node, level] = stack.pop()!;
    nodes += 1;
    depth = Math.max(depth, level);
    if (nodes > LIMITS.maxNodes) throw new SnapshotInputError(`Snapshot exceeds ${LIMITS.maxNodes} Figma nodes`);
    if (depth > LIMITS.maxDepth) throw new SnapshotInputError(`Snapshot exceeds Figma depth ${LIMITS.maxDepth}`);
    const children = node && typeof node === 'object' ? (node as { children?: unknown }).children : undefined;
    if (Array.isArray(children)) for (const child of children) stack.push([child, level + 1]);
  }
  return { nodes, depth };
}

/**
 * Bounded parse of already-read bytes (callers must stop reading at maxBytes + 1).
 * Order: payload boundary (bytes, strict UTF-8 without BOM, JSON values/depth,
 * forbidden keys) -> Figma tree limits -> strict schema. Throws PayloadBoundaryError
 * or SnapshotInputError; messages never echo payload values.
 */
export function parseSnapshotBytes(bytes: Uint8Array): { snapshot: Snapshot; nodes: number; depth: number } {
  const raw = parseBoundedJson(bytes, { maxBytes: LIMITS.maxBytes, maxNodes: LIMITS.maxJsonValues, maxDepth: LIMITS.maxJsonDepth });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new SnapshotInputError('Snapshot must be a JSON object');
  const { nodes, depth } = measureTree((raw as { root?: unknown }).root);
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SnapshotInputError('Snapshot does not match the assisted snapshot format v1',
      parsed.error.issues.slice(0, 50).map(i => `${printable(i.path.map(p => printable(String(p), 32)).join('.') || '(root)', 200)}: ${printable(i.message, 200)}`));
  }
  return { snapshot: parsed.data, nodes, depth };
}
