# Copiar e colar entre sites — 2026-12-03

Unidade local da F1 (T03). O painel copia uma seleção compatível como conteúdo do clipboard nativo do Elementor; no outro site, o próprio Elementor cola pelo diálogo **Paste from other site** e o painel confere o resultado. Recorte: a mesma raiz Atomic do subconjunto F01, sem mídia, fontes, classes globais, variáveis, links com destino, interações, HTML ou CSS livres. [Evidência sanitizada](evidence/clipboard-2026-12-03.json); [inserção/captura anteriores](NATIVE_INSERTION.md).

## Teste manual

1. Compile e recarregue a extensão (README) e as abas do editor. Nenhuma permissão nova é pedida.
2. Na origem (A9 `http://127.0.0.1:8086/wp-admin/post.php?post=9&action=elementor` ou B59 em `:8087`), selecione pela estrutura nativa uma raiz Flexbox compatível, por exemplo uma F01 inserida pelo botão. Abra o painel, use **Capturar seleção** e depois **Copiar captura**. O status mostra a impressão do conteúdo.
3. No destino (a outra página), abra o painel e use **Preparar conferência**. Clique com o botão direito na área nativa de adicionar seção, escolha **Paste from other site** e pressione Ctrl+V.
4. Volte ao painel e use **Conferir colagem**. O resultado é estrutural e não identifica qual ação criou a raiz. Compare a impressão com a da cópia para conferir conteúdo. Para colar de novo, prepare de novo.
5. Salvar continua sendo ação sua pelo Publicar/Atualizar do Elementor.

A **colagem assistida** é uma alternativa separada, não aprovada como T03: cole com Ctrl+V no campo do painel, use **Ler destino** e **Colar no destino**. Ela recusa o conteúdo inválido antes de escrever. Colagem e conferência só funcionam em A9/B59; 5/25/32 continuam protegidas.

## Mecanismo

- **Envelope:** `{ type: 'elementor', siteurl, elements: [uma raiz] }`, a mesma forma do `document/elements/copy` 4.4.2. A árvore vem da captura já sanitizada no worker. A `siteurl` é `elementorCommon.config.urls.rest` lida na origem, aceita somente se for exatamente `http://127.0.0.1:<porta>/index.php?rest_route=/` com a mesma origem do remetente. É a forma observada nos dois laboratórios, pelo `Link` anônimo e no editor. A extensão não constrói nem troca essa URL.
- **Cópia:** o texto é montado ao capturar. O clique confiável (`isTrusted`) chama `navigator.clipboard.writeText` no content script como primeira ação, sem `await` nem ida ao worker antes. Não usa `clipboardWrite`, `clipboardRead` nem leitura do clipboard. Uma promessa resolvida significa só que o navegador aceitou a escrita; a prova é a colagem.
- **Colagem T03:** é feita pelo diálogo nativo (`document/elements/paste-area` → `document/ui/paste` → `document/elements/paste` com `rawdata`). Com `siteurl` diferente da REST do destino, o Elementor faz o AJAX nativo `import_from_json` com a sessão da página. A extensão não toca nonce, cookie ou AJAX. O hook Atomic `regenerate-local-style-ids--document/elements/paste` remapeia os estilos.
- **Conferência:** só leitura, sem `$e.run`, por uma função MAIN empacotada. A linha de base (pai → filhos e IDs de estilo, até 256 elementos) fica no content script, porque o worker pode hibernar. A conferência aprova somente quando:
  - nada foi removido;
  - existe exatamente uma raiz nova, sob um pai preexistente;
  - os irmãos e as demais listas de filhos mantêm a ordem;
  - a subárvore está no subconjunto e tem exatamente os IDs novos;
  - os estilos não existiam antes e não se repetem no documento.

  O conteúdo é comparado por uma impressão SHA-256 truncada de `normalizeTree`, que é independente de IDs. Sem a impressão da cópia, a conferência é apenas estrutural.
- **Colagem assistida:** o evento `paste` confiável passa por limites antes do `JSON.parse`: caracteres, UTF-8 bem formado, bytes, varredura de profundidade e de valores. Depois vêm os limites exatos, o envelope estrito, a `siteurl` da lista e o sanitizador, no mundo isolado, e o worker valida tudo de novo. A escrita usa `document/elements/paste` com destino e índice explícitos, com o mesmo ledger, pendência, incerteza e readback do botão.
  - Para o documento é preciso `rebuild:true`: sem ele, a dependência nativa `is-paste-enabled` recusa a colagem (observado).
  - O evento não é repassado à página.

A arquitetura anterior continua igual: canal ISOLADO → worker → MAIN com `documentId`, remetente validado, comandos fechados, sem executor genérico. A ponte `postMessage` continua só de diagnóstico. O manifesto e o gate continuam sem alteração: `scripting` mais quatro hosts locais.

## Verificação executada

