# WebMaster — estado do projeto

Atualizado em 2026-12-02, America/Sao_Paulo. Progresso observado; requisitos em [SPEC](../SPEC.md), decisões em [DECISIONS](DECISIONS.md) e sequência no [plano aprovado](DEVELOPMENT_PLAN.md).

## Estado atual

**Preparação e F1 — PoC local autorizadas e em andamento.** F0 documental concluída. `integration/fase-1` reúne contratos limitados, extensão WXT de diagnóstico, CLI assistida Figma e infraestrutura local de laboratório. A plataforma comercial, auth/banco SaaS e deploy continuam fora desta fase.

**F1 não está concluída.** A hero real extraída pelo Bridge já tem montagem Atomic assistida, mídia/fontes locais, adaptação responsiva, save/reabertura e edição de texto com undo/redo no laboratório B. Isso não prova inserção pelo botão/clipboard da extensão, captura, globals, transporte entre sites ou a matriz completa. Nenhum caso T01–T19 foi integralmente aprovado em toda a matriz. O painel passou no recorte Chrome/Edge × Free/PRO Elements; a hero foi exercitada em Chrome/B. [Prova e limites](../apps/extension/ASSISTED_HERO.md).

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
- **Extensão:** origens exatas de laboratório em http, portas 8086/8087, 127.0.0.1 ou localhost. Apenas frame superior e URL de editor válida. Clique no ícone abre o painel. Ponte MAIN tem somente diagnóstico, mensagens limitadas a 8 KiB/128 valores/profundidade 8, correlação e timeout. Inserir/capturar continuam indisponíveis. O listener MAIN persiste até recarregar a página após desativação/reload da extensão, limitação registrada do WXT.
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
| Extensão | 177 testes aprovados; lógica, DOM simulado e helpers assistidos |
| Importador | 92 aprovados, 2 ignorados por privilégio Windows de symlink de arquivo; hard links e junções exercitados |
| Total dos pacotes | **392 aprovados e 2 ignorados**; execução integrada de 2026-12-02 |
| QA independente | 9 testes normais aprovados, 0 falhas esperadas, 3 arquivos; typecheck aprovado |
| Recuperação/ownership do backup | 4 testes Python aprovados, sem Docker nesses testes unitários |
| Typecheck dos três pacotes | Código zero |
| Build WXT + gate de manifest | Código zero; permissões vazias e origens de laboratório conferidas |

Reexecutados em 2026-12-02: 392 testes de pacotes aprovados/2 ignorados, nove QA, typechecks e build/gate. Os quatro testes Python de backup pertencem ao lote anterior, com código inalterado; não foram repetidos nesta unidade.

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

Bridge instalado 0.0.22 respondeu à saúde, mas `list_files` continuou vazio nesta retomada. O listener curinga observado na porta 1994 não foi alterado. Restringir ao host e conferir par plugin/servidor antes de qualquer extração privada. Nenhum frame real foi extraído ou original alterado.

Os prints da VPS mostram KVM1, 1 vCPU, 4 GB RAM, 50 GB, Ubuntu24.04 LTS e backup semanal. Não houve SSH, inventário, benchmark, restore ou deploy. Dimensionamento, backup externo, direitos do acervo e domínio serão tratados nas fases correspondentes.

Na F0, a pasta inicial não tinha Git; o responsável autorizou inicialização, organização dos commits e push para o remoto indicado. A entrega documental de 14 Markdown e dois arquivos Git foi verificada naquela etapa (55 links locais). Testes/contagens daquele histórico não descrevem o código atual. Não houve economia de tempo ou compatibilidade comercial medida.

## Próximas ações autorizadas

Próxima unidade proposta da F1: transporte nativo pela extensão/clipboard com fixture exportada do editor, captura, remapeamento de mídia/globals e conflitos. A hero autorizada e o Bridge local já foram usados; ampliar a prova assistida não equivale a homologar o transporte. Registrar matriz, segurança e falhas reais. Encerrado este módulo da hero, apresentar o resultado ao responsável e aguardar a próxima unidade, preservando autorizações posteriores.

Ao fechar F1, apresentar evidências e aguardar aprovação para F2. Não reabrir decisões já aprovadas. Login Google com convites pertence à F2; não há auth/banco comercial neste lote.

## Evidências finais da retomada — 2026-12-01

A [matriz nativa](../apps/extension/NATIVE_PANEL.md) passou 4/4: Chrome158.0.8127.89 e Edge158.0.4370.45 × Free/PRO Elements4.4.2, perfis temporários isolados por par, entrada real CDP. Foco inicial/restaurado, Tab/Shift+Tab sem prisão, Escape/Fechar/ícone, diagnóstico terminal, ausência fora do editor/iframe, viewport, semântica/contraste claro-escuro/reduced motion e remoção após navegar/desinstalar foram observados. Modelo vazio com hash inalterado; nenhuma edição/publicação. [JSON sanitizado](../apps/extension/evidence/native-panel-2026-12-01.json) versionado; dados brutos ignorados.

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
