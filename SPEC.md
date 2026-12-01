# WebMaster — especificação funcional

Data: 2026-12-01. O novo briefing define o produto e substitui o anterior. **Aprovado** identifica decisões do responsável; **proposta** identifica detalhe técnico/critério ainda sujeito à validação. Estado de implementação em [PROJECT_STATUS](docs/PROJECT_STATUS.md); aprovações em [DECISIONS](docs/DECISIONS.md).

## 1. Produto e limites

WebMaster é um SaaS comercial cujo núcleo é o acervo de componentes reutilizáveis. Primeiro ambiente: WordPress/Elementor Free e Pro, com prioridade Atomic V4 e extensão Chromium integrada. Designs próprios do Figma alimentam o catálogo através do Bridge e de conversão inicialmente assistida.

O usuário constrói no Elementor com cópias independentes. Editar uma cópia não altera o catálogo; atualizar ou cancelar o WebMaster não altera o site. A equipe oficial gerencia a biblioteca comercial; usuários mantêm bibliotecas privadas e coleções.

O MVP precisa fechar Figma → extração → conversão → catálogo/extensão → Elementor → frontend independente. Não basta oferecer upload de JSON pré-existente, imagens de preview ou mocks de inserção.

## 2. Escopo aprovado do MVP

| Área | Entrega obrigatória |
| --- | --- |
| Plataforma | Autenticação, dashboard, administração oficial, catálogo, categorias, pesquisa/filtros, favoritos/coleções, biblioteca pessoal, clientes/projetos e design systems |
| Conteúdo | Cadastro/atualização/arquivamento, screenshots, preview real interativo em desktop/tablet/mobile, implementações Elementor, dependências Free/Pro e Atomic/híbrido, assets e revisões internas |
| Extensão | Chrome/Edge, detecção do editor, sidebar injetada, mesma conta, catálogo/categorias/pesquisa, copiar/colar, inserir com clique, capturar em biblioteca pessoal e adaptar cores/fontes |
| Figma | Reusar Bridge instalado, extração assistida do acervo, pacote de importação, conversão inicial nativa Atomic/fallback e validação visual/responsiva |
| Complementares | Snippets de armazenamento/cópia, animações básicas homologadas e assets dos componentes |

Tipos conceituais do catálogo: peça, seção, landing page, template institucional/e-commerce, animação, snippet, ícone, asset e design system. Entregas iniciais podem cobrir subconjunto homologado de comportamentos, com compatibilidade e dependências visíveis. Um template de site é um conjunto de páginas/recursos; não significa migração automática de conteúdo, loja, pedidos, tema ou configurações de um WordPress inteiro.

Fora do escopo imediato: geração completa de sites por IA, conversão universal Figma/HTML, marketplace, billing completo, registry React, MCP WebMaster, editor visual completo, outros CMS, Firefox/Safari, SEO/rastreamento/inspeção avançados e automações complexas WordPress. Ferramentas comerciais de IA serão incrementais; a assistência local ao fluxo Figma já integra o MVP, sem exigir um módulo comercial de chamadas de API.

## 3. Atores e propriedade

Proposta de papéis: administrador da plataforma; owner/admin/editor/viewer do workspace; titular da biblioteca pessoal. Papéis de plataforma e de workspace são distintos.

| Operação | Administrador da plataforma | Membro de workspace |
| --- | --- | --- |
| Gerir/publicar biblioteca oficial | Sim, com curadoria | Consultar conforme direito de acesso |
| Gerir biblioteca compartilhada do workspace | Somente com acesso explícito apropriado | Owner/admin/editor conforme papel |
| Gerir biblioteca pessoal | Não automaticamente | Somente titular |
| Administrar contas/entitlements da plataforma | Sim, com auditoria | Owner/admin gerem equipe nos limites permitidos |
| Capturar componente do Elementor | Apenas como usuário autorizado no site e biblioteca | Sim, com capacidades locais e destino pessoal |
| Promover conteúdo pessoal a oficial | Fluxo separado e explícito, com direitos | Não automaticamente |

