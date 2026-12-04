# QA — guarda pura do snapshot de globals (`src/globals/snapshot.ts`)

Data: 2026-12-04. Frente: Claude QA, offline. Branch `codex/poc-global-tokens-qa`; o commit revisado é `6930b48`, cherry-pick do `0b10e1c` da escritora, sobre `634eafe`. Arquivos revisados: `apps/extension/src/globals/snapshot.ts`, `snapshot.test.ts`, `apps/extension/GLOBAL_SNAPSHOT.md` e, como dependências, `src/native/atomic-subset.ts` e `assertBoundedJsonValue` (`packages/contracts/src/boundary.ts`). Não houve WordPress, browser, Docker nem REST. **Testes unitários; nenhuma integração foi homologada.** O parser não está ligado ao runtime, à ponte, à UI nem ao WordPress.

## Veredito

**Aprovado como guarda pura estreita**, sem defeito de segurança ou comportamento reproduzível encontrado. Três observações de baixo risco, nenhuma bloqueante (§4). O parser não autoriza inserir: o consumidor futuro ainda precisa de política de fechamento de dependências e de ownership antes de escrever.

## 1. Contagem real de testes (executada)

| Arquivo | Coletados | Passaram | Pulados |
| --- | --- | --- | --- |
| `snapshot.test.ts` (escritora) | **77** | 76 | 1 (`WM_GLOBAL_SNAPSHOT_FILE` ausente: export real local não presente aqui) |
| `atomic-subset.test.ts` (inalterado) | 43 | 43 | 0 |
| `snapshot.review.test.ts` (este QA) | 16 | 16 | 0 |

A contagem "69" não confere com a execução: `it.each` expande para 77 casos coletados. O caso pulado não foi exercitado nesta frente.

## 2. O que foi verificado no código

| Ponto | Evidência | Resultado |
| --- | --- | --- |
| Entrada delimitada | `exactKeys` no envelope, em `global_classes` e em `global_variables` (`snapshot.ts:340–345`) | Export completo e readback REST recusados (`envelope`), com teste |
| Limites antes de acessar | `assertBoundedJsonValue(input, SNAPSHOT_LIMITS)` antes do parse (`:405`); a fronteira rejeita getters/accessors via descritor, arrays esparsos ou com propriedades extras, não-enumeráveis, símbolos, `__proto__`/`constructor`/`prototype`, protótipos customizados e aliases (`boundary.ts:214–245`) | Correto. Proxy fica fora do modelo, como documentado |
| Limites fixos | `SNAPSHOT_LIMITS` congelado, `parseGlobalsSnapshot.length === 1`, 10 classes e 10 variáveis | Sem parâmetro de afrouxamento |
| Reuso do atomic-subset | Estilo sintético `e-snapshot-1` num `e-div-block` (`:304–313`); sanitizador usado sem alteração; `SUBSET_LIMITS` (64 KiB) é mais largo que o do snapshot (32 KiB) | Oráculo usado como allowlist. O sanitizador DEFAULT continua recusando `g-…` e `global-color-variable`, com teste |
| Background | O sanitizador exige `background.value` com chaves exatas `{color}` (`atomic-subset.ts:164–167`) | Por isso a restauração `:283` reconstruir só `{color}` não descarta campos irmãos |
| Achatamento ref→literal | Feito só na cópia sintética; a restauração é **por caminho** registrado (`:270–285`) e confere que o literal sanitizado é o valor da variável (falha fecha como `internal`) | Confirmado também com testes QA próprios: refs não viram literal na saída |
| Refs fora do lugar | `containsVariableRef` para qualquer `$$type` `global-*` fora de `props.color`/`props.background.value.color`, inclusive em `meta`/`custom_css` (`:204–266`) | Recusa `variable-ref-location` |
| Variáveis | HEX-only (`:125`), tipo cor apenas, `sync_to_v3` somente `false`, chaves desconhecidas (`deleted`, aliases) recusadas | Conforme o contrato pedido |
| Metadados | `SnapshotMetadata` explícito; `unusedVariables` relatadas, não recusadas | Aceito como pré-requisito puro; o consumidor decide |
| Imutabilidade/erros | Saída reconstruída campo a campo; erro só com `code`, `index` e `styleCode` | Teste da escritora cobre mutação da saída; QA cobre recusa com entrada congelada |

