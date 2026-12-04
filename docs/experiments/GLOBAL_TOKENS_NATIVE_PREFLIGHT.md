# Preflight nativo — global classes e global variables (Elementor 4.4.2)

Data: 2026-12-04. Frente: Claude Code (assinatura existente), worktree `wm-claude-globals`, branch `codex/poc-global-tokens`, base `8eed015`. Unidade F1 "globals/tokens" aprovada pelo responsável. **Somente leitura de código**: nenhum browser/editor aberto, nenhuma chamada REST/AJAX, nenhuma escrita em WordPress, banco, kit, classes ou variáveis. A52/B111 e outras páginas não foram tocados.

Escopo: menor caminho **real** de leitura, criação, import e remapeamento de 1 classe global + 1 variável de cor, distinguindo API interna e GUI, e plano estreito F02/F05. Não é auditoria de autorização nem prova funcional.

## 1. Fontes e procedência

| Item | Valor observado |
| --- | --- |
| ZIP | `c03b/.../infra/poc/.local/downloads/elementor.4.4.2.zip`, SHA-256 `e767e637b89254293a219d4a3e3f2db0140e392de18b027df1585cf90c4a3ed5` — igual ao registrado em [POC_LAB](../POC_LAB.md); não houve novo download |
| Cabeçalho | `elementor/elementor.php`: `Version: 4.4.2` |
| Extração | 96 arquivos PHP/JS públicos em `infra/poc/.local/f1-globals-src/` (ignorado por `infra/poc/.gitignore:1`), contenção de caminho verificada por `realpath`; nenhuma fonte/asset/dado WP |
| Instalado A/B | `docker exec ... sha256sum` (só leitura) nos 11 arquivos abaixo: **11/11 idênticos** ao ZIP em `webmaster-poc-wp-a-1` e `webmaster-poc-wp-b-1` |

Hashes (prefixo SHA-256 de 16 hex) dos arquivos citados:

| Arquivo (relativo a `elementor/`) | SHA-256 |
| --- | --- |
| `modules/global-classes/global-classes-rest-api.php` | `89139518607990ca` |
| `modules/global-classes/global-classes-repository.php` | `e604bb1e06ada81a` |
| `modules/variables/classes/rest-api.php` | `516c19995ef929ba` |
| `core/utils/template-library-snapshot-processor.php` | `e8353b0221448916` |
| `core/utils/template-library-import-export-utils.php` | `c32790d8285b3fde` |
| `modules/global-classes/utils/template-library-global-classes-snapshot-builder.php` | `8662eab27b233562` |
| `modules/variables/utils/template-library-variables-snapshot-builder.php` | `5eb5afdf7e4cf88a` |
| `includes/template-library/manager.php` | `f1d076c5ed85bfdd` |
| `includes/template-library/sources/base.php` | `89de4b58a534fd6e` |
| `assets/js/packages/editor-global-classes/editor-global-classes.js` (não minificado) | `d9cd51314d2737e2` |
| `assets/js/packages/editor-variables/editor-variables.js` (não minificado) | `5f33319236366639` |

`assets/js/editor.js` foi lido do ZIP por trechos (linhas citadas abaixo), sem hash na tabela. As referências a commit `a4bf8aa…` em [ELEMENTOR_NATIVE_RESEARCH](../ELEMENTOR_NATIVE_RESEARCH.md) continuam apenas fonte; aqui manda a 4.4.2 instalada.

Legenda: **[V]** verificado no código 4.4.2; **[I]** inferência a provar no laboratório.

## 2. Modelo de armazenamento e identidade

