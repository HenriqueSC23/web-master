# WebMaster

SaaS comercial para criar sites com uma biblioteca própria de componentes, templates, design systems e recursos reutilizáveis. O primeiro produto é **WebMaster Elementor**: plataforma web central, extensão Chromium integrada ao editor e fluxo assistido Figma → Elementor Atomic.

**Estado em 2026-12-01:** Fase 0 concluída e plano de execução aprovado. Preparação operacional e Fase 1 — PoC local em andamento na branch de integração, com contratos e frentes isoladas. A plataforma comercial, autenticação e banco SaaS permanecem fora desta fase. O remoto é [HenriqueSC23/web-master](https://github.com/HenriqueSC23/web-master); main recebe somente entregas aprovadas.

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

## Contratos locais

Node 24 e pnpm 12.25.1 estão definidos no workspace. O pacote `@webmaster/contracts` contém schemas estruturais e sete testes; não valida profundamente o payload Elementor nem certifica integração.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @webmaster/contracts test
pnpm --filter @webmaster/contracts typecheck
```

Testes e typecheck passaram na preparação F1, usando a distribuição local pinada de pnpm porque o Corepack global falhou. Os comandos exatos e limites estão em [PROJECT_STATUS](docs/PROJECT_STATUS.md#verificação-da-preparação-f1). Ainda não há comando para executar uma extensão ou plataforma WebMaster.

## Continuidade

Retomar o [plano aprovado](docs/DEVELOPMENT_PLAN.md) e a PoC local com WXT, fixtures e frame real autorizado, sem autenticação comercial ou banco. As três frentes entregaram checkpoints; novas implementações Codex pararam pelo limiar de quota aprovado e aguardam login da assinatura Claude Code. Laboratórios iniciais usarão Elementor Free e Free + PRO Elements; Pro oficial será homologado separadamente. O motor Docker ainda não respondeu ao preflight e não há frame Figma conectado.
