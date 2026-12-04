import { randomRequestId } from '../bridge-client';
import { PROTOCOL_VERSION } from '../runtime-constants';
import { buildClipboardText, labRestOrigin, parseClipboardEnvelope, type ClipboardRefusal } from './clipboard';
import {
  NATIVE_CHANNEL,
  isWithinNativeLimits,
  nativeReplySchema,
  type Baseline,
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

export type ClientFailure =
  | NativeFailure
  | 'untrusted-gesture'
  | 'in-flight'
  | 'no-target'
  | 'already-done'
  | 'no-capture'
  | 'unreachable'
  | 'invalid-reply'
  | 'clipboard-write'
  | 'clipboard-invalid'
  | 'no-paste'
  | 'no-baseline'
  | 'copy-unavailable';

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
  /** Impressão do conteúdo normalizado; a conferência no destino mostra a mesma se o conteúdo bater. */
  digest: string;
  /** Falso quando a URL REST da origem não confere (ex.: editor aberto por localhost). */
  copyable: boolean;
}
export interface BaselineValue {
  elementCount: number;
}
export interface VerifyValue {
  rootId: string;
  parent: string;
  index: number;
  elementCount: number;
  types: string[];
  styleCount: number;
  digest: string;
  omitted: string[];
}
export interface PasteValue extends InsertValue {
  crossSite: boolean;
}
export interface CopyValue {
  bytes: number;
  elementCount: number;
  sourceOrigin: string;
  digest: string;
}
export interface ClipboardValue {
  elementCount: number;
  types: string[];
  omitted: string[];
  sourceOrigin: string;
  /** Porta da origem diferente da página atual (informativo; o Elementor decide pelo REST). */
  otherSite: boolean;
}

export type InsertSource = { kind: 'fixture'; fixtureId: FixtureId } | { kind: 'capture' };

export interface NativeClientDeps {
  postId: number;
  send: (message: unknown) => Promise<unknown>;
  /**
   * Escrita no clipboard do navegador (`navigator.clipboard.writeText` no content script).
   * É CHAMADA SINCRONAMENTE dentro do gesto, sem await anterior: não depende de a ativação
   * transitória sobreviver a uma ida ao worker. Ausente: cópia indisponível.
   */
  writeClipboard?: (text: string) => Promise<void>;
  /** Origem da página atual, para rotular a origem do conteúdo colado. */
  pageOrigin?: string;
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
  let captured: { tree: unknown; siteurl: string | null; summary: CaptureValue; text: string | null } | null = null;
  let baseline: Baseline | null = null;
  let pasted: { siteurl: string; tree: unknown; summary: ClipboardValue } | null = null;
  let copying = false;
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

