# Verificação nativa do painel — 2026-12-01

Unidade da frente Extensão/Elementor, branch `feat/poc-extension`, base `28caa28`. **Painel de diagnóstico verificado em quatro combinações reais; F1 continua incompleta.** A matriz sanitizada está em [evidence/native-panel-2026-12-01.json](evidence/native-panel-2026-12-01.json).

## Resultado

| Navegador real, headless | Site A — Free 4.4.2 | Site B — Free + PRO Elements 4.4.2 |
| --- | --- | --- |
| Chrome 158.0.8127.89 | Passou esta unidade | Passou esta unidade |
| Edge 158.0.4370.45 | Passou esta unidade | Passou esta unidade |

WordPress 7.1.5, PHP 8.3.37, Twenty Twenty-Five 1.5; procedência, pins e configuração Atomic estão no [laboratório](../../docs/POC_LAB.md). Os providers da tabela vêm desse inventário; a extensão continua sem inferir provider ou capacidade de escrita a partir dos globais. Pro oficial não foi testado.

Cada combinação usou perfil temporário próprio, sessão autenticada pelo formulário nativo e CDP em loopback. Nenhum perfil pessoal foi aberto. Teclas, texto e cliques foram enviados com `Input.dispatchKeyEvent`, `Input.insertText` e `Input.dispatchMouseEvent`; a ação da extensão foi acionada por `Extensions.triggerAction`. Não houve `.click()`, `dispatchEvent()` ou `focus()` da página substituindo entrada real. Leituras do DOM, da árvore de acessibilidade e do modelo serviram para asserções.

Verificações aprovadas nas quatro combinações:

- Ação sem painel em admin fora do editor; nenhuma UI no iframe de preview.
- Uma instância no editor, foco inicial, Tab e Shift+Tab nos controles; Tab sai do painel não modal e Shift+Tab retorna.
- Escape, botão Fechar e ação da extensão fecham e restauram foco no campo de busca nativo anterior; reabertura cria uma única instância.
- Diagnóstico termina com tabela de dez linhas e botão habilitado. `Observando…` não é sucesso terminal.
- Limites do viewport e ausência de overflow horizontal interno em 1440, 768 e 390 × 900. Isso testa o painel, não um template.
- Árvore de acessibilidade com diálogo nomeado WebMaster e botões nomeados; contraste de texto/fundo e botão/fundo em claro e escuro ≥ 12,14:1 nos quatro pares medidos. Com `prefers-reduced-motion: reduce`, painel e botão sem animação/transição.
- Navegação remove a UI. Desinstalação da extensão de teste também remove a UI em até cinco segundos e restaura o foco; inventário CDP confirma a remoção.
- Árvore `elementor.elements.toJSON()` com o mesmo SHA-256 antes/depois das ações de painel. Ambos os documentos eram vazios (`[]`, dois bytes). Nenhum conteúdo do modelo foi incluído no relatório; não houve salvar/publicar, inserir, capturar ou instalar addon.

Na matriz final, não havia onboarding visível após o carregamento: zero dismissals nas quatro combinações. O harness dispõe de fechamento por controle nativo Close/Skip quando presente e falha se um modal continuar bloqueando. Não remove overlays do DOM. Esse ramo de dismissal não foi exercitado na matriz final.

## Falhas isoladas e correções

**Harness anterior:** encerrava a espera com qualquer texto no status, inclusive `Observando…`, e amostrava foco logo após montar o React. O novo harness aguarda foco de fato, readiness do editor sem overlay de carregamento e diagnóstico terminal. As antigas medições de foco/Escape não foram reproduzidas nessa condição; a causa individual de cada registro antigo não foi demonstrada.

**Cleanup do produto:** reproduzido antes da correção no Chrome A: `Extensions.uninstall` deixava o painel montado após cinco segundos (`EXTENSION_REMOVAL_PANEL_REMAINED`). No WXT 0.21.5 instalado, `ContentScriptContext.isInvalid` consulta `browser.runtime.id`; `onInvalidated` sozinho não monitora essa propriedade. Adicionada consulta a cada segundo pelo wrapper `ctx.setInterval`, que se cancela na invalidação. Controller/ponte são encerrados antes de remover o listener runtime. A reprodução seguinte e a matriz final passaram, sem ampliar permissões, origens ou comandos.

