# Captura limitada de dependências globais — F1

`src/globals/capture-page.ts` é uma função MAIN autocontida para futura execução empacotada por `chrome.scripting.executeScript`, em `frameIds: [0]`. Ainda não está conectada ao protocolo, service worker, armazenamento ou painel. Não chama comandos de escrita do Elementor.

## Escopo fechado

- Apenas HTTP em `127.0.0.1`/`localhost`, página A66 na porta 8086 e páginas B134/B135 na porta 8087. Exige `/wp-admin/post.php?post=…&action=elementor`, sem parâmetros extras, fragmento ou credenciais.
- Exige documento correspondente, `editor.isChanged === false` e uma única seleção real Flexbox/Div pertencente ao documento. Usa modelos nativos, sem reconstrução pelo DOM. Mudança de documento, seleção, árvore ou dirty flag durante a leitura invalida o resultado.
- Árvore: até 40 elementos, profundidade 6 e 64 KiB UTF-8. Restringe o recorte aos contêineres, título, parágrafo e botão já exercitados pela PoC. Links ativos, imagens, fontes e CSS personalizado são recusados neste recorte.
- Até 10 classes globais `g-` e 10 variáveis de cor `e-gv-`, com sufixos de sete caracteres hexadecimais. Apenas dependências alcançadas pela seleção são devolvidas. Até quatro referências de classe por elemento, locais e globais somadas, sem repetição, como no bundle.
- Variáveis só entram pelas classes globais. Qualquer `$$type` `global-…` em estilo local (usado ou não) ou em settings do elemento é recusado como `unsupported` antes de qualquer GET; não há achatamento nem suporte a variável local neste recorte.
- JSON sem accessors, funções, protótipos especiais, ciclos ou arrays esparsos, com limite de valores, profundidade, caracteres e bytes. Cada ocorrência de objeto compartilhado conta no orçamento. Limites inline iguais aos exportados para o worker, com profundidade contada como em `assertBoundedJsonValue` (objeto raiz = 1): árvore 64 KiB/4.000 valores/40 (`SUBSET_LIMITS`); envelope 80 KiB/5.000/48 (`BUNDLE_LIMITS`); globals 32 KiB/40 como `SNAPSHOT_LIMITS`, mas 3.000 valores, mais estrito que os 4.000 do snapshot. A função MAIN não importa as constantes; a suíte fixa os valores exportados e testa as fronteiras exatas contra o contrato.

## Leituras fixas e formato

A função usa somente o `wp.apiFetch` já disponível na página, sem ler cookies, nonces ou configuração de sessão. Os únicos caminhos são GET `/elementor/v1/global-classes/styles?ids=…&context=preview` e, se houver variável referenciada, GET `/elementor/v1/variables/list`. Os IDs são validados antes de montar o primeiro caminho. Há prazo total de oito segundos, incluindo recusa quando a API ignora o cancelamento.

O endpoint nativo de variáveis devolve uma coleção: ela recebe limite intermediário de 1 MiB/30 mil valores/1.000 entradas e apenas as entradas usadas saem da função. Não há endpoint genérico, URL ou comando recebido pelo input.

O retorno de sucesso contém `bundleJson`, texto JSON com `{tree, globals: {global_classes: {items, order}, global_variables: {data, watermark: 0, version: 1}}}`. `sourceWatermark` guarda separadamente o watermark observado na origem; ele não é a versão do snapshot. Metadados por nó, como `version: "0.0"`, são preservados, sem serem tratados como versão do plugin/editor. `defaultEditSettings`, `editSettings` e `htmlCache` são excluídos pelo `toJSON` nativo.

O contexto preview é a autoridade. Na fonte pública Elementor 4.4.2, `modules/global-classes/global-classes-rest-api.php::styles_by_ids` usa a ordem do contexto e pode retornar `null` para ID ausente. `modules/global-classes/global-class-post.php::get_data` já recorre ao contexto frontend quando o preview inteiro está vazio. Por isso a captura recusa item/ordem ausente e não ressuscita uma classe apagada por um GET frontend separado. O ZIP estudado tem SHA-256 `e767e637b89254293a219d4a3e3f2db0140e392de18b027df1585cf90c4a3ed5`.

## Limites da evidência

Esta unidade é uma leitura pelo cliente. O GET nativo pode disparar migrações internas do CPT no servidor; não constitui garantia de ausência de alterações de metadados pelo próprio Elementor. A recusa de documento dirty evita o caso comum de definições ainda não persistidas, mas não certifica que todo estado Redux global sinalize dirty no documento. As duas rotas não oferecem um snapshot transacional; uma alteração simultânea das definições persistidas continua sendo um risco a conferir na revisão assistida.

Uma página pode forjar objetos globais, métodos e respostas. A presença de capacidades não comprova provider, versão instalada, autorização ou autenticidade. O consumidor privilegiado deverá validar novamente todo o bundle, incluindo tipos, estilos e referências; `bundleJson` nunca é um pacote confiável apenas por ter sido produzido em MAIN. Nenhuma integração real é certificada pelos testes de unidade.

