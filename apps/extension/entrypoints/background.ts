import { TOGGLE_PANEL_MESSAGE } from '../src/runtime-constants';
import { NATIVE_FIXTURES } from '../src/native/fixtures';
import { NATIVE_CHANNEL, toWire } from '../src/native/protocol';
import { createNativeService } from '../src/native/service';

/**
 * Funções privilegiadas concretas:
 * 1. Clique na ação (sem popup) → `toggle-panel` somente ao frame de topo da aba.
 * 2. Canal nativo: pedidos fechados do content script isolado (inspecionar destino, inserir
 *    fixture/captura sanitizada, capturar seleção). O remetente é validado (extensão, aba, frame 0,
 *    documentId, origem/URL exatas do editor de laboratório, posts protegidos) e a execução usa
 *    `scripting.executeScript` no mundo MAIN com função empacotada e alvo `documentIds`.
 * O worker não faz requisições de rede nem lê storage/cookies. Comandos nativos podem usar a sessão WordPress na própria página; sem código remoto ou executor genérico.
 */
export default defineBackground(() => {
  browser.action.onClicked.addListener(tab => {
    if (tab.id === undefined) return;
    browser.tabs.sendMessage(tab.id, TOGGLE_PANEL_MESSAGE, { frameId: 0 }).catch(() => {
      // Sem receptor: página fora do predicado do editor local.
    });
  });

  const native = createNativeService({
    extensionId: browser.runtime.id,
    fixtures: NATIVE_FIXTURES,
    executeInMain: ({ tabId, documentId, func, args }) =>
      browser.scripting.executeScript({ target: { tabId, documentIds: [documentId] }, world: 'MAIN', func, args }),
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (typeof message !== 'object' || message === null || (message as { channel?: unknown }).channel !== NATIVE_CHANNEL) return false;
    native.handle(message, sender).then(reply => sendResponse(toWire(reply)), () => sendResponse(toWire({ ok: false, code: 'exception' })));
    return true;
  });
});
