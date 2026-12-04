# WebMaster — arquitetura

Data: 2026-12-01. Estado: proposta técnica alinhada às decisões aprovadas do novo briefing. [DECISIONS](docs/DECISIONS.md) é a fonte de verdade de aprovação; [SPEC](SPEC.md) define comportamento; integrações e operação possuem documentos próprios.

## 1. Monólito modular e clientes

A biblioteca é o núcleo. Um aplicativo central reúne interface, autenticação, autorização, serviços e API. A extensão é cliente público instalado no navegador; o Bridge permanece local e externo ao produto. Não criar microsserviços para cada nome conceitual.

```mermaid
flowchart LR
    Browser[Plataforma web] --> App[Monólito Next.js]
    UI[Painel injetado no Elementor] --> SW[Service worker da extensão]
    SW -->|HTTPS e sessão própria| App
    UI --> Adapter[Ponte mínima e adaptador Elementor]
    Adapter --> WP[Editor e APIs do WordPress autorizado]
    App --> DB[(PostgreSQL)]
    App --> Files[(Volume privado de arquivos)]
    Figma[Figma Desktop com plugin Bridge] --> Bridge[MCP local]
    Bridge --> Codex[Codex e pacote de importação]
    Codex -->|upload autenticado e explícito| App
```

Next/serviços/API são um deploy; banco e volume são infraestrutura. O fluxo local não exige acesso da VPS ao MCP nem portas públicas no desktop. Os sites finais recebem elementos, estilos, mídias e dependências locais; não consultam a central para funcionar.

## 2. Responsabilidades dos módulos

| Módulo conceitual | Responsabilidade e incremento inicial |
| --- | --- |
| Platform | Identidade, sessões web/extensão, workspaces, permissões, entitlements simples, auditoria e administração |
| Library | Identidade neutra, categorias, componentes, publicação, revisões internas, favoritos e coleções |
| Extension | Detecção, sidebar injetada, copiar/colar, inserir, capturar e adaptar estilos via adaptadores |
| Figma Integration | Reutilizar Bridge, inventariar ferramentas e gerar/importar pacotes assistidos |
| Conversion Engine | Regras determinísticas do subconjunto homologado; relatório de perdas e validação real |
| Design System | Tokens versionados por projeto e mapas para classes/variáveis nativas do destino |
| Projects | Clientes, projetos, contatos, identidade e vínculo explícito de projeto ao site/documento |
| Assets | Arquivos privados, licenças, uploads, sanitização, variantes e transporte ao WordPress |
| Animations | Catálogo básico de presets homologados, reduzindo movimento e instalando dependências locais |
| Snippets | Armazenar, documentar e copiar código; sem execução automática |
| Tools | Primeiro somente operações que sustentam inserção/adaptação; ferramentas avançadas após MVP |
| Builder | Futuro compositor de seções; não substitui Elementor |
| AI | Assistência progressiva, somente OpenAI/Anthropic e com consentimento/controle de consumo |
| Registry / MCP | Futuros canais de distribuição do acervo; distintos do Bridge e do MCP Elementor |

Começar com pastas e funções pequenas, não frameworks internos. Pacotes compartilhados só com consumidor real. PHP não integra a solução principal; eventual plugin auxiliar depende de aprovação específica.

## 3. Avaliação da stack

