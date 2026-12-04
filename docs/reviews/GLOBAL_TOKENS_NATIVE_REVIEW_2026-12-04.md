# QA — inserção nativa do template importado em B135 (globals F1)

Data: 2026-12-04. Frente: Claude QA, somente arquivos/fonte/offline. Base `3e84723` (integração `b0eb1e9`), branch `codex/poc-global-tokens-qa`. Sem Docker, browser, WordPress ou REST. **Esta revisão é anterior à execução nativa: não aprova a inserção.** Revisão final dos artefatos (`global-tokens-journey.mjs`, `GLOBAL_TOKENS.md`, `evidence/global-tokens-native-2026-12-04.json`) fica para retomada.

## 1. Insumos revisados

| Insumo (privado, checkout de integração `.local/claude-globals/`) | SHA-256 |
| --- | --- |
| `globals-insert-ready-1602.json` (marcador) | `d8255766…bee8` |
| `resume-before.json` (baseline por chave, A e B) | `2e680442…2a61` |
| `keyed-snapshot.php` / `.py` (somente leitura, SHORTINIT/SELECT) | `72857cd2…1628` / `515af2bb…c7dc7` |

Fonte de apoio: ZIP pinado `elementor.4.4.2.zip`, SHA-256 `e767e637…c4a3ed5` reconferido localmente, lido por `zipfile`. Base do QA anterior: [preflight](GLOBAL_TOKENS_PREFLIGHT_REVIEW_2026-12-04.md) e [checkpoint](../experiments/GLOBAL_TOKENS_NATIVE_CHECKPOINT.md).

## 2. Fatos

**Do marcador:** escrita de página só em B135; A66 origem, B134 controle; labels próprios `wmf1-g0412-*` e `DUP_…`; importados B `g-263313c`/`e-gv-645a8f2` `#1F6F5C`; controle B `g-2ba113f`/`e-gv-bacf386` `#B0261E`; sonda única em `e-gv-7c25e70` `#2955D9 → #1F6F5C`; sem novas páginas/reimport, sem escrita direta de meta, sem exclusão/sobrescrita de globals, extensões desativadas. Snapshot de backup `20261204T160206995089Z`.

**Do baseline (hashes, sem valores):** A tem 18 posts não-revisão e 33 options `%elementor%`; B 39 posts e 41 options; kit 4 nos dois. B135 é `page`/`draft` sem `_elementor_data`, com índices de uso `=1`. Por `sha256(class_id)` em `_elementor_global_class_id`: A67=`g-7882e1d`, B136=`g-2ba113f`, B140=`g-263313c`. B140 já tem `_elementor_global_class_using_documents` não vazio (16 bytes), provavelmente o template B141; o valor não está no baseline. `_elementor_global_classes_sync_to_v3` tem o mesmo hash/6 bytes em A e B.

**Da fonte 4.4.2:** `global-classes-relations.php:18–25,245–268`: ao salvar documento, Elementor regrava `_elementor_used_global_class*`/`usage_indexed*` do próprio documento e acrescenta/remove o documento na meta `_elementor_global_class_using_documents*` **do CPT da classe**. Portanto a inserção em B135 altera legitimamente B140, fora da página. `style-fonts.php:9` define options `elementor_atomic_styles_fonts-{style_key}` (apagadas quando vazias). `element-cache/module.php:37–45`: `_elementor_element_cache_unique_id` é chave gerada uma vez, não cache invalidável — mudança não é esperada.

## 3. Riscos e lacunas para a execução

1. **Reimport acidental:** inserir o template da biblioteca pode reabrir o diálogo de globals. Qualquer `keep_create` cria novo CPT `e_global_class` (`DUP_DUP_…`) e reescreve metas do kit B; qualquer sobrescrita altera B136/B140. Ambos reprovam. Registrar a opção escolhida no diálogo.
2. **Sonda A não verificável por hash:** a coleção de variáveis é um único JSON no kit; watermark muda mesmo após restaurar. Hash diferente é esperado e não prova que só `e-gv-7c25e70` mudou nem que voltou para `#1F6F5C`. Exige readback do valor das **variáveis próprias** antes/durante/depois.
3. **Sonda invalida cache do site A inteiro** (fonte, adendo 7 do preflight): `_elementor_css`/`_element_cache`/`_page_assets` em todos os posts A e options de validade. Isso é cache, não conteúdo; exige nova renderização de A66 e de um controle A.
4. **Independência real** só se prova no frontend: com A azul, B135 continua verde e B134 vermelho; depois A66 volta para verde. Readback de hash não substitui isso.
5. **Undo/redo:** globals estão fora do histórico do documento. Undo deve remover só a inserção; não pode apagar `g-263313c`/`e-gv-645a8f2`. Undo seguido de save desvincula B135 de B140; o estado final salvo precisa conter a inserção.
6. **Cobertura do baseline:** exclui revisões/autosaves, `_edit_lock`/`_edit_last`, transients, options sem `elementor` no nome e **arquivos de uploads** (`css/*`, `design-system-sync.css`, mídia). O comparador não enxerga esses itens.
7. **Marcador:** não fixa o ID do template B141, o hash do baseline nem o site da sonda (inferido como `source.site`). Recomendo incluí-los no `evidence`.
8. ProElements 4.4.2 não é Pro oficial; resultado vale só para esse provider.

