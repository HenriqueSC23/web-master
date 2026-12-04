# Checkpoint — frente Extensão e Elementor

## Fechamento clipboard — 2026-12-04

352 testes da extensão e matriz final4/4; [método/limites](CLIPBOARD.md). Redo nativo de duas colagens colide estilos, também no controle. Assistido preservou estilos após duas colagens/undo/redo. Claude atingiu o limite; coordenação concluiu sob exceção autorizada. F1 aberta.


## Copiar/colar entre sites (T03) — 2026-12-03

Claude Code (assinatura, sem API paga/overage) em `feat/poc-extension`, base `2888b43`. Preflight QA e `clipboard-lab-ready.json` lidos antes de qualquer mutação. Mecanismo: o painel copia a captura sanitizada como envelope nativo (`type:'elementor'`, `siteurl` REST real e exata da origem) por `writeText` no clique, sem permissão nova. O destino cola pelo diálogo nativo **Paste from other site**, com `import_from_json` nativo, e o painel confere em modo só leitura (linha de base no content script, impressão normalizada). A colagem assistida, com campo de `paste` confiável e `document/elements/paste`, ficou como alternativa separada e não aprova T03.

341 testes, typecheck e build/gate aprovados. Matriz real 4/4, Chrome/Edge × A9→B59/B59→A9, build `44dadb732f5e2048810dcc0205095fe61cdb6625f59571ff5b7a85863545dee7`. Clipboard do navegador headless isolado; sequência do clipboard do Windows inalterada. Smoke de painel 4/4 após atualizar a travessia de Tab. Achado: o redo de duas colagens do mesmo clipboard colide IDs de estilo locais, reproduzido também com o Copy nativo do Elementor. Fica registrado como limite, sem correção. [Mecanismo, teste manual e limites](CLIPBOARD.md); [evidência](evidence/clipboard-2026-12-03.json). Páginas salvas: B59 (9 raízes) e A9 (6). Protegidas e outras páginas-piloto não foram escritas. F1 continua aberta.

## Inserção e captura nativa — 2026-12-03

Claude retomou em `feat/poc-extension`, após merge da integração `d88b014`. Criou a fixture Atomic nativa sintética F01 e o canal ISOLADO → worker → MAIN empacotado para inserção e captura temporária. Ao atingir 100% da janela de cinco horas, deixou o checkpoint local `0378b83`; a coordenação concluiu as correções de QA/guardas sob a exceção autorizada, sem API paga/overage.

285 testes da extensão, typecheck/build e matriz real Chrome/Edge × Free/PRO Elements aprovados na frente. Build final `450822f753eb57be087775987cd95b519372b2764e69743f70d2af8ea5c4e562`. Quatro recursos protegidos preservados. [Método, teste manual e limites](NATIVE_INSERTION.md); [evidência sanitizada](evidence/native-insertion-2026-12-03.json). A regressão integrada será registrada em PROJECT_STATUS/POC_TEST_REPORT pela coordenação.

Só páginas próprias explicitamente autorizadas; hero25 protegida. Captura permanece só na aba. Clipboard, imagens/fontes, globals/variáveis e Pro oficial pendentes. A F1 continua aberta; nenhum avanço de fase. As seções abaixo preservam os lotes anteriores.

## HERO responsiva e revisão Q10/Q11 — 2026-12-02

Executor Claude Code, sobre `97ecfaf`. A página 25 do laboratório B recebeu variantes nativas tablet/mobile e reestruturação semântica com o helper [atomic-responsive-layout.mjs](scripts/atomic-responsive-layout.mjs). Uma segunda revisão acrescentou o piso de legibilidade de 12 px em 1025–1439, com o cabeçalho em flex nativo e tamanhos `custom` estritos `max(px, vw)`. Cada revisão foi salva pelo Publish nativo e reaberta. Render anônimo em 1920/1440/1280/1025/1024/768/767/390: 7/7 controles visíveis, alcançáveis e com foco por Tab rotulado; sem corte, overflow ou sobreposição; menor texto de 12 px. Kit e breakpoints globais não foram alterados.

