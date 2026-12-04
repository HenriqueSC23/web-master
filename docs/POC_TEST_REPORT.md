# WebMaster — relatório de qualidade da PoC

Data: 2026-12-01, America/Sao_Paulo. Lote inicial da frente independente de Qualidade/Segurança. Base inspecionada: `afed06dec2d8520abbd064e0086799d109a2c906` (`integration/fase-1`). Branch desta entrega: `test/poc-quality`.

**Resultado atual: piloto nativo parcial integrado em 2026-12-03, descrito no [lote 8](#lote-8--piloto-nativo-de-inserção-e-captura). Q07/Q08/Q09 resolvidos nos invariantes verificados; 9 testes normais aprovados, sem falhas esperadas ou ignorados, e typecheck QA aprovado no [lote 5](#lote-5--validação-final-de-q07q09).** Nenhum T01–T19 integralmente aprovado; T01/T02/T15/T18 continuam parciais. A hero ganhou prova nativa assistida e recortes parciais de T05/T07/T11/T12/T13/T14/T17 no [lote 7](#lote-7--hero-integrada-e-revalidação-coordenadora). Os lotes anteriores preservam seus próprios estados, bases e limitações; suas contagens não substituem o resultado atual.

**Lote 6 (2026-12-02):** revisão estática da HERO assistida (`8b56e76`/`a34bf8a`), com Q10/Q11 registrados como P3 do helper; baseline histórico, sem reexecução. As correções posteriores foram verificadas no lote 7. Ver [lote 6](#lote-6--revisão-estática-da-hero-assistida-extensão).

**Atualização do lote 2 (Claude Code, base `87d82c4c359ba6cd1f06fa76ed263abf5a3d4454`):** com delegação expressa da coordenação para `packages/contracts/**` neste lote, Q01–Q03 foram tratados no contrato e cobertos por testes unitários executados; Q04–Q06 permanecem obrigações de consumidor. Ver [Lote 2 — fronteiras estruturais dos contratos](#lote-2--fronteiras-estruturais-dos-contratos). As seções Q01–Q06 abaixo descrevem a base do lote 1 e são preservadas como histórico da revisão.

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

## Lote 2 — fronteiras estruturais dos contratos

Executor: Claude Code (assinatura). Base: `87d82c4c359ba6cd1f06fa76ed263abf5a3d4454`. Escrita somente em `packages/contracts/src/**` e neste relatório; raiz, lockfile, estado compartilhado e `tests/poc/**` intocados (testes ficam junto ao pacote porque o Vitest do pacote os executa). Nenhuma dependência nova: só Zod 4.6.7 e APIs de plataforma (`TextDecoder`, `Reflect`) disponíveis em Node 24 e Chromium. **Tudo abaixo é teste unitário do contrato com dados sintéticos; não é integração Elementor/Figma nem caso T01–T19.**

### API resultante

| Export | Uso pretendido |
| --- | --- |
| `parsePocComponentJson(input: string \| Uint8Array, limits?)` | Texto/bytes não confiáveis (arquivo do importador, clipboard). Limite de bytes → UTF-8 estrito → varredura léxica de nós/profundidade → `JSON.parse` → checagem do valor → schema. |
| `parsePocComponent(value, limits?)` | Objeto já em memória (structured clone de mensagem, saída do importador). Agora aplica `assertBoundedJsonValue` antes do schema. Assinatura compatível com o lote anterior. |
| `parseBoundedJson`, `assertBoundedJsonValue`, `DEFAULT_PAYLOAD_LIMITS`, `PayloadBoundaryError` (`code`, `pointer`) | Fronteira genérica, independente do domínio Elementor, para outros payloads JSON (ex.: snapshot Figma). |
| `isCanonicalAssetPath`, `mimeTypeForAssetPath`, `assetPathSchema` | Gerar/validar nomes de assets no importador com a mesma regra do parser. |

Falhas de fronteira lançam `PayloadBoundaryError` com código estável e mensagem fixa (sem ecoar conteúdo); falhas de schema continuam `ZodError`. `limits` só pode **reduzir** os padrões; valores acima, negativos ou não inteiros geram `invalid-limits`.

### Contagem precisa dos limites (Q03)

- **Bytes** (padrão 5 MiB = 5.242.880): para texto/bytes, comprimento UTF-8 da entrada recebida, medido antes de decodificar/parsear; para objeto em memória, bytes UTF-8 exatos de `JSON.stringify` compacto, calculados incrementalmente com parada antecipada. Texto com surrogate isolado, UTF-8 inválido/overlong/surrogate codificado ou BOM é recusado (`invalid-encoding`).
- **Nós** (padrão 5.000): todo valor JSON — raiz, objetos, arrays e escalares; chaves de objeto não contam. `[0,…]` com 4.999 elementos passa (5.000 nós); com 5.000 falha.
- **Profundidade** (padrão 50): objetos/arrays aninhados no caminho mais profundo; contêiner raiz = 1, escalar raiz = 0. 50 arrays aninhados passam, 51 falham.
- Passa quando bytes ≤ limite, nós ≤ limite e profundidade ≤ limite. No caminho de texto, nós e profundidade são verificados por varredura linear **antes** de `JSON.parse` (testado com espião: parse não é chamado para 51 níveis ou 5.000 elementos; 500.000 níveis são recusados sem recursão).
- Percurso de objetos é iterativo (pilha explícita, sem recursão). Aceita só `null`, boolean, número finito, string bem formada, array denso com protótipo `Array.prototype` e objeto com protótipo `Object.prototype`/`null` e propriedades de dados enumeráveis. Getters são lidos por descritor e **nunca invocados**; ciclos e referências compartilhadas (`shared-reference`) são recusados; tamanho de array é comparado ao orçamento antes de visitar elementos. Chaves `__proto__`, `constructor` e `prototype` são recusadas em qualquer nível (`forbidden-key`), inclusive quando vindas de `JSON.parse`.
- Limitações: `Reflect.ownKeys` de um objeto já em memória aloca a lista de chaves antes da comparação; Proxy está fora do modelo (entrada deve vir de `JSON.parse` ou structured clone, que não preserva Proxy); quem lê arquivo/stream deve parar após `maxBytes + 1` bytes — o contrato recebe a entrada inteira. Chaves JSON duplicadas no texto (`JSON.parse` mantém a última) **não** são detectadas; risco residual de leitura divergente entre ferramentas, a tratar se um consumidor exibir o texto bruto. Limites de imagem/SVG/ZIP não pertencem a este pacote.

### Caminho canônico (Q01) e unicidade (Q02)

Regra por allowlist, uma grafia por arquivo: segmentos `[a-z0-9._-]` começando e terminando em letra/dígito, até 100 caracteres por segmento, 8 segmentos e 256 caracteres no total; stem de segmento não pode ser dispositivo Windows (`con`, `prn`, `aux`, `nul`, `com0–9`, `lpt0–9`). Consequências testadas por string, sem filesystem: NUL/controles, `%2e%2e` e `%2f` (nada a decodificar), `\`, `C:`/`c:/`/UNC, `:stream`, esquema, `/` inicial, `.`/`..`/segmento vazio/barra final, ponto ou espaço final, hífen ou ponto inicial, maiúsculas (colisão por caixa), acentos NFC/NFD e pontos fullwidth são recusados. A extensão precisa corresponder ao `mimeType` declarado — ainda uma declaração: os bytes devem ser inspecionados pelo leitor.

No pacote: IDs de asset canônicos (`[a-z0-9_-]`, até 80) e únicos; caminhos únicos; caminho usado também como diretório de outro (`a.png` e `a.png/b.png`) recusado, inclusive quando a ordenação separaria os dois; features duplicadas recusadas. Mesmo SHA-256 em caminhos diferentes continua aceito (deduplicação é decisão do consumidor). Campos de linha única (`name`, `label`, `title`, `type`, `version`, `fileKey`, `nodeId`, features, versões e capabilities do ambiente) recusam controles C0/C1 e têm máximos; notas permitem só tab/quebras.

**Não resolvido pelo contrato:** referências do documento/tokens a IDs de asset e unicidade de IDs de elementos dependem do formato da árvore Elementor, que não foi adivinhado. Contenção do caminho resolvido em staging, symlinks, entradas ZIP duplicadas/expansão e colisões do filesystem real continuam obrigações do leitor de pacote.

### Obrigações que continuam nos consumidores (Q04–Q06)

- **Q04 — conteúdo ativo:** `content`, `page_settings` e `tokens` seguem `unknown` limitado. O adaptador da extensão deve aplicar allowlist de `elType`/widgets e campos consumidos, recusar URLs perigosas, HTML/handlers/CSS ativos fora do subconjunto aprovado e validar referências a assets antes de qualquer mutação. O importador deve inspecionar bytes de imagem e sanitizar SVG.
- **Q05 — compatibilidade:** o parser não compara `requirements.provider`/`features` com `EditorEnvironment`. A decisão fica no adaptador, antes da mutação, com provider detectado por evidência (não pela constante de versão) e `unknown` recusando capacidade não demonstrada.
- **Q06 — evidência:** `evidence.status` é **declaração do autor do pacote**. O parse devolve o valor sem promoção nem rebaixamento (teste incluído); nenhuma UI/relatório deve tratá-lo como verificação. Verificação confiável deve ser registro local separado, produzido pelo executor do laboratório, referenciando hash do pacote/build, caso, ambiente e artefatos — não um campo lido do próprio pacote. Não foi criada API de certificação/backend.

### Recomendação de interface para os consumidores

- **Importador Figma (Node):** limitar a leitura do arquivo a `DEFAULT_PAYLOAD_LIMITS.maxBytes + 1` bytes e chamar `parsePocComponentJson(bytes)`; para snapshots Bridge usar `parseBoundedJson` antes do parser próprio. Gerar nomes de asset sintéticos (ex.: `assets/<slug>-<hash curto>.png`) e conferir com `isCanonicalAssetPath`, nunca derivar do nome original. Validar o pacote final com `parsePocComponent` antes de gravar; sempre `evidence.status: 'unverified'`. Resolver destino com `path.resolve(staging, p)` e conferir prefixo `staging + sep` sem decodificar.
- **Extensão:** no service worker, validar mensagens recebidas com `parsePocComponent(value)` (structured clone) ou `parsePocComponentJson(text)` (clipboard) **antes** de repassar à ponte MAIN; a ponte recebe só o pacote validado e o adaptador aplica Q04/Q05. Tratar `PayloadBoundaryError.code`/`ZodError` como recusa sem efeitos e mostrar mensagem genérica; não exibir `pointer` como HTML. Mensagens da ponte devem ter schema próprio com os mesmos limites (sugestão: limites menores por comando).

### Comandos e resultados deste lote

Com `PNPM=C:/Users/henri/.codex/worktrees/wm-integration-fase-1/web-master/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs`:

| Comando | Resultado |
| --- | --- |
| `node $PNPM --version` | `12.25.1` |
| `node $PNPM install --ignore-scripts --lockfile=false` | 39 pacotes reutilizados do store; `pnpm-lock.yaml` sem alteração |
| `node $PNPM --filter @webmaster/contracts test` (antes) | 1 arquivo, 7 testes aprovados |
| `node $PNPM --filter @webmaster/contracts test` (final) | 3 arquivos, 123 testes aprovados (Vitest 5.1.2) |
| `node $PNPM --filter @webmaster/contracts typecheck` | `tsc --noEmit` concluído com código 0 |
| Mutações manuais temporárias (revertidas) | Remover pré-scan, detecção de ciclo, recusa de getter, contagem de escape, nomes Windows, unicidade de ID, conflito de diretório ou limites em `parsePocComponent` fez 1–4 testes falharem em cada caso |

Os 7 testes anteriores continuam passando sem alteração de asserção. Mudanças de comportamento para consumidores: `parsePocComponent` agora recusa payloads acima dos limites, IDs/caminhos não canônicos ou duplicados e controles em campos de linha única. T01–T19 continuam **não executados**.

## Matriz T01–T19

Estados e ações são os do [plano de PoC](PROOF_OF_CONCEPT.md#7-casos-de-teste). A tabela consolida recortes observados até o lote 8; as lacunas não são resultados obtidos. “Bloqueado” identifica pré-requisito ausente para esta frente, sem concluir inviabilidade técnica.

| Caso | Fixture | Estado consolidado após lote 8 | Evidência necessária / bloqueio |
| --- | --- | --- | --- |
| T01 | F01 | Parcial — não aprovado | Evidência da Extensão: painel 4/4 em Chrome/Edge e A/B; ausente no admin fora do editor e iframe de preview. Não homologa capacidades de escrita, outras origens ou todo o caso. QA só inspecionou os artefatos. |
| T02 | F01 | Parcial — não aprovado | Painel 4/4 com foco, Tab/Shift+Tab, Escape, restauração, fechamento/reabertura e cleanup. Q09 passou em unidade independente. Faltam acessibilidade completa, todos os painéis/editor states, UI visível e reload/update; não se atribuiu causa a cada medição antiga. |
| T03 | F01 | Parcial — não aprovado integralmente | Clipboard real do navegador A9/B59 em4/4 Chrome/Edge e dois sentidos; digest/modelo/IDs/save conferidos. Subconjunto sem mídia/globals; redo nativo colide estilos; OS/humano/Pro oficial pendentes. |
| T04 | F01 | Parcial — não aprovado | Fixture sintética nativa inserida pelo botão, raiz e contêiner explícito, readback/duplo clique/cópias distintas em 4/4 Chrome/Edge × A/B. Subconjunto restrito e Pro oficial pendente; não homologa pacotes gerais. |
| T05 | F01 | Parcial — não aprovado | Texto do CTA da hero editado nativamente no lote 7. Gap/tipografia pelos controles e editabilidade completa após transporte continuam pendentes. |
| T06 | F02/F05 | Não executado — bloqueado | Globals de A/B inventariados; colisão, mapa e valores preexistentes preservados. |
| T07 | F02 | Parcial — não aprovado | Hero com variantes responsivas persistidas no lote 7. Hover/focus/breakpoints em toda a matriz e F02 não homologados. |
| T08 | F03 | Não executado — bloqueado | Bytes autorizados, upload real, IDs A/B distintos, inline/background e falha de upload. |
| T09 | F05 | Parcial — não aprovado | Captura temporária de F01 e reinserção em contêiner explícito, 4/4 no lote 8. F05 completa com assets/globals e pacote persistente ainda pendente. |
| T10 | F04 | Não executado — bloqueado | Matriz Free/PRO Elements/Pro oficial separada; recusa/fallback e dependência observados. |
| T11 | F01/F02/F03 | Parcial — não aprovado | Undo/redo da inserção F01 em 4/4, sem colisão de estilos; texto do CTA da hero no lote 7. Mídia/globals, F02/F03 e remoção de recursos não homologados. |
| T12 | F01–F05 | Parcial — não aprovado | F01 salva por Publish explícito e editor reaberto em 4/4, comparação semântica; hero B no lote 7. Não é igualdade de bytes nem persistência de mídia/globals transportados. |
| T13 | F01–F05 | Parcial — não aprovado | F01 anônima/editor sem extensão em 4/4, sem bloqueio de hosts externos nesta jornada. Hero B teve fontes/assets locais com rede externa bloqueada no lote 7; não extrapolar para todos os pacotes. |
| T14 | F06 | Parcial — não aprovado | Hero real autorizada extraída pelo Bridge e montada Atomic assistidamente no B, lotes 6/7. Conversor genérico, fidelidade completa e matriz de transporte não homologados. |
| T15 | Pacotes negativos sintéticos | Parcial — não aprovado | Regressões estruturais e do consumidor nativo aprovadas; clique sintético/postMessage forjado e página protegida recusados em 4/4 no lote 8. Não certifica sanitização universal ou uploads/assets. |
| T16 | F01/F03 e mensagens | Não executado — bloqueado | Tráfego/mensagens/storage dos contextos reais; revisão de contrato não prova ausência de vazamento. |
| T17 | F02/F06 | Parcial — não aprovado | Hero B medida em oito larguras no lote 7, adaptações declaradas. Acessibilidade/contraste/alt e toda a matriz permanecem pendentes; a fixture nativa do lote 8 não certifica responsividade. |
| T18 | Casos anteriores | Parcial — não aprovado | Painel e piloto F01 em Chrome 158.0.8127.89/Edge 158.0.4370.45 × Free/PRO Elements 4.4.2, 4/4. Hero, Pro oficial, UI visível e demais jornadas não homologados. |
| T19 | Biblioteca de fixtures | Não executado — bloqueado | UI real, screenshots leves e preview Elementor interativo sob demanda identificado. |

Contagem consolidada: **0 passou integralmente, 0 falhou integralmente, 14 parciais/não aprovados, 5 não executados/bloqueados, 0 não aplicáveis**. Falhas unitárias abertas não equivalem a um caso de editor integralmente executado. F01–F06 são identificadores do plano; F01 sintética nativa existe no lote 8, sem homologar toda a biblioteca ou F05. O gate F1 continua aberto; não há evidência para solicitar aprovação de F2.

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
- Próxima unidade após o lote 2: quando houver commits de consumidores, adicionar em `tests/poc/**` testes negativos que exercitem o leitor de pacote do importador (leitura limitada, contenção em staging) e o handler de mensagens da extensão (recusa antes de efeitos), reutilizando os vetores do contrato; definir na coordenação o registro local de verificação separado da evidência declarada (Q06) e o schema de mensagens da ponte.
- Depois executar os testes unitários disponíveis com dependências fixadas pelo coordenador e registrar comandos/resultados reais; preparar Playwright somente quando houver extensão/build, URLs de laboratório, capacidades e mecanismo de carregamento concretos. Serializar escritas em globals/documentos do laboratório.
- Obter snapshot/backup, versões/procedência e frame autorizado com Bridge local seguro antes dos casos correspondentes. Homologar Free/PRO Elements/Pro oficial separadamente. Exigir T03/T04/T06/T08/T12/T13/T14/T15/T16 reais para avaliar o risco central, mantendo os demais critérios do plano.

Este checkpoint encerra o lote de revisão; não autoriza F2, deploy, publicação em cliente, plugin auxiliar, autenticação comercial ou API paga.

## Lote 3 — integração e verificação inicial de navegador pela coordenação

Data 2026-12-01. Unidades integradas por squash: contratos `b6cdf29`, extensão `3e52d02` (build de origem `333a2d5`), importador `b36afd2`, laboratório `3742e27`. As evidências dos lotes anteriores descrevem seus próprios checkouts e momentos.

No checkout de integração: instalação pinada com lockfile, `prepare:wxt`, testes recursivos (123 contratos + 144 extensão + 80 importador = **347 aprovados e 1 ignorado**), typecheck dos três pacotes e build/gate do manifest com código zero. A primeira tentativa sem tipos WXT gerados falhou; a sequência preparada passou. Symlink de arquivo ficou ignorado por privilégio Windows; o teste de junção de diretório foi executado. Fixture e CLI continuam sintéticas, sem frame real.

O laboratório tem WP7.1.5/PHP8.3.37/Core4.4.2: A Free, B Free+PRO Elements4.4.2. Atomic ativo no inventário e paleta Atomic visível no editor. Bootstrap/repetição/check aprovados pela frente responsável; não homologam operações nativas. Credenciais/estado permanecem no checkout operacional de qualidade, ignorados; código e procedência em [POC_LAB](POC_LAB.md).

A coordenação usou Chrome158.0.8127.89 e Edge158.0.4370.45 reais em modo headless, perfis temporários isolados do perfil pessoal, CDP em loopback, extensão desempacotada e autenticação pelo formulário WP nativo. Sem inserir/capturar ou publicar. As chamadas `Extensions.loadUnpacked`/`triggerAction` são APIs de teste do navegador, não APIs de inserção Elementor. Fontes técnicas consultadas em 2026-12-01: [protocolo Extensions](https://github.com/ChromeDevTools/devtools-protocol/blob/master/pdl/domains/Extensions.pdl) e [match patterns Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns).

| Caso relacionado | Evidência parcial observada | O que falta / problema |
| --- | --- | --- |
| T01 | Build aceita nos dois browsers; painel no editor real A; Edge também B; ausência em admin fora do editor | Completar negativos em origens/frames e matriz de capacidades; não aprovado |
| T02 | Instância única; abrir/reabrir e fechar no Edge; limites visuais da plataforma em 1440/768/390 dentro do viewport | Chrome: foco inicial falso e Escape não concluiu durante overlay de onboarding/carregamento. Edge A: foco não restaurado. Causa não isolada; revisão atribuída à frente Extensão. Manual de teclado/contraste/cleanup pendente |
| T18 | Parte do painel executada nos dois navegadores; Chrome interrompido em A, Edge cobriu A/B | Parcial — não aprovado | Painel e piloto F01 em Chrome 158.0.8127.89/Edge 158.0.4370.45 × Free/PRO Elements 4.4.2, 4/4. Hero, Pro oficial, UI visível e demais jornadas não homologados. |

O harness inicial retornou ao ver o texto temporário `Observando…`, medindo tabela cedo demais em A; a screenshot posterior já contém a tabela. Esse registro não é falha comprovada da ponte. Em B/Edge, a tabela veio na medição e mostrou as versões4.4.2. Diagnóstico da página permanece não confiável: o provider real é conhecido pelo inventário do laboratório, não por `elementorPro.config.version`.

T01/T02/T18 são parciais; os demais testes de integração e o gate F1 permanecem abertos. Não houve teste responsivo de template nem comparação Figma, persistência, mídia, globals, undo/redo ou independência. Imagens/perfis/relatórios brutos ficam em área local ignorada, sem segredos nos commits. Não aprovar F2 com essa evidência.

A revisão nativa subsequente começou a ler esses registros e foi interrompida pela resposta de limite de cinco horas do Claude (100%, sem overage, reset informado às23h50 de 2026-12-01, America/Sao_Paulo), antes de nova execução/correção. Checkpoint preservado; não há novo resultado de teste a promover. O Codex continua abaixo do limiar autorizado para novas implementações; a coordenação apenas concluiu preservação e verificações.

## Lote 4 — QA independente dos consumidores integrados

Retomada em 2026-12-01, aproximadamente 19h40–19h43, America/Sao_Paulo, no worktree `C:/Users/henri/.codex/worktrees/c03b/web-master`, branch `test/poc-quality`, base `38d11b5`. A coordenação informou Claude indisponível e nenhuma sessão ativa; a exceção de executor de `9793d66` autoriza esta unidade Codex. Quota consultada: 92% restante na abertura e 68% após a execução; sem reset, overage ou API paga.

A revisão usa consumidores integrados: extensão originada em `333a2d5`, importador originado em `ac37b76` (squash `b36afd2`) e contratos `b6cdf29`. Não incorpora correções posteriores em andamento nas outras branches. Escritas restritas a `tests/poc/**` e este relatório. Nenhum navegador, editor, volume, segredo do laboratório ou Figma foi operado nesta unidade.

### Achados reproduzidos

Todos os arquivos da reprodução são temporários próprios e sintéticos. Prioridade P2: corrigir os fluxos correspondentes, sem alegação de exploração remota ou fuga de pacote por nome de caminho.

| Achado | Fonte e linhas na base revisada | Reprodução e impacto | Encaminhamento |
| --- | --- | --- | --- |
| **Q07 — P2: `--force` trunca arquivo ligado por hard link** | [run.ts](../packages/figma-import/src/run.ts), 63–69 | Arquivo sentinela fora de `out`, hard link em `out/qa-hero.component.json`, `writeOutputs(..., true)`: a sentinela passa a conter o componente JSON. Não exige privilégio de symlink Windows. Diretório previamente manipulado + uso explícito de `--force` podem causar perda de outro arquivo acessível ao processo. | Frente Figma atribuída pela coordenação. Usar saída nova/exclusiva ou publicação que não trunque inode existente; contenção lexical não resolve alias. Até corrigir, usar diretório novo por execução e evitar `--force` em saídas reaproveitadas. |
| **Q08 — P2: componente antigo junto do novo diagnóstico recusado** | [run.ts](../packages/figma-import/src/run.ts), 63/68–70 | Gravar conversão sintética válida; depois converter variante com frame mobile, realmente recusada pelo conversor, e gravar no mesmo id com `force: true`. Diagnóstico vira `refused`, componente anterior permanece. Consumidor que leia só `.component.json` pode tomar resultado antigo por atual. | Frente Figma atribuída. Manter o par coerente por nova geração ou recusar substituição incompatível, preservando dados anteriores; não apagar conteúdo arbitrário do usuário. |
| **Q09 — P2: foco anterior dentro de Shadow DOM não retorna** | [panel-controller.ts](../apps/extension/src/panel-controller.ts), 27–33/43–45 | Em happy-dom, focar input num Shadow DOM preexistente, abrir e fechar painel. O controller captura o host via `document.activeElement`, não o input profundo; restauração não retorna ao input. | Frente Extensão atribuída. Capturar/restaurar cadeia de foco válida e testar browsers. Reprodução em DOM simulado: **não identifica a causa** do foco/Escape inconclusivo do lote 3 nem prova comportamento em iframe. |

Os três invariantes desejados estão em `it.fails`: **falha esperada significa bug aberto**. Código zero do Vitest confirma reprodução, não nove proteções aprovadas. Setup e efeitos observados ficam no `beforeEach`, fora da asserção invertida; erro de setup não conta como falha esperada. Após corrigir, os testes darão passagem inesperada e deverão ser promovidos a `it` normal com revisão.

### Leitura e escrita de pacote

[package-boundaries.test.ts](../tests/poc/package-boundaries.test.ts) chama `readBounded`, `loadAndConvert` e `writeOutputs` reais. Três verificações aprovadas: leitura para em `maxBytes + 1`, comprovada pela próxima leitura no mesmo handle; diretório com sufixo `.json` é recusado; tentativa sem `force` preserva ambos os arquivos anteriores. Outras duas reproduzem Q07/Q08. A variante recusada passa pelo leitor, schema e conversor existentes; não é resultado fabricado.

Revisão de [assets.ts](../packages/figma-import/src/assets.ts), 38–78: caminho canônico, realpath, recusa de alias/symlink, arquivo regular, inode/device e leitura limitada presentes. Suíte existente de junção/SVG/limites passou neste checkout; symlink de arquivo permanece ignorado por privilégio Windows. Assinatura/hash não comprovam estrutura/pixels. Geração de imagem continua recusada, sem upload a auditar; modificação local concorrente permanece fora da garantia declarada.

Q04/Q05/Q06 continuam obrigações de futuro consumidor de inserção: allowlist semântica/conteúdo ativo, requisitos por capacidade/provider e evidência local separada da declaração do pacote. Não foi encontrado nem inventado endpoint de inserção; não se atribui vulnerabilidade de escrita nativa a consumidor inexistente.

### Protocolo, cleanup e confiança

[bridge-lifecycle.test.ts](../tests/poc/bridge-lifecycle.test.ts) usa host/cliente reais e a `FakeWindow` existente, sem clone de parser. Três testes unitários aprovados:

- Comando de inserção desconhecido, campo extra e outro frame são recusados antes do handler, sem consumir o orçamento de uma requisição válida. Disposer do host interrompe novas respostas.
- Descartar cliente resolve pendência como `disposed`, remove seu listener/timers e ignora resposta posterior. Host MAIN permanece até seu disposer/reload: limitação de [bridge-host.ts](../apps/extension/src/bridge-host.ts), 28–31, observada no teste, sem certificação de invalidação WXT real.
- Sem host, mensagem forjada pela própria página, com origem/frame/id pendente corretos, é aceita como observação. **Confirma confiança limitada já documentada**, não falha a resolver com nonce. Versão forjada não distingue PRO Elements/Pro oficial nem autoriza capacidade; a UI já mostra observação não verificada.

O hook do content script remove listener runtime e descarta controller/cliente ([entrypoint](../apps/extension/entrypoints/editor.content/index.tsx), 56–60), por revisão estática. Não foi testada navegação, reload/desativação WXT ou acumulação de hosts no browser. Q09 está em [focus-lifecycle.test.ts](../tests/poc/focus-lifecycle.test.ts), usando happy-dom existente. Foco inicial, Escape, contraste e teclado real seguem com a frente Extensão; nenhum browser concorrente foi aberto.

### Checagem adicional — versão mínima do navegador

Pedido separado: portas explícitas em `matches` versus `minimum_chrome_version: '111'` ([wxt.config.ts](../apps/extension/wxt.config.ts), 12–13). Fontes primárias consultadas em 2026-12-01:

- [Chrome atual](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns) descreve porta opcional; isso isoladamente não data suporte.
- Na tag Chromium **111.0.5563.64**, [content_scripts_handler.cc](https://github.com/chromium/chromium/blob/111.0.5563.64/extensions/common/manifest_handlers/content_scripts_handler.cc#L102) chama `ParseMatchPatterns`; [content_script_utils.cc](https://github.com/chromium/chromium/blob/111.0.5563.64/extensions/common/utils/content_script_utils.cc#L161) usa `URLPattern::Parse` e guarda o padrão. [url_pattern.cc](https://github.com/chromium/chromium/blob/111.0.5563.64/extensions/common/url_pattern.cc#L247) separa/valida porta numérica; linhas 693–705 comparam porta no matching.

**Inferência limitada:** o parser de content scripts do Chromium 111 já contém esse suporte; não foi encontrado fundamento para alerta de incompatibilidade por portas ou alteração do manifest. Chromium 111 não foi executado, nem o conjunto da extensão nele. Cobertura runtime continua parcial: Chrome **158.0.8127.89** e Edge **158.0.4370.45**, do lote 3. Não homologar 111–157 por leitura de fonte.

### Comandos e resultados

Node `24.11.1`, pnpm `12.25.1`, Vitest `5.1.2`, TypeScript `7.0.2`, happy-dom `21.0.4`. Distribuição local disponível; sem Corepack global:

```powershell
$qaPnpm = 'C:/Users/henri/.codex/worktrees/wm-integration-fase-1/web-master/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs'
node $qaPnpm --version
node $qaPnpm install --offline --frozen-lockfile --ignore-scripts
node $qaPnpm --config.verify-deps-before-run=false --filter @webmaster/extension prepare:wxt
node $qaPnpm --config.verify-deps-before-run=false exec vitest run --config tests/poc/vitest.config.ts
node $qaPnpm --config.verify-deps-before-run=false exec tsc --noEmit -p tests/poc/tsconfig.json
node $qaPnpm --config.verify-deps-before-run=false -r --if-present test
```

| Verificação | Resultado real |
| --- | --- |
| Instalação offline/frozen/scripts desativados | Código 0; 123 pacotes reutilizados, nenhum download |
| Primeira execução QA sem tipos WXT | Dois arquivos não carregaram por `.wxt/tsconfig.json` ausente; não foi aprovação. Testes de I/O rodaram. |
| `prepare:wxt` | Código 0; tipos gerados ignorados |
| QA final após preparação | **3 arquivos: 6 aprovados + 3 falhas esperadas; 0 ignorados**, código 0 |
| Typecheck de `tests/poc` | Código 0 |
| Suítes existentes dos três pacotes | **347 aprovados + 1 ignorado**, 13 arquivos, código 0; symlink de arquivo continua pendente |

O comando recursivo dos pacotes **não descobre** `tests/poc`: executar QA explicitamente como acima. Configuração em sua área, sem novo manifest/script raiz/dependência. Temporários `wm-poc-qa-*` em `os.tmpdir()` têm alvo absoluto/pai/nome/ausência de symlink conferidos antes do cleanup recursivo; apenas dados próprios removidos. Não foi instalado toolchain documental.

Não executados nesta unidade: build, browser/E2E/Playwright, WordPress, tráfego/storage real, edição/salvamento/publicação, mídia, globals, undo/redo, independência, Figma ou comparação visual. T01/T02/T18 continuam parciais; T15 ganhou cobertura unitária/local FS, sem gate de editor fechado.

### Checkpoint

Novos arquivos: três testes, `tests/poc/vitest.config.ts` e `tests/poc/tsconfig.json`; documento atualizado: este relatório. Nenhum código de implementação, contrato, infra, estado compartilhado, root ou lockfile alterado. SHA-256 do lockfile antes/depois da preparação: `174128ac04d3b3d95585c2c5c4088d2f38cc6d1a38ff4ea1661726d9833159c5`.

A coordenação atribuiu Q07/Q08 a Figma e Q09 a Extensão. Após nova base integrada, rerodar QA e promover somente invariantes corrigidos e observados; manter forjamento como documentação da observação não confiável. A coordenação atualiza [PROJECT_STATUS](PROJECT_STATUS.md); esta frente não o editou. Commit informado no retorno final; sem push/merge/rebase. F1 permanece aberta.

Verificação documental final: 31 links/âncoras locais válidos, 19 casos únicos na matriz (4 parciais), sete tabelas com colunas consistentes, fences/encoding e `git diff --check` sem erro. O primeiro contador de colunas sinalizou um pipe escapado já existente; corrigida a checagem para respeitar escapes, sem mudar a tabela. Nenhuma checagem documental equivale a integração. O diff fora da área autorizada e o lockfile permaneceram sem alterações.

## Lote 5 — validação final de Q07–Q09

2026-12-01, execução QA às 19h53, America/Sao_Paulo. Base `9f655f9`, sincronizada pela coordenação com `integration/fase-1` em `a859e05`: writer `a859e05` (fonte `e7178af`), painel `78b3437` (fonte `5867f0f`) e raio `d8bb51d`. A coordenação manteve a unidade Codex autorizada enquanto Claude indisponível; quota de cinco horas consultada na abertura: 38% restante. Nenhum browser, Docker, laboratório ou Figma foi operado pela QA.

Removidos **exatamente os três `it.fails`** de Q07/Q08/Q09, sem enfraquecer as asserções ou acrescentar testes. Mesmo leitor/conversor, temporários próprios, transporte simulado e happy-dom do lote anterior. Resultado: **3 arquivos, 9 testes normais aprovados, 0 falhas esperadas, 0 ignorados**, Vitest 5.1.2, código 0. Typecheck QA: código 0.

| Achado | Resultado independente nesta base | Limite da resolução |
| --- | --- | --- |
| Q07 | **Resolvido no invariante:** sentinela externa ao diretório de saída permanece intacta diante do hard link com `force: true`. | Fonte do writer verifica arquivo regular de link único e publica bytes de arquivo temporário, sem truncar inode de destino. Não certifica todas as condições de filesystem nem modificação local concorrente. |
| Q08 | **Resolvido no invariante:** tentativa recusada não produz diagnóstico `refused` junto do componente antigo. | O writer recusa antecipadamente quando há componente anterior e conserva o par. Não é certificação de transação entre os dois arquivos sob toda falha de publicação. |
| Q09 | **Resolvido no invariante:** input anteriormente focado em Shadow DOM aberto recebe foco novamente após fechar. | Unidade em DOM simulado; não certifica Shadow DOM fechado, iframe ou causa dos resultados inconclusivos do lote 3. |

O teste de observação forjada continua normal e aprovado: confirma que o diagnóstico é deliberadamente não confiável. Não houve tentativa de transformá-lo em autenticação/provider confiável. Q04/Q05/Q06 e o listener MAIN persistente continuam limitações/obrigações já documentadas; nenhuma inserção foi habilitada ou homologada.

### Inspeção da evidência de painel — T01/T02/T18

Lidos [NATIVE_PANEL.md](../apps/extension/NATIVE_PANEL.md) e [JSON sanitizado](../apps/extension/evidence/native-panel-2026-12-01.json), produzidos pela **frente Extensão**, não por nova execução da QA. Uma leitura automatizada confirmou quatro pares únicos `chrome/a`, `chrome/b`, `edge/a`, `edge/b`, todos `passed: true` e todas as verificações reportadas `true`.

Artefato registrado em `2026-12-01T22:46:36.221Z` (19h46 local), build SHA-256 `5fd93980dbb5de448e30805235abb935b4188e802fc439e715e10388c32e6a3d`. Chrome `158.0.8127.89`, Edge `158.0.4370.45`, A Free 4.4.2 e B Free + PRO Elements 4.4.2, conforme inventário do laboratório; **não Pro oficial**.

A evidência reporta foco/teclado/fechamento/restauração, diagnóstico terminal, ausência fora do editor/preview, limites de viewport, semântica/contraste/reduced motion e cleanup por navegação/remoção da extensão, 4/4. Hashes antes/depois do modelo coincidem e são de dois bytes (`[]`): prova limitada a documentos vazios. A frente registra correção do cleanup WXT e do harness, mas não isolou a causa de cada medição antiga. Deep Shadow DOM continua evidência unitária, não variação exercitada no editor real.

T01/T02/T18 **permanecem parciais**. Não extrapolar para todas as capacidades, acessibilidade, painéis/estados Elementor, navegadores visíveis, `localhost`, reload/update, conteúdo não vazio ou demais jornadas. Sem inserção/captura, clipboard, globals/mídia, salvar/reabrir, undo/redo, independência ou frame real, F1 continua aberta.

### Comandos e checkpoint deste lote

Na raiz deste worktree, com a mesma distribuição pinada de pnpm do lote 4:

```powershell
node $qaPnpm --config.verify-deps-before-run=false exec vitest run --config tests/poc/vitest.config.ts --reporter=verbose
node $qaPnpm --config.verify-deps-before-run=false exec tsc --noEmit -p tests/poc/tsconfig.json
```

Ambos encerraram com código 0. Não houve instalação, build, repetição das suítes completas de produto ou nova execução de navegador nesta unidade; as contagens do lote 4 e de NATIVE_PANEL pertencem às respectivas execuções.

Escritas: somente `tests/poc/package-boundaries.test.ts`, `tests/poc/focus-lifecycle.test.ts` e este relatório. Produto, contratos, infra, root, lockfile e estado compartilhado preservados. SHA-256 do lockfile permanece `174128ac04d3b3d95585c2c5c4088d2f38cc6d1a38ff4ea1661726d9833159c5`. Backup/restore ficam sob documentação da coordenação; QA não os revalidou nesta unidade. Este resultado encerra o lote de revisão Q07–Q09, **não F1**; commit informado no retorno final, sem push/merge/rebase.

Checagem documental final: 33 links/âncoras locais válidos, 19 IDs únicos na matriz, quatro casos parciais, oito tabelas consistentes, fences/encoding e diff sem erro. Nenhum `it.fails` restante nos testes QA. Quota final consultada: 32% restante na janela de cinco horas; exceção de executor mantida, sem reset/créditos extras.

## Lote 6 — revisão estática da HERO assistida (Extensão)

Data: 2026-12-02, America/Sao_Paulo. Claude Code, assinatura existente, sem API paga/overage/reset. **Revisão estática + probes sintéticos em memória**; não é integração reexecutada nem nova execução de navegador/laboratório.

Fonte exata, lida por `git show <sha>:<caminho>` da branch `feat/poc-extension`: `8b56e76f7a367ea0d08c7cf29070b2706b2674f8` (helper `apps/extension/scripts/bridge-atomic-layers.mjs`, teste, `ASSISTED_HERO.md`, `CHECKPOINT.md`, `evidence/assisted-native-hero-2026-12-01.json`) e `a34bf8ad5cdef4fbb0d83072c9dac8f122e6b5ec` (atualização de fontes e `evidence/local-font-library-2026-12-01.json`). Esses arquivos não existem na base deste worktree (`415ef8a`); por isso são citados por SHA, sem links relativos. Linhas abaixo referem-se ao helper em `8b56e76`.

Este lote é **baseline histórico** desses commits. Responsividade desktop-only e botões sem ação já eram falhas declaradas pela frente; a responsividade estava em correção por outro executor, enquanto destinos dos botões não foram fornecidos; não são achados novos e nenhuma versão posterior foi avaliada.

### Método e o que não foi executado

- Probes: o conteúdo do helper em `8b56e76` foi importado como módulo `data:` em Node e chamado com árvores sintéticas, sem gravar arquivos nem usar dados do design. Os resultados mostram o que **o helper produz**; não demonstram aceitação no schema, save ou render do Elementor 4.4.2.
- Não executados por QA: suíte Vitest da extensão, typecheck, import/save/readback, render anônimo, Docker e browser. Os "158 testes aprovados", a persistência na página 25 e as provas de fonte continuam **relato da frente**, não reexecução QA.
- O comando interno `document/elements/import` é assinatura da versão 4.4.2, não API pública.

### Achados

| ID | Local (`8b56e76`) | Observação | Efeito delimitado |
| --- | --- | --- | --- |
| **Q10 — P3: estilos numéricos e `fontWeight` sem validação** | helper, 47, 50, 61, 66, 67, 78 | Só `fontFamily` (22) e cores (5–8) são validados. `fontSize`, `fontWeight`, `cornerRadius`, `strokeWeight` e `lineHeight.value` seguem crus para props `size`/`string`. Probe: `fontWeight: "400;}*{display:none"` e `fontSize: "16px;}body{x:y"` foram aceitos na saída; `lineHeight.value: NaN` virou `size: null` após serialização. O teste "rejects … CSS injection" cobre apenas `font-family`. | Integridade do modelo nativo: o helper pode emitir props fora do tipo esperado. **Payload aceito pelo helper não comprova aceitação nem execução no schema real do Elementor**; não se afirma exploração CSS. Operador local assistido; entrada vem do Bridge do próprio operador. Recomenda-se validar números finitos/limites e `fontWeight` por allowlist, com teste negativo. |
| **Q11 — P3: perdas visuais silenciosas** | helper, 14–15, 47, 66, 81–84, 86–89 | Retângulos/frames com preenchimento apenas sólido, vetores sem stroke e preenchimento sólido da raiz não geram elemento; texto com gradiente cai em `#ffffff`. Probe: raiz vermelha + retângulo verde + vetor + texto em gradiente gerou 1 elemento (texto `#ffffff`) e só as 2 perdas genéricas fixas. | `report.losses` não lista essas omissões, embora seja o relato de perdas do helper. Limite do **helper assistido**, não do pipeline Figma inteiro. Registrar perda por nó ou recusar tipo não suportado. |

### Observações de baixa gravidade (não numeradas)

- **Origem do fundo** (86–89): o fundo da raiz usa `bounds.x/y` da própria raiz, enquanto os filhos partem de 0. Probe com raiz em (500, 300): fundo em 500/300, filho em 0. Sem efeito visível relatado no caso real (raiz presumivelmente na origem); limite do helper.
- **Cor de texto/botão** (47, 66): escolhe o primeiro paint `SOLID` mesmo com `visible:false` e ignora `opacity` do paint. Probe: paint oculto `#ff0000` foi usado. Limite do helper, não falha do pipeline.
- **Quebras** (9): `\r\n` vira `<br><br>`; `\u2029` não vira quebra.
- **Mídia ID/URL** (55–62): a URL é conferida contra a origem/uploads do lab B, mas não entra na saída e não é vinculada ao `image.id` emitido (probe: `id: 999999` aceito). É mapa local do operador, **referência não atestada**; verificar que o attachment existe e corresponde é obrigação do importador antes de qualquer uso com entrada não confiável.
- **Perda fixa desatualizada** (14): continua dizendo "font binaries not supplied" depois de `a34bf8a`.

### Inconsistências de evidência/relato

- `local-font-library-2026-12-01.json`, campo `license: "user-confirmed-commercial-web-use"`: a confirmação do responsável foi "possuo licença, pode manter na biblioteca". O rótulo amplia o escopo para uso comercial web. Basta alinhar o rótulo ao texto confirmado; não há pedido de nova licença ou aprovação.
- `assisted-native-hero-2026-12-01.json`: `fontResources: 0` e `font-binaries-not-provided` foram superados por `a34bf8a`, mas o JSON não traz marcação de histórico. O `CHECKPOINT.md` faz a ressalva; o JSON não.
- Google Fonts: o frontend fez tentativa a `fonts.googleapis.com`, bloqueada no teste; os dois pesos locais carregaram mesmo assim. Logo, **dependência operacional desse domínio não foi demonstrada**. Resta apenas uma tentativa de rede externa não explicada, que pode ser registrada como observação de independência, sem reabrir a pendência de fontes.
- A ordem de Tab descrita ("cinco itens do menu, botão do header, CTA") não aparece no JSON público, que registra 7× `BUTTON` com `focusVisible` sem identificar cada passo. A frase "1920 × 900 continuou sem corte de botões" após as fontes também não tem campo de viewport no JSON de fontes.
- Contagens conferidas por leitura: `nativeTree` 4 + 10 + 1 + 11 + 7 = 33; oito testes no arquivo do helper, coerentes com o relato. Material privado é ignorado por `apps/extension/.gitignore` (`.local/`); nenhum binário de fonte/imagem versionado nesses commits.

### Evidências mínimas para integrar como prova parcial (sem fechar F1)

1. Registro do SHA do helper efetivamente usado para gerar o pacote, versões (Elementor/PRO Elements 4.4.2, WordPress, Chrome, Node) e ponteiro privado para os artefatos (`.local/hero/`); hashes públicos do design privado **não** são exigidos.
2. Saída registrada da suíte/typecheck no SHA integrado, se a coordenação quiser promovê-la de relato a execução verificada.
3. JSON de evidência alinhados: rótulo de licença conforme a confirmação, campos de fonte superados marcados como históricos, tentativa externa bloqueada anotada.
4. Q10/Q11 como pendências conhecidas do helper (ou corrigidas com teste negativo), sem bloquear a prova parcial.

Persistência, render e fontes seguem relatados pela frente, não reexecutados por QA. Responsividade e ações dos controles eram falhas declaradas nesse baseline; somente a responsividade estava em correção, pois destinos não foram fornecidos. F1 permanece aberta.

### Escopo deste lote

Escrita: somente este relatório. Sem alteração de scripts, testes, produto, `PROJECT_STATUS`, `README`, laboratório ou worktrees de outras frentes. Commit local; sem push/merge.

## Lote 7 — hero integrada e revalidação coordenadora

2026-12-02, America/Sao_Paulo. Implementação e correções pelo Claude Code 2.1.278/assinatura Pro; revisão inicial pela frente Claude de qualidade; integração `6b610e6` pela coordenação. Fontes de implementação: `8b56e76`, `a34bf8a`, `a7cd093`, `993a9d2`, preservadas no worktree da frente. Sem API paga, overage, deploy ou alteração no Figma original.

**Resultado: prova assistida parcial, não F1 concluída.** A hero foi inserida pelo comando interno nativo `document/elements/import` no laboratório B e ampliada de 33 para 42 Atomic com nove grupos. A própria raiz identificada foi substituída por delete/import, salva por Publish e reaberta pela frente. Não é transporte pelo botão da extensão, clipboard do SO ou upload pela extensão. Provider: Core + PRO Elements 4.4.2, não Pro oficial. [Método e limitações](../apps/extension/ASSISTED_HERO.md), [evidência da frente](../apps/extension/evidence/responsive-hero-2026-12-02.json).

### Correções da revisão

- **Q10 resolvido no recorte:** fonte, entrelinha, raio, traço e opacidade emitidos recebem validação finita/limites; pesos seguem forma estrita de 100–900. Regressões sintéticas recusam strings CSS, NaN, Infinity e valores fora dos limites. Isso não prova sanitização universal de payload Elementor nem exploração/recusa no servidor real.
- **Q11 resolvido no relato observado:** formas/preenchimentos sem suporte geram perdas por nó; `lossesExhaustive:false` mantém explícito que efeitos/campos não inspecionados não compõem um diagnóstico completo. Não houve conversão universal nova.
- Fundo na origem local, pinturas visíveis/opacidade e quebras CRLF/Unicode corrigidos com regressão. Mapa de attachments continua declarado pelo operador; URL limitada não atesta o vínculo com ID.
- Evidências históricas de fontes foram preservadas e marcadas como superadas; rótulo de licença alinhado à confirmação de manter na biblioteca. A tentativa Google Fonts foi bloqueada com pesos locais funcionando, sem demonstrar dependência desse domínio.
- O menu que caía a 8,54 px em 1025 agora tem piso de 12 px, por unidade de tamanho nativa com expressão `max()` gerada de números validados, e cabeçalho flex. Não há CSS livre, widget HTML, custom CSS Pro ou alteração do kit/breakpoints globais.

### Repetição do frontend pela coordenação

Chrome 158.0.8127.89, headless, perfil temporário sem extensão/login, origens externas bloqueadas e reduced motion ativo. O mesmo harness privado foi reutilizado: é nova execução por outro coordenador, não implementação independente do harness. Relatório privado `apps/extension/.local/hero/responsive/run-1796246435145.json` no worktree da frente; [resumo sanitizado](../apps/extension/evidence/coordinator-hero-2026-12-02.json).

Oito larguras: 1920/1440/1280/1025/1024/768/767/390. Em cada uma: sete controles visíveis, hit-test/texto/foco por Tab aprovados; dez imagens locais completas; dois pesos de fonte carregados; largura do documento igual ao viewport; nenhum elemento fora da hero, sobreposição medida, corte de texto ou overflow horizontal. Os oito textos com tinta vertical excedendo a caixa de entrelinha de 100% permanecem sem corte; isso é limite tipográfico, sem aprovação de fidelidade integral.

Tablet/mobile são adaptações. O cabeçalho em 1025 avança aproximadamente 37 px além da coluna do CTA, desvio declarado para preservar legibilidade. Diferença de pixels contra Figma é informativa; não fecha aceite visual. Contraste, alternativas de imagem, preview responsivo do editor e Edge/Free/Pro oficial não foram homologados.

T05 da frente cobriu apenas texto do CTA por controle nativo, save/reabertura e restauração; faltam gap/tipografia. T11 cobriu undo/redo dessa edição, não da inserção. A coordenação não repetiu mutações/undo do editor. O link vazio gerado pelo painel na prova inicial foi removido na reimportação posterior. Destinos de botões permanecem pendentes.

### Comandos e resultado integrado

Distribuição pinada de pnpm 12.25.1 por Node 24.11.1, sempre com `--config.verify-deps-before-run=false` nos comandos de workspace:

```powershell
pnpm --filter @webmaster/extension prepare:wxt
pnpm -r --if-present test
pnpm -r --if-present typecheck
pnpm --filter @webmaster/extension build
pnpm test:poc
pnpm typecheck:poc
node apps/extension/.local/hero/responsive-run.mjs --verify yes
```

Pacotes: **392 aprovados + 2 ignorados** (contratos 123, extensão 177, importador 92 + 2 de symlink Windows). QA: **9 aprovados**. Typechecks e build/gate WXT: código 0, permissões vazias/origens locais preservadas. O comando de render só lê o frontend B e usa o script privado do worktree da frente. Sem alteração de dependências/lockfile. Os quatro testes Python de backup são do lote anterior e não foram repetidos; snapshot privado renovado antes da mutação, restore não ensaiado.

A próxima unidade proposta é transporte nativo/clipboard pela extensão, captura e remapeamento entre sites/globals. Este lote encerra o recorte da hero para revisão do responsável, sem iniciar outro módulo ou F2.

## Lote 8 — piloto nativo de inserção e captura

2026-12-03, America/Sao_Paulo. Claude Code 2.1.278, assinatura Pro, implementou fixture, canal nativo e harness no worktree da extensão; uma segunda sessão Claude revisou um snapshot imutável de seis arquivos, base `d88b014`. Depois do limite de cinco horas do Claude, checkpoint `0378b83` preservado; coordenação completou guardas/regressões em `eec89b7` pela exceção de quota vigente. Sem API paga, overage, deploy ou F2. A revisão independente era parcial e anterior à versão final; a validação final abaixo é da coordenação.

### Achados e resolução no recorte

| Achado do snapshot | Tratamento e evidência |
| --- | --- |
| B1: `ref in styles` aceitava nomes herdados | `Object.hasOwn` e mapa sem protótipo; negativos `toString`/`hasOwnProperty`/`constructor` aprovados. Sem promessa de validação universal de classes |
| B2: readback MAIN fraco | Worker exige uma raiz nova, irmãos preservados, retorno/root coerentes, conteúdo normalizado e IDs novos; resultados falsos recusados em unidade. MAIN limita leitura e falhas após comando são incertas |
| B3: retorno/captura sem limite integral | Envelope antes de schema, limite UTF-8/JSON e preflight antes da escrita; resposta inválida não libera retry. Captura recusa tipo/settings sem suporte antes de serializar árvore |
| B4: denylist insuficiente | Allowlist explícita de páginas próprias por site e denylist 5/25/32. Harness repete a restrição; negativos aprovados |
| B5: funções podem perder autocontenção no bundle | Fonte recriada por `toString()` em unidade; a build WXT final executou os três comandos nas quatro jornadas reais, sem helper externo ausente. Não é prova para futuras configurações de bundle |
| B6: postId declarado pelo conteúdo | Worker já compara com sender.url; regressão explícita recusa divergência. Execução mira documentId, resultado frame0/documentId conferido |
| B7 e achado coordenador: timeout/inspeção liberar nova escrita | Pending/uncertain permanecem bloqueados; cliente conserva incerteza por documento mesmo com worker reiniciado. Timeout não cancela comando nativo; não há retry automático |

Texto com entidades de markup/controles e tamanho negativo em propriedades impróprias passaram a ser recusados. Não foi demonstrada exploração XSS no Elementor. Forma exata de link vazio inerte é descartada e relatada; links reais continuam recusados. Captura recusada limpa captura anterior. Ledger é limitado/em memória, não idempotência persistente de produção.

Durante a implementação, undo/redo restaurou IDs de estilo da fixture em tentativas anteriores. IDs locais novos antes de cada importação, seguidos de hook nativo e conferência, corrigiram a colisão observada. IDs de estilo podem mudar no redo; as provas medem unicidade e ausência de IDs fixos da fixture. Diferenças no save Free foram limitadas ao `custom_css:null` descartado, além dos campos de UI/default normalizados. Transporte JSON textual foi adotado após divergência observada com objetos; causa não isolada, sem atribuir comportamento geral ao Chrome.

### Matriz real e proteção do laboratório

[Evidência pública sanitizada](../apps/extension/evidence/native-insertion-2026-12-03.json) e [método/comandos](../apps/extension/NATIVE_INSERTION.md). Quatro execuções finais aprovadas da build `450822f753eb57be087775987cd95b519372b2764e69743f70d2af8ea5c4e562`:

| Navegador | Provider | Página própria | Resultado |
| --- | --- | --- | --- |
| Chrome 158.0.8127.89 | A Free 4.4.2 | 8 | 12/12 verificações |
| Edge 158.0.4370.45 | A Free 4.4.2 | 10 | 12/12 verificações |
| Chrome 158.0.8127.89 | B Core + PRO Elements 4.4.2 | 69 | 12/12 verificações |
| Edge 158.0.4370.45 | B Core + PRO Elements 4.4.2 | 70 | 12/12 verificações |

CDP Input real em perfis temporários, navegação/estrutura/Publish nativos; `Runtime.evaluate` só lê, exceto sondas negativas explícitas de click/postMessage forjado. Cada execução: página protegida, gesto/mensagem forjados, inserção única/readback, duplo clique, duas cópias/IDs distintos, undo/redo, captura limitada, reinserção em contêiner explícito, destino removido, save/reabertura semântica e frontend anônimo com extensão removida. Sem autosave da extensão. APIs internas 4.4.2, sem `_elementor_data` direto ou HTML como substituto de árvore.

O teste não bloqueia hosts externos; observou `fonts.googleapis.com`. Não equivale à prova anterior da hero com rede bloqueada. Snapshot `20261203T211714777954Z`, quatro artefatos completos e serviços saudáveis; restore não ensaiado. Quatro recursos protegidos comparados antes/depois permaneceram iguais (A5 post, B5/B25 árvore, B32 metadados sem locks). Dados brutos/perfis/modelos e falhas intermediárias ficam ignorados; só conteúdo sintético e resultados sanitizados no Git.

### Regressão integrada executada

Node 24.11.1 e pnpm 12.25.1 local, `--config.verify-deps-before-run=false`:

```powershell
pnpm --filter @webmaster/extension prepare:wxt
pnpm -r --if-present test
pnpm -r --if-present typecheck
pnpm --filter @webmaster/extension build
pnpm test:poc
pnpm typecheck:poc
```

500 testes de pacotes aprovados (123 contratos, 285 extensão, 92 importador), dois ignorados por symlink Windows; nove regressões QA normais aprovadas. Typechecks e build/gate aprovados. SHA-256 agregado da build integrada igual ao da matriz final. Manifesto agora exige somente `scripting` e quatro hosts locais exatos, sem cookies/debugger/all_urls/externally_connectable. Dependências/lockfile inalterados. Quatro Python de backup são históricos e não foram repetidos neste lote.

Primeiras tentativas foram preservadas: uma execução coordenadora apontou o checkout anterior e não encontrou os novos testes; depois uma expectativa antiga de código de erro e tipos inválidos de fixtures de teste falharam; o texto antigo do painel também exigiu ajuste. Foram corrigidos antes das execuções finais. Mocks não substituíram navegador real; cinco mutation probes da frente foram restaurados, sem promover isso a aprovação universal.

T03/clipboard, mídia/fontes, globals, T05 de gap/tipografia, acessibilidade completa, Pro oficial e preview de biblioteca seguem pendentes. Captura atual é temporária e restrita à F01 compatível; não homologa F05 completa ou biblioteca pessoal. F1 aberta; esta unidade é entregue para revisão antes da seguinte.


### Retorno do responsável após atualização local

Em 2026-12-03, após as orientações de recarregar a extensão/aba e testar a página B69, o responsável informou: “fiz o teste e funcionou”. Registro de teste manual relatado pelo usuário sobre a entrega `92defa8`/`0a0fcbf`; não é uma nova execução automatizada da coordenação. Não foram detalhadas as ações exercitadas, a versão do navegador ou todas as etapas de captura/undo/save; esses itens não são presumidos a partir da confirmação. A matriz técnica e seus limites continuam os do lote 8. F1 permanece aberta; próxima unidade proposta: clipboard entre sites de laboratório.


## Lote 9 — clipboard entre laboratórios

2026-12-03/04. Claude Pro implementou e realizou duas revisões de snapshots imutáveis; correções completadas pela coordenação após limite100% do Claude, sob exceção vigente. As revisões são estáticas e intermediárias, não QA independente da build final inteira. [Método, comandos e limites](../apps/extension/CLIPBOARD.md); [matriz final](../apps/extension/evidence/clipboard-2026-12-03.json).

Estado: transporte nativo F01 aprovado no recorte headless, T03/T11 continuam parciais na matriz geral. Chrome/Edge158 × A9→B59/B59→A9, quatro jornadas da mesma build. Não houve ClipboardRead/Write nem permissão nova; clipboard nativo do browser, teclado/cliques CDP reais, contador Windows inalterado. Modelos sintéticos, AJAX nativo import_from_json observado e nenhuma requisição à origem após portabilidade. Não escrever _elementor_data nem substituir por DOM/HTML.

Redo de duas colagens pelo diálogo falhou em independência dos estilos em4/4, também no controle com Copy nativo. Não atribuir cada boolean true do harness a requisito integralmente aprovado: a jornada mede, registra e desfaz esse estado antes de salvar. A via assistida, separada, passou duas colagens do mesmo texto e undo×2/redo×2 com IDs/estilos únicos, preexistentes intactos, sem wrapper no contêiner explícito. Salvamento/reabertura semântica, título editável isolado e frontend anônimo sem extensão observados. Rede externa não bloqueada (Google Fonts do tema).

Achados resolvidos: dependência is-paste-enabled sem rebuild modelada no fake-editor e comprovada no lab; rebuild no subconjunto de raiz contêiner; Ctrl+V com localStorage nativo primado por Copy real e seleção ativa não escreveu; baseline não sobrevive a escritas próprias; UI diz estrutura e comparação manual de digest, sem atribuir origem; leitura transitória mantém base sem desbloquear incerteza de escrita; discriminantes por operação e códigos de tamanho/IDs distintos. URLs REST exatas observadas na instalação; clipboard limitado a127.0.0.1/A9/B59. isWellFormed desde111 foi verificado pela QA e não exigiu mudança de mínimo.

Unitários da extensão352, contratos 123, importador92:567 aprovados/2 skips de symlink Windows. QA9 normais; typechecks e build/gate aprovados. Mesma build na integração e na matriz final. Smoke4/4 com Tab/Shift+Tab/saída não modal, Escape/foco, 1440/768/390, contraste/reduced-motion e cleanup. Quatro Python de backup históricos, não repetidos; lockfile/deps inalterados.

Falhas intermediárias preservadas: lookup tab/page, controles fora do scroll, foco/intervalo entre undo, conteúdo editável rico, dependência do paste assistido, limite fixo de Tabs do smoke, regex do digest após corrigir texto e destino selecionado após paste. A repetição final corrigiu o harness usando entrada real, sem fabricar clipboard/storage para aprovar. Novas leituras/provas não certificam conversão universal, Pro oficial, mídia/fonts/globals, T05 completo ou privacidade universal. Oito recursos protegidos permaneceram iguais; snapshot privado renovado, restore não ensaiado. F1 aberta.


## Lote 10 — PNG local, contêiner e falha de upload

A build PNG 3c861b3d35bad404c72d8aa81e13c0da43d9b5e7ad47d56836496d73f27b5eda passou nas quatro jornadas documento Chrome/Edge ×A→B/B→A do lote anterior. A retomada Claude 2.1.333/Pro adicionou apenas roteiro, evidências e documentação, sem modificar a distribuição.529 testes da extensão, typecheck/build/gate foram executados pela frente;744 pacotes/9 QA são históricos da integração anterior.

| Recorte | Resultado e limite |
| --- | --- |
| T04/T08, contêiner vazio, Chrome A→B | Inserção/readback/undo/redo/save; reabertura/frontend confirmados depois em prova composta |
| T04/T08, alvo com filho e irmãos, Edge A→B | Execução completa, preservando prefixo/raízes/propriedades; comparação semântica após reabrir |
| T08/T15, HTTP 403 Chrome e Edge A→B | Rodadas finais seriais 17/17 cada; resposta induzida antes do servidor, nenhum dado/arquivo/mídia/revisão novos, contexto incerto não reaproveitado |
| T12/T13, verificação final isolada | 22/22; ambos os filhos e imagens locais aninhados no frontend anônimo sem extensão/origem A |
| Auditoria | 15 relatórios, 11 com ok=true e 4 com ok=false; sobreposição operacional identificada e fora da prova final |

Revisão independente final do commit eb48278: nenhum achado prioritário no escopo fixo. A QA leu código/evidência e fez probes offline; não executou browser/WordPress. Pequena redação excessiva do H08 foi corrigida na integração. A coordenação verificou os 12 recursos protegidos e as raízes/mídias anteriores, sem diferença. Backup final 20261204T113348047927Z completo, quatro serviços recuperados; restore não ensaiado.

T08/T11 e F1 permanecem parciais na matriz integral: B→A/Free nos novos casos, 5xx com retry/cleanup nativo, timeout real e falhas de metadados/import não foram induzidos. Pro oficial continua fora do laboratório inicial. [Método e limites](../apps/extension/MEDIA_NATIVE_CASES.md), [evidência](../apps/extension/evidence/media-native-cases-2026-12-04.json), [revisão fixa](reviews/MEDIA_NATIVE_CASES_REVIEW_2026-12-04.md). Nada de main/F2/deploy.
