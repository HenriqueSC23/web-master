import type { NativeSender } from '../native/sender';
import { GLOBALS_CHANNEL, globalsRequestSchema, globalsToWire, isWithinGlobalsLimits, type GlobalsReply } from './protocol';

/**
 * Gate da captura de globals no painel (F1). Habilitada após prova Chrome/Edge A66/B135 em 2026-12-05; sem gate, o
 * content script não cria o cliente nem mostra a seção, e o worker recusa o canal sem tocar o serviço.
 * Captura é só leitura (GETs fixos da função MAIN); nada é enviado, salvo ou importado.
 */
export const GLOBALS_CAPTURE_ENABLED = true;

/**
 * Import de globals pela extensão: sem gate. O roteador abaixo recusa `import` SEMPRE, mesmo com a
 * captura ligada e mesmo forjado. Ligar exige journal privilegiado + prova real, em outra unidade.
 */

export interface GlobalsCaptureService {
  handle(message: unknown, sender: NativeSender): Promise<GlobalsReply>;
}

export function isGlobalsMessage(message: unknown): boolean {
  return typeof message === 'object' && message !== null && (message as { channel?: unknown }).channel === GLOBALS_CHANNEL;
}

const rejected = (): unknown => globalsToWire({ ok: false, code: 'rejected' });

/**
 * Filtro fechado ANTES do serviço: limites, schema estrito e somente `action: {type:'capture'}`.
 * O serviço recebe uma mensagem reconstruída (nunca o objeto original) e a resposta precisa ser de
 * captura ou falha; qualquer outra forma vira `exception`.
 */
export async function routeGlobalsCapture(
  message: unknown,
  sender: NativeSender,
  deps: { enabled: boolean; service: GlobalsCaptureService | null },
): Promise<unknown> {
  if (!deps.enabled || !deps.service) return rejected();
  if (!isWithinGlobalsLimits(message)) return rejected();
  const parsed = globalsRequestSchema.safeParse(message);
  if (!parsed.success || parsed.data.action.type !== 'capture') return rejected();
  const { channel, v, requestId, postId } = parsed.data;
  let reply: GlobalsReply;
  try {
    reply = await deps.service.handle({ channel, v, requestId, postId, action: { type: 'capture' } }, sender);
  } catch {
    return globalsToWire({ ok: false, code: 'exception' });
  }
  if (reply.ok && reply.type !== 'capture') return globalsToWire({ ok: false, code: 'exception' });
  return globalsToWire(reply);
}
