# Transportar imagem PNG — piloto local

Estado em 2026-12-04: **ativado somente para as páginas próprias A52/B111**. A F1 continua em andamento. Não é biblioteca pessoal persistente nem transporte de imagens pelo clipboard.

## Como testar

1. Recarregue a extensão da pasta `apps/extension/.output/chrome-mv3` do checkout `integration/fase-1` e depois recarregue as abas.
2. Abra a [origem A52](http://127.0.0.1:8086/wp-admin/post.php?post=52&action=elementor). Selecione um contêiner com exatamente uma imagem PNG local e abra o painel WebMaster.
3. Na seção **Transportar imagem (piloto)**, clique em **Capturar com imagem**.
4. Abra o [destino B111](http://127.0.0.1:8087/wp-admin/post.php?post=111&action=elementor), escolha o destino no Elementor e clique em **Preparar destino da imagem → Transportar imagem**.
5. Confira o resultado e salve pelo botão Publicar/Atualizar do próprio Elementor. A extensão não salva/publica automaticamente.

A captura vale cinco minutos e fica na memória da mesma instância da extensão. Outra instalação, reinício do worker ou expiração exige nova captura. Resultado incerto bloqueia outra escrita: confira o editor e a biblioteca antes de recarregar; recarregar não desfaz uploads. Desfazer elementos não apaga o attachment da biblioteca.

## Recorte aceito

Uma raiz com Flexbox/Div block, heading, paragraph, button e exatamente uma imagem Atomic com attachment local e tamanho full. Somente estilos locais literais do subconjunto F01. PNG RGB8/RGBA8, sem entrelaçamento, até 64 KiB/512×512; sem link ativo. JPEG/WebP/SVG, background, fontes, globals/variáveis, múltiplas imagens, CSS e conteúdo ativo continuam fora deste piloto. A captura antiga e o clipboard F01 continuam recusando imagens.

A URL precisa ser PNG público em uploads do próprio laboratório 127.0.0.1:8086/8087, sem query/fragmento/credenciais/travessia. O fetch omite credenciais, recusa redirects e limita tempo/tamanho do stream. Os bytes são validados independentemente de MIME, incluindo assinatura/chunks/ordem/CRC, expansão zlib e filtros. APNG, paleta, texto/EXIF/ICC e chunks desconhecidos são recusados.

## Prova real

| Jornada | Resultado |
| --- | --- |
| Chrome 158.0.8127.108, A52 Free → B111 PRO Elements | Upload, bytes iguais, ID/URL locais, alt/dimensões, inserção/readback, duplo clique, estilos, salvar/reabrir e frontend independente passaram |
| Edge 158.0.4370.45, A52 Free → B111 PRO Elements | Mesmas verificações passaram; raiz anterior preservada |
| Coordenação, Chrome sem login/extensão, somente origem B permitida | PNG validada com SHA original em 390/768/1440 px, sem rolagem horizontal |
| Chrome B111 PRO Elements → A52 Free | Upload, bytes/ID locais, undo/redo, salvar/reabrir e frontend independente passaram |
| Edge B111 PRO Elements → A52 Free | Upload, bytes/ID locais, undo/redo, salvar/reabrir e frontend independente passaram |
| Contêiner explícito / HTTP403 induzido, A→B | Novas provas restritas Chrome/Edge; [método e limites](MEDIA_NATIVE_CASES.md) |

As quatro jornadas usaram a mesma build habilitada, comparada arquivo por arquivo com o checkout integrado. Origem A53: PNG própria 32×32/1791 bytes, SHA-256 `d08ea158f14c474163c1128590963fc26c29626b88bf773aee8a17dcbe884b32`. Destinos B114/B118 e A58/A62; nenhuma pré-carga de mídia no destino por CLI. Perfis isolados, cliques reais no painel, sessão WordPress local pelo formulário; frontend em BrowserContext novo, sem login, com extensão removida e origem A bloqueada. A coordenação repetiu o frontend em processo limpo, bloqueando também origens externas; uma requisição do tema a Google Fonts foi bloqueada. Isso não prova a matriz completa de acessibilidade nem Pro oficial.

[Resultados sanitizados e hashes](evidence/media-transport-2026-12-04.json). Não há assets/fontes pagos, credenciais, modelos brutos ou perfis no repositório.

## Implementação e revisão

O pacote é temporário no service worker, separado do canal MAIN. Mensagens e respostas têm variantes fechadas, limites, origem/frame/documentId/post exatos. Preparação é vinculada a pacote/alvo/contagem/expiração e consumida antes de aguardar. Leituras posteriores não liberam uma escrita incerta. Duplicatas conhecidas retornam o resultado anterior; estados pendentes/incertos não são expulsos para aceitar novas escritas.

`wp.Uploader` faz o upload em MAIN com a sessão/nonce nativos, que nunca são retornados à extensão. Endpoint de upload fixo, endpoint de metadados conferido antes de cada chamada e após esperas. Não se retorna attachment.toJSON(). PNG final é baixada anonimamente e validada/hash comparada antes de remapear ID e importar via comando nativo. Não há escrita direta de dados Elementor, substituição por HTML/screenshot ou plugin auxiliar.

A causa da recompressão inicial foi confirmada no Plupload instalado: resize:false no construtor ainda ativa enabled:true. A instância agora usa setOption após init, confere enabled:false e só então adiciona o File; sem modificar defaults globais, WordPress ou plugins. Conferência de bytes permaneceu rígida.

Quatro achados foram corrigidos e reavaliados em commits fixos: estados de leitura esgotando o limite, resposta de sucesso incompleta, endpoint de metadados alterado após await e resize. [Revisão independente](../../docs/reviews/MEDIA_REVIEW_2026-12-04.md). Probes/mocks da revisão não são a prova do navegador.

Na integração: **744 testes de pacotes aprovados/2 skips Windows, nove QA, typechecks e build/gate aprovados**. O recorte de mídia tem 168 testes de PNG/URL/guardas, além de nove MAIN. Sem dependência/lockfile/contrato/permissão novos. Os quatro testes Python de backup são históricos, não repetidos nesta unidade.

## Laboratório e limites

Snapshot anterior `20261204T041213797252Z`: quatro artefatos completos, serviços recuperados; restore ainda não ensaiado. Doze recursos protegidos iguais antes/depois: A5, B5, B25, B32, A8/A10/B69/B70 e A9/B59/B57/B58. A hero/fontes e testes manuais não foram usados para escrita.

As tentativas falhas foram reconciliadas sem exclusão automática: B112 foi recomprimida e recusada antes da inserção; B113 recebeu bytes originais, mas uma medição visual transitória interrompeu o harness antes do save. São attachments próprios órfãos conhecidos, preservados. O harness passou a aguardar os estilos estabilizarem. A simples ausência de raiz salva não é promessa de rollback do upload.

Pro oficial, contêiner/histórico completo, teclado/foco/contraste/reduced-motion completos e formatos adicionais continuam pendentes. Não há avanço para fontes/globals, F2, main ou deploy nesta unidade. [Estado do projeto](../../docs/PROJECT_STATUS.md).

No Chrome e Edge B→A, desfazer restaurou exatamente a árvore preexistente e manteve a mídia na biblioteca. Refazer preservou conteúdo/propriedades e unicidade de IDs/estilos, mas o Elementor regenerou nomes internos dos estilos. A comparação normaliza somente IDs locais e mantém a referência de attachment. Uma tentativa anterior parou antes do save durante o diagnóstico do harness e deixou A57 como órfã própria conhecida, preservada. Esta prova não conclui T11 em toda a matriz.

Snapshot final privado `20261204T044008160392Z` completo, quatro artefatos, serviços recuperados; restore não ensaiado. Doze recursos protegidos novamente iguais após a última jornada. Todos os perfis temporários foram encerrados.

A coordenação executou também Edge B111→A52 com o mesmo harness/build e baseline de duas raízes em cada site. Novo attachment A62 local, bytes/alt/dimensões iguais, terceira raiz independente no destino; undo/redo, preexistentes preservados, salvar/reabrir e frontend anônimo sem extensão/origem B passaram. Quatro jornadas no total; isso não conclui todos os casos T01–T19.

Verificação adicional da coordenação: painel real em 390 px, claro/escuro e reduced motion, com limites horizontais corretos; Tab alcançou Capturar com imagem, Escape fechou o painel e aria-busy/status foram conferidos. Nenhuma ação de captura/upload foi disparada nesse teste. É cobertura básica de teclado/semântica, não auditoria completa de contraste/assistência.

Atualização Claude: casos de contêiner e resposta HTTP403 controlada A→B concluídos no recorte descrito em [MEDIA_NATIVE_CASES.md](MEDIA_NATIVE_CASES.md). O Chrome é prova composta; Edge cobre alvo com filho preexistente. Duas rodadas HTTP finais seriais e uma verificação isolada de frontend substituem os ensaios de revisão sobrepostos. Não mudam o runtime nem concluem toda a matriz F1.
