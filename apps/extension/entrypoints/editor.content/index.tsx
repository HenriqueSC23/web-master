import { MEDIA_TRANSPORT_ENABLED } from '../../src/media/feature';
import { createMediaClient } from '../../src/media/client';
import { GLOBALS_CAPTURE_ENABLED } from '../../src/globals/feature';
import { createGlobalsCaptureClient } from '../../src/globals/client';
import { createRoot, type Root } from 'react-dom/client';
import { createBridgeClient } from '../../src/bridge-client';
import { EDITOR_MATCHES, checkEditorPage } from '../../src/editor-page';
import { createNativeClient } from '../../src/native/client';
import { createPanelController } from '../../src/panel-controller';
import { handleRuntimeMessage } from '../../src/runtime-messages';
import { Panel } from '../../src/panel/Panel';
import '../../src/panel/panel.css';

export default defineContentScript({
  matches: [...EDITOR_MATCHES],
  runAt: 'document_idle',
  allFrames: false,
  cssInjectionMode: 'ui',
  noScriptStartedPostMessage: true,
  async main(ctx) {
    const page = checkEditorPage(window.location.href, window.top === window);
    if (!page.ok) return;

    const bridge = createBridgeClient(window);
    // Canal privilegiado separado da ponte postMessage: só runtime.sendMessage ao worker.
    const native = createNativeClient({
      postId: page.postId,
      send: message => browser.runtime.sendMessage(message),
      // Chamado somente de dentro do clique confiável em "Copiar captura", sem await anterior.
      // Sem permissão clipboardWrite: usa a ativação do próprio gesto no documento focado.
      writeClipboard: text => navigator.clipboard.writeText(text),
      pageOrigin: window.location.origin,
    });
    const media = createMediaClient({postId:page.postId,send:message=>browser.runtime.sendMessage(message)});
    // Somente leitura; sem gate, nenhum cliente nem seção.
    const globals = GLOBALS_CAPTURE_ENABLED
      ? createGlobalsCaptureClient({ postId: page.postId, pageOrigin: window.location.origin, send: message => browser.runtime.sendMessage(message) })
      : undefined;
    const ui = await createShadowRootUi<Root>(ctx, {
      name: 'webmaster-panel',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      // Impede que atalhos de teclado digitados no painel cheguem ao editor.
      isolateEvents: true,
      onMount(container) {
        const root = createRoot(container);
        root.render(
          <Panel
            postId={page.postId}
            onClose={() => controller.close()}
            diagnose={() => bridge.request('diagnose-environment')}
            native={native}
            media={MEDIA_TRANSPORT_ENABLED ? media : undefined}
            globals={globals}
          />,
        );
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });

    const controller = createPanelController({
      doc: document,
      getHost: () => ui.shadowHost,
      mount: () => ui.mount(),
      unmount: () => ui.remove(),
    });

    const listener = (message: unknown, sender: Browser.runtime.MessageSender) =>
      Promise.resolve(
        handleRuntimeMessage(message, sender, { extensionId: browser.runtime.id, toggle: controller.toggle }),
      );
    browser.runtime.onMessage.addListener(listener);

    ctx.onInvalidated(() => {
      controller.dispose();
      bridge.dispose();
      native.dispose();
      media.dispose();
      globals?.dispose();
      browser.runtime.onMessage.removeListener(listener);
    });

    // WXT 0.21.5 verifica runtime.id apenas ao consultar ctx.isValid. Sem uma
    // utilidade monitorada, desativar/remover a extensão deixava a UI montada.
    // O wrapper verifica o contexto e cancela este timer ao invalidar; sem rede.
    ctx.setInterval(() => {}, 1000);
  },
});
