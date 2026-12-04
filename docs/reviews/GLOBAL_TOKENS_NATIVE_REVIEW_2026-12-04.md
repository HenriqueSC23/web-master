# QA — inserção nativa do template importado em B135 (globals F1)

Data: 2026-12-04. Revisão inicial Claude QA, atualização Codex após o esgotamento do Claude, conforme exceção vigente. Branch `codex/poc-global-tokens-qa`. **Esta frente só leu arquivos/fonte e executou verificações offline:** sem Docker, browser, WordPress ou REST. A coordenação é a única operadora dos laboratórios. As seções iniciais registram o planejamento; o adendo 7 contém a revisão dos artefatos efetivamente produzidos.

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

**Da fonte 4.4.2:** `global-classes-relations.php:18–25,245–268`: ao salvar documento, Elementor regrava `_elementor_used_global_class*`/`usage_indexed*` do próprio documento e acrescenta/remove o documento na meta `_elementor_global_class_using_documents*` **do CPT da classe utilizada**. Se B135 reutilizasse a classe importada anterior, isso poderia alterar B140; o `keep_create` efetivamente produziu outra classe, B149. Não se deve liberar alteração em B140 por essa previsão inicial. `style-fonts.php:9` define options `elementor_atomic_styles_fonts-{style_key}` (apagadas quando vazias). `element-cache/module.php:37–45`: `_elementor_element_cache_unique_id` é chave gerada uma vez, não cache invalidável — mudança não é esperada.

## 3. Riscos e lacunas para a execução

1. **Cópias e sobrescrita são casos distintos:** a coordenação autorizou `keep_create` no diálogo de inserção, com manifesto dos novos recursos próprios. O runtime gerou `DUP_<label>1`, `2` etc. Novos CPTs e metas do kit correspondentes são esperados quando declarados e conferidos; sobrescrever os globals anteriores continua reprovado. A regra inicial de reprovar toda cópia era uma proposta de QA, não um gate do responsável.
2. **Sonda A não verificável por hash:** a coleção de variáveis é um único JSON no kit; watermark muda mesmo após restaurar. Hash diferente é esperado e não prova que só `e-gv-7c25e70` mudou nem que voltou para `#1F6F5C`. Exige readback do valor das **variáveis próprias** antes/durante/depois.
3. **Sonda invalida cache do site A inteiro** (fonte, adendo 7 do preflight): `_elementor_css`/`_element_cache`/`_page_assets` em todos os posts A e options de validade. Isso é cache, não conteúdo; exige nova renderização de A66 e de um controle A.
4. **Independência real** só se prova no frontend: com A azul, B135 continua verde e B134 vermelho; depois A66 volta para verde. Readback de hash não substitui isso.
5. **Undo/redo:** globals estão fora do histórico do documento. Undo deve remover só a inserção, preservando os recursos anteriores e os novos recursos próprios. Se houver save após undo, o índice reverso da classe efetivamente usada precisa ser conferido; nesta execução é B149, não B140. O estado final salvo precisa conter a inserção.
6. **Cobertura do baseline:** exclui revisões/autosaves, `_edit_lock`/`_edit_last`, transients, options sem `elementor` no nome e **arquivos de uploads** (`css/*`, `design-system-sync.css`, mídia). O comparador não enxerga esses itens.
7. **Marcador:** não fixa o ID do template B141, o hash do baseline nem o site da sonda (inferido como `source.site`). Recomendo incluí-los no `evidence`.
8. ProElements 4.4.2 não é Pro oficial; resultado vale só para esse provider.

## 4. Lista objetiva de aceite deste recorte

Cada item exige evidência própria no `evidence` final. Mocks ou observação sem artefato não contam.