## Verificação desta unidade

`src/globals/capture-page.test.ts` executa a função serializada, sem acesso a closures do módulo, usando um editor falso. Cobre limites, isolamento, filtragem, ordem, referências ausentes, contexto alterado, timeout e GETs permitidos. Testes de contrato levam o resultado a `parseGlobalBundle` (caminho feliz com e sem globals) e conferem que captura e parser recusam juntos variável em estilo local usado/não usado, global em settings, cinco classes ou repetidas, além das fronteiras exatas de valores/profundidade/bytes da árvore e de valores do envelope. Alinhamento de 2026-12-04, após achado do QA independente; `bundle.ts`, `snapshot.ts` e `atomic-subset.ts` não foram alterados. A coordenação deve executar a prova real nas páginas próprias antes de qualquer conexão ao fluxo da extensão.

## Prova real somente leitura — 2026-12-04

Harness: `scripts/global-tokens-capture.mjs` (base `1cd8474`). Chrome 158 headless isolado por `cdp-lab.mjs`, perfil temporário, CDP em loopback, sem extensão, perfil pessoal ou clipboard. Login nativo com os secrets locais; nenhuma senha, cookie, nonce, `ElementorConfig` ou `wpApiSettings` é lido ou registrado. A função é serializada pelo `toString` do Node 24 (tipos removidos) e avaliada isolada no frame top, sem closures do módulo — equivalente à forma de `executeScript`, mas não é o artefato do build WXT/esbuild.

Por site: abrir a página própria, confirmar `editor.isChanged` booleano `false`, selecionar o root por clique real no Navigator (Structure) nativo, chamar a função e reconferir estado limpo e seleção única. Não houve salvar, publicar, importar, limpar cache nem chamada de escrita; as únicas leituras REST foram os dois GETs fixos da função. A primeira tentativa de seleção por clique no preview não selecionou o root (`ROOT_NOT_SELECTED`) e terminou antes da função; o Navigator passou.

| Página | root/sourceId | Elementos | Classe | Variável (valor) | watermark |
| --- | --- | --- | --- | --- | --- |
| A66 (8086) | `779ee20` | 4 | `g-7882e1d` | `e-gv-7c25e70` (`#1F6F5C`) | 3 |
| B135 (8087) | `60632476` | 4 | `g-62dbf9b` | `e-gv-409c867` (`#1F6F5C`) | 10 |

Closure exata: uma classe referenciada pela árvore, uma variável referenciada pela classe, nenhuma variável não usada de B (que tem nove) no bundle. Envelope `watermark: 0, version: 1`; nós sem `version`.

`parseGlobalBundle` aceitou os dois artefatos reais pelo teste opcional `WM_GLOBAL_CAPTURE_FILES` em `capture-page.test.ts`, com contagens 4/1/1/1, `omitted: []` e globals idênticos ao capturado. A66 trouxe `background: {$$type:'background', value:{color:null}}` no estilo local do root, removido com diagnóstico explícito `empty-background-unset`. **Achado para coordenação:** a reconstrução pelo sanitizador inalterado também descarta `isInner:false`, `isLocked:false`, `interactions:[]` e `editor_settings:[]` e acrescenta `custom_css:null` aos variants sem a chave (20 diferenças em A66, 16 em B135), sem listá-las em `omitted`/`normalized`. Valores não padrão desses campos são recusados, então nenhum conteúdo visual é perdido; o teste fixa esse conjunto fechado. `bundle.ts` não foi alterado; a decisão sobre listar essas remoções fica com o writer do bundle/import.

Snapshots por chave antes/depois (`keyed-snapshot.py` da integração, nomes novos): nenhuma mudança em posts, postmeta, kit ou CPTs de globals. Mudaram somente opções do próprio Elementor ao abrir o editor — promoções/assets e `elementor_atomic_cache_validity__global/__local` (A na tentativa 1; B na rodada aprovada). Resumo sanitizado em [evidence/global-tokens-capture-2026-12-04.json](evidence/global-tokens-capture-2026-12-04.json); JSONs com o bundle ficam privados em `test-results/globals/capture-1796418536515/`, ignorados.

Revalidação offline após o alinhamento: os dois artefatos reais continuam aceitos pelo parser, e a função atual, reexecutada sem browser sobre a árvore e as respostas reais, reproduz o mesmo bundle (teste opcional `WM_GLOBAL_CAPTURE_FILES`).

Limites: só Chrome e os dois labs locais (ProElements, não Elementor Pro oficial; versão instalada não reconferida nesta rodada), sem Edge; não é a extensão nem o worker validando; não houve inserção do bundle, nem prova de transação entre os dois GETs. Os perfis temporários não foram apagados (política automática) e permanecem ignorados.
