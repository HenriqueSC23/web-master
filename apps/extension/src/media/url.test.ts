import { describe, expect, it } from 'vitest';
import { validateSourceImageUrl } from './url';

const a = 'http://127.0.0.1:8086';
const b = 'http://127.0.0.1:8087';
describe('validateSourceImageUrl: somente uploads públicos da origem exata', () => {
  it.each([`${a}/wp-content/uploads/webmaster-f03.png`, `${a}/wp-content/uploads/2026/12/hero-1.2_3.png`, `${b}/wp-content/uploads/2026/12/f03.png`])('aceita URL local exata %s', value => {
    const origin = value.startsWith(a) ? a : b;
    expect(validateSourceImageUrl(value, origin)).toEqual({ ok: true, url: value });
  });
  it.each([`${a}/wp-content/uploads/test.png?x=1`, `${a}/wp-content/uploads/test.png#x`, `${a}/wp-content/uploads/../secret.png`, `${a}/wp-content/uploads/%2e%2e/secret.png`, `${a}/wp-content/uploads//test.png`, `${a}/wp-content/uploads/2026/./test.png`, `${a}/wp-content/uploads/test%20image.png`, `${a}/wp-content/uploads/test.png/extra`, `${a}/wp-content/uploads/test.svg`, `${a}/wp-content/uploads/test.PNG`, `${a}/wp-content/uploads/.hidden.png`, `${a}/wp-content/uploads/test..png`, `${a}/wp-content/uploads/a\\test.png`, `${a}/wp-content/uploads/test.png `])('recusa escapes/query/fragment/traversal/formatos fora do recorte %s', value => {
    expect(validateSourceImageUrl(value, a).ok).toBe(false);
  });
  it.each([`${b}/wp-content/uploads/test.png`, 'https://127.0.0.1:8086/wp-content/uploads/test.png', 'http://localhost:8086/wp-content/uploads/test.png', 'http://127.0.0.1:8086.evil.example/wp-content/uploads/test.png', 'http://127.0.0.1:8086@evil.example/wp-content/uploads/test.png', 'http://user:pw@127.0.0.1:8086/wp-content/uploads/test.png', 'http://2130706433:8086/wp-content/uploads/test.png', 'http://127.1:8086/wp-content/uploads/test.png', 'http://127.0.0.1:8086/wp-admin/test.png', '//127.0.0.1:8086/wp-content/uploads/test.png', '/wp-content/uploads/test.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)'])('recusa origem, porta ou caminho diferente %s', value => {
    expect(validateSourceImageUrl(value, a).ok).toBe(false);
  });
  it.each([null, undefined, 42, {}, '', 'x'.repeat(513)])('recusa entrada inválida ou longa', value => {
    expect(validateSourceImageUrl(value, a).ok).toBe(false);
  });
  it.each(['http://localhost:8086', 'http://127.0.0.1:8088', 'https://127.0.0.1:8086', null, undefined, {}])('não aceita origem do remetente fora dos laboratórios %s', origin => {
    expect(validateSourceImageUrl(`${a}/wp-content/uploads/test.png`, origin)).toEqual({ ok: false, code: 'origin' });
  });
});
