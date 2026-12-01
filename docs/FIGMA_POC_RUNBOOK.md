# Figma → Elementor Atomic — runbook e checkpoint da F1

Atualizado em 2026-12-01 (America/Sao_Paulo). Frente Figma/Conversão, com preparação e F1 autorizadas. **Implementação não iniciada:** o preflight de quota encontrou 49% restantes na janela de cinco horas, abaixo do limite operacional aprovado. Este documento preserva o trabalho para continuidade pelo Claude Code com assinatura existente; não comprova conversão nem integração real.

## 1. Checkpoint desta frente

| Campo | Estado verificado |
| --- | --- |
| Worktree | `C:\Users\henri\.codex\worktrees\8beb\web-master` |
| Branch solicitada | `feat/poc-figma` |
| Base | `afed06d`, recebida de `integration/fase-1` |
| Arquivos de produto alterados | Nenhum; `packages/figma-import/` ainda não existe |
| Entrega deste checkpoint | Somente este runbook; o hash da entrega consta no relatório Git da frente |
| Quota no preflight | `get_usage_limits`: janela `primary` de 300 minutos, 51% usados / 49% restantes; semanal não determina a parada |
| Reset informado pelo serviço | 2026-12-01 às 22:31:53, America/Sao_Paulo; não significa implementação agendada nem autorização para compra de créditos |
| Executor de continuidade | Claude Code com assinatura existente, a ser assumido pela coordenação; login não verificado por esta frente |
| Frame real | Ausente na entrada desta tarefa; nenhuma consulta de arquivo/frame executada nesta frente |
| CLI e testes do importador | Não criados, não executáveis e não executados |

