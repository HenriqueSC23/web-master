# QA globals F1 — fechamento curto (journal, captura no painel, C1)

Data: 2026-12-05. Claude QA, branch `codex/poc-global-tokens-qa`. Esta revisão leu diffs de commits fixos e conferiu resumos de evidência já produzidos. **Nada foi executado nesta revisão:** nenhum teste, browser, WordPress, Docker, REST ou CDP. Não houve import real. Este documento fecha os achados abertos em [journal](GLOBAL_JOURNAL_REVIEW_2026-12-05.md) e [captura no painel](GLOBAL_CAPTURE_PANEL_REVIEW_2026-12-05.md).

## 1. Objetos revisados

| Objeto | Referência | Leitura |
| --- | --- | --- |
| Correção do journal | `b503b44` sobre `90452af`, branch `codex/poc-global-import-adapter` | `git diff 90452af b503b44`: 7 arquivos, 123 inserções e 19 remoções |
| Prova da captura no painel | `f25f2b8` sobre `95895ea`, branch `codex/poc-global-capture-native` | `git diff --stat`: doc, evidência JSON, harness `scripts/global-tokens-panel.mjs` e `client.test.ts`; `feature.ts` não mudou |
| Evidência bruta do painel | `wm-claude-media-cases/…/test-results/globals/panel-1796488269339/results.json` | SHA-256 `20cdeb4b…f8ca`. Li só `passed: true` e `failure: null`; perfil e artefatos de build não foram abertos |
| Prova privada do journal (Chrome) | integração `.local/claude-globals/idb-proof-1796488384522/results.json` | SHA-256 `68feae68…52ee`. `commit: b503b44…`, Chrome 158.0.8127.108, `passed: true`, 12/12 checks |
| Teste C1 da coordenação | integração, `apps/extension/src/globals/feature.test.ts`, **sem commit** | Li só o diff do teste nomeado, com +10 linhas |

## 2. Estado dos achados

| Item | Estado | Base |
| --- | --- | --- |
| **J1** durabilidade | **Resolvido na fonte; prova real parcial** | `journal.ts` abre `db.transaction(..., 'readwrite', { durability: 'strict' })` e confere `tx.durability === 'strict'` **antes** de qualquer get/put. Se não conferir, aborta e devolve `null`, que vira `unavailable`, sem fallback relaxado. A prova Chrome registra `strictDurabilityObserved`. **Limite:** não prova a persistência após queda do SO ou do navegador, quota ou eviction. |
| **J2** runbook | **Resolvido (documental)** | O `GLOBAL_IMPORT.md` em `b503b44` traz "Reconciliação manual (runbook mínimo; nada implementado)" e proíbe usar como "retry": apagar o perfil ou os dados da extensão, reinstalar, limpar o IndexedDB, apagar globals ou reenviar o `requestId`. Continua sem API de unlock ou clear. |
| **J3** `ran:false` | **Resolvido** | Em `service.ts`, depois que o `process` é despachado, `!pout.ran` passa a gerar `uncertain(...)`, com detalhe `not-ran-claimed`, e não mais `preRun`/`aborted`. A página não consegue liberar o alvo. |
| **C1** uma camada com gate `true` | **Resolvido na integração, com duas barreiras** | O roteador recusa `import` sempre (`95895ea`). O serviço do background é criado sem `journal`, então o import direto devolve `journal`/`journal-unavailable`. O teste nomeado da coordenação faz uma captura válida (1 MAIN) e um import direto ao serviço, recusado sem MAIN adicional. **O teste ainda não está commitado.** A suíte integrada de 845 é relato da coordenação; não a executei. |
| A8, premissas nativas do import | **Pendente** | Não houve import real. |

Testes relatados pela escritora em `b503b44`: 64 focados (12 journal, 37 service e 15 page) e typecheck. Não os executei.

## 3. Prova da captura no painel (`f25f2b8`)

A evidência commitada `evidence/global-capture-panel-2026-12-05.json` resume a execução:

