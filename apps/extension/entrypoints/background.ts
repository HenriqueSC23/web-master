import { MEDIA_TRANSPORT_ENABLED } from '../src/media/feature';
import { createMediaService } from '../src/media/service';
import { MEDIA_CHANNEL } from '../src/media/protocol';
import { TOGGLE_PANEL_MESSAGE } from '../src/runtime-constants';
import { NATIVE_FIXTURES } from '../src/native/fixtures';
import { NATIVE_CHANNEL, toWire } from '../src/native/protocol';
import { createNativeService } from '../src/native/service';
import { GLOBALS_CAPTURE_ENABLED, isGlobalsMessage, routeGlobalsCapture } from '../src/globals/feature';
import { createGlobalsService } from '../src/globals/service';

/**
 * Funções privilegiadas concretas:
 * 1. Clique na ação (sem popup) → `toggle-panel` somente ao frame de topo da aba.
 * 2. Canal nativo: pedidos fechados do content script isolado (inspecionar destino, inserir
 *    fixture/captura sanitizada, capturar seleção). O remetente é validado (extensão, aba, frame 0,
 *    documentId, origem/URL exatas do editor de laboratório, posts protegidos) e a execução usa
 *    `scripting.executeScript` no mundo MAIN com função empacotada e alvo `documentIds`.
 * O canal nativo original não usa rede própria; mídia baixa apenas PNGs públicos validados nas origens locais, com credentials:omit/redirect:error. Não lê storage/cookies. Comandos nativos podem usar a sessão WordPress na própria página; sem código remoto ou executor genérico.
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

  const media = createMediaService({extensionId:browser.runtime.id,executeInMain:({tabId,documentId,func,args})=>browser.scripting.executeScript({target:{tabId,documentIds:[documentId]},world:'MAIN',func,args})});
  // Captura de globals somente leitura atrás do gate; `import` é recusado pelo roteador sempre.
  const globals = GLOBALS_CAPTURE_ENABLED
    ? createGlobalsService({ extensionId: browser.runtime.id, executeInMain: ({ tabId, documentId, func, args }) =>
      browser.scripting.executeScript({ target: { tabId, documentIds: [documentId] }, world: 'MAIN', func, args }) })
    : null;
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (isGlobalsMessage(message)) {
      routeGlobalsCapture(message, sender, { enabled: GLOBALS_CAPTURE_ENABLED, service: globals }).then(sendResponse, () => sendResponse({ ok: false, type: 'failure', code: 'exception' }));
      return true;
    }
    if(MEDIA_TRANSPORT_ENABLED&&typeof message==='object'&&message!==null&&(message as {channel?:unknown}).channel===MEDIA_CHANNEL){media.handle(message,sender).then(sendResponse,()=>sendResponse({ok:false,code:'uncertain'}));return true;}
    if (typeof message !== 'object' || message === null || (message as { channel?: unknown }).channel !== NATIVE_CHANNEL) return false;
    native.handle(message, sender).then(reply => sendResponse(toWire(reply)), () => sendResponse(toWire({ ok: false, code: 'exception' })));
    return true;
  });
});
