# Preflight QA — classes e variáveis globais (F02/F05, T06/T07/T11–T13/T15)

Data: 2026-12-04. Frente: Claude QA, somente leitura de produto. Base `8eed015`, branch `codex/poc-global-tokens-qa`. Fonte: ZIP pinado `elementor.4.4.2.zip` (SHA-256 `e767e637…c4a3ed5`), módulos `global-classes` e `variables`, extraídos fora do repositório. Sem Docker, browser, WordPress ou API. **Nada aqui aprova produto**; fonte não substitui a probe nativa.

## 1. Fatos verificados na fonte 4.4.2 (com limite)

| # | Fato | Arquivo | Consequência para o QA |
| --- | --- | --- | --- |
| V1 | `PUT` de classes aceita `items`, `order` e `changes{added,deleted,modified,order}`; permissão `current_user_can(UPDATE_CLASS)`; `GET` exige só login; limite `MAX_ITEMS = 1000` | `global-classes-rest-api.php` L22, L150–230, L306–341 | Testar papel sem essa capability |
| V2 | Um ID em `added` que **já existe** cai em `existing_post->update_data()` e `update_label()` | `global-classes-repository.php` ~L385–405 | "Criar" com ID colidente **sobrescreve** a classe primária; reler e exigir ID inexistente antes da escrita |
| V3 | Label duplicado não falha: o servidor renomeia e responde 200 com `DUPLICATED_LABEL` e `modifiedLabels` | REST L346–391 | HTTP 200 ≠ label pretendido; ler `modifiedLabels`/readback |
| V4 | Mutações persistem por lotes de posts e depois gravam ordem/labels; não há transação única visível | repository `apply_changes`, `PERSIST_BATCH_SIZE = 100` | Falha parcial é possível; não prometer rollback |
| V5 | Contextos `frontend` e `preview` têm meta e labels separados; salvar frontend limpa preview dos IDs tocados | repository L18–22, L145–155 | Testar preview vs. publicado |
| V6 | Variáveis: list exige `edit_posts`; create/update/delete/restore/batch exigem `manage_options` | `variables/classes/rest-api.php` L42–46 | Editor sem admin não cria variável; recusar com erro claro |
| V7 | Limites: ID ≤ 64, label ≤ 50, valor ≤ 512, 1000 variáveis; ID gerado `e-gv-…`; label duplicado entre não deletados lança `DuplicatedLabel` | rest-api L31–33; `variables-collection.php` L114–150; `constants.php` | Colisão de label de variável falha (diferente de classes) |
| V8 | Valor é só `sanitize_text_field` + não vazio + tamanho; não vi gramática de cor na camada REST | rest-api L184–262 | Validação de cor fechada é nossa; checagem mais profunda é hipótese |
| V9 | **Nome CSS da variável deriva do label** quando não deletada: `--{label}`; o transformer de referência emite `var(--{label})`; deletada usa o ID | `css-renderer.php` L54–67; `global-variable-transformer.php` | Label **não** é cosmético: renomear muda o CSS. Mapa guarda ID físico **e** label efetivo |
| V10 | `watermark` em batch é validado como numérico, mas não encontrei comparação com o armazenado | rest-api L170–173, L475; `variables-service.php` | Hipótese: sem rejeição stale; provar com duas abas |
| V11 | Storage: classes em posts + metas do kit; variáveis em um JSON meta `_elementor_global_variables` do kit | repository L18–19; constants | Backup cobre ambos; save reescreve a coleção inteira |

