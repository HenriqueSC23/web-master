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
