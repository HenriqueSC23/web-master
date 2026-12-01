/**
 * Onde a extensão pode atuar na PoC.
 *
 * Somente as origens dos laboratórios autorizados (http, portas 8086 e 8087, em 127.0.0.1 e o
 * equivalente localhost). Outros WordPress locais da máquina, porta padrão, outras portas e https
 * ficam fora até haver laboratório autorizado.
 *
 * Duas camadas:
 * 1. `EDITOR_MATCHES` restringe a injeção no manifest às mesmas origens com porta explícita e a
 *    caminhos que contenham `wp-admin/post.php`. Match patterns não filtram query string.
 * 2. `checkEditorPage` é o predicado estrito executado em runtime por ambos os scripts antes de
 *    qualquer efeito (painel ou ponte): origem exata da lista, caminho, `action`, `post`, frame
 *    de topo. Ele completa a fronteira caso o match pattern seja mais amplo. Falha fechada.
 *
 * Passar no predicado indica apenas a URL do editor Elementor no frame de topo. Não prova que o
 * Elementor carregou, qual provider está instalado nem que o Atomic está ativo.
 */

export const LAB_ORIGINS: readonly string[] = Object.freeze([
  'http://127.0.0.1:8086',
  'http://127.0.0.1:8087',
  'http://localhost:8086',
  'http://localhost:8087',
]);

export const EDITOR_MATCHES = [
  'http://127.0.0.1:8086/*wp-admin/post.php*',
  'http://127.0.0.1:8087/*wp-admin/post.php*',
  'http://localhost:8086/*wp-admin/post.php*',
  'http://localhost:8087/*wp-admin/post.php*',
] as const;

export type EditorPageRejection =
  | 'not-top-frame'
  | 'invalid-url'
  | 'protocol'
  | 'origin'
  | 'credentials'
  | 'path'
  | 'action'
  | 'post-id'
  | 'preview-frame';

export type EditorPageCheck =
  | { ok: true; postId: number }
  | { ok: false; reason: EditorPageRejection };

const POST_ID = /^[1-9][0-9]{0,9}$/;
const MAX_URL_LENGTH = 4096;

export function checkEditorPage(href: string, isTopFrame: boolean): EditorPageCheck {
  if (!isTopFrame) return { ok: false, reason: 'not-top-frame' };
  if (typeof href !== 'string' || href.length > MAX_URL_LENGTH) {
    return { ok: false, reason: 'invalid-url' };
  }

  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { ok: false, reason: 'invalid-url' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'protocol' };
  if (url.username !== '' || url.password !== '') return { ok: false, reason: 'credentials' };
  // `URL.origin` normaliza esquema/host/porta (porta padrão some), então a comparação é exata.
  if (!LAB_ORIGINS.includes(url.origin)) return { ok: false, reason: 'origin' };
  // WordPress pode estar em subdiretório; o arquivo precisa ser exatamente wp-admin/post.php.
  if (!url.pathname.endsWith('/wp-admin/post.php')) return { ok: false, reason: 'path' };

  const params = url.searchParams;
  // O canvas de preview do Elementor é outro documento; nunca atuar nele.
  if (params.has('elementor-preview')) return { ok: false, reason: 'preview-frame' };

  const actions = params.getAll('action');
  if (actions.length !== 1 || actions[0] !== 'elementor') return { ok: false, reason: 'action' };

  const posts = params.getAll('post');
  if (posts.length !== 1 || !POST_ID.test(posts[0]!)) return { ok: false, reason: 'post-id' };
  const postId = Number(posts[0]);
  if (!Number.isSafeInteger(postId)) return { ok: false, reason: 'post-id' };

  return { ok: true, postId };
}
