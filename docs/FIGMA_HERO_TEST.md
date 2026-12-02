# Teste real de hero — Figma Bridge

Data: 2026-12-01. Solicitação explícita do responsável: usar a hero do [frame Desktop indicado](https://www.figma.com/design/T0967OaYPkcFB4TuMviA9R/Todos-projetos?node-id=281-78) como teste e continuar a F1. O responsável esclareceu usar **Figma Bridge**, em vez do MCP oficial Figma. Não alterar o original. A montagem nativa permanece em execução; este registro não certifica implementação, conversão ou fidelidade.

## Origem e extração verificada

Frame de origem `281:78`, Desktop1920×7266; hero identificada como filho `281:79`,1920×900. O Bridge local0.0.22 encontrou o documento “Todos projetos” com uma chave técnica temporária `unsaved-*`, diferente da chave da URL; arquivo/nó e nome foram conferidos na resposta. Não inventar que a chave temporária é a chave persistida da nuvem.

Foram usadas exclusivamente leituras/exports pelo protocolo local do Bridge existente: `get_design_context(depth:2)`, `get_node(281:78)` e `get_screenshot` em PNG/SVG, mantendo os arquivos somente na área `.local/hero-281-78/` ignorada. Nenhuma seleção, texto, visibilidade ou estrutura original foi alterada. Uma tentativa inicial de abrir sessão no conector oficial retornou autenticação/repetição, sem leitura de design; após o esclarecimento, não foi repetida.

A hero possui posicionamento sobreposto, fotografia central recortada, fundo raster, dois títulos sobrepostos (um contornado), números, navegação, CTA, logo e sete avatares. Usa Neue Machina Regular e Ultrabold; os binários licenciados ainda não foram fornecidos. Sem extração de fonte do sistema ou download arbitrário.

O export SVG da hero contém rasters embutidos. Foram recuperados os bytes das imagens (sem modificar pixels ou paths vetoriais) e seus SHA-1 coincidem com os `imageHash` declarados pelo Figma. Exemplos: fundo `b4d1fa76e089599df37c4b8f2f4c39838b0ed173`, fotografia central `58beb70fd337efc72b5960223e1caf9e809b8a3a`. Isso comprova a correspondência dos assets lidos, sem declarar licença para redistribuição pública.

Logo e recorte central foram também exportados pelo próprio Bridge como PNG2x, identificados como derivados. O screenshot da hero inteira é somente referência visual e não deve virar conteúdo da seção. Dados, imagens, SVG e fontes não integram fixtures públicas nem este commit.

## Restrição do listener antes de dados privados

O listener0.0.22 estava em endereço curinga `::` na porta1994. Antes de ler o frame, foi aplicado ajuste reversível de uma linha ao `dist/leader.js` instalado: `server.listen(this.port, "127.0.0.1", ...)`. O arquivo anterior foi guardado na área local ignorada. As alterações locais preexistentes do pacote foram preservadas; não houve atualização ou fork do projeto.

Foram encerradas somente instâncias cuja linha de comando correspondia exatamente ao Bridge instalado e que detinham o listener curinga. Um helper local importa a mesma classe Leader e mantém o protocolo HTTP/WebSocket já existente. Confirmação posterior: **apenas127.0.0.1:1994**, saúde `version:0.0.22`, plugin reconectado e documento listado. Leituras foram feitas pelo `/rpc` documentado no código instalado, sem usar o conector oficial. Não foi aberto firewall, túnel, proxy público ou serviço na VPS.

O helper e seu PID/logs ficam em `.local/hero-281-78/bridge-loopback.*`. É um processo local temporário, com vida independente da janela do Codex; seu encerramento exige verificar a linha de comando/PID antes de parar somente esse helper. Atualização do pacote pode sobrescrever o ajuste; conferir bind novamente antes de próxima extração. Bind local não autentica todos os processos locais nem torna o Bridge um serviço comercial seguro.

## Próxima execução autorizada

A frente Extensão/Elementor recebeu snapshots e assets privados e a tarefa de montar a hero em B (Free + PRO Elements4.4.2), priorizando elementos Atomic nativos editáveis. Preparação assistida de mídia por APIs WordPress pode ser usada e deve ser distinguida de upload pela extensão. Aplicar capacidades e guardas antes da mutação; sem `_elementor_data` direto, HTML gigante ou screenshot de seção como substituto.

O snapshot dos laboratórios `20261201T225052740415Z` antecede as novas mutações. A verificação deverá registrar árvore real, imagens persistidas localmente, edição, save/reabertura, frontend e limites visuais/responsivos. Mobile sem frame é adaptação; fonte ausente é lacuna, não fidelidade presumida. Resultado da montagem, se concluída, será acrescentado com evidência e endereço local. F1, mídia/transportes e botão de inserção não são automaticamente homologados por esta extração.
