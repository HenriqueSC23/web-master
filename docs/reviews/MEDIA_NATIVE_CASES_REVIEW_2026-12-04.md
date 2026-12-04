# Preflight QA — destino contêiner e falha HTTP de upload (mídia F1)

Data: 2026-12-04. Frente QA Claude, somente leitura do produto. Base lida: `904aa3e` (`codex/poc-media-cases-qa`), gate `MEDIA_TRANSPORT_ENABLED=true`. Ainda **não há commit de implementação** de `codex/poc-media-native-cases`; isto é preflight, não revisão final nem homologação. Nenhum Docker, browser, WordPress, upload, teste versionado ou arquivo privado foi executado/lido.

Fontes: `apps/extension/src/media/{service,page-functions,protocol,client}.ts`, `MediaPanel.tsx`, testes de mídia, `src/native/page-functions.ts` (`inspectTargetInPage`/`insertTreeInPage`), `scripts/media-smoke.mjs` (grep), MEDIA.md, PROJECT_STATUS e revisão anterior. Comportamento do WordPress: `wp-includes/js/plupload/wp-plupload.js` do repositório público WordPress/WordPress `master` — **não é o arquivo instalado 7.1.5**; a coordenação deve confirmar no lab.

## Resumo

Os invariantes atuais cobrem bem início/não início do upload e bloqueio após incerteza. Para contêiner, o service confere só os filhos diretos do destino e a unicidade global de IDs/estilos; irmãos do contêiner, outras raízes e o próprio contêiner não são comparados depois do import. Para HTTP 5xx, o WordPress nativo pode repetir e até **apagar** o attachment, fora do controle da extensão. Um 500 sintético na fase Request não exercita esse caminho.

## Achados priorizados

### Q01 — P2: readback de contêiner não prova preservação de irmãos/outras raízes

`service.ts:189,194` exige `before.length===childCount`, prefixo preservado, `+1` no fim e IDs/estilos novos únicos. Com `target.kind==='container'`, `before/after` são filhos do contêiner (`native/page-functions.ts:180–186`). Nenhum `after` do documento inteiro é lido. Uma mudança em raízes, irmãos ou settings/styles do contêiner passaria pelo readback. Hoje isso é hipotético, sem incidente observado.

Recomendação: na jornada, comparar o JSON normalizado do documento antes/depois. A única diferença aceita é um filho novo no fim do contêiner alvo. Undo deve restaurar a igualdade exata; redo deve ficar igual módulo IDs locais da subárvore nova, como em MEDIA.md. Uma melhoria de código (hash do documento fora da subárvore no MAIN) fica para depois, sem bloquear a jornada.

### Q02 — P2: HTTP 5xx tem retry e limpeza nativos que o relatório precisa distinguir

Na fonte pública, `error()` do wp-plupload repete apenas se a imagem receber status 500–599 **e** a resposta trouxer `X-WP-Upload-Attachment-ID`. Cada tentativa faz POST de `media-create-image-subsizes` a `ajaxurl` com nonce. Depois de mais de quatro tentativas, envia `_wp_upload_failed_cleanup:true`, que remove o attachment, e então reporta erro. Se o retry der certo, `fileUploaded → success` chama o nosso `success`, e o fluxo pode **concluir com sucesso**. Um 403 não tem retry.

Consequências:
- Um 500 sintético na fase Request não chega ao servidor e não traz header, logo não há retry. É o caso "falha sem upload no servidor".
- Um 500 com retry nativo exige a fase **Response**, depois de o servidor criar o attachment, preservando o header real. É outro caso: o resultado pode ser sucesso, `uncertain` por timeout de 20 s (`page-functions.ts:285`) com retries ainda correndo após `destroy()`, ou attachment apagado pelo cleanup nativo.
- O comentário em `page-functions.ts:248` já reconhece o retry, mas não o cleanup. MEDIA.md deve dizer que, nesse caso, a falta da mídia vem do WordPress, não de um rollback da extensão.

