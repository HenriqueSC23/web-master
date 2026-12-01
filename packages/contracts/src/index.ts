import { z } from 'zod';

export const editorProviderSchema = z.enum(['free', 'pro-elements', 'elementor-pro', 'unknown']);
export const environmentSchema = z.object({
  provider: editorProviderSchema,
  coreVersion: z.string().optional(),
  companionVersion: z.string().optional(),
  atomic: z.boolean(),
  capabilities: z.array(z.string()).default([]),
}).strict();

const relativePath = z.string().min(1).max(256).refine(
  value => !value.startsWith('/') && !value.includes('\\') &&
    !value.split('/').some(part => part === '..' || part === '.' || part === '') &&
    !/^[a-z][a-z0-9+.-]*:/i.test(value),
  'Use a safe relative asset path',
);

export const pocComponentSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  name: z.string().min(1).max(120),
  source: z.object({
    kind: z.enum(['synthetic', 'figma', 'elementor']),
    label: z.string().min(1).max(300),
    fileKey: z.string().optional(),
    nodeId: z.string().optional(),
  }).strict(),
  implementation: z.object({
    technology: z.literal('elementor'),
    family: z.enum(['atomic', 'hybrid']),
    document: z.object({
      title: z.string().min(1).max(120),
      type: z.string().min(1).max(50),
      version: z.string().min(1).max(20),
      page_settings: z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())]),
      content: z.array(z.record(z.string(), z.unknown())).min(1),
    }).strict(),
  }).strict(),
  assets: z.array(z.object({
    id: z.string().min(1).max(80),
    path: relativePath,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  }).strict()).max(100).default([]),
  tokens: z.record(z.string(), z.unknown()).default({}),
  requirements: z.object({
    provider: z.enum(['free', 'pro-elements', 'elementor-pro']),
    features: z.array(z.string().min(1).max(100)).max(100),
  }).strict(),
  evidence: z.object({
    status: z.enum(['unverified', 'lab-verified']),
    notes: z.array(z.string().max(1000)).max(50),
  }).strict(),
}).strict();

/** Shape validation only. Editor adapters must validate capabilities, nodes and active content. */
export function parsePocComponent(value: unknown) {
  return pocComponentSchema.parse(value);
}

export type PocComponent = z.infer<typeof pocComponentSchema>;
export type EditorEnvironment = z.infer<typeof environmentSchema>;
export type EditorProvider = z.infer<typeof editorProviderSchema>;
