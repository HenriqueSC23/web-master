# Gravação local do importador — correções Q07/Q08

Data: 2026-12-01, America/Sao_Paulo. Continuação autorizada pela coordenação na F1. Escopo: `writeOutputs`, ajuda da CLI e testes de arquivos reais; nenhuma escrita no laboratório/WordPress ou extração Figma.

## Problemas confirmados pela qualidade

- **Q07:** a abertura com `flag: 'w'` em `--force` truncava um inode compartilhado por hard link, alterando outro caminho. A verificação antiga não recusava links.
- **Q08:** uma conversão recusada escrevia somente o diagnóstico e podia deixá-lo ao lado de um componente antigo, aparentando um par da mesma execução.

A reprodução independente foi lida em `tests/poc/package-boundaries.test.ts` no worktree de qualidade, sem editar seus arquivos. Os testes desta entrega exercitam diretamente a API concreta e usam somente arquivos sintéticos próprios em diretórios temporários únicos.

## Comportamento corrigido

O writer inspeciona **ambos** os nomes de saída antes de criar temporários ou substituir qualquer arquivo. Destino existente precisa ser arquivo regular com `nlink === 1`; symlinks, junções, diretórios e hard links são recusados, inclusive com `--force`. Erros de inspeção diferentes de ausência não são tratados como destino livre.

Se a conversão foi recusada e já existe `<id>.component.json`, a operação falha com `UsageError` **antes de modificar o diagnóstico**, com ou sem `--force`. Componente e diagnóstico antigos permanecem intactos. O usuário pode escolher outro id/diretório; não há exclusão ou quarentena automática.

Saídas são serializadas antes de criar caminhos. O ancestral existente e o diretório final são conferidos por `lstat`/`realpath`, recusando grafia que resolva para outro caminho, symlink/junção ou alias em ancestral. A checagem do ancestral ocorre antes de `mkdir`, evitando criar descendentes através de uma junção já existente. Isso também pode recusar aliases legítimos; usar o caminho canônico local.

Os bytes são escritos somente em arquivos temporários com criação exclusiva (`wx`) no diretório validado. Depois da preparação, o writer revalida diretório e destinos. Para substituir um arquivo regular com `--force`, usa `rename`, trocando a entrada do diretório; não abre o inode anterior para truncamento. Para um nome livre usa `link`, que falha se o destino já apareceu. Ao terminar, remove somente as entradas temporárias que ainda apontem aos inodes criados por esta chamada.

No caso de sucesso com componente, ele é publicado antes do diagnóstico. Isso **não é uma transação entre arquivos**: queda de processo, disco cheio ou falha na segunda publicação pode deixar uma saída parcial. A API propaga o erro, sem declarar sucesso ou apagar arquivos anteriores para simular rollback. A garantia testada para Q08 é recusar previamente a conversão sem componente quando já existe um componente nesse destino; não se promete coerência após toda falha possível.

As chamadas de filesystem são sequenciais. Há janelas TOCTOU entre `lstat`, `realpath`, criação e publicação; Node não fornece aqui uma operação transacional baseada em descritor de diretório. Não há garantia contra outro processo hostil trocando diretórios/arquivos durante a execução. Executar em diretório local controlado e sem escritores concorrentes. `--force` não autoriza truncar aliases ou apagar um componente antigo após recusa.

## Verificação

Ambiente: Node 24.11.1, Vitest 5.1.2 e TypeScript 7.0.2 já instalados no workspace. Nenhuma dependência nova, alteração de raiz ou lockfile. Comandos executados:

```powershell
node node_modules/vitest/vitest.mjs run packages/figma-import/src/outputs.test.ts
node node_modules/vitest/vitest.mjs run packages/figma-import/src
node node_modules/typescript/bin/tsc --noEmit -p packages/figma-import/tsconfig.json
```

Resultados iniciais: **11 testes aprovados e 1 ignorado**, typecheck código zero. O ignorado é symlink de arquivo por privilégio Windows; hard links e junções de diretório foram exercitados, sem skip. Cobertura: ambos os nomes com hard link, preservação dos bytes do alias e do outro arquivo, sobrescrita regular, recusa de diretório, recusa de componente antigo com/sem diagnóstico e force, diagnóstico de recusa isolado e junções no diretório/ancestral.

Regressão completa: **92 testes aprovados e 2 ignorados**, em três arquivos; ambos os skips são de symlink de arquivo por privilégio Windows (um já existia). Typecheck e `git diff --check` terminaram com código zero. Isso não homologa inserção/captura/clipboard Elementor, mídia/globals, persistência ou frame Figma real.

## Investigação posterior — ocorrência isolada de EPERM no Windows

Na integração `a859e05`, a coordenação relatou uma falha no caso `can force a new refusal diagnostic when no old component exists`: `EPERM` no `rename` do temporário sobre o diagnóstico existente. Na mesma execução, 91 testes passaram e dois foram ignorados. A coordenação repetiu o arquivo direcionado no mesmo checkout e informou 11 aprovados/um ignorado, código zero. Esses dois resultados são relato da coordenação, não execuções desta frente.

Nesta frente, no código `e7178af`, foram executados em Windows com Node **24.11.1** / libuv **1.51.0**:

- `node node_modules/vitest/vitest.mjs run packages/figma-import/src/outputs.test.ts`: **11 aprovados/um ignorado**, código zero.
- Sondagem própria via `node --input-type=module -`, limitada a **200 chamadas sequenciais** de `writeOutputs` em diretório temporário canônico exclusivo, usando o diagnóstico de recusa real da fixture sintética com mobile não suportado: uma criação e 199 substituições com force, **nenhuma falha observada**. O diretório foi removido somente após conferir caminho absoluto, pai, nome e ausência de symlink/alias. Isso não testa todos os locks, cargas ou processos do Windows.
- `node node_modules/vitest/vitest.mjs run packages/figma-import/src`: **92 aprovados/dois ignorados**, código zero.
- `node node_modules/typescript/bin/tsc --noEmit -p packages/figma-import/tsconfig.json`: código zero.

Contexto de fonte primária, consultado em 2026-12-01: o [libuv incluído no Node v24.11.1, fs.c L2266–2273](https://github.com/nodejs/node/blob/v24.11.1/deps/uv/src/win/fs.c#L2266) usa `MoveFileExW` com substituição do destino e propaga erro Win32 se falhar; esse trecho não repete a operação. A documentação Microsoft de [CreateFileW, compartilhamento de arquivos](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew) explica que handles abertos e modos de compartilhamento podem impedir operações de exclusão/rename. Esse contexto **não identifica a causa do incidente**: não foi medido handle concorrente, antivírus/Defender, ACL ou outro processo causador.

A falha não se mostrou persistente nas repetições observadas. Não foi reproduzido um defeito de fechamento de handle e não foi acrescentado retry especulativo, fallback de truncamento/unlink ou relaxamento de guardas. Se `rename` falhar novamente, a chamada continua propagando o erro; valem os limites de saída parcial e TOCTOU acima. Preservar o erro concreto e o par de arquivos para investigação controlada caso a ocorrência volte a aparecer; sucesso posterior não transforma a falha inicial em teste aprovado.
