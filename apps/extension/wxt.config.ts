import { defineConfig } from 'wxt';

// Manifest mínimo: sem permissions, sem host_permissions além dos matches dos content scripts,
// sem cookies/debugger/<all_urls>. Somente localhost/127.0.0.1 (ver src/editor-page.ts).
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: {
    name: 'WebMaster (PoC local)',
    description: 'PoC local: painel neutro no editor Elementor de laboratório. Sem rede, login ou lógica remota.',
    // world: 'MAIN' em content_scripts declarados exige Chromium 111+.
    minimum_chrome_version: '111',
    permissions: [],
    action: {
      default_title: 'WebMaster: abrir/fechar painel (somente editor Elementor local)',
    },
  },
});
