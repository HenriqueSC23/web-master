# Pesquisa nativa — Elementor Atomic 4.4.2

Consulta em **2026-12-01**, America/Sao_Paulo. Escopo: inspeção estática de fonte e arquivos instalados, sem mutações no editor, banco, credenciais ou configuração dos laboratórios. Nenhum teste nativo de inserção, captura, clipboard, undo ou save foi executado nesta unidade. F1 permanece aberta; critérios em [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md).

## Fonte exata e conclusão aplicável

Toda referência de código abaixo aponta ao commit **`a4bf8aaca49ab55efa90791063d06ebfb86d33ae`**, alvo Elementor **4.4.2**. Os números de linha são os arquivos originais desse commit, incluindo linhas vazias. São APIs internas acopladas à versão, sem garantia de contrato público.

Há um caminho concreto a experimentar: `document/elements/paste` chama `document/elements/create`, clona a árvore e recebe hooks Atomic de remapeamento de estilos locais. Captura pode partir da seleção/modelo real. Isso fundamenta o próximo experimento; não demonstra que nossa saída já funciona. **Documento de template, envelope de clipboard e pacote WebMaster são três formas diferentes.** Não passar um `PocComponent` diretamente a comandos nativos.

O caminho antigo `editor-canvas/src/utils/get-local-clipboard-elements.ts` citado na pesquisa preliminar não existe nesse commit. A cópia está em [commands/copy.js, L8–51](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/copy.js#L8). Não transportar símbolos do nightly para a versão instalada.

## Verificação dos arquivos instalados

Foi lido somente código de plugin nos containers `webmaster-poc-wp-a-1` e `webmaster-poc-wp-b-1`, por `docker exec ... head`, `ls` e `sha256sum`; nenhum WP-CLI, consulta de banco ou leitura de segredos. O cabeçalho `elementor.php` de A declara 4.4.2. Os seguintes **oito arquivos PHP** são byte a byte iguais entre o commit fixado, o ZIP local e A/B:

- `modules/atomic-widgets/elements/{flexbox/flexbox,atomic-heading/atomic-heading,atomic-paragraph/atomic-paragraph,atomic-button/atomic-button}.php`;
- `modules/atomic-widgets/styles/style-schema.php`;
- `modules/atomic-widgets/import-export/atomic-import-export.php`;
- `modules/atomic-widgets/import-export/modifiers/styles-ids-modifier.php`;
- `includes/template-library/manager.php`.

Também foram comparados três bundles não minificados de A/B ao ZIP: todos iguais. Não há alegação de igualdade binária entre bundle compilado e fonte TS/JS upstream.

| Bundle no plugin | SHA-256 observado no ZIP e em A/B |
| --- | --- |
| `assets/js/editor.js` | `d5c07ed1c06eb893e1a10e8f4ddf92716363a6ac0794628d0bb4e6451fba6c11` |
| `assets/js/atomic-widgets-editor.js` | `13da954f0bdc9d5e0f08bf02c24ab6e3e16ac2cce5bddcb21da7c08f0c7977e9` |
| `assets/js/packages/editor-elements/editor-elements.js` | `b7e4328d335be4893409b8883615463c7d8272d7eac82116d90df6a83ef81e9a` |

O ZIP é o `elementor.4.4.2.zip` do checkout operacional de qualidade, com procedência/hash no [lock do laboratório](../infra/poc/lab.lock.json). Não foi refeito download de plugin nem reinstalação. Essa amostra não é auditoria de todos os arquivos, carregamento efetivo de cada bundle, Pro oficial ou compatibilidade funcional do PRO Elements.

## Modelo, seleção e captura

| Operação observada em fonte | Assinatura/caminho e limite |
| --- | --- |
| Documento corrente | `elementor.documents.getCurrent()?.container`; [get-current-document-container.ts, L3–6](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/packages/packages/libs/editor-elements/src/sync/get-current-document-container.ts#L3). Revalidar o documento após esperas, navegação e troca de template |
| Seleção | `elementor.selection.getElements()` devolve containers; o helper expõe só `{ id, type }`, conforme [get-selected-elements.ts](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/packages/packages/libs/editor-elements/src/sync/get-selected-elements.ts#L5). Não é a árvore capturada |
| Container por ID | `elementor.getContainer(id)`, retornando `null` no helper se ausente; [get-container.ts, L5–9](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/packages/packages/libs/editor-elements/src/sync/get-container.ts#L5) |
| Serialização | `container.model.toJSON()` serializa atributos e coleções recursivamente. `copyHtmlCache: true` inclui cache HTML; o padrão o remove. [element.js, L263–285](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/elements/models/element.js#L263) |
| Estilos locais | `container.model.get('styles')`; referências ficam nas props `classes` dos settings. [get-element-styles.ts, L6–9](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/packages/packages/libs/editor-elements/src/sync/get-element-styles.ts#L6) |

Para captura pessoal, proposta de próximo experimento: seleção única explícita → revalidar ID/documento → serializar sem cache HTML → limitar/validar árvore e conteúdo ativo → inventariar referências e lacunas → revisão local. `toJSON` não recupera automaticamente bytes de mídia, fontes, globals ou licenças. Não ler o DOM para reconstruir elementos nem tratar cache HTML como preview real.

A cópia nativa escreve no storage o modelo antes do filtro; somente o texto enviado ao clipboard recebe `omitPropsByMeta`. Esse filtro remove settings cujo schema marque `meta.sensitive`, recursivamente nos filhos, conforme [omit-props-by-meta.js, L13–31](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/utils/omit-props-by-meta.js#L13). Portanto ler storage/toJSON sem filtragem própria não é equivalente a export seguro. Não transportar configurações globais do editor, nonce ou sessão.

## Clipboard e inserção

O envelope escrito por `copy` é `{ type: 'elementor', siteurl: <URL REST da origem>, elements: <subárvores> }`. O `type` não é `page`, e a propriedade não é `content`. A implementação requer container(s), recusa seleção de tipos diferentes, ordena pela posição no preview e tenta copiar por textarea/`execCommand('copy')`; retorno do comando não comprova que o clipboard do SO mudou. [copy.js, L8–51](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/copy.js#L8).

| Comando interno | Argumentos encontrados e comportamento |
| --- | --- |
| `document/ui/paste` | `{ container?, containers?, storageType?, data?, options? }`; `storageType: 'rawdata'` usa JSON fornecido, e o padrão lê storage. Resolve seleção/destino e regras de filho/irmão/rebuild, depois chama o comando de dados. [ui/commands/paste.js, L14–88](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/ui/commands/paste.js#L14) |
| `document/elements/paste` | `{ container ou containers, storageType?, storageKey?, data?, at?, rebuild?, options? }`; função assíncrona. Exige envelope com elementos e tipo `elementor`; se `siteurl` diferir da URL REST corrente, faz AJAX nativo `import_from_json`. Retorna `false` em várias recusas. [paste.js, L15–74](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/paste.js#L15) |
| `document/elements/create` | `{ container ou containers, model: objeto simples, options? }`. Requer container e construtor `Object`, não Backbone.Model. Faz `lookup`, usa `view.addElement` ou fallback de modelo e registra subitem de histórico. Retorna container, array ou array vazio no ramo sem view. [create.js, L44–105](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/create.js#L44) |
| `document/elements/import` | `{ model: Backbone.Model de metadados do template, data: objeto com content, container?, options? }`; múltiplos containers são recusados. Percorre `data.content`, cria elementos e opcionalmente aplica page settings. Isso é inserção de dados já preparados, não upload/importação completa do arquivo. [import.js, L1–55](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/import.js#L1) |

`pasteTo` fornece `clone: true` e `at`; o rebuild contempla explicitamente `e-flexbox`, `e-div-block` e `e-grid`, sem exigir wrapper clássico nesse ramo. [paste.js, L76–99 e L209–231](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/paste.js#L76). Não inferir destino só da seleção: a UI pode escolher pai ou wrapper. Para uma PoC controlada, preferir destino/índice explícitos e readback da relação pai-filho.

O wrapper React interno `createElement({container, model, options})` chama o mesmo comando com `edit: false`, conforme [create-element.ts, L5–22](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/packages/packages/libs/editor-elements/src/sync/create-element.ts#L5). No bundle instalado, a biblioteca está publicada em `window.elementorV2.editorElements` (linhas 1412–1417). Isso não a torna API pública nem garante carregamento no momento do clique. Detectar capacidade em runtime, sem importar outro runtime Elementor na extensão.

## IDs e estilos locais

`view.addElement` cria um ID padrão, mas dados fornecidos podem sobrescrevê-lo. Só `options.clone` aciona a clonagem. A árvore é clonada com novos IDs e `_element_id` esvaziado; definições de estilo não são remapeadas por essa função. [base-container.js, L61–119 e L288–289](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/views/base-container.js#L61), [clone-element-tree.ts, L10–23](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/packages/packages/libs/editor-elements/src/sync/clone-element-tree.ts#L10).

Após `paste` e `import`, hooks Atomic percorrem os resultados e regeneram estilos locais, incluindo filhos. O mapa troca chaves/`style.id` e valores de props `classes`, preservando referências que não pertençam aos estilos locais. Não cria globals ausentes. Fontes: [paste-element.js, L3–16](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/modules/atomic-widgets/assets/js/editor/hooks/data/regenerate-local-style-ids/paste-element.js#L3), [import-element.js, L3–16](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/modules/atomic-widgets/assets/js/editor/hooks/data/regenerate-local-style-ids/import-element.js#L3), [regenerate-local-style-ids.js, L22–81](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/modules/atomic-widgets/assets/js/editor/utils/regenerate-local-style-ids.js#L22).

Consequência para o adaptador: IDs determinísticos do pacote não podem ser reutilizados cegamente no destino. `create({clone:true})` sozinho não aciona o hook de `paste/import` identificado. É necessário escolher um fluxo e provar remapeamento, duas inserções do mesmo pacote sem colisão, idempotência por correlação e undo/redo. Não declarar sucesso apenas por retorno truthy: conferir IDs novos, árvore, classes e props no modelo após hooks.

## Import/export, globals e mídia

O arquivo exportado de template contém `content`, `page_settings`, versão de banco, título e tipo; a fonte anexa snapshots de globals quando disponíveis. [local.php, L1580–1606](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/includes/template-library/sources/local.php#L1580). `get_export_data` também passa por troca de IDs, filtro Atomic e processamento de exportação, diferente de um `toJSON` da seleção. [document.php, L1655–1675](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/core/base/document.php#L1655).

A importação de arquivo aplica processamento `on_import`, filtros Atomic e resolução de globals; a troca de IDs PHP tem filtro específico para estilos/interações. [sources/base.php, L276–281 e L477–515](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/includes/template-library/sources/base.php#L276), [atomic-import-export.php, L23–42 e L75–89](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/modules/atomic-widgets/import-export/atomic-import-export.php#L23). Não confundir essa cadeia com a simples chamada JS `document/elements/import`.

Já `import_from_json`, chamado por paste entre sites, recebe `elements`, procura `editor_post_id`, chama `document->get_import_data`, atualiza conteúdo dinâmico e remove `htmlCache`; esse trecho não recebe snapshots `global_classes/global_variables`. O processamento de globals é outra ação, `process_global_styles`, com conteúdo/modo/snapshots e resultado remapeado. [manager.php, L671–740](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/includes/template-library/manager.php#L671). O caminho do documento percorre `on_import` por elemento/controle; não deve ser descrito como garantia de recuperar mídia Atomic ou globals. [document.php, L1696–1719 e L1753–1788](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/core/base/document.php#L1696).

Portanto não inventar `siteurl` para evitar a etapa nativa de importação, nem supor que qualquer paste corrige mídia/globals. O subconjunto atual do conversor tem só classes locais e valores literais, sem imagens, tokens resolvidos ou interações. Fora disso, manter bloqueio até prova de transporte real e persistência de dependências. Auth e AJAX pertencem à página/sessão WordPress; não enviar nonce, senha ou cookie para extensão/central. A inspeção não é auditoria completa da autorização dos handlers.

## Undo, dirty state e persistência

`CommandHistoryBase` usa `options.useHistory` (padrão true), abre/fecha logs e marca documento alterado; em `HookBreak` pode apagar o log, sem promessa de rollback transacional de todos os efeitos. [command-history-base.js, L11–26 e L55–85](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/command-bases/command-history-base.js#L11). O restore de `create` desativa clone no redo e usa o modelo registrado. Não extrapolar isso para todas as alterações de globals/mídia ou IDs trocados após o log.

`document/history/undo` e `redo` navegam pelo histórico do documento corrente; [undo.js](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/history/commands/undo.js#L1), [redo.js](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/history/commands/redo.js#L1). São candidatos para T11, não ações executadas nesta pesquisa.

Salvar é separado da inserção: a implementação serializa elementos/settings e envia `save_builder`, com status/conflitos e callbacks. [save/commands/internal/save.js, L4–59](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/save/commands/internal/save.js#L4). **Não chamar `document/save/default` automaticamente:** ele pode escolher publish para draft se o usuário puder publicar. [save/commands/default.js, L10–30](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/save/commands/default.js#L10). No experimento autorizado, salvar por ação explícita e conferir reabertura/frontend, sem escrever `_elementor_data` diretamente.

## Confronto com o conversor e fixtures upstream

O conversor atual produz documento `version: "0.4"`, raiz `elType: "e-flexbox"`, widgets `elType: "widget"` com `widgetType` `e-heading/e-paragraph/e-button`, `version: "0.0"`, classes locais, variantes desktop/estado null e props tipadas. Isso é compatível com as formas encontradas em fonte no recorte, sem provar importação/renderização.

As fixtures de regressão upstream não são exports capturados por nós: [e_heading.json, L2–85](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/tests/elements-regression/tests/templates/atomic/e_heading.json#L2) usa wrapper clássico `container`, documento `type: container` e referência local **mais global** (`g-f663e35`) sem definição dentro do widget. Não copiar essa referência para gerar uma fixture supostamente autossuficiente. A raiz Atomic pura é apoiada pelo ramo explícito de paste e pela [estrutura Atomic documentada](https://developers.elementor.com/docs/data-structure/atomic-elements); segue pendente de export/readback do laboratório.

O schema aceita gap como `size` ou `layout-direction`, padding como `size` ou `dimensions` e raio como `size` ou `border-radius`; os formatos usados pelo conversor não precisam virar strings CSS. [style-schema.php, L213–236 e L340–342](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/modules/atomic-widgets/styles/style-schema.php#L213). Texto `escaped-html` é nativo nos campos `title/paragraph/text`; não trocar para HTML de página.

**Correção nesta unidade:** o gerador omitia `cornerRadius: 0`. O botão nativo tem raio base 2px, conforme [atomic-button.php, L125–144](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/modules/atomic-widgets/elements/atomic-button/atomic-button.php#L125); agora zero explícito gera `size: 0px`. Dado ausente continua ausente. Teste comportamental cobre os dois casos e mantém `unverified`. Não foi criado export/fixture nativo fictício.

## Sequência verificável para o próximo experimento

1. Snapshot do laboratório pela frente responsável antes das escritas. Detectar documento, tipos Atomic, schema, seleção, comandos e hooks carregados; recusar ambiente/destino incompatível. Preservar painel/ponte restrita, sem comando/URL/script genérico.
2. Criar uma seção mínima pelo **editor nativo** em uma página de teste autorizada; copiar/exportar e capturar a forma real com dados públicos próprios. Conferir diferenças com fonte e conversor antes de ativar inserção da extensão. Nesta unidade essa seção não foi criada.
3. Exercitar clipboard assistido e botão separadamente com a mesma árvore limitada. Traduzir o pacote WebMaster para o envelope nativo adequado, respeitar gesto de clipboard e resolver destino explícito. Aguardar operação/hooks; recusa/retorno vazio/árvore divergente é falha.
4. Conferir readback, editar título/gap/raio pelo painel nativo, inserir novamente e verificar IDs/referências sem colisões. Testar undo/redo observando estilos locais e recursos anteriores; logs existentes não bastam como evidência.
5. Salvar pela UI, fechar/reabrir e conferir frontend. Desabilitar extensão/bloquear WebMaster e repetir. Registrar T03–T05, T11–T13/T15/T16/T18 com versões exatas, observado/esperado e limites; globals/mídia/Figma exigem seus próprios casos.

## Comandos e limites desta unidade

Executados: leitura de documentos e código local; download em memória do ZIP de fonte oficial fixado e inspeção seletiva com Python (`urllib.request`, `zipfile`, `json`); comparação SHA-256 do ZIP de plugin existente com oito PHP e três bundles de A/B por `docker exec ... sha256sum`; testes de conversão e typecheck do importador. O cache transitório de fonte usado na pesquisa não integra a entrega.

```powershell
node node_modules/vitest/vitest.mjs run packages/figma-import/src/convert.test.ts
node node_modules/typescript/bin/tsc --noEmit -p packages/figma-import/tsconfig.json
```

Resultado da correção de raio: **39 testes aprovados**, typecheck código zero. Não houve execução de testes upstream, integração de browser/editor ou conversão de frame real. Os testes do writer e a regressão completa, se corrigidos na unidade subsequente, devem ter relatório próprio.

Pendências: fixture/export nativo real, validação por capacidade antes de inserir/capturar, remapeamento e persistência de globals/mídia, undo/redo, save/readback e independência. Frame Figma continua ausente; Bridge curinga não foi usado ou alterado. A coordenação registra essas limitações em [PROJECT_STATUS](PROJECT_STATUS.md); esta frente não altera estado compartilhado.