## 3. Testes independentes adicionados (`snapshot.review.test.ts`)

Cobrem contrato observável ausente dos testes existentes, sem replicar o algoritmo:

- **Oráculo com valores coincidentes:** duas variáveis com o mesmo HEX, uma em `color` e outra em `background`, na mesma variante. Cada caminho volta para seu ID, provando restauração por caminho e não por valor. A saída de classes com refs não contém o literal nem `$$type:"color"`. Literal e ref de mesmo valor em variantes diferentes continuam distintos.
- **Saída como entrada futura:** a saída passa em `assertBoundedJsonValue` com os mesmos limites, sem alias entre caminhos. É ponto fixo: reparsear o objeto e o JSON devolve snapshot idêntico, incluindo a ordem das chaves, e os mesmos `refs`, `unusedVariables` e `metadata`. Variável não usada é preservada e relatada.
- **Ordinal de erro:** `index` é o ordinal em `items`, não a posição em `order`. Entrada congelada recusada no meio da validação não lança nem muda.
- **Bordas:** cor com `\n`/espaço final ou inicial, dígitos de largura total e vazio; ref com valor numérico ou espaçado; ref `global-*` em `meta.state`; label igual entre classe e variável aceito, por estarem em namespaces distintos.

Todos passaram na primeira execução. **Nenhum defeito encontrado por eles.**

## 4. Observações (baixo risco, não bloqueantes)

1. `validTimestamp` aceita datas impossíveis como `2026-02-31 00:00:00`: confere dia ≤ 31 sem considerar o mês (`snapshot.ts:126,164`). Afeta só metadado preservado, nunca a aparência. Observação por leitura de código; a sonda ad hoc não foi executada.
2. O label da variável pode ter forma de ID (`e-gv-b`), porque o regex `:123` o aceita. Pela fonte 4.4.2, variável **deletada** usa o ID como nome CSS (preflight V9), então em tese um label poderia coincidir com o nome CSS de uma variável deletada no destino. É hipótese a tratar na política de colisão do consumidor, não no parser.
3. A recusa de duplicata por caixa é mais restrita que CSS, onde custom properties distinguem caixa. Essa escolha conservadora está documentada.

Nenhuma delas justifica remodelar o parser.

## 5. Fora deste QA

O parser não comprova inserção, `keep_create`, colisão no destino, save/reopen, frontend nem undo. A revisão nativa B135 segue separada. Correção registrada da coordenação: o `keep_create` no segundo diálogo foi autorizado, e os recursos próprios `DUP_…card1/2/3` são avaliados por manifesto e preservação por ID. O critério "nenhum CPT novo" da minha revisão anterior era política proposta, não gate. Este documento não altera aquele relatório nem afirma prova nativa.

## 6. Comandos realmente executados

- Leitura: `git log`/`status`/`show --stat`; `snapshot.ts`, `snapshot.test.ts`, `GLOBAL_SNAPSHOT.md`, `atomic-subset.ts` e `boundary.ts`.
- `node <integração>/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs install --frozen-lockfile --ignore-scripts`: 159 pacotes reutilizados; `sha256sum -c` do `pnpm-lock.yaml` OK, sem mudança.
- `npx --no-install wxt prepare` gerou o `.wxt/` ignorado, exigido pelo tsconfig e pulado pelo `--ignore-scripts`.
- `npx --no-install tsc --noEmit -p tsconfig.json`: saída 0, já com o arquivo QA.
- `npx --no-install vitest run src/globals/snapshot.test.ts` → 76 passaram e 1 pulado (77). `vitest run src/globals src/native/atomic-subset.test.ts` → 135 passaram e 1 pulado (136).
- A suíte inteira do produto não foi rodada. Parser, atomic-subset, contratos, dependências, lockfile e docs compartilhados não foram alterados.
