# Variáveis globais importadas × cache CSS do kit — leitura de fonte (Elementor 4.4.2)

Data: 2026-12-04. Frente Claude Code (assinatura existente), worktree `wm-media-validation`, branch `codex/poc-global-guards`. Unidade F1 de globals aprovada. **Só leitura de fonte**: sem browser, WP, REST, Docker ou mutações. O parser `0b10e1c` não foi alterado.

**Fonte:** arquivos lidos diretamente do ZIP pinado `c03b/.../infra/poc/.local/downloads/elementor.4.4.2.zip`, SHA-256 `e767e637b89254293a219d4a3e3f2db0140e392de18b027df1585cf90c4a3ed5`, via `zipfile` do Python, sem extrair. Caminhos relativos a `elementor/`. **[V]** = lido no código; **[I]** = inferência.

## Sintoma vindo da frente nativa (não reproduzido aqui)

Depois do import `keep_create` em B135, o editor mostra fundo verde, mas o frontend anônimo fica transparente. Existe regra `.DUP_…card7` no CSS global de classes da página, mas não há definição `--DUP_…color7` no CSS nem em `:root` computado.

## Achados de fonte

1. **Onde a variável vira CSS [V].** `modules/variables/hooks.php:90–99` registra `elementor/css-file/post/parse`. Para o post do **kit**, o hook injeta `CSS_Renderer::raw_css()`, ou seja `:root { --<label>:<valor>; … }` (`modules/variables/classes/css-renderer.php:22–76`). Portanto as variáveis vivem no CSS de post do kit (`Post_CSS`, meta `_elementor_css`, `core/files/css/post.php:30`).
2. **Esse CSS é cacheado e não expira por conta própria [V].** `Css\Base::enqueue` só regenera quando `status === ''` ou quando `is_update_required()` é verdadeiro (`core/files/css/base.php:233`). A implementação base devolve `false` (`:711–713`); só `post-local-cache.php:22` sobrescreve. Nada indica que o kit regenere quando a meta de variáveis muda **[I: não li o enqueue específico do kit]**.
3. **O import de template salva variáveis sem invalidar o cache [V].**
   - `modules/variables/utils/template-library-variables-snapshot-builder.php:171–194` (`save_data`) chama `Variables_Repository::save`.
   - Esse método (`modules/variables/storage/variables-repository.php:29–39`) só faz `kit->update_json_meta`.
   - Busca nos arquivos `template-library-snapshot-processor.php`, `template-library-import-export-utils.php`, `template-library/manager.php` (incl. `process_global_styles:698`), `sources/base.php` e `sources/local.php`: **nenhum** `clear_cache` ou `files_manager`.
   - Nenhum ouvinte de `updated_post_meta` no core invalida CSS por essa meta.
4. **Caminhos de variáveis que invalidam [V].**
   - REST `elementor/v1/variables/*` (permissão de escrita `manage_options`, `rest-api.php:45–47`): `create` (`:292`), `update` (`:330`), `delete` (`:351`), `restore` (`:392`) e `batch` (`:538`) chamam `files_manager->clear_cache()` (`:277–279`).
   - O import de **kit** (`variables/import-export-customization/runners/import.php:210–218`) também chama, ao contrário do import de template.
5. **Classes têm invalidação própria [V], o que é coerente com o sintoma.**
   - O `save_data` das classes (`global-classes-snapshot-builder.php:175–205`) usa `Global_Classes_Repository::apply_changes`.
   - `apply_changes` dispara `elementor/global_classes/update` (`global-classes-repository.php:238`).
   - `atomic-global-styles.php:28–33` ouve esse evento e invalida o cache das classes afetadas.
   - Para variáveis não existe evento equivalente: o hook `elementor/variables/register` (`hooks.php:47`) só registra tipos.
6. **O que `clear_cache` faz [V].** `core/files/manager.php:123–163` apaga os arquivos em `uploads/elementor/css/*` e as metas `_elementor_css`, o cache de documento e os assets. Também apaga a option do frontend e dispara `elementor/core/files/clear_cache`; classes Atomic, estilos base e componentes ouvem esse evento. Com o experimento `e_optimized_css_files`, chamadas repetidas na mesma requisição viram uma só. O CSS é regenerado na visita seguinte (`base.php:233–234`).
7. **Editor × frontend [I].** O editor resolve variáveis pelo estado da sessão, alimentado pelo evento `elementor/global-styles/imported`. Isso explica o fundo verde no editor sem CSS do kit atualizado.