  /**
   * `readOnly`: inspeção, captura, linha de base e conferência não escrevem; suas falhas não criam incerteza de escrita
   * (que continua bloqueando todas as operações se já existir).
   */
  async function guarded<T>(trusted: boolean, fn: () => Promise<ClientResult<T>>, readOnly = false): Promise<ClientResult<T>> {
    if (!trusted) return { ok: false, code: 'untrusted-gesture' };
    if (disposed) return { ok: false, code: 'unreachable' };
    if (uncertain) return { ok: false, code: 'uncertain' };
    if (inFlight) return { ok: false, code: 'in-flight' };
    inFlight = true;
    try {
      const result = await fn();
      // O cliente vive no documento: mantém o bloqueio mesmo se o ledger do worker for perdido.
      if (!readOnly && !result.ok && ['timeout', 'injection', 'readback', 'navigated', 'uncertain', 'unreachable', 'invalid-reply', 'no-change'].includes(result.code)) uncertain = true;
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
        if ((result.value as { type?: string }).type !== 'inspect') return { ok: false, code: 'invalid-reply' };
        const { target, selection } = result.value as InspectValue;
        prepared = {
          opId: newId(),
          target: target.kind === 'container' ? { kind: 'container', id: target.id } : { kind: 'document' },
          consumed: false,
        };
        return { ok: true, value: { target, selection } };
      }, true);
    },
    insert(source: InsertSource, trusted: boolean): Promise<ClientResult<InsertValue>> {
      return guarded(trusted, async () => {
        // Qualquer tentativa confiável de escrita do WebMaster invalida a conferência preparada.
        baseline = null;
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
        if ((result.value as { type?: string }).type !== 'insert') return { ok: false, code: 'invalid-reply' };
        const { rootId, index, elementIds, styleIds, replayed } = result.value as InsertValue;
        return { ok: true, value: { rootId, index, elementIds, styleIds, replayed } };
      });
    },
    capture(trusted: boolean): Promise<ClientResult<CaptureValue>> {
      return guarded(trusted, async () => {
        captured = null;
        const result = await call({ type: 'capture' });
        if (!result.ok) return result;
        if ((result.value as { type?: string }).type !== 'capture') return { ok: false, code: 'invalid-reply' };
        const { tree, siteurl, elementCount, types, omitted, digest } = result.value as CaptureValue & { tree: unknown; siteurl: string | null };
        const summary = { elementCount, types, omitted, digest, copyable: siteurl !== null };
        // Texto da cópia montado AGORA, para que o clique de cópia só precise chamar writeText.
        captured = { tree, siteurl, summary, text: siteurl === null ? null : buildClipboardText(siteurl, tree) };
        return { ok: true, value: summary };
      }, true);
    },
    /**
     * Copia a captura como envelope nativo. Nenhum await antes de `writeClipboard`: o texto é
     * montado e a escrita iniciada no mesmo turno do clique confiável. Não lê o clipboard.
     * A promessa resolvida só indica que o navegador aceitou a escrita; a prova é colar no destino.
     */
    copyCapture(trusted: boolean): Promise<ClientResult<CopyValue>> {
      // Primeira ação com efeito: writeText com o texto pré-montado, sem await nem worker antes.
      const text = trusted && !disposed && !copying && captured ? captured.text : null;
      let writing: Promise<void> | null = null;
      let threw = false;
      if (text !== null && deps.writeClipboard) {
        try {
          writing = deps.writeClipboard(text);
        } catch {
          threw = true;
        }
      }
      if (!trusted) return Promise.resolve({ ok: false, code: 'untrusted-gesture' });
      if (disposed || !deps.writeClipboard) return Promise.resolve({ ok: false, code: 'unreachable' });
      if (copying) return Promise.resolve({ ok: false, code: 'in-flight' });
      if (!captured) return Promise.resolve({ ok: false, code: 'no-capture' });
      if (captured.siteurl === null) return Promise.resolve({ ok: false, code: 'copy-unavailable' });
      if (text === null) return Promise.resolve({ ok: false, code: 'clipboard-invalid' });
      if (threw || writing === null) return Promise.resolve({ ok: false, code: 'clipboard-write' });
      const summary = captured.summary;
      const sourceOrigin = labRestOrigin(captured.siteurl) ?? '';
      copying = true;
      return Promise.resolve(writing).then(
        () => ({ ok: true as const, value: { bytes: new TextEncoder().encode(text).byteLength, elementCount: summary.elementCount, sourceOrigin, digest: summary.digest } }),
        () => ({ ok: false as const, code: 'clipboard-write' as const }),
      ).finally(() => {
        copying = false;
      });
    },
    /** Linha de base só de leitura antes da colagem no diálogo nativo. Substitui a anterior. */
    prepareVerify(trusted: boolean): Promise<ClientResult<BaselineValue>> {
      return guarded(trusted, async () => {
        baseline = null;
        const result = await call({ type: 'baseline' });
        if (!result.ok) return result;
        const value = result.value as { type: string; baseline: Baseline; elementCount: number };
        if (value.type !== 'baseline') return { ok: false, code: 'invalid-reply' };
        baseline = value.baseline;
        return { ok: true, value: { elementCount: value.elementCount } };
      }, true);
    },
    /**
     * Conferência só de leitura. Consome a linha de base somente com resultado conclusivo sobre uma
     * subárvore nova (aprovada, divergente, fora do subconjunto ou grande demais). Nada colado e
     * falhas transitórias (busy, timeout, worker indisponível, resposta inválida…) a mantêm, sem retry.
     */
    verifyPaste(trusted: boolean): Promise<ClientResult<VerifyValue>> {
      return guarded(trusted, async () => {
        const base = baseline;
        if (!base) return { ok: false, code: 'no-baseline' };
        let result = await call({ type: 'verify', baseline: base });
        // Resposta de outro tipo não é conclusiva: falha fechada mantendo a preparação.
        if (result.ok && (result.value as { type?: string }).type !== 'verify') result = { ok: false, code: 'invalid-reply' };
        const conclusive = result.ok || ['diverged', 'unsupported', 'too-large'].includes(result.code);
        if (!conclusive) {
          if (!result.ok && result.code === 'not-pasted') return result;
          return result.ok ? result : { ...result, detail: result.detail ? `${result.detail}; preparação mantida` : 'preparação mantida' };
        }
        if (baseline === base) baseline = null;
        if (!result.ok) return result;
        const v = result.value as VerifyValue;
        const { rootId, parent, index, elementCount, types, styleCount, digest, omitted } = v;
        return { ok: true, value: { rootId, parent, index, elementCount, types, styleCount, digest, omitted } };
      }, true);
    },
    /**
     * Recebe o texto de um evento `paste` CONFIÁVEL no campo do painel. Validação completa aqui
     * (isolado); o worker valida de novo. Recusa descarta o conteúdo colado anterior.
     */
    acceptPaste(text: unknown, trusted: boolean): ClientResult<ClipboardValue> {
      if (!trusted) return { ok: false, code: 'untrusted-gesture' };
      if (disposed) return { ok: false, code: 'unreachable' };
      pasted = null;
      const parsed = parseClipboardEnvelope(text);
      if (!parsed.ok) return { ok: false, code: 'clipboard-invalid', detail: parsed.detail ? `${parsed.code}: ${parsed.detail}` : (parsed.code satisfies ClipboardRefusal) };
      const sourceOrigin = labRestOrigin(parsed.siteurl) ?? '';
      const summary: ClipboardValue = {
        elementCount: parsed.elementCount,
        types: parsed.types,
        omitted: parsed.omitted,
        sourceOrigin,
        otherSite: deps.pageOrigin !== undefined && sourceOrigin !== deps.pageOrigin,
      };
      pasted = { siteurl: parsed.siteurl, tree: parsed.tree, summary };
      return { ok: true, value: summary };
    },
    /** Cola o conteúdo aceito no destino lido; consome a operação como `insert`. */
    paste(trusted: boolean): Promise<ClientResult<PasteValue>> {
      return guarded(trusted, async () => {
        baseline = null;
        const op = prepared;
        if (!op) return { ok: false, code: 'no-target' };
        if (op.consumed) return { ok: false, code: 'already-done' };
        if (!pasted) return { ok: false, code: 'no-paste' };
        op.consumed = true;
        const message = {
          channel: NATIVE_CHANNEL,
          v: PROTOCOL_VERSION,
          requestId: op.opId,
          postId: deps.postId,
          action: { type: 'paste', envelope: { siteurl: pasted.siteurl, tree: pasted.tree }, target: op.target },
        };
        const result = await sendMessage(message);
        if (!result.ok) return result;
        const reply = result.value as PasteValue & { type: string };
        if (reply.type !== 'paste') return { ok: false, code: 'invalid-reply' };
        const { rootId, index, elementIds, styleIds, replayed, crossSite } = reply;
        return { ok: true, value: { rootId, index, elementIds, styleIds, replayed, crossSite } };
      });
    },
    hasPrepared: () => !uncertain && prepared !== null && !prepared.consumed,
    hasCapture: () => !uncertain && captured !== null,
    /** Cópia não altera o documento: continua disponível com captura válida, mesmo se incerto. */
    canCopy: () => !disposed && !!deps.writeClipboard && captured !== null && captured.text !== null,
    hasBaseline: () => !uncertain && baseline !== null,
    hasPaste: () => !uncertain && pasted !== null,
    dispose() {
      disposed = true;
      prepared = null;
      captured = null;
      pasted = null;
      baseline = null;
    },
  };
}

export type NativeClient = ReturnType<typeof createNativeClient>;