**Correção após confirmação da coordenação (fonte instalada WordPress 7.1.5, PHP 8.3.37, Elementor 4.4.2; leitura da coordenação, não probe desta QA):** `wp-plupload.js:122–198` (`tryAgain`) lê `x-wp-upload-attachment-id`; as linhas 147/170 usam `ajaxurl`; a linha 155 define o flag de cleanup; `error()` em 211–218 seleciona imagem com status 500..599; 221–223 chamam `file.attachment.destroy()` nativo no erro. Recontagem: o contador vai de undefined→1 e segue até 4 inclusive→5, logo são **até cinco** POSTs `media-create-image-subsizes` (não quatro) antes do cleanup em `>4`. Este lote não experimenta retry/cleanup; o caso induzido é 403 sem header.

### Q03 — P3: retry nativo usa `window.ajaxurl`, não `wp.ajax.settings.url`

É uma proposta de checagem estática; nenhum incidente de exfiltração foi observado. M03 conferiu `wp.ajax.settings.url` (`page-functions.ts:264,276`). O retry nativo usa a global `ajaxurl` e leva o nonce. Sugestão barata: antes de `started=true`, recusar quando `new URL(w.ajaxurl, href).href` não for o admin-ajax da origem. O impacto é limitado, porque os globals da página nunca foram fronteira confiável.

### Q04 — P3: lacunas de teste unitário (não bloqueiam a prova real)

- O service não tem caminho feliz com `target.kind:'container'`. Hoje só há recusa de alvo obsoleto (`service.test.ts:85`).
- A fake do MAIN não aciona o callback nativo `error` depois de `started`. O modo `throw` cobre só `addFile` síncrono. Falta testar que esse caminho dá `uncertain`, `started:true`, sem `attachmentId`, sem `save/fetch` e com `stop/destroy`.
- Falta um caso de readback depois do import (`insertTreeInPage` ok, IDs divergentes): `readback` com `attachmentId`, documento incerto e sem nova escrita.

### Q05 — P3: seleção precisa sobreviver ao upload

`targetMatches` volta a exigir `selection==='container'` no mesmo alvo depois do upload (`service.ts:185–186`). Se o Elementor ou o usuário mudar a seleção durante o upload, o resultado é `readback` com órfã conhecida. Esse comportamento é correto, mas o harness não deve clicar no navigator/canvas entre "Transportar" e a resposta.

## Matriz de resultados esperados

| Caso | Indução | Resposta MAIN → service → UI | Servidor | Árvore | Estado |
| --- | --- | --- | --- | --- | --- |
| `started:false` | pré-condição falha antes de `addFile` (fila ocupada, alvo removido, init ausente/20 s) | `upload`/`target`/`busy` → `upload`/`busy` | 0 requisições async-upload | inalterada | não incerto; novo prepare permitido; mesmo requestId consumido |
| `started:true` incerto, sem servidor | Fetch **Request** stage, `fulfillRequest` 403 ou 500 sem header | `uncertain`, sem attachmentId → UI "Resultado incerto" | 1 requisição interceptada; 0 `media-create-image-subsizes`; contagem de attachments igual | inalterada | service+client bloqueados até reload; nenhuma segunda requisição |
| HTTP 500 com retry nativo | Fetch **Response** stage, status 500 e header real | sucesso conferido, ou `uncertain`/`readback`, ou erro após cleanup | attachment criado; até 4 POSTs de subsizes e possível cleanup | só com sucesso conferido | registrar qual ramo ocorreu; não forçar |
| Upload ok, readback falho | p.ex. mudar seleção/alvo durante o upload, ou interceptar GET do PNG no **target do service worker** | `readback` com attachmentId | attachment criado, ID exibido | inalterada (antes do import) ou inserida (falha pós-import) | bloqueado; sem exclusão automática |
| Órfã | qualquer linha acima com attachment e sem raiz salva | — | conciliar por listagem somente leitura antes/depois | — | registrar ID como órfã própria, como B112/B113/A57 |

