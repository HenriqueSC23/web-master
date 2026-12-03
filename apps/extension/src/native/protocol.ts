import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { z } from 'zod';
import { PROTOCOL_VERSION } from '../runtime-constants';
import { requestIdSchema } from '../protocol';

/**
 * Canal privilegiado da inserção/captura: content script ISOLADO → service worker por
 * `runtime.sendMessage`. Não passa pela ponte `window.postMessage` (forjável), que continua só
 * com diagnóstico. A página não alcança este canal: não há `externally_connectable`.
 *
 * Comandos fechados: `inspect`, `insert` (fixture empacotada ou captura já sanitizada) e `capture`.
 * Não existe campo de código, URL, nome de comando Elementor ou caminho arbitrário.
 */

z.config({ jitless: true });

export const NATIVE_CHANNEL = 'webmaster.poc.native';
export const FIXTURE_IDS = ['f01'] as const;
export type FixtureId = (typeof FIXTURE_IDS)[number];

/** Captura reinserida pode ter até 64 KiB; folga para o envelope. Contratos só permitem apertar os padrões (nós ≤ 5000). */
export const NATIVE_MESSAGE_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 80 * 1024, maxNodes: 5000, maxDepth: 48 });

export function isWithinNativeLimits(value: unknown): boolean {
  try {
    assertBoundedJsonValue(value, NATIVE_MESSAGE_LIMITS);
    return true;
  } catch {
    return false;
  }
}

export const containerIdSchema = z.string().regex(/^[a-z0-9]{1,16}$/);
export const targetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('document') }),
  z.strictObject({ kind: z.literal('container'), id: containerIdSchema }),
]);
export type NativeTarget = z.infer<typeof targetSchema>;

const sourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixture'), fixtureId: z.enum(FIXTURE_IDS) }),
  // Conteúdo validado depois pelo sanitizador estrito; o schema só delimita o envelope.
  z.strictObject({ kind: z.literal('capture'), tree: z.unknown() }),
]);

export const nativeRequestSchema = z.strictObject({
  channel: z.literal(NATIVE_CHANNEL),
  v: z.literal(PROTOCOL_VERSION),
  requestId: requestIdSchema,
  postId: z.number().int().positive().max(9_999_999_999),
  action: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('inspect') }),
    z.strictObject({ type: z.literal('insert'), source: sourceSchema, target: targetSchema }),
    z.strictObject({ type: z.literal('capture') }),
  ]),
});
export type NativeRequest = z.infer<typeof nativeRequestSchema>;

export const NATIVE_FAILURES = [
  'rejected',
  'protected-post',
  'busy',
  'uncertain',
  'location',
  'capability',
  'style-hook',
  'document',
  'target',
  'navigated',
  'no-change',
  'readback',
  'timeout',
  'injection',
  'unsupported',
  'selection',
  'too-large',
  'exception',
] as const;
export type NativeFailure = (typeof NATIVE_FAILURES)[number];

export type InspectReply = {
  ok: true;
  type: 'inspect';
  target: { kind: 'document'; childCount: number } | { kind: 'container'; id: string; elType: string; childCount: number };
  selection: 'none' | 'container' | 'unsupported' | 'multiple';
};
export type InsertReply = {
  ok: true;
  type: 'insert';
  rootId: string;
  index: number;
  elementIds: string[];
  styleIds: string[];
  replayed: boolean;
};
export type CaptureReply = {
  ok: true;
  type: 'capture';
  tree: unknown;
  elementCount: number;
  types: string[];
  omitted: string[];
};
export type FailureReply = { ok: false; code: NativeFailure; detail?: string };
export type NativeReply = InspectReply | InsertReply | CaptureReply | FailureReply;

const shortId = z.string().regex(/^[A-Za-z0-9-]{1,40}$/);

/** O content script também valida a resposta do worker (defesa em profundidade, mesmo emissor). */
export const nativeReplySchema = z.discriminatedUnion('type', [
  z.strictObject({
    ok: z.literal(true),
    type: z.literal('inspect'),
    target: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('document'), childCount: z.number().int().min(-1) }),
      z.strictObject({ kind: z.literal('container'), id: containerIdSchema, elType: z.enum(['e-flexbox', 'e-div-block']), childCount: z.number().int().min(-1) }),
    ]),
    selection: z.enum(['none', 'container', 'unsupported', 'multiple']),
  }),
  z.strictObject({
    ok: z.literal(true),
    type: z.literal('insert'),
    rootId: containerIdSchema,
    index: z.number().int().min(0),
    elementIds: z.array(containerIdSchema).max(40),
    styleIds: z.array(shortId).max(200),
    replayed: z.boolean(),
  }),
  z.strictObject({
    ok: z.literal(true),
    type: z.literal('capture'),
    tree: z.unknown(),
    elementCount: z.number().int().min(1).max(40),
    types: z.array(z.string().max(20)).max(40),
    omitted: z.array(z.string().max(40)).max(10),
  }),
  z.strictObject({
    ok: z.literal(false),
    type: z.literal('failure'),
    code: z.enum(NATIVE_FAILURES),
    detail: z.string().max(200).optional(),
  }),
]);

/** Forma transportada: a falha ganha `type` para a união discriminada. */
export function toWire(reply: NativeReply): unknown {
  return reply.ok ? reply : { ...reply, type: 'failure' };
}