Sem billing complexo: direitos iniciais podem ser concedidos administrativamente. Isso não dispensa isolamento SaaS ou validação de entitlement no backend. Google com convites foi aprovado para a F2; biblioteca de autenticação e detalhes do fluxo serão validados naquela fase, sem reduzir o produto a conta única.

## 4. Jornadas principais

1. Criador oficial: selecionar design próprio no Figma → ler sem alterar original → analisar qualidade → extrair dados/assets/tokens → converter subconjunto → renderizar no Elementor → comparar → publicar componente.
2. Usuário: entrar → escolher workspace/projeto → navegar por categoria → conferir preview/requisitos → escolher original/genérico/projeto → copiar/colar ou inserir → revisar → salvar/publicar por decisão própria.
3. Usuário: selecionar elemento no editor → revisar dados capturados e direitos → salvar pessoalmente → encontrar na biblioteca e adicionar a coleção. Nunca publicar oficialmente por consequência da captura.
4. Administrador: atualizar um componente → publicar nova revisão interna → novos usos recebem a revisão compatível ativa; sites anteriores permanecem independentes.

## 5. Requisitos e critérios de aceitação

### RF01 — Contas, workspaces e acesso

- Login, logout, recuperação/gestão de conta conforme biblioteca/provedor escolhido, sem autenticação própria.
- Seleção de workspace respeita associação ativa. IDs de formulário/URL não concedem acesso; consultas, downloads, mutações e caches verificam titularidade/escopo.
- Testar dois workspaces, dois titulares pessoais e usuário sem entitlement oficial; nenhum consegue ler conteúdo privado alheio por ID, busca, preview ou arquivo.
- Administrador da plataforma tem gestão oficial, sem leitura automática de designs privados. Acesso de suporte, se criado, exige mecanismo explícito e auditado.
- Desativar usuário, revogar associação ou direito bloqueia novos acessos no servidor. Provisionamento inicial e convites não expõem um primeiro administrador público.

### RF02 — Dashboard e sessões da extensão

- Dashboard mostra recentes, favoritos, coleções e atalhos de projeto dentro da visibilidade permitida; estados vazio/erro permitem recuperação.
- Extensão utiliza a mesma identidade, com sessão de dispositivo identificável e revogável. Logout/revogação local remove o acesso, e servidor recusa renovação/acesso indevido.
- Tokens SaaS não aparecem no DOM, mensagens MAIN, logs, URLs ou sincronização do navegador. Nenhuma chave de IA participa da sessão da extensão.
- Na PoC de F1, RF01/RF02 comerciais não são implementados; fixtures locais não se apresentam como login real.

### RF03 — Catálogo e categorias

As categorias iniciais aprovadas são: Headers e navegação; Hero sections; Sobre nós; Serviços; Funcionalidades; Benefícios; Portfólio; Galerias; Bento grids; Estatísticas; Equipe; Depoimentos; Clientes e parceiros; Prova social; Planos e preços; Comparativos; FAQ; CTA; Formulários; Contato; Blog; E-commerce; Footers.

- Categorias são navegação principal; sem obrigar taxonomia adicional. Tags são complemento se houver benefício real.
- Card mostra nome, screenshot otimizado, tipo/tecnologias, Atomic ou híbrido e dependência Pro. Não carregar previews interativos de todos os cards.
- Navegação distingue Oficial, Pessoal e Workspace. Um item privado não vaza por contagem, busca ou thumbnail.
- Detalhe reúne orientações, origem quando autorizada, tokens, implementações/requisitos, limitações e preview. Não mostrar implementação não existente como disponível.

### RF04 — Pesquisa e filtros

- Buscar título, descrição e categoria, com normalização de caixa/acentos, paginação e ordenação estável.
- Filtros iniciais: categoria, tipo, escopo da biblioteca, Atomic/híbrido e Free/Pro necessário. Tecnologia aparece quando houver mais de uma implementação habilitada.
- Proposta: 24 itens por página, máximo 48; categoria selecionada combina com os demais grupos por AND. Preferir uma categoria ativa para navegação simples; eventual multisseleção precisa declarar semântica.
- URL da web preserva busca/filtros; extensão mantém contexto ao abrir detalhe/voltar. Sem resultados oferece limpar filtros.

