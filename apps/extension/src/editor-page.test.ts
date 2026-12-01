import { describe, expect, it } from 'vitest';
import { ALLOWED_HOSTS, EDITOR_MATCHES, checkEditorPage } from './editor-page';

const ok = (href: string) => checkEditorPage(href, true);

describe('checkEditorPage', () => {
  it.each([
    ['http://localhost/wp-admin/post.php?post=12&action=elementor', 12],
    ['http://localhost:8080/wp-admin/post.php?action=elementor&post=7', 7],
    ['https://127.0.0.1:8443/site-b/wp-admin/post.php?post=3&action=elementor#x', 3],
  ])('aceita editor local %s', (href, postId) => {
    expect(ok(href)).toEqual({ ok: true, postId });
  });

  it('recusa frame que não é o topo, mesmo com URL válida', () => {
    expect(checkEditorPage('http://localhost/wp-admin/post.php?post=1&action=elementor', false))
      .toEqual({ ok: false, reason: 'not-top-frame' });
  });

  it.each([
    ['http://example.com/wp-admin/post.php?post=1&action=elementor', 'host'],
    ['http://localhost.example.com/wp-admin/post.php?post=1&action=elementor', 'host'],
    ['http://127.0.0.2/wp-admin/post.php?post=1&action=elementor', 'host'],
    ['http://[::1]/wp-admin/post.php?post=1&action=elementor', 'host'],
    ['http://192.168.0.10/wp-admin/post.php?post=1&action=elementor', 'host'],
    ['file:///wp-admin/post.php?post=1&action=elementor', 'protocol'],
    ['ftp://localhost/wp-admin/post.php?post=1&action=elementor', 'protocol'],
    ['http://user:pass@localhost/wp-admin/post.php?post=1&action=elementor', 'credentials'],
    ['http://localhost/wp-admin/post-new.php?post=1&action=elementor', 'path'],
    ['http://localhost/wp-admin/post.php/extra?post=1&action=elementor', 'path'],
    ['http://localhost/wp-admin/edit.php?post=1&action=elementor', 'path'],
    ['http://localhost/wp-admin/post.php?post=1&action=edit', 'action'],
    ['http://localhost/wp-admin/post.php?post=1', 'action'],
    ['http://localhost/wp-admin/post.php?post=1&action=elementor&action=elementor', 'action'],
    ['http://localhost/wp-admin/post.php?action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=0&action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=01&action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=-1&action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=1e3&action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=12345678901&action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=1&post=2&action=elementor', 'post-id'],
    ['http://localhost/wp-admin/post.php?post=1&action=elementor&elementor-preview=1', 'preview-frame'],
    ['not a url', 'invalid-url'],
    [`http://localhost/wp-admin/post.php?post=1&action=elementor&x=${'a'.repeat(5000)}`, 'invalid-url'],
  ])('recusa %s (%s)', (href, reason) => {
    expect(ok(href)).toEqual({ ok: false, reason });
  });
});

describe('EDITOR_MATCHES', () => {
  it('cobre apenas hosts locais e o caminho do editor, sem padrões amplos', () => {
    for (const pattern of EDITOR_MATCHES) {
      expect(pattern).not.toContain('<all_urls>');
      const match = /^(https?):\/\/([^/]+)(\/.*)$/.exec(pattern);
      expect(match, pattern).not.toBeNull();
      expect(ALLOWED_HOSTS).toContain(match![2]);
      expect(match![3]).toBe('/*wp-admin/post.php*');
    }
  });
});
