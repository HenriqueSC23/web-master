# QA estático — adaptador de import de globals (F1), versão em construção

Data: 2026-12-04, 18:20–18:25 (horário local). Revisão Claude QA, branch `codex/poc-global-tokens-qa`. **Só leitura estática e uma verificação offline de limites.** Não usei browser, WordPress, Docker nem REST. Não editei arquivos da escritora nem rodei os testes dela. Nenhum achado abaixo está validado em runtime. **Esta revisão não aprova a versão revisada nem versões posteriores.**

## 1. Versão revisada

Os arquivos vieram da worktree da escritora (`wm-claude-media-qa`, branch `codex/poc-global-import-adapter`, base `1cd8474`), ainda não rastreados. Copiei-os para `.local/adapter-snap-1/`, que é ignorado, às 18:20:

| Arquivo | SHA-256 (snapshot 1) |
| --- | --- |
| `src/globals/protocol.ts` | `58fad726…b7f3` |
| `src/globals/import-page.ts` | `b58f20f1…50d0` |
| `src/globals/service.ts` | `7ae19790…3fd03674` |

Na hora da cópia não havia testes. Às 18:22, `protocol.ts` (`e400157c…`) e `service.ts` (`4e2d3b93…`) já tinham mudado, e havia um `service.test.ts` novo. **Não li essas versões**, exceto um `grep` das constantes de limite (§2, A1). Os números de linha abaixo referem-se ao snapshot 1.

## 2. Achados

Ordenados por gravidade. "Fonte" indica onde está a evidência; "runtime" indica o que só a prova nativa pode confirmar.

**A1 — Limites inválidos rejeitavam toda requisição e todo resultado (BLOQUEADOR no snapshot 1; corrigido depois, sem aprovação).** As constantes eram:

- `protocol.ts:22`: `GLOBALS_MESSAGE_LIMITS.maxDepth = 52`;
- `service.ts:58`: `PAGE_RESULT_LIMITS.maxNodes = 12000`.

Fonte: `resolvePayloadLimits` (`packages/contracts/src/boundary.ts:58–69`) lança `invalid-limits` para qualquer limite acima de `DEFAULT_PAYLOAD_LIMITS` (5 MiB/5000/50). `isWithinGlobalsLimits` engole a exceção e devolve `false`. O efeito era:

- `handle` → `rejected` para qualquer mensagem (`service.ts:713`);
- `runInMain` → `injection` para qualquer resultado MAIN (`:422`).

O sistema falhava fechado, sem nenhuma escrita, mas nada funcionava. Reproduzi offline com `.local/adapter-snap-1/limits-repro.mjs`, que importa o `boundary.ts` real com Node 24: os limites `{88 KiB, 5000, 52}` e `{maxNodes: 12000}` → `THROWS invalid-limits`; `{…, 50}` → aceito. No grep das 18:22, a versão em mutação já tinha `maxDepth: 50` e `maxNodes: 5000`. Critério para aceite: um teste funcional que passe uma requisição válida por `handle` e um resultado MAIN válido por `runInMain`, não só testes de recusa.

Observação ligada a A1: o bundle pode ter profundidade 48 (`BUNDLE_LIMITS`) e fica dentro de `message.action.bundle`. Com `maxDepth 50` na mensagem, a folga é exatamente de 2 níveis. Convém um teste de borda com um bundle de profundidade máxima.

**A2 — O estado `uncertain` é por `tabId:documentId` e pode ser contornado (ALTO, fonte).** O estado está em `service.ts:396–408,718`.

- Depois de uma falha incerta após a escrita do `process`, basta recarregar B135 (novo `documentId`) ou abrir outra aba. O serviço então aceita uma nova captura e um novo import, que cria outro conjunto `DUP_*`. Foi o mesmo padrão que gerou os seis pares órfãos.
- Duas abas de B135 também podem importar em paralelo, porque `pending` é por documento.
- A hibernação do worker apaga o flag; o ledger de captura também se apaga, mas uma nova captura reabre o fluxo.

Recomendação:
- trava e `uncertain` pelo **alvo** (`origin+postId`), não pelo documento;
- `uncertain` só deve ser liberado por reconciliação explícita do operador com o manifesto;
- documentar que a persistência entre hibernações fica fora do piloto.

**A3 — A captura não é consumida pelo import (MÉDIO, fonte).** O ledger fica em `service.ts:466–469,689–691`. Um mesmo digest pode ser importado de novo com outro `requestId`, criando novos recursos a cada vez. A deduplicação por `requestId` só cobre o replay da mesma mensagem. Recomendação: consumir o digest de forma síncrona quando a operação é reivindicada, antes do primeiro `await` que leve à escrita. Assim, um novo import exige uma nova captura.

**A4 — B135 aceito como fonte de captura (MÉDIO, escopo).** Contraria o escopo "captura A66/B134; destino só B135".

- `protocol.ts:34–39,45`: `GLOBAL_SOURCE_PAGES` e `sourceSchema` incluem B135.
- `checkGlobalsSender` (`service.ts:97`) permite capturar B135 e reimportar no próprio B135.

Recomendação: remover 135 das fontes, ou registrar uma decisão explícita da coordenação.

**A5 — O import não salva o documento e a resposta não diz isso (MÉDIO, fonte + runtime).** `import-page.ts:447–452` usa `$e.run('document/elements/import')` sem save, como diz o cabeçalho (`:13`). O `process` já criou classes e variáveis persistentes, mas a árvore fica só no editor, com o documento dirty. A resposta `ok:true` não traz nota de "documento não salvo". Se o operador fechar sem salvar, os novos globals ficam órfãos. Recomendação:
- nota obrigatória `document-unsaved` na resposta;
- o critério runtime deve incluir save, reabertura e frontend;
- o manifesto deve ser mostrado ao operador para reconciliação.

