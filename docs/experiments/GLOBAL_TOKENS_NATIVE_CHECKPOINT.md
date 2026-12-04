# Classes e variáveis — checkpoint nativo de 2026-12-04

Unidade F1 aprovada pelo responsável. Claude Pro concluiu pesquisa, QA e leitura autenticada; atingiu 100% antes de criar recursos. Codex continuou pela exceção vigente, chegando a 98% na última consulta antes do fechamento. Sem API paga, reset ou overage. **Unidade e F1 continuam abertas; a extensão ainda não transporta globals.**

## Provas executadas

Elementor 4.4.2, WordPress 7.1.5, Chrome 158.0.8127.108 isolado, sem extensão. A: Free; B: Free + PRO Elements 4.4.2, não Pro oficial. Backup anterior: `20261204T120131987610Z`, quatro artefatos completos; restore não ensaiado.

Páginas novas próprias: A66 origem, B134 controle, B135 destino. Criação de páginas pelo WP-CLI, somente metadados de modo builder/canvas; conteúdo pela API nativa `document/elements/import`, sem escrita direta em `_elementor_data`. Fixture F01 sintética é preparação declarada, não inserção pela extensão.

Classes e variáveis criadas pela GUI nativa, com prefixo `wmf1-g0412`. Na origem: variável `e-gv-7c25e70`, cor `#1F6F5C`; classe `g-7882e1d`, background com referência tipada à variável. No controle B: mesmos nomes, variável `e-gv-bacf386` com `#B0261E` e classe `g-2ba113f`. Sync com V3 ausente/false no readback. Ambos salvos e reabertos. O fundo local da fixture prevalecia sobre a classe; foi limpo pelo controle nativo, sem alterar a variável.

Frontend anônimo, sem extensão, com HTTPS e origem oposta bloqueados: A66 verde `rgb(31,111,92)` e B134 vermelho `rgb(176,38,30)` em 1440/768/390, padding 24px, sem overflow observado. Isso prova estes controles; não prova transporte, variantes hover/focus nem independência após mudar a origem.

Template local próprio A74 exportado pelo link nativo: JSON de 3312 bytes, snapshots de uma classe e uma variável. Cloud permaneceu desmarcado. Download inicialmente cancelado com caminho misto; normalizar o caminho Windows permitiu download completo. Clicar no contêiner do item Export não equivalia a clicar no seu link.

Primeira importação em B135 falhou com `This source does not support import`: a aba Blocks usava fonte `remote`. Não houve mudança de classe/variável/documento nessa tentativa. Pela aba Templates, confirmado `elementor.templates.getFilter('source') === 'local'`, o import com **keep_create** funcionou. Escolhido **Import Without Enabling**, sem habilitar uploads não filtrados.

Resultado persistido no servidor: nova classe `g-263313c` / `DUP_wmf1-g0412-card`, nova variável `e-gv-645a8f2` / `DUP_wmf1-g0412-color`, verde. Referência da nova classe remapeada para a nova variável; classe vermelha anterior idêntica no readback e variável anterior ainda vermelha. B passou de 1 para 2 classes/variáveis. **B135 continua vazia: inserção do template na página, save/reopen e frontend da cópia ainda não foram executados.** O import já persiste globals fora do histórico do documento.

## Preservação e limites

Hashes de título/status/conteúdo/árvore dos registros originais foram comparados; a revisão parcial está em [QA](../reviews/GLOBAL_TOKENS_PREFLIGHT_REVIEW_2026-12-04.md). Invalidações de caches foram observadas. A primeira baseline tinha hash agregado de metas: diferenças em A8/A10/A52 são compatíveis com limpeza de cache, mas não podem ser atribuídas por chave com esses dados. Não declarar todas as metas/bytes preservados. Snapshot final e comparação complementar devem acompanhar a retomada.

Artefatos privados ignorados: checkout de integração `.local/globals/`, incluindo `ready.json`, `journal.jsonl`, `source-final.json` (substitui `source-saved.json` antigo), `style-b-control.json`, `import-final.json`, `frontend.json`, export nativo e snapshots SQL por hashes. Helpers de exploração tiveram pausas/seletores corrigidos durante execução; não constituem harness homologado reproduzido do início ao fim. Nenhum teste automatizado de pacote foi repetido: runtime/contratos/dependências não mudaram.

Próxima ação já autorizada nesta unidade: baseline por chave, inserir o template próprio importado em B135, conferir mapa/controle vermelho, save/reopen/frontend, undo/redo e independência; depois ampliar variantes/papéis/matriz e só então adaptar a extensão. Não iniciar F2 nem pedir novamente autorização para continuar esta unidade.

Fechamento: snapshot privado `20261204T122411321678Z`, quatro artefatos completos e serviços recuperados; restore não ensaiado. Comparação final manteve título/status/conteúdo/árvore dos 8 registros originais A e 11 B; variável vermelha de controle integralmente igual ao readback anterior. Isso não elimina o limite das metas agregadas acima. Navegadores próprios encerrados, inclusive o perfil de uma tentativa inicial de diagnóstico; nenhum navegador pessoal foi utilizado.

## Retomada posterior do mesmo módulo

B135 recebeu a cópia e passou undo/redo, save/reopen. O CSS do kit precisou de finalização nativa explícita para emitir a variável importada no frontend. A independência com mudança temporária/restaurada da variável A também passou. O estado e os artefatos atuais estão em [GLOBAL_TOKENS](../../apps/extension/GLOBAL_TOKENS.md); os fatos acima permanecem como checkpoint anterior. Não há aprovação de F1 completa nem habilitação de globals na extensão.
