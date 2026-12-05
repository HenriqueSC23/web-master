# Revisão offline final — adaptador de globals, F1

Data: 2026-12-04 (base `85bb430`; adendo 4a de 2026-12-05 sobre `4a312a3`). QA independente Codex, retomada após a quota Claude esgotar conforme exceção autorizada. Este adendo substitui as conclusões de escopo/estado do [snapshot 1](GLOBAL_IMPORT_ADAPTER_REVIEW_2026-12-04.md), preservando o histórico. Não houve navegador, WordPress, Docker, REST, escrita na implementação nem teste mutante.

## Versão fixa examinada

Base estável `85bb430` da branch `codex/poc-global-import-adapter`. Li blobs do commit com `git show`, sem considerar os arquivos em mutação da escritora. Hashes SHA-256 dos bytes Git (LF):

| Arquivo em `apps/extension/src/globals/` | SHA-256 |
| --- | --- |
| `protocol.ts` | `e400157c4d18d233dc6287361f11b0fc7ad5d037e5f85d17665458e68e920edc` |
| `service.ts` | `4e2d3b931d5986bc2931133fc450187bb9ef0665663c9dacbfc5103dc8de4934` |
| `import-page.ts` | `b58f20f17fd90dbcf8b88473adce60e6523605cd1827d643e594bb0c81a650d0` |
| `service.test.ts` | `dc8ad3a9e28923c0112b7ada3f93d302eb99e75952e924f6977f82956fa95fc7` |
| `import-page.test.ts` | `f51213de0dff47bde0e6ef9f875080efaafef8dc487a42176c0f36a37c12a5b0` |

## Achados anteriores reconciliados

| Item | Situação em `85bb430` |
| --- | --- |
| A1, limites impossíveis | Corrigido: mensagem 50 níveis; saída MAIN 5000 nós. Há caso positivo que percorre capture/read/process/finalize/import, além das recusas. Os 35 testes da escritora foram relatados como aprovados pela coordenação; não os repeti nesta QA. |
| A2, exclusão por alvo | Ainda usa `tabId:documentId` (`service.ts:718`); correção final em outra frente. Persistência entre hibernações continua gate obrigatório antes de wiring. |
| A3, reutilização da captura | Ainda não consome o digest (`service.ts:689-691`); correção final em outra frente. |
| A4, B135 como fonte | Retirado como achado: a coordenação confirmou autorização explícita para captura B135 somente leitura. A66/B135 têm prova real de captura separada; isso não prova importação. Não solicitar remoção nem nova aprovação. |
| A5, documento não salvo | Ainda sem nota obrigatória na resposta (`service.ts:653-666`); correção final em outra frente. Ausência de chamada save no adaptador não impede autosave do Elementor. |
| A6, variáveis sem finalize | Ainda devolve sucesso com aviso de CSS obsoleto (`service.ts:592-595`); correção final deve recusar antes da escrita. |
| A7, finalize parcial | Base perde os IDs já finalizados ao converter a falha MAIN (`service.ts:600-602`); ajuste final em outra frente. |
| A8, premissas nativas | Permanecem sem homologação runtime deste adaptador: shapes AJAX, store atualizado por evento, hook de estilo ativo, classes novas em frontend, labels efetivos/deleted e salvar/reabrir/render. |

## Fronteiras verificadas na fonte estável

- O remetente é delimitado por extensão/frame 0/documentId/origem/URL exata; destino exclusivo B135 por `127.0.0.1:8087`. O protocolo não oferece campo de script, comando ou endpoint.
- Modo `keep_create` e caminhos REST são fixos. O `read` faz apenas GET; o processo cria recursos novos. O PUT é same-value, só para IDs novos mapeados, com label/value/type conferidos novamente na página antes de qualquer PUT. Não há exclusão ou retry.
- O worker revalida o bundle fora da página. `service.ts:287-303` confere digests/labels/ordem relativa de todas as classes preexistentes e digest/deleted/label de todas as variáveis. `:306-378,557-584` exige mapeamento único, ausência de recursos extras e conteúdo/refs dos novos recursos iguais ao esperado. As refs passam a apontar somente para IDs novos atribuídos.
- `:606-616` repete a preservação após finalize. `:631-651` verifica append, raiz anterior, conteúdo normalizado e IDs de elemento/estilo novos. O manifesto conserva recursos conhecidos nas falhas posteriores à primeira escrita.
- Respostas MAIN são dados forjáveis da página; validação por schema/digest reduz a superfície, mas não autentica o servidor, o provider ou a verdade dos dados. Mocks não alteram esse limite.