Regra aplicável: [AGENTS — Coordenação e trabalho paralelo](../AGENTS.md#coordenação-e-trabalho-paralelo) determina que, abaixo de 50% restantes da janela de cinco horas, a frente termine uma unidade segura, produza checkpoint e pare novas implementações Codex. A continuidade operacional está no [plano de execução](DEVELOPMENT_PLAN.md#quota-e-continuidade). Não é necessário pedir novamente aprovação da F1.

Esta frente não altera [PROJECT_STATUS](PROJECT_STATUS.md), que é propriedade da coordenação. Ao integrar o checkpoint, a coordenação deve registrar ali a parada por quota, a ausência de CLI e a continuidade pendente; não classificar o módulo como entregue.

## 2. Escopo autorizado para a continuidade

Escrita restrita a `packages/figma-import/**` e a este arquivo. Contratos, raiz, lockfile, documentação de estado compartilhado, main e remotos ficam sob coordenação. A frente retorna um commit local para revisão; não faz merge ou push. Base documental obrigatória:

- [README](../README.md), [decisões](DECISIONS.md) e [estado](PROJECT_STATUS.md).
- [Plano de execução](DEVELOPMENT_PLAN.md), [Figma/Bridge](FIGMA_INTEGRATION.md) e [casos da PoC](PROOF_OF_CONCEPT.md).
- [Contratos existentes](../packages/contracts/src/index.ts), em especial `PocComponent` e `parsePocComponent`.
- [Integração Elementor](ELEMENTOR_INTEGRATION.md) e [requisitos visuais RF14](../SPEC.md#rf14--validação-visual-e-responsiva).

Objetivo pendente: CLI local assistida que consuma snapshots retornados pelo Bridge existente, normalize apenas o subconjunto necessário e gere um `PocComponent` com uma seção Elementor Atomic editável. Limitar a Auto Layout linear, texto, botão e imagem quando houver dados suficientes; diagnosticar recursos ausentes ou sem mapeamento. Sem árvore universal, screenshot de página como conteúdo, widget HTML gigante, backend comercial ou autenticação.

## 3. Primeiro lote para o executor que assumir

1. Confirmar branch/base e propriedade de escrita; ler as instruções vigentes. Se o executor for Codex, consultar a janela de cinco horas antes de qualquer nova implementação; se for Claude, confirmar login da assinatura sem ativar API paga. Não iniciar outro executor nesta frente enquanto o anterior estiver escrevendo.
2. Conferir Node 24 e pnpm pelas versões declaradas na raiz. Criar somente o pacote necessário, com `@webmaster/contracts: workspace:*` e dependências de teste/versionamento explícitas conforme a raiz; a coordenação consolida o lockfile. Não inventar comandos executáveis neste runbook antes de existirem e serem testados.
3. Inventariar as ferramentas Bridge efetivamente disponíveis no executor e ler seus schemas. Sessões Claude não herdam automaticamente os MCPs do Codex. Preservar snapshots JSON locais já autorizados como alternativa de entrada assistida, sem instalar/forkar outro Bridge.
4. Investigar fontes oficiais do Elementor Atomic e fixar a versão/commit consultado para os elementos e propriedades realmente gerados. Registrar data, caminhos e limites. Esta frente ainda não fez essa pesquisa de implementação; nomes de props não foram homologados. Fonte de branch não equivale a API pública ou versão instalada.
5. Implementar parser de snapshot, diagnóstico, conversão restrita e CLI. Validar o pacote final com `parsePocComponent`; validação estrutural do contrato não demonstra que o documento renderiza no Elementor. Toda saída inicial mantém `evidence.status: unverified`.
6. Criar fixtures sintéticas claramente rotuladas e testes Vitest de regras e rejeições; executar typecheck e testes. Anotar comandos reais, versões, resultado e caminhos de evidências neste documento, sem substituir testes reais por mocks de integração.
7. Retornar commit e relatório para a coordenação, preservando bloqueios. Quando houver frame e laboratório, executar o fluxo real abaixo antes de qualquer alegação de conversão validada.

## 4. Entrada e diagnóstico a implementar

Preservar proveniência explícita: ferramenta/opções, versão conhecida do par Bridge/plugin, data, arquivo e nó selecionados, caráter sintético ou real. Não presumir que a resposta resumida de `get_design_context` contenha todos os campos de `get_node`, estilos ou variáveis. Não inferir compatibilidade de snapshot sem examinar os dados reais serializados.

O contrato atual aceita origem `synthetic`/`figma`/`elementor`, documento Elementor, assets relativos com SHA-256, tokens, requisitos e evidências. Ele não valida profundamente a árvore Elementor. Diagnóstico detalhado e metadados adicionais podem ficar em arquivo local ao lado do pacote, sem alterar o contrato compartilhado por conta própria. Registrar separadamente erros que impedem geração e perdas que exigem revisão manual.

| Dado | Regra e lacuna obrigatória |
| --- | --- |
| Auto Layout | Mapear apenas linear comprovado; denunciar ausência, posicionamento absoluto, layout não suportado e dados insuficientes |
| Texto | Preservar conteúdo editável e propriedades suportadas; denunciar fonte/peso ausente, estilos mistos e semântica inferida |
| Botão | Exigir indicação assistida quando semântica/ação não estiverem presentes; não inventar URL ou navegação |
| Imagem | `imageHash` ou screenshot não é arquivo original; listar originais não recuperados e distinguir derivado autorizado |
| Assets | Caminhos relativos seguros, bytes e hash conferidos, limites e formatos; nenhuma URL temporária/privada como mídia final |
| Fontes | Listar famílias/pesos e binários não fornecidos; não presumir licença ou extrair fonte do sistema |
| Tokens | Preservar apenas valores/vínculos disponíveis; registrar aliases/modos/definições ausentes |
| Mobile | Referência ausente resulta em adaptação declarada, nunca reprodução de um frame inexistente |
| Não suportado | Listar nós/propriedades ignorados e impacto; não achatá-los silenciosamente em imagem ou HTML |

Testes pendentes devem cobrir mapeamento linear e conteúdo editável, campos ausentes, preservação da origem sintética, diagnósticos de fontes/assets/mobile, nós e estruturas sem suporte, limites de entrada e caminhos inválidos. Validar que `lab-verified` nunca nasce automaticamente de geração ou aprovação do schema.

## 5. Fluxo real, dependente de ambiente e frame

1. A coordenação valida restrição do transporte Bridge ao host e compatibilidade servidor/plugin antes de usar dados privados. O listener curinga documentado não foi corrigido ou reavaliado nesta frente. Não expor MCP por túnel, internet ou VPS.
2. O usuário indica URL e conecta arquivo/frame próprio autorizado. Consultar ferramentas de leitura presentes, escolher explicitamente arquivo/nó e guardar snapshot limitado na área local ignorada. Lista vazia não comprova acesso. Não alterar o original Figma.
3. Recuperar dados/estilos/variáveis e assets somente por capacidades comprovadas. Registrar lacunas, licenças e o que foi fornecido manualmente; screenshot serve de referência visual, sem substituir conteúdo editável.
4. Executar a CLI quando implementada e revisar pacote/diagnóstico. Saída não renderizada permanece `unverified`. Guardar dados privados e evidências locais fora dos commits.
5. Entregar pacote à frente Extensão/Elementor. Importar em laboratório com versões exatas e capacidades conhecidas, com mídia/fontes persistidas no WordPress. Testar edição pelo painel nativo, salvar/reabrir, transporte e independência. Não escrever `_elementor_data` diretamente.
6. Comparar geometria, tipografia, cores, mídia e responsividade com a referência nas larguras da PoC, além de foco, teclado, semântica, contraste e reduced motion aplicáveis. Registrar adaptações e casos não executados.
7. Associar resultados aos casos T03–T08 e T11–T18 de [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md#7-casos-de-teste), em especial T14. Resultados Free, PRO Elements e Pro oficial são separados; ausência de laboratório/Pro não vira sucesso presumido.

## 6. Evidências e bloqueios deste checkpoint

Executado nesta frente: leitura das instruções/documentos/contratos; inspeção local de `git status --short --branch`, `git log -3 --oneline` e arquivos de configuração; consulta de quota; criação de `feat/poc-figma`; preparação deste documento. As verificações documentais e o commit devem constar no relatório final com seus resultados reais.

Verificação documental local executada com Python, sem instalar ferramenta: 13 links locais/âncoras válidos, nenhum fence aberto ou caractere de substituição. Nova consulta após o lote documental: 57% usados / 43% restantes na janela de 300 minutos, mantendo a parada de implementação.

Não executado: pesquisa nova de fonte oficial Atomic; chamadas Bridge; extração de frame/assets; implementação de parser/conversor/CLI; instalação de dependências; testes Vitest/typecheck; importação Elementor; verificação visual; persistência/independência; autenticação Claude; mudança de configuração Bridge; deploy.

Bloqueios para concluir o módulo: executor disponível conforme política de quota; pesquisa e implementação Atomic pendentes; frame Figma autorizado ainda não conectado na entrada; transporte Bridge a validar antes de conteúdo privado; laboratório real e evidências sob coordenação. O checkpoint não fecha F1 nem solicita avanço de fase.
