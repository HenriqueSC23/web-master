# Piloto de inserção e captura Atomic — 2026-12-03

Unidade local da F1. O painel agora insere a fixture sintética F01, captura uma seleção compatível e reinsere essa captura por comandos nativos. Não há backend comercial nem biblioteca persistente. [Evidência sanitizada](evidence/native-insertion-2026-12-03.json); [procedência da fixture](src/native/fixtures/f01.meta.json).

## Teste manual

1. Compile a extensão conforme o README e recarregue-a em `edge://extensions` ou `chrome://extensions`. A nova build solicita `scripting`, restrito às quatro origens locais dos laboratórios. Recarregue também a aba do editor; a ponte antiga persiste até esse reload.
2. Abra a página própria B69: http://127.0.0.1:8087/wp-admin/post.php?post=69&action=elementor . Clique no ícone WebMaster para abrir o painel injetado.
3. Sem seleção, use **Ler destino** para escolher o fim do documento, depois **Inserir F01**. Com um único contêiner Atomic selecionado, o destino é o fim desse contêiner. Seleção de widget/múltipla é recusada; não há fallback silencioso.
4. Selecione a raiz inserida pela estrutura nativa do Elementor. Use **Capturar seleção**. Escolha o destino, use **Ler destino** e **Reinserir captura**. A captura desaparece ao recarregar/fechar a aba e uma captura recusada descarta a anterior.
5. Confira os elementos e estilos no editor. Salvar/publicar continua sendo ação explícita pelo botão nativo do Elementor. Undo/redo também usa o editor.

Somente páginas de teste registradas são aceitas: A8/A9/A10 e B57/B58/B59/B69/B70. Use A8, A10, B69 ou B70 para a build atual. As páginas 5, 25 (hero) e 32 (fontes) são protegidas. Não teste inserção na hero existente. Um erro de resultado incerto bloqueia novas operações nessa aba: confira o modelo antes de recarregar; o timeout não cancela um comando nativo que já começou.

## Subconjunto comprovado

F01 tem quatro elementos: flexbox, heading, paragraph e button. Foi criada com `document/elements/create`, salva por Publish nativo, reaberta e lida do modelo no laboratório B. O Git contém só conteúdo sintético, sem imagens/fontes de terceiros. O sanitizador aceita `e-flexbox`/`e-div-block` e os três widgets acima, texto simples com `<br>` e uma lista fechada de estilos locais literais, com limites. Capturas mais complexas podem ser recusadas.

Sem imagens, fontes, globals/variáveis, links com destino, atributos/interações, HTML livre ou CSS livre. Apenas a forma exata de link vazio inerte observada no editor é descartada, com aviso. A captura fica na memória do content script; não é persistida nem enviada a uma plataforma. O funcionamento normal dos comandos nativos pode usar a sessão WordPress existente.

A inserção usa `document/elements/import`, `Backbone.Model` e o hook nativo de estilos da instalação 4.4.2, encapsulados em funções MAIN empacotadas. Não é API pública estável. Não escreve `_elementor_data` diretamente nem altera só o DOM renderizado. IDs de estilo são preparados de novo antes de cada operação e o remapeamento nativo é conferido no readback: isso evita que o redo restaure IDs fixos da fixture, problema encontrado e corrigido nesta unidade.

O transporte de árvores usa JSON textual após divergências observadas no caminho com objetos; a causa dessas divergências não foi isolada. Não é uma afirmação sobre perda de `null` pela plataforma Chrome. Save/reabertura é comparado semanticamente: estado de UI e campos vazios/default inertes são excluídos. No Free, `custom_css:null` desaparece. Não há igualdade byte a byte prometida.

## Fronteiras e recusas

O gesto real entra pelo content script ISOLADO e `runtime.sendMessage`; o worker valida extensão, tab, frame superior, documentId, origem, URL e postId. `chrome.scripting.executeScript` mira o documentId, sem combinar frameIds, com funções MAIN fixas e argumentos validados. A ponte `window.postMessage` continua apenas diagnóstica. Não há executor genérico de código/URL, código remoto, cookies ou credenciais coletadas pela extensão.

