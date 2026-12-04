# Preflight QA — classes e variáveis globais (F02/F05, T06/T07/T11–T13/T15)

Data: 2026-12-04. Frente: Claude QA, somente leitura de produto. Base `8eed015`, branch `codex/poc-global-tokens-qa`. Fonte: ZIP local pinado `elementor.4.4.2.zip` (SHA-256 `e767e637…c4a3ed5`), módulos `global-classes`, `variables` e `design-system-sync`, extraídos para um diretório temporário fora do repositório. Nenhum Docker, browser, WordPress ou API foi usado. **Nada aqui aprova produto**: são invariantes, ameaças e plano. Leitura de fonte não substitui a probe nativa.

## 1. Fatos verificados na fonte 4.4.2 (com limite)

| # | Fato | Arquivo | Consequência para o QA |
| --- | --- | --- | --- |
| V1 | `PUT` de classes aceita `items`, `order` e `changes{added,deleted,modified,order}`; permissão `current_user_can(UPDATE_CLASS)`; `GET` exige só login; limite `MAX_ITEMS = 1000` | `global-classes-rest-api.php` L22, L150–230, L306–341 | Capability é custom, não `manage_options`; testar papel sem ela |
| V2 | Um ID em `added` que **já existe** cai em `existing_post->update_data()` e `update_label()` | `global-classes-repository.php` ~L385–405 | "Criar" com ID colidente **sobrescreve** a classe primária. Bloqueador: ID próprio deve ser verificado como inexistente imediatamente antes da escrita |
| V3 | Label duplicado não falha: o servidor renomeia e responde 200 com `DUPLICATED_LABEL` e `modifiedLabels` | REST L346–391 | Sucesso HTTP ≠ label pretendido. Ler `modifiedLabels` e o readback; nunca usar label como chave |
| V4 | Mutações persistem por lotes de posts e depois gravam ordem/labels; não há transação única visível | repository `apply_changes`, `PERSIST_BATCH_SIZE = 100` | Falha parcial é possível; não prometer rollback |
| V5 | Contextos `frontend` e `preview` têm meta e labels separados; salvar frontend limpa preview dos IDs tocados | repository L18–22, L145–155 | Testar estado preview não salvo vs. publicado |
| V6 | Variáveis: list exige `edit_posts`; create/update/delete/restore/batch exigem `manage_options` | `variables/classes/rest-api.php` L42–46 | Editor sem admin não pode criar variável; recusar com erro claro, não tentar contorno |
| V7 | Limites: ID ≤ 64, label ≤ 50, valor ≤ 512, 1000 variáveis; ID gerado `e-gv-…`; label duplicado entre não deletados lança `DuplicatedLabel` | rest-api L31–33; `variables-collection.php` L114–150; `constants.php` | Colisão de label de variável falha (diferente de classes) |
| V8 | Valor é só `sanitize_text_field` + não vazio + tamanho; não vi gramática de cor na camada REST | rest-api L184–262 | Validação de cor fechada é responsabilidade nossa; hipótese de não haver checagem mais profunda até probe |
| V9 | **Nome CSS da variável deriva do label** quando não deletada: `--{label}`; o transformer de referência emite `var(--{label})`; deletada usa o ID | `css-renderer.php` L54–67; `global-variable-transformer.php` | Label **não** é cosmético. Renomear label muda o CSS; dois sites com o mesmo label e valores diferentes renderizam valores diferentes. Mapa deve guardar ID físico **e** label efetivo |
| V10 | `watermark` em batch é validado como numérico, mas não encontrei comparação com o armazenado | rest-api L170–173, L475; `variables-service.php` | Hipótese: não há rejeição de contexto stale. Provar com duas abas |
| V11 | Storage: classes em posts + metas do kit; variáveis em um JSON meta `_elementor_global_variables` do kit | repository L18–19; constants | Backup precisa capturar ambos; um save de variáveis reescreve a coleção inteira |

