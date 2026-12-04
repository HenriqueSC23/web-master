import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { normalizeTree, sanitizeAtomicTree, type AtomicElement } from './atomic-subset';

/**
 * Envelope do clipboard nativo do Elementor 4.4.2 (`document/elements/copy`):
 * `{ type: 'elementor', siteurl: <URL REST da origem>, elements: [...] }`.
 * Não é `document/elements/import` nem pacote WebMaster.
 *
 * Este módulo roda no content script ISOLADO (fora do realm da página) e no worker. Ordem:
 * tipo → tamanho em unidades UTF-16 → boa formação → bytes UTF-8 → varredura estrutural
 * (profundidade/valores) SEM parse → `JSON.parse` → limites exatos → forma do envelope →
 * `siteurl` em lista fechada → uma raiz → sanitizador estrito do subconjunto Atomic.
 *
 * Recorte desta unidade: uma raiz Atomic do subconjunto F01. Mídia, fontes, classes globais,
 * variáveis, links com destino, HTML/CSS livres e várias raízes são recusados.
 */

/** Texto do clipboard: o envelope nativo pode trazer `htmlCache`; a árvore sanitizada continua ≤ 64 KiB. */
export const CLIPBOARD_MAX_CHARS = 96 * 1024;
export const CLIPBOARD_LIMITS: Readonly<PayloadLimits> = Object.freeze({ maxBytes: 96 * 1024, maxNodes: 4000, maxDepth: 40 });
const MAX_SITEURL = 200;

/**
 * URLs REST aceitas como `siteurl`: SOMENTE as formas observadas na instalação dos laboratórios
 * (cabeçalho `Link` anônimo de A/B em 2026-12-03, permalinks simples; conferido também em
 * `elementorCommon.config.urls.rest` no editor real). Nenhuma forma extra "por precaução".
 */
export const LAB_REST_URLS: readonly string[] = Object.freeze([
  'http://127.0.0.1:8086/index.php?rest_route=/',
  'http://127.0.0.1:8087/index.php?rest_route=/',
]);

/** Origem exata do laboratório dona da URL REST, ou null se a URL não for exatamente uma das aceitas. */
export function labRestOrigin(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > MAX_SITEURL || !LAB_REST_URLS.includes(url)) return null;
  return new URL(url).origin;
}

/** Impressão do conteúdo independente de IDs (`normalizeTree`): SHA-256, 16 hex. Não é assinatura. */
export async function contentDigest(tree: AtomicElement): Promise<string> {
  const bytes = new TextEncoder().encode(normalizeTree(tree));
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash.subarray(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}

export type ClipboardRefusal =
  | 'not-text'
  | 'empty'
  | 'too-large'
  | 'encoding'
  | 'too-deep'
  | 'too-many-values'
  | 'not-json'
  | 'limits'
  | 'not-envelope'
  | 'envelope-type'
  | 'siteurl'
  | 'multiple'
  | 'subset';

export type ParsedClipboard =
  | { ok: true; siteurl: string; tree: AtomicElement; elementCount: number; types: string[]; omitted: string[] }
  | { ok: false; code: ClipboardRefusal; detail?: string };

/**
 * Varredura linear do texto JSON, sem construir objetos: profundidade máxima de `{`/`[` e
 * estimativa superior de valores (aberturas + vírgulas + 1), ignorando o conteúdo de strings.
 * Texto malformado pode passar aqui e falhar no parse; o objetivo é limitar custo antes dele.
 */
export function scanJsonText(text: string, limits: Pick<PayloadLimits, 'maxDepth' | 'maxNodes'>): 'ok' | 'too-deep' | 'too-many-values' {
  let depth = 0;
  let values = 1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inString) {
      if (escaped) escaped = false;
      else if (c === 0x5c) escaped = true;
      else if (c === 0x22) inString = false;
      continue;
    }
    if (c === 0x22) inString = true;
    else if (c === 0x7b || c === 0x5b) {
      depth += 1;
      values += 1;
      if (depth > limits.maxDepth) return 'too-deep';
      if (values > limits.maxNodes) return 'too-many-values';
    } else if (c === 0x7d || c === 0x5d) depth -= 1;
    else if (c === 0x2c && ++values > limits.maxNodes) return 'too-many-values';
  }
  return 'ok';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Valida o texto colado. Nunca lança. Não executa nem interpreta nada além de JSON. */
export function parseClipboardEnvelope(text: unknown): ParsedClipboard {
  if (typeof text !== 'string') return { ok: false, code: 'not-text' };
  if (text.length > CLIPBOARD_MAX_CHARS) return { ok: false, code: 'too-large' };
  if (text.trim().length === 0) return { ok: false, code: 'empty' };
  if (!text.isWellFormed()) return { ok: false, code: 'encoding' };
  if (new TextEncoder().encode(text).byteLength > CLIPBOARD_LIMITS.maxBytes) return { ok: false, code: 'too-large' };
  const scan = scanJsonText(text, CLIPBOARD_LIMITS);
  if (scan !== 'ok') return { ok: false, code: scan };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, code: 'not-json' };
  }
  try {
    assertBoundedJsonValue(value, CLIPBOARD_LIMITS);
  } catch {
    return { ok: false, code: 'limits' };
  }
  if (!isPlainObject(value)) return { ok: false, code: 'not-envelope' };
  const keys = Object.keys(value);
  if (keys.length !== 3 || !['type', 'siteurl', 'elements'].every(k => Object.hasOwn(value, k))) return { ok: false, code: 'not-envelope' };
  if (value.type !== 'elementor') return { ok: false, code: 'envelope-type' };
  if (labRestOrigin(value.siteurl) === null) return { ok: false, code: 'siteurl' };
  const elements = value.elements;
  if (!Array.isArray(elements) || elements.length === 0) return { ok: false, code: 'not-envelope' };
  if (elements.length !== 1) return { ok: false, code: 'multiple' };
  const sanitized = sanitizeAtomicTree(elements[0]);
  if (!sanitized.ok) return { ok: false, code: 'subset', detail: `${sanitized.code} ${sanitized.path}`.slice(0, 120) };
  return {
    ok: true,
    siteurl: value.siteurl as string,
    tree: sanitized.tree,
    elementCount: sanitized.elementCount,
    types: sanitized.types,
    omitted: sanitized.omitted,
  };
}

/**
 * Texto a escrever no clipboard: envelope nativo com a árvore re-sanitizada e a URL REST da
 * origem, já validada pelo worker. Retorna null se algo estiver fora do recorte.
 */
export function buildClipboardText(siteurl: string, tree: unknown): string | null {
  if (labRestOrigin(siteurl) === null) return null;
  const sanitized = sanitizeAtomicTree(tree);
  if (!sanitized.ok) return null;
  const text = JSON.stringify({ type: 'elementor', siteurl, elements: [sanitized.tree] });
  // O destino aplicará os mesmos limites; não escrever o que ele recusaria.
  return parseClipboardEnvelope(text).ok ? text : null;
}
