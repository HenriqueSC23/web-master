# QA — adendo N1: política de snapshot do painel (`e156ac1`)

Data: 2026-12-05. Claude QA, branch `codex/poc-global-tokens-qa`. Leitura dos blobs fixos de `e156ac1` sobre `f25f2b8` (`git diff`/`git show`). **Nada foi executado nesta revisão.** Fecha só o achado N1 do [fechamento](GLOBAL_GLOBALS_CLOSEOUT_2026-12-05.md).

## Fatos

- O novo `scripts/global-snapshot-policy.mjs` é puro e sem I/O. `REVIEW_OPTIONS` é congelado e tem exatamente quatro nomes:
  - `_elementor_free_to_pro_upsell`;
  - `_elementor_notifications_data`;
  - `_elementor_v4_promotions`;
  - `elementor_pro_setup_panel_promotion_assets_data`.
- Uma entrada só é conhecida se tiver exatamente as chaves `{site, option}`, com `site` igual a `a` ou `b` e um nome dessa lista (comparação exata, sem regex). Diff vazio dá `unchanged`. Só nomes conhecidos dão `review`, que nunca é tratado como "unchanged". Qualquer outra entrada dá `fail`, incluindo:
  - kit, `post-added`/`post-removed`, campos de post e metas, que vêm de `diffSnapshots`, sempre com chaves extras;
  - nome parecido, site desconhecido ou forma malformada.
- `global-tokens-panel.mjs`:
  - removeu a regex ampla `HOUSEKEEPING`;
  - grava `snapshots.verdict`, a lista `review` e `unknownCount`;
  - `passed` exige `verdict` definido e diferente de `fail`.
- `--browser` é um enum fechado `chrome|edge`, com padrão `chrome`; fora disso dá `BROWSER_NOT_ALLOWED`. O diff só troca o binário passado a `launch`. Não há URL, host nem permissão nova, e `feature.ts:9` continua `GLOBALS_CAPTURE_ENABLED = false`.
- O teste `global-snapshot-policy.node-test.mjs` tem 5 casos: vazio; os quatro nomes nos dois sites; nomes parecidos ou antes tolerados; campo extra, site ou forma malformada; e post/meta/kit/global ao lado de nomes conhecidos. Os resultados 5/5 são relato da coordenação; não os executei.

## Parecer

N1 está **resolvido** no classificador: é uma lista fechada, com resultado explícito `REVIEW` e falha para tudo que é desconhecido.

Há duas observações de baixa gravidade, sem bloqueio:

1. Uma execução com `verdict: 'review'` também tem `passed: true`. Quem consome o relatório precisa ler `verdict` e `review`, e nunca tratar `passed` como "nenhuma option mudou".
2. Esta política vale só para o harness do painel. O `compare` da jornada (`0112ecc`) segue as próprias tabelas fail-closed, e convém mantê-las coerentes se surgirem novos nomes.

## Limites

- Não li `global-journal-browser.mjs` nem os `results.json` das provas de IndexedDB no Chrome e no Edge. Os resultados 12/12 são relato da coordenação.
- A prova de UI no Edge sobre a build integrada está em andamento e não foi promovida.
- O import continua desligado. Os gates do fechamento anterior seguem valendo.
