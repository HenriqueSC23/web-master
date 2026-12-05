# Journal de globals — prova real em navegador

Em 2026-12-05, o journal da fonte fixa `b503b44` passou **12 verificações no Chrome e 12 no Edge**, em extensões temporárias próprias. [Evidência sanitizada](evidence/global-journal-browser-2026-12-05.json). O [harness](scripts/global-journal-browser.mjs) empacota o código real do journal com o Vite já instalado; não usa WordPress nem o import de produção.

Foram observados claim comitado, exclusão atômica entre duas instâncias, recusa de replay, registro pendente e incerto após duas paradas/recriações do worker, ausência de liberação do estado incerto, recusa de corrupção/falha de abertura e durabilidade solicitada e efetiva `strict`. A recriação é medida por nonce de execução novo: o Chromium pode reutilizar o mesmo targetId.

Uma operação completa permite outra operação nova; a anterior permanece consumida. Uma recusa confirmada antes de escrita permite operação nova. O teste não apaga registros ou recursos para repetir uma importação. Os casos negativos usam bancos privados separados do próprio wrapper.

## Executar

Na raiz do repositório, com o workspace instalado e um checkout limpo da fonte fixa:

```powershell
node apps/extension/scripts/global-journal-browser.mjs <worktree-da-fonte> b503b44 chrome
node apps/extension/scripts/global-journal-browser.mjs <worktree-da-fonte> b503b44 edge
```

O Chrome foi repetido pelo harness versionado; o Edge passou pelo mesmo wrapper privado antes da promoção do harness. A única adaptação posterior é resolver a raiz pelo arquivo e gravar os resultados em `test-results/globals`. Relatórios/perfis permanecem ignorados. As tentativas anteriores com erro de medição/acionamento estão preservadas e descritas no JSON.

## Limites

Não houve queda do sistema operacional, perda de energia, crash do navegador, quota, eviction ou término no meio da transação. Observar `strict` na API não mede um flush físico após perda de energia. Não há prova de importação de produção, mapeamento AJAX, salvar/reabrir, renderização ou independência por este harness. A prova nativa desse adaptador continua pendente; [importação e runbook](GLOBAL_IMPORT.md).

O registro é privado da origem da extensão, sem conteúdo de página ou credenciais; não é um cofre contra quem controla o perfil. Não há comando de desbloqueio, limpeza ou repetição automática. A captura usa só leituras e não recebe o journal do background.
