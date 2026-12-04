import { describe, it, expect } from 'vitest';
import { mediaSender } from './sender';
const sender = { id: 'extension', tab: { id: 1 }, frameId: 0, documentId: 'abcd1234', origin: 'http://127.0.0.1:8086', url: 'http://127.0.0.1:8086/wp-admin/post.php?post=52&action=elementor' };
describe('media sender capability', () => {
  it('binds own extension, frame, document, exact lab origin and owned post', () => { expect(mediaSender(sender, 'extension')).toMatchObject({ postId: 52 }); });
  it.each([{ id: 'other' }, { frameId: 1 }, { tab: { id: -1 } }, { documentId: '' }, { origin: 'http://localhost:8086' },
    { url: sender.url.replace('post=52', 'post=9') }, { url: sender.url + '&x=1' }, { url: sender.url + '#x' },
    { url: sender.url.replace('/wp-admin/', '/other/wp-admin/') }, { url: sender.url.replace('post=52', 'post=%35%32') }])('refuses boundary mismatch %j', patch => { expect(mediaSender({ ...sender, ...patch }, 'extension')).toBe(null); });
});