### RF05 — Favoritos e coleções

- Favoritos pessoais e coleções nomeadas persistem entre sessões; inserções repetidas são idempotentes.
- Coleção pertence a uma pessoa em um workspace. Só contém itens aos quais a pessoa tem acesso; perder acesso oculta o item sem expor conteúdo.
- Permitir criar, renomear, remover coleção e adicionar/remover itens. Remover coleção não apaga componentes nem arquivos.
- Compartilhamento público/marketplace de coleções não está implicitamente autorizado.

### RF06 — Screenshots e preview real

- Catálogo usa imagens raster otimizadas, dimensões reservadas e lazy loading. Detalhe abre um preview de cada vez sob demanda.
- Identificar explicitamente screenshot, HTML aproximado, snapshot interativo do frontend Elementor ou render Elementor ao vivo, incluindo data/ambiente da revisão.
- O MVP exige preview real interativo das implementações homologadas; HTML reconstruído ou screenshot não substitui esse requisito.
- Desktop/tablet/mobile mudam a largura efetiva do viewport. Proposta inicial: 1440, 768 e 390 px, com altura apropriada e controles de rolagem. Screenshot ausente tem estado explícito.
- Interações suportadas funcionam e são testadas; efeitos com backend/dados dinâmicos exigem ambiente real ou limitação declarada. Sem preview real correspondente, o item não recebe selo de validação equivalente.
- Executar preview em origem isolada e sem credenciais administrativas; nunca executar pacote arbitrário na origem autenticada do SaaS.

### RF07 — Componentes, implementações e revisões

- Identidade neutra, metadados e múltiplas implementações vinculadas; Elementor JSON não é o modelo do catálogo.
- Administradores oficiais publicam; titulares/editors publicam em seu escopo privado. Publicação exige pacote validado, screenshot, categoria, direitos e evidência de compatibilidade.
- Usuário comum recebe revisão ativa compatível e data de atualização, sem precisar selecionar versões. Administração mantém histórico, autoria e restauração como nova revisão.
- Revisão publicada é imutável. Alteração cria revisão e não atualiza instalações anteriores. Edição concorrente de metadados retorna conflito sem perder o formulário.
- Arquivamento/retirada bloqueia novas entregas; histórico permanece protegido. Restore não modifica cópias em sites.
- Templates de várias páginas têm entradas e instruções explícitas; não escrever em páginas de destino ou substituir tema/global por consequência de um download.

### RF08 — Assets, pacotes e uploads

- Registrar procedência, condições de uso/redistribuição, checksums, tipo e dependências de imagens, vetores, fontes e arquivos.
- Validar arquivos/pacotes em staging privado; limites propostos na arquitetura, incluindo tamanho descompactado, contagem de entradas, nós e pixels. Rejeitar traversal, arquivos executáveis indevidos e links externos perigosos.
- Sanitizar SVG/HTML conforme contexto; referências externas, scripts, event handlers e URLs perigosas são rejeitados. SVG permitido não é HTML confiável; preview sanitizado/isolado e versão raster quando apropriado.
- Verificar decodificação raster, retirar metadados e gerar derivados. Não confiar no MIME/checksum do cliente.
- Arquivo final corresponde aos bytes validados, é imutável e possui autorização por recurso. Repetir finalização/publicação não duplica revisões.
- Não presumir que um screenshot contém imagem original, fonte ou vetor editável.

### RF09 — Clientes, projetos e design systems

- Cadastrar cliente/projeto com nome, domínio, logo, identidade, paleta, fontes autorizadas, escala tipográfica, espaçamentos, radius, sombras, botões, contatos/WhatsApp/redes/endereço e informações reutilizáveis.
- Dados pertencem ao workspace; membros acessam conforme papel. Campos opcionais não bloqueiam um projeto mínimo com nome/cliente.
- Ao inserir, oferecer preservar original, usar variante genérica curada ou adaptar ao projeto atual. Se não houver genérica, indicar indisponibilidade; não alegar neutralização automática de marca/asset.
- Mapear tokens para variáveis/classes Atomic, preservar breakpoints/pseudoestados e evitar colisões de IDs/nomes. Mostrar plano de alterações e pedir confirmação antes de sobrescrever globals existentes.
- Adaptação preferencial cria/reutiliza namespaces locais ao site e um mapa de IDs. Reutilizar nome sem equivalência de valor não é deduplicação segura.
- Projeto escolhido no painel não autoriza modificar todos os sites do cliente. Vínculo com domínio/documento e ação local são explícitos; dados comerciais não são publicados automaticamente.