Limites: não li `Global_Class_Post`, parser Atomic, `process_global_styles`, JS do editor nem undo. Import de design system segue [ELEMENTOR_INTEGRATION §5](../ELEMENTOR_INTEGRATION.md#5-classes-variáveis-e-design-systems): conjunto, sem merge seletivo garantido; nada prova que `process_global_styles` ou paste resolvem globals.

## 2. Invariantes (devem valer em todos os cenários)

1. **Baseline intacto:** snapshot ordenado de todas as classes (ID, label, data, order) e variáveis (ID, label, type, value, deleted) antes; depois, cada item preexistente é byte a byte igual. Diferença = reprovação.
2. **Ownership:** só recursos com prefixo próprio do laboratório (ex.: label `wmqa-…`) e ID registrado no mapa da operação podem ser criados, alterados ou removidos. Nunca `modified`/`deleted` com ID fora do mapa.
3. **Identidade:** referência no documento usa ID físico; o mapa guarda origem→destino (ID, label efetivo, revisão do pacote, site). Label igual com valor diferente não é equivalência; label diferente não "resolve" colisão (V9).
4. **Tipo fechado:** variável de cor aceita apenas gramática allowlist (`#rgb/#rrggbb/#rrggbbaa`, `rgb()/rgba()/hsl()` numéricos). Recusar `;`, `}`, `{`, `url(`, `@`, `expression`, `var(`, `\`, quebras e comentários antes de enviar, mesmo que o servidor aceite (V8).
5. **Bounds:** limites do servidor (V1/V7) e limites menores próprios do pacote (ex.: ≤ 10 classes, ≤ 10 variáveis, profundidade de variantes) recusados antes da escrita.
6. **Variantes:** cada classe preserva breakpoints e `state` (hover/focus) exatamente como no pacote; nada colapsa em desktop/null.
7. **Referências:** toda referência do subárvore aponta para ID existente no destino após o save; referência ausente ou ciclo (variável apontando para variável) → recusa antes de escrever.
8. **Sem falso rollback:** em falha parcial, relatar recursos criados com IDs; nunca apagar preexistentes/reutilizados.
9. **Independência:** frontend renderiza com extensão desativada e domínios WebMaster bloqueados; CSS gerado no site, sem URL externa/fonte paga.
10. **Site-wide:** globals afetam o site mesmo em página própria; o diff cobre o kit inteiro.

## 3. Plano mínimo — quatro cenários concretos

Matriz: laboratório A (Free) e B (Free + PRO Elements, não Pro oficial), Elementor 4.4.2, Chrome e Edge registrados separadamente. Pacote: 1 classe `wmqa-card` (fundo = variável de cor, padding desktop/tablet/mobile, `:hover` e `:focus` com cor distinta) + 1 variável cor `wmqa-accent` (`#1F6FEB`). Pré-requisito: backup da coordenação, baseline (invariante 1), página própria nova.

**C1 — Destino limpo (A e B).** Inserir pelo fluxo nativo escolhido. Esperado: 1 classe e 1 variável novas, IDs gerados pelo destino, mapa registrado, variantes intactas em 1440/768/390 + hover/focus pelo teclado. Salvar, reabrir, regenerar cache CSS, frontend sem extensão. Diff de baseline vazio.

**C2 — Colisão deliberada de label (A e B).** Antes, criar manualmente pela UI os recursos próprios `wmqa-card` (outro padding) e `wmqa-accent` (`#D73A49`), registrados no baseline. Inserir o pacote. Esperado, conforme política: reutilização só com equivalência explícita; caso contrário recurso novo com label próprio distinto, sem tocar os colidentes. Classes: verificar se o servidor renomeou (V3) e se o mapa leu `modifiedLabels`. Variáveis: `DuplicatedLabel` (V7) deve virar recusa/novo label explícito, não sucesso. Conferir no frontend que `--wmqa-accent` preexistente mantém `#D73A49` e que a página de controle que usa o recurso preexistente não mudou visualmente.

**C3 — Colisão de ID e request forjado (só servidor do laboratório, papéis de teste).** (a) Reenviar o mesmo pacote com o mesmo ID de classe em `added` → provar se V2 sobrescreve; o adaptador deve bloquear antes, por readback do ID. (b) Usuário Editor sem `UPDATE_CLASS`/`manage_options` → 403 e nenhuma mudança. (c) Duas abas: aba 1 edita a variável própria, aba 2 envia batch com watermark antigo → registrar se o servidor aceita (V10); o adaptador deve reler e recusar contexto stale. (d) Valor de cor com `red;}body{background:url(//x)}` e `url(`: recusa local; registrar separadamente o que o servidor aceitaria, sem renderizar no frontend.

**C4 — Falha parcial e histórico (A).** Forçar falha após criar a variável e antes da classe (ex.: referência ausente no pacote ou limite próprio excedido no 2º passo). Esperado: erro reportado com artefatos criados listados; nada preexistente apagado; documento sem referência pendente. Em seguida, sucesso normal e undo/redo: registrar se undo remove só a referência no documento ou também os globals (provável que globals saiam do histórico); save/reopen e frontend independente. Ausência de undo para globals vira limitação documentada, não sucesso.

## 4. Provar nativamente antes de implementar extensão

- Qual fluxo nativo cria global + referência na mesma operação editor (store do editor vs. REST) e se marca o documento como alterado.
- Se `process_global_styles`/paste/import de template mapeia IDs de classes e variáveis ou só copia; comportamento com colisão.
- Se o CSS de classe usa o ID (`g-…`) e o de variável o label (V9) no frontend gerado.
- Comportamento de preview vs. frontend (V5) ao salvar rascunho.

**Critérios para recusar a extensão nesse recorte:** não existe caminho nativo que crie com ID do destino sem risco de sobrescrita; não é possível readback confiável de ID/label efetivo; a referência no documento não persiste após reopen/cache; ou exige permissão maior que a do usuário sem mensagem clara. Nesses casos: relatório e opções (import de design system guiado), sem escrita direta em meta/`_elementor_data`.

## 5. Vitest sugerido (sem abstração universal)

Funções puras no adaptador existente: `assertColorLiteral` (allowlist e injection), `assertBounds`, `assertOwnedIds` (rejeita `modified/deleted` fora do mapa e `added` com ID já existente), `assertReferencesResolved` (ausente/ciclo), `diffBaseline`. Integração real fica para C1–C4.

## 6. Conclusões e próximo mínimo

Verificado em fonte: criação com ID existente sobrescreve (V2), labels duplicados de classes são renomeados com 200 (V3), CSS de variável usa o label (V9), escritas não são transacionais (V4). Hipóteses a provar: ausência de checagem stale (V10) e de validação de cor (V8). Próximo mínimo, após gate da coordenação com backup: exportar baseline de A e B e executar C1 em A pela UI/fluxo nativo, registrando IDs, CSS gerado e diff.

## 7. Adendo QA — sincronização com V3 e caches (2026-12-04)

Revisão Codex após esgotamento da janela Claude, dentro da exceção vigente. **Somente leitura da fonte pública do ZIP pinado 4.4.2**: nenhum Docker, browser, REST, kit ou dado WordPress foi operado. Não é prova runtime; os arquivos adicionais deste adendo não foram comparados novamente à instalação.

Referências abaixo são relativas a `elementor/` no ZIP:

| Fato de fonte | Arquivos/linhas | Consequência |
| --- | --- | --- |
| `Global_Classes_Sync_Map::apply_changes` lê o mapa atual, remove somente IDs excluídos/tocados com `sync_to_v3` ausente ou falso, acrescenta os verdadeiros e **sempre chama `set_map`** | `modules/design-system-sync/classes/global-classes-sync-map.php:40–68` | O mapa vazio não impede a chamada de escrita da meta do kit `_elementor_global_classes_sync_to_v3`. Um ID novo sem sync não remove outros IDs; diferença real/ausência→array deve ser conferida, sem presumir no-op de armazenamento |
| O repositório aplica esse mapa somente no contexto frontend; também propaga ordem para preview e limpa labels/preview dos IDs tocados. O import de snapshot usa `set_preview(false)` | `modules/global-classes/global-classes-repository.php:139–166`; `utils/template-library-global-classes-snapshot-builder.php:175–198` no mesmo módulo | Import pode alterar frontend e metadados preview antes de salvar a página. Não usar apenas o estado preview como baseline |
| Com mapa vazio, `Classes_Provider::get_synced_classes` retorna vazio; cores exigem `sync_to_v3` verdadeiro, tipo cor e não deletada | `modules/design-system-sync/classes/classes-provider.php:32–39`; `variables-provider.php:36–55` | Sem IDs/variáveis sincronizados, esses providers não produzem entradas V3. Conferir flag efetiva no readback; não inferir isso do label ou do fato de ser Atomic |
| Extensões V3 acrescentam itens aos seletores por filtros e controles; não há gravação de `system_colors`/`system_typography` nesses caminhos lidos | `modules/design-system-sync/classes/global-colors-extension.php:16–18,59–83`; `global-typography-extension.php:17–19,72–125` | A ponte é seletor + CSS derivado. Não foi encontrada reescrita dos estilos V3 neste recorte; preservar também o kit legado para detectar efeitos externos ao recorte |
| Toda atualização de classe frontend invalida a folha de sync, mesmo com mapa vazio. Preview retorna antes da invalidação. A exclusão da folha remove também uma **option**, não meta de post | `modules/design-system-sync/module.php:39–44,78–87`; `classes/stylesheet-manager.php:15–17`; `core/files/base.php:256–261,306–333` | Registrar `uploads/elementor/design-system-sync/design-system-sync.css` e option `_elementor_design_system_sync_css_meta`. A próxima renderização pode recriar arquivo vazio e atualizar seu timestamp (`stylesheet-manager.php:61–89`) |
| Criar/editar/excluir/restaurar/batch de variável pela REST chama a limpeza de arquivos **do site inteiro** | `modules/variables/classes/rest-api.php:277–278,292,330,351,392,538`; `core/files/manager.php:123–164,241–243` | Mesmo `sync_to_v3=false` não evita invalidar caches de outras páginas. Isso não equivale a alterar seus estilos-fonte |

O `clear_cache` acima remove arquivos em `uploads/elementor/css/*` e metas derivadas `_elementor_css`, `_elementor_element_cache`, `_elementor_page_assets`, além das options `elementor-custom-breakpoints-files` e `_elementor_assets_data`. As constantes estão em `core/files/css/post.php:30`, `core/base/document.php:48`, `core/base/elements-iteration-actions/assets.php:13`, `core/responsive/files/frontend.php:17` e `core/page-assets/data-managers/base.php:16`. O hook de limpeza alcança também a folha de sync. Atualizações de classes com ordem alterada invalidam todos os caches Atomic de classes no contexto (`modules/global-classes/atomic-global-styles.php:314–318,376–387`); a validade usa options com prefixo `elementor_atomic_cache_validity__` (`modules/atomic-widgets/styles/cache-validity/cache-validity-item.php:13,299–321`). Não restaurar esses caches por SQL para disfarçar diferenças.

**Baseline recomendado antes da primeira mutação:** kit ativo/option de seleção e todas as metas do kit (incluindo `_elementor_page_settings` com cores/tipografia legadas), classes CPT completas nos dois contextos, labels/ordens/sync map, coleção de variáveis com watermark/deleted/flags, referências/relações das páginas protegidas e hashes de seu conteúdo/configuração. Registrar separadamente as metas/options/arquivos de cache listados acima. Conteúdo e recursos preexistentes devem permanecer iguais; invalidações previstas de cache devem aparecer como diferenças explícitas e ser seguidas de renderização das páginas de controle, não descartadas silenciosamente nem tratadas como igualdade integral do site.

Para a prova estreita, manter sync com V3 desligado nos recursos próprios novos e verificar o valor efetivo. Templates que incluam essa flag continuam exigindo readback. Não foi provado neste adendo que a GUI exponha esse controle nem que o import mantenha a flag. Variantes de hover/focus não entram na ponte de tipografia V3, que seleciona apenas `state` nulo/`normal` (`classes-provider.php:52–78`); isso não elimina a obrigação de conferir as variantes no CSS Atomic.

Comandos: `rg` nos módulos extraídos; leitura de trechos numerados com PowerShell; `zipfile` Python somente leitura para completar a cadeia `Base`/`Files_Manager` e constantes. Nenhum teste de produto executado; alteração exclusivamente documental.

## 8. Adendo QA — revisão dos artefatos parciais da fonte A66

Revisão local dos JSON produzidos pela coordenação em `.local/globals/`; não reexecutei GUI, Docker ou WordPress. Recorte fechado: `before.json` (`57981bb06ec42a21…`), `prepared.json` (`766b37176ec5e5e7…`), `after-source-variable.json` (`9b2096c06c20fa57…`) e `source-published.json` (`a653351d012cf7c5…`). Os arquivos são privados e ignorados. Comparação reproduzida com Python no auxiliar privado `.local/globals-source-review.py` da worktree QA, com saída em JSON de mesmo nome.

**Preservação demonstrada nesse recorte:** nos 8 registros originais de A (`2,3,4,5,8,9,10,52`) e 11 de B (`2,3,4,5,25,57,58,59,69,70,111`), os campos capturados de tipo/status e hashes de título, `post_content` e `_elementor_data` são iguais antes/depois. O registro 4 de cada site é o kit, não uma página comum. Nenhum original desapareceu. As adições observadas são A66, B134 e B135; o kit ativo permaneceu 4. B manteve também os hashes de todas as metas/options capturadas. Isso não cobre attachments, o CPT de fontes ou arquivos de mídia, ausentes dessa baseline.

Em A, `metaSha` mudou no kit4 (esperado pela criação de globals) e nos originais 8/10/52. Nos três últimos, a mudança já aparece em `prepared → after-source-variable`. É compatível com a limpeza de cache apontada na seção 7, **mas não está atribuída a uma chave específica**: a baseline inicial guarda um hash agregado, sem hashes por meta. Ela exclui `_elementor_css` e `_elementor_page_assets`, porém inclui `_elementor_element_cache`. Portanto, não declarar que todas as metas dos originais ficaram iguais nem que toda diferença foi comprovadamente cache. Os dados Elementor e conteúdo desses três registros permanecem iguais pelos hashes específicos.

Diferenças de kit/options observadas em A:

| Intervalo | Diferenças | Classificação/limite |
| --- | --- | --- |
| Antes → preparado, antes da criação da variável | 3 options Atomic de validade (`component-styles-related-posts`, `global`, `local`); `_elementor_free_to_pro_upsell`, `_elementor_v4_promotions`, `elementor_conversion_banner_assets_data`, `elementor_pointer_assets_data`, `elementor_pro_setup_panel_promotion_assets_data`, `elementor_side_menu_assets_data`, `elementor_sticky_panel_promotion_assets_data`, `elementor_theme_builder_promotion_assets_data` | As três primeiras são caches identificados na fonte. As outras oito mudaram durante a preparação; seus nomes indicam promoção/assets, mas a causalidade não foi auditada. Não atribuir à criação de globals, que ainda não ocorrera |
| Preparado → após variável | Adição da meta `_elementor_global_variables`, remoção da meta de kit `_elementor_css`; remoção de 5 options Atomic de validade (`base`, `component-styles-related-posts`, `default`, `global`, `local`); mudança em `_elementor_design_system_sync_css_meta` | Coleção nova autorizada; demais diferenças são compatíveis com os mecanismos de invalidação identificados na fonte. O JSON contém hashes, não valores/timestamps dessas options |
| Após variável → fonte publicada | Adição da meta `_elementor_global_classes_post_ids`, mudança em labels/ordem frontend e ordem preview; `_elementor_css` reaparece; as 5 options Atomic reaparecem e a option da folha de sync muda | Adições de classe e recomposição de caches observadas. O mapa `_elementor_global_classes_sync_to_v3` e labels preview do kit permaneceram iguais. O inventário passa de 0 para 1 CPT de classe em A; B continua 0 |

Os artefatos próprios `style-a-saved.json` e `variables-a-created.json` mostram a referência tipada `background.value.color → e-gv-7c25e70` na classe `g-7882e1d`, e a variável existente `wmf1-g0412-color = #1F6F5C`, watermark1. A flag `sync_to_v3` da variável está **ausente**, não explicitamente `false`. A classe tem somente uma variante desktop/state nulo neste checkpoint: hover/focus e outras larguras ainda não estão provados.

**Snapshot de árvore desatualizado:** `source-saved.json` já associa `g-7882e1d` ao root `779ee20`, mas ainda contém fundo local `#f4f4f2`. Ele antecede o passo posterior `source-native-local-override-cleared-and-saved` do journal (12:11:52 UTC), que registra `rgb(31,111,92)`. O journal registra a observação do coordenador; a árvore desse arquivo não comprova o estado final verde. Capturar novo readback após a remoção do override e reabertura antes de usá-lo como pacote de exportação.

Recomendação para as próximas capturas: manter o hash agregado atual e acrescentar `metaByKey` com uma lista ordenada de `{sha,bytes}` para cada chave, separando explicitamente caches conhecidos e conteúdo/configuração. Isso permite atribuir diferenças futuras sem imprimir valores. Não reconstitui a baseline anterior nem autoriza normalizar metadados para produzir igualdade. A comparação integral das metas originais permanece **inconclusiva** neste recorte; transporte/colisão entre sites, CSS frontend e histórico não foram aprovados por esta revisão local.