O 403 e o 500 na fase Request devem dar o mesmo resultado. Basta um deles por navegador se o tempo for curto; recomendo o 500, porque é a fronteira mais próxima do ramo com retry.

## Probes concretos para a coordenação

1. Aplicar `Fetch.enable` só na sessão da aba de destino, com `patterns:[{urlPattern:'*/wp-admin/async-upload.php*', requestStage:'Request'}]`. Não interceptar `admin-ajax.php`. Registrar o número de pausas (=1), os `Network.requestWillBeSent` para async-upload (=1) e para admin-ajax com subsizes (=0). Desabilitar o Fetch depois.
2. Antes e depois, listar attachments do destino em modo somente leitura (o harness já usa `reconcile`) e conferir que a contagem não mudou na fase Request.
3. Depois da falha, um segundo clique em Transportar e um prepare devem retornar `uncertain` sem nova requisição. Depois de reload, a UI permite nova captura; o reload não desfaz nada.
4. Contêiner: rodar um alvo **vazio** e um alvo **com filhos e irmãos**. Fazer diff do documento inteiro (Q01), duplo clique único, undo (igualdade exata), redo (igualdade módulo IDs), salvar/reabrir e frontend anônimo sem extensão/origem. Um navegador por sentido basta se o recorte for declarado. Não repetir as quatro jornadas raiz já provadas.
5. O caso de retry nativo é opcional e separado. Se for executado, usar a fase Response, registrar o ramo ocorrido e preservar a órfã. Não fazer exclusão manual.

## Jornadas anteriores — não repetir sem necessidade

As quatro jornadas (Chrome/Edge × A→B/B→A, alvo documento) já cobrem bytes/SHA, ID local, alt/dimensões, duplo clique, undo/redo (B→A), save/reabertura e frontend independente. Repetir só se a build mudar. Nesse caso, comparar a build arquivo por arquivo e rodar uma jornada raiz de regressão por navegador. O que falta é exatamente contêiner (vazio e com irmãos) e falha HTTP, mais undo/redo do contêiner.

## Limitações

Leitura estática do commit fixo e de uma fonte pública fora da versão instalada. Sem execução de testes, probes, Docker ou browser. Os achados são riscos e recomendações, não incidentes observados. O comportamento real do `wp-plupload.js` 7.1.5 e do Elementor 4.4.2 em contêiner precisa da prova do navegador. Escopo F1 PNG ≤64 KiB/512×512, apenas A52/B111; A9/B59/B25/fontes protegidos não foram tocados.

## Revisão intermediária do harness (cópia fixa, sem commit)

Arquivo revisado: cópia `.local/media-cases-review-1/media-native-cases.mjs` (não versionada), SHA-256 `61286b75e210ec8a74131954b6dd3e3af364acdca0d7e6ab147886ac894d46a2`, 33520 bytes, 277 linhas, conferido contra `snapshot.json`. Dependências lidas na base `904aa3e` (`cdp-lab.mjs`, `MediaPanel.tsx`). O arquivo móvel original não foi lido. Não houve execução de WordPress, browser ou Docker. Probe offline sem rede: o guard `markerAllows` aceita um snapshot novo, recusa os históricos, uma página extra e a troca B111→B59; o seletor sintético `btn('__L__').replace(...)` gera a expressão esperada. É JavaScript/Node puro (ESM), sem Ruby nem runtime novo.

### Objetivos atendidos na leitura

