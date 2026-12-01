# Figma → Elementor Atomic — runbook e checkpoint da F1

Atualizado em 2026-12-01 (America/Sao_Paulo). Frente Figma/Conversão, com preparação e F1 autorizadas. Executor desta unidade: Claude Code com assinatura claude.ai Pro (login confirmado pelo responsável no prompt da tarefa), sem API paga. **Unidade entregue:** CLI local e parser limitado de snapshot assistido, com diagnóstico e testes. **Isso não comprova conversão nem integração real:** nenhuma chamada ao Bridge, nenhum frame real e nenhuma importação Elementor foram executados. A F1 não está concluída.

## 1. Checkpoint desta frente

| Campo | Estado verificado |
| --- | --- |
| Worktree | `C:\Users\henri\.codex\worktrees\8beb\web-master` |
| Branch | `feat/poc-figma`, base `67d805d` (merge de `integration/fase-1`) |
| Pacote criado | `packages/figma-import/` (`@webmaster/figma-import`) |
| Dependências | `@webmaster/contracts: workspace:*` (consumidor real de `parsePocComponent`), `zod 4.6.7`, dev `@types/node 24.19.4`; TypeScript/Vitest da raiz |
| Lockfile | `pnpm-lock.yaml` intacto (instalação com `--lockfile=false`); a coordenação precisa consolidar o lockfile com o novo pacote |
| Entrada real | Ausente: nenhum frame conectado; apenas fixture **sintética** rotulada |
| Bridge/MCP | Nenhum MCP herdado ou usado nesta sessão; listener curinga não reavaliado |
| Elementor | Não executado: saída não foi importada, renderizada, editada, salva nem reaberta |

Esta frente não altera [PROJECT_STATUS](PROJECT_STATUS.md), que é propriedade da coordenação. Ao integrar, a coordenação deve registrar a unidade entregue, o lockfile pendente e os bloqueios da seção 7; não classificar o módulo como homologado.

## 2. Escopo e base documental

