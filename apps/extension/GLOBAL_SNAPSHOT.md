# Guarda pura do snapshot de globals (classes + variáveis de cor)

Data: 2026-12-04. Unidade F1 de globals já aprovada. Arquivos: `src/globals/snapshot.ts` e `snapshot.test.ts`. **Ainda não está conectada** ao runtime, à ponte, à UI ou ao WordPress, e não executa nada.

## O que aceita

Somente o envelope que o Elementor 4.4.2 anexa ao exportar um template:
`{ global_classes: { items, order }, global_variables: { data, watermark, version: 1 } }`. O export completo (`content`, `page_settings`…) e o readback REST (`classes.data`/`variables.data.variables`) são recusados (`envelope`).

- Limites fixos: 32 KiB, 4000 valores, profundidade 40, 10 classes, 10 variáveis. `assertBoundedJsonValue` roda antes de qualquer acesso e recusa getters, ciclos ou referências compartilhadas, protótipos, funções, símbolos e `__proto__`. A API não recebe limites.
- Classes: ID `g-[a-z0-9]{1,16}`, chave igual ao `id`, `type:'class'` e chaves exatas `{id,label,type,variants}`. `order` cobre exatamente os itens, sem duplicatas.
- Variáveis: ID `e-gv-[a-z0-9]{1,16}`, `type:'global-color-variable'`, valor **somente HEX** `#rgb/#rgba/#rrggbb/#rrggbbaa` literal.
- Metadados opcionais `order`, `created_at`/`updated_at` (formato nativo `YYYY-MM-DD HH:MM:SS`) e `sync_to_v3:false` são validados, preservados e relatados em `metadata`. `sync_to_v3` diferente de `false`, `deleted`, aliases e chaves extras são recusados.
- Labels: ASCII `[A-Za-z0-9_-]`, no máximo 50 caracteres, caixa preservada, sem dígito inicial (nem após `-`), sem `--` inicial e sem palavras CSS-wide (`inherit`, `none`…). Labels duplicados, inclusive por diferença de caixa, são recusados.
- Mapas vazios serializados pelo PHP como `[]` (`items`, `data`, `props`) e `custom_css` ausente são aceitos só nesses casos. Cada normalização é relatada em `normalized`.

## Como as variantes são validadas

O sanitizador Atomic atual (`sanitizeAtomicTree`, sem alteração) funciona como oráculo de allowlist. Para cada classe:

1. Cada referência `global-color-variable` encontrada **somente** em `props.color` ou `props.background.value.color` é trocada pelo literal da variável já validada. Referência em qualquer outro lugar recusa com `variable-ref-location`; ID ausente recusa com `variable-ref-missing`.
2. As variantes resultantes viram o estilo local `e-snapshot-1` de um `e-div-block` sintético e passam pelo sanitizador. Falha vira `class-style` junto com o `styleCode` fechado do sanitizador.
3. As variantes reconstruídas recebem de volta as referências nos caminhos registrados (por caminho, nunca por valor) e mantêm IDs e labels globais originais.

O achatamento não é exportado nem serve como comportamento de inserção.

## Resultado

`{ ok:true, snapshot, counts, refs, unusedVariables, metadata, normalized }` ou `{ ok:false, code, index?, styleCode? }`. O erro traz código fechado e ordinal, sem eco do conteúdo.

## Limites desta guarda

- Os testes são unitários e **não homologam integração**: nenhum editor, REST, import (`keep_create`) ou render foi executado nesta frente.
- Proxies de JS executam *traps* durante a inspeção de descritores. A guarda pressupõe dados vindos de `JSON.parse` ou de *structured clone*.
- Referências de classe `g-` na árvore e o envelope completo de template/bundle ficam para o parser futuro.
- Validar não equivale a autorização, direito de uso nem compatibilidade com o site de destino.
- Fora do subconjunto atual: fontes, unidades custom, outras props, `custom_css` e tipos de variável que não sejam cor.
