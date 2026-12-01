# WebMaster — relatório de qualidade da PoC

Data: 2026-12-01, America/Sao_Paulo. Lote inicial da frente independente de Qualidade/Segurança. Base inspecionada: `afed06dec2d8520abbd064e0086799d109a2c906` (`integration/fase-1`). Branch desta entrega: `test/poc-quality`.

**Resultado: revisão estática concluída; execução da PoC bloqueada. Nenhum dos casos T01–T19 passou ou falhou por execução neste lote.** As observações abaixo são sobre o código e os documentos da base, não sobre o trabalho ainda não integrado das outras frentes.

## Escopo e interrupção por quota

A propriedade desta frente limita-se a `tests/poc/**` e a este relatório. Foram lidos [AGENTS](../AGENTS.md), [README](../README.md), [DECISIONS](DECISIONS.md), [PROJECT_STATUS](PROJECT_STATUS.md), [DEVELOPMENT_PLAN](DEVELOPMENT_PLAN.md), [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md), [SPEC](../SPEC.md), [ARCHITECTURE](../ARCHITECTURE.md), [ROADMAP](../ROADMAP.md) e os documentos de integração [Elementor](ELEMENTOR_INTEGRATION.md) e [Figma](FIGMA_INTEGRATION.md).

A consulta inicial `get_usage_limits` desta sessão retornou, no bucket `codex`, `primary.windowDurationMins = 300` e `usedPercent = 52`: **48% restante na janela de cinco horas**. O limiar aprovado já havia sido atingido antes de qualquer implementação de testes. A coordenação confirmou posteriormente a interrupção de novas implementações. A consulta de encerramento retornou `usedPercent = 63`, ou **37% restante**. A janela semanal não foi usada para decidir a parada.

Foi concluída somente esta unidade documental de revisão/checkpoint. Não foram criados harness, fixtures executáveis, configuração Playwright ou testes novos; `tests/poc/**` permanece sem entregas. Nenhuma dependência foi instalada, nenhum consumidor foi implementado e nenhuma API paga ou crédito extra foi ativado. A continuação por Claude Code depende da autenticação da assinatura, conforme informado pela coordenação, sem nova tentativa de login nesta frente.

## Revisão do contrato

Fonte primária local: [packages/contracts/src/index.ts](../packages/contracts/src/index.ts), linhas 1–64 na base acima. O comentário das linhas 57–59 limita expressamente `parsePocComponent` à validação de estrutura. Esse limite deve ser preservado em chamadas, mensagens e relatórios: **parse aceito não autoriza inserção nem certifica conteúdo seguro ou integração homologada**.

Por leitura do código, há separação entre `schemaVersion`, versão do documento Elementor e versões do ambiente; enums distintos de provider; objetos externos estritos; ID/nome limitados; até 100 assets e 100 requisitos; checksum em formato hexadecimal e bloqueio de caminhos relativos comuns perigosos. Isso descreve regras presentes, sem afirmar execução ou suficiência de segurança.

As prioridades abaixo indicam o momento de tratamento: **P1** antes de consumir pacote não confiável ou escrever no editor; **P2** antes de conferir portabilidade/homologação ao pacote. São lacunas ou pré-condições da integração; não há exploração runtime reproduzida nesta entrega. A coordenação decide se a regra pertence ao contrato ou a um consumidor estreito; esta frente não alterou contratos.

## Path traversal e arquivos de pacote

**Q01 — P1: a validação textual do caminho não encerra a segurança de extração.** Linhas 12–17 recusam `/` inicial, barra invertida, segmentos vazios/`.`/`..` e esquema no início. Não há filtro de NUL/caracteres de controle ou de nomes ambíguos no Windows. Exemplos para revisar: `assets/a\u0000.png` (escape representa um NUL), `assets/a.png:stream`, `assets/CON.png` e segmentos com ponto/espaço final. Conforme o filesystem, podem causar erro, aliases ou acesso a stream; não foi demonstrada fuga de diretório.