Q10/Q11 resolvidos em [bridge-atomic-layers.mjs](scripts/bridge-atomic-layers.mjs): validação finita e com limites dos estilos emitidos, `fontWeight` estrito e perdas por nó declaradas não exaustivas. Também foram corrigidas pinturas visíveis/opacidade, a origem do fundo, as quebras de linha e os avisos de mídia/fonte. O modelo da página 25 é reproduzido pelo builder de `8b56e76` e pelo atual, então não foi reconstruído por causa dessas correções. JSON públicos corrigidos (licença, histórico, Tab rotulado, Google Fonts bloqueado). Suíte com 177 testes aprovados.

Limites: composição desktop aproximada (o 1920 igual ao render anterior, não ao Figma) e revisão visual pendente. Tablet/mobile são adaptações. T05 e T11 continuam parciais: só a edição de texto do CTA foi provada, sem gap, tipografia ou undo da inserção. Faltam ações dos botões, alt text e contraste, Edge/Free/Pro oficial e transporte. Detalhes em [ASSISTED_HERO.md](ASSISTED_HERO.md#responsividade-e-t05--2026-12-02) e na [evidência responsiva](evidence/responsive-hero-2026-12-02.json).

## Fontes — atualização posterior de 2026-12-01

O responsável confirmou possuir licença e autorizou manter as fontes na biblioteca. Neue Machina 400/800 foram registradas na biblioteca nativa do laboratório B (`elementor_font` 32), com WOFF2 servidos pelo próprio WordPress. Prova anônima, extensão removida e origens externas bloqueadas: ambos os pesos `loaded`, fontes efetivamente usadas com `isCustomFont=true` e bytes servidos iguais aos preparados. Binários, registros operacionais e procedência somente em `.local/hero/fonts/`, ignorado; sem arquivos de fonte no Git.

Método e comandos em [ASSISTED_HERO.md](ASSISTED_HERO.md#fontes-licenciadas-na-biblioteca-b); [evidência das fontes](evidence/local-font-library-2026-12-01.json). A pendência de fontes no laboratório B está resolvida neste recorte. O frontend ainda tenta `fonts.googleapis.com`; no teste a tentativa foi bloqueada e os pesos locais carregaram sem ela, sem dependência operacional observada; responsividade, ações, transporte para outro site, clipboard/botão e matriz completa continuam pendentes. As referências a fontes ainda ausentes nas unidades abaixo são históricas.

## HERO nativa assistida — unidade posterior de 2026-12-01

No laboratório B, uma HERO de frame real foi montada com 33 elementos Atomic, dez attachments locais, salva pela UI nativa e reaberta. Página final: `http://127.0.0.1:8087/?page_id=25`. O frontend foi capturado sem login/extensão e com origens externas bloqueadas. Escrita limitada a `apps/extension/**`; só o laboratório B recebeu mutações autorizadas. Figma foi lido pelo Bridge pela coordenação; nenhum original alterado.

Resultado e comandos: [ASSISTED_HERO.md](ASSISTED_HERO.md); [evidência sanitizada](evidence/assisted-native-hero-2026-12-01.json). Pacote, scripts operacionais, mapas de mídia, dados do design e screenshot real estão somente em `.local/hero/` ignorado. O Git contém helper genérico e oito testes, sem imagens/fontes ou conteúdo do design.

Limites: paste retornou false; foi usado `document/elements/import` assistido, não um botão da extensão. Fontes sem binários licenciados/portabilidade; botões sem destinos; conteúdo cortado em larguras menores; fidelidade não aprovada. T05 completo, undo/redo e matriz Free/Edge da HERO pendentes. A coordenação registra essas evidências/bloqueios em PROJECT_STATUS/POC_TEST_REPORT. F1 continua aberta. As seções abaixo preservam o histórico anterior do painel.

## Estado atual — retomada Codex em 2026-12-01

Branch `feat/poc-extension`, base `28caa28`, mesmo worktree. A exceção de quota autorizada em `9793d66` permitiu concluir esta unidade enquanto Claude estava indisponível; sem reset, créditos, overage ou API paga. Escrita somente em `apps/extension/**`.

**Painel real validado em Chrome 158.0.8127.89 e Edge 158.0.4370.45, nos sites A (Free 4.4.2) e B (Free + PRO Elements 4.4.2).** Smoke final: 4/4 combinações, com entrada real CDP em perfis isolados. Corrigidos cleanup ao desinstalar a extensão (consulta de validade WXT a cada segundo, sem rede) e restauração de foco dentro de outro Shadow DOM aberto (cadeia limitada e proteção contra ciclos). F1 permanece incompleta; nenhuma operação nativa de escrita foi habilitada.

- Resultado, comandos exatos, falhas intermediárias e limites: [NATIVE_PANEL.md](NATIVE_PANEL.md).
- Matriz versionada sanitizada: [evidence/native-panel-2026-12-01.json](evidence/native-panel-2026-12-01.json).
- Verificação reproduzível sem dependência nova: `scripts/native-panel-smoke.mjs --secrets-dir <diretório local dos segredos do laboratório>`.
- 150/150 testes unitários, typecheck, build/gate de manifest, `node --check` e `git diff --check` aprovados. Perfis, screenshots e resultados brutos somente em `test-results/` ignorado.
- Modelo real vazio inalterado pelo hash antes/depois das ações. Sem edição/publicação de documento, login comercial, dados enviados a IA, instalação de addon, push ou merge.

Próxima ação da coordenação: revisar/integrar o commit e incorporar esta evidência em PROJECT_STATUS/POC_TEST_REPORT. Continuam pendentes clipboard/inserção/captura, globals/mídia, salvar/reabrir, undo/redo, independência e frame Figma real. O achado de foco em Shadow DOM foi validado em unidade; a matriz nativa usa o campo de busca do editor no DOM principal. O listener MAIN sem privilégios continua até a página recarregar após remover a extensão.

## Registro anterior — histórico

O restante deste arquivo preserva o checkpoint Claude anterior à verificação acima. As frases “não carregada em navegador”, contagens de testes e bloqueios de laboratório abaixo descrevem aquela entrega histórica, não o estado atual.

Atualizado: 2026-12-01, America/Sao_Paulo. Executor: Claude Code (assinatura existente), worktree `C:\Users\henri\.codex\worktrees\3829\web-master`, branch `feat/poc-extension`. Unidade 1: `877d04d` (base `e0ed08b`). Unidade 2 (este ajuste): base `b9e7698`, que inclui integration/fase-1 com contratos `b6cdf29`. Escrita limitada a `apps/extension/**`.

## Estado

**Base WXT/MV3 local implementada e testada em unidade, restrita às origens de laboratório e com limite de payload. Não foi carregada em Chrome/Edge nem executada em um editor Elementor real.** Nenhum caso T01–T19 da PoC passou por execução; os testes abaixo cobrem lógica pura e DOM simulado (happy-dom), que não certificam o editor. F1 não está concluída.

O que existe:

| Peça | Arquivo | Papel |
| --- | --- | --- |
| Predicado do editor | `src/editor-page.ts` | `LAB_ORIGINS`, `EDITOR_MATCHES` (manifest) e `checkEditorPage` (runtime, falha fechada com motivo) |
| Limite de mensagens | `src/protocol.ts` (`MESSAGE_LIMITS`, `isWithinMessageLimits`) | `assertBoundedJsonValue` de `@webmaster/contracts` antes de todo schema |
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

### Origem de laboratório (unidade 2)

Origens exatas aceitas: **`http://127.0.0.1:8086`, `http://127.0.0.1:8087`, `http://localhost:8086`, `http://localhost:8087`** — as que a frente de laboratório está preparando. A máquina tem WordPress de outros projetos; porta padrão, qualquer outra porta, https e outros hosts são recusados (`reason: 'origin'`), mesmo com caminho de editor válido.

- Manifest: os match patterns usam porta explícita (Chrome trata porta como curinga só quando omitida), apenas http. WXT derivou os mesmos quatro para `web_accessible_resources` do CSS.
- Runtime: `checkEditorPage` compara `URL.origin` normalizado com a lista e mantém as checagens anteriores (credenciais, `post.php`, `action=elementor`, `post` único, sem `elementor-preview`, frame de topo). É a fronteira completa caso o match seja mais amplo. Ambos os scripts o executam antes de qualquer efeito: o isolado antes de criar UI/cliente/listener; o MAIN antes de instalar o listener.
- Clique no ícone continua sendo a única ação que abre o painel.
- Gate (`scripts/check-manifest.mjs`) exige exatamente essas quatro origens nos dois content scripts e no CSS exposto.

### Limite de payload (unidade 2)

`MESSAGE_LIMITS = { maxBytes: 8192, maxNodes: 128, maxDepth: 8 }`, passado a `assertBoundedJsonValue` (contratos `b6cdf29`, consumidos via `workspace:*`). A maior mensagem legítima (resposta de observação) tem ~26 valores, profundidade 4 e < 1 KiB. Ordem em cada consumidor:

- Host MAIN: mesma janela/origem → canal + `kind: request` → **limite** → schema → rate limit → handler. Falha: silêncio, sem eco.
- Cliente isolado: mesma janela/origem → canal → **limite** → schema → correlação. Falha: descarta e incrementa contador local `rejected`; nada volta à página.
- Runtime: remetente (id da extensão, sem `tab`) → **limite** → schema → toggle. Falha: `{ ok: false, reason: 'rejected' }` genérico.

O limite recusa também valores que o Zod aceitaria (objeto com protótipo customizado, propriedade getter — sem invocá-la), além de não-JSON, ciclos, `__proto__`, surrogates isolados. Correlação e rate limit não substituem o limite. Strings longas e campos extras dentro do limite continuam recusados pelo schema estrito. Respostas aceitas seguem não confiáveis e não certificam capacidade.

### Invalidação do script MAIN

Verificado no código instalado do WXT 0.21.5 (`dist/virtual/content-script-main-world-entrypoint.mjs` e tipo `MainWorldContentScriptDefinition.main(): any`): o MAIN é chamado **sem ContentScriptContext**; não há `onInvalidated` suportado nesse mundo (o contexto depende da API da extensão, ausente no MAIN). Portanto o disposer de `installBridgeHost` é usado só nos testes e **não está ligado à invalidação**. Limitação aceita: após recarregar/desativar a extensão, o listener fica até a página recarregar, responde apenas ao comando fechado e não há cliente para consumir. Se a extensão for recarregada sem recarregar a aba, o Chrome não reinjeta scripts declarados; se duas instâncias responderem, o cliente aceita a primeira e conta a outra como `unmatched`. Não foi criado sinal genérico/privilegiado para isso (um sinal pela página seria forjável).

### Diagnóstico ≠ compatibilidade

Caminhos observados: `elementor`, `elementorCommon`, `$e`, `elementorPro`, `ElementorConfig`, `$e.run`, `elementorCommon.storage`, e versões em `ElementorConfig.version`, `elementor.config.version`, `elementorPro.config.version`. São **candidatos a investigar no laboratório**, escolhidos sem confirmação em uma instalação; não são contrato público. Presença de `elementorPro` não distingue Pro oficial de PRO Elements; nenhum provider é inferido. Atomic/experimentos não são observados (nomes não confirmados).

Inserir e capturar aparecem como **indisponíveis**, com motivo, sem botão. Não há fixture Elementor, escrita em `_elementor_data`, manipulação de DOM do canvas, HTML gigante ou clipboard.

### Manifest gerado (`.output/chrome-mv3/manifest.json`)

`permissions: []`, sem `host_permissions`, `cookies`, `debugger`, `<all_urls>`, `externally_connectable` ou CSP customizada. `minimum_chrome_version: 111` (MAIN declarado). Dois content scripts com `all_frames: false` e matches `http://{127.0.0.1,localhost}:{8086,8087}/*wp-admin/post.php*`. O WXT expõe `content-scripts/editor.css` como web-accessible com `use_dynamic_url` só para essas quatro origens, porque `cssInjectionMode: 'ui'` busca o CSS; o gate aceita apenas CSS nelas.

### `@webmaster/contracts`

Consumido via `workspace:*` apenas para `assertBoundedJsonValue`/`PayloadLimits`. `environmentSchema` continua não usado: a extensão não pode afirmar provider sem evidência. Protocolo da ponte permanece local; a coordenação decide se promove a contratos.

## Dependências (verificadas no registry em 2026-12-01 com `pnpm view` e instaladas)

`wxt 0.21.5` (peer vite ^6.3.4‖^7‖^8), `@wxt-dev/module-react 1.2.2` (plugin-react ^4.4.1‖^5‖^6), `react`/`react-dom 19.3.1`, `zod 4.6.7`, `typescript 7.0.2`, `vitest 5.1.2` (peer vite ^6.4‖^7‖^8), `vite 8.4.0` (peer exigido por WXT/Vitest; não estava na lista da coordenação), `happy-dom 21.0.4`, `@types/react 19.3.3`, `@types/react-dom 19.3.0`, `@types/node 24.19.4` (linha Node 24). Todas fixadas sem faixa. Zod usa `z.config({ jitless: true })` para não depender de `new Function`.

**Lockfile:** instalação com `--ignore-scripts --lockfile=false`; `pnpm-lock.yaml` intacto no commit. Atenção: `pnpm --filter … <script>` no pnpm 12 reinstalou e reescreveu o lockfile (verificação automática de dependências antes de rodar). Foi revertido com `git checkout -- pnpm-lock.yaml`. Usar `--config.verify-deps-before-run=false` até a coordenação consolidar o lockfile.

## Comandos executados e resultados

Com `PNPM="node C:/Users/henri/.codex/worktrees/wm-integration-fase-1/web-master/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs"` na raiz do worktree:

### Unidade 2 (origem de laboratório + limite de payload)

| Comando | Resultado |
| --- | --- |
| `$PNPM install --ignore-scripts --lockfile=false` | OK, link `@webmaster/contracts <- packages/contracts`; `pnpm-lock.yaml` inalterado |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension test` | exit 0; 8 arquivos, **144 testes** |
| `… typecheck` | exit 0 |
| `… build` | exit 0; worker 670 B, MAIN 97,2 kB, isolado 331,6 kB; `check-manifest: OK` com as quatro origens |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/contracts test` | 123 testes aprovados (sem alteração em contratos) |
| Mutações: remover filtro de origem; remover limite no host, cliente e runtime | 18 falhas (16 recusas de origem + 2 de ordem limite→schema); fontes restauradas, 144/144 |
| Manifest adulterado (`http://localhost:8080`, `https://127.0.0.1:8086`) | gate exit 1 nos dois content scripts; manifest restaurado, OK |
| `git status` antes do commit | somente `apps/extension/**` |

Novos testes: 4 aceites e 16 recusas de origem (porta padrão, :80, :8080, :8085, :8088, :18086, :808, https nas portas do laboratório, outros hosts), igualdade exata de `EDITOR_MATCHES`; `src/limits.test.ts` com 11 payloads fora do limite × host/cliente/runtime/helper, aceitação das mensagens legítimas, campos extras/strings longas dentro do limite recusados pelo schema, spies provando que o schema não é consultado e recusa de protótipo customizado/getter sem invocação.

### Unidade 1

| Comando | Resultado |
| --- | --- |
| `$PNPM install --ignore-scripts --lockfile=false` | OK, 159 pacotes |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension test` | exit 0; 7 arquivos, **82 testes** aprovados |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension typecheck` | exit 0 (`wxt prepare` + `tsc` 7.0.2) |
| `$PNPM --config.verify-deps-before-run=false --filter @webmaster/extension build` | exit 0; Vite 8.4.0; worker 670 B, MAIN 85,8 kB, isolado 320 kB, CSS 1,9 kB; `check-manifest: OK` |
| Mutação temporária: remover checagem de host e de origem/source | 6 testes falharam como esperado; fontes restauradas e 82/82 novamente |
| Manifest adulterado (`cookies`, `all_frames: true`, `<all_urls>`) | gate exit 1 com os quatro erros; rebuild limpo voltou a OK |

Cobertura dos testes da unidade 1: predicado (3 aceites, 24 recusas; substituídos na unidade 2), padrões do manifest, schemas (comando desconhecido, executor genérico, campos extras, versão, id, versão com HTML), ponte cliente/host (correlação, origem explícita, timeout, resposta atrasada/duplicada/forjada de outra origem/frame, malformada, eco da própria requisição, limite de pendentes, dispose, origem opaca, rate limit, erro fechado), observação (getter hostil, sem chamar funções), mensagens runtime (remetente/tab/payload), controlador (instância única, foco, dispose) e painel (foco inicial, Escape, estados, ausência de inserir/capturar).

Fontes consultadas em 2026-12-01: [Chrome — match patterns](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns) (porta curinga por padrão em `http://localhost/*`); [WXT — content scripts](https://wxt.dev/guide/essentials/content-scripts.html) (v0.21.5, `world: 'MAIN'` só Chromium MV3 sem API da extensão) e tipos instalados de `createShadowRootUi`.

## Limitações

- Não carregado em Chrome/Edge; não testado contra WordPress/Elementor (laboratório Docker inexistente). T01/T02/T15/T16/T18 continuam **não executados — bloqueados**.
- Foco: painel não-modal sem armadilha de Tab; Escape só fecha com foco dentro do painel. Contraste/teclado/reduced motion (sem animações) não auditados em navegador.
- `isolateEvents` cobre só teclado; posição fixa pode cobrir controles do editor em larguras pequenas — verificar no laboratório.
- Página hostil pode forjar a observação ou impedir a resposta (timeout). Esperado e exibido.

## Próxima unidade

1. Com laboratório Free e Free + PRO Elements em `127.0.0.1:8086`/`:8087`: carregar `.output/chrome-mv3` em Chrome e Edge (registrar se é acessado por `127.0.0.1` ou `localhost`; WordPress redireciona para a `siteurl` configurada), executar T01/T02 (inclui preview iframe, outras páginas wp-admin, recarga da extensão) e registrar versões exatas e a observação real.
2. Confirmar na instalação quais caminhos/versões existem; ajustar a lista fechada com evidência (commit/versão) e investigar a sinalização Atomic.
3. Só então investigar mecanismo nativo de clipboard/inserção com fixture exportada do próprio editor; consumir `@webmaster/contracts` nesse ponto.
4. Coordenação: consolidar lockfile (inclui `@webmaster/contracts: workspace:*` em `apps/extension`) e decidir se o protocolo da ponte migra para contratos. Alterar portas/origens exige mudar `LAB_ORIGINS`, o gate e os testes juntos.

## Retomada de verificação nativa interrompida por quota

Em 2026-12-01, a coordenação observou parcialmente o painel desta build nos laboratórios reais, em perfis headless isolados Chrome158.0.8127.89 e Edge158.0.4370.45. O resumo e as limitações ficam em docs/PROJECT_STATUS.md e docs/POC_TEST_REPORT.md da integração. Não há aprovação integral de T01/T02/T18.

Esta frente começou a investigar os registros de foco/fechamento e o retorno prematuro do harness durante `Observando…`, mas o Claude retornou limite de cinco horas atingido, reset às23h50 (America/Sao_Paulo), antes de nova execução. Nenhuma correção funcional ou nova homologação foi concluída. Scratch `.local/` permanece ignorado; sem API paga/overage, push ou merge pela frente. Retomar diagnóstico após disponibilidade do executor; evitar confundir overlay nativo com falha comprovada do painel.