- **Documento inteiro:** raízes preexistentes iguais ao baseline, lista de raízes igual, `shell` do contêiner igual e exatamente um filho novo. Undo volta à igualdade literal do documento inteiro; redo e reabertura são comparados de novo. Isso fecha Q01 para o caso executado.
- **Setup nativo declarado:** `$e.run` via Runtime.evaluate antes de abrir o painel, salvo pelo botão nativo e reaberto (histórico zerado), registrado em `declaredNativeSetup`. Não mistura com a ação da extensão.
- **Seleção real:** clique no navigator, `NATIVE_SELECTION` por ID e texto do prepare contendo `contêiner <id>.`.
- **Sucesso:** cliques reais via `Input.dispatchMouseEvent`. Readback confere alt, 32×32, bytes iguais ao SHA de origem e URL local; depois exatamente um attachment e um arquivo novos, save/reabertura e frontend anônimo.
- **403:** fase Request, apenas URL e método inspecionados; postData/headers não são lidos nem gravados. Um fulfill; pedidos extras exatos são bloqueados. Também conferidos: nenhum attachment/arquivo novo, `_elementor_data`/`post_modified_gmt` iguais, editor não sujo, repetição real/sintética/novo prepare sem nova requisição.

### Achados

- **H01 — P2: interceptação falha aberta se a URL variar.** `Fetch.enable` usa `urlPattern` igual à URL exata, sem curinga (`:224`); o contador de rede também usa igualdade (`:214`). Na configuração instalada o plupload envia multipart sem query, então hoje casa. Se aparecer qualquer query/variação, o POST não é pausado e **chega ao servidor**, criando attachment real; só a conciliação final perceberia. Correção: usar o padrão `*/wp-admin/async-upload.php*`, manter fulfill só para POST com `url===uploadUrl` e `failRequest` para o resto (a lógica de `:221` já faz isso), e contar `requestWillBeSent` por prefixo.
- **H02 — P3: a contagem de 1 requisição é frouxa.** `noFurtherUploadRequests` aceita `net.requests<=1` (`:248`). Exigir `net.requests===1` e `net.responses` igual a `[403]`, coerente com `paused===1`.
- **H03 — P3: "sem autosave" é inferido.** Editor não sujo e post/meta iguais cobrem o post principal, mas não revisões/autosave. Sugestão: listar em leitura `--post_type=revision --post_parent=<post>` antes e depois (IDs apenas).
- **H04 — P3: requisições admin-ajax não são observadas.** Para registrar que não houve retry/cleanup/save-attachment, contar POSTs a `admin-ajax.php` só por URL e método durante a janela, como finding: heartbeat/Elementor podem gerar ruído, então não deve virar check.
- **H05 — P3: aninhamento no frontend é só finding.** `insideContainer`/`rootInsideContainer` (`:115`) provam o ponto central do caso contêiner no site público; promover para checks.
- **H06 — P3: o perfil temporário persiste.** `test-results/.../profile` é ignorado pelo Git (`.gitignore:15`), mas continua em disco com a sessão WordPress local depois do `close()`. Apagar ao final (com conferência de caminho) ou registrar a retenção.
- **H07 — informativo:** clique sintético em botão `disabled` não dispara listeners, então `syntheticClicksIgnored` prova pouco quando o botão já está desativado. O valor de `transportDisabledAfterFailure` já é gravado; interpretar em conjunto.
- **H08 — informativo, recorte:** o contêiner de setup é vazio, então não exercita a preservação de filhos preexistentes dentro do alvo (prefixo). Não é bug; declarar como limite, sem adicionar caso nesta unidade. O setup salvo persiste em B111 mesmo se a jornada falhar depois; o ID fica em `report.data.setupContainerId` para conciliação.

Pela leitura, o resultado esperado do 403 é `Recusado: Resultado incerto…` sem ID de mídia: o upload começou (`started:true`), o 403 não é 5xx e o `error` nativo chama o nosso `fail`. O harness aceita `uncertain` ou `upload` e registra qual ocorreu como finding. Isso está correto.

Status: revisão intermediária de uma cópia não comitada. Não aprova o módulo. A revisão final exige o commit fixo e os relatórios reais das execuções.

## Revisão final intermediária — commit fixo `2b68e9a`

