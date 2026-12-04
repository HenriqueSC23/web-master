import { LAB_ORIGINS, checkEditorPage } from '../editor-page';

/**
 * Páginas que a extensão nunca altera, em qualquer laboratório: 5 (baseline), 25 (hero validada)
 * e 32 (fonte da biblioteca). Trilho de segurança do laboratório, não fronteira de autorização:
 * a autorização real continua sendo a sessão/capacidades WordPress do usuário.
 */
export const PROTECTED_POST_IDS: ReadonlySet<number> = new Set([5, 25, 32]);
/** Páginas próprias registradas em .local/insert/ownership.txt; piloto, não autorização SaaS. */
export const PILOT_POST_IDS: Readonly<Record<string, ReadonlySet<number>>> = Object.freeze({
  '8086': new Set([8, 9, 10]),
  '8087': new Set([57, 58, 59, 69, 70]),
});

/**
 * Subconjunto em que a colagem do clipboard pode escrever nesta unidade: A9 e B59, registradas
 * pela coordenação para o módulo de clipboard, somente por 127.0.0.1. Demais páginas-piloto continuam aceitando só os
 * comandos anteriores; 5/25/32 seguem protegidas.
 */
export const CLIPBOARD_POST_IDS: Readonly<Record<string, ReadonlySet<number>>> = Object.freeze({
  '8086': new Set([9]),
  '8087': new Set([59]),
});

export function isClipboardPost(origin: string, postId: number): boolean {
  let port: string;
  try {
    const url = new URL(origin);
    // A URL REST instalada (home) usa 127.0.0.1; por localhost a `siteurl` nunca confere. Recusar cedo
    // em vez de falhar adiante com erro que pareceria do Elementor.
    if (url.hostname !== '127.0.0.1') return false;
    port = url.port;
  } catch {
    return false;
  }
  return !PROTECTED_POST_IDS.has(postId) && CLIPBOARD_POST_IDS[port]?.has(postId) === true;
}

export interface NativeSender {
  id?: string;
  tab?: { id?: number };
  frameId?: number;
  documentId?: string;
  origin?: string;
  url?: string;
}

export type SenderCheck =
  | { ok: true; tabId: number; documentId: string; origin: string; postId: number }
  | { ok: false; reason: 'extension' | 'tab' | 'frame' | 'document' | 'origin' | 'url' | 'protected-post' };

const DOCUMENT_ID = /^[A-Za-z0-9]{8,128}$/;

/**
 * Remetente aceito: content script desta extensão, no frame de topo de uma aba, documento
 * identificado, origem exata de laboratório e URL do editor. O `documentId` amarra a execução
 * posterior ao mesmo documento (navegação troca o id e a injeção falha).
 */
export function checkNativeSender(sender: NativeSender, extensionId: string): SenderCheck {
  if (sender.id !== extensionId) return { ok: false, reason: 'extension' };
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) return { ok: false, reason: 'tab' };
  if (sender.frameId !== 0) return { ok: false, reason: 'frame' };
  if (typeof sender.documentId !== 'string' || !DOCUMENT_ID.test(sender.documentId)) return { ok: false, reason: 'document' };
  if (typeof sender.origin !== 'string' || !LAB_ORIGINS.includes(sender.origin)) return { ok: false, reason: 'origin' };
  if (typeof sender.url !== 'string') return { ok: false, reason: 'url' };
  const page = checkEditorPage(sender.url, true);
  if (!page.ok) return { ok: false, reason: 'url' };
  let urlOrigin: string;
  try {
    urlOrigin = new URL(sender.url).origin;
  } catch {
    return { ok: false, reason: 'url' };
  }
  if (urlOrigin !== sender.origin) return { ok: false, reason: 'origin' };
  if (PROTECTED_POST_IDS.has(page.postId) || !PILOT_POST_IDS[new URL(sender.url).port]?.has(page.postId)) return { ok: false, reason: 'protected-post' };
  return { ok: true, tabId, documentId: sender.documentId, origin: sender.origin, postId: page.postId };
}
