# Instruções para agentes — WebMaster

## Autorização vigente e leitura

O novo briefing de 2026-12-01 substitui o planejamento anterior. O responsável aprovou em seguida o plano de execução e solicitou implementá-lo. Estão autorizadas a **preparação operacional e a Fase 1 — PoC local**, incluindo extensão WXT, contratos, testes, extração/conversão assistida e laboratórios Docker próprios. Não implementar a plataforma comercial, autenticação/banco SaaS ou fazer deploy em VPS/clientes antes dos gates seguintes.

Leia README.md, docs/DECISIONS.md, docs/PROJECT_STATUS.md e documentos relevantes antes da tarefa. SPEC.md é fonte de requisitos; ARCHITECTURE.md de arquitetura; ROADMAP.md de sequência; documentos especializados evitam duplicação. Ao terminar cada módulo/fase, relatar o resultado e aguardar aprovação para o seguinte, conforme pedido explícito do responsável. Preserve autorizações posteriores e não peça novamente aprovação já dada.

## Coordenação e trabalho paralelo

- Este chat coordenador integra o trabalho. Usar até três frentes ativas além da coordenação: duas de implementação e uma de qualidade.
- Cada frente trabalha no worktree/branch atribuído e somente na sua área. Não alterar contratos, lockfile, migrações ou documentação de estado compartilhados sem coordenação.
- main contém entregas aprovadas; integration/fase-1 recebe a PoC por commits/PRs revisados. Não fazer merge em main ou push pela frente especializada.
- Retornar relatório final com commit, comandos, testes realmente executados, evidências e bloqueios. A coordenação lê o resultado; não é necessário enviar mensagem a outro chat.
- Conferir a quota antes de iniciar novo lote. Se restar menos de 50% da janela de **5 horas** do Codex, terminar uma unidade segura, produzir checkpoint e parar novas implementações Codex. A coordenação transfere ao Claude Code com assinatura existente. Não ativar API paga/créditos extras; janela semanal não aciona o limiar.
- Exceção posterior autorizada pelo responsável em 2026-12-01: enquanto a janela de cinco horas do Claude estiver indisponível, pode continuar a implementação Codex até 100% da janela de cinco horas. Conferir disponibilidade antes de novo lote; não acionar reset, crédito extra, overage ou API paga. Retomar o executor em uma unidade limpa, preservando checkpoints e o máximo de três frentes. Esta exceção substitui a parada aos 50% somente durante essa indisponibilidade.
- Laboratórios iniciais: Elementor Free e Free + PRO Elements, com origem/versões registradas. Provar compatibilidade com Pro oficial posteriormente, em ambiente separado; não confundir os providers.
- Google com convites foi escolhido para a F2; não implementar login na PoC.

## Decisões aprovadas

- SaaS comercial, com workspaces, biblioteca oficial e bibliotecas privadas; não reduzir a um produto de workspace único.
- Plataforma central + extensão Chrome/Edge/Chromium. Painel injetado no Elementor, não sidebar nativa do navegador. Plugin WordPress não é obrigatório; auxiliar exige justificativa e aprovação.
- Atomic First no Editor V4; widgets tradicionais nativos apenas quando necessários e Pro explicitamente identificado. Não voltar a clássico primeiro por conveniência.
- Reutilizar Figma MCP Bridge, ferramentas efetivamente disponíveis e fluxo assistido desde o MVP; não desenvolver MCP Figma do zero nem fork sem necessidade comprovada.
- Componentes inseridos são cópias locais editáveis. Atualizações/cancelamento do WebMaster não alteram nem quebram sites existentes.
- Categorias como navegação principal, clientes/projetos/design systems, light/dark/sistema e aprovação de identidade visual antes da interface definitiva.
- IA apenas OpenAI/Anthropic; BYOK requer proposta e aprovação, sem presumir crédito de API por assinatura de chat.
- VPS/domínio existentes e ausência de novos serviços pagos como prioridade; teto informado R$ 50/mês não autoriza contratação.

Não reabrir estas escolhas como perguntas pendentes. Mudanças exigem justificativa e decisão do responsável. Recomendações antigas de plugin principal, produto apenas interno, clássico primeiro ou Figma fora do MVP estão superadas.

## Domínio e arquitetura

Componente tem identidade neutra. Implementações e revisões internas são independentes, imutáveis quando publicadas; usuário comum utiliza a revisão ativa compatível. Não confundir revisão, manifesto, schema Elementor, versão de plugin e geração/capacidade do editor.

Manter monólito modular e adaptadores estreitos; não criar microsserviços, abstrações universais de UI, pastas vazias de módulos futuros, Redis/filas/banco vetorial ou serviços externos sem necessidade. Usar pnpm; adicionar Turborepo somente com ganho medido. PHP só após aprovação de plugin auxiliar.