Lido somente por `git show` de `2b68e9a` (`codex/poc-media-native-cases`, sobre `971ffc9`, base `904aa3e`): harness, `MEDIA_NATIVE_CASES.md` e evidência. Runtime `src/media/*` sem diff em relação a `904aa3e`. Não executei WordPress, Docker nem browser; os resultados das execuções são do implementador/coordenação, não confirmados por esta QA. Probe offline (modelo do glob e da classificação, não CDP): a URL exata com POST recebe 403; query, barra final, outra origem e GET são pausados, bloqueados e reprovam o check; admin-ajax não é interceptado.

### H01–H08 no código fixo

| Item | Situação |
| --- | --- |
| H01 | **Resolvido.** `*/wp-admin/async-upload.php*` na fase Request. Só o POST com a URL exata recebe 403; qualquer variação recebe `failRequest` e conta como `unexpected`. Os eventos guardam só `variant`/método, sem URL completa nem postData/headers. |
| H02 | **Resolvido.** `paused===1`, `fulfilled403===1`, extras/inesperadas 0, `requestWillBeSent===1` e respostas `[403]`, conferidos após a falha e de novo após as repetições. |
| H03 | **Resolvido no escopo 403.** IDs de `revision` (`inherit`, que inclui autosave) do post de destino antes e depois; check só no caso 403, apenas registrados nos casos com save. |
| H04 | **Resolvido como finding.** Contagem de POSTs `admin-ajax.php` só por path/método, declarada como ruído possível. |
| H05 | **Resolvido no código.** Check por raiz (`7ac891c`/B125 e `df3bfb5`/B130): imagem, contêiner e raiz únicos, imagem ⊂ raiz ⊂ contêiner. Prova apenas na execução verify `…2861545`, que **sobrepôs** a duplicata (abaixo). |
| H06 | Declaração honesta de retenção privada local. A decisão de apagar fica com a coordenação. |
| H07 | Declaração honesta: só o Preparar habilitado exercita `isTrusted`. |
| H08 | Coberto pela execução Edge `…2387531` (pre=1). Literal no JSON em memória após inserir e no redo; undo com igualdade literal do documento inteiro. **Na reabertura a comparação é semântica** (IDs normalizados e `custom_css:null`), não literal. O texto "literalmente igual após … reabrir" exagera; corrigir para "semanticamente igual (persistido × persistido)". |

### Incidente operacional e proveniência

A coordenação informou a causa: o monitor tratou um `result` intermediário vazio como fim do CLI e retomou a sessão com o CLI anterior ainda vivo. Por um breve período, dois workers Claude atuaram com o mesmo UUID/worktree; o PID antigo 32356 foi encerrado e o 27272 seguiu. As execuções `http-403-chrome-ab-1796382855905` e `http-403-edge-ab-1796382961745` vieram desse worker duplicado, **não de agente externo**. O texto "Não sei quem os iniciou" deve ser atualizado com essa proveniência, mantendo-as fora da prova.

As execuções próprias da rodada de revisão (`…2861545` verify, `…2946144` Chrome 403, `…3042319` Edge 403) se sobrepuseram às duplicatas no mesmo B111. Todas registram zero mídia/arquivo/save, mas **não são isoladas**. A coordenação já decidiu não usá-las como base da prova final e roda agora só 403 Chrome + 403 Edge em série.

**Lacuna (P2):** o check H05 de aninhamento para os dois filhos só existe na verify sobreposta, e a nova rodada serial não inclui verify. Recomendo uma verify somente leitura serial, dentro da mesma unidade e sem upload/setup; ou declarar H05 como provado apenas em execução não isolada.

### Auditoria de contagem (evidência: 7 iniciais + 5 extras = 12)

Os números do `audit` conferem com o campo `ok` bruto: inicial 3 true/4 false; revisão própria 3 true; duplicatas 2 true. Valores `url` (string) dentro de `checks` nas execuções 2–4 são truthy e não são checks booleanos; recomendo movê-los para `data`.

