# QA estático — captura de globals no painel (F1, gate desligado)

Data: 2026-12-05. Revisão Claude QA, branch `codex/poc-global-tokens-qa`. Objeto: o commit fixo `95895ea` ("captura de globals somente leitura no painel, atrás de gate desligado") da branch `codex/poc-global-capture-native`, sobre `38d320b`.

Li só os blobs, com `git show`/`git diff 38d320b 95895ea`/`git grep 95895ea`, sem checkout e sem o harness em andamento. Não usei browser, WordPress, Docker nem REST, e não executei testes. A prova Chrome A66/B135 da escritora está em andamento e não é avaliada aqui. O journal está na [revisão própria](GLOBAL_JOURNAL_REVIEW_2026-12-05.md) e não é repetido.

## 1. Blobs (`95895ea`)

| Arquivo | blob Git | SHA-256 (prefixo) |
| --- | --- | --- |
| `GLOBAL_CAPTURE_PANEL.md` | `2bb8be2994b589a99e2c0c1d5e6ee409101f6f25` | `301e11e0ca5fc067` |
| `entrypoints/background.ts` | `0c9feee1d98d3dc104de12e6653ed147dfc75ad5` | `7a0e00411b7862bb` |
| `entrypoints/editor.content/index.tsx` | `5c059926c3df55b764c7d16d00bd27a567da70e0` | `87b9bfd980f9decf` |
| `src/globals/GlobalsCapturePanel.test.tsx` | `3bbe1525d42435d9cffb38411d4ad5204882a296` | `dca09910ec98a658` |
| `src/globals/GlobalsCapturePanel.tsx` | `183747fc613831614f223a779ed499d4829b682f` | `c3e989802863b111` |
| `src/globals/client.test.ts` | `e50ddf6e8986bdd055fec33e7668bfa54605d23d` | `cf1120fcace35f0f` |
| `src/globals/client.ts` | `e2d34e3e2db1e58cb4b2d16cd343a86284fbbb1a` | `1e9593de42565302` |
| `src/globals/feature.test.ts` | `5c06591ffddde9345ccc4f44a96ca025fe1d83fd` | `21835bb3fe0c2976` |
| `src/globals/feature.ts` | `6dc275a636b03725d8d846af7c7a858697b123a8` | `23faee76bffdf6cf` |
| `src/panel/Panel.tsx` | `42a0c4bd4ad23f8d9d67a404ea0c2543e8b2deac` | `160f4c4bc0feb3a1` |
| `src/test/globals-capture-fixture.ts` | `2d8ecfee5b18745285a613f0f0d63b96197d381c` | `de4a8030418b85da` |

São 11 arquivos, com 649 inserções e 1 remoção. Não há mudança em `service.ts`, `import-page.ts`, `protocol.ts`, manifest, dependências ou lockfile. Os caminhos são relativos a `apps/extension/`.

**Testes relatados, não executados por mim.** O `GLOBAL_CAPTURE_PANEL.md` registra:

- 33 testes novos aprovados;
- 34 arquivos, 816 aprovados e 4 ignorados na extensão;
- `wxt build` + `check-manifest` ok, com permissões `[scripting]` e hosts 8086/8087.

Esses comandos rodaram pelos binários locais, porque o pnpm pinado recusou o `node_modules` com symlink (`ERR_PNPM_UNSAFE_TASK_RUN_STATE_PATH`). São testes com MAIN falso; não homologam WordPress.

## 2. Verificações

