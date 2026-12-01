# WebMaster — roadmap

Data: 2026-12-01. Substitui a ordem anterior. Fonte do escopo: [SPEC](SPEC.md); aprovações e propostas: [DECISIONS](docs/DECISIONS.md); andamento real: [PROJECT_STATUS](docs/PROJECT_STATUS.md).

## Fase 0 — Pesquisa e planejamento, concluída

Entregáveis: os 14 documentos obrigatórios, pesquisa das seis referências, Atomic/estilos/classes/variáveis, extensão MV3, Bridge instalado/upstream, MCP oficial/Abilities, modelo SaaS, UX preliminar, VPS/custos e plano de PoC.

Condição de conclusão: documentação consistente, fontes/limites explícitos e verificação de links/escopo. Nenhuma extensão, banco, servidor de preview, dependência ou ambiente remoto é implementado. Ao concluir, apresentar relatório e aguardar aprovação da F1.

## Fase 1 — Prova de conceito local, antes da plataforma

**Gate aprovado em 2026-12-01:** o responsável solicitou implementar o plano de execução. F1 em andamento; plano detalhado, casos e critérios estão em [PROOF_OF_CONCEPT](docs/PROOF_OF_CONCEPT.md).

Entregáveis: extensão local WXT/MV3 com biblioteca de fixtures, detecção/painel isolado, copiar/colar e inserir Atomic, captura, classes/variáveis, imagem persistente, responsividade, undo/redo conforme suporte, salvar/reabrir, frontend independente, caso híbrido e experimento com frame real via Bridge.

Não desenvolver autenticação, banco ou recursos comerciais nesta fase sem justificativa e aprovação. Instalar somente as dependências necessárias à extensão/testes autorizados. Usar laboratório próprio, nunca publicação em site de cliente por inferência.

Dependências: dois contextos de site para transporte, Free e Pro conforme disponibilidade, versões exatas, Figma Desktop/plugin conectado, frame autorizado e transporte local do Bridge restrito. Ausência de Pro/frame/ambiente é bloqueio explícito, não substituível por mocks.

Condição de saída: relatório com evidências reais e matriz por capacidade, incluindo Figma → Atomic → extensão → Elementor → frontend; decisão do responsável sobre avançar. Se inserção, design system ou mídia falhar, investigar o gargalo e apresentar alternativa concreta; não inverter Atomic First nem impor plugin WordPress silenciosamente.

## Fase 2 — Fundação da plataforma

**Gate: aprovação após a PoC.** Escolher versões e provedor de login, política inicial de contas/convites e fluxo de sessão da extensão. Não reabrir SaaS/Atomic/extensão como decisões pendentes.

Entregáveis: workspace justificado, Next/contratos, Postgres/Drizzle/migrações, isolamento/RBAC, sessões e revogação por dispositivo, armazenamento privado, API, auditoria mínima, Docker/HTTPS, CI e fundação visual com temas. Modelo em [DATA_MODEL](docs/DATA_MODEL.md).

Aceite: RF01/RF02 e requisitos transversais; dois workspaces e dois usuários pessoais não acessam recursos um do outro; runtime não contorna RLS; administrador oficial não vira administrador das bibliotecas privadas por default. Upload/recuperação têm desenho validado antes de conteúdo real. Infra usa os limites/recomendações de [INFRASTRUCTURE](docs/INFRASTRUCTURE.md).

## Fase 3 — Biblioteca central e projetos

**Gate: aprovação da F2 e navegação/estrutura visual.** Entregáveis: administração oficial, categorias aprovadas, catálogo, detalhe, pesquisa/filtros, screenshots e preview real sob demanda, implementações e revisões internas, favoritos/coleções, bibliotecas pessoais, clientes/projetos/tokens e assets.

Aceite: RF03–RF09 e RF14; direitos verificados, publicação segura, revisão ativa automática, restauração administrativa sem alterar sites anteriores, coleções privadas e preview Elementor identificado corretamente. Preparar pacote assistido de importação, sem depender de um conversor universal na interface.

