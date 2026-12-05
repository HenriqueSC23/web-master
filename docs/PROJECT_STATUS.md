# WebMaster — estado do projeto

Atualizado em 2026-12-05, America/Sao_Paulo. Progresso observado; requisitos em [SPEC](../SPEC.md), decisões em [DECISIONS](DECISIONS.md) e sequência no [plano aprovado](DEVELOPMENT_PLAN.md).

## Estado atual

**Globals — atualização em 2026-12-05:** captura de estilos globais habilitada no painel da integração, somente nas páginas próprias A66/B134/B135. A build integrada passou em Chrome/Edge para A66/B135: 4 elementos, 1 classe e 1 variável, clique forjado/duplo clique, foco e snapshots preservados; os bytes da build habilitada são iguais aos das provas. Import continua desligado por duas barreiras. Journal persistente com durabilidade strict passou em wrappers reais Chrome/Edge (12 checks cada); ainda falta provar o adaptador de importação no WordPress. [Captura atual](../apps/extension/GLOBAL_CAPTURE_PANEL.md), [evidência coordenadora](../apps/extension/evidence/global-capture-coordinator-2026-12-05.json), [journal e limites](../apps/extension/GLOBAL_JOURNAL_BROWSER.md). A F1 permanece aberta; não há confirmação pendente para continuar esta mesma unidade autorizada.

**Preparação e F1 — PoC local autorizadas e em andamento.** F0 documental concluída. `integration/fase-1` reúne contratos limitados, extensão WXT com piloto Atomic local, CLI assistida Figma e infraestrutura local de laboratório. A plataforma comercial, auth/banco SaaS e deploy continuam fora desta fase.

**F1 não está concluída.** A hero real extraída pelo Bridge já tem montagem Atomic assistida, mídia/fontes locais, adaptação responsiva, save/reabertura e edição de texto com undo/redo no laboratório B. Em 2026-12-03, inserção pelo botão e captura temporária de F01 passaram em Chrome/Edge × Free/PRO Elements. O piloto aceita apenas páginas próprias; clipboard e captura F01 usam um subconjunto sem mídia/fontes/globals. Transporte PNG restrito passou nas provas registradas abaixo. Clipboard real do navegador entre A9/B59 foi provado no módulo seguinte, sem mídia/fontes/globals. Biblioteca pessoal persistente, transporte completo entre sites e a matriz completa continuam pendentes. Nenhum caso T01–T19 foi integralmente aprovado em toda a matriz. O painel passou no recorte Chrome/Edge × Free/PRO Elements; a hero foi exercitada em Chrome/B. [Prova e limites](../apps/extension/ASSISTED_HERO.md).

O briefing vigente é SaaS comercial + extensão principal + Atomic First. As recomendações antigas contraditórias foram superadas por decisões explícitas do responsável.

## Executor e frentes

O limiar aprovado foi acionado quando a janela de cinco horas do Codex ficou abaixo de 50% restante. As frentes encerraram checkpoints; novas implementações passaram ao Claude Code 2.1.278 após login confirmado (`claude.ai`, assinatura Pro). O login feito no System32 pertence ao perfil do usuário; as sessões de desenvolvimento foram iniciadas nos worktrees do projeto. Coordenação, revisão, integração e checagens seguras permaneceram neste chat.

| Frente | Branch | Entrega integrada |
| --- | --- | --- |
| Extensão/Elementor | `feat/poc-extension` | WXT/MV3, painel Shadow DOM, diagnóstico fechado e limites de mensagens; [checkpoint](../apps/extension/CHECKPOINT.md) |
| Figma/Conversão | `feat/poc-figma` | Leitura limitada, conversão parcial, diagnóstico e CLI; [runbook](FIGMA_POC_RUNBOOK.md) |
| Qualidade/Laboratório | `test/poc-quality` | Q01–Q03 em contratos e dois WordPress isolados; [relatório](POC_TEST_REPORT.md) e [laboratório](POC_LAB.md) |

