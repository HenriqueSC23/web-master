import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { z } from 'zod';
import { PROTOCOL_VERSION, RUNTIME_CHANNEL, TOGGLE_PANEL_MESSAGE } from './runtime-constants';

/**
 * Mensagens fechadas da PoC.
 *
 * Ponte (window.postMessage entre content script isolado e script MAIN):
 * - Um único comando: `diagnose-environment`. Não existe executor genérico de script/URL.
 * - O canal é visível e forjável pela página. O id de correlação evita confundir respostas, mas
 *   NÃO autentica a página. Toda resposta da ponte é observação não confiável.
 *
 * Runtime (service worker → content script isolado):
 * - Um único comando: `toggle-panel`, sem payload.
 */

// Zod 4 pode tentar `new Function` para acelerar parse; desativado para não depender de eval
// sob CSP da página/extensão.
z.config({ jitless: true });

export { PROTOCOL_VERSION, RUNTIME_CHANNEL, TOGGLE_PANEL_MESSAGE };
export const BRIDGE_CHANNEL = 'webmaster.poc.bridge';

export const BRIDGE_COMMANDS = ['diagnose-environment'] as const;
export type BridgeCommand = (typeof BRIDGE_COMMANDS)[number];

export const requestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

export const bridgeRequestSchema = z.strictObject({
  channel: z.literal(BRIDGE_CHANNEL),
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal('request'),
  id: requestIdSchema,
  command: z.enum(BRIDGE_COMMANDS),
});
export type BridgeRequest = z.infer<typeof bridgeRequestSchema>;

/** Resultado de `typeof` em um caminho fixo; `unreadable` quando o acesso lançou exceção. */
export const probeSchema = z.enum(['absent', 'object', 'function', 'string', 'other', 'unreadable']);
export type Probe = z.infer<typeof probeSchema>;

/** String de versão observada; `invalid` quando existe mas não tem formato aceitável. */
export const observedVersionSchema = z.union([
  z.strictObject({ state: z.literal('absent') }),
  z.strictObject({ state: z.literal('invalid') }),
  z.strictObject({ state: z.literal('present'), value: z.string().regex(/^[0-9A-Za-z.+-]{1,32}$/) }),
]);
export type ObservedVersion = z.infer<typeof observedVersionSchema>;

/**
 * Lista fechada de caminhos observados. São candidatos a investigar no laboratório, não contrato
 * público do Elementor. Presença de `elementorPro` não distingue Pro oficial de PRO Elements.
 */
export const OBSERVED_GLOBALS = ['elementor', 'elementorCommon', '$e', 'elementorPro', 'ElementorConfig'] as const;
export const OBSERVED_MEMBERS = ['$e.run', 'elementorCommon.storage'] as const;
export const OBSERVED_VERSIONS = ['ElementorConfig.version', 'elementor.config.version', 'elementorPro.config.version'] as const;

const globalsShape = Object.fromEntries(OBSERVED_GLOBALS.map(k => [k, probeSchema])) as Record<
  (typeof OBSERVED_GLOBALS)[number],
  typeof probeSchema
>;
const membersShape = Object.fromEntries(OBSERVED_MEMBERS.map(k => [k, probeSchema])) as Record<
  (typeof OBSERVED_MEMBERS)[number],
  typeof probeSchema
>;
const versionsShape = Object.fromEntries(OBSERVED_VERSIONS.map(k => [k, observedVersionSchema])) as Record<
  (typeof OBSERVED_VERSIONS)[number],
  typeof observedVersionSchema
>;

export const observationSchema = z.strictObject({
  globals: z.strictObject(globalsShape),
  members: z.strictObject(membersShape),
  versions: z.strictObject(versionsShape),
});
export type Observation = z.infer<typeof observationSchema>;

const responseBase = {
  channel: z.literal(BRIDGE_CHANNEL),
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal('response'),
  id: requestIdSchema,
};

export const bridgeResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ...responseBase, ok: z.literal(true), observation: observationSchema }),
  z.strictObject({ ...responseBase, ok: z.literal(false), error: z.enum(['internal']) }),
]);
export type BridgeResponse = z.infer<typeof bridgeResponseSchema>;

export const runtimeMessageSchema = z.strictObject({
  channel: z.literal(RUNTIME_CHANNEL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal('toggle-panel'),
});
export type RuntimeMessage = z.infer<typeof runtimeMessageSchema>;

/**
 * Limite global de toda mensagem da ponte/runtime, aplicado ANTES dos schemas Zod.
 * A maior mensagem legítima (resposta de observação) tem ~26 valores JSON, profundidade 4 e
 * menos de 1 KiB; os limites deixam folga sem permitir trabalho grande no parse.
 */
export const MESSAGE_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 8 * 1024, maxNodes: 128, maxDepth: 8 });

/**
 * true somente se o valor é JSON simples dentro de MESSAGE_LIMITS. Falha fechada e genérica:
 * o motivo não é propagado nem ecoado ao remetente.
 */
export function isWithinMessageLimits(value: unknown): boolean {
  try {
    assertBoundedJsonValue(value, MESSAGE_LIMITS);
    return true;
  } catch {
    return false;
  }
}

/** Filtro barato antes do parse: só considera objetos simples marcados com o canal. */
export function hasChannel(data: unknown, channel: string): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data) &&
    (data as Record<string, unknown>).channel === channel;
}
