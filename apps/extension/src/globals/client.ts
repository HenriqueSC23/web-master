import { randomRequestId } from '../bridge-client';
import { PROTOCOL_VERSION } from '../runtime-constants';
import { parseGlobalBundle } from './bundle';
import { GLOBALS_CHANNEL, GLOBAL_SOURCE_PAGES, globalsReplySchema, isWithinGlobalsLimits, type GlobalsFailure } from './protocol';

/**
 * Cliente da captura de globals no content script ISOLADO (fora do MAIN). Só leitura: um pedido
 * `capture` por gesto real, nenhum import, nenhum ledger, storage, clipboard, log ou envio externo.
 * A resposta do worker é revalidada aqui (limites, schema, origem, parser e digest) e o bundle é
 * descartado: a UI recebe só o resumo. A captura fica apenas na memória do worker.
 */

export type GlobalsCaptureCode = GlobalsFailure | 'untrusted-gesture' | 'in-flight' | 'disposed' | 'unreachable' | 'invalid-reply';

export interface GlobalsCaptureSummary {
  elements: number;
  globalClasses: number;
  variables: number;
  /** SHA-256 (32 hex) do bundle canônico, recalculado aqui e igual ao do worker. */
  digest: string;
  /** Omissões/normalizações vistas na revalidação deste lado (nomes fechados, limitados). */
  omitted: string[];
}

export type GlobalsCaptureResult = { ok: true; value: GlobalsCaptureSummary } | { ok: false; code: GlobalsCaptureCode };

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(k => `${JSON.stringify(k)}:${canonical(record[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

async function digestOf(value: unknown): Promise<string> {
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value))));
  return Array.from(hash.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

const SAFE_NAME = /^[A-Za-z0-9_:-]{1,40}$/;

export function createGlobalsCaptureClient(deps: { postId: number; pageOrigin: string; send: (message: unknown) => Promise<unknown> }) {
  let busy = false;
  let disposed = false;
  const allowed = GLOBAL_SOURCE_PAGES[deps.pageOrigin]?.includes(deps.postId) === true;

  async function capture(trusted: boolean): Promise<GlobalsCaptureResult> {
    if (!trusted) return { ok: false, code: 'untrusted-gesture' };
    if (disposed) return { ok: false, code: 'disposed' };
    if (busy) return { ok: false, code: 'in-flight' };
    if (!allowed) return { ok: false, code: 'protected-post' };
    busy = true; // antes de qualquer await
    try {
      let raw: unknown;
      try {
        raw = await deps.send({ channel: GLOBALS_CHANNEL, v: PROTOCOL_VERSION, requestId: randomRequestId(), postId: deps.postId, action: { type: 'capture' } });
      } catch {
        return disposed ? { ok: false, code: 'disposed' } : { ok: false, code: 'unreachable' };
      }
      if (disposed) return { ok: false, code: 'disposed' };
      const parsed = isWithinGlobalsLimits(raw) ? globalsReplySchema.safeParse(raw) : null;
      if (!parsed?.success) return { ok: false, code: 'invalid-reply' };
      const reply = parsed.data;
      // Detalhe textual do worker nunca chega à UI; só o código fechado.
      if (!reply.ok) return { ok: false, code: reply.code };
      if (reply.type !== 'capture') return { ok: false, code: 'invalid-reply' };
      if (reply.source.origin !== deps.pageOrigin || reply.source.postId !== deps.postId) return { ok: false, code: 'invalid-reply' };
      const bundle = parseGlobalBundle(reply.bundle);
      if (!bundle.ok || bundle.counts.globalClasses < 1
        || bundle.counts.elements !== reply.counts.elements
        || bundle.counts.globalClasses !== reply.counts.globalClasses
        || bundle.counts.variables !== reply.counts.variables) return { ok: false, code: 'invalid-reply' };
      let digest: string;
      try {
        digest = await digestOf(bundle.bundle);
      } catch {
        return { ok: false, code: 'invalid-reply' };
      }
      if (disposed) return { ok: false, code: 'disposed' };
      if (digest !== reply.digest) return { ok: false, code: 'invalid-reply' };
      const omitted = [...new Set([...bundle.omitted, ...bundle.normalized.tree.map(n => n.code), ...bundle.normalized.snapshot])]
        .filter(name => SAFE_NAME.test(name)).slice(0, 10);
      return { ok: true, value: { elements: bundle.counts.elements, globalClasses: bundle.counts.globalClasses, variables: bundle.counts.variables, digest, omitted } };
    } finally {
      busy = false;
    }
  }

  return {
    capture,
    isBusy: () => busy,
    dispose() { disposed = true; },
  };
}
export type GlobalsCaptureClient = ReturnType<typeof createGlobalsCaptureClient>;
