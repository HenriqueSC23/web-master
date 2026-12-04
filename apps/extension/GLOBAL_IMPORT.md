# Adaptador de importação de globals — F1 (somente código-fonte e mocks)

Data: 2026-12-04. Frente Claude Code (assinatura existente, sem API paga, reset ou overage), branch `codex/poc-global-import-adapter`, base `1cd8474`. Arquivos novos: `src/globals/{protocol,import-page,service}.ts` e os testes `import-page.test.ts` e `service.test.ts`.

**O adaptador está DESLIGADO; o wiring permanece BLOQUEADO até a guarda durável de incerteza e a prova nativa.** Nenhum entrypoint, background, painel ou UI registra o canal `webmaster.poc.globals`. Nada foi executado contra WordPress, browser, Docker ou REST reais. Os testes são unitários com editor e backend falsos e **não homologam a integração**. A prova real cabe à coordenação, antes de qualquer conexão.

## Fonte estudada (ZIP pinado)

`elementor.4.4.2.zip`, SHA-256 `e767e637…c4a3ed5`, reconferido e lido por `zipfile`, sem extrair. Os pontos abaixo foram lidos no código; os números de linha são da 4.4.2.

- `includes/template-library/manager.php:698-759` `process_global_styles(args)`. Exige `content` e `import_mode`. `content`, `global_classes` e `global_variables` são texto JSON ou arrays. O modo é saneado para `match_site|keep_create|keep_flatten`, com padrão `match_site`. O filtro `elementor/template_library/import/process_content` aplica variáveis (prioridade 10) e depois classes (prioridade 20).
- A resposta tem `content`, e opcionalmente `updated_global_classes {added_items, added_items_order}`, `updated_global_variables {data: coleção INTEIRA, watermark}` e `flattened_{classes,variables}_count`. A ação AJAX é registrada em `register_ajax_actions`. A permissão é `edit_post_type(elementor_library)` (`handle_ajax_request:956`).
- `editor.js:46745`: o fluxo nativo chama `elementorCommon.ajax.addRequest('process_global_styles', {data:{content: JSON.stringify(content), import_mode, global_classes, global_variables}})` e depois emite `elementor/global-styles/imported`. Os stores de classes e variáveis do editor escutam esse evento. `common.js:604` `addRequest(action, options, immediately)` envia pelo lote AJAX com a sessão da página.
- `core/utils/template-library-snapshot-processor.php:140-222`: no `keep_create`, cada item recebe um ID novo (`generate_unique_id`, `g-`/`e-gv-` + hex) e `apply_unique_label`. Acima do limite (1000), o item vai para `ids_to_flatten`.
- `template-library-import-export-utils.php:147-194` (`DUP_<label>`, `DUP_<label>N`, truncado em 50).
- Classes: `save_data` → `Global_Classes_Repository::apply_changes`, contexto frontend, propagando a ordem ao preview.
- Variáveis: `save_data` grava a coleção sem `clear_cache`.
- `modules/variables/classes/rest-api.php:82-117, 300-336`: `PUT /elementor/v1/variables/update` exige `manage_options`, valida `assert_label_is_unique` ignorando o próprio ID e chama `clear_cache()`. `Variable::apply_changes` sempre atualiza `updated_at`.

## Fluxo implementado

`createGlobalsService(...).handle(message, sender)` com duas ações fechadas:

