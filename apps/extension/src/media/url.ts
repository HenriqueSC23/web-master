/** URL pública de origem permitida para a PoC; não constitui validação de bytes ou autorização. */
const MEDIA_ORIGINS: readonly string[] = ['http://127.0.0.1:8086', 'http://127.0.0.1:8087'];
export type SourceImageUrl = { ok: true; url: string } | { ok: false; code: 'url' | 'origin' | 'path' };

/**
 * O chamador deve fazer fetch com redirects:error, credentials:omit e limite no stream antes
 * de validar PNG. URLs externas, aliases, queries, escapes e segmentos especiais não entram.
 * `origin` é a origem exata do remetente já conferida pelo serviço, nunca derivada desta URL.
 */
export function validateSourceImageUrl(value: unknown, origin: unknown): SourceImageUrl {
  if (typeof origin !== 'string' || !MEDIA_ORIGINS.includes(origin)) return { ok: false, code: 'origin' };
  if (typeof value !== 'string' || value.length > 512 || value.length === 0) return { ok: false, code: 'url' };
  // Comparar a forma textual antes de URL() normalizar traversal/backslashes/espaços.
  if (!value.startsWith(origin + '/wp-content/uploads/')) return { ok: false, code: 'origin' };
  const path = value.slice(origin.length);
  if (!/^\/wp-content\/uploads\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.png$/.test(path)) return { ok: false, code: 'path' };
  try {
    const url = new URL(value);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash || url.href !== value || url.pathname !== path) return { ok: false, code: 'url' };
    return { ok: true, url: value };
  } catch { return { ok: false, code: 'url' }; }
}
