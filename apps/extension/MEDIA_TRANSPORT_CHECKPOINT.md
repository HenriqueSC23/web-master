# Transporte de PNG — checkpoint experimental, 2026-12-04

Estado: **desativado** em `src/media/feature.ts`. Não integra uma entrega homologada. Não habilitar até uma jornada real completa e revisão de segurança. Não houve push nem merge por esta frente.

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
