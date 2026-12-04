# Transporte de PNG — checkpoint experimental, 2026-12-04

Estado deste worktree especializado: gate desativado em `src/media/feature.ts`; a coordenação decide a ativação na integração. O transporte PNG passou duas jornadas completas A→B em Chrome e Edge nesta retomada. A Fase1 e a matriz completa de mídia permanecem abertas. Não houve push nem merge por esta frente.

## Código preparado

Caminho independente do clipboard F01: captura de um contêiner com uma imagem Atomic; pacote temporário de cinco minutos no worker da mesma instância; download público com credenciais omitidas, sem redirecionamentos; bytes PNG validados; upload nativo WordPress em MAIN; conferência independente dos bytes locais; importação nativa e leitura de IDs/estilos/árvore. A sessão e o nonce permanecem dentro do WordPress. Campos/URLs/executor genérico não são expostos. O canal e os controles estão desligados no build padrão.

O recorte aceita PNG RGB/RGBA8 de até64KiB/512×512 e exatamente uma imagem local full, sem link ativo. O recorte antigo continua recusando e-image. O transporte não salva ou publica. Upload/importação incertos bloqueiam novas operações no contexto; não há limpeza destrutiva implementada nem repetição automática pela extensão.

## Verificação realmente executada

- 472 testes da extensão passaram (20 arquivos), incluindo seis novos testes de isolamento do recorte, link neutro e consumo de preparação/ambiguidade.
- Typecheck passou; build passou; gate do manifesto passou, preservando scripting e as quatro origens anteriores.
- Chrome isolado/headless, perfil temporário, sem navegador ou clipboard pessoal. Marcador/snapshot da coordenação conferidos antes de mutações.
- Preparação própria: PNG sintética 32×32 RGB,1791bytes, SHA-256 `d08ea158f14c474163c1128590963fc26c29626b88bf773aee8a17dcbe884b32`. Importada via WP-CLI apenas na origem, attachment A53, parent A52, alt `WebMaster PNG de teste`.
- A52 recebeu fixture F01+imagem por `document/elements/import` nativo e foi salva pelo botão nativo. A seleção inicial também foi preparação nativa explícita do harness; não é prova de seleção por teclado/mouse.
- Capturar com imagem e preparar destino foram acionados por cliques reais no painel e passaram: cinco elementos, origem A8086, destino B111.
- Transportar imagem foi acionado por clique real. O upload não confirmou, retornou resultado incerto e nenhum componente foi inserido em B111. Consulta nativa posterior de attachments com parent111 retornou lista vazia. Nenhuma repetição do upload foi feita após essa incerteza.
- A hipótese é addFile antes da inicialização completa do uploader. O código foi ajustado para adicionar o File no callback nativo init/postinit, mas **essa correção ainda não foi executada no navegador**. Somente testes/tipos/build foram repetidos depois.

Relatório privado da tentativa: `test-results/media-smoke/report.json`, ignorado pelo Git. O perfil temporário foi encerrado. A cópia de preparação própria `wp-content/webmaster-media-own.png` permanece na origem além do attachment A53; não é usada pelo componente.

## Pendências antes de habilitar

1. Confirmar inicialização e upload nativo real sem duplicação; tratar o timeout como incerto, conferir biblioteca antes de nova operação.
2. Provar novo attachment em B, bytes iguais, ID/URL local, dimensões e alt; inserção/readback, estilos/IDs distintos, salvar/reabrir/frontend sem extensão e com origem bloqueada.
3. Repetição explícita, undo/redo, falha de upload sem alteração da árvore, alvo removido, navegação/contexto invalidado e limites do ledger em integração. Revisar o pacote/protocolo/service com testes específicos contra respostas MAIN forjadas e textos JSON malformados.
4. Conferir teclado/foco/semântica/reduced-motion/largura estreita; depois ampliar matriz Edge e B→A. Não homologado em Pro oficial.

O harness `scripts/media-smoke.mjs` registra esta tentativa específica e usa A52/B111/A53. É diagnóstico desta preparação, não uma jornada portátil/idempotente. Recusa executar com a feature desativada; para retomada, preparar uma nova operação revisada e não repetir cegamente o estado anterior. Não escreve `_elementor_data` diretamente.


## Retomada com prova real — 2026-12-04

Snapshot renovado da coordenação:20261204T041213797252Z, quatro artefatos, doze recursos anteriores protegidos. O marcador anterior não foi reutilizado. Builds experimentais ficaram somente na cópia ignorada test-results/media-enabled-source; o gate deste worktree não foi alterado.

Causa do upload: a chamada addFile precisava ocorrer depois do postinit nativo; além disso plupload.js instalado, linhas1275–1282, força resize.enabled=true para qualquer opção resize na inicialização, inclusive false. Isso recomprimia PNG RGB como RGBA. A correção usa setOption('resize',{enabled:false}) depois do init e confere getOption antes do envio. O SHA final continua exato, sem substituir igualdade de bytes por igualdade visual. Endpoint de mídia fica fixo em async-upload.php local; o endpoint de metadados wp.ajax.settings.url é revalidado antes e depois dos awaits, e nenhum nonce/config é devolvido.

Uma primeira tentativa desta retomada criou B112 (197bytes recomprimidos) e foi recusada corretamente antes de inserir. B112 ficou órfã própria identificada. Outra criou B113 (1791bytes exatos) e inseriu pelo painel, mas o harness fechou antes do save ao medir uma cor durante a transição nativa de destaque; B113 permanece órfã própria. A medição posterior espera a transição estabilizar. Não foram apagadas ou reutilizadas as mídias dessas tentativas; cada operação seguinte exigiu reconciliação explícita dos attachments/arquivos anteriores.

| Jornada real | Resultado | Mídia persistida | Evidência privada ignorada |
| --- | --- | --- | --- |
| Chrome158.0.8127.108 A52→B111 | Passou captura/painel/upload nativo/importação/leitura/salvar/reabrir/frontend | B114, raiz e44f18d | test-results/media-chrome-ab-1796358416592/report.json |
| Edge158.0.4370.45 A52→B111 | Passou o mesmo caminho, preservando a primeira raiz B111 | B118, raiz3db9970 | test-results/media-edge-ab-1796358512911/report.json |

Ambas produziram PNG local 32×32,1791bytes, SHA d08ea158f14c474163c1128590963fc26c29626b88bf773aee8a17dcbe884b32 igual A53; alt WebMaster PNG de teste. Duplo clique criou somente uma nova raiz por operação; IDs e estilos locais independentes da origem; origem preservada. Estilos computados estáveis (flex/column/gap16px/padding24px/backgroundrgb244,244,242) iguais. Novo contexto anônimo do navegador, sem logged-in/adminbar, extensão removida e origemA bloqueada, mostrou imagem local completa32×32 com o alt. O contexto compartilhado do login não foi chamado de anônimo.

Depois do commit5f6d7f9 integrado por paths do candidato de guardas d3ad575:529 testes da extensão passaram, typecheck passou e build experimental passou; nove testes específicos MAIN incluem init atrasado, timeout sem callback tardio, navegação, alvo inválido, fila ocupada e troca de endpoint após upload. Testes de unidade não substituem as jornadas reais acima.

Estado antes do último teste inverso: A52 conserva uma raiz e A53; B111 contém duas raízes publicadas, referenciando B114/B118. B112/B113 órfãs próprias ficam preservadas para reconciliação. Nada foi apagado e nenhum recurso anterior fora de A52/B111 foi escrito. O teste inverso/histórico em execução será registrado em adendo antes do encerramento.
