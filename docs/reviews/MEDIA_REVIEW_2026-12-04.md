# Revisão independente — transporte de imagem F1

Data: 2026-12-04. Frente QA, somente leitura do produto. Commit fixo revisado: `eabd04824444572abb49a3e15d602993831cfbab` (`feat/poc-extension`). Base desta frente: `ed4b091`. O relatório não certifica integração nem execução no navegador.

## Escopo e método

Leitura por `git show eabd048:<arquivo>` de `apps/extension/src/media/{page-functions,service,client,protocol,packet,sender,feature,MediaPanel,png,url}.ts` (painel em `.tsx`), testes de pacote presentes, entrypoints de background/content/bridge e ligação com o painel. Confronto com o adaptador Atomic existente. Não foram lidos arquivos móveis da frente para atribuir resultados ao commit fixo.

Consulta somente leitura de fontes públicas do WordPress instalado: `wp-includes/js/{wp-util,media-models}.js`, `wp-includes/js/plupload/wp-plupload.js` e `wp-includes/script-loader.php`. Nenhuma leitura de configuração privada, banco, nonce, cookie ou senha. Nenhum upload, publicação, alteração no WordPress, acesso às abas do usuário, instalação, push ou merge.

O experimento estava desligado por `MEDIA_TRANSPORT_ENABLED=false`, tanto no despacho do background quanto na ligação da UI. Os achados abaixo são condições antes da ativação, não incidentes observados no navegador.

## Achados no commit eabd048

### M01 — P2: teto de documentos bloqueia a recuperação por reload

`apps/extension/src/media/service.ts:49–50` conserva estados por `tabId:documentId`, com teto de 16 e sem remoção. Até pedidos de leitura sem pacote (`prepare` → `expired`) criam entradas. Após 16 documentos/reloads aceitos durante a vida do worker, o 17º recebe `busy` antes de executar; novas recargas continuam bloqueadas até reiniciar o worker. Preservar estados pendentes/incertos e idempotência, mas permitir limpeza/expulsão segura de estados descartáveis ou evitar registrar leituras sem estado.

Prova local: código integral do service obtido do commit e transformado apenas para executar TypeScript; imports de sender/protocolo substituídos por limites de teste, sem executar MAIN. Dezessete pedidos prepare em documentIds distintos retornaram 16 vezes `expired` e depois `busy`. A lógica de armazenamento examinada permaneceu intacta. Não é prova de browser/worker real.

### M02 — P2: resposta de sucesso incompleta é aceita como transporte conferido

`apps/extension/src/media/protocol.ts:12–14` usa uma única variante de sucesso: `target`, `rootId`, `attachmentId` e `url` são opcionais para qualquer ação. `client.ts:15` só compara o tipo da ação. Assim `{ok:true,type:'insert',meta}` passa e a UI anuncia sucesso com raiz/mídia ausentes. O worker honesto atual monta a resposta completa, mas a validação da fronteira não recusa uma resposta corrompida/incompleta. Exigir discriminantes por ação e campos obrigatórios, além de formatos/limites coerentes para IDs e origens.

Prova local com schema e cliente reais do commit: `schemaAccepted=true`, `clientAccepted=true`, `hasRoot=false`, `hasAttachment=false`. Somente transporte e geração de IDs foram substituídos. Nenhuma escrita de site ocorreu.

### M03 — P2: endpoint nativo de metadados não é conferido

`apps/extension/src/media/page-functions.ts:21,46–47` chama `Attachment.fetch/save` sem conferir o destino efetivo. No WordPress instalado, `media-models.js:1536` associa `media.ajax` a `wp.ajax.send`; `wp-util.js:97` usa `wp.ajax.settings.url`. A configuração padrão vem de `script-loader.php:1072–1081`, como `/wp-admin/admin-ajax.php`. O upload de bytes já fixa `async-upload.php`, mas metadados/alt ainda dependem do valor global. Antes dessas chamadas, conferir internamente o endpoint nativo da origem atual, sem retornar configuração ou credenciais. A checagem não torna globals da página confiáveis nem prova uma API pública estável.

## Correções anteriores verificadas na leitura

- Link de imagem: somente a forma neutra exata é descartada; links reais e settings desconhecidos são recusados em `packet.ts:26–27`.
- Limite 32: resultados de inserção não são expulsos para aceitar novos IDs; a operação seguinte é recusada, preservando repetição conhecida (`service.ts:52–53,94`).
- Destino removido: o uploader agora recebe e verifica o contêiner específico antes de iniciar o envio (`page-functions.ts:36`).
- Upload: URL explicitamente local em `page-functions.ts:42`; início pelo callback nativo `init/postinit`, ainda sem prova de execução desta QA.

## Observações sem achado novo

PNG limita bytes, dimensões, quantidade/estrutura/CRC dos chunks, RGB/RGBA8, expansão zlib e filtros de scanline; valida um snapshot próprio antes do primeiro await. URL exige origem/upload/path exatos. Fetch usa `credentials:omit`, `redirect:error` e teto do stream. Worker confere bytes/hash/dimensões de destino e ID local antes da importação. Respostas de attachment usam lista estreita, sem `toJSON()`/nonces. Posts de mídia são próprios e distintos do piloto nativo anterior. Não foi demonstrada vulnerabilidade concreta adicional em PNG/URL nesta revisão estática.

## Verificação e limites

Duas sondagens Node isoladas passaram ao reproduzir M01/M02 contra o commit fixo. Foram sondagens dirigidas com dependências de fronteira substituídas; não equivalem a suíte Vitest nem integração. Esta frente não executou testes versionados, typecheck, build, browser ou jornada de upload. As contagens de outras frentes não são atribuídas a esta QA.

Antes de ativar, faltam revisão do próximo commit/diff com as correções e prova real do fluxo: origem própria → PNG validado → upload nativo → ID local → import/readback → undo/redo → salvar/reabrir → frontend anônimo sem extensão/origem A. Timeout deve manter incerteza; não pressupor rollback nem excluir attachment automaticamente. Nenhuma aprovação de F2, Pro oficial ou MVP completo decorre desta revisão.

## Reavaliação de correções

Pendente de novo commit fixo fornecido pela coordenação. Os achados M01–M03 permanecem abertos neste relatório até essa comparação.
