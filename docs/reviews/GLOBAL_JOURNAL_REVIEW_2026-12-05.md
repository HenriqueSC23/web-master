# QA estático — journal durável do import de globals (F1)

Data: 2026-12-05. Revisão Claude QA, branch `codex/poc-global-tokens-qa`. O objeto é o commit fixo `90452af` ("journal durável de incerteza do import em IndexedDB"), da branch `codex/poc-global-import-adapter`, sobre `4a312a3`. Li os blobs com `git show`/`git diff 4a312a3 90452af`, sem checkout e sem arquivos em mutação. Não usei browser, WordPress, Docker nem REST, e não executei testes. Este documento continua a [revisão final do adaptador](GLOBAL_IMPORT_FINAL_REVIEW_2026-12-04.md), §4a.

## 1. Blobs revisados (`90452af`)

| Arquivo | blob Git | SHA-256 (prefixo) |
| --- | --- | --- |
| `apps/extension/src/globals/journal.ts` | `bed871a23693d5c7b18f566de8188e0cf5ef6a65` | `5082f5acace04695` |
| `apps/extension/src/globals/service.ts` | `89f54f3f19c0fcdd15fc42456fa99c2e4dceb7ad` | `ba5882a1f55baa4c` |
| `apps/extension/src/globals/protocol.ts` | `c6f0fc2758f205b82f4a94b6e512ca820eace215` | `9bb617d049fb501b` |
| `apps/extension/src/globals/journal.test.ts` | `f6c648eed2796b4c4931c027c419efbeffbb408d` | `22769384547d2ff6` |
| `apps/extension/src/globals/service.test.ts` | `d7494251520718e6b8f39842921a2cb9b8658eea` | `535e1f0f82c1adc0` |
| `apps/extension/src/test/fake-idb.ts` | `6b32c7760eab2cfdd9bf0ad4fb2efb2dc171504d` | `0dc8c04b49a7a4dd` |
| `apps/extension/GLOBAL_IMPORT.md` | `8a3a816628353ab34f133f3db9a5f7c5bed77e60` | `32188f93ff401cd7` |

`import-page.ts` não mudou. O diff tem 7 arquivos, com 691 inserções e 13 remoções, sem dependências, permissões, manifest ou lockfile.

**Testes relatados, não executados por mim.** O `GLOBAL_IMPORT.md` (seção "2026-12-05 — journal durável") registra:

- typecheck com exit 0;
- `vitest run src/globals`: **7 arquivos, 258 aprovados e 2 ignorados**.

O briefing da coordenação cita 254. A fonte commitada diz 258; a diferença deve ser conciliada pela coordenação. Os testes usam `fake-idb.ts` e **não homologam o IndexedDB real**.

## 2. Verificações pedidas

| Verificação | Resultado na fonte | Onde |
| --- | --- | --- |
| Claim atômico e comitado antes do MAIN | ✔ | `journal.ts` `claim`: a leitura do alvo, a leitura da operação, a contagem e os dois `put` ocorrem numa única transação `readwrite` sobre os dois stores. O resultado só vale em `oncomplete`; abort ou erro dá `null`, que vira `unavailable`. No `service.ts`, `runImport` só é chamado se `claim.ok`. |
| Incerteza entre instâncias e após recriação, mesmo com recaptura | ✔ na fonte; só testado com fake | O alvo `pending`/`uncertain` resulta em `blocked`, que vira `uncertain`/`journal-blocked`. O `operationId` usado devolve `request-used`. A recaptura não interfere, porque o claim vem depois do consumo da captura e depende só do journal. Há testes de recriação, outra aba e recaptura, e de `pending` órfão. |
| Ausência de journal recusa | ✔ | `deps.journal` ausente devolve `journal`/`journal-unavailable` antes de reivindicar e sem MAIN. A captura (só GET) não depende do journal. |
| Settle com falha fica incerto | ✔ | `settled !== true` (falso, rejeição ou timeout) deixa a memória `uncertain`. Um sucesso vira `uncertain`/`journal-settle` com manifesto. O journal permanece `pending`, que é bloqueante. |
| `aborted` só antes de escrever | ✔ condicional | `final = uncertain ? 'uncertain' : ok ? 'complete' : 'aborted'`. Os `settled(...)` de `runImport` são todos anteriores ao AJAX: `read`, cota/label e `process` com `ran:false`. Ver A-J3. |
| Sucesso só com `complete` persistido | ✔ | `ok:true` só é devolvido se `settle(...,'complete')` resolve `true`, o que ocorre só após `oncomplete`. |
| Replay sem execução | ✔ | No mesmo worker, o resultado lembrado vem da memória. Depois do reinício, sem captura a resposta é `source`; com recaptura, `request-used` vira `rejected`. Em nenhum caso há passo MAIN. |
| Exceções | ✔ | A rejeição de `claim`/`settle` é tratada como `timeout` (conservador). Uma exceção em `runImport` dá `uncertain`/`internal`. Exceções no body da transação causam abort e `null`. |
| Sem unlock, expiry, eviction ou clear | ✔ | A interface `ImportJournal` só tem `claim`/`settle`. Não há `delete`/`clear`. O teto de 4096 operações devolve `full`, sem descarte. |
| Hash da requisição de 32 hex e alvo B135 fixo | ✔ | `operationId = sha(canonical({target, requestId}))` tem 32 hex e é validado por `^[0-9a-f]{32}$`. `JOURNAL_TARGET = 'http://127.0.0.1:8087#135'`; outro alvo dá `corrupt`, sem gravação. |