- **Classes [V]**: um post por classe no CPT `e_global_class` (`global-class-post-type.php:10`), metas `_elementor_global_class_id`, `_elementor_global_class_data` e `_elementor_global_class_data_preview` (`global-class-post.php:19–23`). Rótulos/ordem ficam no kit; contextos `frontend` e `preview` (`global-classes-repository.php:18–30`). ID com prefixo `g-`; limite 1000 (`global-classes-rest-api.php:22`).
- **Item de classe [V]**: `{ id, type, label, variants: [{ meta: { breakpoint, state }, props, custom_css? }] }`, validado pelo `Style_Parser` (`modules/atomic-widgets/parsers/style-parser.php:40–88, 162–175`). Label: sem dígito inicial, sem espaço, só `[a-zA-Z0-9_-]`, sem `--` inicial, nomes reservados recusados (L116–136). `wmf1-<unique>` passa nessas regras.
- **Variáveis [V]**: meta de kit `_elementor_global_variables` (`storage/constants.php:13`), formato V1/V2 com `watermark`; ID `e-gv-…` gerado pelo servidor (`storage/repository.php:466`); limite 1000. Tipo de cor `global-color-variable` (`prop-types/color-variable-prop-type.php:12–13`). Label duplicado → exceção `DuplicatedLabel` (`variables-service.php:170`).
- **Referências [V/I]**: a classe é referenciada no elemento pela prop `classes`; a variável por valor `{"$$type":"global-color-variable","value":"e-gv-…"}` dentro de props (da classe ou local). A forma exata dentro da árvore será capturada por readback **[I]**.

## 3. Caminhos encontrados

### 3.1 GUI nativa (preferida para a prova)

1. **Criar variável**: painel de variáveis do editor → `apiClient.create(type,label,value)` → `POST elementor/v1/variables/create` (`editor-variables.js:185–190`, `rest-api.php:56–80`). **Persiste imediatamente no kit**, sem depender de salvar a página. Permissão `manage_options` (`rest-api.php:45–47`).
2. **Criar classe**: gestor/seletor de classes do editor → store Redux; ao salvar o documento, `saveGlobalClasses` envia `PUT elementor/v1/global-classes` com `{ items: só tocados, order, changes:{added,deleted,modified,order} }` em `context=preview` (rascunho) ou `frontend` (publicar) (`editor-global-classes.js:833–850`; `global-classes-rest-api.php:150–240, 306–395`). Permissão `Add_Capabilities::UPDATE_CLASS`.
3. **Exportar com snapshots**: Templates → Minhas templates → Exportar. `prepare_template_export` monta `{content, page_settings, version, title, type}` e chama `attach_global_styles_to_data`, anexando `global_classes {items, order}` e `global_variables {data, watermark, version}` só com IDs usados (`sources/local.php:1580–1606`; snapshot builders L55–80 e L233–239).
4. **Importar no destino**: (a) upload JSON → se `hasGlobalStyles`, diálogo "global styles" → `import_mode` → `import_template` no servidor (`editor.js:45816–45832`; `sources/base.php:452–500`); (b) inserir template da biblioteca → `processGlobalStylesImport` → AJAX `process_global_styles` (`editor.js:46647–46770`; `manager.php:698–745, 1087`).
5. **Diálogo [V]** (`editor.js:42939–42958`): `#elementor-global-styles-match` → `match_site`; `#elementor-global-styles-keep` + checkbox `#elementor-global-styles-create` → `keep_create`; keep sem checkbox → `keep_flatten`. Padrão do servidor sem modo: `match_site` (`manager.php:624`).

### 3.2 Semântica dos modos (decisiva para F05) [V]

`process_import_by_mode` (`template-library-import-export-utils.php:196–250`) e `merge_and_get_id_map` (`template-library-snapshot-processor.php:47–139`):

| Modo | Comportamento | Uso em F05 |
| --- | --- | --- |
| `match_site` | Procura **pelo label**. Classe: label igual ⇒ **reutiliza a existente e ignora variantes recebidas** (`…global-classes-snapshot-builder.php:99–103`). Variável: label + tipo iguais ⇒ **reutiliza e ignora o valor recebido** (`…variables-snapshot-builder.php:108–112`). Sem match ⇒ cria; ID conflitante ⇒ ID novo | **Proibido** com colisão: troca silenciosa de aparência |
| `keep_create` | `create_all_as_new`: sempre gera ID novo (`g-`/`e-gv-`), label colidente vira `DUP_<label>` (máx. 50) (`snapshot-processor.php:140–142, 212–214`; utils L10–18, 87–103, 147–195); reescreve refs no conteúdo | **Caminho alvo**: cópia nova, destino intacto |
| `keep_flatten` | Não cria global; substitui refs por valores literais | Controle/fallback (perde tokens) |

