# Imagem PNG — checkpoint da PoC

Data: 2026-12-04. Este módulo da F1 está em andamento. O fluxo comercial, fontes, globals e outros formatos não fazem parte desta unidade.

## Entrega integrada

O commit `00f7a54` integra apenas validadores de bytes PNG e URLs de origem, provenientes de `27dffc8` na branch `codex/poc-media-validation`. Os validadores ainda não ativam captura/transporte de imagens no painel integrado.

São aceitos PNG RGB8/RGBA8, sem entrelaçamento, até 64 KiB e 512×512 pixels. A validação confere assinatura, chunks/ordem/CRC, descompressão zlib, tamanho decodificado e filtros de scanline. APNG, paleta, metadados de texto/EXIF/ICC e chunks desconhecidos são recusados. Os bytes são copiados antes de operações assíncronas. A URL deve apontar para PNG em uploads do próprio laboratório 127.0.0.1:8086/8087, sem credenciais, query, fragmento ou travessia. Isso não substitui a validação da resposta de rede pelo chamador.

Foram executados 114 testes específicos de PNG/URL. Na integração: 681 testes de pacotes aprovados, dois skips Windows de symlink; typecheck da extensão e build/gate aprovados. Os nove testes QA e quatro Python de backup são históricos, não repetidos neste lote. Dependências, lockfile, contratos e infraestrutura permanecem inalterados.

## Investigação nativa

Pesquisa somente leitura no código instalado/pinado Elementor 4.4.2 e WordPress 7.1.5: `e-image` referencia um attachment local pelo prop tipado `image-src`; o ID é exclusivo de cada site e não pode ser reaproveitado no destino. O alt vem dos metadados do attachment. O caminho de paste/import não demonstrou remapeamento de imagens Atomic; por isso foi preparado um experimento separado com upload nativo e remapeamento explícito.

O experimento usa `wp.Uploader` no contexto MAIN. Nonce/sessão permanecem sob controle do WordPress; não se retorna `attachment.toJSON()`, pois contém dados privilegiados. São devolvidos somente campos permitidos. Um pacote temporário no service worker transporta a captura entre as duas abas; isso não é clipboard de mídia nem biblioteca pessoal persistente.

Fontes locais verificadas: Elementor `modules/atomic-widgets/elements/atomic-image/atomic-image.php`, `prop-types/image-prop-type.php`, `image-src-prop-type.php`, `image-attachment-id-prop-type.php`, `props-resolver/transformers/image-transformer.php`, `has-atomic-base.php`; WordPress `wp-includes/js/plupload/wp-plupload.js` e `wp-admin/includes/ajax-actions.php`. São implementações internas destas versões, não APIs públicas estáveis.

## Prova real ainda incompleta

Páginas novas e próprias A52/B111, separadas dos testes manuais A9/B59. Fixture sintética PNG 32×32/1791 bytes, attachment A53 criado apenas na origem como preparação. Captura pelo painel experimental e preparação no destino passaram com cinco elementos. A primeira tentativa de upload não confirmou a conclusão no prazo, ficou incerta e não inseriu a árvore. Não foi comprovado transporte persistente, save/reabertura, undo/redo ou independência da imagem no destino.

A implementação experimental está salva no commit `eabd048` de `feat/poc-extension`, com transporte desativado no build padrão. A frente executou 472 testes de extensão, typecheck e build/gate; esses resultados não substituem a prova real de upload. A hipótese de inicialização do uploader recebeu ajuste ainda não executado no navegador. A consulta posterior não encontrou attachments vinculados a B111, o que não demonstra ausência de attachment órfão em toda a biblioteca. Não apresentar como versão homologada. Timeout não comprova cancelamento: verificar o attachment e o estado da operação antes de qualquer nova tentativa. Sem descarte automático de mídia, sem publicação automática e sem preload do attachment no destino por CLI.

Snapshot privado anterior: `20261204T033115073210Z`, quatro artefatos SQL/arquivos completos, serviços recuperados; restore não ensaiado. Comparação privada antes/depois confirmou doze recursos protegidos iguais: A5, B5, B25, B32, A8/A10/B69/B70 e A9/B59/B57/B58. Perfis, bytes de fixtures e modelos brutos permanecem ignorados.

Próximo passo nesta mesma unidade: resolver o upload incerto, revisar a implementação e provar a jornada A52→B111 com attachment local, bytes iguais e referências do destino; depois salvar/reabrir, undo/redo e frontend sem extensão. A F1 permanece aberta; [estado do projeto](../../docs/PROJECT_STATUS.md).

A coordenação conferiu depois os registros de attachments inherit de B pelo prefixo próprio `webmaster-media-`: nenhum candidato encontrado. Isso não audita arquivos órfãos no disco. A leitura do WordPress confirmou `self.init()` no callback `postinit` (wp-plupload.js318–323); a hipótese ajustada ainda exige navegador. [Evidência sanitizada](evidence/media-checkpoint-2026-12-04.json).


## Retomada — guardas integradas e primeira inserção com bytes iguais

Em 2026-12-04, o responsável pediu continuar pelo Codex até o limite e autorizou frentes paralelas. As branches antes pendentes foram publicadas: qualidade e validação PNG; não havia arquivos sem commit nem necessidade de commit vazio. A coordenação reuniu o transporte experimental com guardas revisadas, ainda **desativado** no build padrão. Não há ativação comercial ou avanço de fase.

A recompressão foi localizada no Plupload instalado: a opção resize recebida no construtor força enabled=true, inclusive quando o valor é false. A instância agora usa setOption depois de init, confere enabled=false e só então adiciona o File. A URL de upload é fixa; o endpoint nativo de metadados é conferido antes das chamadas e após esperas. Nonce/configuração permanecem no WordPress. Defaults globais e plugins não foram modificados.

O transporte exige respostas completas por ação, preparação vinculada a documento/pacote/alvo/quantidade/expiração, conferência do alvo antes e depois do upload, limites de download e bloqueio de operação incerta. Somente estados ociosos seguros podem expirar; não se esquece uma escrita pendente/incerta para liberar repetição. A captura continua temporária e separada do clipboard.

Fontes revisadas: `eabd048`, `d3d1eba`, `16475b2`, `34bd14e`, `5f6d7f9`; guardas originais em `d3ad575`. Regressão executada na integração: **744 testes de pacotes aprovados/2 skips Windows, nove QA aprovados, todos os typechecks e build/gate aprovados**. Sem nova permissão, dependência, contrato, lockfile ou infraestrutura.

Snapshot renovado: `20261204T041213797252Z`, quatro artefatos completos, serviços recuperados, restore não ensaiado. Antes da retomada, doze recursos protegidos foram registrados; destino não tinha attachment/arquivo com prefixo próprio. A52/A53 permanecem origem própria; B111 é o destino. O upload recomprimido criou B112 e foi recusado pelo SHA. Após a correção, B113 recebeu os bytes originais e a inserção/readback, IDs/estilos, origem preservada e duplo clique passaram. Uma medição visual transitória do editor interrompeu o harness antes do save. B112/B113 permanecem registrados como mídias próprias órfãs; não foram excluídos. Não confundir essa inserção com persistência ou frontend comprovados. A prova de salvar/reabrir/independência segue em execução nesta mesma unidade.