### RF10 — Detecção e interface injetada

- Chrome e Edge homologados; outros Chromium são alvo compatível a testar, não suporte universal presumido.
- Permissão por origem, detecção do editor por sinais e capacidades; botão abre/fecha painel integrado, com isolamento de estilos/eventos e sem bloquear controles Elementor.
- Não usar a sidebar nativa do Chrome como interface principal. Adaptar largura, foco e navegação por teclado; aplicar light/dark/sistema.
- Mostrar carregamento, vazio, sucesso, erro, sessão expirada e incompatibilidade. Editor/família não suportado não recebe comandos de escrita.
- Limpar UI/listeners ao navegar, atualizar extensão ou sair do editor; não injetar múltiplos painéis.

### RF11 — Copiar/colar e inserir com clique

- Disponibilizar ambos os caminhos sem drag and drop obrigatório. Clipboard depende da interação/permissão adequada; indicar passos de “colar de outro site” quando necessários.
- Inserção com clique usa o modelo/comando real do editor via adaptador homologado; nunca apenas DOM renderizado ou escrita direta em metadado interno.
- Detectar local de inserção/seleção, dependências, schema e capacidades antes da mutação. Erro mantém conteúdo existente; clique repetido da mesma operação não duplica acidentalmente.
- Remapear IDs, classes, variáveis, mídias e referências, preservando configurações responsivas/estados. Falha parcial tem rollback/undo comprovado ou instrução segura que impeça publicar resultado incompleto.
- Testar Atomic nativo e híbrido; Pro somente quando necessário e identificado. Testar editar, salvar/reabrir, frontend e undo/redo conforme suporte real.
- Nenhuma operação publica automaticamente a página do cliente. Sucesso exige readback do editor, não só resposta de uma função.

### RF12 — Captura para biblioteca pessoal

- Seleção explícita de elemento/subárvore; extrair estrutura, estilos, responsividade, classes/variáveis, dependências, screenshot e assets disponíveis.
- Mostrar dados ausentes, fontes externas e direitos antes de salvar. Não capturar toda página/admin nem dados confidenciais incidentalmente.
- Salvar como novo componente privado do titular, com origem e relatório; nunca promover automaticamente a oficial.
- Captura deve ser reinserível em outro contexto homologado. Se mídia/global não foi transportado, informar limitação e não declarar portabilidade completa.

### RF13 — Figma e conversão assistida

- Usar Bridge e ferramentas da instalação real, com arquivo explicitamente selecionado. Não expor MCP local à VPS/internet.
- Ler frame/seleção, propriedades, estilos/variáveis e assets efetivamente acessíveis; pacote registra versão do extrator, origem e lacunas.
- Diagnóstico aponta falta de Auto Layout, posicionamento absoluto, nesting, nomes/estilos/espaçamentos inconsistentes e riscos responsivos. Sugerir melhorias antes de alterar; originais permanecem intactos sem autorização.
- Pipeline determinístico e testável, com IA somente para assistência delimitada; ordem: fidelidade, responsividade, Atomic, estrutura/desempenho, editabilidade.
- Usar elementos nativos Atomic; fallback tradicional justificado e explicitado. Nunca converter seção inteira em screenshot ou grande HTML por conveniência.
- Pelo menos um frame próprio real deve chegar a uma seção editável validada no Elementor. Sem esse experimento, a PoC não prova alimentação do acervo.

### RF14 — Validação visual e responsiva