- **Ambiente:** Chrome 158 headless com perfil novo. O caminho exercitado é o clique real no Navigator, `triggerAction`, o clique real no botão, a rota fechada e o MAIN.
- **Gate:** `committedGate: false`. Com o gate ligado só numa cópia temporária, `backgroundHasService: true`; com o gate desligado, `false`. O código restaura `feature.ts` e confere o conteúdo original antes do build sem gate.
- **A66:** 24 checks verdadeiros, entre eles:
  - `forgedClickNoGet` e `doubleClickNoSecondGet`;
  - `exactlyTwoCaptureGets`: a janela registra só `GET global-classes-styles` e `GET variables-list`;
  - `noNonGetDuringCapture`;
  - `modelUnchanged` e `cleanAndSelectionKept`.
- **B135:** 17 checks, todos verdadeiros.
- **Resultado:** 4 elementos, 1 classe e 1 variável, com digest de 32 hex.
- **Snapshot por chave:** `postsMetaKitChanged: false`. Mudaram apenas **quatro options em B, listadas por nome**: `_elementor_free_to_pro_upsell`, `_elementor_notifications_data`, `_elementor_v4_promotions` e `elementor_pro_setup_panel_promotion_assets_data`.

**As options mudaram:** isso não é ausência de alteração global. A causa não foi atribuída.

A tentativa anterior falhou no harness, por `triggerAction` em target de página, antes de qualquer clique de captura. Ela está preservada no JSON.

## 4. Achados novos

**N1 — O harness do painel usa um classificador de housekeeping próprio e mais amplo (BAIXO).** `global-tokens-panel.mjs:75` aceita `elementor_[a-z_]+_(promotion_)?assets_data` e `_elementor_notifications_data`. É o mesmo padrão amplo removido do `compare` fail-closed em `0112ecc`. No `compare`, `_elementor_notifications_data` é desconhecida, portanto `FAIL`. A evidência desta execução **não é afetada**, porque as quatro mudanças estão listadas por nome. Para próximas provas, recomendo reutilizar `compareKeyed`/`keyedVerdict` ou nomes exatos, com feeds remotos reportados como `REVIEW` explícito.

**N2 — A prova do journal é de laboratório (LIMITE).** A prova Chrome usou um wrapper privado de extensão com IndexedDB real e duas paradas e reinícios do worker. Não houve import de produção, WordPress, queda de SO, quota nem eviction. A tentativa no Edge (`idb-proof-1796488512425`) falhou **no harness** antes dos checks e está sendo repetida: **pendente**, não promover.

Nenhum achado crítico.

## 5. Gates

- **Captura no painel:** há prova real Chrome A66/B135 com o gate ligado só temporariamente, e o gate commitado continua `false`. Ligá-lo de forma permanente é decisão da coordenação. Edge e a matriz não foram provados aqui.
- **Import:** continua desligado, com duas barreiras. Antes de habilitar:
  - o commit do teste C1;
  - a prova Edge do journal;
  - a prova nativa do import (A8), com manifesto, `compare` fail-closed, save/reopen e frontend após a invalidação autorizada;
  - a injeção explícita de `journal` numa unidade própria.
- F1, T11 e o MVP **não** são fechados por esta revisão.

## 6. Comandos

- `git diff --stat` e `git diff 90452af b503b44` em `journal.ts`/`service.ts`;
- `git show b503b44:…/GLOBAL_IMPORT.md` com `grep`;
- `git diff --stat 95895ea f25f2b8`;
- `git show f25f2b8:` na evidência JSON (resumo dos campos) e no harness (linhas 73–76 e 270–287);
- Python `-I` com leitura dos campos `passed`/`failure`/`checks`/`scope` dos dois `results.json`, mais `sha256sum`;
- `git -C <integração> diff -- apps/extension/src/globals/feature.test.ts`.

Não li perfis, logs, segredos nem dados de CDP, e não alterei código.