Escrita restrita a `packages/figma-import/**` e a este arquivo. Contratos, raiz, lockfile, documentação de estado compartilhado, main e remotos ficam sob coordenação. A frente retorna um commit local para revisão; não faz merge ou push. Base: [README](../README.md), [decisões](DECISIONS.md), [estado](PROJECT_STATUS.md), [plano](DEVELOPMENT_PLAN.md), [Figma/Bridge](FIGMA_INTEGRATION.md), [casos da PoC](PROOF_OF_CONCEPT.md), [contratos](../packages/contracts/src/index.ts), [integração Elementor](ELEMENTOR_INTEGRATION.md) e [RF14](../SPEC.md#rf14--validação-visual-e-responsiva).

## 3. Fontes primárias fixadas (consulta 2026-12-01)

| Fonte | Versão/commit | O que fundamenta | Limite |
| --- | --- | --- | --- |
| [elementor/elementor](https://github.com/elementor/elementor/tree/ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9) | `ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9`, tag `4.5.0-latest-1796155799` (release marcada *latest* pela API GitHub em 2026-12-01) | Tipos `e-flexbox`, `e-heading`, `e-paragraph`, `e-button`; props `tag`/`title`/`paragraph`/`text` (`escaped-html`); classes locais `e-{id}-{hash}` com variante `desktop`/`state: null`; props de estilo e unidades | Fonte de repositório; não é a versão instalada em laboratório nem API pública de inserção. Há cadeia de migrações `html → html-v2 → html-v3 → escaped-html`: outra versão pode exigir outro formato |
| Arquivos Elementor lidos | `modules/atomic-widgets/elements/{flexbox,atomic-heading,atomic-paragraph,atomic-button,atomic-image}/*.php`, `prop-types/{escaped-html,dimensions,html-v3}-prop-type.php`, `styles/style-schema.php`, `styles/size-constants.php`, `tests/elements-regression/tests/templates/atomic/e_*.json` | Os templates de regressão oficiais mostram a serialização real de widgets (`elType: widget`, `widgetType`, `version: "0.0"`, `editor_settings: []`) e documento (`version: "0.4"`) | Templates envolvem widgets em `container` clássico; raiz `e-flexbox` segue a [documentação de estrutura Atomic](https://developers.elementor.com/docs/data-structure/atomic-elements), que mostra aninhamento livre de elementos de layout |
| [gethopp/figma-mcp-bridge](https://github.com/gethopp/figma-mcp-bridge/blob/17c62e44236aed32e1f180f35549287a7b17f253/plugin/src/main/serializer.ts) | `17c62e44236aed32e1f180f35549287a7b17f253` (declara 0.0.29) | Formato `SerializedNode` de `get_node`/`get_selection`/`get_design_context`: `styles.autoLayout`, `styles.padding`, fills com cor hex, campos de texto; `get_design_context` trunca em `depth` (padrão 2) com `childCount` | Instalação local é 0.0.22, não auditada contra esse commit |

Lacunas comprovadas no serializer fixado: não emite `layoutPositioning`, `layoutGrow`, `layoutAlign`, `layoutSizing*`, variáveis vinculadas nem bytes de imagem; omite `padding` quando todos os lados são 0 e filtra filhos invisíveis.

## 4. Unidade implementada

### Entrada: snapshot assistido v1

Envelope estrito `webmaster.figma-assisted-snapshot` (`src/snapshot.ts`):

- `provenance`: `kind` `synthetic` ou `bridge`, rótulo, data, ferramenta (`get_node`/`get_design_context`/`get_selection` ou `synthetic-fixture`) e opções, versões Bridge quando conhecidas, `fileKey` e seleção `{nodeId, confirmedBy}`. Sintético exige `synthetic-fixture` + `fixture`; Bridge exige ferramenta de leitura, `fileKey` e seleção confirmada pelo usuário.
- `root`: nó no formato do serializer fixado. **Campos não emitidos por ele são rejeitados**, em vez de reconhecidos por suposição.
- `annotations`: semântica indicada pelo usuário por nó (`heading` com nível 1–6, `paragraph`, `button`).
- `assets`: arquivos locais por `nodeId`, caminho relativo e origem (`original`, `derived-export`, `manual`). Hash e MIME declarados pelo cliente não são aceitos.
- `mobile`: `absent` ou `frame` (frame mobile ainda é recusado).

Limites do leitor: 2 MiB, UTF-8 válido, objeto JSON, 1000 nós, profundidade 24, 200 filhos por nó e 5000 caracteres por texto; nós e profundidade são medidos antes da validação de schema.

### Mapeamento comprovado em fonte (não em laboratório)

| Figma (serializer) | Saída Atomic | Regras |
| --- | --- | --- |
| `FRAME`/`COMPONENT`/`INSTANCE` com `autoLayout` `HORIZONTAL`/`VERTICAL` | `e-flexbox` | `flex-direction`, `justify-content`, `align-items`, `gap` (exceto `SPACE_BETWEEN`), `padding` sempre explícito (o base style do `e-flexbox` tem 10px), fundo sólido, raio uniforme |
| `TEXT` anotado `heading` | `e-heading` com `tag` h1–h6 | Conteúdo escapado como `escaped-html`; quebras viram `<br>` |
| `TEXT` sem anotação ou `paragraph` | `e-paragraph` | Sem anotação gera aviso `semantic-inferred` |
| Frame com Auto Layout e um único `TEXT`, anotado `button` | `e-button` | Fundo, padding, raio e tipografia; sem `link`/ação inventados |
| Tipografia | `font-family`, `font-weight` (100–900), `font-size` px, `line-height` px/%, `letter-spacing` px/em, `text-align`, `text-decoration`, cor | Itálico inferido do nome do estilo é informado |

Recusa geração (erro): grid, wrap, frame sem Auto Layout, tipos sem mapeamento (vetor, grupo, elipse etc.), **qualquer fill de imagem**, subárvore truncada (`childCount`), estilos de texto mistos, texto vazio/ausente, anotação inválida ou órfã, raiz não container, seleção divergente da raiz, frame mobile, asset inválido ou sem nó de imagem, id inválido e rejeição pelo contrato compartilhado.

Perdas reportadas (aviso, exigem revisão): efeitos, strokes, opacidade de camada, rotação, blend, raios por canto, fills não sólidos/múltiplos, tamanho fixo não emitido, alinhamento vertical de texto, referência de estilo sem definição, fontes sem binário/licença, mobile ausente, lacunas do serializer e versão Bridge não auditada.

**Imagem:** o `e-image` exige mídia do WordPress (`image-src` com id/URL do site, conforme template oficial). `imageHash` ou screenshot não é o arquivo original. O CLI verifica o arquivo local fornecido: contenção de caminho e symlink, arquivo regular, até 10 MiB, MIME por assinatura PNG/JPEG/WebP, SVG recusado e SHA-256 calculado. Mesmo assim, recusa o payload até o adaptador da frente Extensão fazer upload e remapeamento.

### Saída

- `<id>.diagnostic.json`, sempre: status `generated-unverified` ou `refused`, `elementorExecution: not-executed`, SHA-256/bytes/nós/profundidade da entrada, proveniência, commits das fontes, erros/avisos/info por nó, mapeamento e faltas (fontes, imagens, mobile, semântica inferida, referências de token).
- `<id>.component.json`, somente sem erros: `PocComponent` validado por `parsePocComponent`, família `atomic`, provider `free`, `features` com os tipos usados, `tokens: {}`, `assets: []` e `evidence.status: unverified`. `lab-verified` nunca é gerado.
- Não sobrescreve arquivos sem `--force`; `--id` inválido nunca vira nome de arquivo.

## 5. Comandos executados e resultados

Node 24.11.1; pnpm 12.25.1 pela distribuição local pinada (`node <worktree-integração>/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs`). Shim global Corepack não usado.

```text
pnpm install --ignore-scripts --lockfile=false   # 41 pacotes reutilizados; hash de pnpm-lock.yaml inalterado
pnpm --filter @webmaster/figma-import typecheck  # tsc --noEmit: sem erros
pnpm --filter @webmaster/figma-import test       # 2 arquivos; 52 passaram, 1 ignorado
pnpm --filter @webmaster/contracts test          # 7 passaram (inalterado)
node src/cli.ts convert --input src/fixtures/synthetic-hero.snapshot.json --out <tmp>
  # generated-unverified: 0 errors, 8 warnings, 4 info; exit 0
  # repetição sem --force: exit 1 (recusa sobrescrever); URL como --input: exit 1
```

Teste ignorado: rejeição de symlink que escapa do diretório. O Windows desta máquina não permite criar symlink sem privilégio, e o teste se marca como *skipped*, não aprovado. A contenção por `realpath` está implementada, mas esse caminho não foi exercitado aqui.

Os testes do CLI executam processo Node real, com type stripping, sobre arquivos temporários. A fixture `src/fixtures/synthetic-hero.snapshot.json` (SHA-256 `dc50fdaf…3b8d1c`) é sintética e não foi extraída do Figma. A imagem PNG 1×1 dos testes também é gerada.

## 6. Fluxo real, dependente de ambiente e frame

1. A coordenação valida restrição do transporte Bridge ao host e compatibilidade servidor/plugin antes de usar dados privados. Não expor MCP por túnel, internet ou VPS.
2. O usuário indica arquivo/frame próprio autorizado. Ler com `get_node` (preferível a `get_design_context`, que trunca), escolher explicitamente `fileKey`/`nodeId` e montar o envelope com `kind: bridge`, versões e seleção confirmada. Guardar snapshot e assets em área local ignorada (`/.local/` ou `/tmp/`), fora dos commits. Não alterar o original.
3. Anotar semântica de títulos e botões. Fornecer assets autorizados como arquivos locais e registrar licenças fora do pacote.
4. Executar `node packages/figma-import/src/cli.ts diagnose|convert`. Revisar erros e perdas; corrigir na cópia autorizada, não no original.
5. Entregar o pacote à frente Extensão/Elementor. Importar em laboratório com versões exatas, testar edição, salvar/reabrir, mídia/fontes persistidas e independência, sem escrever `_elementor_data`. Conferir se a versão instalada usa `escaped-html` (ver seção 3).
6. Comparar visual/responsividade e acessibilidade conforme T03–T08 e T11–T18 de [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md#7-casos-de-teste), em especial T14. Free, PRO Elements e Pro oficial são resultados separados.

## 7. Limitações e bloqueios

- Nenhum dado real: o formato Bridge foi conferido no código do commit fixado, não em resposta da instalação 0.0.22. O primeiro snapshot real pode revelar diferenças; nesse caso o leitor rejeitará os campos, sem adivinhar.
- Saída Atomic estruturalmente baseada em fonte; a renderização, edição e o readback no Elementor não foram testados. `isInner: false` em flexbox aninhado e raiz `e-flexbox` sem container clássico seguem a documentação, mas não foram observados em export real.
- Somente variante `desktop`; mobile é adaptação a fazer, não reprodução. Tamanhos fixos não são emitidos.
- Imagens, SVG, bordas, sombras, grid, wrap, posicionamento absoluto e rich text misto estão fora desta unidade e recusam geração ou viram perda declarada.
- Tokens/variáveis: o serializer não traz vínculos; `tokens` permanece vazio.
- Bloqueios do módulo: frame Figma autorizado conectado; transporte Bridge restrito; laboratório Elementor; consolidação do lockfile pela coordenação.

## 8. Próxima unidade sugerida

Com frame autorizado e Bridge restrito: capturar um snapshot real com `get_node`, comparar campo a campo com o serializer fixado e ajustar o leitor somente com essa evidência. Sem frame: a frente Extensão pode importar o pacote sintético em laboratório Free para verificar estrutura, edição e readback. Depois, mapear bordas/sombras já evidenciadas nos templates oficiais e definir o contrato de remapeamento de mídia com a frente Extensão.