1. Snapshot "after" pelo mesmo `keyed-snapshot` e comparador sem `FAIL`. Se houver `UNKNOWN`, `NEEDS_READBACK` ou promoção/feeds remotos, cada um aparece listado e explicado.
2. Nenhuma exclusão ou adição fora do manifesto. B136/B140 preservam suas definições; alterações de kit devem corresponder aos novos IDs e vir acompanhadas do readback dos recursos anteriores. Na etapa posterior de regenerar cache não se admite novo recurso nem mudança de valor de global.
3. Readback final de B135: classe nova `g-62dbf9b` e variável `e-gv-409c867`, sem usar `g-2ba113f`/`e-gv-bacf386` do controle vermelho; nenhum override local que mascare a classe. A cópia anterior `g-263313c`/`e-gv-645a8f2` permanece preservada.
4. Save → reabrir no editor → mesmo readback; status/publicação registrados.
5. Frontend anônimo, sem extensão, origens externas bloqueadas: B135 `rgb(31,111,92)` e B134 `rgb(176,38,30)` em 1440/768/390; sem URL WebMaster/extensão.
6. Undo e redo da inserção no editor com resultado observado, globals intactos após undo; estado final salvo = inserção presente.
7. Sonda: somente `e-gv-7c25e70` em A muda para `#2955D9` (readback). Frontend A66 azul, B135 verde e B134 vermelho. Restaurar para `#1F6F5C` com readback e A66 verde; cache de A explicado.
8. Relatório separa fonte, fato runtime e hipótese; não marca T06/T07/T11–T13 como totalmente aprovados. O recorte cobre um template, uma classe, uma variável, estado desktop/nulo, um provider B e um navegador.

## 5. Comparador offline

O comparador privado foi ajustado para reconhecer o manifesto explícito dos sete pares criados, vinculado por SHA-256 aos snapshots e aos arquivos reais de readback. Sem esse manifesto, os novos posts e as alterações de kit continuam reprovados. Não substituir a conciliação pelo exit code do comparador JS da jornada, cujas limitações estão no adendo 7.

Auxiliar privado `.local/globals-native-compare.py` (ignorado pelo Git). Uso:
`python -I globals-native-compare.py BEFORE AFTER MARKER [--manifest MANIFEST] [--probe-done] [--out OUT]`. Lê snapshots por hash/bytes e, quando declarado, os arquivos de readback vinculados ao manifesto; não imprime valores CSS/fontes e recusa sobrescrever `--out`.

| Classe | Chaves explícitas | Efeito |
| --- | --- | --- |
| `DECLARED` | B135: status/título/conteúdo, `_elementor_data`, `_data_last_editor`, `_page_settings`, `_edit_mode`, `_version`, `_pro_version`, `_template_type`, `_wp_page_template`, `_controls_usage`, `_migrations_state*`, índices de uso | aceito |
| `DECLARED_NEW` | somente B143..B149 com IDs, labels, tipo, estado, parent, fingerprint e metas declarados no manifesto | aceito após conferir os readbacks e preservar os recursos anteriores |
| `GLOBAL_STORE_VERIFIED` | chaves explícitas de labels, ordem, mapa de posts e variáveis do kit B | exige o mesmo manifesto e os arquivos de readback vinculados; outras chaves continuam reprovadas |
| `MIGRATION_REVIEW` | somente a adição observada de `_elementor_migrations_state_d2a1` em B141 | `REVIEW`; registrada separadamente de cache |
| `NEEDS_READBACK` | `_elementor_global_class_using_documents*` no CPT da classe de destino | `INCONCLUSIVE`; hash não confirma a lista de documentos |
| `CACHE` | metas `_elementor_css`, `_element_cache`, `_page_assets`; options `_elementor_assets_data`, `elementor-custom-breakpoints-files`, `_elementor_design_system_sync_css_meta`, prefixos `elementor_atomic_cache_validity__`, `elementor_atomic_styles_fonts-` | aceito e listado |
| `NEEDS_READBACK` | `_elementor_global_variables` do kit A, só com `--probe-done` | `INCONCLUSIVE` até readback |
| `PROMO_ASSETS` / `REMOTE_FEED` | nomes explícitos de upsell/v4 promotions, banner/pointer/side menu/onboarding, `elementor_pro_setup_panel_promotion_assets_data`, feeds e notificações | `REVIEW`: listados por nome, sem causalidade atribuída; sufixo de promoção sozinho não libera option desconhecida |
| `UNKNOWN` | qualquer outra option (ex.: `elementor_log`, `_element_cache_unique_id`) | `INCONCLUSIVE` |
| `FAIL` | qualquer outra mudança em post/meta preexistente, kit ativo, post novo fora do manifesto/removido, mapa de classe alterado, store sem readback verificado ou A sem `--probe-done` | reprova |