`assets/%2e%2e/secret.png` também não é recusado por essas condições. É caminho literal enquanto não houver decodificação; torna-se vetor de traversal se um consumidor o decodificar posteriormente. Não afirmar exploração sem esse consumidor. Definir uma única representação canônica; rejeitar ambiguidades antes de usar o nome e comprovar contenção do destino resolvido no diretório de staging. Testar também colisões por caixa/normalização no sistema realmente usado.

O contrato não abre ZIP nem acessa filesystem. Symlinks, entradas duplicadas, expansão e contagem de arquivos dependem do leitor de pacote, ausente nesta base. Comparar bytes gravados com os efetivamente validados; não usar o nome original como caminho final nem confiar em checksum/MIME declarados. Não extrair os vetores em diretórios reais durante a preparação.

**Q02 — P2: identidade e referências de assets não têm verificação cruzada.** Linhas 40–46 permitem IDs/caminhos repetidos e não conferem se referências do documento/tokens correspondem a assets disponíveis. Antes de remapear, testar colisão, referência ausente e dois IDs apontando ao mesmo arquivo. Falha deve preservar o documento e identificar artefatos já criados; não escolher silenciosamente um asset pela ordem do array.

## Limites e payloads ativos

**Q03 — P1: limites globais de trabalho não estão neste parser.** `content` só tem mínimo (linha 37); `page_settings` e `tokens` aceitam valores arbitrários (linhas 36/46); `fileKey`, `nodeId`, versões e `capabilities` também não têm todos os limites de tamanho/contagem (linhas 4–9/26–27). O máximo de 100 assets não limita bytes, pixels ou expansão. Há risco de consumo excessivo se o consumidor tratar o parse como barreira completa.

