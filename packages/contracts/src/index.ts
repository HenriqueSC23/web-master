import { z } from 'zod';
import { assertBoundedJsonValue, parseBoundedJson, type PayloadLimits } from './boundary.ts';
import { findPathPrefixConflict, isCanonicalAssetPath, mimeTypeForAssetPath } from './paths.ts';

export {
  DEFAULT_PAYLOAD_LIMITS,
  PayloadBoundaryError,
  assertBoundedJsonValue,
  parseBoundedJson,
  type PayloadBoundaryCode,
  type PayloadLimits,
} from './boundary.ts';
export { ASSET_PATH_MAX_LENGTH, ASSET_PATH_MAX_SEGMENTS, isCanonicalAssetPath, mimeTypeForAssetPath } from './paths.ts';

/** Single-line display/identifier text: no C0/C1 control characters. */
const line = (max: number) => z.string().min(1).max(max).regex(/^[^\u0000-\u001f\u007f-\u009f]*$/, 'Control characters are not allowed');
/** Multi-line note: tab and line breaks allowed, other controls rejected. */
const note = z.string().max(1000).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/, 'Control characters are not allowed');

export const editorProviderSchema = z.enum(['free', 'pro-elements', 'elementor-pro', 'unknown']);
export const environmentSchema = z.object({
  provider: editorProviderSchema,
  coreVersion: line(50).optional(),
  companionVersion: line(50).optional(),
  atomic: z.boolean(),
  capabilities: z.array(line(100)).max(200).default([]),
}).strict();

export const assetPathSchema = z.string().refine(isCanonicalAssetPath, 'Use a canonical relative asset path');
const assetIdSchema = z.string().max(80).regex(/^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/);

const assetSchema = z.object({
  id: assetIdSchema,
  path: assetPathSchema,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
}).strict().superRefine((asset, ctx) => {
  if (isCanonicalAssetPath(asset.path) && mimeTypeForAssetPath(asset.path) !== asset.mimeType) {
    ctx.addIssue({ code: 'custom', message: 'File extension does not match the declared MIME type', path: ['path'] });
  }
});

function addDuplicateIssues(values: readonly string[], ctx: z.RefinementCtx, path: (index: number) => (string | number)[], message: string) {
  const seen = new Set<string>();
  values.forEach((value, index) => {
    if (seen.has(value)) ctx.addIssue({ code: 'custom', message, path: path(index) });
    seen.add(value);
  });
}

export const pocComponentSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  name: line(120),
  source: z.object({
    kind: z.enum(['synthetic', 'figma', 'elementor']),
    label: line(300),
    fileKey: line(200).optional(),
    nodeId: line(200).optional(),
  }).strict(),
  implementation: z.object({
    technology: z.literal('elementor'),
    family: z.enum(['atomic', 'hybrid']),
    document: z.object({
      title: line(120),
      type: line(50),
      version: line(20),
      page_settings: z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())]),
      content: z.array(z.record(z.string(), z.unknown())).min(1),
    }).strict(),
  }).strict(),
  assets: z.array(assetSchema).max(100).default([]),
  tokens: z.record(z.string(), z.unknown()).default({}),
  requirements: z.object({
    provider: z.enum(['free', 'pro-elements', 'elementor-pro']),
    features: z.array(line(100)).max(100),
  }).strict(),
  /** Declared by the package author. Never trusted as lab evidence (see POC_TEST_REPORT Q06). */
  evidence: z.object({
    status: z.enum(['unverified', 'lab-verified']),
    notes: z.array(note).max(50),
  }).strict(),
}).strict().superRefine((component, ctx) => {
  addDuplicateIssues(component.assets.map(asset => asset.id), ctx, i => ['assets', i, 'id'], 'Duplicate asset id');
  addDuplicateIssues(component.assets.map(asset => asset.path), ctx, i => ['assets', i, 'path'], 'Duplicate asset path');
  const conflict = findPathPrefixConflict([...new Set(component.assets.map(asset => asset.path))]);
  if (conflict) ctx.addIssue({ code: 'custom', message: 'Asset path is also used as a directory', path: ['assets'] });
  addDuplicateIssues(component.requirements.features, ctx, i => ['requirements', 'features', i], 'Duplicate feature');
});

/**
 * Structural validation of an in-memory value (structured clone or JSON.parse
 * output): payload bounds first, then schema. Throws PayloadBoundaryError or
 * ZodError. It does not validate Elementor nodes, active content, asset bytes,
 * capabilities or evidence; adapters must do that before any editor mutation.
 */
export function parsePocComponent(value: unknown, limits?: Partial<PayloadLimits>) {
  assertBoundedJsonValue(value, limits);
  return pocComponentSchema.parse(value);
}

/** Same as parsePocComponent for raw text/bytes; the byte limit applies before decoding and JSON.parse. */
export function parsePocComponentJson(input: string | Uint8Array, limits?: Partial<PayloadLimits>) {
  return pocComponentSchema.parse(parseBoundedJson(input, limits));
}

export type PocComponent = z.infer<typeof pocComponentSchema>;
export type EditorEnvironment = z.infer<typeof environmentSchema>;
export type EditorProvider = z.infer<typeof editorProviderSchema>;