## Gate e limite desta revisão

O canal segue desligado do background e do painel. Mesmo após resolver A2/A3/A5/A6/A7 em memória, é preciso um estado de intenção/incerteza que sobreviva à suspensão/recriação do worker, com reconciliação explícita antes de repetir escrita. Apenas exigir nova captura após hibernação não resolve esse risco, porque recapturar reabriria o caminho de importação.

Antes de habilitar: revisão do commit final fixo, prova nativa controlada com manifesto e comparador fail-closed, preservação dos preexistentes, erro/timeout sem retry, bloqueio após reload e reinício do worker, salvar/reabrir e frontend anônimo com CSS correto. A invalidação autorizada tem efeito no cache CSS do site inteiro. F1, T11 e matriz completa continuam abertos; nenhuma homologação Pro oficial/Edge/importação integral resulta desta leitura.

## Verificação executada nesta QA

Leitura dos documentos obrigatórios, do review anterior e dos blobs fixos; comparação das guardas e casos positivos/negativos; SHA-256 via Python dos bytes retornados por Git. Sem instalação, lockfile/dependência/contrato compartilhado alterado. Não executei novamente as suítes da escritora nem as provas nativas anteriores. Os hashes acima não aprovam revisões posteriores.

## 4a. Adendo Claude QA — commit final `4a312a3` (2026-12-05)

Esta seção revisa o commit `4a312a3` ("proteger importação por alvo e consumir capturas") da branch `codex/poc-global-import-adapter`, por cima da base `85bb430` revisada acima. As seções anteriores continuam como histórico da base. A leitura foi feita só nos blobs Git, com `git show`/`git diff 85bb430 4a312a3`, sem checkout nem cherry-pick. O diff altera `protocol.ts`, `service.ts`, `service.test.ts` e `GLOBAL_IMPORT.md`. `import-page.ts` e `import-page.test.ts` não mudaram.

| Arquivo em `apps/extension/src/globals/` | blob Git em `4a312a3` | SHA-256 dos bytes Git |
| --- | --- | --- |
| `protocol.ts` | `7c23b86e257a1b5b2371dd277865ea50b03b2dbe` | `bef368b1…bac93` |
| `service.ts` | `26f353c7bb99bd2b68d3effbdc9fdab6b2a0c421` | `351287bc…4ea25` |
| `import-page.ts` | `45857a726c23006fec1f589e6677da93dcdbca4c` | `b58f20f1…50d0` (igual ao snapshot 1 e a `85bb430`) |
| `service.test.ts` | `431c64808c1685b92ce110954b1261120a57ef0a` | `010ab0bc…20946` |
| `import-page.test.ts` | `e4f95d51df37a7d968ec3fbea96bd8de12ead984` | `f51213de…a5b0` |

### Estado dos achados

| Item | Estado em `4a312a3` | Evidência na fonte |
| --- | --- | --- |
| A2, exclusão por alvo | **Resolvido em memória; ainda pendente o requisito durável** | `service.ts` em `handle`: a chave passa a ser `origem normalizada para 127.0.0.1 + postId`. Assim, `pending`, `uncertain` e o ledger de `requestId` valem entre abas e recargas no mesmo worker. Testes da escritora: trava por alvo com outra aba ocupada e replay de outro `documentId`; `uncertain` após reload, outra aba e captura em B135. A hibernação continua apagando tudo, como o `GLOBAL_IMPORT.md` declara. O journal durável está em outra frente e é gate de wiring. |
| A3, consumo da captura | **Resolvido** | `importBundle`: o `captures.delete(digest)` ocorre depois da conferência de origem, sem `await` entre leitura e remoção e antes de `runImport`. Um `requestId` diferente recebe `source` sem nenhum MAIN. Uma recusa anterior à escrita, depois da reivindicação, também exige recaptura (está documentado). O replay do mesmo `requestId` usa o resultado lembrado. |
| A4, B135 como fonte | Retirado (decisão da coordenação; não reaberto) | Comentário em `protocol.ts` e teste de captura B135 sem escrita e sem `$e.run`. |
| A5, documento não salvo | **Resolvido no sucesso** | Nota `document-unsaved` obrigatória antes do `settled` do import. Em `globalsReplySchema`, `notes` tem `.refine(includes('document-unsaved'))`. As 4 notas possíveis cabem exatamente no `max(4)`. |
| A6, variáveis sem finalize | **Resolvido** | `cache-gate`/`finalize-required` é devolvido antes de reivindicar `pending` e de consumir a captura, sem MAIN. `cache: 'not-requested'` e a nota de CSS obsoleto foram removidos do tipo e do schema. Sem variáveis, não há PUT. |
| A7, finalize parcial | **Resolvido** | `finalizedVariableIds` é ecoado só quando forma um prefixo exato dos `targets` novos. Se a página atribuir um ID fora do prefixo, a resposta é `cache-finalize`/`finalized-set`, sem a lista. Timeout ou injeção não trazem a lista (resultado desconhecido). O schema limita a 10 IDs únicos. |
| A8, premissas nativas | **Pendente** | Sem mudança. Nada foi executado contra WP/REST pelo adaptador. |

