import { describe, expect, it } from 'vitest';
import { EDITOR_MATCHES, LAB_ORIGINS, checkEditorPage } from './editor-page';

const ok = (href: string) => checkEditorPage(href, true);
const path = '/wp-admin/post.php?post=1&action=elementor';

describe('checkEditorPage', () => {
  it.each([
    ['http://127.0.0.1:8086/wp-admin/post.php?post=12&action=elementor', 12],
    ['http://127.0.0.1:8087/wp-admin/post.php?action=elementor&post=7', 7],
    ['http://localhost:8086/site-b/wp-admin/post.php?post=3&action=elementor#x', 3],
    ['http://LOCALHOST:8087/wp-admin/post.php?post=4&action=elementor', 4],
  ])('aceita editor do laboratório %s', (href, postId) => {
    expect(ok(href)).toEqual({ ok: true, postId });
  });

  it('recusa frame que não é o topo, mesmo com URL válida', () => {
    expect(checkEditorPage(`http://127.0.0.1:8086${path}`, false)).toEqual({ ok: false, reason: 'not-top-frame' });
  });

  it.each([
    // Outros WordPress locais da máquina: porta padrão e outras portas.
    `http://localhost${path}`,
    `http://localhost:80${path}`,
    `http://127.0.0.1${path}`,
    `http://127.0.0.1:8080${path}`,
    `http://127.0.0.1:8085${path}`,
    `http://127.0.0.1:8088${path}`,
    `http://localhost:18086${path}`,
    `http://localhost:808${path}`,
    // https sem laboratório autorizado, mesmo nas portas do laboratório.
    `https://127.0.0.1:8086${path}`,
    `https://localhost:8087${path}`,
    `https://localhost${path}`,
    // Outros hosts.
    `http://example.com:8086${path}`,
    `http://localhost.example.com:8086${path}`,
    `http://127.0.0.2:8086${path}`,
    `http://[::1]:8086${path}`,
    `http://192.168.0.10:8086${path}`,
  ])('recusa origem fora da lista: %s', href => {
    expect(ok(href)).toEqual({ ok: false, reason: 'origin' });
  });

  it.each([
    ['file:///wp-admin/post.php?post=1&action=elementor', 'protocol'],
    ['ftp://127.0.0.1:8086/wp-admin/post.php?post=1&action=elementor', 'protocol'],
    ['http://user:pass@127.0.0.1:8086/wp-admin/post.php?post=1&action=elementor', 'credentials'],
    ['http://127.0.0.1:8086/wp-admin/post-new.php?post=1&action=elementor', 'path'],
    ['http://127.0.0.1:8086/wp-admin/post.php/extra?post=1&action=elementor', 'path'],
    ['http://127.0.0.1:8086/wp-admin/edit.php?post=1&action=elementor', 'path'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=1&action=edit', 'action'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=1', 'action'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=1&action=elementor&action=elementor', 'action'],
    ['http://127.0.0.1:8086/wp-admin/post.php?action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=0&action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=01&action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=-1&action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=1e3&action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=12345678901&action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=1&post=2&action=elementor', 'post-id'],
    ['http://127.0.0.1:8086/wp-admin/post.php?post=1&action=elementor&elementor-preview=1', 'preview-frame'],
    ['not a url', 'invalid-url'],
    [`http://127.0.0.1:8086/wp-admin/post.php?post=1&action=elementor&x=${'a'.repeat(5000)}`, 'invalid-url'],
  ])('recusa %s (%s)', (href, reason) => {
    expect(ok(href)).toEqual({ ok: false, reason });
  });
});

describe('EDITOR_MATCHES', () => {
  it('corresponde exatamente às origens de laboratório, http e porta explícita', () => {
    expect(LAB_ORIGINS).toEqual(['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087']);
    expect(EDITOR_MATCHES.map(m => m.replace('/*wp-admin/post.php*', ''))).toEqual([...LAB_ORIGINS]);
    for (const pattern of EDITOR_MATCHES) {
      expect(pattern).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):808[67]\/\*wp-admin\/post\.php\*$/);
    }
  });
});
