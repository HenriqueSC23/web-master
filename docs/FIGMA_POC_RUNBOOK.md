# Figma → Elementor Atomic — runbook e checkpoint da F1

Atualizado em 2026-12-01 (America/Sao_Paulo). Frente Figma/Conversão, com preparação e F1 autorizadas. Executor: Claude Code com assinatura claude.ai Pro (login confirmado pelo responsável no prompt da tarefa), sem API paga.

Entregas:

- **Unidade 1** (`e64c694`): CLI local e parser limitado de snapshot assistido, com diagnóstico e testes.
- **Unidade 2:** correções do review da coordenação:
  - leitura limitada por FileHandle com `parseBoundedJson`;
  - caminho canônico e inspeção honesta de assets;
  - validação do id em `writeOutputs`;
  - alvo Elementor estável 4.4.2.

**Nada disso comprova conversão nem integração real:** nenhuma chamada ao Bridge, nenhum frame real e nenhuma importação Elementor foram executados. A F1 não está concluída.

## 1. Checkpoint desta frente

| Campo | Estado verificado |
| --- | --- |
| Worktree | `C:\Users\henri\.codex\worktrees\8beb\web-master` |
| Branch | `feat/poc-figma`. A unidade 2 parte de `b604a65`, merge de `integration/fase-1` com os contratos `b6cdf29` |
| Pacote | `packages/figma-import/` (`@webmaster/figma-import`) |
| Dependências | `@webmaster/contracts: workspace:*` (consome `parseBoundedJson`, `PayloadBoundaryError`, `isCanonicalAssetPath` e `parsePocComponent`); `zod 4.6.7`; dev `@types/node 24.19.4`; TypeScript e Vitest vêm da raiz |
| Lockfile | `pnpm-lock.yaml` intacto (hash Git `1e9ca2d`). A coordenação precisa consolidar o lockfile com o pacote |
| Entrada real | Ausente: nenhum frame conectado; só a fixture **sintética** rotulada |
| Bridge/MCP | Nenhum MCP herdado ou usado; listener curinga não reavaliado |
| Elementor | Não executado: a saída não foi importada, renderizada, editada, salva nem reaberta |

Esta frente não altera [PROJECT_STATUS](PROJECT_STATUS.md), que pertence à coordenação. Ao integrar, a coordenação deve registrar as unidades entregues, o lockfile pendente e os bloqueios da seção 7, sem classificar o módulo como homologado.

## 2. Escopo e base documental

A escrita fica restrita a `packages/figma-import/**` e a este arquivo. Contratos, raiz, lockfile, documentação de estado compartilhado, main e remotos ficam sob coordenação. A frente devolve commit local para revisão, sem merge, push ou rebase.

