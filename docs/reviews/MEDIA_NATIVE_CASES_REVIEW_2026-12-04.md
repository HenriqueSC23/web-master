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

### Q03 — P3: retry nativo usa `window.ajaxurl`, não `wp.ajax.settings.url`

M03 conferiu `wp.ajax.settings.url` (`page-functions.ts:264,276`). O retry nativo usa a global `ajaxurl` e leva o nonce. Sugestão barata: antes de `started=true`, recusar quando `new URL(w.ajaxurl, href).href` não for o admin-ajax da origem. O impacto é limitado, porque os globals da página nunca foram fronteira confiável.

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
