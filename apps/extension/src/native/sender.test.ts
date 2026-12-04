import { describe, expect, it } from 'vitest';
import { PROTECTED_POST_IDS, checkNativeSender, type NativeSender } from './sender';

const EXT = 'abcdefghijklmnopabcdefghijklmnop';
const valid = (over: Partial<NativeSender> = {}): NativeSender => ({
  id: EXT,
  tab: { id: 7 },
  frameId: 0,
  documentId: '2F1B3D4C5E6F708192A3B4C5D6E7F801',
  origin: 'http://127.0.0.1:8087',
  url: 'http://127.0.0.1:8087/wp-admin/post.php?post=58&action=elementor',
  ...over,
});

describe('checkNativeSender', () => {
  it('aceita o content script desta extensão no frame de topo do editor de laboratório', () => {
    expect(checkNativeSender(valid(), EXT)).toEqual({ ok: true, tabId: 7, documentId: '2F1B3D4C5E6F708192A3B4C5D6E7F801', origin: 'http://127.0.0.1:8087', postId: 58 });
  });

  it.each([
    ['outra extensão', { id: 'zzzz' }, 'extension'],
    ['sem aba (worker/página da extensão)', { tab: undefined }, 'tab'],
    ['aba sem id', { tab: {} }, 'tab'],
    ['subframe (preview iframe)', { frameId: 3 }, 'frame'],
    ['sem frameId', { frameId: undefined }, 'frame'],
    ['sem documentId', { documentId: undefined }, 'document'],
    ['documentId malformado', { documentId: '../x' }, 'document'],
    ['origem fora do laboratório', { origin: 'http://127.0.0.1:8080', url: 'http://127.0.0.1:8080/wp-admin/post.php?post=58&action=elementor' }, 'origin'],
    ['https', { origin: 'https://127.0.0.1:8087', url: 'https://127.0.0.1:8087/wp-admin/post.php?post=58&action=elementor' }, 'origin'],
    ['origem e URL divergentes', { origin: 'http://127.0.0.1:8086' }, 'origin'],
    ['sem URL', { url: undefined }, 'url'],
    ['página que não é o editor', { url: 'http://127.0.0.1:8087/wp-admin/post.php?post=58&action=edit' }, 'url'],
    ['preview do Elementor', { url: 'http://127.0.0.1:8087/wp-admin/post.php?post=58&action=elementor&elementor-preview=58' }, 'url'],
  ])('recusa %s', (_label, over, reason) => {
    expect(checkNativeSender(valid(over as Partial<NativeSender>), EXT)).toEqual({ ok: false, reason });
  });

  it('recusa sempre as páginas protegidas 5, 25 e 32, em qualquer laboratório', () => {
    expect([...PROTECTED_POST_IDS].sort((a, b) => a - b)).toEqual([5, 25, 32]);
    for (const origin of ['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086']) {
      for (const post of [5, 25, 32]) {
        expect(checkNativeSender(valid({ origin, url: `${origin}/wp-admin/post.php?post=${post}&action=elementor` }), EXT)).toEqual({ ok: false, reason: 'protected-post' });
      }
    }
  });
});


it('piloto aceita somente páginas próprias por laboratório, nunca um post arbitrário', () => {
  for (const [port, post] of [[8086, 8], [8086, 10], [8087, 69], [8087, 70]]) {
    const origin = `http://127.0.0.1:${port}`;
    expect(checkNativeSender(valid({ origin, url: `${origin}/wp-admin/post.php?post=${post}&action=elementor` }), EXT).ok).toBe(true);
  }
  for (const [port, post] of [[8086, 69], [8087, 8], [8087, 71], [8086, 123]]) {
    const origin = `http://127.0.0.1:${port}`;
    expect(checkNativeSender(valid({ origin, url: `${origin}/wp-admin/post.php?post=${post}&action=elementor` }), EXT)).toEqual({ ok: false, reason: 'protected-post' });
  }
});
