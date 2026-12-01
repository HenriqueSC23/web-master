import { TOGGLE_PANEL_MESSAGE } from '../src/runtime-constants';

/**
 * Função privilegiada concreta: receber o clique na ação da extensão (sem popup) e repassar
 * `toggle-panel` somente ao frame de topo da aba. Sem permissões, rede, storage ou injeção
 * dinâmica. Fora do editor local não existe content script e o envio falha em silêncio.
 */
export default defineBackground(() => {
  browser.action.onClicked.addListener(tab => {
    if (tab.id === undefined) return;
    browser.tabs.sendMessage(tab.id, TOGGLE_PANEL_MESSAGE, { frameId: 0 }).catch(() => {
      // Sem receptor: página fora do predicado do editor local.
    });
  });
});