Veredito: `FAIL > INCONCLUSIVE > REVIEW > PASS_KEYED`; saída 1/2/0. `PASS_KEYED` vale só para o escopo do snapshot (§3.6).

O auxiliar não reconstitui as metas agregadas do lote anterior (A8/A10/A52). Elas continuam **inconclusivas** e não são atribuídas a cache.

Na conciliação `resume-before → cache-before`, o resultado foi **REVIEW**: 7 posts novos declarados, 5 alterações de store com readback verificado, 6 mudanças da página de destino, 6 de cache, 1 migração e 3 options de promoção listadas. Nenhum `FAIL`, `UNKNOWN` ou `NEEDS_READBACK` nesse intervalo. Os dois recursos anteriores do kit B mantêm seus registros; a definição da classe de controle também foi comparada integralmente. O manifesto não homologa o CSS individual dos seis pares órfãos.

No intervalo posterior `cache-before → cache-after`, o resultado foi **PASS_KEYED**, com 15 diferenças exclusivamente nas chaves explícitas de cache de B. Os 46 posts de B permanecem, sem novo recurso, exclusão, alteração de conteúdo da página ou store global; A não mudou nesse intervalo. Isso se limita às chaves capturadas pelo snapshot, sem cobrir arquivos ou opções excluídas. O readback integral antes/depois do clique e o frontend anônimo são evidências separadas.

## 6. Comandos realmente executados

- `git log`/`git status`; leitura dos documentos AGENTS/README/DECISIONS/PROJECT_STATUS, checkpoint e preflight; `cat`/`sha256sum` dos insumos privados.
- `sha256sum` do ZIP pinado; Python `-I` + `zipfile` com busca das chaves e leitura de `global-classes-relations.php`, `style-fonts.php` e `element-cache/module.php`.
- Python `-I` para inventariar o baseline e mapear os CPTs por hash do ID.
- Comparador: baseline × baseline → `PASS_KEYED`, saída 0. Dez mutações sintéticas **em memória** validaram o próprio comparador, sem testar o produto: inserção, promoção, option desconhecida, CPT de controle, variáveis de B, variáveis de A com e sem a sonda, post novo, cache de B134 e dados de B134. Os resultados foram `PASS_KEYED`, `REVIEW`, `INCONCLUSIVE`, `FAIL`, `FAIL`, `INCONCLUSIVE`/`FAIL`, `FAIL`, `PASS_KEYED` e `FAIL`, conforme esperado.
- Atualização privada com manifesto: `.local/globals-owned-manifest.py`, `.local/globals-native-compare.py ... --manifest .local/globals-owned-manifest.json` e `.local/globals-private-compare-verify.py`. Os **13 casos offline** passaram, incluindo o mesmo intervalo real com/sem manifesto e recusas de novo post não declarado, fingerprints divergentes, alteração de definição anterior e mapa legado. Options desconhecidas e sonda sem readback permanecem inconclusivas/reprovadas conforme o caso. Esses testes verificam o auxiliar, não a integração WordPress.
- Cache: `.local/globals-native-compare.py .../cache-before.json .../cache-after.json .../cache-ready-1630.json --out .local/globals-cache-compared.json` → `PASS_KEYED`, 15 chaves de cache. SHA-256 do before `0b49bdb0…a5a8`, after `c3255657…ebba`, marcador `44de91de…a11c`.
- Nenhuma suíte de produto, Docker, browser, WP ou REST.

## 7. Revisão dos artefatos nativos e do cache

**Resultado do recorte:** inserção/remapeamento, undo/redo e save/reopen têm evidência positiva no editor. O frontend anônimo inicialmente falhou e só passou depois de **um clique nativo em Clear Files & Data**, autorizado pela coordenação no laboratório B. Isso valida o controle de cache observado, não um transporte automático de globals pela extensão. A independência após alterar a origem ainda não foi revisada neste checkpoint. Não há aceite integral de T06/T07/T11–T13 nem do MVP.

Arquivos de execução privados lidos, sem acessar perfis nem cookies:

- `insert-1796401259397/results.json`: `insertedWithKeepCreate`, `undoRedoKeepsGlobals`, `saveReopen` verdadeiros; falha `FRONTEND_COLORS`.
- `cache-clear-1796402152666/results.json`: `clicks:1`, botão nativo confirmou `success`, contagens 9 classes/9 variáveis.
- `cache-read-1796402532927/results.json`: readback completo igual ao anterior ao clique — variáveis, labels frontend/preview e estilos dos dois IDs consultados. As duas variáveis originais e a definição da classe vermelha também coincidem com `import-final.json` do checkpoint anterior.
- `frontend-1796402174357/results.json`: B135 verde, B134 vermelho e A66 verde nas larguras 1440/768/390; variável CSS definida, sem admin bar, painel ou overflow. O código usa contexto novo anônimo, cache HTTP desativado, HTTPS e origem oposta bloqueados.

A normalização de undo/redo preserva IDs de elementos, tipos, referências globais e propriedades; troca apenas os identificadores de estilos locais e suas referências por posições. As chaves removidas pela comparação semântica são estado de editor/valores vazios documentados. O redo é verificado fora de inputs porque o painel de busca recebe foco após undo. Não há escrita direta em `_elementor_data` nem substituição dos elementos por DOM/screenshot.

Os sete novos posts `B143..B149` correspondem por hash de `_elementor_global_class_id` aos IDs do manifesto. Todos são `e_global_class` publicados, parent 0, e seus títulos correspondem aos labels declarados. Seis pares são artefatos órfãos de tentativas abortadas do harness; só `card7/color7` são usados por B135. Eles não foram apagados. Isso não equivale a homologar o CSS dos órfãos.

### Achados concretos e correções

1. **Marcador interpolado no helper de cache original:** a lista de IDs entrava na expressão MAIN sem regex nem serialização JS. O marcador real era seguro, portanto a prova não é invalidada. A versão entregue nesta revisão valida o envelope e os IDs/posts/roots/labels/cores/contagens exatos do recorte antes de construir a expressão ou iniciar o browser; os cinco paths GET são ainda serializados por `JSON.stringify`.
2. **Lock original não era exclusivo:** `existsSync` antes do login seguido de `writeFileSync` comum permitia duas instâncias passarem e clicarem. A nova reserva usa `openSync(...,'wx')`, `fsync`, fica junto ao caminho canônico do marcador e nunca é apagada em erro/incerteza. Marcadores com hard links são recusados. **O clique antigo já ocorrido precisa ser conciliado pela coordenação para o ledger novo antes de qualquer execução operacional; esta revisão não clicou novamente.**
3. **Exit 0 do `compareKeyed` da jornada não certifica preservação:** um novo post é listado em `added`, mas não afeta o exit code. As regexes amplas aceitam `foreign_design_system_sync_config` como cache e `foreign_promotion_security_config` como housekeeping. Os três casos foram reproduzidos offline e retornariam 0. Não alterei esse comparador de produção; o review exige manifesto por ID, chaves explícitas e readback, com desconhecidos destacados.

Os novos `global-tokens-cache.mjs` e `global-tokens-cache.verify.mjs` são importáveis sem abrir browser. Testes Node fora do glob Vitest: **24/24 passaram**, incluindo marcador com script/ID incorreto, origem/post/label/cor/contagem incorretos, getter não executado, JSON malformado ou grande, recusa antes do launcher, reserva repetida sem sobrescrita, alias de caminho, reserva vazia/incerta preservada e hard links recusados. `node --check` aprovado. São testes das guardas; não reexecutam o clique nem homologam o fluxo de WordPress.

Comandos desta atualização: leitura de scripts/resultados/Markdown; `node --test apps/extension/scripts/global-tokens-cache.verify.mjs`; `node --check apps/extension/scripts/global-tokens-cache.mjs`; comparadores locais `.local/globals-review-evidence.py` e `.local/globals-compare-false-pass.mjs`. O primeiro verificou os arquivos de execução reais; o segundo alterou cópias em memória do baseline para reproduzir os limites do comparador JS. Nenhum desses auxiliares chama rede ou WordPress e nenhum foi commitado.

A limpeza dos perfis de teste foi bloqueada pela política automática na coordenação. Os diretórios continuam privados e ignorados; não tentei apagar nem contornar o bloqueio. Não foram lidos arquivos de perfil ou segredos.

## 8. Independência e finalização (adendo Claude QA)

