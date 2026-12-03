import { randomRequestId } from '../bridge-client';
import { PROTOCOL_VERSION } from '../runtime-constants';
import {
  NATIVE_CHANNEL,
  isWithinNativeLimits,
  nativeReplySchema,
  type FixtureId,
  type NativeFailure,
  type NativeTarget,
} from './protocol';

/**
 * Lado do content script ISOLADO. Só envia ao service worker a partir de um gesto confiável
 * (`isTrusted`), que a página não consegue fabricar: `button.click()`/`dispatchEvent` vindos do
 * script da página chegam com `isTrusted=false` e são recusados aqui, sem mensagem.
 *
 * Operação = destino lido + uma inserção. `inspect` prepara uma operação com id aleatório; a
 * inserção consome esse id. Clicar de novo na mesma operação (duplo clique, reentrada) não envia
 * nada; inserir outra vez exige ler o destino de novo. O worker também lembra o id e devolve o
 * resultado anterior em caso de repetição.
 */

export type ClientFailure = NativeFailure | 'untrusted-gesture' | 'in-flight' | 'no-target' | 'already-done' | 'no-capture' | 'unreachable' | 'invalid-reply';

export type TargetView = { kind: 'document'; childCount: number } | { kind: 'container'; id: string; elType: string; childCount: number };

export type ClientResult<T> = { ok: true; value: T } | { ok: false; code: ClientFailure; detail?: string };

export interface InspectValue {
  target: TargetView;
  selection: 'none' | 'container' | 'unsupported' | 'multiple';
}
export interface InsertValue {
  rootId: string;
  index: number;
  elementIds: string[];
  styleIds: string[];
  replayed: boolean;
}
export interface CaptureValue {
  elementCount: number;
  types: string[];
  omitted: string[];
}

export type InsertSource = { kind: 'fixture'; fixtureId: FixtureId } | { kind: 'capture' };

export interface NativeClientDeps {
  postId: number;
  send: (message: unknown) => Promise<unknown>;
  newId?: () => string;
}

interface Prepared {
  opId: string;
  target: NativeTarget;
  consumed: boolean;
}

export function createNativeClient(deps: NativeClientDeps) {
  const newId = deps.newId ?? randomRequestId;
  let inFlight = false;
  let prepared: Prepared | null = null;
  let captured: { tree: unknown; summary: CaptureValue } | null = null;
  let disposed = false;
  let uncertain = false;

  async function call(action: unknown): Promise<ClientResult<any>> {
    const message = { channel: NATIVE_CHANNEL, v: PROTOCOL_VERSION, requestId: newId(), postId: deps.postId, action };
    return sendMessage(message);
  }

  async function sendMessage(message: unknown): Promise<ClientResult<any>> {
    let raw: unknown;
    try {
      raw = await deps.send(message);
    } catch {
      return { ok: false, code: 'unreachable' };
    }
    if (!isWithinNativeLimits(raw)) return { ok: false, code: 'invalid-reply' };
    const parsed = nativeReplySchema.safeParse(raw);
    if (!parsed.success) return { ok: false, code: 'invalid-reply' };
    const reply = parsed.data;
    if (!reply.ok) return { ok: false, code: reply.code, ...(reply.detail ? { detail: reply.detail } : {}) };
    return { ok: true, value: reply };
  }

  async function guarded<T>(trusted: boolean, fn: () => Promise<ClientResult<T>>): Promise<ClientResult<T>> {
    if (!trusted) return { ok: false, code: 'untrusted-gesture' };
    if (disposed) return { ok: false, code: 'unreachable' };
    if (uncertain) return { ok: false, code: 'uncertain' };
    if (inFlight) return { ok: false, code: 'in-flight' };
    inFlight = true;
    try {
      const result = await fn();
      // O cliente vive no documento: mantém o bloqueio mesmo se o ledger do worker for perdido.
      if (!result.ok && ['timeout', 'injection', 'readback', 'navigated', 'uncertain', 'unreachable', 'invalid-reply', 'no-change'].includes(result.code)) uncertain = true;
      return result;
    } finally {
      inFlight = false;
    }
  }

  return {
    inspect(trusted: boolean): Promise<ClientResult<InspectValue>> {
      return guarded(trusted, async () => {
        prepared = null;
        const result = await call({ type: 'inspect' });
        if (!result.ok) return result;
        const { target, selection } = result.value as InspectValue;
        prepared = {
          opId: newId(),
          target: target.kind === 'container' ? { kind: 'container', id: target.id } : { kind: 'document' },
          consumed: false,
        };
        return { ok: true, value: { target, selection } };
      });
    },
    insert(source: InsertSource, trusted: boolean): Promise<ClientResult<InsertValue>> {
      return guarded(trusted, async () => {
        const op = prepared;
        if (!op) return { ok: false, code: 'no-target' };
        if (op.consumed) return { ok: false, code: 'already-done' };
        let wireSource: unknown;
        if (source.kind === 'capture') {
          if (!captured) return { ok: false, code: 'no-capture' };
          wireSource = { kind: 'capture', tree: captured.tree };
        } else {
          wireSource = source;
        }
        // Consumida antes do envio: falha ou resultado incerto também exigem nova leitura.
        op.consumed = true;
        const message = {
          channel: NATIVE_CHANNEL,
          v: PROTOCOL_VERSION,
          requestId: op.opId,
          postId: deps.postId,
          action: { type: 'insert', source: wireSource, target: op.target },
        };
        const result = await sendMessage(message);
        if (!result.ok) return result;
        const { rootId, index, elementIds, styleIds, replayed } = result.value as InsertValue;
        return { ok: true, value: { rootId, index, elementIds, styleIds, replayed } };
      });
    },
    capture(trusted: boolean): Promise<ClientResult<CaptureValue>> {
      return guarded(trusted, async () => {
        captured = null;
        const result = await call({ type: 'capture' });
        if (!result.ok) return result;
        const { tree, elementCount, types, omitted } = result.value as CaptureValue & { tree: unknown };
        const summary = { elementCount, types, omitted };
        captured = { tree, summary };
        return { ok: true, value: summary };
      });
    },
    hasPrepared: () => !uncertain && prepared !== null && !prepared.consumed,
    hasCapture: () => !uncertain && captured !== null,
    dispose() {
      disposed = true;
      prepared = null;
      captured = null;
    },
  };
}

export type NativeClient = ReturnType<typeof createNativeClient>;
