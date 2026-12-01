import {
  BRIDGE_CHANNEL,
  PROTOCOL_VERSION,
  bridgeResponseSchema,
  hasChannel,
  isWithinMessageLimits,
  type BridgeCommand,
  type BridgeRequest,
  type Observation,
} from './protocol';
import { isSameWindowMessage, type MessageWindow } from './message-window';

export type BridgeResult =
  | { status: 'ok'; observation: Observation }
  | { status: 'error'; code: 'internal' }
  | { status: 'timeout' }
  | { status: 'busy' }
  | { status: 'disposed' }
  | { status: 'unavailable' };

export interface BridgeClientStats {
  /** Mensagens do canal recusadas pelo limite de payload ou pelo schema (formato, campos extras etc.). */
  rejected: number;
  /** Respostas válidas sem requisição pendente: atrasadas, duplicadas ou forjadas sem id ativo. */
  unmatched: number;
}

export interface BridgeClient {
  request(command: BridgeCommand): Promise<BridgeResult>;
  stats(): Readonly<BridgeClientStats>;
  pendingCount(): number;
  dispose(): void;
}

export interface BridgeClientOptions {
  timeoutMs?: number;
  maxPending?: number;
  newId?: () => string;
}

export const DEFAULT_TIMEOUT_MS = 1500;
export const DEFAULT_MAX_PENDING = 2;

export function randomRequestId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

interface Pending {
  resolve: (result: BridgeResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Lado do content script isolado. Uma resposta por id; o restante é descartado e contado. */
export function createBridgeClient(win: MessageWindow, options: BridgeClientOptions = {}): BridgeClient {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxPending = options.maxPending ?? DEFAULT_MAX_PENDING;
  const newId = options.newId ?? randomRequestId;
  const pending = new Map<string, Pending>();
  const counters: BridgeClientStats = { rejected: 0, unmatched: 0 };
  let disposed = false;

  const settle = (id: string, result: BridgeResult) => {
    const entry = pending.get(id);
    if (!entry) return false;
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(result);
    return true;
  };

  const onMessage = (event: MessageEvent) => {
    if (!isSameWindowMessage(win, event)) return;
    const data: unknown = event.data;
    if (!hasChannel(data, BRIDGE_CHANNEL)) return;
    // As próprias requisições também chegam aqui; não são respostas nem rejeições.
    if (data.kind === 'request') return;

    if (!isWithinMessageLimits(data)) {
      counters.rejected += 1;
      return;
    }
    const parsed = bridgeResponseSchema.safeParse(data);
    if (!parsed.success) {
      counters.rejected += 1;
      return;
    }
    const response = parsed.data;
    const result: BridgeResult = response.ok
      ? { status: 'ok', observation: response.observation }
      : { status: 'error', code: response.error };
    if (!settle(response.id, result)) counters.unmatched += 1;
  };

  win.addEventListener('message', onMessage);

  return {
    request(command) {
      if (disposed) return Promise.resolve({ status: 'disposed' });
      if (win.location.origin === 'null') return Promise.resolve({ status: 'unavailable' });
      if (pending.size >= maxPending) return Promise.resolve({ status: 'busy' });

      const id = newId();
      if (pending.has(id)) return Promise.resolve({ status: 'busy' });
      const message: BridgeRequest = { channel: BRIDGE_CHANNEL, v: PROTOCOL_VERSION, kind: 'request', id, command };

      return new Promise<BridgeResult>(resolve => {
        const timer = setTimeout(() => settle(id, { status: 'timeout' }), timeoutMs);
        pending.set(id, { resolve, timer });
        // Nunca '*': a mensagem só é entregue à mesma origem.
        win.postMessage(message, win.location.origin);
      });
    },
    stats: () => ({ ...counters }),
    pendingCount: () => pending.size,
    dispose() {
      if (disposed) return;
      disposed = true;
      win.removeEventListener('message', onMessage);
      for (const id of [...pending.keys()]) settle(id, { status: 'disposed' });
    },
  };
}
