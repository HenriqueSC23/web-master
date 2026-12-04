import { installBridgeHost } from '../src/bridge-host';
import { collectObservation } from '../src/diagnose';
import { EDITOR_MATCHES, checkEditorPage } from '../src/editor-page';

/**
 * Ponte MAIN: necessária porque os globals do editor só existem no mundo da página.
 * Não usa APIs da extensão, não chama funções do editor e só responde ao comando fechado.
 * O predicado (origem de laboratório, caminho, top frame) roda antes de instalar o listener.
 * Sem ContentScriptContext no MAIN (WXT 0.21.5): o disposer não tem gancho de invalidação
 * suportado; ver bridge-host.ts.
 */
export default defineContentScript({
  matches: [...EDITOR_MATCHES],
  world: 'MAIN',
  runAt: 'document_idle',
  allFrames: false,
  main() {
    if (!checkEditorPage(window.location.href, window.top === window).ok) return;
    installBridgeHost(window, { 'diagnose-environment': () => collectObservation(window) });
  },
});
