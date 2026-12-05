// Somente testes: bundle Atomic+globals válido e serviço real com MAIN falso. Não certifica WordPress.
import { vi } from 'vitest';
import f01 from '../native/fixtures/f01.json';
import { GLOBALS_CHANNEL } from '../globals/protocol';
import { createGlobalsService } from '../globals/service';

export const EXT = 'webmaster-test-extension';
export const DOC = 'DOCUMENTA0000001';
export const CLASS_ID = 'g-123abcd';
export const VARIABLE_ID = 'e-gv-123abcd';

export function testBundle(): { tree: any; globals: any } {
  const tree: any = structuredClone(f01);
  tree.settings.classes.value.push(CLASS_ID);
  return {
    tree,
    globals: {
      global_classes: {
        items: { [CLASS_ID]: { id: CLASS_ID, label: 'wm-card', type: 'class', variants: [{ meta: { breakpoint: 'desktop', state: null }, props: { color: { $$type: 'global-color-variable', value: VARIABLE_ID } }, custom_css: null }] } },
        order: [CLASS_ID],
      },
      global_variables: { data: { [VARIABLE_ID]: { label: 'wm-blue', type: 'global-color-variable', value: '#123456', order: 0 } }, watermark: 0, version: 1 },
    },
  };
}

export const sender = (origin = 'http://127.0.0.1:8086', postId = 66) => ({
  id: EXT, tab: { id: 1 }, frameId: 0, documentId: DOC, origin, url: `${origin}/wp-admin/post.php?post=${postId}&action=elementor`,
});

export const message = (postId: number, action: unknown = { type: 'capture' }) => ({
  channel: GLOBALS_CHANNEL, v: 1, requestId: 'r'.repeat(16), postId, action,
});

/** Serviço REAL com MAIN falso devolvendo a saída da função de captura. */
export function realService(bundle = testBundle()) {
  const executeInMain = vi.fn(async ({ documentId, args }: { documentId: string; args: any[] }) => [
    { frameId: 0, documentId, result: { ok: true, documentId: args[0].postId, sourceId: bundle.tree.id, bundleJson: JSON.stringify(bundle), sourceWatermark: 3 } },
  ]);
  return { service: createGlobalsService({ extensionId: EXT, executeInMain: executeInMain as any }), executeInMain };
}