- **`capture`**, só em A66 (8086) e B134/B135 (8087). Roda a função MAIN `captureGlobalSelectionInPage` já existente, sem alteração. Revalida o bundle com `parseGlobalBundle` fora da página (exige ao menos uma classe global) e registra o digest SHA-256 canônico num **ledger em memória** de 16 capturas.
- **`import`**, só em B135 por `http://127.0.0.1:8087`, destino `{kind:'document'}` (fim da raiz). Exige `parseGlobalBundle` estrito e que o digest do bundle esteja no ledger, com a mesma origem declarada. A reivindicação consome o digest antes do primeiro passo MAIN: outro `requestId` exige recaptura, inclusive após uma recusa anterior à escrita. O replay do mesmo `requestId` devolve o resultado lembrado. Bundle com variáveis e `finalizeCache:false` é recusado com `cache-gate` antes de qualquer passo MAIN/escrita, sem consumir a captura. Em seguida roda quatro passos MAIN da função autocontida `globalsImportStepInPage`. O worker valida cada passo antes do seguinte:
  1. **`read`** (só GET). `global-classes?context=preview|frontend`, `global-classes/styles?ids=…&context=…` (IDs validados por regex antes de formar o caminho) e `variables/list`. Devolve a raiz do documento, labels e digests SHA-256 canônicos de cada recurso preexistente. O worker recusa mais de 64 classes por contexto ou 128 variáveis preexistentes (orçamento da resposta), confere o headroom dos limites nativos e **prevê os labels efetivos** a partir dos labels existentes.
  2. **`process`**. Confere documento limpo e raiz idêntica e chama `addRequest('process_global_styles', …, true)` com `import_mode: 'keep_create'` **fixo no código** e sem retry. Emite o mesmo evento nativo `elementor/global-styles/imported` e relê o estado. O worker exige:
     - preexistentes com o mesmo label, digest e ordem relativa nos dois contextos;
     - nenhum flatten;
     - IDs novos no formato nativo e sem overlap com preexistentes;
     - cada fonte mapeada a exatamente um recurso novo com o label efetivo previsto;
     - nenhum ID novo não atribuído;
     - definições novas válidas no parser de snapshot e iguais às do bundle, com refs de variável apontando às variáveis novas;
     - `content` devolvido igual à árvore do bundle com refs `g-` remapeadas, conferido por `parseGlobalBundle` + `normalizeTree`.
  3. **`finalize`** (obrigatório quando há variáveis, gate `finalizeCache: true`; sem variáveis não faz PUT). A página relê e confere cada alvo. Depois faz `PUT /elementor/v1/variables/update {id, label efetivo, value idêntico, type}` **somente** para IDs que o worker atestou como novos desta operação; IDs preexistentes são recusados na própria página. Um erro 401/403/`rest_forbidden` vira `permission` e aborta sem import. O worker revalida a preservação e as definições.
  4. **`import`**. Confere documento limpo, raiz idêntica e o hook `regenerate-local-style-ids`. Chama `$e.run('document/elements/import', {container: raiz, at: fim, clone: true, edit: false})` com IDs de estilo locais renovados. O worker confere filhos da raiz, a raiz devolvida, árvore idêntica com refs novas, IDs de elemento novos e estilos remapeados.

Sucesso devolve `rootId`, IDs de elementos e estilos, `classMap`, `variableMap`, o manifesto (só recursos novos: `{id, label efetivo, sourceId}` e contagem de não atribuídos), `cache: finalized|no-variables` e `notes` (watermark e `updated_at` alterados, cache CSS do site limpo e **`document-unsaved` obrigatória**). Em falha de finalização, `finalizedVariableIds` lista somente o prefixo confirmado de IDs novos deste manifesto (máximo 10); ausente quando o resultado é desconhecido. PUTs tentados sem confirmação não são tratados como finalizados. Não há HTML, CSS, conteúdo ou segredos na resposta.

## Segurança e estados

- O remetente precisa ser exatamente esta extensão, `tab`, `frameId 0` e `documentId`, com origem de laboratório. A URL tem a forma exata `/wp-admin/post.php?post=N&action=elementor`, sem extras nem fragmento. As páginas 5/25/32 são protegidas. Mensagens são limitadas antes do schema (88 KiB, 5000 valores, profundidade 50) e o protocolo é `strictObject`. Não existe campo de modo, comando, caminho, URL ou código.
- A função MAIN não lê cookie, nonce, `elementorCommon.config`, storage ou DOM, e não usa `fetch`/XHR crus; há um teste estático para isso. Ela usa somente `wp.apiFetch` e `elementorCommon.ajax.addRequest`, os helpers de sessão da própria página. Não chama save, autosave ou publicação, não escreve `_elementor_data` ou SQL e não executa texto, URL ou callback recebidos.
- Uma operação por **alvo origem+postId** e `requestId`, compartilhada entre abas e recargas no mesmo worker. Os aliases locais 127.0.0.1/localhost são normalizados para o mesmo alvo (o import continua permitido somente em 127.0.0.1/B135). A reivindicação de `pending` é síncrona, então um duplo clique concorrente recebe `busy`. Uma repetição com o mesmo conteúdo devolve o resultado lembrado (`replayed`); com conteúdo diferente é `rejected`. O ledger fica em memória: 32 por alvo e 64 alvos, sem descartar pendentes ou incertos.
- Falhas antes da primeira escrita (dirty, raiz alterada, local, capacidade, limites, origem, quota) **não** deixam o alvo incerto; a captura já reivindicada exige recaptura para novo pedido. Qualquer falha depois de o AJAX começar (timeout, erro, flatten, readback divergente, preexistente alterado, permissão no PUT, navegação, import) deixa o alvo `uncertain`, inclusive após recarregar a aba ou abrir outra aba no mesmo worker. Não existe comando de desbloqueio neste piloto. Quando houve readback, a falha devolve o manifesto. Não há retry, rollback, delete nem limpeza de globals novos.

