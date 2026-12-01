# WebMaster — Figma MCP Bridge e conversão

Consulta: 2026-12-01. Reutilizar [gethopp/figma-mcp-bridge](https://github.com/gethopp/figma-mcp-bridge) é decisão aprovada. Esta F0 inventariou instalação/ferramentas e leu fontes; não extraiu frame, asset ou screenshot real, não alterou Figma e não começou conversor.

## 1. Instalação real versus upstream

| Evidência | Observação |
| --- | --- |
| Pacote configurado no Codex | `@gethopp/figma-mcp-bridge`, versão declarada 0.0.22 |
| Metadados locais | Node >= 20; dependências declaradas MCP SDK, ws e Zod; código distribuído em dist; endpoint local de saúde confirmou 0.0.22 |
| Ferramentas expostas nesta sessão | Todas as nove ferramentas de leitura listadas abaixo estão disponíveis por nome |
| Consulta `list_files` | Respondeu lista vazia; nenhum arquivo conectado nesse instante |
| Plugin Figma ativo/versão | Não verificado, pois não havia conexão |
| Upstream consultado | Commit `17c62e44236aed32e1f180f35549287a7b17f253`; package.json declara 0.0.29 |
| Correspondência binária | Não auditada; versão declarada não demonstra ausência de modificações locais |

O inventário local foi obtido sem exibir segredos do arquivo de configuração. Fonte do pacote upstream: [package.json](https://github.com/gethopp/figma-mcp-bridge/blob/17c62e44236aed32e1f180f35549287a7b17f253/server/package.json). Não atualizar instalação, fork ou permissões para “acompanhar o README” durante planejamento.

## 2. Ferramentas efetivamente disponíveis

| Ferramenta | Uso previsto | Limite desta verificação |
| --- | --- | --- |
| `list_files` | Escolher arquivo conectado por fileKey | Executada; lista vazia |
| `get_document` | Estrutura da página/arquivo no escopo suportado | Disponível, não executada sem arquivo |
| `get_selection` | Seleção explícita do usuário | Disponível, não executada |
| `get_node` | Nó e propriedades suportadas | Disponível, extração de asset original não comprovada |
| `get_design_context` | Árvore resumida para análise | Disponível; resumo/depth não substitui dados completos |
| `get_styles` | Estilos locais | Disponível, conteúdo não verificado |
| `get_variable_defs` | Coleções/modos/valores locais | Disponível, conteúdo não verificado |
| `get_screenshot` | Export visual nos formatos permitidos pelo schema local | Disponível, sem provar imagem original incorporada |
| `save_screenshots` | Export visual para arquivo local | Disponível, não executada |

Outras ferramentas de escrita/motion aparecem na superfície local; não são necessárias à extração inicial e não foram chamadas. Não usar método anunciado pelo upstream mas ausente na instalação, nem habilitar executor de scripts para contornar uma lacuna sem investigação/aprovação.

## 3. Arquitetura e comunicação local

O projeto conecta plugin em Figma Desktop ao servidor por WebSocket. O servidor conversa com o cliente MCP por stdio e usa liderança/followers por HTTP local para compartilhar conexões. O source local contém caminhos de saúde, RPC e WebSocket e porta padrão 1994. Múltiplos arquivos exigem seleção explícita, evitando extrair o arquivo errado. [README upstream](https://github.com/gethopp/figma-mcp-bridge).

**Achado local relevante:** na instalação inspecionada, o listener HTTP não fixa endereço de loopback e o sistema mostrou `[::]:1994` em escuta. Nos handlers inspecionados não foi identificada autenticação de rede. Isso não comprova acesso pela internet, que não foi testado, nem autoriza expor o serviço. O README upstream atual descreve bind em loopback; não transportar essa garantia para a versão instalada.

Antes de usar designs privados na PoC: validar regras de firewall/bind, restringir o transporte à máquina local e confirmar compatibilidade do par plugin/servidor. Preferir atualização/configuração upstream suportada se resolver o problema, após validação e autorização do ambiente; não criar fork por padrão. Nenhuma mitigação/configuração foi executada na F0.

Fluxo inicial seguro proposto:

```text
Figma Desktop → plugin Bridge → MCP local → Codex/ferramentas locais
→ pacote inspecionável com manifesto/assets/relatório
→ upload HTTPS explícito e autenticado na plataforma VPS
```

A VPS não conecta ao localhost do usuário. Não abrir porta pública, túnel ou reverse proxy para o MCP. O pacote é artefato de importação, não acesso remoto ao computador.

## 4. Licença e manutenção

O repositório publica licença MIT, permitindo uso/modificação/distribuição sob preservação dos avisos aplicáveis; não fornece garantia. Reuso comercial deve conservar copyright e licença nas cópias/substanciais redistribuídas. Isso não licencia designs, fontes, imagens ou APIs de terceiros. [Licença fixada](https://github.com/gethopp/figma-mcp-bridge/blob/17c62e44236aed32e1f180f35549287a7b17f253/LICENSE.md).

Preferir adaptador externo que leia resultados e escreva pacotes WebMaster. Contribuição upstream ou extensão do plugin existente só após demonstrar a lacuna; fork é último recurso com motivo, alterações mínimas, notices e estratégia de atualização. Metadados de licença do npm não substituem preservar o texto exigido ao redistribuir.

## 5. Extração: o que precisa ser comprovado

| Dado | Estratégia inicial | Fallback/limitação |
| --- | --- | --- |
| Estrutura/Auto Layout/constraints | Ler seleção/nós e propriedades efetivamente serializadas | Tree resumida pode perder campos; detectar ausência e buscar detalhes suportados |
| Cores/estilos/variáveis | Cruzar definições locais e vínculos realmente retornados | Bibliotecas remotas, aliases/modos e fontes podem não estar disponíveis |
| Imagem original | Investigar bytes/referências e ferramenta/export suportado | `imageHash` ou screenshot não prova arquivo original. Exportar nó isolado com identificação de derivado ou fornecer asset autorizado manualmente |
| Vetor/SVG | Export específico do nó quando suportado e sanitização | Export achatado pode perder editabilidade; registrar fallback |
| Fonte | Identificar família/peso e arquivo licenciado separado | Plugin não fornece licença nem necessariamente binário da fonte; não extrair fonte do sistema por presunção |
| Screenshot | Exportar frame exato, escala/viewport e IDs da origem | Evidência visual, não fonte para reconstrução de todos os dados |
| Página longa | Extrair seções selecionadas e registrar relações | Carregamento dinâmico/tamanho do documento podem impor limites e seleção manual |

A [Plugin API](https://developers.figma.com/docs/plugins/) documenta restrições de arquivo/biblioteca/fontes; [exportAsync](https://developers.figma.com/docs/plugins/api/properties/nodes-exportasync/) é export, não garantia de recuperar originais; [loadFontAsync](https://developers.figma.com/docs/plugins/api/properties/figma-loadfontasync/) não baixa fontes externas. O Bridge só oferece o que plugin/servidor serializam. Testar o par instalado é obrigatório.

## 6. Pacote de importação WebMaster

Proposta de envelope versão 1, sem implementar schema agora:

- Identidade sugerida do componente, categoria, tipo, autor/procedência e licença de cada arquivo.
- Origem: fileKey/nodeId, página/frame, data, versão Bridge/plugin quando conhecida, ferramenta e opções de extração.
- Snapshot bruto dos campos retornados, limitado e privado; representação normalizada somente para regras necessárias.
- Tokens e vínculos, assets com caminhos relativos/checksums, screenshots com escala/largura, fonte original ou derivada identificada.
- Implementação Elementor Atomic/híbrida, dependências e manifesto de capacidades.
- Relatório de perdas, nós sem mapeamento, qualidade visual/responsiva e passos manuais.
- Nenhuma senha, token, cookie, chave de IA ou URL privada temporária usada como mídia final.

Importação na plataforma é autenticada e autorizada para o escopo escolhido. Pacote incompleto pode virar rascunho com lacunas; nunca “publicado/homologado” automaticamente. ZIP tem limites/traversal e nunca executa scripts de instalação.

## 7. Conversão determinística em etapas

| Etapa | Responsabilidade e saída |
| --- | --- |
| Extrair | Dados reais/versões/seleção, assets recuperados e lacunas |
| Diagnosticar | Auto Layout ausente, absolutos, nesting, nomes, espaçamentos, tokens e riscos |
| Normalizar | Unidades, árvore relevante e vínculos de tokens sem inventar semântica ausente |
| Interpretar | Função de nós e layout, com incerteza registrada; assistência opcional para casos complexos |
| Mapear | Elemento Atomic disponível; fallback nativo pontual com razão/dependência |
| Resolver | Imagens/fontes, classes/variáveis, referências e namespace de importação |
| Gerar | Payload/manifesto da versão alvo e pacote editável |
| Renderizar | Importar em laboratório Elementor, salvar/reabrir e capturar frontend |
| Validar | Comparar geometria/typography/cores/imagens e responsividade/semântica |
| Publicar | Curadoria aprova revisão oficial ou privada, com evidência e direitos |

Hipóteses de mapeamento, ainda não regras implementadas: Auto Layout linear → Flexbox; grade comprovada → Grid; texto → elementos textuais semânticos; imagem → mídia nativa; SVG/icon → recurso sanitizado; efeitos/interações → capacidades suportadas ou fallback identificado. Posicionamento absoluto complexo, máscaras/blends, tipografia mista e constraints incompletos exigem diagnóstico, não conversão “perfeita” inferida.

Ordem aprovada: fidelidade visual, responsividade, Atomic, estrutura/desempenho e editabilidade. Todas continuam obrigatórias no subconjunto; prioridade não autoriza screenshot/HTML gigante. AI não substitui indiscriminadamente regras e validação.

## 8. Qualidade do arquivo e proteção dos originais

Sugerir melhorias com nó, problema, impacto e proposta. Não renomear/reorganizar/reestilizar o original sem autorização. Mudanças necessárias podem ocorrer em cópia autorizada, preservando origem e decisão.

Análise assistida por IA deve respeitar o contexto/consentimento de dados; não enviar arquivo inteiro ou dados de cliente a um segundo provedor por conveniência. A F0 não fez chamada de API OpenAI/Anthropic para conversão nem criou uma política BYOK.

## 9. Validação e fluxo comercial futuro

Comparar o frame com o frontend real, nas mesmas medidas e fontes. Métricas/tolerâncias têm fonte única em [SPEC RF14](../SPEC.md#rf14--validação-visual-e-responsiva); casos do experimento em [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md). Mobile inexistente vira adaptação declarada, nunca réplica de referência ausente.

Depois do MVP, avaliar upload autenticado direto pelo plugin/adaptador existente: aprovação da seleção e destino, token curto revogável, HTTPS, domínio permitido e política comercial clara. Alternativamente, um uploader local lê um pacote pronto e só faz conexão de saída. Nenhuma opção exige expor o MCP local. Escolher só após testar UX, distribuição do plugin e modelo de sessão.

Bloqueio atual: nenhum arquivo Figma conectado e nenhum frame selecionado para teste. O fluxo está planejado; extração de originais, conversão e fidelidade não foram comprovadas nesta etapa.

## Atualização F1 — frame real recebido

Em 2026-12-01, o responsável indicou o frame281:78 do arquivo “Todos projetos” e solicitou o teste da hero, esclarecendo usar Figma Bridge. O Bridge conectado retornou a hero281:79 e a referência; assets raster foram recuperados do export SVG com SHA-1 igual ao imageHash. O listener foi restringido e conferido em127.0.0.1:1994 antes da leitura. Original não modificado, snapshots/assets privados ignorados, fontes licenciadas pendentes. [Registro completo e estado da implementação](FIGMA_HERO_TEST.md). Os bloqueios de arquivo/frame ausente e bind curinga descritos na pesquisa F0 são históricos para esta execução; validar o estado real ao retomar. Isso ainda não certifica conversão/integração da hero nem fecha a F1.