Limites: não li `Global_Class_Post`, o parser de estilos Atomic, `process_global_styles`, o JS do editor nem o comportamento de undo. A documentação de [Atomic Styles](https://developers.elementor.com/docs/data-structure/atomic-styles) e o import de design system seguem como em [ELEMENTOR_INTEGRATION §5](../ELEMENTOR_INTEGRATION.md#5-classes-variáveis-e-design-systems): o import é do conjunto, sem merge seletivo garantido. Nada disso prova que `process_global_styles` ou paste resolvem globals.

## 2. Invariantes (devem valer em todos os cenários)

1. **Baseline intacto:** snapshot ordenado de todas as classes (ID, label, data, order) e variáveis (ID, label, type, value, deleted) antes; depois, cada item preexistente é byte a byte igual. Diferença = reprovação.
2. **Ownership:** só recursos com prefixo próprio do laboratório (ex.: label `wmqa-…`) e ID registrado no mapa da operação podem ser criados, alterados ou removidos. Nunca `modified`/`deleted` com ID fora do mapa.
3. **Identidade:** referência no documento usa ID físico; o mapa guarda origem→destino (ID, label efetivo, revisão do pacote, site). Label igual com valor diferente não é equivalência; label diferente não "resolve" colisão (V9).
4. **Tipo fechado:** variável de cor aceita apenas gramática allowlist (`#rgb/#rrggbb/#rrggbbaa`, `rgb()/rgba()/hsl()` numéricos). Recusar `;`, `}`, `{`, `url(`, `@`, `expression`, `var(`, `\`, quebras e comentários antes de enviar, mesmo que o servidor aceite (V8).
5. **Bounds:** limites do servidor (V1/V7) e limites menores próprios do pacote (ex.: ≤ 10 classes, ≤ 10 variáveis, profundidade de variantes) recusados antes da escrita.
6. **Variantes:** cada classe preserva breakpoints e `state` (hover/focus) exatamente como no pacote; nada colapsa em desktop/null.
7. **Referências:** toda referência do subárvore aponta para ID existente no destino após o save; referência ausente ou ciclo (variável apontando para variável) → recusa antes de escrever.
8. **Sem falso rollback:** em falha parcial, relatar recursos criados com IDs; nunca apagar preexistentes/reutilizados.
9. **Independência:** frontend renderiza com extensão desativada e domínios WebMaster bloqueados; CSS gerado no site, sem URL externa/fonte paga.
10. **Impacto site-wide:** mesmo testando em página própria, globals afetam o site; por isso o diff de baseline cobre o kit inteiro, não só a página.

## 3. Plano mínimo — quatro cenários concretos

Matriz: laboratório A (Free) e B (Free + PRO Elements, não Pro oficial), Elementor 4.4.2, Chrome e Edge registrados separadamente. Pacote: 1 classe `wmqa-card` (fundo = variável de cor, padding desktop/tablet/mobile, `:hover` e `:focus` com cor distinta) + 1 variável cor `wmqa-accent` (`#1F6FEB`). Pré-requisito comum: backup/snapshot da coordenação, baseline exportado (invariante 1), página própria nova.

**C1 — Destino limpo (A e B).** Inserir pelo fluxo nativo escolhido. Esperado: 1 classe e 1 variável novas, IDs gerados pelo destino, mapa registrado, variantes intactas em 1440/768/390 + hover/focus pelo teclado. Salvar, fechar, reabrir, limpar cache CSS do Elementor (regenerar arquivos), abrir frontend sem extensão. Diff de baseline = vazio.

**C2 — Colisão deliberada de label (A e B).** Antes, criar manualmente pela UI os recursos próprios `wmqa-card` (outro padding) e `wmqa-accent` (`#D73A49`), registrados no baseline. Inserir o pacote. Esperado, conforme política: reutilização só com equivalência explícita; caso contrário recurso novo com label próprio distinto, sem tocar os colidentes. Classes: verificar se o servidor renomeou (V3) e se o mapa leu `modifiedLabels`. Variáveis: `DuplicatedLabel` (V7) deve virar recusa/novo label explícito, não sucesso. Conferir no frontend que `--wmqa-accent` preexistente mantém `#D73A49` e que a página de controle que usa o recurso preexistente não mudou visualmente.

**C3 — Colisão de ID e request forjado (só servidor do laboratório, papéis de teste).** (a) Reenviar o mesmo pacote com o mesmo ID de classe em `added` → provar se V2 sobrescreve; o adaptador deve bloquear antes, por readback do ID. (b) Usuário Editor sem `UPDATE_CLASS`/`manage_options` → 403 e nenhuma mudança. (c) Duas abas: aba 1 edita a variável própria, aba 2 envia batch com watermark antigo → registrar se o servidor aceita (V10); o adaptador deve reler e recusar contexto stale. (d) Valor de cor com `red;}body{background:url(//x)}` e `url(`: recusa local; registrar separadamente o que o servidor aceitaria, sem renderizar no frontend.

**C4 — Falha parcial e histórico (A).** Forçar falha após criar a variável e antes da classe (ex.: referência ausente no pacote ou limite próprio excedido no 2º passo). Esperado: erro reportado com artefatos criados listados; nada preexistente apagado; documento sem referência pendente. Em seguida, sucesso normal e undo/redo: registrar se undo remove só a referência no documento ou também os globals (provável que globals saiam do histórico); save/reopen e frontend independente. Ausência de undo para globals vira limitação documentada, não sucesso.

## 4. Provar nativamente antes de implementar extensão

- Qual fluxo nativo cria global + referência na mesma operação editor (store do editor vs. REST) e se marca o documento como alterado.
- Se `process_global_styles`/paste/import de template mapeia IDs de classes e variáveis ou só copia; comportamento com colisão.
- Se o CSS de classe usa o ID (`g-…`) e o de variável o label (V9) no frontend gerado.
- Comportamento de preview vs. frontend (V5) ao salvar rascunho.

**Critérios para recusar a extensão nesse recorte:** não existe caminho nativo que crie com ID do destino sem risco de sobrescrita; não é possível readback confiável de ID/label efetivo; a referência no documento não persiste após reopen/cache; ou exige permissão maior que a do usuário sem mensagem clara. Nesses casos: relatório e opções (import de design system guiado), sem escrita direta em meta/`_elementor_data`.

## 5. Testes Vitest sugeridos (sem abstração universal)

Funções puras no adaptador existente: `assertColorLiteral` (allowlist/negativos de injection); `assertBounds` (contagens, comprimentos 50/64/512, variantes); `assertOwnedIds(mapa, payload)` (rejeita `modified/deleted` fora do mapa e `added` com ID presente no snapshot); `assertReferencesResolved` (ausente/ciclo); `diffBaseline` (igualdade de preexistentes). Integração real fica para C1–C4.

## 6. Conclusões e próximo mínimo

Verificado em fonte: criação com ID existente sobrescreve (V2), labels duplicados de classes são renomeados com 200 (V3), CSS de variável usa o label (V9), escritas não são transacionais (V4). Hipóteses a provar: ausência de checagem stale (V10) e de validação de cor (V8). Próximo mínimo, após gate da coordenação com backup: exportar baseline de A e B e executar C1 em A pela UI/fluxo nativo, registrando IDs, CSS gerado e diff.