Base: [README](../README.md), [decisões](DECISIONS.md), [estado](PROJECT_STATUS.md), [plano](DEVELOPMENT_PLAN.md), [Figma/Bridge](FIGMA_INTEGRATION.md), [casos da PoC](PROOF_OF_CONCEPT.md), [revisão de qualidade](POC_TEST_REPORT.md), [contratos](../packages/contracts/src/index.ts), [integração Elementor](ELEMENTOR_INTEGRATION.md) e [RF14](../SPEC.md#rf14--validação-visual-e-responsiva).

## 3. Fontes primárias fixadas (consulta 2026-12-01)

### Elementor: alvo estável 4.4.2

O alvo é o mesmo escolhido pelo laboratório: Elementor 4.4.2 com WordPress 7.1.5 e PHP 8.3. PRO Elements 4.4.2 é um ambiente separado.

- **Tag:** [`4.4.2`](https://github.com/elementor/elementor/releases/tag/4.4.2), objeto anotado `cf90870989ca9384169e7cbb0bf3a0e4b05e56c2`.
- **Commit imutável:** [`a4bf8aaca49ab55efa90791063d06ebfb86d33ae`](https://github.com/elementor/elementor/tree/a4bf8aaca49ab55efa90791063d06ebfb86d33ae).
- **Release:** publicada em 2026-11-24, `prerelease: false`; `elementor.php` declara `Version: 4.4.2`.

| Item auditado na 4.4.2 | Fundamenta |
| --- | --- |
| `modules/atomic-widgets/elements/{flexbox,atomic-heading,atomic-paragraph,atomic-button}/*.php`, `elements/base/{atomic-widget-base,html-tag-computer}.php` | Tipos `e-flexbox`, `e-heading` (tag h1–h6, `title`), `e-paragraph` (`paragraph`), `e-button` (`text`, tag padrão `button`); base style do flexbox com padding 10px |
| `prop-types/{escaped-html,html,dimensions,size,color,background,classes,font-family,layout-direction}-prop-type.php` | Formas `escaped-html`, `dimensions` (`block-start`…), `size`, `color`, `background.color`, `classes`, `font-family` |
| `styles/style-schema.php`, `styles/size-constants.php` | Props `flex-direction`, `justify-content`, `align-items`, `gap`, `padding`, `border-radius`, tipografia; unidades px/%/em |
| `migrations/operations/html-v3-to-escaped-html.json` | A 4.4.2 já migra texto para `escaped-html` |
| `tests/elements-regression/tests/templates/atomic/e_{heading,paragraph,button}.json` | Serialização real de widgets: `elType: widget`, `widgetType`, `version: "0.0"`, `editor_settings: []`; documento `version: "0.4"`; classes locais `e-{id}-{hash}` |

**Diferenças em relação ao pin anterior.** O pin anterior era o nightly `4.5.0-latest-1796155799` (`ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9`). Todos os arquivos acima são byte a byte idênticos entre os dois commits. A única diferença no conjunto lido está em `elements/base/atomic-element-base.php`: o nightly acrescenta `$config['apply_base_settings_on_create']`. Isso é configuração do editor, não forma de dado emitida.

Nenhum recurso usado existe só no nightly, então nada precisou ser recusado por esse motivo. Saída e fixture ficaram iguais, e o diagnóstico registra `elementorTarget`, `elementorCommit` e `elementorComparedCommit`.

Limite: a fonte da tag não é a instalação do laboratório. A raiz `e-flexbox` sem `container` clássico e o `isInner: false` aninhado seguem a [documentação de estrutura Atomic](https://developers.elementor.com/docs/data-structure/atomic-elements), sem export real observado.

### Bridge

O formato de nó segue [`plugin/src/main/serializer.ts`](https://github.com/gethopp/figma-mcp-bridge/blob/17c62e44236aed32e1f180f35549287a7b17f253/plugin/src/main/serializer.ts) no commit `17c62e44236aed32e1f180f35549287a7b17f253`, que declara a versão 0.0.29. A instalação local é **0.0.22** e não foi auditada contra esse commit. A diferença permanece explícita, e nenhum acesso real foi feito.

Lacunas comprovadas no serializer:

- não emite `layoutPositioning`, `layoutGrow`, `layoutAlign`, `layoutSizing*`, variáveis vinculadas nem bytes de imagem;
- omite `padding` quando todos os lados são 0;
- filtra filhos invisíveis;
- `get_design_context` trunca em `depth` (padrão 2) e devolve `childCount`.

## 4. Unidade implementada

### Entrada: snapshot assistido v1

Envelope estrito `webmaster.figma-assisted-snapshot` (`src/snapshot.ts`):

- **`provenance`:** `kind` `synthetic` ou `bridge`, rótulo, data, ferramenta e opções, versões Bridge, `fileKey` e seleção `{nodeId, confirmedBy}`.
  - Sintético exige `synthetic-fixture` e seleção `fixture`.
  - Bridge exige ferramenta de leitura, `fileKey` e seleção confirmada pelo usuário.
- **`root`:** nó no formato do serializer fixado. Campos que ele não emite são rejeitados.
- **`annotations`:** semântica por nó (`heading` 1–6, `paragraph`, `button`).
- **`assets`:** `nodeId`, caminho e origem. Hash e MIME declarados pelo cliente não são aceitos.
- **`mobile`:** `absent` ou `frame`; `frame` é recusado.

### Fronteiras de leitura, em ordem

1. **Arquivo:** um único `FileHandle`, que precisa ser arquivo regular. A leitura é feita em blocos e para ao passar de 2 MiB + 1 byte, sem `readFile` integral. Um arquivo que cresça depois do `stat` também é cortado.
2. **Payload:** `parseBoundedJson` dos contratos, com 2 MiB, até 5000 valores JSON e profundidade JSON até 50.
   - UTF-8 estrito; BOM é rejeitado.
   - Varredura léxica antes de `JSON.parse`.
   - Chaves `__proto__`, `constructor` e `prototype` são rejeitadas.
   - Erro `PayloadBoundaryError`: a CLI imprime só código e mensagem fixa, sem ponteiro, porque o ponteiro pode conter chaves do payload.
3. **Árvore Figma:** contagem iterativa sobre o valor já limitado, com até 1000 nós e profundidade 20.
   - A profundidade antes era 24. Cada nível de nó soma 2 níveis JSON, e estilos somam até 5. Com 20, o limite próprio continua alcançável antes da profundidade JSON 50 e gera mensagem específica.
   - Na prática, o orçamento de 5000 valores costuma limitar antes dos 1000 nós.
4. **Schema:** Zod `lazy`, só depois das duas fronteiras. Os issues têm controles e não-ASCII trocados por `?` e são truncados. Valores não são repetidos; nomes de chaves desconhecidas aparecem saneados.

### Mapeamento comprovado em fonte, não em laboratório

| Figma (serializer) | Saída Atomic | Regras |
| --- | --- | --- |
| `FRAME`/`COMPONENT`/`INSTANCE` com `autoLayout` `HORIZONTAL`/`VERTICAL` | `e-flexbox` | `flex-direction`, `justify-content`, `align-items`, `gap` (exceto `SPACE_BETWEEN`), `padding` sempre explícito, fundo sólido, raio uniforme |
| `TEXT` anotado `heading` | `e-heading`, tag h1–h6 | `escaped-html` escapado; quebras viram `<br>` |
| `TEXT` sem anotação ou `paragraph` | `e-paragraph` | Sem anotação gera aviso `semantic-inferred` |
| Frame com Auto Layout e um único `TEXT`, anotado `button` | `e-button` | Fundo, padding, raio e tipografia; sem `link` ou ação inventados |
| Tipografia | `font-family`, `font-weight` (100–900), `font-size` px, `line-height` px/%, `letter-spacing` px/em, `text-align`, `text-decoration`, cor | Itálico inferido do nome do estilo é informado |

**Recusa de geração (erro):** grid, wrap, frame sem Auto Layout, tipos sem mapeamento, **qualquer fill de imagem**, subárvore truncada, estilos de texto mistos, texto vazio ou ausente, anotação inválida ou órfã, raiz que não é container, seleção divergente, frame mobile, asset inválido ou sem nó de imagem, id inválido e rejeição pelo contrato.

**Perdas (aviso, exigem revisão):** efeitos, strokes, opacidade, rotação, blend, raios por canto, fills não sólidos, tamanho fixo não emitido, alinhamento vertical de texto, estilo sem definição, fontes sem binário ou licença, mobile ausente, lacunas do serializer, versão Bridge não auditada e asset apenas inspecionado.

### Assets: inspeção limitada, sem validação de imagem

O `e-image` exige mídia do WordPress (id ou URL do site). `imageHash` e screenshot não são o arquivo original. Para um arquivo local fornecido, `checkAsset`:

- exige caminho canônico do contrato (`isCanonicalAssetPath`: minúsculas `[a-z0-9._-]`, sem `..`, `%`, `\`, `:` nem nomes de dispositivo);
- recusa symlink, junção ou alias que saia do diretório do snapshot ou cujo caminho real difira da grafia canônica;
- exige arquivo regular com o mesmo inode/dev entre `lstat` e o handle aberto;
- lê no máximo **8 MiB** + 1 byte;
- reconhece apenas a **assinatura inicial** PNG/JPEG/WebP (SVG é recusado) e calcula o SHA-256.

**A imagem não é decodificada nem renderizada: estrutura e pixels não são validados.** O diagnóstico marca o asset como `signature-hash-inspected` (`structureValidated: false`, `pixelsValidated: false`, `transported: false`) e emite o aviso `asset-signature-hash-only`. A geração continua recusada até o adaptador da frente Extensão fazer upload e remapeamento.

As verificações são chamadas sequenciais ao sistema de arquivos. Não há alegação de proteção contra modificação local concorrente.

### Saída

- **`<id>.diagnostic.json`, sempre:**
  - status `generated-unverified` ou `refused`, com `elementorExecution: not-executed`;
  - `componentId`, mais SHA-256, bytes, nós e profundidade da entrada;
  - proveniência e fontes (alvo 4.4.2 e commit comparado);
  - issues por nó, mapeamento e faltas.
- **`<id>.component.json`, só sem erros:** `PocComponent` validado por `parsePocComponent`, com `evidence.status: unverified`. `lab-verified` nunca é gerado.
- **`writeOutputs`:** valida o id (kebab-case, 1–80, `[a-z0-9-]`) **antes** de criar diretório ou arquivo, independentemente da CLI. Confere que os arquivos ficam dentro do diretório e não sobrescreve sem `--force`. Nada é apagado.

## 5. Comandos executados e resultados (unidade 2)

Ambiente: Node 24.11.1 e pnpm 12.25.1 pela distribuição pinada do worktree de integração. Todos os comandos pnpm usaram `--config.verify-deps-before-run=false`; o hash de `pnpm-lock.yaml` continuou `1e9ca2d`.

```text
pnpm --filter @webmaster/figma-import typecheck   # tsc --noEmit: sem erros
pnpm --filter @webmaster/figma-import test        # 2 arquivos; 80 passaram, 1 ignorado
pnpm --filter @webmaster/contracts test           # 3 arquivos; 123 passaram
pnpm --filter @webmaster/contracts typecheck      # sem erros
node src/cli.ts convert --input src/fixtures/synthetic-hero.snapshot.json --out <tmp próprio>
  # generated-unverified: 0 errors, 8 warnings, 4 info; exit 0; sources.elementorTarget 4.4.2
  # repetição sem --force: exit 1
  # snapshot com BOM: "invalid input (invalid-encoding)"; exit 1
  # snapshot com 2 MiB + 2 bytes: "invalid input (payload-too-large)"; exit 1
  # URL como --input: exit 1
```

Cobertura relevante:

- **Fronteiras de payload:** 2 MiB antes do decode, UTF-8 inválido, BOM, JSON inválido, mais de 5000 valores, profundidade JSON acima de 50 fora de `children` e `__proto__`.
- **Árvore Figma:** mais de 1000 nós e profundidade acima de 20.
- **Schema:** só depois das fronteiras e sem eco de valores.
- **`readBounded`:** limite exato e +1.
- **`writeOutputs`:** ids `../`, `/`, `\`, absolutos, `C:`, vazio, 81 caracteres, maiúsculas e `.json`, sem criar nada. Também há um caso positivo com 80 caracteres.
- **Assets:** caminhos não canônicos, arquivo vazio, assinatura desconhecida/SVG, mais de 8 MiB, junção que escapa e asset órfão.

A **junção Windows que escapa do diretório foi exercitada e recusada** (`outside-base-directory`). O teste ignorado é o symlink de arquivo: este Windows não permite criá-lo sem privilégio, e o teste aparece como *skipped*, não como aprovado.

Os temporários dos testes são diretórios únicos `wm-figma-*` em `os.tmpdir()`. Antes de remover, o teste confere caminho absoluto, pai e padrão do nome.

A fixture `src/fixtures/synthetic-hero.snapshot.json` (SHA-256 `dc50fdaf…3b8d1c`, inalterada) é sintética. O PNG 1×1 dos testes é gerado e nunca decodificado.

## 6. Fluxo real, dependente de ambiente e frame

1. A coordenação valida a restrição do transporte Bridge ao host e a compatibilidade servidor/plugin (0.0.22 instalado contra 0.0.29 auditado) antes de usar dados privados. Não expor MCP por túnel, internet ou VPS.
2. O usuário indica arquivo e frame autorizados. Ler com `get_node` (preferível a `get_design_context`, que trunca), escolher `fileKey`/`nodeId` explicitamente e montar o envelope `kind: bridge` com versões e seleção confirmada. Guardar snapshot e assets em área local ignorada (`/.local/` ou `/tmp/`). Não alterar o original.
3. Anotar a semântica de títulos e botões. Fornecer assets autorizados como arquivos locais com nomes canônicos e registrar licenças fora do pacote.
4. Executar `node packages/figma-import/src/cli.ts diagnose|convert` e revisar erros e perdas.
5. Entregar o pacote à frente Extensão/Elementor e importar no laboratório Elementor 4.4.2 (Free; PRO Elements 4.4.2 separado). Testar edição, salvar e reabrir, mídia e fontes persistidas e independência, sem escrever `_elementor_data`.
6. Comparar visual, responsividade e acessibilidade conforme T03–T08 e T11–T18 de [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md#7-casos-de-teste), em especial T14. Free, PRO Elements e Pro oficial são resultados separados.

## 7. Limitações e bloqueios

- **Sem dado real:** o formato Bridge vem do código do commit fixado, não de uma resposta da instalação 0.0.22.
- **Saída Atomic baseada só em fonte:** estrutura conferida na tag 4.4.2, sem renderização, edição ou readback no Elementor.
- **Responsividade:** só a variante `desktop`; mobile será adaptação, e tamanhos fixos não são emitidos.
- **Fora desta unidade:** imagens (inspecionadas, nunca decodificadas nem emitidas), SVG, bordas, sombras, grid, wrap, posicionamento absoluto e rich text misto.
- **Tokens:** vazios, porque o serializer não traz variáveis.
- **Mensagens de schema:** nomes de chaves desconhecidas aparecem, saneados e truncados.
- **Bloqueios do módulo:** frame Figma autorizado; transporte Bridge restrito; laboratório Elementor 4.4.2; consolidação do lockfile pela coordenação.

## 8. Próxima unidade sugerida

- **Com frame autorizado e Bridge restrito:** capturar snapshot real com `get_node`, comparar campo a campo com o serializer fixado e ajustar o leitor só com essa evidência.
- **Sem frame:** a frente Extensão importa o pacote sintético no laboratório 4.4.2 Free para verificar estrutura, edição e readback.
- **Depois:** mapear bordas e sombras evidenciadas nos templates oficiais e definir com a frente Extensão o contrato de remapeamento de mídia.
