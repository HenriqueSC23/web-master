# Captura limitada de dependências globais — F1

`src/globals/capture-page.ts` é uma função MAIN autocontida para futura execução empacotada por `chrome.scripting.executeScript`, em `frameIds: [0]`. Ainda não está conectada ao protocolo, service worker, armazenamento ou painel. Não chama comandos de escrita do Elementor.

## Escopo fechado

- Apenas HTTP em `127.0.0.1`/`localhost`, página A66 na porta 8086 e páginas B134/B135 na porta 8087. Exige `/wp-admin/post.php?post=…&action=elementor`, sem parâmetros extras, fragmento ou credenciais.
- Exige documento correspondente, `editor.isChanged === false` e uma única seleção real Flexbox/Div pertencente ao documento. Usa modelos nativos, sem reconstrução pelo DOM. Mudança de documento, seleção, árvore ou dirty flag durante a leitura invalida o resultado.
- Árvore: até 40 elementos, profundidade 6 e 64 KiB UTF-8. Restringe o recorte aos contêineres, título, parágrafo e botão já exercitados pela PoC. Links ativos, imagens, fontes e CSS personalizado são recusados neste recorte.
- Até 10 classes globais `g-` e 10 variáveis de cor `e-gv-`, com sufixos de sete caracteres hexadecimais. Apenas dependências alcançadas pela seleção são devolvidas.
- JSON sem accessors, funções, protótipos especiais, ciclos ou arrays esparsos, com limite de valores, profundidade, caracteres e bytes. Globals até 32 KiB; envelope completo até 80 KiB. Cada ocorrência de objeto compartilhado conta no orçamento.

## Leituras fixas e formato

A função usa somente o `wp.apiFetch` já disponível na página, sem ler cookies, nonces ou configuração de sessão. Os únicos caminhos são GET `/elementor/v1/global-classes/styles?ids=…&context=preview` e, se houver variável referenciada, GET `/elementor/v1/variables/list`. Os IDs são validados antes de montar o primeiro caminho. Há prazo total de oito segundos, incluindo recusa quando a API ignora o cancelamento.

O endpoint nativo de variáveis devolve uma coleção: ela recebe limite intermediário de 1 MiB/30 mil valores/1.000 entradas e apenas as entradas usadas saem da função. Não há endpoint genérico, URL ou comando recebido pelo input.

O retorno de sucesso contém `bundleJson`, texto JSON com `{tree, globals: {global_classes: {items, order}, global_variables: {data, watermark: 0, version: 1}}}`. `sourceWatermark` guarda separadamente o watermark observado na origem; ele não é a versão do snapshot. Metadados por nó, como `version: "0.0"`, são preservados, sem serem tratados como versão do plugin/editor. `defaultEditSettings`, `editSettings` e `htmlCache` são excluídos pelo `toJSON` nativo.

O contexto preview é a autoridade. Na fonte pública Elementor 4.4.2, `modules/global-classes/global-classes-rest-api.php::styles_by_ids` usa a ordem do contexto e pode retornar `null` para ID ausente. `modules/global-classes/global-class-post.php::get_data` já recorre ao contexto frontend quando o preview inteiro está vazio. Por isso a captura recusa item/ordem ausente e não ressuscita uma classe apagada por um GET frontend separado. O ZIP estudado tem SHA-256 `e767e637b89254293a219d4a3e3f2db0140e392de18b027df1585cf90c4a3ed5`.

## Limites da evidência

Esta unidade é uma leitura pelo cliente. O GET nativo pode disparar migrações internas do CPT no servidor; não constitui garantia de ausência de alterações de metadados pelo próprio Elementor. A recusa de documento dirty evita o caso comum de definições ainda não persistidas, mas não certifica que todo estado Redux global sinalize dirty no documento. As duas rotas não oferecem um snapshot transacional; uma alteração simultânea das definições persistidas continua sendo um risco a conferir na revisão assistida.

Uma página pode forjar objetos globais, métodos e respostas. A presença de capacidades não comprova provider, versão instalada, autorização ou autenticidade. O consumidor privilegiado deverá validar novamente todo o bundle, incluindo tipos, estilos e referências; `bundleJson` nunca é um pacote confiável apenas por ter sido produzido em MAIN. Nenhuma integração real é certificada pelos testes de unidade.

## Verificação desta unidade

`src/globals/capture-page.test.ts` executa a função serializada, sem acesso a closures do módulo, usando um editor falso. Cobre limites, isolamento, filtragem, ordem, referências ausentes, contexto alterado, timeout e GETs permitidos. A coordenação deve executar a prova real nas páginas próprias antes de qualquer conexão ao fluxo da extensão.