A revisão dos artefatos de independência (`independence-probe-1796404009154`) e de finalização (`finalize-owned-1796404538892`) está em [GLOBAL_TOKENS_INDEPENDENCE_REVIEW_2026-12-04.md](GLOBAL_TOKENS_INDEPENDENCE_REVIEW_2026-12-04.md). Os itens 7 do §4 (sonda na origem) e o frontend após invalidação nativa têm evidência positiva no recorte. A comparação por chave dos três intervalos resultou em `REVIEW`, sem `FAIL`/`UNKNOWN`/`NEEDS_READBACK`. Duas options de promoção foram reclassificadas por fonte e a migração A74 foi listada separadamente. O PUT de valor igual não é neutro: exige `manage_options`, altera watermark/`updated_at` e limpa o CSS do site. Ele fica aceito **apenas** sobre a variável recém-criada do manifesto. Os demais limites do §3 e a não aprovação de T06/T07/T11–T13 permanecem.

## 9. Correção fail-closed do `compare` da jornada (Claude QA, autorizada pela coordenação)

Corrige o achado 3 do adendo 7. Alterados somente o bloco de comparação/CLI de `apps/extension/scripts/global-tokens-journey.mjs`, acima das expressões de página, e o novo `apps/extension/scripts/global-tokens-compare.verify.mjs`. As fases `journey`, o frontend e o harness de inserção não mudaram. `compareKeyed` continua importável e sem efeitos.

- **Veredito exportado:** `keyedVerdict(result)` devolve `FAIL` (exit 2), `REVIEW` (exit 3) ou `PASS` (exit 0). Também devolve `reasons` e contagens por categoria. `PASS` vale só para o escopo do snapshot, não para readback.
- **FAIL:** qualquer post novo (`added`, inclusive com ID passado em `--allow`), post removido, campo ou meta desconhecida, mudança de `type`, kit ativo ou option `elementor_active_kit`, site ausente ou extra, snapshot malformado (`invalid`, sem eco de valores) e entrada ilegível no CLI.
- **Cache (`derived`):** só chaves exatas. Metas `_elementor_css`, `_elementor_element_cache` e `_elementor_page_assets`. Options `_elementor_design_system_sync_css_meta`, `_elementor_assets_data` e `elementor-custom-breakpoints-files`, mais os prefixos exatos `elementor_atomic_cache_validity__` e `elementor_atomic_styles_fonts-`. Cada entrada traz chave e estado. As regexes amplas `/design[-_]system[-_]sync/`, `/promotion/`, `/upsell/`, `/_elementor_global_css/` e `/elementor_css_print/` foram removidas.
- **REVIEW:** `globalStore`, as sete metas de store do kit ativo, exige readback externo. `housekeeping` cobre as nove options de promoção nomeadas por fonte e as metas `_elementor_migrations_state_xxxx`, sem causalidade presumida. Nenhuma delas resulta em exit 0.
- **`--allow site:id`:** formato validado; aceita só mudanças de campo/meta da página existente declarada; não aceita post novo nem troca de tipo.

Verificação: `node --check` nos dois arquivos; `node --test apps/extension/scripts/global-tokens-compare.verify.mjs` → **8/8**. Os testes cobrem:

- os três repros: post `b:999999`; options estrangeiras com `design_system_sync`/`promotion`; store e housekeeping como REVIEW;
- metas desconhecidas, post removido, kit e site ausente;
- igualdade e cache derivado explícito passando, com o prefixo inexato `elementor_atomic_styles_fonts_x` reprovado;
- `--allow` restrito ao ID declarado;
- seis formas de snapshot malformado sem eco;
- o CLI real com exit 0/3/2.

Sete mutações da correção, em cópia ignorada, foram todas detectadas pelos testes. Elas reintroduziam:

- `added` aceito;
- regexes amplas de promoção e sync;
- store aceito;
- post novo via `--allow`;
- prefixo frouxo;
- ausência de validação.

Snapshots sintéticos apenas; sem WP/browser/Docker/REST.

Limite: o `GLOBAL_TOKENS.md:25` ainda descreve as categorias antigas, sem `added`/`invalid` nem os exits. Fica fora da área desta frente e cabe à coordenação atualizá-lo.
