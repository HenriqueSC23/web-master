# Bundle Atomic com classes e variáveis globais — guarda pura

Unidade F1 de globals. `src/globals/bundle.ts` valida somente `{ tree, globals }`, onde `globals` é o envelope de [snapshot](GLOBAL_SNAPSHOT.md). Não tem I/O, runtime, UI ou escrita em WordPress. Sucesso é validação do subconjunto, sem certificar compatibilidade, autorização ou direitos de uso.

- Limites fixos do conjunto: 80 KiB, 5000 valores, profundidade 48. A árvore original continua sujeita a 64 KiB/4000/40; o snapshot mantém seus próprios 32 KiB/4000/40. Nenhum parâmetro amplia limites. Getters, ciclos, aliases, protótipos e outros valores não JSON são recusados antes do percurso.
- A árvore usa os tipos/props do [sanitizador Atomic atual](src/native/atomic-subset.ts), sem modificá-lo: até 40 elementos, profundidade 6 e quatro classes por elemento, contando locais e globais. IDs de elementos e estilos locais continuam únicos.
- As referências `g-…` são retiradas só de uma vista temporária para o sanitizador local e restauradas na ordem original depois da reconstrução. Cada referência precisa ter definição no snapshot; todas as classes definidas precisam ser usadas. Todas as variáveis definidas precisam ser referenciadas pelas classes. Não se exporta árvore achatada ou vista de validação.
- Neste recorte, variáveis diretas em estilos **locais** são recusadas. Variáveis de cor pelas classes globais passam pelo parser de snapshot. Imagens, links, fontes, outras props/tipos e CSS custom continuam fora do subconjunto.
- O export nativo A74 trouxe background local `{$$type:'background', value:[]}` sem declaração CSS. Somente esse wrapper vazio, `value:{}` ou `value:{color:null}` é retirado, com diagnóstico `empty-background-unset` e ordinais de elemento/estilo/variante. Chaves extras, outros nulos e outros wrappers não são descartados.
- O metadado nativo `version:'0.0'` por elemento é aceito, preservado e listado em `elementVersions`. Ausência continua ausência; qualquer outro valor é recusado. Ele não é a versão `0.4` do envelope de export, a versão do plugin nem a geração V4 do editor.

API: `parseGlobalBundle(input)` devolve `ok:true`, `bundle`, contagens, tipos, omissões herdadas do sanitizador, normalizações explícitas e metadados; ou `ok:false` e códigos fechados (`treeCode`/`snapshotCode` quando aplicáveis), sem eco de conteúdo. O output não compartilha objetos com o input. O sanitizador padrão continua recusando globals e os formatos de unset exclusivos deste bundle.

## Verificação de 2026-12-04

Node 24.11.1 e pnpm 12.25.1 pinado. `vitest run src/globals/bundle.test.ts src/globals/snapshot.test.ts src/native/atomic-subset.test.ts`, com `WM_GLOBAL_BUNDLE_FILE` apontando para o export próprio A74 ignorado pelo Git: **183 aprovados e 1 ignorado** em três arquivos. O ignorado é o teste opcional de arquivo do parser de snapshot, cujo env próprio não foi definido nesta execução. O teste opcional do bundle leu o export real e passou; seus bytes não foram commitados. `wxt prepare && tsc --noEmit` passou.

São testes unitários de limites, closure, ordenação, imutabilidade, metadados e recusas. Nenhum browser, Docker, REST ou WordPress foi usado nesta frente. Não homologam T06/T07 nem a F1 inteira. Proxies que executam traps ficam fora da premissa de dados vindos de `JSON.parse`/structured clone.