| Classe | Execuções |
| --- | --- |
| `ok` literal completo | `…2387531` contêiner Edge (36/36, B130); `…2192457` 403 Chrome com padrão **exato, pré-H01** (16 checks) |
| `ok` literal somente leitura | `…2115540` verify Chrome (rodada inicial, aninhamento ainda finding) |
| `ok` literal, porém sobreposto | `…2861545` verify, `…2946144` 403 Chrome, `…3042319` 403 Edge |
| Tentativa que parou | `…1781186` (LAB_TAB; deixou o setup `d26285b` salvo), `…1901974` (REOPEN_MISMATCH; B125 salva), `…2036763` (verify), `…2303442` (HISTORY_DIVERGENCE; **B129 órfã**) |
| Fora da prova | `…2855905`, `…2961745` (worker duplicado) |

**Contêiner Chrome é comprovação composta, sem execução `ok` completa:** a inserção, o histórico e o save vêm de `…1901974` (`ok=false`, `reopenedContainerChild=false`); a reabertura e o frontend vêm de verifies posteriores. A tabela do Caso 1 deve rotular a linha Chrome como composta. Nenhum check foi afrouxado para isso; a falha foi corrigida no harness (comparação persistido × persistido).

### Outros achados

- **P3:** a evidência não grava o SHA do harness por execução. As execuções 1–7 usaram versões intermediárias não comitadas, e não dá para vincular cada relatório ao `2b68e9a`. Gravar `harnessSha256` nas novas execuções seriais.
- **P3:** a numeração do documento (1–10 próprias) difere da ordem da evidência (12 itens). Por exemplo, "9 Chrome/10 Edge" no documento correspondem às posições 10/12 da evidência. Citar pelos IDs.
- O `--review-ready` aceita `ready` ausente (`review.ready!==false`). É mais frouxo que o `lab-ready` (`ready===true`); sugiro exigir `true` no próximo marcador.

### Status

Intermediário. H01–H05 estão resolvidos no código fixo; H06/H07 têm declarações honestas; H08 está coberto, com ressalva de redação. Faltam o commit/tag final e a evidência das novas execuções 403 Chrome/Edge seriais, e a decisão sobre uma verify serial (H05). Não aprova o módulo, nem F1, main ou deploy.

## Revisão final — commit fixo `eb48278`

Lido por `git show` de `eb48278` (sobre `49e9466`/`2b68e9a`/`971ffc9`, base `904aa3e`). Delta `2b68e9a..eb48278`: harness (+7/−4 linhas), `MEDIA_NATIVE_CASES.md` e evidência. Sem diff em `apps/extension/src`, `packages`, `package.json`, `pnpm-lock.yaml` nem `wxt.config.ts` desde `904aa3e`. Esta QA **não executou** WordPress, Docker, browser nem suítes; as execuções são do implementador sob a coordenação. Verificação própria: leitura do delta e auditoria offline da evidência JSON (contagens, tipos, SHA do blob do harness por commit, igualdade das reconciliações antes/depois).

### Delta do harness

- `reviewAllows` exige `ready===true`, snapshot novo distinto do `lab-ready` e dos históricos, e páginas exatas 52/111. Resolve o P3 do marcador.
- `booleanChecks()` passa a exigir checks booleanos no `ok` final de verify/contêiner. Na evidência, os 15 relatórios têm apenas checks booleanos; as URLs foram para `data`/`nonBooleanFieldsMovedFromRawChecks`. Por isso as contagens de checks das execuções iniciais caíram em 1 (ex.: `…1901974` 30→29), sem afrouxar nenhum check.
- `harnessSha256` é medido a partir dos bytes do script no início da execução.

### Identidade do harness (SHA-256 do blob por commit, calculado por esta QA)

| Commit | SHA do `media-native-cases.mjs` |
| --- | --- |
| `2b68e9a` = `49e9466` | `40ab67e7f6830925636192e9fa23cb9f522f8a57e173a8e900b14e9c245f3560` |
| `eb48278` | `c31f66f4b2ee4eed95f317342f31a36e50a21b657a739f785188d11d5e9c877f` |

