import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { z } from 'zod';
import { PROTOCOL_VERSION } from '../runtime-constants';
import { requestIdSchema } from '../protocol';

/**
 * Canal privilegiado de globals (F1): content script ISOLADO → service worker. O IMPORT não está
 * conectado a nenhum background/entrypoint/painel/UI. A captura só GET é conectada por outra frente,
 * atrás de feature flag `false`, para prova da coordenação; isso não habilita import.
 *
 * Duas ações fechadas:
 * - `capture`: captura própria da seleção em A66/B134/B135 (função MAIN já existente, só GET);
 * - `import`: bundle `{tree, globals}` capturado pelo próprio serviço, destino raiz do documento B135.
 * Não existe campo de código, comando Elementor, caminho REST, modo de import ou URL.
 */

z.config({ jitless: true });

export const GLOBALS_CHANNEL = 'webmaster.poc.globals';

/** Bundle até 80 KiB (BUNDLE_LIMITS) mais o envelope; os contratos só permitem apertar os padrões. */
export const GLOBALS_MESSAGE_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 88 * 1024, maxNodes: 5000, maxDepth: 50 });

export function isWithinGlobalsLimits(value: unknown, limits: Readonly<PayloadLimits> = GLOBALS_MESSAGE_LIMITS): boolean {
  try {
    assertBoundedJsonValue(value, limits);
    return true;
  } catch {
    return false;
  }
}

/**
 * Páginas-fonte de captura própria, somente leitura (registradas pela coordenação para a F1 de
 * globals). B135 como FONTE foi confirmada pela coordenação (captura read-only já provada em A66/B135);
 * isso não autoriza escrita em nenhuma página além do destino abaixo.
 */
export const GLOBAL_SOURCE_PAGES: Readonly<Record<string, readonly number[]>> = Object.freeze({
  'http://127.0.0.1:8086': Object.freeze([66]),
  'http://localhost:8086': Object.freeze([66]),
  'http://127.0.0.1:8087': Object.freeze([134, 135]),
  'http://localhost:8087': Object.freeze([134, 135]),
});
/** Único destino do primeiro piloto: raiz do documento B135, só por 127.0.0.1. */
export const GLOBAL_IMPORT_TARGET = Object.freeze({ origin: 'http://127.0.0.1:8087', postId: 135 });

const sourceSchema = z.strictObject({
  origin: z.enum(['http://127.0.0.1:8086', 'http://localhost:8086', 'http://127.0.0.1:8087', 'http://localhost:8087']),
  postId: z.union([z.literal(66), z.literal(134), z.literal(135)]),
});
export type GlobalSource = z.infer<typeof sourceSchema>;

export const globalsRequestSchema = z.strictObject({
  channel: z.literal(GLOBALS_CHANNEL),
  v: z.literal(PROTOCOL_VERSION),
  requestId: requestIdSchema,
  postId: z.number().int().positive().max(9_999_999_999),
  action: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('capture') }),
    z.strictObject({
      type: z.literal('import'),
      source: sourceSchema,
      // Conteúdo validado depois por parseGlobalBundle; o schema só delimita o envelope.
      bundle: z.unknown(),
      target: z.strictObject({ kind: z.literal('document') }),
      /**
       * Gate explícito: `true` permite o PUT same-value SOMENTE nas variáveis criadas por esta
       * operação (invalida o cache CSS do site inteiro). Com variáveis, `false` é recusado ANTES de
       * qualquer escrita (`cache-gate`): sem invalidação o frontend falhou na prova nativa.
       */
      finalizeCache: z.boolean(),
    }),
  ]),
});
export type GlobalsRequest = z.infer<typeof globalsRequestSchema>;

export const GLOBALS_FAILURES = [
  'rejected',
  'protected-post',
  'busy',
  'uncertain',
  'source',
  'unsupported',
  'quota',
  'too-large',
  'location',
  'capability',
  'document',
  'dirty',
  'selection',
  'target',
  'navigated',
  'timeout',
  'injection',
  'process',
  'flattened',
  'readback',
  'preexisting-changed',
  'permission',
  'cache-finalize',
  'cache-gate',
  'journal',
  'import',
  'exception',
] as const;
export type GlobalsFailure = (typeof GLOBALS_FAILURES)[number];

