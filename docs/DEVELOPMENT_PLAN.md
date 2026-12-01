# Plano de execução do MVP

Aprovado pelo responsável em 2026-12-01 com a instrução de implementar. Fonte de requisitos: SPEC.md; próximos módulos continuam sujeitos à aprovação ao concluir cada entrega.

## Equipe e integração

A coordenação mantém contratos, dependências/lockfile, estado, revisão e integrações. Chats especializados: Extensão/Elementor, Figma/Conversão, Plataforma/Dados, Interface/Experiência, Qualidade/Segurança e Infraestrutura/Entrega, criados sob demanda.

Até três frentes simultâneas além da coordenação: duas implementam e uma revisa/testa. Escritas em worktrees/branches próprios; globals dos laboratórios e documentos Elementor têm um operador por vez. main permanece estável; branches de módulo entram em integration/fase-N após revisão. Squash por entrega e merge da fase aprovada para main, sem reescrever o histórico publicado.

## Etapas

| Etapa | Entrega | Gate |
| --- | --- | --- |
| Preparação | Plano, instruções, contratos mínimos, worktrees, Docker/Bridge e preflight Claude | Ferramentas/ambientes reais e bloqueios registrados |
| F1 | Extensão local, copiar/colar e botão, captura técnica, pacote Figma, seção Atomic/híbrida e testes | Critérios de PROOF_OF_CONCEPT; sem auth/banco SaaS |
| F2 | Next, banco, Google com convites, isolamento, arquivos, API, CI e temas | Sessões e dois workspaces isolados; aprovação |
| F3 | Biblioteca, administração, categorias, favoritos/coleções, clientes/projetos/tokens e previews reais | Jornadas com dados reais e publicação segura; aprovação |
| F4 | Extensão com API/sessão, inserção/captura/adaptação e snippets/animações básicos | Editabilidade, segurança e independência; aprovação |
| F5 | 20 componentes curados em pelo menos oito categorias, dois híbridos, Pro oficial e piloto | Requisitos MVP, backup/restore, uso real e aceite final |

Entrega final: MVP operável na VPS e validado na agência, extensão instalável e versão identificada. Lojas, cobrança, marketplace, registry/MCP próprios e geração universal por IA permanecem posteriores.

## Decisões operacionais aprovadas

- Três frentes isoladas, com papéis e branches.
- Login Google e convites no primeiro piloto, somente a partir da F2.
- Docker local: Free e Free + PRO Elements no início; ambiente Pro oficial separado na homologação posterior.
- Artefatos, globals e mídia devem ser transportados ao site; sem API/URL privada WebMaster no frontend publicado.
- Preview é frontend Elementor interativo homologado, sob demanda; imagem/HTML aproximado não substituem validação.
- Claude Code usará assinatura existente; sem compra/API/crédito extra automático.

## Quota e continuidade

Consultar a janela de cinco horas antes de distribuir tarefas, após lotes e no máximo a cada cinco minutos de supervisão ativa. Ao detectar menos de 50% restante, não iniciar novas implementações Codex; recolher checkpoint e transferir os mesmos papéis a sessões Claude Code locais, mantendo três frentes no total. Reavaliar o executor no próximo módulo; não trocar no meio de uma edição.

Checkpoint: tarefa/aceite, worktree/branch/base/commit, arquivos alterados, comandos e testes, resultado, pendências e próximo passo. Guardar material operacional sensível somente na área local ignorada; o repositório recebe síntese sem segredos. Sessões Claude não herdam automaticamente MCPs do Codex.

Claude exige login prévio da assinatura. Se indisponível, preservar o checkpoint e registrar bloqueio; não continuar consumindo a reserva em novas implementações nem ativar cobrança alternativa. Coordenação/checagens seguras podem continuar. Monitoramento existe somente enquanto o coordenador está ativo.

## Pré-requisitos e honestidade dos testes

Docker estava instalado, mas com motor inacessível; Claude estava sem login; Bridge sem arquivo conectado. Preparar o que for independente e pedir somente referência/autenticação necessárias. O listener Bridge precisa ficar restrito ao host antes de extrair conteúdo privado. Não instalar Pro Elements/Pro em cliente nem alterar arquivos originais Figma.

Resultados de Free, PRO Elements e Pro oficial são matrizes distintas. Nunca detectar Pro oficial apenas pela constante de versão que um fork também pode definir. Gates não são fechados com mocks ou nomes de testes sem execução.

## Exceção temporária de executor — 2026-12-01

Após o checkpoint por limite Claude, o responsável autorizou explicitamente continuar usando a janela de cinco horas do GPT/Codex até 100% enquanto a janela de cinco horas do Claude estiver indisponível. A regra de parada aos 50% fica suspensa nesse intervalo. Consultar disponibilidade antes de novo lote e preservar as mesmas áreas, testes e gates; sem reset, créditos extras, overage ou API paga. Transição somente entre unidades limpas, nunca com dois escritores na mesma frente.
