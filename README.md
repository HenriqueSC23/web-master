# WebMaster

SaaS comercial para criar sites com uma biblioteca própria de componentes, templates, design systems e recursos reutilizáveis. O primeiro produto é **WebMaster Elementor**: plataforma web central, extensão Chromium integrada ao editor e fluxo assistido Figma → Elementor Atomic.

**Estado em 2026-12-05:** Fase 0 concluída e plano de execução aprovado. Preparação operacional e Fase 1 — PoC local em andamento na branch de integração, com contratos e frentes isoladas. A plataforma comercial, autenticação e banco SaaS permanecem fora desta fase. O remoto é [HenriqueSC23/web-master](https://github.com/HenriqueSC23/web-master); main recebe somente entregas aprovadas.

## Decisões já aprovadas

- Produto comercial desde o início, com usuários, workspaces e bibliotecas oficial e privadas.
- Integração principal por extensão para Chrome, Edge e outros Chromium, com painel injetado no Elementor. Não usar a sidebar nativa do navegador como interface principal.
- Atomic Elements do Editor V4 são prioridade absoluta; widgets tradicionais nativos são fallback quando necessário. Suportar Free/Pro respeitando capacidades e dependências reais.
- Reaproveitar o Figma MCP Bridge existente; não criar outro MCP Figma nem fork sem necessidade demonstrada.
- Componentes inseridos são cópias independentes, editáveis e sem dependência operacional do WebMaster depois da publicação.
- Categorias como navegação principal; design system por cliente/projeto; temas claro, escuro e sistema.
- OpenAI e Anthropic são os únicos provedores de IA considerados. BYOK depende de avaliação/aprovação e não entra automaticamente na PoC.
- Evolução incremental, com aprovação ao final de cada módulo/fase. Um plugin WordPress auxiliar exige justificativa e aprovação específica.

O registro completo de decisões, incluindo propostas superadas, está em [docs/DECISIONS.md](docs/DECISIONS.md). Não reapresentar estas escolhas como perguntas em aberto.

## Resultado esperado do MVP

Transformar designs próprios do Figma em componentes Atomic ou híbridos homologados; encontrá-los na plataforma ou extensão; adaptar à identidade do projeto; inserir ou copiar/colar no Elementor; capturar elementos em biblioteca pessoal; publicar sites que continuem funcionando sem o WebMaster.

Inclui contas, dashboard, administração oficial, catálogo por categorias, pesquisa/filtros, favoritos/coleções, biblioteca pessoal, clientes/projetos, design systems básicos, screenshots, preview real interativo e responsivo, implementações Elementor, assets e bibliotecas básicas de snippets/animações. O fluxo Figma pode ser assistido por Codex/ferramentas locais. Não é necessário um conversor universal comercial no MVP, mas é necessário um caminho real e verificado do acervo até o Elementor.

Ficam para depois: geração completa de sites por IA, conversões universais, Builder completo, pagamentos/marketplace, registry React, MCP próprio, outros CMS, Firefox/Safari e ferramentas avançadas de SEO/rastreamento/inspeção.

## Arquitetura recomendada

Monólito modular Next.js/React/TypeScript, PostgreSQL/Drizzle, contratos Zod e extensão WXT/Manifest V3. Interface de extensão isolada por Shadow DOM, com ponte mínima ao contexto do editor e adaptadores por capacidade. Não executar código remoto na extensão.

Hospedagem proposta na VPS existente: Docker Compose, reverse proxy com HTTPS, aplicação, banco e arquivos em volume privado. Armazenamento local com interface substituível; S3 externo não é requisito. Builds e geração pesada de previews ficam fora da VPS inicial. Nenhum serviço pago adicional é obrigatório na proposta.

Os prints fornecidos mostram 1 vCPU, 4 GB de RAM, 50 GB de disco, Ubuntu 24.04 LTS e backup semanal. Isso permite avaliar um piloto enxuto, sem comprovar capacidade de produção. Detalhes, orçamento e limitações: [docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md).

## Documentação e fontes de verdade

| Documento | Responsabilidade |
| --- | --- |
| [SPEC.md](SPEC.md) | Requisitos, escopo definitivo do MVP e critérios de aceitação |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Módulos, stack, fronteiras, contratos e diretórios futuros |
| [ROADMAP.md](ROADMAP.md) | Fases, ordem, dependências e gates de aprovação |
| [AGENTS.md](AGENTS.md) | Instruções permanentes para agentes |
| [docs/RESEARCH.md](docs/RESEARCH.md) | Evidências, referências, fontes primárias e riscos |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Entidades, isolamento e persistência |
| [docs/ELEMENTOR_INTEGRATION.md](docs/ELEMENTOR_INTEGRATION.md) | Adaptadores, Atomic, classes, variáveis, mídia e matriz |
| [docs/FIGMA_INTEGRATION.md](docs/FIGMA_INTEGRATION.md) | Bridge instalado, importação assistida e conversão |
| [docs/PROOF_OF_CONCEPT.md](docs/PROOF_OF_CONCEPT.md) | Experimentos, ambientes, testes e aceite da Fase 1 |
| [docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md) | VPS, custos, deploy, armazenamento e recuperação |
| [docs/DESIGN_GUIDELINES.md](docs/DESIGN_GUIDELINES.md) | Navegação, fluxos e diretrizes visuais preliminares |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Aprovado, proposto, superado e pendente |
| [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) | Evidência do que foi realizado, bloqueios e próxima ação |
| [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) | Plano aprovado, equipe, etapas e política de executor |
| [docs/POC_TEST_REPORT.md](docs/POC_TEST_REPORT.md) | Revisão independente e matriz de testes da PoC |

**Fato verificado** tem fonte e limite de observação; **hipótese** exige experimento; **recomendação** é uma proposta técnica. Capacidade documentada de um fornecedor não equivale a integração testada pelo WebMaster.

## Execução e verificação local

Node 24 e pnpm 12.25.1 estão definidos no workspace. Os três pacotes reais são contratos, extensão com piloto Atomic local e importador assistido. Depois de instalar com scripts desativados, preparar os tipos gerados do WXT antes dos testes:

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @webmaster/extension prepare:wxt
pnpm -r --if-present test
pnpm -r --if-present typecheck
pnpm --filter @webmaster/extension build
pnpm test:poc
pnpm typecheck:poc
```

Verificações registradas na integração: contratos **123**, extensão **845** e importador **92 aprovados/2 ignorados** (o importador passou na repetição isolada após timeouts); **99 testes focados de globals** posteriores e nove QA aprovados. Typechecks e build/gate aprovados; quatro testes de backup são históricos. Nesta máquina foi usada a distribuição local pinada de pnpm, pois o Corepack global falhou; comandos exatos e limites no [estado](docs/PROJECT_STATUS.md#verificação-no-checkout-de-integração).

Captura com estilos globais habilitada em A66/B134/B135, com provas Chrome/Edge em A66/B135; importação ainda bloqueada. [Guia e limites](apps/extension/GLOBAL_CAPTURE_PANEL.md).

Carregar `apps/extension/.output/chrome-mv3` como extensão local no navegador de teste. Ela só atua nos editores dos laboratórios 8086/8087 e abre pelo ícone. Há inserção e captura temporária de um subconjunto Atomic nas páginas próprias autorizadas; a hero25 continua protegida. Após recarregar a extensão e a aba, use a página B69 e o [guia do piloto nativo](apps/extension/NATIVE_INSERTION.md). CLI e formato de snapshot: [runbook Figma](docs/FIGMA_POC_RUNBOOK.md). Bootstrap e operação dos dois WordPress: [laboratório](docs/POC_LAB.md). Credenciais não são versionadas.

## Continuidade

A F1 segue em andamento pelo [plano aprovado](docs/DEVELOPMENT_PLAN.md). Claude Code Pro retomou a implementação e a revisão em 2026-12-02, pela assinatura existente. O painel passou na matriz Chrome/Edge × Free/PRO Elements ([evidências](apps/extension/NATIVE_PANEL.md)). A hero real do Figma Bridge foi montada com elementos Atomic, imagens/fontes locais e adaptação responsiva salva/reaberta no laboratório B; edição de texto e undo/redo foram exercitados ([prova e limites](apps/extension/ASSISTED_HERO.md)). Em 2026-12-03, o botão de inserção/captura temporária passou com fixture sintética nas quatro combinações Chrome/Edge × Free/PRO Elements. A cópia pelo clipboard real do navegador passou entre A9/B59 em Chrome/Edge nos dois sentidos, no subconjunto F01. A colagem assistida preservou estilos após duas colagens/undo/redo; o diálogo nativo do Elementor 4.4.2 colidiu estilos no redo, também no controle nativo. [Guia e limites](apps/extension/CLIPBOARD.md). Clipboard entre processos do SO, imagens/fontes, globals, biblioteca pessoal persistente e matriz completa da hero continuam pendentes. Snapshot privado renovado; restore ainda não ensaiado. Não há plataforma comercial nem MVP concluído.

Validação de PNG/URL integrada em 2026-12-04; piloto local de transporte PNG ativado após upload/save/reabertura/frontend em Chrome/Edge no sentido A→B. [Checkpoint de imagens](apps/extension/MEDIA.md).

Retomada Claude: inserção PNG em contêiner e falha HTTP 403 controlada foram exercitadas nos laboratórios, com revisão e limites explícitos. [Provas complementares](apps/extension/MEDIA_NATIVE_CASES.md). F1 segue aberta.