## Limites conhecidos — o que NÃO está provado

- **Nada real foi executado.** Não estão provados o formato real das respostas, a previsão de labels contra o servidor, a ordem do preview depois do `keep_create`, o evento nativo atualizando os stores, a invalidação do kit CSS e o render no frontend. A única evidência nativa do PUT same-value é a prova anterior da coordenação, com chamada manual e não por este código.
- Os fakes emulam o `keep_create` de forma simplificada e independente. Rotas e formatos seguem a leitura da fonte acima, não capturas reais.
- **Hibernação/reinício do worker apaga o ledger e os estados `pending`/`uncertain`.** Sem recaptura o import responde `source`, mas uma recaptura pode reabrir a tentativa: o bloqueio entre hibernações ainda não existe. A guarda durável com reconciliação explícita continua **PENDENTE** e é gate obrigatório antes de conectar a UI; a trava em memória não satisfaz esse requisito.
- **A página pode forjar tudo**: globals, respostas, digests, o evento e capacidades. A validação do worker detecta inconsistências, não prova autenticidade, provider, versão, licença ou autorização. As capacidades WordPress reais continuam sendo a autorização.
- O PUT same-value **limpa o cache CSS do site B inteiro** (`files_manager->clear_cache()`), muda `updated_at`/watermark e exige `manage_options`. Por isso continua como gate da coordenação antes de produção. Por causa da falha nativa de frontend sem invalidação, `finalizeCache:false` com variáveis agora é recusado antes de criar qualquer global.
- O autosave nativo do Elementor pode gravar a revisão de autosave do documento sujo depois do import. Este código não chama save; salvar/publicar continua sendo ação explícita do usuário. Globals são persistidos antes da árvore: fechar sem salvar pode deixar recursos órfãos. O manifesto deve servir à reconciliação do operador, sem limpeza automática.
- Fail-closed esperado no real: na versão Free, `variables/list` oculta variáveis de tamanho que o builder considera nos labels, o que dá divergência de label e `readback`. Variáveis apagadas contam nos labels e no limite, como na 4.4.2. Um `content`, classe ou variável normalizado de forma diferente pelo servidor dá `readback` incerto, não sucesso.
- A verificação de quota usa os limites nativos (1000). Com os tetos do piloto (64/128 preexistentes e 10 novos), ela é defesa redundante.
- O conteúdo de classes novas é comparado no contexto frontend. No preview, só a pertença (nenhum ID novo fora do manifesto).

## Verificação executada nesta frente

Node 24.11.1 e pnpm 12.25.1 pinado (`wm-integration-fase-1/.local/tools/pnpm-12.25.1`). O `install --frozen-lockfile --ignore-scripts` não alterou o lockfile (md5 igual antes e depois).

```sh
node <pnpm.mjs> run prepare:wxt
node <pnpm.mjs> exec vitest run src/globals/service.test.ts src/globals/import-page.test.ts   # 35 aprovados
node <pnpm.mjs> run typecheck                                                                  # exit 0
node <pnpm.mjs> test                                                                           # 31 arquivos, 761 aprovados, 2 ignorados (opcionais preexistentes)
```

A suíte completa acima foi executada em `85bb430`, **antes** das correções finais; não foi repetida após elas. Após concluir o patch parcial Claude com Codex (limite Claude de cinco horas esgotado, exceção vigente), foram executados novamente os dois arquivos focados: **40 aprovados**, e typecheck **exit 0**. Nenhuma chamada real a WordPress/Docker/REST foi feita nesta retomada.

Invariantes cobertas:

- remetente e protocolo;
- origem própria, alteração e hibernação;
- replay, busy entre abas/recargas do mesmo alvo, conteúdo divergente e captura consumida;
- dirty ou raiz alterada antes da escrita; recaptura manual exigida depois da reivindicação;
- IDs novos e labels `DUP_…`;
- refs remapeadas e preservação dos preexistentes;
- PUT só na variável nova e com o mesmo valor;
- `cache-gate` sem qualquer MAIN/escrita quando há variáveis e falta gate; sem variáveis passa com gate true/false, sem PUT;
- nota obrigatória `document-unsaved`, B135 como fonte GET-only e IDs confirmados da finalização parcial;
- `permission`, erro parcial, timeout, flatten, conteúdo sem remapeamento, preexistente alterado, reuso por label e ID não atribuído, todos incertos e com manifesto quando houve readback;
- navegação no import;
- teto de preexistentes;
- autocontenção e superfície fixa da função MAIN (execução a partir do texto e varredura de tokens proibidos).

Mutation probes não foram executados: a permissão da sessão negou o comando.