Aplicar limites de bytes antes de ler/parsear todo o input e limites de nós/profundidade antes de percorrer ou mutar o editor. Os valores iniciais já constam na [arquitetura](../ARCHITECTURE.md#7-arquivos-mídia-e-independência): pacote 25 MiB comprimido/100 MiB expandido/500 entradas; payload 5 MiB/5.000 nós/profundidade 50; imagem 8 MiB/25 megapixels; SVG 1 MiB. São propostas a calibrar, não medidas ou proteção comprovada. Preparar limites exatos e imediatamente acima, inclusive UTF-8 multibyte, árvore profunda e expansão, sem alocar cargas gigantes no processo principal.

**Q04 — P1: estrutura aceita conteúdo que exige validação semântica separada.** `z.unknown()` e registros internos não verificam tipos de nós, HTML, handlers, URLs, CSS, SVG ou código ativo. `mimeType` aceita SVG e `sha256` verifica somente a representação textual (linhas 36–46). Não há inspeção de bytes, sanitização, política de referências externas ou validação de capacidades nesse arquivo.

Antes da inserção, o adaptador deve recusar nó não suportado, execução genérica, URL perigosa e conteúdo ativo fora do subconjunto aprovado. O leitor de assets deve validar bytes e sanitizar SVG, verificando referências externas e dimensões. Não é necessário proibir todo texto que contenha a palavra “script”; a política deve atuar sobre os campos e formatos efetivamente consumidos. Snippet continua conteúdo para cópia. Estes pontos são obrigações dos consumidores já previstas na arquitetura, sem consumidor auditável nesta base.

## Free, PRO Elements e Pro oficial

O contrato distingue `free`, `pro-elements`, `elementor-pro` e `unknown` no ambiente; requisitos não permitem `unknown` (linhas 3–10/47–50). Isso evita o rótulo ambíguo `pro`, mas não detecta instalação nem compara requisitos com capacidades. **Q05 — P1: o parse não é uma decisão de compatibilidade.** Um pacote que declara exigir Pro pode passar no parser independentemente do destino Free; a decisão deve ocorrer antes da mutação. `family: atomic` também é declaração, não prova de árvore Atomic válida.

Não identificar Pro oficial só por constante/versão que PRO Elements possa reproduzir. Registrar origem do pacote instalado, slug/identidade, versão exata e capacidades observadas. Se não houver prova, conservar `unknown` e recusar capacidades não demonstradas. Não inferir equivalência entre providers ou instalar plugin auxiliar para contornar a lacuna.

| Matriz a executar em origens A/B distintas | Chrome | Edge | Versões e procedência |
| --- | --- | --- | --- |
| Elementor Free | Não executado — bloqueado | Não executado — bloqueado | Não verificadas nesta frente |
| Free + PRO Elements | Não executado — bloqueado | Não executado — bloqueado | Não verificadas nesta frente; não equivale a Pro oficial |
| Free + Elementor Pro oficial | Não executado — bloqueado | Não executado — bloqueado | Ambiente separado, homologação posterior prevista |

Em cada execução registrar OS/build, browser/build, WordPress/PHP/tema, Core/companion/addons com origem e versão, Atomic/capacidades, permissões de edição/mídia, build da extensão e assinatura do mecanismo realmente usado. A fixture sintética de teste de contrato não certifica que seu `elType` existe em um editor instalado.

## Mensagens da ponte e fronteiras MV3

O arquivo inspecionado só exporta schemas de componente/ambiente: não há contrato de mensagem da ponte, remetente/origem/frame, correlação, timeout ou idempotência. `apps/` não contém implementação versionada na base inspecionada. Isso é **pré-condição pendente**, não defeito atribuído a uma extensão que não foi revisada.

Quando houver interface concreta, preparar testes negativos para: origem sem consentimento, frame/remetente incorretos, mensagem da página tentando se passar por worker, comando desconhecido, campos extras, resposta sem solicitação/atrasada, correlação reaproveitada, carga excessiva e repetição concorrente da mesma operação. Conferir rejeição antes de efeitos e um único efeito para repetição idempotente; não assumir semântica de comandos ainda inexistentes.

Revisar o caminho inteiro service worker → content script isolado → MAIN. Nonce/correlation ID da ponte não autentica página hostil. Mensagem MAIN não deve abrir proxy privilegiado de URL/código. Conferir ausência de segredo SaaS/IA e de envio indevido de cookies/senhas/nonces WordPress, lógica empacotada, permissões mínimas e consentimento por origem. Nenhuma dessas propriedades foi verificada em tráfego ou manifesto neste lote.

## Persistência, recuperação e independência

JSON aceito, mock de comando e DOM parecido não demonstram persistência. T03–T13 exigem modelo nativo real e readback após salvar, fechar e reabrir; execução em dois sites com attachment IDs distintos; globals conflitantes inventariados antes/depois; falha de upload; undo/redo conforme capacidade; repetição de operação sem duplicação; ausência de autopublicação.

Para T13 desativar extensão, bloquear as origens WebMaster efetivamente identificadas, evitar sucesso por cache e verificar frontend e edição. Registrar mídia inline/background, fontes, classes, variáveis e interações locais; URL temporária/privada necessária reprova independência. Restaurar somente artefatos identificados do teste, preservando globals/mídia preexistentes. Não houve mutação, salvamento, upload, bloqueio de rede ou restauração de laboratório nesta frente.

## Regras de evidência

**Q06 — P2: o pacote pode autodeclarar evidência sem comprovante.** `evidence.status` aceita `lab-verified` e notas vazias (linhas 51–54); `source.kind: figma` não exige `fileKey`/`nodeId` (linhas 23–28). São declarações de input, insuficientes para aprovar compatibilidade ou alegar frame real. Não promover um pacote por esses campos; o relatório revisado deve apontar execução, ambiente, origem e artefatos verificáveis. Definir na coordenação como separar declaração importada e verificação local confiável, sem criar backend comercial nesta fase.

Cada registro real deve conter caso, fixture e hash do pacote/build, etapas, resultado esperado/observado, ambiente exato, API/mecanismo encontrado, data, limitações, evidência da árvore/editor/frontend e logs sanitizados. Distinguir revisão estática, teste unitário, integração e E2E. Mock só comprova a unidade exercitada. Não anexar segredo, arquivo de cliente, asset pago ou dump integral de tráfego/armazenamento.

Para F06, exigir arquivo/frame autorizado e par Bridge/plugin registrado, transporte restrito ao host e ferramentas efetivamente presentes; `list_files` vazio não prova acesso. Não houve consulta Bridge, extração nem alteração Figma nesta frente. O bloqueio de arquivo/frame e o listener curinga são registros anteriores em [PROJECT_STATUS](PROJECT_STATUS.md), sem nova verificação ou mitigação aqui.

Comparação visual usa [SPEC RF14](../SPEC.md#rf14--validação-visual-e-responsiva): referência e render real nas mesmas medidas, 1440/768/390 e largura intermediária, tolerâncias/adaptações declaradas, sem aprovação só por pixel diff. Conferir teclado/foco, semântica, contraste e reduced motion. Screenshot e HTML aproximado não satisfazem preview interativo real.

## Matriz T01–T19

Estados e ações são os do [plano de PoC](PROOF_OF_CONCEPT.md#7-casos-de-teste). Os requisitos de evidência abaixo preparam a execução; **não são resultados obtidos**. “Bloqueado” identifica pré-requisito ausente para esta frente, sem concluir inviabilidade técnica.

| Caso | Fixture | Estado neste lote | Evidência necessária / bloqueio |
| --- | --- | --- | --- |
| T01 | F01 | Não executado — bloqueado | Extensão e editor reais; origem consentida versus não consentida, fora do editor e capacidades. |
| T02 | F01 | Não executado — bloqueado | Painel em editor real; isolamento, instância única, cleanup, resize, Tab/Escape e restauração de foco. |
| T03 | F01 | Não executado — bloqueado | Sites A/B; clipboard nativo, árvore e referências reais após colar. |
| T04 | F01 | Não executado — bloqueado | Adaptador/API concreta; destino selecionado, readback e um efeito para operação repetida. |
| T05 | F01 | Não executado — bloqueado | Texto/gap/tipografia alterados pelos controles nativos após inserção real. |
| T06 | F02/F05 | Não executado — bloqueado | Globals de A/B inventariados; colisão, mapa e valores preexistentes preservados. |
| T07 | F02 | Não executado — bloqueado | Breakpoints, hover e focus no editor e render persistido. |
| T08 | F03 | Não executado — bloqueado | Bytes autorizados, upload real, IDs A/B distintos, inline/background e falha de upload. |
| T09 | F05 | Não executado — bloqueado | Seleção real, pacote capturado e reinserção; assets/globals recuperados e lacunas. |
| T10 | F04 | Não executado — bloqueado | Matriz Free/PRO Elements/Pro oficial separada; recusa/fallback e dependência observados. |
| T11 | F01/F02/F03 | Não executado — bloqueado | Undo/redo real e recursos associados; registrar limitação se capacidade faltar. Não marcar não aplicável por falta de ambiente. |
| T12 | F01–F05 | Não executado — bloqueado | Salvar por ação do usuário, fechar/reabrir editor/frontend e comparar estrutura/globals/mídia. |
| T13 | F01–F05 | Não executado — bloqueado | Extensão desativada, rede/cache controlados; frontend e edição sem dependência WebMaster. |
| T14 | F06 | Não executado — bloqueado | Frame real autorizado/conectado, Bridge seguro, pacote extraído e seção nativa renderizada. |
| T15 | Pacotes negativos a preparar | Não executado — bloqueado | Revisão estática Q01–Q05 apenas; faltam consumidor, ponte e execução negativa com documento preservado. |
| T16 | F01/F03 e mensagens | Não executado — bloqueado | Tráfego/mensagens/storage dos contextos reais; revisão de contrato não prova ausência de vazamento. |
| T17 | F02/F06 | Não executado — bloqueado | Referência e frontend reais em quatro larguras; acessibilidade/reduced motion e adaptações declaradas. |
| T18 | Casos anteriores | Não executado — bloqueado | Build e versões exatas de Chrome e Edge; repetir por navegador sem extrapolar resultado. |
| T19 | Biblioteca de fixtures | Não executado — bloqueado | UI real, screenshots leves e preview Elementor interativo sob demanda identificado. |

Contagem: **0 passou, 0 falhou, 19 não executados/bloqueados, 0 não aplicáveis**. F01–F06 são identificadores do plano, sem fixture homologada por esta frente. O gate central de F1 continua aberto; não há evidência para solicitar aprovação de F2.

## Evidências e comandos executados

Executados neste worktree:

- `git status --short --branch`, `git rev-parse HEAD`, `git branch --list` e `git ls-tree -r --name-only HEAD packages tests apps infra`: base identificada, checkout inicialmente limpo/destacado e somente pacote de contratos versionado nessas áreas.
- `git switch -c test/poc-quality afed06d`: branch de qualidade criada no worktree atribuído; não houve merge, push ou alteração de remoto.
- `Get-Content`/`rg` nos arquivos acima e leitura numerada do contrato: revisão estática, incluindo os testes de contrato existentes.
- `Test-Path node_modules`, `Test-Path packages/contracts/node_modules` e `Test-Path pnpm-lock.yaml`: todos `False` na inspeção deste checkout.
- `node --version`: `v24.11.1`. O shim pnpm aponta para Corepack; a versão efetiva de pnpm não foi invocada/verificada.
- `git diff --exit-code afed06d -- packages/contracts package.json pnpm-workspace.yaml`: sem diferenças antes desta entrega documental.

O manifest raiz declara `pnpm@12.25.1`, TypeScript `7.0.2` e Vitest `5.1.2`; contratos declaram Zod `4.6.7`. Isso é metadado do repositório, não confirmação de instalação/disponibilidade dessas versões. Nenhuma consulta a registry ou instalação foi feita.

**Não executados:** Vitest, typecheck, build, Playwright, integração WordPress/storage, testes de segurança em runtime, visual/a11y e regressão de navegador. O arquivo `packages/contracts/src/index.test.ts` foi lido, mas sua existência não comprova aprovação; dependências/lockfile ausentes e o limiar de quota impediram preparar nova execução. Os scripts `test`/`typecheck` existem no pacote de contratos; não há comando E2E concreto a anunciar neste checkout.

Verificação documental executada com Node nativo, sem instalar toolchain ou salvar um harness: **17 links locais/âncoras verificados, T01–T19 presentes uma vez cada, estados bloqueados conferidos, tabelas com quatro colunas e nenhum erro de encoding/whitespace detectado**. O processo encerrou com código 0. `git status` e a lista de não versionados mostraram somente este relatório. A revisão de diff/staging é a checagem final antes do commit. Nada disso equivale a teste da aplicação; não houve checagem HTTP de links externos.

## Checkpoint para coordenação e Claude

- Worktree: `C:\Users\henri\.codex\worktrees\c03b\web-master`; branch: `test/poc-quality`; base: `afed06dec2d8520abbd064e0086799d109a2c906`. O commit da entrega será informado no retorno final, sem hash autorreferente no documento.
- Arquivo entregue: somente `docs/POC_TEST_REPORT.md`. Contratos, implementação, raiz/lockfile e estado compartilhado não foram editados. Não há testes novos a migrar.
- A coordenação deve registrar no [estado compartilhado](PROJECT_STATUS.md) os bloqueios: dependências/lockfile ainda ausentes nesta base; integração da extensão e laboratórios pendente para revisão; arquivo/frame e mitigação Bridge sem evidência nova; transição de executor acionada e autenticação Claude pendente. Esta frente não tem propriedade para editar esse documento.
- Próxima unidade: a coordenação decide/responde Q01–Q06 e fornece o commit integrado de consumidores/protocolo e o ambiente concreto. Claude autenticado pode então preparar em `tests/poc/**` testes negativos de limites, caminhos, conteúdo ativo, compatibilidade e mensagens com essas interfaces. Não criar adaptador falso nem espelhar o parser para produzir testes verdes.
- Depois executar os testes unitários disponíveis com dependências fixadas pelo coordenador e registrar comandos/resultados reais; preparar Playwright somente quando houver extensão/build, URLs de laboratório, capacidades e mecanismo de carregamento concretos. Serializar escritas em globals/documentos do laboratório.
- Obter snapshot/backup, versões/procedência e frame autorizado com Bridge local seguro antes dos casos correspondentes. Homologar Free/PRO Elements/Pro oficial separadamente. Exigir T03/T04/T06/T08/T12/T13/T14/T15/T16 reais para avaliar o risco central, mantendo os demais critérios do plano.

Este checkpoint encerra o lote de revisão; não autoriza F2, deploy, publicação em cliente, plugin auxiliar, autenticação comercial ou API paga.