- **Unidade e build:** 352 testes Vitest. Cobrem limites e parser antes do parse, envelope e `siteurl`, recusas do subconjunto, cópia síncrona no gesto, colagem sintética, ledger/replay/busy/incerteza da colagem assistida, conferência (nada colado, duas raízes, remoção, reordenação, estilos repetidos, fora do subconjunto, linha de base forjada) e o painel. Typecheck, build e gate do manifesto passaram. São mocks: não certificam o editor real.
- **Laboratório real:** headless isolado, mesma build `a99f7b734c964de0f54d112b2a22fbb844c60365f1fd6c2d3be667efd1ead8ae`. Matriz 4/4: Chrome 158.0.8127.89 e Edge 158.0.4370.45 × A9→B59 e B59→A9. Execuções que passaram em cada combinação:
  - recusa em página protegida e clique forjado em Copiar;
  - cópia por clique real sem alterar a origem;
  - duas colagens nativas cross-site, cada uma com um `import_from_json` bem-sucedido e nenhuma requisição à origem;
  - conferência com impressão igual (`ca1c6a17ec1a174a` em todas) e IDs distintos;
  - undo/redo medido e desfeito, com edição nativa do título isolada da outra cópia;
  - controle com o Copy nativo do Elementor;
  - colagem assistida com duplo clique gerando uma operação;
  - nove recusas pelo clipboard real: não-JSON, tipo errado, 100 KiB, profundidade, `siteurl` externa, duas raízes, `e-image`, classe global e `<script>`;
  - evento `paste` sintético e mensagens forjadas sem efeito;
  - save/reabertura semanticamente igual;
  - frontend anônimo com a extensão removida, sem citar nem requisitar a origem.
- **Painel:** o smoke de painel, atualizado para percorrer todos os controles habilitados, passou 4/4 em Chrome/Edge × A/B no post 5, só leitura. Cobre Tab/Shift+Tab, inclusive o novo campo rotulado, Escape/foco, larguras 1440/768/390, contraste, reduced-motion e cleanup.

```powershell
node apps/extension/scripts/clipboard-journey.mjs --secrets-dir <pasta-local-dos-segredos> --browser chrome --direction ab
# Também: edge/ab, chrome/ba, edge/ba. Perfis e modelos ficam em apps/extension/test-results/ (ignorado).
```

**Isolamento do clipboard:** a contagem `GetClipboardSequenceNumber` do Windows, sem ler o conteúdo, ficou igual antes e depois de cada execução. Portanto o clipboard usado foi o do próprio navegador headless, compartilhado entre as abas daquele processo, e não o do Windows. Isso não prova colagem entre processos do sistema, janela visível ou interação humana. Para isso, um teste manual controlado precisaria aceitar que o clipboard pessoal seja sobrescrito.

## Achados e limites

- **Redo colide estilos (Elementor 4.4.2):** colar duas vezes o mesmo conteúdo, desfazer as duas e refazer as duas faz as duas cópias voltarem com os mesmos IDs de estilo locais. O redo restaura o modelo anterior ao hook. O controle com o Copy nativo do Elementor reproduz o mesmo resultado nas quatro execuções, então a causa não é o envelope da extensão. Não há correção nem alteração de hooks globais. O harness desfaz esse estado antes de continuar e não salva documento colidido. Undo/redo de uma única colagem não foi medido isoladamente nesta unidade. Evite refazer várias colagens do mesmo clipboard.
- Uma conferência só é aprovada se for a única alteração estrutural desde a preparação. Edições estruturais intercaladas aparecem como divergentes.
- O frontend fez requisição a `fonts.googleapis.com`, a fonte do tema. A rede externa não foi bloqueada nesta prova.
- Pro oficial, mídia, fontes, globals/variáveis, várias raízes, conteúdo vindo de outros sites reais e T05 de gap/tipografia continuam fora deste recorte. O título foi editado de forma nativa.
- **Páginas escritas:**
  - B59: nove raízes salvas, de três execuções A→B aprovadas;
  - A9: seis raízes salvas, de duas execuções B→A.
  - Execuções que falharam antes do save, durante a construção do harness, deixaram só alterações não salvas, inclusive a F01 de setup nas origens. Autosave de rascunho do Elementor não foi auditado.
  - A5/B5 foram abertos só para a recusa, com o hash do modelo inalterado na sessão.
  - A8/A10/B69/B70, 25 e 32 não foram abertos.


## Fechamento — 2026-12-04

Claude implementou/revisou. Ao atingir100% da janela de cinco horas (reset informado às04h), deixou as correções em checkpoint. A coordenação preservou `dbcd90d` e concluiu a validação sob a exceção autorizada, sem API paga/overage/reset/créditos extras. Snapshot prévio `20261204T020638924104Z`, oito recursos protegidos iguais no recorte comparado; restore não ensaiado.

QA: dependência oculta do paste modelada nos testes; rebuild:true no subconjunto de raiz contêiner; baseline invalidada em escritas do WebMaster; discriminante por resposta; leitura com falha transitória mantém preparação sem criar incerteza nova de escrita, preservando incerteza anterior. IDs inválidos/tamanho recebem códigos distintos; colisões anteriores não são atribuídas à raiz nova. Clipboard/conferência apenas127.0.0.1/A9/B59; captura por localhost continua servindo para reinserir, sem exportação.

A matriz FINAL4/4 comprovou duas colagens assistidas do MESMO texto com IDs/estilos distintos após undo×2/redo×2, preservando elementos anteriores. Documento funcionou com localStorage nativo vazio; contêiner explícito sem wrapper extra. Ctrl+V no campo, com seleção ativa e clipboard nativo antigo primado por Copy real no destino, não alterou a árvore. O diálogo nativo transferiu nas quatro jornadas, mas o redo continuou colidindo estilos, inclusive no controle: T11 parcial.

Para usar histórico, prefira a alternativa assistida: **Capturar seleção → Copiar captura** na origem; no destino **Ctrl+V no campo → Ler destino → Colar no destino**. O painel informa o limite do redo nativo, descreve a conferência estrutural e pede comparação manual do digest.

Contagens de raízes e a prova anterior de smoke são históricas; o JSON público registra a build final. Os testes repetiram A9/B59 e anexaram só raízes sintéticas próprias. Falhas do harness foram preservadas (regex do digest após mudar o texto e destino que ficou selecionado depois do paste). O harness desmarca pela estrutura nativa com Ctrl+clique antes de pedir fim do documento. Não foram consideradas aprovações antes da repetição.
