import { defineConfig } from 'wxt';
import { LAB_ORIGINS } from './src/editor-page';

// Manifest mínimo. Única permissão: `scripting`, para executar no mundo MAIN funções empacotadas e
// fechadas (inspecionar destino, inserir, capturar) somente após gesto real no painel.
// host_permissions exatas = origens dos laboratórios (src/editor-page.ts). Sem cookies, debugger,
// storage, tabs, activeTab, <all_urls>, externally_connectable ou CSP customizada.
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: {
    name: 'WebMaster (PoC local)',
    description: 'PoC local: painel no editor Elementor de laboratório; insere/captura por clique, sem rede, login ou lógica remota.',
    // world: 'MAIN' em content_scripts declarados exige Chromium 111+; documentIds, 106+.
    minimum_chrome_version: '111',
    permissions: ['scripting'],
    host_permissions: LAB_ORIGINS.map(origin => `${origin}/*`),
    action: {
      default_title: 'WebMaster: abrir/fechar painel (somente editor Elementor local)',
    },
  },
});