## 3. Achados acionáveis

**A-J1 — Durabilidade da transação não é explícita (MÉDIO; confirmar na prova real).** `journal.ts:129` abre `db.transaction([...], 'readwrite')` sem `{ durability: 'strict' }`. Pela especificação, o padrão `'default'` fica a critério do navegador, e o Chromium pode confirmar `complete` antes do flush em disco.

- **Caso:** o claim é confirmado, o AJAX `process` cria globals e o navegador ou o SO cai antes do flush.
- **Efeito:** ao reabrir, o alvo pode voltar ao estado anterior (`complete`/`aborted`). Um gesto novo com recaptura reabriria o import, duplicando recursos. Hibernação simples do worker não tem esse risco.
- **Correção:** usar `{ durability: 'strict' }` no claim, e também no settle `uncertain`. É só um argumento da API existente, sem permissão nova.
- A prova privada deve registrar a durabilidade efetiva.

**A-J2 — Bloqueio permanente sem procedimento de reconciliação documentado (MÉDIO, operacional).** Um claim que estoura o prazo de 5 s mas comita depois, ou um settle que falha, deixa o alvo `pending` para sempre. Isso está correto pelo desenho (sem unlock), mas não há um procedimento escrito para o operador conciliar com o manifesto e decidir. Hoje a única saída é DevTools/IndexedDB ou reinstalar a extensão, que **apaga** o journal e libera tudo. O mesmo vale para o teto de 4096 operações (`full` permanente). Antes do wiring é preciso um runbook manual, sem endpoint, que registre:

- quem pode limpar e quando;
- a evidência exigida antes da limpeza;
- o efeito de reinstalar, desativar ou "limpar dados" da extensão.

**A-J3 — `aborted` depende de `ran:false` relatado pela página (BAIXO).** Em `runImport`, `process` com `!pout.ran` resulta em `preRun`, depois `settled` e depois `aborted`, o que **libera o alvo**. O `ran` vem do realm da página, que é forjável. Na fonte real, `import-page.ts` só marca `ran=true` imediatamente antes do `addRequest`, então o caso honesto está correto. Uma página adulterada pode liberar o alvo após uma escrita, mas essa página já pode escrever por conta própria; não é uma escalada. Sugestão de defesa em profundidade: tratar como `uncertain` qualquer falha do passo `process` em que o estado relido difira do `read`.

**A-J4 — `requestId` aceita 16 caracteres (BAIXO; requisito da UI futura).** `requestIdSchema` (`src/protocol.ts:27`) aceita `^[A-Za-z0-9_-]{16,64}$`. O `operationId` tem 32 hex, mas sua unicidade depende do `requestId` do cliente. Uma colisão só gera `request-used` (falha segura), mas a UI deve gerar `requestId` aleatório de pelo menos 128 bits.

**A-J5 — Fake não modela durabilidade, abort de processo nem quota (limite, não defeito).** `fake-idb.ts` serializa transações por fila, simula falha de abertura e commit e travamento. Não simula:

- encerramento do worker no meio da transação;
- `durability`;
- `QuotaExceededError`;
- `versionchange` entre instâncias.

Esses itens cabem à prova privada com IndexedDB real.

## 4. Gates (inalterados por esta revisão)

O wiring continua bloqueado até:

1. a prova privada com IndexedDB real sobre a fonte `90452af` ou sucessora, cobrindo:
   - claim concorrente entre duas instâncias;
   - worker encerrado entre claim e settle;
   - reabertura do navegador;
   - durabilidade efetiva;
   - store indisponível resultando em recusa;
2. A-J1 corrigido ou justificado pela prova;
3. o runbook de A-J2;
4. a prova nativa do import (A8 da revisão anterior).

Esta revisão **não aprova** o journal: avalia só a fonte e os fakes. Os resultados da coordenação serão revisados quando chegarem.

**Próxima rodada:** commit da UI. A captura deve ficar atrás de gate `false`, o import deve ser sempre negado sem caminho alternativo para `handle`, e o remetente deve vir de `chrome.runtime.MessageSender`. Se a UI gerar `requestId`, ela deve atender A-J4.

## 5. Comandos

- `git cat-file -t 90452af`;
- `git log --oneline -3 90452af`;
- `git diff --stat` e `git diff 4a312a3 90452af -- service.ts protocol.ts`;
- `git show 90452af:…/journal.ts`, mais `grep` em `fake-idb.ts`, `journal.test.ts`, `service.test.ts` e `GLOBAL_IMPORT.md`;
- `git rev-parse 90452af:<arquivo>` e `sha256sum` dos blobs.

Nenhuma suíte, instalação, browser, WordPress, Docker ou REST. Nenhum código foi alterado.