MVP inclui conversão assistida Figma, captura pessoal, coleções, projetos/tokens, previews reais e recursos básicos de snippets/animações. Registry, MCP WebMaster, pagamentos, conversões universais e geração completa por IA ficam depois. Preservar a distinção entre MVP completo e PoC sem backend comercial.

## Segurança obrigatória

- Autorizar recursos no backend por usuário, workspace, biblioteca, papel e direito de acesso; UI escondida não protege. Oficial só por administrador da plataforma; captura nunca se publica automaticamente como oficial.
- Segredos SaaS ficam nos contextos privilegiados; chaves de IA somente no servidor quando autorizadas. Não coletar senhas/cookies WordPress nem enviá-los à central. Usar sessão/capacidades existentes via mecanismos adequados.
- Separar service worker, content script isolado/Shadow DOM e ponte MAIN. Shadow DOM não é cofre. Mensagens tipadas, remetente/origem/frame, comandos permitidos, limites e correlação; sem executor de script/URL genérico.
- Respeitar MV3: lógica da extensão empacotada, sem código remoto arbitrário. Snippet é conteúdo para cópia, não lógica a executar na extensão.
- Permissões mínimas, origem de site consentida, sem `<all_urls>`, `cookies` ou `debugger` por padrão. Não presumir detecção automática permanente com `activeTab` sozinho.
- Validar uploads/pacotes, quotas, ZIP traversal/expansão, HTML/SVG e referências externas. Não confiar em MIME ou checksum do cliente. Não executar payload no processo principal.
- Arquivo final contém bytes efetivamente validados, com chave nova imutável; staging e publicação idempotentes e reconciliáveis. Arquivos privados nunca viram públicos por conhecer o caminho.
- Assets, fontes, estilos e dependências necessários devem persistir no WordPress. URLs privadas/temporárias ou API WebMaster no frontend final reprovam independência.
- Não escrever `_elementor_data` diretamente nem manipular só o DOM renderizado para simular elementos reais. APIs internas ficam em adaptadores com detecção/testes por capacidade.
- MCP local nunca deve ser exposto à internet. O Bridge instalado0.0.22 usava listener curinga; na F1 recebeu ajuste local reversível para127.0.0.1 e helper temporário, ver docs/FIGMA_HERO_TEST.md. Confirmar o bind real antes de cada nova extração; atualização/reinício pode mudar o estado. Bind local não é autenticação de clientes. Usar o Bridge conforme pedido do responsável, sem trocar pelo MCP oficial por conveniência.
- Não enviar designs/dados de cliente à IA sem necessidade e consentimento aplicável. Não incluir segredos, arquivos privados ou assets pagos em logs, fixtures e commits.

## Figma, conversão e previews

Usar somente ferramentas presentes no inventário local. `list_files` vazio não comprova arquivo acessível. Não alterar originais Figma sem autorização; sugerir melhorias e trabalhar em cópia autorizada quando necessário.

Prioridade de conversão: fidelidade, responsividade, Atomic, estrutura/desempenho, editabilidade. Regras determinísticas primeiro; IA para assistência delimitada. Screenshot não contém os assets/fontes/semântica originais. Mobile inferido é adaptação, não reprodução de um design ausente.

Não substituir componentes por screenshot ou grande widget HTML. Distinguir screenshot, HTML aproximado, snapshot interativo gerado por Elementor e render Elementor ao vivo. Imagem ou HTML reconstruído não satisfaz preview real interativo.

## Pesquisa, testes e relatos

Separar fatos verificados, hipóteses e recomendações; citar fonte primária, data e limite. Marketing não é benchmark, issue é relato externo, fonte de branch não é API pública nem versão instalada. Não presumir licença dos designs a partir da licença de um website.

Na implementação autorizada, fixar versões e lockfile; migrations revisadas; Vitest para invariantes, integração real para permissões/storage/transações e Playwright para jornadas. Na PoC usar os casos de docs/PROOF_OF_CONCEPT.md, matriz com versões exatas, Free/Pro, Atomic/híbrido, classes/variáveis/mídia, salvar/reabrir, undo/redo e independência.

Não declarar integração validada por mocks, testes não executados, fidelidade total ou economia não medida. Bloqueios devem ficar em docs/PROJECT_STATUS.md. Conferir teclado, foco, semântica, contraste, responsividade e reduced motion além de screenshots.

Para alterações documentais, checar links/âncoras e coerência; não instalar toolchain para Markdown. Relatar em português claro o que mudou, evidências, riscos e próxima aprovação. Não fazer deploy, enviar mensagem a terceiros, contratar serviço, modificar Figma original ou publicar em cliente por inferência.
