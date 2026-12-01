# Checkpoint — frente Extensão e Elementor

Data: 2026-12-01, America/Sao_Paulo.

## Estado e motivo da parada

Preparação inicial somente. **Não há extensão implementada nem integração Elementor validada nesta frente.**

- Worktree: `C:\Users\henri\.codex\worktrees\3829\web-master`.
- Branch criada: `feat/poc-extension`.
- Base recebida: `afed06d`, integração da Fase 1.
- Área autorizada de escrita: `apps/extension/**`; contratos, raiz, lockfile, infraestrutura e estado compartilhado pertencem à coordenação.
- Quota inicial consultada: 48% consumidos / 52% restantes da janela de 300 minutos.
- Segunda consulta, após leitura e investigação: 52% consumidos / **48% restantes**. A janela semanal não determinou a parada.
- Aplicada a instrução de AGENTS.md: concluir unidade segura, produzir checkpoint e parar novas implementações Codex abaixo de 50% restante. Não foi iniciada implementação antes dessa segunda consulta.
- Continuidade prevista pelo plano: Claude Code com assinatura existente, operado pela coordenação; não ativar API paga/créditos extras.

## Leituras e investigação realizadas

Lidos AGENTS.md, README.md, docs/DECISIONS.md, docs/PROJECT_STATUS.md, docs/DEVELOPMENT_PLAN.md, docs/PROOF_OF_CONCEPT.md, docs/ELEMENTOR_INTEGRATION.md, packages/contracts/src/index.ts e manifests do workspace. Consultados os trechos iniciais de SPEC.md e ARCHITECTURE.md. Lida a skill local `uncodixfy` antes de qualquer frontend; nenhum frontend foi escrito.

Fontes primárias consultadas em 2026-12-01:

- [WXT — content scripts](https://wxt.dev/guide/essentials/content-scripts.html): documentação identifica a versão 0.21.5 e descreve `createShadowRootUi`, `cssInjectionMode: 'ui'`, isolamento opcional de eventos e cleanup. Consulta documental; não houve build nem teste de navegador.
- [Elementor — get-local-clipboard-elements.ts, commit fixado](https://github.com/elementor/elementor/blob/ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9/packages/packages/core/editor-canvas/src/utils/get-local-clipboard-elements.ts): a função consulta `elementorCommon.storage.get().clipboard.elements` quando o tipo de storage é `localstorage`. É indício de implementação interna; não comprova contrato público, mecanismo de escrita, seleção atual, portabilidade Atomic ou versão instalada no laboratório.

Nenhuma assinatura de inserção por comando foi validada. Não presumir `$e.run` ou outro símbolo como integração funcional sem investigar a implementação e testar alteração real do modelo.

## Comandos e resultados observados

| Comando/verificação | Resultado |
| --- | --- |
| `git status --short` | Sem alterações na entrada |
| `git branch --show-current` | Base recebida sem branch ativa nomeada |
| `git log -1 --oneline` | `afed06d chore(poc): iniciar coordenacao e contratos da fase 1` |
| `git switch -c feat/poc-extension` | Branch criada com sucesso |
| `node --version` | `v24.11.1` |
| `pnpm --version` | Falhou; Corepack tentou obter pnpm 12.25.1 e o Node informou `MODULE_NOT_FOUND` para o `bin/pnpm.cjs` no cache Corepack |
| Leitura de `tsconfig.base.json` e listagem de `apps` | Não existiam antes deste checkpoint; a ausência não é defeito da extensão |

Não houve instalação de dependências, edição de lockfile, testes Vitest/Playwright, typecheck, build, acesso a editor real, captura, clipboard, inserção, publicação ou deploy. Este checkpoint não fecha casos T01–T19 da PoC.

## Próxima unidade para o executor autorizado

1. Confirmar a continuidade pela coordenação e ler também CLAUDE.md/instruções aplicáveis ao novo executor. Reparar o acesso ao pnpm em coordenação, sem mudar silenciosamente a versão fixada na raiz.
2. Criar WXT/MV3 e consumir `@webmaster/contracts`. Versões informadas pela coordenação: WXT 0.21.5, módulo React 1.2.2, React/react-dom 19.3.1, TypeScript 7.0.2 e Vitest 5.1.2; verificar instalação/compatibilidade efetivas. A coordenação consolida o lockfile.
3. Implementar painel neutro em Shadow DOM e ciclo abrir/fechar/cleanup/foco. Restringir matches a localhost/127.0.0.1 e somente páginas do editor, com top frame, permissões mínimas, nenhuma credencial e nenhuma lógica remota.
4. Separar worker, contexto isolado e ponte MAIN. Mensagens fechadas e limitadas, validação de remetente/origem/frame, correlação e timeout; nunca executor genérico de script ou URL. Shadow DOM e nonce de ponte não autenticam página hostil.
5. Investigar as versões instaladas nos laboratórios. Identificar Free, PRO Elements e Pro oficial separadamente; constante de versão Pro isolada não prova provider oficial. Falhar explicitamente quando não houver evidência.
6. Obter fixture Atomic de export nativo ou conversão comprovada. O contrato compartilhado valida formato do pacote, não segurança/conteúdo/capacidade do payload Elementor. Não inventar schema nativo só para habilitar o botão.
7. Validar clipboard e comando nativo real, captura da árvore/seleção, globals e mídia por capacidade. Nunca gravar `_elementor_data`, reconstruir apenas DOM frontend ou substituir seção por screenshot/widget HTML gigante.
8. Executar invariantes e jornadas reais conforme docs/PROOF_OF_CONCEPT.md. Registrar matriz exata, readback, salvar/reabrir, undo/redo, independência e estados bloqueados; mocks não homologam integração.

Bloqueios a incorporar pela coordenação em docs/PROJECT_STATUS.md: quota de cinco horas abaixo do limiar antes da implementação; pnpm via Corepack indisponível nesta execução; mecanismo de inserção/captura ainda não validado; laboratórios e matriz real não inspecionados por esta frente. Não reabrir decisões de produto aprovadas nem pedir novamente autorização para a Fase 1.