**A6 — `finalizeCache:false` com variáveis devolve `ok:true` (MÉDIO, UX/gate).** Em `service.ts:592–594`, o resultado é `cache:'not-requested'` com a nota `frontend-css-may-be-stale`. Pela evidência registrada, o render sem invalidação falhou ([review de independência](GLOBAL_TOKENS_INDEPENDENCE_REVIEW_2026-12-04.md)). O painel futuro não pode apresentar isso como sucesso de frontend. Critério: estado visual distinto e bloqueio de "pronto/publicar" até haver invalidação autorizada e verificação no frontend.

**A7 — Finalização parcial perde a lista de variáveis já alteradas (BAIXO).** A página devolve `finalized` em falha (`import-page.ts:400,406`). O worker (`service.ts:600–602`) mapeia só o código e o manifesto e descarta quais PUTs ocorreram, embora cada PUT limpe o CSS do site e altere metadados. Recomendação: incluir os IDs finalizados no `detail` ou no manifesto da falha.

**A8 — Premissas runtime ainda não provadas.** Se falharem, deixam `uncertain` **depois** da escrita, sem dano a preexistentes:

- (a) As classes novas criadas por `keep_create` aparecem já no contexto `frontend`. O mapeamento e o readback `fresh` usam só frontend (`service.ts:327`, `import-page.ts:252,265`). O preview só entra na conta de não atribuídos.
- (b) `elementorUniqueLabel` (`service.ts:124–158`) prevê o label efetivo. Para a sequência observada (`wmf1-g0412-color` → `DUP_wmf1-g0412-color` → `…color1`…`7`), a previsão confere em leitura manual. Não se sabe se o Elementor considera labels de variáveis *deleted*, que a previsão inclui (`:510`).
- (c) Resposta do `elementorCommon.ajax.addRequest('process_global_styles', …, true)` com `content` e `updated_global_classes.added_items_order` (`import-page.ts:323–346`).
- (d) O evento sintético `elementor/global-styles/imported` (`:349–354`) atualiza os stores sem marcar o documento como dirty. Caso contrário, `assertWritable` do passo `import` falharia com `dirty`.
- (e) O hook `regenerate-local-style-ids--document/elements/import` existe e está ativo nesta versão (`:417–426`).

**A9 — Pontos verificados como corretos na fonte (não é aprovação):**

- Remetente exato: extensão, frame 0, `documentId`, origem e URL de editor sem extras (`service.ts:77–101`). O destino só aceita `127.0.0.1:8087`/135. A página repete o local por conta própria (`import-page.ts:126–131`).
- Modo fixo `keep_create` sem campo de modo no protocolo. Não existe campo de código, comando, path ou URL. Os GETs têm caminhos literais e os IDs são validados por regex antes de formar o path.
- Funções MAIN autocontidas, com prazo e abort nos GETs. Escritas sem retry. Falha depois de escrita resulta em `uncertain` com manifesto; nada é apagado.
- Preexistentes: label, digest canônico e ordem relativa em preview e frontend, e todas as variáveis por digest, antes e depois do `process` e do `finalize` (`service.ts:287–304,557,606`). IDs novos não podem coincidir com conhecidos (`:561`). Recusa de `flatten` e de cota antes da escrita (`:505–508,558`).
- O PUT de valor igual só vai para IDs mapeados como novos. A página exige ID desconhecido e label/valor/tipo atuais iguais antes do PUT (`import-page.ts:370–384`). Na leitura, isso está de acordo com a regra "apenas novas variáveis confirmadas no manifesto".
- Readback do conteúdo: árvore do `process` = árvore remapeada (`service.ts:580–584`). Árvore inserida = árvore processada, com novos IDs de elemento e de estilo, somente append na raiz e o `rootBefore` igual ao do `read` (`:631–651`).
- Revalidação do bundle fora do realm da página (`:463,686`). A captura vem só de origem própria, pelo ledger. O cabeçalho reconhece que a página MAIN é forjável e que não constitui autenticação nem prova de provider.

## 3. Critérios antes de wiring e de runtime

1. A1 coberto por teste funcional positivo. A2–A4 corrigidos ou com decisão registrada da coordenação.
2. A5 e A6 refletidos em notas e estados que o painel não possa confundir com sucesso.
3. Prova nativa em B135 com:
   - manifesto;
   - comparador `compare` fail-closed (exit 3 esperado para o store, com readback externo);
   - save e reabertura;
   - frontend anônimo após invalidação autorizada;
   - prova de que um `uncertain` simulado bloqueia uma nova tentativa no mesmo alvo mesmo após reload.
4. A versão aprovada deve ser identificada por commit da escritora. Esta revisão não vale para os hashes posteriores ao snapshot 1.

## 4. Comandos

- `git log`/`status` e `sha256sum` na worktree da escritora, somente leitura. Cópia dos três arquivos para `.local/adapter-snap-1/`.
- Leitura de `boundary.ts`, `sender.ts` e `editor-page.ts` deste worktree.
- `node .local/adapter-snap-1/limits-repro.mjs` → reproduziu A1.
- `grep` das constantes de limite na versão posterior em mutação.
- Nenhuma suíte, browser, WordPress, Docker ou REST. Nenhum código da escritora foi copiado para a branch nem commitado.