Mensagens/respostas inteiras são limitadas antes do schema (80 KiB/5.000 valores/profundidade 48); árvore até 64 KiB, 40 elementos e profundidade 6. IDs do documento limitados a 256. Captura recusa tipos/settings sem suporte antes de serializar a árvore. Referências locais usam propriedades próprias, sem aceitar nomes herdados do protótipo. Entidades que possam representar markup e controles de formatação são recusados por cautela; não foi demonstrado XSS no Elementor.

Duplo clique consome a operação uma vez. Replay no worker é limitado e em memória, preso ao documento e ao conteúdo da operação. Estados pendentes/incertos não são descartados para liberar capacidade; o cliente mantém bloqueio incerto mesmo se o worker reiniciar. Não existe garantia de idempotência persistente de produção. Navegação, destino removido, resultado incorreto/fora de limite ou falha depois do comando recusam avanço automático; não há retry de escrita nem rollback inventado.

Manifesto: somente `scripting` e hosts exatos `127.0.0.1`/`localhost` nas portas 8086/8087. Gate pós-build confere a lista fechada. Sem `<all_urls>`, cookies, debugger ou externally_connectable. Permissões do navegador não substituem capacidades WordPress.

## Verificação executada

Claude Code 2.1.278, assinatura Pro, implementou o módulo. Outra sessão Claude revisou um snapshot fixo de seis arquivos; não revisou a versão final inteira. Após o limite de cinco horas do Claude (reset informado às 21h40 de 2026-12-03), a coordenação concluiu guardas e integração pelo Codex, conforme a exceção já aprovada. Sem API paga, reset, crédito extra ou overage.

285 testes da extensão passaram na frente, incluindo novas regressões para protótipos, origem/post/documento, resultados limitados, readback, replay, captura, estado incerto e cliente. Mocks cobrem invariantes; a integração real abaixo é outra evidência. Os cinco mutation probes da frente foram restaurados antes da validação; não são aprovação universal.

Matriz final: Chrome 158.0.8127.89 e Edge 158.0.4370.45 × Free 4.4.2 e Core + PRO Elements 4.4.2, quatro execuções aprovadas da mesma build. Cada uma observou 12 verificações: recusa de página protegida, clique sintético, mensagem forjada, inserção/readback, duplo clique, duas cópias distintas, undo/redo, captura, reinserção em contêiner explícito, destino removido, save/reabertura e frontend anônimo com extensão removida. A seleção foi pela estrutura nativa; todos os cliques produtivos foram CDP Input real. O harness salva só as páginas próprias autorizadas.

```powershell
node apps/extension/scripts/native-insert-journey.mjs --secrets-dir <pasta-local-dos-segredos> --browser chrome --site b --post 69
# Outras combinações: edge/b/70, chrome/a/8, edge/a/10.
```

Perfis, modelos brutos e tentativas anteriores ficam em `apps/extension/test-results/`, ignorados. Os dados públicos omitem árvores, cookies, senhas, nonces e assets pagos. Snapshot privado `20261203T211714777954Z`, quatro artefatos, serviços recuperados; restore não ensaiado. A coordenação comparou quatro recursos protegidos antes/depois: A5, B5, B25 e B32 preservados no recorte registrado.

## Limites e próxima revisão

Esta prova cobre parcialmente T04/T07/T09/T11/T13/T15 no subconjunto, não todos os critérios desses casos. Clipboard do SO (T03), transporte de mídia/fontes, globals/variáveis, transporte entre sites, T05 de gap/tipografia e Pro oficial continuam pendentes. Não houve nova extração Figma nem alteração no original. A matriz da hero segue separada desta fixture sintética.

O frontend da fixture funcionou sem extensão/login. O harness observou tentativas Google Fonts e não bloqueou a rede externa; não extrapolar a prova anterior da hero com rede bloqueada. Responsividade e acessibilidade completas deste novo fluxo não foram homologadas. A F1 permanece aberta e a próxima unidade depende da revisão do responsável.