| Verificação | Resultado | Fonte |
| --- | --- | --- |
| Gate commitado `false` | ✔ | `feature.ts:9` `GLOBALS_CAPTURE_ENABLED = false`; teste "ships with the capture gate OFF". |
| Gate falso: sem serviço, cliente ou seção | ✔ | Em `background.ts:37`, o serviço só é instanciado com o gate e, sem ele, fica `null`. O roteador devolve `rejected` sem chamar o serviço. Em `index.tsx:36`, o cliente vira `undefined` e o `Panel` não renderiza a seção. O doc relata que o `background.js` gerado sem gate não contém `keep_create`; não reconferi o artefato. |
| Import sempre recusado, mesmo com gate `true` | ✔, em **uma** camada | `feature.ts:36–43`: limites, depois `globalsRequestSchema`, depois `action.type !== 'capture'` dá `rejected`. O serviço recebe só `{channel,v,requestId,postId,action:{type:'capture'}}` reconstruído. Uma resposta de sucesso que não seja de captura vira `exception`. `git grep` em `95895ea`: `createGlobalsService` só aparece em `background.ts` e na fixture de teste, e `routeGlobalsCapture` é o único chamador de `service.handle`. Não existe outro caminho de runtime para import. |
| Remetente | ✔ | O `sender` do Chrome é repassado sem alteração; `checkGlobalsSender` do serviço continua valendo. O payload não traz origem, aba nem documento. |
| Cliente: resposta, digest, origem e contagens | ✔ | `client.ts:62–81`: limites, depois `globalsReplySchema`, origem/post iguais aos da página, `parseGlobalBundle` local, contagens iguais e digest recalculado igual. A UI recebe só o resumo; o bundle é descartado. |
| Gesto, busy e dispose | ✔ | O painel usa `event.nativeEvent.isTrusted`; o override existe só nos testes e não é passado em produção. `busy` é reivindicado antes do `await`. Uma resposta depois de `dispose` vira `disposed`. Não há retry. Os textos de falha são fixos e o `detail` do worker não é exibido. |

## 3. Achados

**C1 — Com gate `true`, o import fica bloqueado por uma única camada (MÉDIO, defesa em profundidade).** Nesta base (`38d320b`, sem o journal de `90452af`), o `createGlobalsService` instanciado no background tem o caminho completo de import (`process_global_styles`/PUT/`$e.run`) e **não exige journal**. Só o filtro `action.type !== 'capture'` do roteador impede o import. A própria escritora ligará o gate de forma temporária na prova. Hoje está correto, mas um ajuste futuro no roteador ou um novo chamador de `service.handle` reabriria a escrita. Correção sugerida, a escolher:

- expor ao background uma fachada só de captura, como `createGlobalsCaptureService`, que não importe `import-page`;
- ou garantir, na integração com `90452af`, que o background **nunca** injete `journal`, e adicionar um teste de integração em que o import com gate `true` falhe tanto no roteador quanto no serviço (`journal-unavailable`).

O caso de teste existente ("import is refused even with the gate on…") cobre só o roteador.

**C2 — A integração precisa reconferir a ordem de merge (BAIXO).** Esta branch parte de `38d320b`, uma cópia rebaseada da correção `4a312a3`. O journal está em `90452af`, outra linha. O merge na integração deve preservar:

- o gate `false`;
- o roteador antes do serviço;
- a ausência de `journal` no background.

A suíte integrada da coordenação deve incluir os 33 testes novos junto com os do journal.

**C3 — `capture` com gate `true` deixa digests no ledger do worker (INFORMATIVO).** A captura registra até 16 digests na memória do serviço, que só o import consome. Com o import inalcançável, isso não tem efeito, mas registro que "temporário na extensão" é literal.

Nenhum erro crítico encontrado.

## 4. Gates

- O gate continua `false` no commit. Ligá-lo de forma permanente exige a prova real da coordenação em Chrome/Edge nas páginas próprias, com o `false` restaurado, e a decisão sobre C1.
- O import continua fora desta unidade. A ativação depende da prova real do journal, das correções em andamento (durabilidade strict, runbook, `ran:false` pós-`process` tratado como incerto) e da prova nativa do import.
- Nada de runtime ou nativo fica aprovado por esta leitura.

## 5. Hashes e comandos

Comandos executados:

- `git cat-file -t 95895ea`;
- `git log --oneline -3 95895ea`;
- `git diff --stat 38d320b 95895ea` e `git diff 38d320b 95895ea` em `background.ts`, `index.tsx` e `Panel.tsx`;
- `git show 95895ea:` em `feature.ts`, `client.ts`, `GlobalsCapturePanel.tsx`, nos títulos dos três testes, na fixture e em `GLOBAL_CAPTURE_PANEL.md`;
- `git grep` de `GLOBALS_CAPTURE_ENABLED`, `routeGlobalsCapture`, `createGlobalsService` e `globalsImportStepInPage` em `95895ea`;
- `git rev-parse` e `sha256` dos blobs, com os resultados no §1.
