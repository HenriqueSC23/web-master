# Checkpoint — frente Extensão e Elementor

Atualizado: 2026-12-01, America/Sao_Paulo. Executor: Claude Code (assinatura existente), worktree `C:\Users\henri\.codex\worktrees\3829\web-master`, branch `feat/poc-extension`, base `e0ed08b`. Escrita limitada a `apps/extension/**`.

## Estado

**Base WXT/MV3 local implementada e testada em unidade. Não foi carregada em Chrome/Edge nem executada em um editor Elementor real.** Nenhum caso T01–T19 da PoC passou por execução; os testes abaixo cobrem lógica pura e DOM simulado (happy-dom), que não certificam o editor. F1 não está concluída.

O que existe:

| Peça | Arquivo | Papel |
| --- | --- | --- |
| Predicado do editor | `src/editor-page.ts` | `EDITOR_MATCHES` (manifest) e `checkEditorPage` (runtime, falha fechada com motivo) |
| Protocolo fechado | `src/protocol.ts`, `src/runtime-constants.ts` | Schemas Zod estritos da ponte e da mensagem runtime |
| Cliente da ponte (isolado) | `src/bridge-client.ts` | Correlação por id aleatório, timeout 1,5 s, máximo 2 pendentes, resposta única, contadores de rejeição, `dispose` |
| Host da ponte (MAIN) | `src/bridge-host.ts` | Só `diagnose-environment`; ignora inválidos sem eco; limite 10 req/s; valida a própria saída |
| Observação | `src/diagnose.ts` | `typeof` de lista fixa de caminhos e strings de versão restritas; não chama funções da página |
| Ciclo de vida | `src/panel-controller.ts` | Instância única, abrir/fechar idempotentes, restauração de foco, `dispose` definitivo |
| Mensagem runtime | `src/runtime-messages.ts` | Aceita `toggle-panel` só do worker desta extensão (sem `sender.tab`) |
| Painel | `src/panel/Panel.tsx`, `panel.css` | UI neutra em Shadow DOM; foco ao abrir, Escape/Fechar, estados honestos |
| Entrypoints | `entrypoints/background.ts`, `editor.content/index.tsx`, `editor-bridge.content.ts` | Worker, content script isolado, script MAIN |
| Gate de manifest | `scripts/check-manifest.mjs` | Executado no `build`; falha se permissões/hosts/frames forem ampliados |

### Fronteiras

- **Service worker:** função privilegiada concreta e única é tratar o clique na ação (sem popup) e enviar `toggle-panel` ao `frameId: 0` da aba. Sem permissões, rede, storage ou injeção dinâmica. Fora do editor local não existe receptor e o envio falha em silêncio (o botão não faz nada; o título da ação explica o escopo).
- **Content script isolado:** valida o predicado, cria o Shadow DOM (`createShadowRootUi`, `isolateEvents: true` para teclas não chegarem aos atalhos do editor), mantém o cliente da ponte e o controlador; `ctx.onInvalidated` remove listener, fecha o painel e encerra pendências.
- **MAIN:** necessário porque `elementor`, `$e` etc. só existem no mundo da página. Não usa API da extensão nem segredos; responde a um comando fixo.
- **Confiança:** `window.postMessage` é visível e forjável pela página. Origem/`source`/schema descartam outros frames e mensagens malformadas; o id de correlação **não autentica** a página. A tabela é rotulada "Observado na página (não verificado)". Shadow DOM não é cofre.

### Diagnóstico ≠ compatibilidade

Caminhos observados: `elementor`, `elementorCommon`, `$e`, `elementorPro`, `ElementorConfig`, `$e.run`, `elementorCommon.storage`, e versões em `ElementorConfig.version`, `elementor.config.version`, `elementorPro.config.version`. São **candidatos a investigar no laboratório**, escolhidos sem confirmação em uma instalação; não são contrato público. Presença de `elementorPro` não distingue Pro oficial de PRO Elements; nenhum provider é inferido. Atomic/experimentos não são observados (nomes não confirmados).

Inserir e capturar aparecem como **indisponíveis**, com motivo, sem botão. Não há fixture Elementor, escrita em `_elementor_data`, manipulação de DOM do canvas, HTML gigante ou clipboard.

### Manifest gerado (`.output/chrome-mv3/manifest.json`)

`permissions: []`, sem `host_permissions`, `cookies`, `debugger`, `<all_urls>`, `externally_connectable` ou CSP customizada. `minimum_chrome_version: 111` (MAIN declarado). Dois content scripts com `all_frames: false` e matches `http(s)://localhost|127.0.0.1/*wp-admin/post.php*` (qualquer porta; o predicado exige `post.php?post=<id>&action=elementor`, recusa `elementor-preview`, credenciais, frames internos). O WXT expõe `content-scripts/editor.css` como web-accessible com `use_dynamic_url` só para hosts locais, porque `cssInjectionMode: 'ui'` busca o CSS; o gate aceita apenas CSS local.