- Comparar screenshot Figma e frontend Elementor na mesma largura CSS/escala, fontes e conteúdo; guardar lado a lado/overlay e relatório.
- Propostas iniciais de tolerância: até 4 px CSS em alinhamentos/gaps-chave e 1 px em tamanho/line-height de texto no desktop de referência; paleta/tokens equivalentes e fontes corretas/autorizadas. Desvios maiores exigem correção ou aceite explícito por caso.
- Diferença de pixels é diagnóstico, com alerta inicial em 5% após máscaras justificadas de conteúdo dinâmico/antialiasing; calibrar no experimento, sem tratar esse número como fidelidade universal ou aprovação isolada.
- Não aprovar clipping, overflow, sobreposição de texto, ordem semântica errada, controles inacessíveis ou imagem ausente mesmo com bom índice visual.
- Testar 1440/768/390 px e uma largura intermediária, teclado e reduced motion. Sem mobile no Figma, identificar a versão como adaptação proposta e validá-la funcionalmente.
- Evidência mostra ambiente, data e limitações; não declarar fidelidade total sem render real.

### RF15 — Snippets básicos

- Armazenar texto de HTML/CSS/JS/PHP/GSAP/WordPress/Elementor/WooCommerce/SEO/rastreamento/otimização, com descrição, aplicação, dependências e compatibilidade.
- MVP prioriza organização, busca e copiar; não executa PHP/JavaScript arbitrário na extensão ou no backend.
- Instalar em site é ação explícita com instrução do local e permissão adequada, sem mecanismo remoto genérico de execução. Não automatizar códigos de rastreamento/consentimento apenas porque foram copiados.

### RF16 — Animações básicas

- Catálogo inicial de presets homologados, priorizando recursos Elementor/CSS; demais bibliotecas só quando necessárias e licenciadas.
- Indicar implementação, dependências, local de instalação, Free/Pro e comportamento reduzido. Presets testados em desktop/mobile e com preferência de movimento reduzido.
- Aplicação não injeta dependência remota do WebMaster. Recursos necessários são nativos ou ficam incorporados/instalados no site.
- Verificar CLS, conteúdo visível sem animação e limpeza de listeners; um snippet de JS oferecido como texto não equivale a animação integrada testada.

## 6. Requisitos transversais e aceite global

| Área | Critério proposto e evidência |
| --- | --- |
| Isolamento | Testes reais negativos em API/serviços/storage/previews para bibliotecas oficial/pessoal/workspace; RLS e papel de runtime verificados |
| Desempenho | Base de 1.000 itens, 5 requisições simultâneas, p95 de catálogo ≤ 1 s de servidor no ambiente descrito; medir antes de prometer capacidade comercial |
| Interface | Web utilizável em 360/768/1440 px; extensão no editor em desktop; sem interferência/foco perdido; light/dark/sistema |
| Acessibilidade | Meta WCAG 2.2 AA nos fluxos próprios, com testes manuais e automação; conferir templates separadamente |
| Independência | Sem extensão, API e sessão WebMaster, frontend continua funcional e editável; bloquear domínios WebMaster no teste, conferir mídia/fontes/estilos/animações locais |
| Segurança | Sessões revogadas, mensagens falsificadas, origens não consentidas, payloads ativos, SVG/ZIP perigosos, SSRF, limites e sanitização testados |
| Dados/backup | Publicação/finalização idempotentes, restauração conjunta banco/arquivos em máquina diferente; metas e condições em INFRASTRUCTURE |
| Licença/privacidade | Procedência/redistribuição registradas, política e retenção definidas antes de distribuição comercial; sem upload indevido de originais à IA |
| Produtividade | Medir ao menos três tarefas equivalentes antes/depois; separar tempo de busca, inserção, adaptação e curadoria, sem prometer ganho não medido |

O MVP só termina com as áreas aprovadas funcionando e a ponte Figma/Elementor demonstrada em ambientes reais. Limitações Free/Pro ou recursos não testados permanecem visíveis na matriz; não converter ausência de ambiente em “aprovado”. Sequência/gates em [ROADMAP](ROADMAP.md), métricas da PoC em [PROOF_OF_CONCEPT](docs/PROOF_OF_CONCEPT.md).
