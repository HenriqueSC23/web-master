import {
  BRIDGE_CHANNEL,
  PROTOCOL_VERSION,
  bridgeRequestSchema,
  hasChannel,
  isWithinMessageLimits,
  observationSchema,
  type BridgeCommand,
  type BridgeResponse,
  type Observation,
} from './protocol';
import { isSameWindowMessage, type MessageWindow } from './message-window';

export type BridgeHandlers = { [K in BridgeCommand]: () => Observation };

export interface BridgeHostOptions {
  /** Máximo de requisições atendidas por janela de tempo; excedente é ignorado sem resposta. */
  maxRequests?: number;
  windowMs?: number;
  now?: () => number;
}

/**
 * Lado MAIN (contexto da página). Responde somente ao comando fechado; mensagens inválidas,
 * comandos desconhecidos e excesso de requisições são ignorados (falha fechada, sem eco).
 * Não tem acesso a APIs da extensão nem a segredos.
 *
 * O disposer retornado serve a testes. No mundo MAIN o WXT 0.21.5 chama `main()` sem
 * ContentScriptContext (sem `onInvalidated`), então não há sinal suportado de invalidação: após
 * recarregar/desativar a extensão o listener permanece até a página recarregar, respondendo só
 * ao comando fechado e sem cliente ativo para consumir a resposta.
 */
export function installBridgeHost(
  win: MessageWindow,
  handlers: BridgeHandlers,
  options: BridgeHostOptions = {},
): () => void {
  const maxRequests = options.maxRequests ?? 10;
  const windowMs = options.windowMs ?? 1000;
  const now = options.now ?? Date.now;
  let windowStart = now();
  let served = 0;

  const onMessage = (event: MessageEvent) => {
    if (!isSameWindowMessage(win, event)) return;
    const data: unknown = event.data;
    if (!hasChannel(data, BRIDGE_CHANNEL) || data.kind !== 'request') return;
    if (!isWithinMessageLimits(data)) return;
    const parsed = bridgeRequestSchema.safeParse(data);
    if (!parsed.success) return;

    const t = now();
    if (t - windowStart >= windowMs) {
      windowStart = t;
      served = 0;
    }
    if (served >= maxRequests) return;
    served += 1;

    const { id, command } = parsed.data;
    let response: BridgeResponse;
    try {
      const observation = observationSchema.parse(handlers[command]());
      response = { channel: BRIDGE_CHANNEL, v: PROTOCOL_VERSION, kind: 'response', id, ok: true, observation };
    } catch {
      response = { channel: BRIDGE_CHANNEL, v: PROTOCOL_VERSION, kind: 'response', id, ok: false, error: 'internal' };
    }
    win.postMessage(response, win.location.origin);
  };

  win.addEventListener('message', onMessage);
  return () => win.removeEventListener('message', onMessage);
}