**Foco em outro Shadow DOM:** confirmado em DOM simulado, também reproduzido independentemente pela QA. O controlador agora segue `shadowRoot.activeElement` em raízes abertas, por no máximo 32 níveis, com detecção de ciclos e recusa de getters que lançam. Restaura somente o alvo ainda conectado. Seis regressões cobrem árvore aninhada, alvo removido, própria UI, ciclo, excesso de profundidade e getter hostil. Essa variação foi validada em unidade; o controle nativo usado na matriz do editor está no DOM principal. Raízes fechadas e foco dentro de iframe não são percorridos.

**Execução intermediária:** Chrome A/B e Edge A passaram; Edge B falhou no login (`LOGIN_FAILED`), antes de abrir o painel. A causa daquela tentativa não foi isolada. O harness passou a aguardar o foco inicial agendado pelo WordPress e conferir o campo ativo/conteúdo não secreto antes do envio. A matriz final passou 4/4; a tentativa intermediária não foi contabilizada como falha nem aprovação do produto.

## Reprodução

Node 24.11.1; nenhum pacote novo. Dependências existentes: WXT 0.21.5, Vite 8.4.0, React 19.3.1, TypeScript 7.0.2 e Vitest 5.1.2. Os executáveis locais de Chrome/Edge devem suportar o domínio CDP `Extensions`, inclusive `uninstall`; o harness verifica a disponibilidade. O pin de navegador deste relato é a versão observada, não uma instalação automática feita pelo script.

Na raiz do checkout, usar o pnpm 12.25.1 local pinado pela coordenação no lugar de `pnpm` se o shim Corepack não funcionar:

```powershell
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension test
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension typecheck
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension build
node apps/extension/scripts/native-panel-smoke.mjs --secrets-dir C:/Users/henri/.codex/worktrees/c03b/web-master/infra/poc/.local/secrets
```

Filtros opcionais: `--browser chrome|edge` e `--site a|b`. Os únicos destinos são `http://127.0.0.1:8086` e `:8087`, post 5. A senha é lida pelo processo local de `wp-a-admin-password`/`wp-b-admin-password` e digitada no formulário; não é argumento, log ou parte do relatório. Não substituir por credencial de cliente.

Resultados desta unidade: **150/150 testes Vitest**, typecheck e build/gate de manifest aprovados; smoke final **4/4**, exit 0; `node --check` e `git diff --check` aprovados. Usou-se `node C:/Users/henri/.codex/worktrees/wm-integration-fase-1/web-master/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs` no lugar de `pnpm`. Sem mudanças na raiz, contratos, lockfile, infraestrutura ou arquivos de outra frente.

Perfis, screenshots e relatórios brutos permanecem em `apps/extension/test-results/native-panel-1796165196217/`, ignorado pelo Git. A falha inicial de cleanup ficou em `native-panel-1796164889168/`; a matriz intermediária 3/4 ficou em `native-panel-1796165056824/`. Esses diretórios locais incluem dados de sessão do laboratório e não devem ser publicados. O artefato versionado contém somente booleans, métricas, versões, origens de laboratório e hashes.

## Limites e próximo passo

Cobertura automatizada parcial de T01/T02/T18: não certifica toda a acessibilidade, interação com cada painel Elementor, navegadores com UI visível, localidades diferentes, atualização/reload da extensão ou uso de `localhost`. Não testa conteúdo dinâmico, templates ou elementos não vazios. O listener MAIN continua limitado a diagnóstico e persiste até recarregar a página após remover a extensão; não tem privilégios nem cliente ativo, conforme o checkpoint anterior. A auditoria completa T15/T16 permanece com a QA.

Inserção/captura, clipboard, classes/variáveis, mídia, salvar/reabrir, undo/redo, independência do frontend e frame Figma real permanecem pendentes conforme [plano da PoC](../../docs/PROOF_OF_CONCEPT.md). A coordenação deve incorporar as evidências e bloqueios em PROJECT_STATUS/POC_TEST_REPORT e integrar este commit após revisão. Não avançar de fase ou habilitar escrita nativa por inferência deste resultado.