As capacidades documentadas e links estão em [RESEARCH](docs/RESEARCH.md#fontes-técnicas). Versões exatas serão fixadas no início de cada fase autorizada, com compatibilidade testada, sem assumir que “latest” é homologado.

| Escolha | Recomendação e justificativa | Alternativa/limite |
| --- | --- | --- |
| TypeScript + React | Contratos tipados e UI compartilhável entre web/extensão | Validar tudo em runtime; não compartilhar módulos server-only com extensão |
| Next.js em Node LTS | Web e API no mesmo processo; self-hosting na VPS | SPA/Vite + outro backend duplica operação; não há razão atual para Nest/Express separado |
| Tailwind + shadcn/ui | Tokens de interface e componentes selecionados mantidos no projeto | CSS Modules é alternativa; não importar kits pagos ou criar marca definitiva sem aprovação |
| WXT + Manifest V3 | Recomendado para PoC local e extensão; build, entrypoints e integração com React | WXT não elimina regras/limitações do navegador. MV3 é requisito, não solução para APIs Elementor instáveis |
| PostgreSQL + Drizzle | Relações, migrações SQL revisáveis, transações e isolamento por políticas | Prisma é alternativa por experiência da equipe. Banco compartilhado com limites por workspace; sem banco por cliente |
| Zod | Schemas de manifesto/API/mensagens e inferência de tipos | Schema tipado não sanitiza HTML/SVG nem torna código seguro |
| pnpm | Workspace web/extensão e contratos quando usados | Turborepo adiado até existir benefício medido de cache/orquestração |
| Vitest / Playwright | Regras e parsers em unidade; integração/E2E no navegador real | Mocks não validam inserção, mídia, classes ou persistência Elementor |
| Docker Compose | App, banco e proxy reproduzíveis na VPS | Não executar builds pesados, CI e renderização concorrente no host de 1 vCPU |
| Figma Plugin API / Bridge | Preservar a solução existente e adicionar adaptador de importação | Não criar servidor Figma nem fork antes de demonstrar lacuna |
| MCP TypeScript SDK | Já integra o Bridge; avaliar quando WebMaster MCP for autorizado | Não instalar no WebMaster apenas para planejar um módulo futuro |
| CSS / recursos nativos / GSAP / Motion | Priorizar nativo e CSS; bibliotecas somente para presets que exigirem | GSAP possui licença específica e restrições para certos construtores visuais; não tratá-la como MIT. Avaliar antes da distribuição |
| Auth | Candidato: Better Auth com sessões persistidas e provedor de login aprovado | Protocolo da extensão e recuperação precisam de spike na F2. Não implementar OAuth/criptografia próprios. Provedor ainda não escolhido |
| Arquivos | Filesystem privado em volume e adaptador estreito de escrita/leitura/exclusão/metadados | S3 é substituível depois. MinIO ou serviço externo não são obrigatórios e aumentariam operação agora |

Não adicionar Redis, bancos vetoriais, fila externa, Kubernetes, billing completo ou serviço de busca sem necessidade medida.

## 4. Domínio neutro, revisões e pacotes

Componente representa o design. Implementações são Elementor Atomic, híbrida/tradicional ou, futuramente, HTML/React. Cada implementação tem revisões internas imutáveis, requisitos, assets e evidências. O usuário comum usa a revisão ativa compatível, sem gerenciar semver manualmente.

O manifesto neutro relaciona representações; não é árvore universal de UI. Separar versão do pacote/manifesto, revisão interna, schema do payload, versão do Elementor e capacidades do editor. Estrutura intermediária restrita à conversão só nasce onde uma regra precisar dela.

Pacote de importação proposto: manifesto + snapshot de origem + payloads + assets + tokens + screenshots + relatório. Caminhos são relativos, arquivos têm SHA-256, origem/licença e limites. ZIP é apenas transporte: rejeitar path traversal, symlinks, expansão excessiva e entradas desconhecidas. Importação valida em staging e nunca executa scripts do pacote.

Oficial e privado não são flags de frontend. O backend resolve biblioteca, titularidade, associação ativa e direito de acesso. Uma captura vai para biblioteca pessoal; promovê-la a oficial é outra ação, restrita à administração e com curadoria de direitos.

## 5. Fronteiras da extensão

| Contexto | Responsabilidade | Dados que não devem atravessar a fronteira |
| --- | --- | --- |
| Service worker | Sessão WebMaster, acesso HTTPS à API, permissões e downloads autorizados | Não expor bearer/refresh token à página ou ao content script sem necessidade |
| Content script isolado + Shadow DOM | Painel, estado visual e comandos tipados da interface | Não guardar chaves de IA ou credenciais WordPress |
| Ponte MAIN world | Ler capacidades e chamar operações específicas do editor/WordPress | Não receber executor de código, URL arbitrária, token SaaS ou proxy genérico de API |
| Página WordPress | Sessão e capacidades nativas; edição e upload no próprio site | Não enviar cookies/nonces/senhas do WordPress à central |

Shadow DOM isola estilos, não protege segredos contra a página. Origem, remetente, tab/frame, schemas, tipos de mensagem, limites, correlação e timeouts são necessários; um nonce da ponte não autentica uma página hostil. A ponte não pode solicitar livremente operações privilegiadas ao worker. O worker aceita somente mensagens internas da extensão, remetentes e origens autorizados, sem comunicação externa ampla.

Permissões propostas: `storage`, `scripting` e `activeTab`; permissão opcional por origem de site para detectar automaticamente após consentimento. `activeTab` sozinho exige invocação e não concede presença automática permanente. Clipboard e captura somente com ação apropriada. Evitar `<all_urls>`, `cookies`, `debugger`, interceptação ampla de tráfego e sidebar nativa como superfície principal.

Código da lógica/adaptadores é empacotado na extensão. A central entrega dados e artefatos, nunca JavaScript remoto que mude a lógica da extensão. Snippets são texto para cópia; aplicar código exige ação explícita, ambiente de destino conhecido e fluxo distinto de validar/inserir elementos.

## 6. Sessões, autorização e isolamento

Web usa biblioteca mantida, cookies HttpOnly/Secure e proteção CSRF/origem. Extensão é cliente público: não possui client secret embutido. Recomenda-se fluxo de autorização pelo navegador com PKCE e sessões de dispositivo revogáveis, usando recursos suportados pela biblioteca; confirmar implementação antes de selecionar o provedor. A API de identidade do Chrome é uma opção documentada, não integração já pronta.

Preferir acesso de curta duração em armazenamento de sessão restrito a contextos confiáveis; não usar sincronização do navegador para segredos. Persistência de refresh token é decisão explícita de risco, não simulação de criptografia com chave embutida. Revogação por dispositivo é verificada no backend. Na PoC não há login nem token comercial.

Serviços server-only verificam identidade, workspace, papel, escopo da biblioteca e entitlement em cada recurso. DTOs mínimos, consultas parametrizadas, cache com chave de usuário/workspace e nenhuma URL pública de arquivo privado. CORS permite somente origens previstas; CORS não substitui autenticação e a origem de uma extensão não é segredo.

Proposta de defesa adicional: RLS nas tabelas de domínio privadas e papel de runtime sem bypass/posse das tabelas, com contexto de transação. Processos administrativos da biblioteca oficial são separados e auditados; não confiar em flag administrativa enviada pelo cliente. Confirmar RLS/pooling em testes antes de alegar isolamento. Modelo completo em [DATA_MODEL](docs/DATA_MODEL.md).

LGPD: minimizar coleta, inventariar finalidades/bases legais, disponibilizar política e fluxo de acesso/exclusão/exportação, definir retenção e agentes de tratamento. Não prometer conformidade por adicionar um banner. Dados de designs/clientes não são enviados a provedores de IA sem necessidade e consentimento aplicável. Avaliação comercial/jurídica antecede distribuição pública.

## 7. Arquivos, mídia e independência

Upload autenticado → staging privado → limites/decodificação/sanitização → persistência dos bytes validados em chave final nova → referências em transação → publicação após evidências. Nome original nunca define caminho físico. Arquivos finais são imutáveis e inacessíveis ao upload anterior; banco/filesystem não compartilham transação, portanto finalização é idempotente e há reconciliação de órfãos.

Limites de partida, a ajustar com fixtures: pacote 25 MiB comprimido/100 MiB expandido e 500 entradas; payload 5 MiB/5.000 nós/profundidade 50; imagem 8 MiB/25 megapixels; SVG 1 MiB com sanitização específica. Snippets não são executados. Falha não deixa componente visível sem arquivos ou versão parcialmente ativa.

Mídia selecionada é baixada pela extensão autorizada e enviada ao WordPress pelos mecanismos same-origin/capacidade do usuário; mapear novo attachment ID e URL. Fonte/estilos/scripts necessários ficam no site com direito de distribuição. Não inserir URL temporária ou privada do WebMaster no site final; publicação exige auditoria de rede e desligamento da plataforma/extensão. Detalhes e bloqueios reais em [ELEMENTOR_INTEGRATION](docs/ELEMENTOR_INTEGRATION.md).

## 8. Previews e segurança de execução

Catálogo usa screenshots otimizados/lazy loading. Detalhe carrega um preview sob demanda em origem separada, sem cookies de administração, sandbox e CSP. Não renderizar payload Elementor diretamente em React nem executar código arbitrário dentro da plataforma autenticada.

Tipos explícitos: screenshot, HTML aproximado, snapshot interativo do frontend gerado pelo Elementor e render Elementor ao vivo. Somente os dois últimos, quando validados no ambiente correspondente, satisfazem o preview real interativo do MVP. Um snapshot deve incorporar assets/dependências e provar suas interações; se precisar de backend dinâmico, usar ambiente real ou marcar incompatibilidade. HTML reconstruído e imagem não substituem esse aceite.

O runtime de preview é ferramenta de renderização, não outro backend do domínio. A escolha entre snapshots homologados gerados localmente e ambiente Elementor dedicado passa pela PoC/capacidade da VPS. Não iniciar um WordPress/renderer pesado permanente no host sem medir. [INFRASTRUCTURE](docs/INFRASTRUCTURE.md) descreve alternativas e gate; a obrigação de preview real não foi removida.

## 9. Contratos e diretórios futuros

Web chama serviços diretamente no processo; API `/api/v1` existe para extensão e importação autenticada. Primeiros contratos: catálogo por escopo/categoria, detalhe e revisão compatível, entrega de artefatos, captura pessoal, clientes/projetos/tokens, coleções/favoritos e sessões de extensão. Mutações exigem autorização, revisão otimista e idempotência onde há repetição. Erros têm código, mensagem segura e request ID. Não abrir endpoint de execução de código.

Estrutura alvo: contratos, extensão, importador assistido e laboratório local foram iniciados na F1. Os demais módulos permanecem futuros; progresso real em PROJECT_STATUS.md:

```text
web-master/
├── README.md, AGENTS.md, SPEC.md, ARCHITECTURE.md, ROADMAP.md
├── docs/                         # os nove documentos especializados desta entrega
├── apps/
│   ├── extension/                # primeiro código autorizado na F1, WXT/MV3
│   │   ├── entrypoints/          # worker, content script e ponte restrita
│   │   ├── features/             # painel, catálogo, inserção e captura
│   │   └── adapters/elementor/    # capacidades, família/versão e operações
│   └── web/                      # somente na F2, Next.js
│       └── src/{app,modules,components,server}/
├── packages/
│   ├── contracts/                # schemas/DTOs realmente compartilhados
│   └── elementor/                # validação/conversão pura quando compartilhada
├── database/{schema,migrations}/ # somente na F2
├── tests/{fixtures,e2e}/          # dados próprios autorizados
├── infra/                        # Compose/deploy após autorização
└── pnpm-workspace.yaml           # workspace inicial da F1
```

Não criar pastas de todos os módulos, servidor MCP, plugin WordPress ou pacote UI apenas para completar a árvore. A PoC pode começar só em extensão, sem banco/web. CI/deploy, custos, backups e observabilidade têm fonte de verdade em [INFRASTRUCTURE](docs/INFRASTRUCTURE.md).