Acima de 1000 itens, entra em `ids_to_flatten` (achatamento silencioso parcial).

**Efeito colateral crítico [V]**: `save_data` grava classes direto no contexto **frontend** (`set_preview(false)`, `…global-classes-snapshot-builder.php:175–207`), e variáveis são gravadas no kit, **durante o import/inserção** — antes de salvar a página e **fora do undo/redo do documento**. O evento `elementor/global-styles/imported` só atualiza o estado do editor (`editor.js:46763`). Desfazer a inserção não remove os globals criados.

### 3.3 API interna / REST (não usar na primeira prova)

| Recurso | Rota (namespace `elementor/v1`) | Permissão |
| --- | --- | --- |
| Listar classes | `GET global-classes?context=` (labels/ordem) | logado |
| Estilos por IDs/post | `GET global-classes/styles?ids=` / `global-classes/post?post_id=` | logado |
| Uso | `GET global-classes/usage` | `manage_options` |
| Mutar classes | `PUT global-classes` (delta) | `UPDATE_CLASS` |
| Variáveis | `GET variables/list`; `POST create`/`delete`/`restore`/`batch`; `PUT update` | leitura `edit_posts`; escrita `manage_options` |

Riscos: o `PUT` aceita `changes.deleted` (apaga o CPT); label duplicado em classe é **renomeado pelo servidor** e devolvido como `DUPLICATED_LABEL` (`global-classes-rest-api.php:350–395, 454`); `order` incompleto é completado pelo servidor. Também existe `Global_Classes_Sync_Map` (design-system-sync), que reage ao `apply_changes` de frontend; o efeito para V3 não foi auditado **[I]**. Um adaptador WebMaster por REST continua bloqueado até a prova GUI (regra AGENTS: API interna só em adaptador com detecção por capacidade).

## 4. Plano executável estreito F02/F05 (não executado)

Pré-condições: root faz backup/marcador de A e B **depois** de revisar este plano; prefixo próprio `wmf1-<run>` (ex.: `wmf1-k7q2`); extensão desabilitada; Chrome e um usuário admin de laboratório; nenhuma outra página/kit alterada.

0. **Baseline fechado (A e B)**: registrar, por leitura (`GET global-classes?context=frontend|preview`, `GET variables/list`, pelo próprio editor/DevTools da sessão, sem extrair nonce/cookie), a lista de IDs/labels/contagem e um hash do JSON ordenado. Confirmar ausência de qualquer label `wmf1-*` e `DUP_wmf1-*`.
1. **Fonte A**: pela GUI, criar variável de cor `wmf1-<run>-c` = `#1F6F5C` e classe `wmf1-<run>-card` com `background-color` → essa variável (variant desktop/normal) e uma variante `hover` literal. Página nova própria em A com um `e-div-block`/`e-flexbox` + um `e-heading` usando a classe. Salvar, reabrir, conferir frontend. Readback: IDs `g-…`/`e-gv-…`.
2. **Colisão deliberada só com recursos próprios**: em B, pela GUI, criar **os mesmos labels** `wmf1-<run>-c` = `#B0261E` e `wmf1-<run>-card` com cor diferente. Nunca usar `primary`, cores de sistema ou classes preexistentes.
3. **Exportar** em A o template salvo (elemento → Salvar como template → Exportar). Guardar o JSON em `.local` ignorado e registrar **árvore Typed CSS, classes, varrefs e snapshots** (`global_classes.items/order`, `global_variables.data/version`) com hash.
4. **Importar em B** com `keep_create`, numa página nova própria. Esperado: classe `DUP_wmf1-<run>-card` e variável `DUP_wmf1-<run>-c` com IDs novos, refs reescritas no conteúdo, os dois `wmf1-*` originais de B **inalterados** (diff contra o snapshot do passo 2). Salvar → reabrir → frontend.
5. **Controle negativo**: repetir em outra página própria com `match_site` e registrar a reutilização silenciosa da cor vermelha de B (prova do risco; não é caminho aceito).
6. **Independência**: alterar em A a variável e a classe próprias; reabrir B: cópia `DUP_` sem mudança. Classes/variáveis antigas de A/B (baseline do passo 0) intactas por diff.
7. **Versões distintas** no relatório: schema Elementor (`version` do JSON/DB), geração do editor (V4 Atomic), plugin Core 4.4.2 (Free e PRO Elements em B se aplicável).
8. Só depois disso adaptar a extensão (fora desta rodada), sem mocks como aceite.