### `@webmaster/contracts`

Não consumido: os schemas existentes descrevem pacote de componente e ambiente/provider. Esta unidade não lê pacotes e não pode afirmar provider; usar `environmentSchema` produziria declaração sem evidência. Consumir quando houver leitura de fixture ou decisão de capacidade real. Protocolo da ponte ficou local à extensão; a coordenação decide se promove a contratos.

## Dependências (verificadas no registry em 2026-12-01 com `pnpm view` e instaladas)

`wxt 0.21.5` (peer vite ^6.3.4‖^7‖^8), `@wxt-dev/module-react 1.2.2` (plugin-react ^4.4.1‖^5‖^6), `react`/`react-dom 19.3.1`, `zod 4.6.7`, `typescript 7.0.2`, `vitest 5.1.2` (peer vite ^6.4‖^7‖^8), `vite 8.4.0` (peer exigido por WXT/Vitest; não estava na lista da coordenação), `happy-dom 21.0.4`, `@types/react 19.3.3`, `@types/react-dom 19.3.0`, `@types/node 24.19.4` (linha Node 24). Todas fixadas sem faixa. Zod usa `z.config({ jitless: true })` para não depender de `new Function`.

**Lockfile:** instalação com `--ignore-scripts --lockfile=false`; `pnpm-lock.yaml` intacto no commit. Atenção: `pnpm --filter … <script>` no pnpm 12 reinstalou e reescreveu o lockfile (verificação automática de dependências antes de rodar). Foi revertido com `git checkout -- pnpm-lock.yaml`. Usar `--config.verify-deps-before-run=false` até a coordenação consolidar o lockfile.

## Comandos executados e resultados

Com `PNPM="node C:/Users/henri/.codex/worktrees/wm-integration-fase-1/web-master/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs"` na raiz do worktree:

| Comando | Resultado |
| --- | --- |
| `$PNPM install --ignore-scripts --lockfile=false` | OK, 159 pacotes |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension test` | exit 0; 7 arquivos, **82 testes** aprovados |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension typecheck` | exit 0 (`wxt prepare` + `tsc` 7.0.2) |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension build` | exit 0; Vite 8.4.0; worker 670 B, MAIN 85,8 kB, isolado 320 kB, CSS 1,9 kB; `check-manifest: OK` |
| Mutação temporária: remover checagem de host e de origem/source | 6 testes falharam como esperado; fontes restauradas e 82/82 novamente |
| Manifest adulterado (`cookies`, `all_frames: true`, `<all_urls>`) | gate exit 1 com os quatro erros; rebuild limpo voltou a OK |

Cobertura dos testes: predicado (3 aceites, 24 recusas), padrões do manifest, schemas (comando desconhecido, executor genérico, campos extras, versão, id, versão com HTML), ponte cliente/host (correlação, origem explícita, timeout, resposta atrasada/duplicada/forjada de outra origem/frame, malformada, eco da própria requisição, limite de pendentes, dispose, origem opaca, rate limit, erro fechado), observação (getter hostil, sem chamar funções), mensagens runtime (remetente/tab/payload), controlador (instância única, foco, dispose) e painel (foco inicial, Escape, estados, ausência de inserir/capturar).

Fontes consultadas em 2026-12-01: [Chrome — match patterns](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns) (porta curinga por padrão em `http://localhost/*`); [WXT — content scripts](https://wxt.dev/guide/essentials/content-scripts.html) (v0.21.5, `world: 'MAIN'` só Chromium MV3 sem API da extensão) e tipos instalados de `createShadowRootUi`.

## Limitações

- Não carregado em Chrome/Edge; não testado contra WordPress/Elementor (laboratório Docker inexistente). T01/T02/T15/T16/T18 continuam **não executados — bloqueados**.
- Foco: painel não-modal sem armadilha de Tab; Escape só fecha com foco dentro do painel. Contraste/teclado/reduced motion (sem animações) não auditados em navegador.
- `isolateEvents` cobre só teclado; posição fixa pode cobrir controles do editor em larguras pequenas — verificar no laboratório.
- Página hostil pode forjar a observação ou impedir a resposta (timeout). Esperado e exibido.

## Próxima unidade

1. Com laboratório Free e Free + PRO Elements: carregar `.output/chrome-mv3` em Chrome e Edge, executar T01/T02 (inclui preview iframe, outras páginas wp-admin, recarga da extensão) e registrar versões exatas e a observação real.
2. Confirmar na instalação quais caminhos/versões existem; ajustar a lista fechada com evidência (commit/versão) e investigar a sinalização Atomic.
3. Só então investigar mecanismo nativo de clipboard/inserção com fixture exportada do próprio editor; consumir `@webmaster/contracts` nesse ponto.
4. Coordenação: consolidar lockfile com as dependências acima e decidir se o protocolo da ponte migra para contratos.