### Achados novos (acionáveis, baixa gravidade; nenhum bloqueia a leitura)

1. **Falha depois do `$e.run` não sinaliza o documento sujo.** Os `uncertain('readback', 'root-children'|'returned'|'tree'|…)` posteriores ao passo `import` podem ocorrer com a árvore já inserida no editor. A resposta de falha não tem `notes`, então o operador não recebe o equivalente de `document-unsaved`. Sugestão: `detail` ou campo fechado indicando "árvore possivelmente inserida, não salva" nas falhas do passo `import`.
2. **Captura bloqueada em B135 incerto.** A captura de B135 agora compartilha o alvo e recebe `uncertain`/`busy`. Isso é conservador e coberto por teste, mas impede inspeção GET-only durante a reconciliação. Registrar como decisão, não como defeito.
3. **`cache-gate` só é avaliado se `parseGlobalBundle` passa.** Um bundle inválido segue para `unsupported` depois da reivindicação. O efeito é correto, porque não há MAIN e a captura não é consumida, já que a verificação de origem nem ocorre. Só é registrado porque o bundle é validado duas vezes.

### Testes

A escritora relatou **40 testes focados aprovados e typecheck exit 0** depois das correções (`GLOBAL_IMPORT.md`). Também relatou que a suíte completa (761 aprovados) foi rodada só em `85bb430`, antes das correções. **Eu não executei essas suítes nesta QA.** Li os casos novos no diff:

- trava por alvo;
- consumo e recaptura;
- B135 somente leitura;
- `cache-gate` sem MAIN, preservando a captura;
- finalização parcial com prefixo;
- recusa de ID preexistente atribuído pela página.

Os testes usam editor e backend falsos e não homologam WordPress.

### Gate

O canal continua desligado e o wiring continua **bloqueado** até existir a guarda durável de intenção/incerteza por `origem+postId`, com reconciliação explícita, e até a prova nativa listada acima. `4a312a3` não fecha F1, T11 nem a matriz.

### O que revisar na próxima rodada (quando a coordenação trouxer os commits finais)

- **Journal IndexedDB:**
  - intenção gravada de forma atômica e durável **antes** do primeiro `process`;
  - chave `origem+postId` com a mesma normalização de alias;
  - `pending`/`uncertain` sem expiry nem clear automático;
  - falha de abrir, ler ou gravar o store resulta em recusa, sem degradar para memória;
  - recaptura após reinício do worker não reabre o import;
  - sem permissão, storage ou dependência nova;
  - sem store não há import;
  - a captura continua só GET e independente do journal.
- **UI e background:**
  - o canal de captura fica atrás de gate `false`;
  - o import sempre é recusado no client, sem caminho alternativo para `handle` de import;
  - o remetente e o `documentId` continuam vindo do `sender` do Chrome, não do payload.

### Comandos

- `git status`, `git log`, `git cat-file -t` dos dois commits;
- `git show --stat 4a312a3`, `git ls-tree 4a312a3`;
- `git diff 85bb430 4a312a3` em `protocol.ts`, `service.ts`, `GLOBAL_IMPORT.md` e nos títulos de `service.test.ts`;
- `git show 4a312a3:…/service.test.ts` com `grep` dos casos;
- `git rev-parse` e `sha256sum` dos blobs.

Não usei browser, WP, REST nem Docker. Não executei testes nem alterei código.