- A verify isolada `…3789571` registra `c31f66f4…` **medido na execução**, igual ao blob de `eb48278`.
- As HTTP seriais `…3424307`/`…3514876` registram `40ab67e7…` como **derivado depois da execução** (blob de `2b68e9a`, worktree conferido limpo antes). Está declarado corretamente como não medido.
- As execuções 1–12 não têm SHA; as versões intermediárias estão declaradas como indisponíveis.

### Prova final

| Execução | Checks | Conferido na evidência |
| --- | --- | --- |
| `http-403-chrome-ab-1796383424307` | 17/17 | `paused=1`, `fulfilled403=1`, extras/inesperadas 0, `requests=1`, `responses=[403]`, "Resultado incerto" sem ID, Transportar desabilitado e Preparar recusado. Reconciliação A e B antes = depois (IDs/arquivos próprios, `_elementor_data`, `post_modified`, revisões: A 9, B 15). |
| `http-403-edge-ab-1796383514876` | 17/17 | Mesmas contagens; reconciliação antes = depois. |
| `verify-container-chrome-ab-1796383789571` | **22/22** (não 23) | Filhos exatamente `[7ac891c, df3bfb5]`, cada um com sua mídia (B125/B130), readback exato e `frontendImageNestedInContainer_*` true para os dois (1 imagem, 1 contêiner, 1 raiz, imagem ⊂ raiz ⊂ contêiner), frontend anônimo sem extensão com origem A bloqueada, editor não sujo, sem attachment/arquivo/save/revisão nova, reconciliação antes = depois. **Fecha H05 em execução isolada.** |

O isolamento (zero browsers/harness antes, operador único) consta como declaração do implementador e da coordenação no campo `overlappedAnotherOperator:false`; esta QA não observou os processos.

### Auditoria de contagem

Literal da evidência: **15 relatórios, 11 `ok=true`, 4 `ok=false`, 0 incompletos**. Inicial 7 (3/4); revisão sobreposta 5 (5 true; `…2855905`/`…2961745` fora da prova e 3 só como histórico); final 3 (3 true). `finalProofSet` = as três execuções acima. O contêiner Chrome está rotulado como **prova composta** (`…1901974` com `ok=false` + verifies `…2115540`/`…3789571`), sem execução única `ok=true`. O contêiner Edge `…2387531` (36/36) é a única execução de inserção `ok=true` completa. A proveniência das duplicatas está registrada como retomada anterior da mesma sessão, não agente externo.

### Achado residual (P3, não bloqueante)

`MEDIA_NATIVE_CASES.md:29`, linha Edge do Caso 1, ainda diz que o irmão ficou "literalmente igual após inserir, desfazer, refazer e reabrir". Isso contradiz a correção correta do H08 na linha 65: literal no editor, semântica após reabrir. Correção mínima: trocar por "literalmente igual no editor após inserir, desfazer e refazer; semanticamente igual (persistido × persistido) após reabrir". A evidência e o check (`reopenedSiblingsUnchanged`, semântico) estão corretos; só o texto exagera.

### Síntese final

**Nenhum achado prioritário no escopo fixo `eb48278`; evidências com limites.** H01–H05 resolvidos, H05 agora em verify isolada; H06/H07 declarados honestamente; H08 coberto, com o ajuste textual P3 acima. Limites que permanecem: uma direção (A→B) por caso; contêiner Chrome só como prova composta; 5xx/retry/cleanup nativo, timeout real e falha durante metadados/import não induzidos; 403 é injeção no browser, não erro espontâneo do servidor; B129 é órfã preservada; perfis retidos localmente; apenas Free/PRO Elements 4.4.2, sem Pro oficial; acessibilidade não auditada por completo. Isto não homologa o módulo, não conclui T08/T11 em toda a matriz, não fecha a F1 nem autoriza main/deploy/novo módulo.

Nota da coordenação na integração: o ajuste editorial P3 do H08 foi aplicado na tabela de MEDIA_NATIVE_CASES.md: igualdade literal no editor; igualdade semântica após reabertura. A revisão acima preserva o estado do commit fixo examinado pela QA.