As entregas foram revisadas e integradas por squash, preservando as branches das frentes. `main` continua na entrega documental aprovada. O [PR #1](https://github.com/HenriqueSC23/web-master/pull/1) é rascunho da F1; não há merge, release comercial ou deploy.

Foram usadas até três sessões Claude simultâneas, com papéis e áreas separados, permissões em modo auto e sem bypass. API paga, créditos extras e overage não foram ativados; os eventos observados indicaram `isUsingOverage: false`. A última consulta Codex deste lote encontrou 12% restantes. **A revisão nativa foi interrompida quando o Claude atingiu 100% da janela de cinco horas**, com reset informado às23h50 de 2026-12-01 (America/Sao_Paulo); nenhuma correção funcional dessa revisão foi concluída. A disponibilidade do executor é consultada na retomada; não existe monitoramento fora de um coordenador ativo.

## Retomada GPT autorizada — lote de 2026-12-01

O responsável autorizou continuar a F1 usando GPT/Codex até 100% da janela de cinco horas enquanto Claude não estiver disponível; exceção registrada em AGENTS/plano/decisões (`9793d66`). Sem reset, crédito extra, overage ou API paga. O preflight encontrou 98% restante e a última consulta antes da integração final encontrou 30%. As três frentes Codex retomaram os mesmos worktrees, sem escritor Claude ativo. A interrupção descrita acima pertence ao lote anterior.

Entregas deste lote: cleanup após remoção da extensão e foco profundo em Shadow DOM aberto corrigidos; harness nativo reproduzível; writer local protegido contra aliases/par recusado; raio zero preservado; pesquisa de APIs nativas4.4.2; nove regressões independentes e snapshot privado de laboratório. A unidade atual do painel está concluída no recorte documentado; F1 permanece aberta.

## Código e limites observados

- **Contratos:** 5 MiB, 5.000 valores JSON e profundidade 50 por padrão; limites só podem diminuir. Validação antes de parse, objetos sem getters/ciclos, caminhos canônicos e IDs/caminhos de assets únicos. Não sanitiza payload Elementor, não confere bytes de mídia e não certifica evidência declarada.
- **Extensão:** origens exatas de laboratório em http, portas 8086/8087, 127.0.0.1 ou localhost. Apenas frame superior e URL de editor válida. Clique no ícone abre o painel. Ponte MAIN tem somente diagnóstico, mensagens limitadas a 8 KiB/128 valores/profundidade 8, correlação e timeout. Canal nativo separado via runtime/worker + funções MAIN empacotadas habilita inserção/captura temporária do subconjunto nas páginas próprias autorizadas; não usa postMessage para escrita. Permissão `scripting` e quatro hosts locais exatos, com gate fechado. Limites nativos de 80 KiB por envelope e 64 KiB por árvore; [método e guardas](../apps/extension/NATIVE_INSERTION.md). O listener MAIN persiste até recarregar a página após desativação/reload da extensão, limitação registrada do WXT.
- **Importador:** snapshot assistido local, 2 MiB, 5.000 valores JSON, profundidade JSON 50 e árvore Figma até 1.000 nós/profundidade 20. Auto Layout linear e texto/botão no subconjunto comprovado. Imagens, mobile e estruturas sem suporte recusam geração. Inspeção de assinatura/hash não valida estrutura/pixels e não transporta mídia. A saída é sempre `unverified`.
- **Fontes do gerador:** Elementor estável 4.4.2, commit `a4bf8aaca49ab55efa90791063d06ebfb86d33ae`; serializer Bridge 0.0.29, commit `17c62e44236aed32e1f180f35549287a7b17f253`. A instalação Bridge 0.0.22 ainda não foi auditada contra esse serializer. Links e diferenças constam no runbook.

Q04 (conteúdo ativo), Q05 (capacidades/provider) e Q06 (evidência confiável) continuam obrigações dos consumidores antes de escrever no editor. O novo código não recebe selo de integração homologada por passar no schema.

## Verificação no checkout de integração

Node 24.11.1, pnpm 12.25.1, TypeScript 7.0.2 e Vitest 5.1.2. Instalação com scripts desativados e lockfile consolidado. O shim global Corepack falhou; foi usada a distribuição local pinada de pnpm, com SHA-512 conferido, sem alterar ferramentas globais.

Comandos executados pela distribuição local (`node .local/tools/pnpm-12.25.1/package/bin/pnpm.mjs` no lugar de `pnpm`):

```powershell
pnpm install --ignore-scripts
pnpm --filter @webmaster/extension prepare:wxt
pnpm -r --if-present test
pnpm -r --if-present typecheck
pnpm --filter @webmaster/extension build
```

| Pacote/verificação | Resultado |
| --- | --- |
| Contratos | 123 testes aprovados |
| Extensão | 352 testes aprovados; parser/clipboard, estado, protocolos, UI e invariantes nativos |
| Importador | 92 aprovados, 2 ignorados por privilégio Windows de symlink de arquivo; hard links e junções exercitados |
| Total dos pacotes | **567 aprovados e 2 ignorados**; execução integrada de 2026-12-04 |
| QA independente | 9 testes normais aprovados, 0 falhas esperadas, 3 arquivos; typecheck aprovado |
| Recuperação/ownership do backup | 4 testes Python aprovados, sem Docker nesses testes unitários |
| Typecheck dos três pacotes | Código zero |
| Build WXT + gate de manifest | Código zero; somente `scripting` e quatro hosts locais exatos |

Reexecutados em 2026-12-04: 567 testes de pacotes aprovados/2 ignorados, nove QA, typechecks e build/gate. A build integrada do clipboard foi comparada à matriz final; hash na evidência do lote 9. O hash450822... pertence à matriz anterior de inserção. Os quatro testes Python de backup pertencem ao lote anterior, com código inalterado; não foram repetidos nesta unidade.

A primeira tentativa de testes num checkout limpo falhou por ausência de `.wxt/tsconfig.json`; `prepare:wxt` gerou os tipos e a sequência completa acima passou. Essa preparação foi incluída nos comandos do README. Um teste ignorado não é aprovação. A instalação com `--frozen-lockfile --ignore-scripts` também passou após consolidar o lockfile. A checagem documental do lote anterior conferiu 20 Markdown e 99 links/âncoras locais, sem erros; diff/whitespace aprovado e as seis senhas geradas do laboratório não aparecem nos arquivos versionados.

## Laboratórios reais

Docker Desktop 4.58.0, Engine Linux 29.1.5. O primeiro preflight terminou por timeout; na retomada o motor respondeu. Projeto Compose exclusivo `webmaster-poc`, quatro serviços saudáveis, redes/volumes próprios, bancos sem portas host e HTTP bindado em loopback. Versões: WordPress 7.1.5, PHP 8.3.37, MariaDB 11.8.10, WP-CLI 2.12.0 e Twenty Twenty-Five 1.5. Imagens fixadas por digest e ZIPs por SHA-256, com procedência no [lock de laboratório](../infra/poc/lab.lock.json).

| Site | Ambiente | Editor de teste |
| --- | --- | --- |
| A | Elementor Free 4.4.2, Atomic ativo | http://127.0.0.1:8086/wp-admin/post.php?post=5&action=elementor |
| B | Free + PRO Elements 4.4.2, Atomic ativo | http://127.0.0.1:8087/wp-admin/post.php?post=5&action=elementor |

O bootstrap real e sua repetição terminaram com código zero; o modo check e a recusa de segredo ausente também foram exercitados. Frontend/editor com login responderam 200; sem login, editor redireciona. A primeira execução exigiu tratar um redirecionamento inicial do Elementor. Outros projetos Docker foram preservados.

**Operação nesta máquina:** o laboratório foi inicializado no worktree de qualidade `C:/Users/henri/.codex/worktrees/c03b/web-master`. Segredos e estado permanecem em `infra/poc/.local/` daquele checkout, ignorados. Usar esse checkout para operar o laboratório existente; não gerar outro conjunto de segredos na cópia de integração nem arquivar o worktree enquanto ele for a referência operacional. O código integrado permite bootstrap de um laboratório novo em outra máquina, com seus próprios segredos.

PRO Elements declara testes até Core 4.4.0; a combinação instalada 4.4.2 carrega, mas compatibilidade funcional está pendente. B não comprova suporte a Elementor Pro oficial. Cookies não são isolados por porta; T16 exige perfis separados por site. Os segredos herdam ACLs Windows; não houve promessa de chmod efetivo no host.

## Checagem inicial em navegadores reais — histórico anterior

A coordenação carregou a build `333a2d5` em Chrome 158.0.8127.89 e Edge 158.0.4370.45, headless, com perfis temporários isolados, CDP local em loopback e formulários WordPress nativos. A build foi aceita nos dois navegadores. Não houve instalação no perfil pessoal do usuário, inserção/captura, edição ou publicação de documento.

Passos observados: painel único no editor real, ausência de painel numa página admin fora do editor, reabertura e fechamento no Edge, tabela de diagnóstico no site B e painel dentro do viewport em 1440/768/390. Isso verifica a plataforma; não testa responsividade de template.

**Pendências/inconclusões:** no Chrome, o foco inicial foi medido falso e Escape não concluiu sob overlay de onboarding/carregamento; no Edge A, restauração do foco foi medida falsa. A causalidade ainda não foi isolada. O harness também registrou `Observando…` cedo demais como resultado terminal em A, embora a screenshot posterior mostre a tabela. São evidências parciais, não aprovação de T01/T02 ou T18. A revisão curta da frente Extensão foi interrompida pela quota Claude antes de nova execução. Não há teste manual completo de teclado/a11y, contraste ou regressão.

As imagens/perfis/relatórios brutos ficam na área local ignorada; não são fixtures públicas ou templates homologados. Não foram copiados cookies, senhas, nonces ou assets privados para commits.

## Figma, infraestrutura futura e histórico

No diagnóstico inicial, Bridge 0.0.22 respondeu à saúde com `list_files` vazio e listener curinga. Esse estado histórico foi superado no experimento autorizado: listener restringido/verificado em loopback, frame real extraído pelo Bridge e original preservado, conforme [registro](FIGMA_HERO_TEST.md). Conferir o bind real antes de cada nova extração. Não houve extração adicional neste lote de 2026-12-03.

Os prints da VPS mostram KVM1, 1 vCPU, 4 GB RAM, 50 GB, Ubuntu24.04 LTS e backup semanal. Não houve SSH, inventário, benchmark, restore ou deploy. Dimensionamento, backup externo, direitos do acervo e domínio serão tratados nas fases correspondentes.

Na F0, a pasta inicial não tinha Git; o responsável autorizou inicialização, organização dos commits e push para o remoto indicado. A entrega documental de 14 Markdown e dois arquivos Git foi verificada naquela etapa (55 links locais). Testes/contagens daquele histórico não descrevem o código atual. Não houve economia de tempo ou compatibilidade comercial medida.

## Próximas ações autorizadas

Unidade atual encerrada para revisão: inserção pelo botão e captura temporária de fixture Atomic nativa, no recorte da [prova](../apps/extension/NATIVE_INSERTION.md). Próximas unidades propostas: clipboard entre sites, transporte de mídia/fontes e remapeamento de globals/conflitos. A ordem será confirmada com o responsável antes de começar outro módulo. Não extrapolar a fixture para a hero ou para conteúdo de cliente; registrar matriz, segurança e falhas reais.

Ao fechar F1, apresentar evidências e aguardar aprovação para F2. Não reabrir decisões já aprovadas. Login Google com convites pertence à F2; não há auth/banco comercial neste lote.

## Evidências finais da retomada — 2026-12-01

A [matriz nativa](../apps/extension/NATIVE_PANEL.md) passou 4/4: Chrome158.0.8127.89 e Edge 158.0.4370.45 × Free/PRO Elements4.4.2, perfis temporários isolados por par, entrada real CDP. Foco inicial/restaurado, Tab/Shift+Tab sem prisão, Escape/Fechar/ícone, diagnóstico terminal, ausência fora do editor/iframe, viewport, semântica/contraste claro-escuro/reduced motion e remoção após navegar/desinstalar foram observados. Modelo vazio com hash inalterado; nenhuma edição/publicação. [JSON sanitizado](../apps/extension/evidence/native-panel-2026-12-01.json) versionado; dados brutos ignorados.

`onInvalidated` sozinho não monitorava o contexto WXT; a consulta periódica pelo wrapper agora limpa painel/ponte. Foco profundo em Shadow DOM aberto foi corrigido em unidade; a matriz real usou a busca nativa no DOM principal. Raízes fechadas/iframe não certificados. T01/T02/T18 continuam parciais, sem extrapolação para todas as jornadas.

A coordenação repetiu Chrome/Free na build integrada: smoke aprovado e SHA-256 agregado igual ao da matriz4/4 (`5fd93980dbb5de448e30805235abb935b4188e802fc439e715e10388c32e6a3d`). Uma primeira tentativa usou a build anterior por engano; após rebuild, a repetição passou. O harness agora aguarda diagnóstico terminal e readiness; não foi isolada a causa individual de cada medição antiga.

Q07/Q08/Q09 foram resolvidos nos invariantes reexecutados pela QA e no integrado: hard link não truncado; conversão recusada preserva o par anterior; input profundo recupera foco. O writer segue sem transação multi-arquivo ou garantia contra filesystem hostil concorrente; [limites](../packages/figma-import/OUTPUT_SAFETY.md). A regressão inicial integrada teve EPERM no rename Windows; teste direcionado, nova regressão e sondagem limitada da frente passaram. Causa desconhecida; sem retry/fallback especulativo.

A [pesquisa nativa](ELEMENTOR_NATIVE_RESEARCH.md) confronta fonte/arquivos instalados4.4.2 e distingue clipboard/template/pacote. Paste/import têm remapeamento que create isolado não comprova. É inspeção estática; raio zero explícito foi corrigido no conversor com teste, saída unverified.

Snapshot privado real `20261201T225052740415Z` no checkout operacional: SQL+arquivos de cada site, hashes/gzip conferidos e quatro serviços saudáveis após recuperação. [Comandos e limites](POC_LAB.md#snapshot-local-antes-das-escritas--lote-2026-12-01). Restore não ensaiado. Os arquivos contêm configuração privada e não são publicados.

Verificação integrada final: frozen-lockfile, 365 testes de pacotes aprovados/2 ignorados, 9 QA normais, 4 Python, typechecks e build/gate aprovados. Os scripts reais de QA agora são `pnpm test:poc` e `pnpm typecheck:poc`; backup: `python infra/poc/test_snapshot.py`. A nova falha transitória e as primeiras tentativas não foram omitidas nem promovidas a sucesso.

Próxima unidade: fixture Atomic produzida pelo editor real e fluxo nativo de clipboard/inserção, com guardas semânticas/capacidades antes de escrever. Snapshot inicial disponível; renovar conforme os dados mudarem. Mídia/globals, persistência/independência e frame Figma real continuam pendentes. Sem avanço F2.

Checagem documental deste lote: 23 arquivos Markdown e 127 links/âncoras locais válidos; sem fences/encoding/conflitos. Nenhuma das seis senhas geradas do laboratório aparece nos arquivos versionados. Perfis, backups e dados brutos continuam ignorados.

## Novo caso real — hero por Figma Bridge

O responsável forneceu o frame281:78 e solicitou implementação de sua hero usando especificamente o Bridge. O documento está conectado. O listener foi restringido e verificado em127.0.0.1:1994 antes da extração; hero281:79 e referência foram lidas, assets originais recuperados com SHA-1 correspondente e exports derivados separados. [Registro do experimento](FIGMA_HERO_TEST.md). A restrição anterior pendente foi resolvida para este listener local, sem auditoria de toda a instalação/plugin.

A montagem inicial de 33 Atomic foi ampliada para 42 elementos com nove grupos semânticos e variantes nativas. Dez imagens e Neue Machina 400/800 persistem no WordPress B; o responsável confirmou possuir licença e autorizou mantê-las na biblioteca. A autorização não é licença de redistribuição pública. Dados/fontes/assets continuam privados e ignorados.

## Retomada Claude — hero e revisão em 2026-12-02

O responsável pediu continuar pelo Claude. Claude Code 2.1.278 autenticado via `claude.ai`/Pro executou a implementação; uma segunda sessão Claude revisou os commits fixos do baseline. Eventos consultados: janela disponível e `isUsingOverage:false`; sem API paga, reset ou crédito extra. A coordenação revisou, integrou em `6b610e6` e executou a regressão no checkout integrado.

Backup privado anterior à nova mutação: `20261202T204237873985Z`, quatro artefatos SQL/arquivos, completo e quatro serviços saudáveis após recuperação; restore não ensaiado. Página 5 (baseline), página 25 (hero) e biblioteca de fontes 32 preservadas. Somente a própria raiz identificada da página 25 foi substituída por comandos nativos de delete/import; Publish por clique real, save/reabertura e frontend verificados. Sem `_elementor_data` direto, widget HTML, screenshot como conteúdo ou alteração no Figma original.

Oito larguras (390, 767, 768, 1024, 1025, 1280, 1440 e 1920 px) foram medidas após salvar/reabrir. A coordenação repetiu o frontend anonimamente: sete controles/foco, dez imagens locais e dois pesos de fonte em cada largura, sem rolagem horizontal ou corte de texto/controle. Menus têm piso de 12 px no desktop; tablet/mobile usam 14 px. O excesso vertical dos glifos nas caixas de entrelinha curta não produz corte nos casos medidos. [Repetição coordenadora](../apps/extension/evidence/coordinator-hero-2026-12-02.json).

[Prova responsiva sanitizada](../apps/extension/evidence/responsive-hero-2026-12-02.json) e [método detalhado](../apps/extension/ASSISTED_HERO.md). O resultado nativo é limitado ao Chrome headless/B (Core + PRO Elements 4.4.2). Mobile/tablet são adaptações declaradas. A fidelidade integral, contraste/alternativas de imagem e a matriz Free/Edge/Pro oficial continuam pendentes. Destinos dos botões não vieram no design; não foram inventados.

A edição de texto do CTA pelo controle nativo, undo/redo, save/reabertura e restauração do texto foram observadas. T05 segue parcial sem gap/tipografia pelos controles; T11 não prova undo/redo da inserção. Abrir o painel persistiu um link vazio sem URL na prova inicial; a reimportação responsiva posterior removeu esse resíduo. Não houve promessa de hash da árvore inalterado.

Q10/Q11 do helper e divergências de evidência foram revisados neste lote; resolução e testes constam no [relatório](POC_TEST_REPORT.md). A tentativa legada ao Google Fonts foi bloqueada, enquanto os pesos locais carregaram; não foi demonstrada dependência operacional desse domínio. Inserção pela extensão, captura, globals e remapeamento entre sites continuam pendentes. F1 e os gates posteriores permanecem abertos.


## Piloto nativo pela extensão — 2026-12-03

Pedido do responsável: continuar pelo Claude. Claude Code 2.1.278/assinatura Pro executou preflight, implementação e revisão em duas frentes separadas. A frente de QA analisou um snapshot fixo de seis arquivos antes de a implementação estar completa; não certificou o módulo final. Fonte local preservada em `0378b83` (checkpoint após quota) e `eec89b7` (guardas/evidências), integrada por squash. Os merges de sincronização das frentes não alteraram main.

O Claude atingiu 100% da janela de cinco horas, com reset informado para 21h40 de 2026-12-03 (America/Sao_Paulo). A coordenação concluiu esta unidade pelo Codex sob a exceção de 2026-12-01; a última consulta antes dessa conclusão encontrou 25% restante na janela Codex. Sem API paga, reset, crédito extra ou overage. Não se iniciou outro módulo após a indisponibilidade.

A fixture F01 foi criada no próprio editor, salva/reaberta e lida do modelo. O painel pode ler destino explícito, inserir F01, capturar uma seleção compatível e reinseri-la com IDs locais novos. A captura é temporária na aba, não biblioteca pessoal persistente. Somente `e-flexbox`/`e-div-block`, heading/paragraph/button e estilos locais literais limitados. Imagens/fontes, globals/variáveis, links com destino e conteúdo ativo permanecem recusados. O botão não salva/publica automaticamente.

Foram corrigidos os achados do snapshot: propriedades herdadas não são classes locais; páginas próprias têm allowlist; respostas inteiras e árvores têm limites; readback exige exatamente uma raiz nova e irmãos preservados; sender/post/documentId e resultado do frame são conferidos. Timeout não é cancelamento: estados pendentes/incertos bloqueiam nova escrita no worker e no cliente, inclusive após reinício do worker. Captura sem suporte é recusada antes de serializar a árvore. Cinco mutation probes da frente foram restaurados. [Relatório do lote 8](POC_TEST_REPORT.md#lote-8--piloto-nativo-de-inserção-e-captura).

Matriz real final 4/4 da mesma build: Chrome 158.0.8127.89 e Edge 158.0.4370.45 × Free 4.4.2 e Core + PRO Elements 4.4.2. Não é Pro oficial. Doze verificações por execução cobriram inserção/readback, cópias distintas, duplo clique, undo/redo, captura/reinserção, destino removido, mensagens/cliques forjados, página protegida, save/reabertura e frontend anônimo após remover a extensão. A comparação após salvar é semântica; no Free um `custom_css:null` é descartado. O redo pode gerar novos IDs de estilo, sem colisão ou retorno aos IDs fixos da fixture. [Evidência sanitizada](../apps/extension/evidence/native-insertion-2026-12-03.json).

Snapshot privado renovado `20261203T211714777954Z`: quatro artefatos SQL/arquivos, completo, quatro serviços saudáveis depois; restore não ensaiado. Páginas próprias usadas: A8/A9/A10, B57/B58/B59/B69/B70. As execuções finais usaram A8/A10/B69/B70. Comparação privada antes/depois confirmou A5 post JSON, B5/B25 dados Elementor e B32 metadados de fonte (sem locks) preservados. Hero25 e fontes32 não receberam escrita.

Build integrada recompilada e comparada à build da matriz; 500 testes de pacotes + nove QA aprovados, dois skips Windows declarados, typechecks e gate de manifesto aprovados. Dependências, lockfile, contratos e infraestrutura não foram alterados. Acessibilidade/responsividade completas do novo fluxo não foram homologadas; T05 de gap/tipografia, clipboard, mídia/globals, Pro oficial e preview de biblioteca continuam pendentes. A F1 segue aberta; aguardar revisão desta unidade antes da seguinte.

Checagem final deste lote: 26 Markdown e 182 links/âncoras locais válidos; diff sem erros de whitespace. Nenhuma das seis senhas locais do laboratório aparece nos arquivos versionados. Dados brutos, perfis, fontes/assets privados e snapshots continuam ignorados.


## Teste manual informado pelo responsável — 2026-12-03

Em 2026-12-03, após as orientações de recarregar a extensão/aba e testar a página B69, o responsável informou: “fiz o teste e funcionou”. Registro de teste manual relatado pelo usuário sobre a entrega `92defa8`/`0a0fcbf`; não é uma nova execução automatizada da coordenação. Não foram detalhadas as ações exercitadas, a versão do navegador ou todas as etapas de captura/undo/save; esses itens não são presumidos a partir da confirmação. A matriz técnica e seus limites continuam os do lote 8. F1 permanece aberta; próxima unidade proposta: clipboard entre sites de laboratório.


## Clipboard entre laboratórios — 2026-12-03/04

O responsável aprovou a próxima unidade e pediu Claude disponível. Implementação/revisões pela assinatura Pro; snapshots de QA somente leitura, fixos (15 arquivos, depois commit e12ac31). Fontes da frente: e12ac31, f446949, 4209b70; correções preservadas em dbcd90d. Claude atingiu100% da janela durante a validação, com reset informado às04h de2026-12-04; coordenação concluiu esta mesma unidade sob a exceção autorizada, sem API paga, overage, crédito extra ou reset. A última consulta Codex antes do fallback encontrou18% restante. Nenhum módulo novo foi iniciado.

Resultado PARCIAL da F1: transporte F01 pelo clipboard nativo do browser headless em Chrome158.0.8127.89/Edge 158.0.4370.45 × A9→B59/B59→A9. Quatro jornadas concluídas da mesma build. Copy do painel por gesto real, diálogo Paste from other site com Ctrl+V, import_from_json observado no destino, digest igual e IDs novos. A conferência da UI só verifica estrutura, sem atribuir qual ação criou a raiz; a comparação do conteúdo é manual pelo digest. Clipboard Windows ficou com contador inalterado, sem leitura do conteúdo; não é certificação de clipboard entre processos/janela humana.

Limitação empírica: undo×2/redo×2 de duas colagens pelo diálogo nativo colide estilos locais. O controle Copy nativo reproduziu em4/4. T11 permanece parcial. Os estados colididos foram desfeitos antes do save. A colagem ASSISTIDA do WebMaster, separada do diálogo, comprovou duas cópias do mesmo texto com estilos/IDs independentes após undo/redo, fonte/preexistentes preservados, destino raiz/contêiner explícito sem wrapper extra, save/reabertura e frontend sem extensão. É o caminho recomendado para testar com histórico neste recorte.

QA corrigida: dependência do localStorage nativo modelada; rebuild:true para ambas as formas de destino do subconjunto; Ctrl+V no campo com seleção e clipboard nativo antigo não escreveu; baseline invalidada em tentativas de escrita próprias; discriminantes de respostas; leituras com falha transitória não criam incerteza nova de escrita e preservam preparação; incerteza anterior nunca é liberada por leitura. IDs/tamanho/cópia indisponível recebem mensagens honestas. Sem permissões novas: scripting e quatro hosts exatos. Captura em localhost ainda permite reinserção; clipboard/conferência exigem127.0.0.1/A9/B59.

Snapshot privado20261204T020638924104Z: quatro artefatos, serviços recuperados, restore não ensaiado. Comparação antes/depois de oito recursos iguais: A5, B5, B25, B32 e árvores A8/A10/B69/B70. Só A9/B59 receberam colagens sintéticas próprias. Perfis, modelos e tentativas falhas ignorados; assets/fontes pagos não foram usados. Google Fonts do tema observado, rede externa não bloqueada.

567 testes de pacotes aprovados/2 skips Windows; nove QA normais, typechecks e build/gate aprovados na integração. Quatro Python de backup são históricos, não repetidos. Dependências/lockfile/contratos/infra inalterados. [Guia do módulo](../apps/extension/CLIPBOARD.md) e [evidência final sanitizada](../apps/extension/evidence/clipboard-2026-12-03.json). Próxima unidade proposta: mídia/fontes e globals em provas próprias, com revisão desta entrega antes de avançar. F1 aberta; sem F2, main ou deploy.


## Imagens entre laboratórios — checkpoint de 2026-12-04

O responsável autorizou continuar pelo Codex até o limite da janela de cinco horas enquanto Claude estiver esgotado. Três frentes isoladas trabalharam em transporte, validação PNG/URL e pesquisa/revisão somente leitura; sem API paga, créditos extras, overage ou reset. Última consulta antes deste registro: 92% usado. A integração contém somente os validadores testados (`00f7a54`); o transporte permanece experimental em `feat/poc-extension`.

114 novos testes cobrem PNG RGB8/RGBA8 até 64 KiB/512×512 e URLs locais restritas. Regressão integrada: 681 testes de pacotes aprovados/2 skips Windows; typecheck da extensão e build/gate aprovados. Os nove QA e quatro Python históricos não foram repetidos. Não há novas permissões, dependências, lockfile, contratos ou infraestrutura. O painel integrado mantém o fluxo de clipboard sem imagens.

A pesquisa do código local 4.4.2/WordPress 7.1.5 identificou referência Atomic por attachment e upload nativo, sem coletar sessão/nonce. O experimento criou páginas próprias A52/B111 e fixture PNG própria A53. Captura e preparação passaram; o primeiro upload ficou incerto e não inseriu a árvore. Não declarar integração de imagem, persistência ou independência aprovadas. [Escopo, evidências e retomada](../apps/extension/MEDIA.md).

Snapshot privado `20261204T033115073210Z`: quatro artefatos completos e serviços recuperados; restore não ensaiado. Doze recursos anteriores comparados iguais, incluindo as páginas de teste manual A9/B59, hero B25 e fontes B32. Nenhum original Figma, cliente ou fonte paga foi usado no novo pacote. F1 aberta; próxima ação é concluir/revisar a mesma unidade de imagens, sem iniciar fontes/globals, F2, merge main ou deploy.

Checkpoint experimental da frente: `eabd048`, transporte desativado em build padrão, 472 testes de extensão/typecheck/build aprovados. Correção hipotética de inicialização do uploader ainda sem prova real. Preservado em branch própria, fora da integração e sem homologação de mídia.


## Retomada de imagens com Codex — 2026-12-04

Publicação pendente concluída nas respectivas branches, incluindo `test/poc-quality` e `codex/poc-media-validation`; não havia alteração sem commit. O responsável autorizou continuar com agentes até o limite Codex. A coordenação integrou o código experimental, mantendo o canal e controles de mídia **desativados** até a jornada final. Três frentes: upload nativo, guardas/testes, revisão fixa independente.

Correções da inicialização/recompressão do Plupload, endpoints de metadados após await, respostas fechadas por ação, alvo preparado/expiração e estados incertos. Quatro achados QA revisados; probes não equivalem a integração. Na integração: 744 testes de pacotes aprovados/2 skips Windows, nove QA aprovados, todos os typechecks e build/gate aprovados; mesmas permissões/dependências. Snapshot privado `20261204T041213797252Z`, completo e serviços recuperados; restore não ensaiado.

Primeira tentativa desta retomada criou B112 recomprimida e foi recusada pelo hash; correção preserva a conferência rígida. A tentativa seguinte criou B113 com bytes originais, IDs locais e inserção/readback aprovados; duplo clique não duplicou. O harness parou em medição visual transitória antes do save e as duas mídias ficaram registradas sem remoção automática. Persistência/frontend e a matriz real ainda não estão concluídos. [Detalhes atuais](../apps/extension/MEDIA.md). F1 aberta; sem F2/main/deploy.


## PNG habilitada no piloto local — 2026-12-04

Chrome 158.0.8127.108 e Edge 158.0.4370.45 concluíram A52→B111 com PNG própria 1791 bytes, hash igual, attachment/URL/alt/dimensões locais, IDs/estilos independentes, duplo clique sem duplicação, salvar/reabrir e frontend em contexto anônimo sem extensão/origem A. B114/B118 são mídias usadas; B112/B113 ficaram órfãs conhecidas das tentativas anteriores, sem exclusão. Não é preload CLI no destino nem clipboard de mídia.

Coordenação repetiu o frontend anônimo em 390/768/1440, somente origem B permitida: imagem natural 32 e SHA original, sem overflow horizontal. Doze recursos protegidos iguais. Build habilitada na integração comparada arquivo por arquivo à build das jornadas: cinco arquivos iguais. Revisão fixa M01–M04 concluída; 744 testes de pacotes/2 skips e nove QA, typechecks e build aprovados. O gate local foi ativado; F1 continua aberta, sem Pro oficial/matriz completa/fase comercial. [Guia atual e evidências](../apps/extension/MEDIA.md).


Fechamento da retomada: Chrome B111→A52 também passou, criando A58 com PNG/alt/dimensões e SHA originais, salvar/reabrir e frontend anônimo sem extensão/origem B. Undo restaurou exatamente os dados preexistentes e manteve o attachment; redo preservou conteúdo/estilos e unicidade, regenerando os IDs de estilos. A57 é órfã própria diagnosticada e preservada, além de B112/B113. Três jornadas completas, sem alegar Edge B→A ou contêiner/falha HTTP induzida/teclado-temas completos. T11 continua parcial na matriz F1.

Snapshot final privado `20261204T043558526979Z`: quatro artefatos completos, quatro serviços recuperados, restore não ensaiado. Os doze recursos protegidos permaneceram iguais após a última operação. Última consulta de quota antes do fechamento: 92% usados; sem crédito extra/API paga/reset. Todos os navegadores de teste foram encerrados. F1 aberta; próximas verificações desta mesma unidade: Edge B→A, destino contêiner e falha HTTP sem corrupção. Sem iniciar outro módulo, F2, main ou deploy.


Última combinação concluída pela coordenação: Edge 158.0.4370.45 B111→A52, criando A62 com SHA original, duplo clique único, undo/redo com conteúdo/estilos e preexistentes preservados, save/reabertura e frontend anônimo sem extensão/origem B. Quatro jornadas da mesma build habilitada: Chrome/Edge × A→B/B→A. A52 passou a três raízes próprias; B111 continua com duas. Snapshot final substituído por 20261204T044008160392Z, completo/quatro artefatos/serviços recuperados; restore não ensaiado. Doze recursos protegidos novamente iguais. Próximas verificações dentro da unidade de mídia: destino contêiner, falha HTTP induzida e teclado/temas. F1 aberta; nenhum módulo seguinte foi iniciado.

Painel real repetido pela coordenação em 390 px, claro/escuro e reduced motion: Tab até Capturar com imagem, Escape fecha e geometria/status básicos corretos. Teste somente leitura, perfis encerrados; auditoria completa continua pendente. Repositório e frentes publicados nas respectivas branches, sem merge main. Checkpoint pronto para retomar destino contêiner/falha HTTP nesta mesma F1.


## Claude — contêiner e falha HTTP controlada, 2026-12-04

O responsável pediu continuar pelo Claude. Execução pela assinatura claude.ai Pro, Claude Code 2.1.333, sem API paga/crédito extra/overage/reset. Duas frentes isoladas: implementação e revisão somente leitura, branches codex/poc-media-native-cases e codex/poc-media-cases-qa, base 904aa3e. Fontes de implementação 971ffc9/2b68e9a/49e9466/eb48278; revisão final 45ec291/9d646c1. A última consulta do lote encontrou 77% usados da janela Claude, isUsingOverage:false.

Runtime, contratos, dependências, lockfile e permissões não mudaram; a build continua arquivo por arquivo idêntica à das quatro jornadas anteriores (SHA agregado 3c861b3d35bad404c72d8aa81e13c0da43d9b5e7ad47d56836496d73f27b5eda). Nesta frente foram executados 529 testes da extensão, typecheck e build/gate. Os 744 testes de pacotes/9 QA da entrega anterior não foram repetidos, pois só entraram roteiro/evidências/documentação.

Contêiner A52→B111: setup nativo explícito separado do teste; contêiner próprio d26285b. Chrome inseriu B125/filho 7ac891c no alvo vazio, com undo/redo/save; reabertura/frontend são comprovação composta das verificações posteriores, não uma execução única oktrue. Edge inseriu B130/df3bfb5 no mesmo alvo com filho preexistente, preservando raízes, prefixo e propriedades do contêiner. Comparação literal no editor ao inserir/desfazer/refazer; após reabrir, comparação semântica com IDs locais normalizados e apenas custom_css:null tratado como ausente.

Falha HTTP 403 induzida na fase Request do CDP, antes do corpo chegar ao servidor: rodadas finais seriais Chrome …3424307 e Edge …3514876 passaram 17/17 checks cada. Uma requisição pausada, uma vista na rede, respostas [403]; sem novo elemento/attachment/arquivo/post/revisão/autosave, e repetição/novo preparar bloqueados como incertos. Não é erro espontâneo do servidor nem prova de rollback; 5xx/retry/cleanup nativos continuam fora do recorte. Verificação isolada …3789571 passou 22/22 checks, incluindo ambos os filhos aninhados no frontend anônimo, sem extensão e com origem A bloqueada.

Incidente operacional da coordenação: um evento result intermediário foi confundido com o término do CLI, permitindo retomada sobreposta da mesma sessão. A sessão antiga foi interrompida e o monitor corrigido para exigir resultado terminal e processo encerrado. As execuções sobrepostas foram identificadas e mantidas só como histórico; as provas finais foram repetidas em série e de forma isolada. Total auditado: 15 relatórios brutos, 11 com ok=true e 4 com ok=false; não confundir tentativas com jornadas compostas. Nenhuma confirmação do usuário foi necessária para esclarecer a origem.

Estado: A52 e suas três raízes/mídias originais iguais; B111 preserva as duas raízes anteriores e ganhou apenas o contêiner próprio com B125/B130. B129 é órfã própria de uma tentativa do roteiro, reconciliada e preservada. A coordenação confirmou literalmente as raízes e mídias preexistentes e, após as rodadas de revisão, as árvores inteiras e todas as mídias de A52/B111 iguais. Os 12 recursos protegidos também permaneceram iguais.

Snapshots privados completos: pré-lote 20261204T105108840454Z, antes da revisão 20261204T111255114408Z e final 20261204T113348047927Z; quatro artefatos por captura, serviços recuperados. Restore não ensaiado. Perfis de teste privados/ignorados permanecem retidos, com navegadores encerrados. Sem F2, merge main, deploy ou site de cliente. [Guia dos casos](../apps/extension/MEDIA_NATIVE_CASES.md), [evidência](../apps/extension/evidence/media-native-cases-2026-12-04.json), [revisão](reviews/MEDIA_NATIVE_CASES_REVIEW_2026-12-04.md).

F1 continua aberta. Os novos casos foram A→B; contêiner no Free/B→A, falhas 5xx/timeout/metadados/import, Pro oficial e a matriz integral continuam pendentes. A próxima unidade proposta, sujeita à aprovação por módulo, é validar classes e variáveis globais com colisões e preservação de estilos nos laboratórios; nenhuma implementação desse bloco foi iniciada.


## Classes e variáveis globais — unidade aprovada

O responsável aprovou explicitamente a próxima unidade em 2026-12-04 e pediu continuar pelo Claude. Novas branches codex/poc-global-tokens e codex/poc-global-tokens-qa, base 8eed015, com duas frentes somente leitura do produto nesta primeira rodada. A implementação pesquisa as APIs nativas instaladas 4.4.2; a revisão define invariantes e colisões próprias para F02/F05. Nenhuma classe/variável global, kit ou página foi modificada. A execução mutante depende primeiro de plano nativo concreto, baseline de todos os recursos globais preexistentes, snapshot e marcador da coordenação. Não há nova confirmação pendente do usuário para essa unidade autorizada. F1 aberta, sem avanço comercial.

## Executor — checkpoint da janela das 18h de 2026-12-04

Claude Code Pro retomou pela assinatura existente com janela renovada, produziu a prova real de captura, o alinhamento de contrato, o comparador corrigido e o adaptador experimental. Atingiu 100% da janela de cinco horas durante as últimas guardas do adaptador; nenhuma API paga, reset ou overage foi ativado. Codex retomou o fechamento seguro pela exceção já autorizada. A importação permanece bloqueada no produto até revisão da versão final, proteção adequada contra repetição após hibernação e prova nativa do adaptador empacotado.

Snapshot privado `20261204T211851613684Z`: quatro artefatos completos, serviços recuperados; restore ainda não ensaiado. Os perfis de navegador permanecem privados/ignorados: a revisão automática bloqueou sua remoção, sem tentativa por outra rota.


## Globals — fechamento do lote Claude em 2026-12-05

Claude Code Pro executou duas frentes de implementação e uma de revisão, em worktrees próprios: journal de importação e guardas (90452af/b503b44), captura somente leitura e prova Chrome (95895ea/f25f2b8), política restrita do comparador e opção Edge (e156ac1), revisões fixas até bcd80df. A coordenação integrou as entregas, verificou IndexedDB real e repetiu a captura da build integrada. Último evento Claude: 99% da janela de cinco horas usados, isUsingOverage:false. Nenhuma API paga, overage, crédito extra ou reset. Não iniciar implementação nova nessa reserva; checkpoints publicados nas respectivas branches.

O import não recebe mensagens do background e o serviço é criado sem journal. Roteador sempre rejeita import; mesmo se ele for contornado num teste, o serviço nega sem executar MAIN. O teste dessa segunda barreira passou e foi commitado em 6720116. A captura utiliza dois GETs fixos, revalida o bundle/digest no cliente e mostra só contagens/digest; não transporta biblioteca nem executa import. O novo botão é **Capturar com globais**, nas páginas próprias. Não expandir para A9/B59, hero25 ou clientes.

O journal grava intenção antes de qualquer MAIN, exige transação strict e bloqueia pending/uncertain após recriação do worker, inclusive com recaptura. A prova usou wrappers privados sem WordPress, com fonte fixa b503b44. Chrome158.0.8127.108 e Edge158.0.4370.45 passaram 12 verificações cada. Não foram induzidos crash do SO/navegador, perda de energia, término no meio da transação, quota ou eviction; a API strict observada não mede perda física de energia. Runbook conserva registros/manifestos; nenhum unlock, delete, clear ou retry automático.

Captura integrada final: Edge panel-1796489560201 e Chrome panel-1796489713334 passaram, A66/B135, snapshots sem mudança nas chaves cobertas. Build habilitada comparada por bytes/hashes à testada, evidência pública sanitizada. Duas tentativas anteriores reprovaram porque apareceu um POST admin-ajax durante a janela; causa não atribuída e resultados preservados. A nova instrumentação registra só nomes de scripts públicos do iniciador, limitados; o requisito de somente GET não foi afrouxado. Os testes posteriores passaram com dois GETs exatos. Não confundir essa janela com ausência permanente de tráfego do editor.

Verificações desta integração: contratos123 e extensão845 aprovados na regressão; importador Figma90/2falhas por timeout/2skips na primeira execução. Repetição focada ainda falhou num teste, inclusive com prazo diagnóstico de15s; três comandos CLI sintéticos medidos separadamente passaram (0/1/0, última chamada com force). O pacote Figma completo foi então repetido isoladamente no prazo original: **92 aprovados e2skips**, sem mudança do código ou timeout commitado. Causa dos timeouts não isolada. Depois: **99 testes focados de globals aprovados**, incluindo digests dos artefatos reais; após habilitar captura,15 testes de gate/roteador aprovados. Nove QA, typechecks dos três pacotes e QA, build/gate aprovados. Cinco testes Node da política de snapshots passaram. Os quatro Python históricos não foram repetidos.

Próxima ação dentro da mesma unidade aprovada: prova nativa controlada do adaptador de importação, com journal, manifesto, preservação, erro/timeout, save/reopen e frontend após finalização CSS. Renovar snapshot e serializar as escritas antes disso. O snapshot privado anterior permanece20261204T211851613684Z; nenhum import novo foi feito neste lote. Main84932d8, F2/SaaS/deploy/clientes e Figma original permanecem fora do escopo.