Dependência crítica: estratégia de preview real precisa caber na operação. Se exigir ambiente dedicado não disponível, esse requisito permanece pendente; imagem ou HTML aproximado não fecha o módulo.

## Fase 4 — Extensão integrada

**Gate: aprovação da F3.** Entregáveis: sessão comercial e API, painel definitivo, categorias/pesquisa/coleções, cópia e inserção com resolução de mídia e tokens, captura pessoal, preservação/original/genérico/projeto, snippets/animações básicos.

Aceite: RF10–RF13 e RF15/RF16; revogação/expiração não vaza dados, origem não autorizada não recebe injeção, segredo não cruza para página, cancelamento não quebra sites. Testar permissões Chrome/Edge, estados de incompatibilidade e readback após mudanças. Dados do servidor não são lógica remota da extensão.

## Fase 5 — Acervo e validação do MVP

**Gate: aprovação da F4.** Importar designs próprios via Bridge, converter subconjunto homologado, revisar visual/responsivo, catalogar, criar primeiras coleções e usar em tarefas reais autorizadas da agência.

Proposta de amostra inicial: 20 componentes, cobrindo ao menos oito categorias, com Atomic, mídia, tokens e dois casos híbridos. Número é hipótese de piloto, não redução do conjunto de categorias aprovado. Adicionar mais conforme o acervo; não preencher a biblioteca com duplicatas fictícias.

Aceite: todos os RF do MVP e testes globais da SPEC, Free/Pro na matriz disponível com lacunas declaradas, backup/restauração, prova de independência e comparações visuais reais. Medir baseline e tarefas equivalentes de localizar/inserir/adaptar; economia de tempo é resultado a medir, sem promessa prévia de percentual.

Conclusão do MVP depende da existência de conversão assistida viável do Figma, inserção/captura reais e preview real, além da plataforma. Mocks e telas prontas não fecham essa fase. Responsável aprova o uso interno e próximo módulo; piloto interno não equivale a publicação nas lojas ou venda pública.

## Fase 6 — Expansão

Cada frente exige aprovação e escopo próprio. Priorizar pelo gargalo observado.

| Frente | Primeiro incremento e dependências |
| --- | --- |
| Conversor Figma | Aumentar cobertura determinística, diagnóstico e interface de publicação reaproveitando Bridge |
| Tools | Alterações em massa, inspeção, alinhamento, otimização, SEO e rastreamento, sem copiar conteúdo protegido |
| AI | Copy, tradução, diagnóstico/classificação e assistência de código; somente OpenAI/Anthropic, consentimento, custos e BYOK aprovado |
| Builder | Selecionar/reordenar seções e aplicar design system, sem competir com editor completo |
| Monetização | Catálogo de planos/limites, cobrança e distribuição comercial quando o fluxo principal estiver validado |
| Registry React | Código editável copiado/instalado via registry compatível com shadcn, com direitos e dependências |
| WebMaster MCP | Busca/contexto/implementações/tokens do acervo; reusar padrões/SDK antes de criar ferramentas próprias |
| Geração de sites | Briefing → biblioteca → composição → validação, com curadoria e controles de consumo |
| Plugin auxiliar | Somente operação comprovadamente impossível/inadequada na extensão e aprovação específica |

## Sequência e mudanças

```text
F0 → aprovação → F1 PoC → aprovação → F2 Fundação
   → aprovação → F3 Biblioteca → aprovação → F4 Extensão
   → aprovação → F5 Acervo/MVP → módulos selecionados de F6
```

A investigação de APIs e leitura de documentação pertence à F0; escrever extensão de teste pertence à F1. Não usar “spike” como justificativa para começar a PoC antes da aprovação. A autorização de uma fase não elimina os checkpoints ao concluir seus módulos: apresentar o resultado e aguardar a aprovação correspondente. Detalhes reversíveis dentro de módulo autorizado não exigem autorização repetida, mas não autorizam avançar ao próximo módulo.