Critérios: refs resolvem no editor e frontend nas três larguras; `hover` preservado; nenhuma mudança em globals preexistentes; contagem final = baseline + criados listados.

## 5. Rollback e conciliação (somente artefatos próprios)

- Manter manifesto por execução: `{run, site, kind, id, label, created_by_step}`; reconciliação idempotente = comparar listas atuais com baseline e manifesto; qualquer item fora do manifesto e do baseline é anomalia para revisão, nunca apagado automaticamente.
- Remoção apenas de IDs no manifesto e com label `wmf1-<run>`/`DUP_wmf1-<run>`, pela GUI (gestor de classes/variáveis) — variáveis são soft-delete com `restore` nativo; classe excluída via `changes.deleted` não tem restore conhecido **[I]**.
- Não presumir undo/history para globals (ver 3.2). Páginas próprias de teste podem ir para a lixeira; templates próprios idem.
- Se algo preexistente mudar: parar e restaurar a partir do backup do root, não "corrigir" manualmente.

## 6. Verificado × pendente

Verificado: rotas, permissões, armazenamento, regras de label, modos de import e efeitos colaterais no código 4.4.2 idêntico ao instalado em A/B. Pendente/inferência: forma exata das refs na árvore exportada; comportamento real do diálogo em Free vs PRO Elements; efeitos de `Global_Classes_Sync_Map`; restore de classe; resolução de CSS no frontend após `keep_create`; paste entre sites não chama `process_global_styles` com snapshots ([ELEMENTOR_NATIVE_RESEARCH](../ELEMENTOR_NATIVE_RESEARCH.md#importexport-globals-e-mídia)) — o caminho cross-site de globals é **template JSON**, não clipboard.

Testes: nenhum teste automatizado foi executado ou necessário (mudança só documental, sem runtime). Nenhuma prova Elementor/GUI foi executada.

## 7. Próximas frentes propostas (não disparadas)

1. **Prova GUI F02/F05** acima em A/B, após backup do root, com evidências de readback/save/reopen/frontend.
2. **Leitura de inventário** só leitura (baseline do passo 0) por script diagnóstico local, sem credenciais em arquivo, para servir de oráculo antes/depois.

## 8. Adendo — probe nativa de leitura (2026-12-04, `report-2026-12-04T115409879Z`)

Executada **uma** probe somente leitura em A52/B111 depois do backup SQL `20261204T113348047927Z` feito pelo root. Nada foi criado, salvo ou importado: nenhuma GUI de criação, nenhum template, nenhum `process_global_styles`, nenhum modo de import e nenhuma chamada PUT/POST/DELETE.

**Ambiente real**: Windows 11 10.0.26300, Node v24.11.1, Chrome/158.0.8127.108 headless com perfil temporário isolado (sem extensão, perfil pessoal ou clipboard), CDP só em loopback; WordPress 7.1.5, PHP 8.3.37. A: Elementor 4.4.2 (Free). B: Elementor 4.4.2 + PRO Elements 4.4.2 (**não** é o Pro oficial). `elementor.config.version` = `4.4.2` nos dois editores.

**Método**:
1. Antes e depois: `docker exec -i <wp> php -- <post>` com script `SHORTINIT` (sem plugins carregados) e somente `SELECT` via `$wpdb`. Lidos: `elementor_active_kit`, metas do kit que casam com `%global_class%`/`%global_variable%`, CPT `e_global_class` (ID/status/hash do título/metas `_elementor_global_class_id|data|data_preview`) e a página própria (`_elementor_data`, demais metas exceto `_edit_lock`/`_edit_last`, `post_modified_gmt`, filhos). A saída tem só hashes e contagens.
2. Login pelo formulário nativo (`cdp-lab.mjs`; senha lida da pasta de segredos e digitada, nunca registrada) → `openEditor` só de A52 e B111.
3. No MAIN do editor: `typeof wp.apiFetch === 'function'` e depois **3 GETs** por site via `wp.apiFetch` nativo (sem ler `wpApiSettings`/`ElementorConfig` e sem montar nonce ou cabeçalho), com `AbortController` de 10 s. A página devolveu só SHA-256, tamanho, contagens e as chaves de primeiro nível. Erro seria código fechado/status (não ocorreu).
4. Saída sem salvar (`about:blank`); `isChanged` foi `false` antes e depois. No `finally`, o Chrome foi fechado e o perfil removido (`profileRemoved: true`). Nenhum `chrome.exe` com esse perfil ficou vivo (verificado por `Win32_Process`).

**Resultados (A e B idênticos nas globals)**:

| Leitura | A (Free) | B (PRO Elements) |
| --- | --- | --- |
| `wp.apiFetch` | função presente | função presente |
| `GET global-classes?context=frontend` | 200, `{data:[], meta:[]}`, 0 itens, sha `863dc8f414b0a038` | idem |
| `GET global-classes?context=preview` | idem (0 itens) | idem |
| `GET variables/list` | 200, `{success, data:{variables:[], total, watermark}}`, 0 variáveis, sha `5e53828ac66c18d1` | idem |
| Kit ativo | ID 4 | ID 4 |
| Metas do kit | `_elementor_global_classes_labels`, `_labels_preview`, `_order`, `_order_preview`, `_sync_to_v3`: todas vazias (hash de array vazio). **Nenhuma** meta `_elementor_global_variables` | idem |
| CPT `e_global_class` | 0 posts | 0 posts |
| Globals antes == depois | **sim** | **sim** |
| Página própria antes == depois | A52: `_elementor_data` `1ca29c75f648…`, 36 metas, modificado 04:39:50 GMT — igual | B111: `c33f52839ea8…`, 45 metas, 11:07:13 GMT — igual |

Conclusões:
- **[V]** Existe leitura nativa autenticada pela sessão do editor via `wp.apiFetch` para as três rotas, no Free e no PRO Elements.
- **[V]** A abertura do editor e os GETs não criaram meta nem post de globals (sem lazy-init observado nessas leituras).
- **[V]** Baseline dos dois sites: zero classes e zero variáveis, então qualquer global futuro é artefato da prova. A meta de variáveis do kit só deve aparecer na primeira criação **[I]**.
- `variables/list` devolve `variables` como array vazio (não objeto) quando não há variáveis; o adaptador deve aceitar os dois formatos.

Fora do escopo desta probe (não provado): criação, import, `keep_create`/`match_site`, colisão, render/CSS no frontend, undo, permissões de usuário não-admin e Pro oficial.

Artefatos privados (ignorados, fora do Git): `infra/poc/.local/f1-globals-probe/probe.mjs` (sha256 `b6a05b9f43598e2d…`), `read-globals.php` (`e9b2cb25076cfc67…`) e `report-2026-12-04T115409879Z.json` (só hashes e contagens). Comando: `node probe.mjs --secrets-dir <c03b>/infra/poc/.local/secrets` (exit 0). Testes automatizados: não aplicáveis; mudança no Git só documental.