## 4. Lista objetiva de aceite deste recorte

Cada item exige evidência própria no `evidence` final. Mocks ou observação sem artefato não contam.

1. Snapshot "after" pelo mesmo `keyed-snapshot` e comparador sem `FAIL`. Se houver `UNKNOWN`, `NEEDS_READBACK` ou promoção/feeds remotos, cada um aparece listado e explicado.
2. Nenhum post novo/removido (exceto revisões, fora do escopo); B141 e CPTs B136/B140 com `_elementor_global_class_data` idênticos; kit B sem mudança em `_elementor_global_variables` e `_elementor_global_classes_*`.
3. Readback de B135: árvore com a classe `g-263313c`; referência à variável `e-gv-645a8f2`, sem `g-2ba113f`/`e-gv-bacf386`; nenhum override local que mascare a classe.
4. Save → reabrir no editor → mesmo readback; status/publicação registrados.
5. Frontend anônimo, sem extensão, origens externas bloqueadas: B135 `rgb(31,111,92)` e B134 `rgb(176,38,30)` em 1440/768/390; sem URL WebMaster/extensão.
6. Undo e redo da inserção no editor com resultado observado, globals intactos após undo; estado final salvo = inserção presente.
7. Sonda: somente `e-gv-7c25e70` em A muda para `#2955D9` (readback). Frontend A66 azul, B135 verde e B134 vermelho. Restaurar para `#1F6F5C` com readback e A66 verde; cache de A explicado.
8. Relatório separa fonte, fato runtime e hipótese; não marca T06/T07/T11–T13 como totalmente aprovados. O recorte cobre um template, uma classe, uma variável, estado desktop/nulo, um provider B e um navegador.

## 5. Comparador offline

Auxiliar privado `.local/globals-native-compare.py` (ignorado pelo Git). Uso:
`python -I globals-native-compare.py BEFORE AFTER MARKER [--probe-done] [--out OUT]`. Só lê hashes/bytes, não imprime valores e recusa sobrescrever `--out`.

| Classe | Chaves explícitas | Efeito |
| --- | --- | --- |
| `DECLARED` | B135: status/título/conteúdo, `_elementor_data`, `_data_last_editor`, `_page_settings`, `_edit_mode`, `_version`, `_pro_version`, `_template_type`, `_wp_page_template`, `_controls_usage`, `_migrations_state*`, índices de uso | aceito |
| `DERIVED` | `_elementor_global_class_using_documents*` **somente** no CPT cujo ID hasheado é `g-263313c` | aceito; conteúdo a confirmar por readback |
| `CACHE` | metas `_elementor_css`, `_element_cache`, `_page_assets`; options `_elementor_assets_data`, `elementor-custom-breakpoints-files`, `_elementor_design_system_sync_css_meta`, prefixos `elementor_atomic_cache_validity__`, `elementor_atomic_styles_fonts-` | aceito e listado |
| `NEEDS_READBACK` | `_elementor_global_variables` do kit A, só com `--probe-done` | `INCONCLUSIVE` até readback |
| `PROMO_ASSETS` / `REMOTE_FEED` | upsell/v4 promotions, `*_assets_data` de banner/pointer/side menu/onboarding, `*_promotion_assets_data`; `remote_info_*`, `_notifications_data` | `REVIEW`: listados por nome, sem causalidade atribuída |
| `UNKNOWN` | qualquer outra option (ex.: `elementor_log`, `_element_cache_unique_id`) | `INCONCLUSIVE` |
| `FAIL` | qualquer outra mudança em post/meta preexistente, kit ativo, post novo/removido, mapa de classe alterado, variáveis do kit B, A sem `--probe-done` | reprova |

Veredito: `FAIL > INCONCLUSIVE > REVIEW > PASS_KEYED`; saída 1/2/0. `PASS_KEYED` vale só para o escopo do snapshot (§3.6).

O auxiliar não reconstitui as metas agregadas do lote anterior (A8/A10/A52). Elas continuam **inconclusivas** e não são atribuídas a cache.

## 6. Comandos realmente executados

- `git log`/`git status`; leitura dos documentos AGENTS/README/DECISIONS/PROJECT_STATUS, checkpoint e preflight; `cat`/`sha256sum` dos insumos privados.
- `sha256sum` do ZIP pinado; Python `-I` + `zipfile` com busca das chaves e leitura de `global-classes-relations.php`, `style-fonts.php` e `element-cache/module.php`.
- Python `-I` para inventariar o baseline e mapear os CPTs por hash do ID.
- Comparador: baseline × baseline → `PASS_KEYED`, saída 0. Dez mutações sintéticas **em memória** validaram o próprio comparador, sem testar o produto: inserção, promoção, option desconhecida, CPT de controle, variáveis de B, variáveis de A com e sem a sonda, post novo, cache de B134 e dados de B134. Os resultados foram `PASS_KEYED`, `REVIEW`, `INCONCLUSIVE`, `FAIL`, `FAIL`, `INCONCLUSIVE`/`FAIL`, `FAIL`, `PASS_KEYED` e `FAIL`, conforme esperado.
- Nenhuma suíte de produto, Docker, browser, WP ou REST.