export interface ManifestEntry {
  id: string;
  label: string;
  sourceId: string;
}
/** Somente recursos NOVOS criados por esta operação; nunca inclui ou apaga preexistentes. */
export interface GlobalsManifest {
  classes: ManifestEntry[];
  variables: ManifestEntry[];
  /** IDs novos que apareceram e não puderam ser atribuídos a esta operação (só contagem). */
  unattributed: number;
}

export type GlobalsNote =
  | 'variables-watermark-changed'
  | 'variables-updated-at-changed'
  | 'site-css-cache-cleared'
  /** Obrigatória no sucesso: a extensão não salva/publica; a árvore só existe no editor até o save do usuário. */
  | 'document-unsaved';

export type GlobalsCaptureReply = {
  ok: true;
  type: 'capture';
  source: GlobalSource;
  bundle: unknown;
  /** SHA-256 (32 hex) do bundle canônico; o import exige esta captura no ledger em memória. */
  digest: string;
  counts: { elements: number; globalClasses: number; variables: number };
  sourceWatermark: number | null;
};
export type GlobalsImportReply = {
  ok: true;
  type: 'import';
  rootId: string;
  index: number;
  elementIds: string[];
  styleIds: string[];
  classMap: Record<string, string>;
  variableMap: Record<string, string>;
  manifest: GlobalsManifest;
  cache: 'finalized' | 'no-variables';
  notes: GlobalsNote[];
  replayed: boolean;
};
export type GlobalsFailureReply = {
  ok: false;
  code: GlobalsFailure;
  detail?: string;
  manifest?: GlobalsManifest;
  /** PUTs confirmados, somente IDs novos do manifesto. Ausente quando o resultado é desconhecido. */
  finalizedVariableIds?: string[];
};
export type GlobalsReply = GlobalsCaptureReply | GlobalsImportReply | GlobalsFailureReply;

const elementId = z.string().regex(/^[a-z0-9]{1,16}$/);
const classId = z.string().regex(/^g-[a-z0-9]{1,16}$/);
const variableId = z.string().regex(/^e-gv-[a-z0-9]{1,16}$/);
const label = z.string().regex(/^[A-Za-z0-9_-]{1,50}$/);
const manifestSchema = z.strictObject({
  classes: z.array(z.strictObject({ id: classId, label, sourceId: classId })).max(10),
  variables: z.array(z.strictObject({ id: variableId, label, sourceId: variableId })).max(10),
  unattributed: z.number().int().min(0).max(1000),
});
const detail = z.string().regex(/^[a-z0-9 :_-]{1,80}$/);

/** O content script valida também a resposta do worker (defesa em profundidade, mesmo emissor). */
export const globalsReplySchema = z.discriminatedUnion('type', [
  z.strictObject({
    ok: z.literal(true),
    type: z.literal('capture'),
    source: sourceSchema,
    bundle: z.unknown(),
    digest: z.string().regex(/^[0-9a-f]{32}$/),
    counts: z.strictObject({ elements: z.number().int().min(1).max(40), globalClasses: z.number().int().min(0).max(10), variables: z.number().int().min(0).max(10) }),
    sourceWatermark: z.number().int().min(0).nullable(),
  }),
  z.strictObject({
    ok: z.literal(true),
    type: z.literal('import'),
    rootId: elementId,
    index: z.number().int().min(0),
    elementIds: z.array(elementId).max(40),
    styleIds: z.array(z.string().regex(/^[A-Za-z0-9-]{1,64}$/)).max(200),
    classMap: z.record(classId, classId),
    variableMap: z.record(variableId, variableId),
    manifest: manifestSchema,
    cache: z.enum(['finalized', 'no-variables']),
    notes: z.array(z.enum(['variables-watermark-changed', 'variables-updated-at-changed', 'site-css-cache-cleared', 'document-unsaved'])).max(4)
      .refine(notes => notes.includes('document-unsaved')),
    replayed: z.boolean(),
  }),
  z.strictObject({
    ok: z.literal(false),
    type: z.literal('failure'),
    code: z.enum(GLOBALS_FAILURES),
    detail: detail.optional(),
    manifest: manifestSchema.optional(),
    finalizedVariableIds: z.array(variableId).max(10).refine(ids => new Set(ids).size === ids.length).optional(),
  }),
]);

/** Forma transportada: a falha ganha `type` para a união discriminada. */
export function globalsToWire(reply: GlobalsReply): unknown {
  return reply.ok ? reply : { ...reply, type: 'failure' };
}