**Conclusão em nível de fonte:** o caminho de import de template salva variáveis novas no kit sem invalidar `post-<kit>.css`. Isso é **compatível** com o sintoma observado, mas a causa **não está validada em runtime**. Não afirmo bug universal do Core/Pro; só a 4.4.2 lida.

## Mecanismos nativos de invalidação (nenhum executado)

| Mecanismo | Gatilho/handler | Permissão | Transporte do nonce | Uso pela extensão |
| --- | --- | --- | --- | --- |
| **Elementor → Tools → General → "Clear Files & Data"** | `admin.js:3402–3411`: `$.post(ajaxurl,{action:'elementor_clear_cache', _nonce: button.data('nonce')})` → `wp_ajax_elementor_clear_cache` → `Tools::ajax_elementor_clear_cache` (`includes/settings/tools.php:42–52, 205`) | `check_ajax_referer('elementor_clear_cache','_nonce')` + `manage_options` | Nonce embutido pelo servidor no `data-nonce` do botão (`tools.php:317`). Um **clique na GUI** o encapsula | Clique na página admin Tools, sem ler o nonce |
| **Admin bar do frontend → "Edit with Elementor" → "Clear Files & Data (Site)"** | Link `admin-post.php?action=elementor_site_clear_cache&_wpnonce=…` (`modules/admin-bar/module.php:137–151`) → `Tools::admin_post_elementor_site_clear_cache` (`tools.php:54–70, 206`), que redireciona ao referer | `check_ajax_referer('elementor_site_clear_cache')` + `manage_options` | Nonce embutido no href pelo servidor | Clique no item da barra. Exige frontend logado e mexe em todo o site |
| **REST de variáveis** (create/update/delete/restore/batch) | `modules/variables/classes/rest-api.php` | `manage_options` | `wp.apiFetch` nativo do editor (nonce interno) | Limpa o cache **como efeito colateral de uma mutação**, por isso não serve como gatilho neutro |
| **Salvar o kit** (Site Settings) | `core/kits/documents/kit.php:81–107` → `clear_cache()` (`:105`) | Edição do kit | Salvamento nativo do documento kit no editor | Exige salvar o kit (efeito colateral) **[I: salvar sem alteração não comprovado]** |
| WP-CLI `elementor flush-css` | `modules/wp-cli/command.php:65` | shell | — | **Só diagnóstico**; a extensão não tem CLI |

Não encontrei ação equivalente no **editor** (`editor.js`) nem uma rota REST dedicada para limpar o cache. A MCP ability `clear-cache-ability.php:50` existe, mas fica fora do escopo e não deve ser usada. Todo `clear_cache` é **global ao site**: regenera o CSS de todas as páginas, então não é uma operação local à página.

## Próxima probe permitida (para o operador nativo; não executada aqui)

Só leitura primeiro, depois uma única mutação nativa de cache sem alterar estilos:

1. Baseline de B: `_elementor_css` do kit 4 (status/time e hash do CSS), presença de `--DUP_wmf1-g0412-color7` nesse CSS e no arquivo `uploads/elementor/css/post-4.css`, além do `:root` computado de B135/B134/A66 anônimos em 1440/768/390.
2. Pela GUI, admin B → Elementor → Tools → **Clear Files & Data** (clique; não ler nem extrair o nonce). Backup antes, como de costume.
3. Visita anônima a B135: conferir se o novo `post-4.css` contém `--DUP_…color7` e se o fundo fica verde nas três larguras. Conferir também que B134 continua vermelho e A66 intocado. Fazer diff de classes e variáveis contra o readback anterior; a contagem não pode mudar.
4. Interpretação: verde depois do clear **corrobora** o cache do kit como causa, sem provar a correção do fluxo. Se continuar transparente, a hipótese de cache cai e é preciso investigar o `CSS_Renderer`, por exemplo `deleted_at`, label ou `sanitize_text_field`.

Implicação para o produto, a decidir depois: limpar o cache após o import é efeito global no site e exige consentimento e registro. Não usar fallback literal para esconder o defeito, não alterar estilos de origem nem propor patch no plugin.
