# HERO assistida — teste nativo de 2026-12-01

**Resultado: uma HERO desktop real foi inserida, salva e reaberta no Elementor do laboratório B, com 33 elementos Atomic e dez imagens locais.** O frontend foi capturado em 1920 × 900, anonimamente, após remover a extensão e bloquear origens externas. Isso conclui um experimento assistido; fidelidade integral e a F1 continuam sem aprovação.

**Atualização 2026-12-02:** a mesma página recebeu adaptação responsiva com variantes nativas tablet/mobile, salva pelo editor e reaberta; os sete controles ficaram visíveis e acessíveis em 1920/1440/1280/1025/1024/768/767/390. Uma segunda revisão do mesmo dia adicionou um piso de legibilidade de 12 px na faixa 1025–1439. A prova T05 continua **parcial**: só cobriu o texto do CTA. A composição desktop é aproximada, e a revisão visual contra o Figma continua pendente. Limites em [Responsividade e T05](#responsividade-e-t05--2026-12-02).

- [Frontend local](http://127.0.0.1:8087/?page_id=25)
- [Editor local](http://127.0.0.1:8087/wp-admin/post.php?post=25&action=elementor)
- [Evidência técnica sanitizada](evidence/assisted-native-hero-2026-12-01.json) e [evidência responsiva/T05](evidence/responsive-hero-2026-12-02.json)

## Ambiente e mecanismo efetivamente usados

Branch `feat/poc-extension`, base recebida `c906629` (integração `558428a`). Chrome 158.0.8127.89 headless, Node 24.11.1; WordPress 7.1.5, PHP 8.3.37, Elementor Core 4.4.2 + PRO Elements 4.4.2, Atomic ativo, template Canvas. Provider conhecido pelo [inventário do laboratório](../../docs/POC_LAB.md), não certificado pelo diagnóstico da extensão. Pro oficial, Free e Edge não foram testados com esta HERO.

A coordenação forneceu a extração de um frame autorizado pelo **Figma Bridge 0.0.22**, com listener restrito a loopback. Não foi usado MCP oficial Figma nem alterado o original. O helper [bridge-atomic-layers.mjs](scripts/bridge-atomic-layers.mjs) recebe dados locais do Bridge, um mapa de attachments já preparados e anotações explícitas de papel. É uma montagem assistida de camadas desktop, não um conversor universal nem uma nova capacidade habilitada no painel.

Dez PNGs individuais foram importados por `wp media import` via `docker compose -p webmaster-poc ... run --rm --no-deps --volume <diretório privado>:/hero:ro cli-b wp ...`. Foram usados rasters originais recuperados pelo Bridge e exports derivados dos nós de pessoa/logo, identificados pela coordenação. **A screenshot da seção não foi importada como asset.** IDs/URLs foram registrados somente no mapa privado. O template Canvas foi definido pela API WordPress `wp post meta update <id> _wp_page_template elementor_canvas`. Não houve escrita direta de `_elementor_data`.

No contexto do editor autenticado, o comando interno efetivo foi:

```js
await $e.run('document/elements/import', {
  container: elementor.documents.getCurrent().container,
  model: new Backbone.Model({ title: 'Assisted local test' }),
  data: { content: prepared.content },
  options: { edit: false },
});
```

Assinatura e hooks são internos da versão 4.4.2: [pesquisa nativa](../../docs/ELEMENTOR_NATIVE_RESEARCH.md). Para a revisão da ordem de Tab, somente a própria raiz da página 25 foi substituída por `document/elements/delete` + import, após conferir seu ID com o readback privado. O comando delete foi confirmado no bundle instalado `assets/js/packages/editor-elements/editor-elements.js` (`deleteElement({container, options})`). Nenhum recurso anterior ou attachment foi apagado.

O salvamento foi feito com clique real CDP no botão nativo **Publish**, autorizado para esta página de laboratório. A página foi reaberta e os IDs, tipos e referências de estilos locais foram conferidos. Não se trata de inserção pelo botão da extensão, clipboard do SO, upload feito pela extensão ou preview reconstruído em HTML.

## Evidências e falhas encontradas

Árvore persistida: quatro `e-flexbox` (raiz e três separadores), dez `e-image`, um `e-heading`, onze `e-paragraph` e sete `e-button`. Não há widget HTML, widget tradicional ou CSS customizado Pro neste recorte. Layout, cores, dimensões, posição, stroke e raios são props de estilos Atomic locais. O modelo foi serializado para arquivos privados antes/depois de reabrir; os dados do design não integram o Git.

O frontend anônimo mostrou dez imagens completas da origem B, um H1, sete botões e a camada de texto decorativo com `aria-hidden=true`. A ordem de Tab foi corrigida sem alterar a ordem visual por z-index: cinco itens do menu, botão do header, CTA inferior. Os sete controles receberam foco por teclado real, com outline nativo. Destinos/ações não vieram no frame: os botões permanecem sem comportamento de navegação; isso é lacuna funcional explícita.

Tentativas anteriores também foram registradas:

- Guard inicial leu `elementor.config.urls.rest`, inexistente nesta instalação; o bundle de copy confirmou `elementorCommon.config.urls.rest`. Não houve inserção nessa tentativa.
- `document/elements/paste` com rawdata retornou `false` e manteve zero raízes. A causa dessa recusa não foi isolada; o caminho de paste continua pendente. A [fonte fixada](https://github.com/elementor/elementor/blob/a4bf8aaca49ab55efa90791063d06ebfb86d33ae/assets/dev/js/editor/document/elements/commands/paste.js) faz validação de envelope e pode recusar; isso não foi tratado como integração aprovada.
- A primeira importação renderizou no editor, mas o save recusou `tag: invalid value`: Heading com `div` era inválido. Corrigido para H1 explícito e parágrafos nativos nos demais textos. A navegação anterior foi bloqueada por alterações não salvas; aquela screenshot do editor não foi contabilizada como persistência.
- A página 5 contém a primeira versão salva, usada como baseline. A página 25 é a revisão de teste final, preservada para inspeção.

## Fidelidade e limites reais

A composição desktop foi observada visualmente no render real, incluindo sobreposição de texto/modelo, contorno, avatares circulares e separadores. **Não há selo de fidelidade total, pixel diff aprovado ou benchmark.** Persistem diferenças de métricas tipográficas, sombras, contornos finos e recorte/posicionamento dos avatares. A estrutura está achatada em camadas nativas; não preserva todos os agrupamentos semânticos do Figma.

**Atualização das fontes:** o responsável forneceu o diretório dos arquivos, confirmou possuir licença e autorizou mantê-los na biblioteca. Regular 400 e Ultrabold 800 foram instalados na biblioteca nativa do laboratório B e verificados como fontes web locais no render. A seção abaixo descreve o método e a evidência. A primeira captura, anterior a essa instalação, não tinha fontes web e permanece como histórico privado. Não houve extração de fontes do sistema nem download arbitrário de binários.

*Histórico (2026-12-01, substituído pela seção de 2026-12-02):* o frame mobile não existe. A montagem usava posições desktop: em 1440/768/390 px ficaram fora do viewport, respectivamente, **2/6/7 botões**. O documento não mostrava overflow horizontal porque a raiz tinha `overflow: hidden` e cortava o conteúdo. Isso foi registrado como **falha de responsividade**, não aprovação por scrollWidth.

O teste com `prefers-reduced-motion: reduce` não inclui animação adicionada por este helper. A verificação de teclado/semântica foi parcial; contraste sobre a textura fotográfica e alternativas textuais completas não foram homologados. Transporte entre sites, globals e a matriz completa de browsers/providers continuam pendentes. Remover a extensão e bloquear origens externas validou o recorte de frontend/mídia/fontes desta página no laboratório B; transporte para outro site ainda não foi testado.

## Fontes licenciadas na biblioteca B

Autorização posterior do responsável em 2026-12-01: confirmou possuir licença e permitiu conservar as fontes na biblioteca. O registro de direitos aqui é essa confirmação do usuário. Os arquivos licenciados e a origem privada permanecem somente em área ignorada.

Instalação efetiva: [família na biblioteca nativa](http://127.0.0.1:8087/wp-admin/post.php?post=32&action=edit), `elementor_font` 32, família Neue Machina, pesos 400/800 e estilo normal. OTFs fornecidos foram preparados em WOFF2 com FontTools/Brotli já instalados; comparação CFF, cmap e ordem dos 547 glifos preservou o conteúdo verificado. Os WOFF2 têm 32.984 e 31.440 bytes. Nenhuma dependência de workspace foi adicionada.

Foi usado o uploader nativo WordPress no contexto específico `elementor-admin-font-upload`, com sessão/capacidades e nonce permanecendo na página. As duas variações foram preenchidas no formulário gerado pelo módulo e salvas pelo botão Publish. Não houve alteração de plugin, executor na extensão, permissão global de upload ou configuração de banco por SQL. O schema foi conferido nos arquivos instalados do PRO Elements 4.4.2: `modules/assets-manager/asset-types/fonts-manager.php` e `fonts/custom-fonts.php`. Este resultado usa a biblioteca do provider B; não homologa Free ou Pro oficial.

Verificação anônima em Chrome 158.0.8127.89, com a extensão removida e origens externas bloqueadas:

- Dois `FontFace` Neue Machina com pesos 400/800 e estado `loaded`.
- `CSS.getPlatformFontsForNode` confirmou `isCustomFont: true`, `NeueMachina-Regular` no texto e `NeueMachina-Ultrabold` no H1; portanto a prova não depende de inferir a fonte a partir de `font-family` computado.
- Dois recursos WOFF2 da própria origem B, HTTP 200, MIME `font/woff2`; SHA-256 dos bytes servidos igual aos arquivos preparados.
- Dez imagens locais continuaram completas e o desktop 1920 × 900 continuou sem corte de botões. As falhas de responsividade menores continuam pendentes.
- A tentativa legada a `fonts.googleapis.com` foi bloqueada; os dois pesos locais carregaram mesmo assim. Não se declarou ausência de tentativas externas.

[Evidência sanitizada das fontes](evidence/local-font-library-2026-12-01.json). Operação e binários em `.local/hero/fonts/`, incluindo `registry.private.json`, originais OTF, WOFF2, `library.private.json`, `native-library.mjs`, `native-verify.mjs` e `render-proof.private.json`. A captura atual está em `.local/hero/frontend.png`; a anterior foi preservada em `.local/hero/fonts/before-fonts.png`. Comandos reais: Python com `fontTools.ttLib.TTFont` para preparação/comparação; `node apps/extension/.local/hero/fonts/native-library.mjs ... --font-library install` para upload/salvamento; `node apps/extension/.local/hero/fonts/native-verify.mjs ... --render-only yes` para prova no navegador. Não houve mudança em código de produto, portanto não foi repetida a suíte de aplicação nesta unidade de dados/documentação.

## Responsividade e T05 — 2026-12-02

Executor Claude Code, branch `feat/poc-extension`, base `97ecfaf`. Mesmo laboratório B (Core 4.4.2 + PRO Elements 4.4.2), Chrome 158.0.8127.89 headless, Node 24.11.1. Breakpoints ativos lidos no próprio site por `wp eval` da API `breakpoints->get_breakpoints_config()`: tablet ≤ 1024 e mobile ≤ 767; laptop, tablet_extra, mobile_extra e widescreen desativados. A configuração do kit não foi alterada.

**Variantes nativas usadas.** Conferidas nos arquivos instalados: `modules/atomic-widgets/styles/styles-renderer.php` envolve cada variante `meta.breakpoint` na media query do breakpoint ativo. `style-schema.php` e `size-constants.php` aceitam `vw`, `%` e `auto` em tamanhos, além de `order`, `gap` com `layout-direction` e `flex-wrap`. `flexbox.php` aceita a tag `header`. A unidade `custom` do controle nativo de tamanho é emitida como `size` cru tanto pelo PHP (`Size_Transformer`) quanto pelo `editor-canvas.js`, e o `editor-controls.js` oferece essa unidade no controle. Não houve widget HTML, CSS customizado (`custom_css` nulo em todas as variantes), CSS remoto, screenshot como conteúdo nem escrita direta em `_elementor_data`.

**Reestruturação.** O helper [atomic-responsive-layout.mjs](scripts/atomic-responsive-layout.mjs) recebe a árvore salva/reaberta, plana e absoluta, junto com um plano assistido privado. Ele agrupa as 32 camadas em nove `e-flexbox` semânticos: cabeçalho com tag `header`, menu, palco, mensagem, avatares, estatísticas e três itens de estatística. As camadas e seus IDs são preservados. Validações estritas exigem que cada camada seja colocada uma única vez e recusam ciclos, IDs desconhecidos, props fora da allowlist, unidades inválidas, `display: none` e `overflow` diferente de `visible`. Limites: 150 camadas, 30 grupos e profundidade 4. O status permanece `unverified` até ser conferido no editor e no render. É montagem assistida, não conversor universal.

- **Desktop (> 1024):** a composição 1920 × 900 é escalada proporcionalmente em `vw`. A raiz passou a ter largura 100%, altura 46,875vw e nenhum `overflow: hidden`. Títulos e parágrafos usam altura `auto`, o que não desloca o texto, e linhas de 2 px mantêm a espessura.
- **Piso de legibilidade (segunda revisão):** cabeçalho e menu passaram a ser linhas flex nativas no desktop (`space-between` e gap). O deslocamento vertical do design virou margem superior, e as posições em 1920 se mantêm. O menu, o botão do cabeçalho, o CTA e os rótulos das estatísticas usam `minFontPx: 12`. O helper emite fonte, entrelinha e caixa como `max(<px>px, <vw>vw)` na mesma proporção, de modo que em 1920 o valor é o do design e abaixo de 1440 ele não cai além do valor legível da referência. O contêiner do cabeçalho tem piso de 720 px, por isso em 1025 ele avança cerca de 37 px além da coluna do CTA. Isso é desvio declarado da composição, não reprodução. O kit e os breakpoints globais não foram alterados.
- **Tablet (≤ 1024) e mobile (≤ 767):** são **adaptações declaradas**, não reprodução de frames inexistentes. Usam fluxo flex nativo: cabeçalho com menu em linha própria, título sobreposto à pessoa como no desktop, mensagem com avatares e CTA, e estatísticas. No tablet, estatísticas e mensagem ficam lado a lado, como no desktop; no mobile ficam em uma coluna, com a mensagem antes das estatísticas. A ordem do DOM e do Tab não muda.

Mutação: somente a raiz `bf5d55f4` da página 25 foi substituída, após conferir o ID no editor, por `document/elements/delete` + `document/elements/import`, como no harness anterior. O salvamento foi feito por clique real no Publish nativo, aguardando `isSaving=false` e `isChanged=false`, sem alertas. Depois do reload, o editor tinha a mesma estrutura do preparado: 42 elementos, com 42 variantes desktop, 42 tablet e 27 mobile. Árvore anterior preservada em `.local/hero/before-responsive.json`. Página 5, fonte 32 e attachments não foram alterados; página 5 respondeu HTTP 200.

**Render anônimo verificado** sem extensão, com origens externas bloqueadas (só `fonts.googleapis.com` tentou e foi bloqueada) e `prefers-reduced-motion: reduce`. Neue Machina 400/800 carregou e as duas media queries da raiz estavam presentes. Resultados da segunda revisão, depois de salvar e reabrir, em 1920, 1440, 1280, 1025, 1024, 768, 767 e 390 px:

| Critério | Resultado |
| --- | --- |
| Sete botões dentro do viewport, alcançáveis por hit-test no centro, texto cabendo na caixa | 7/7 em todas as larguras |
| Ancestral com `overflow` hidden/clip sobre botões ou textos | 0 |
| `scrollWidth` do documento | igual à largura em todas |
| Elementos fora da raiz / sobreposição entre textos e botões | 0 / 0 |
| Dez imagens locais carregadas, visíveis, mesma origem | 10/10; avatares 64/48/52/44 px circulares |
| Tab do topo: ordem menu-1…menu-5, botão do cabeçalho, CTA; `:focus-visible`; dentro do viewport | 7/7 em todas (anel nativo `auto 1px`) |
| Menor fonte de botão / de texto não decorativo | 1920: 16/20 px; 1440: 12/15; 1280: 12/13,3; 1025: 12/12; ≤ 1024: 14/16 |
| Tamanhos `custom` persistidos após reabrir | 26, todos na forma `max(Npx, Nvw)` |

Na primeira revisão (`a7cd093`), o menor texto do menu era 8,54 px em 1025 e 10,67 px em 1280, o que reprovava a legibilidade nessa faixa. A segunda revisão substituiu a raiz de novo porque a saída visual abaixo de 1440 mudou.

Comparação de pixels feita no próprio Chrome, apenas informativa e sem limiar de aprovação: o render 1920 contra o **render Elementor anterior de 2026-12-01**, e não contra o Figma, teve diferença média 0,02 e 0% de pixels com Δ > 40. Isso significa que a reestruturação não mudou o desktop já existente. Contra a referência Figma 1440 × 675, a diferença média foi 13,26 e 8,59% dos pixels tiveram Δ > 40. As diferenças tipográficas e verticais em relação ao Figma continuam, e não há fidelidade integral.

**Limites desta unidade.**

- Na faixa 1025–1439, os textos com piso ficam em 12 px, enquanto o título e as imagens continuam escalando. A composição nessa faixa é uma adaptação, com o cabeçalho mais largo que a coluna do CTA em 1025.
- Os glifos ultrapassam verticalmente as caixas com line-height 100% do design, como 431 px de conteúdo em uma caixa de 400 no H1. Não há corte nem sobreposição.
- Logo, avatares e pessoa continuam com `alt=""`; alternativas textuais e contraste sobre a textura não foram homologados. O foco usa o anel nativo do Chrome, sem medição de contraste.
- O preview do editor em modo tablet/mobile não foi capturado. A prova responsiva é o readback das variantes persistidas mais o render público.

**T05 parcial**, executado na primeira revisão (`a7cd093`) no editor, em viewport 1600 × 1000, com entradas reais via CDP. Só cobriu o texto do CTA; gap e tipografia pelos controles continuam pendentes. Undo/redo de edição de texto não prova undo/redo da inserção, então T11 também continua parcial neste recorte.

1. O CTA foi selecionado por clique no preview e o controle de texto do painel (TipTap/ProseMirror) recebeu clique. Com `End` e digitação de ` T05`, modelo e preview mudaram.
2. Um clique no título do painel retirou o foco do campo, que foi para BODY. `Ctrl+Z` restaurou exatamente o valor original e `Ctrl+Shift+Z` reaplicou a edição.
3. Publish e reabertura persistiram a edição, que também apareceu no HTML público.
4. Com `Ctrl+A`, o texto original foi digitado de volta pelo mesmo controle. Depois de Publish e reabertura, o valor ficou idêntico ao original e o HTML público voltou ao texto original.
5. Resíduo real: abrir o painel do botão fez o editor nativo persistir `link: {isTargetBlank: null}` no CTA, sem URL. O botão continua renderizado como `<button>`, mas o hash da árvore difere do anterior apenas nesse elemento. Não foi limpo por comando interno; a reimportação da segunda revisão o removeu, e as configurações atuais do CTA são `classes` e `text`. O T05 não foi repetido depois disso.

## Revisão independente Q10/Q11 — 2026-12-02

A revisão de `8b56e76` + `a34bf8a` apontou defeitos em [bridge-atomic-layers.mjs](scripts/bridge-atomic-layers.mjs). Correções feitas no builder desktop:

- **Q10:** todo número que chega a uma prop emitida agora é validado como finito e dentro de limites: `fontSize` 1–1000, `cornerRadius` 0–10000, `strokeWeight` 0–1000, `lineHeight` por unidade (`PERCENT` 1–1000, `PIXELS` 1–10000) e opacidade de pintura 0–1. `fontWeight` só aceita 100–900 em múltiplos de 100, como número ou string. Strings CSS, `NaN` e `Infinity` são recusados. Isso é validação do helper; não foi testado se o save do Elementor recusaria esses valores.
- **Q11:** formas e preenchimentos não suportados geram perda por nó, em vez de sumir: preenchimento de retângulo/frame, vetor, preenchimento não sólido de texto ou botão, preenchimento da raiz, traço em imagem, opacidade de nó e `lineHeight` AUTO aproximado. O relatório diz `lossesExhaustive: false`, porque campos que o helper não inspeciona (efeitos, blend, constraints, auto layout) não são listados.
- **Observações menores:** só pinturas visíveis são usadas, e a opacidade da pintura entra no alfa da cor. O fundo da raiz fica na origem local (0,0), como os filhos. CRLF vira uma única quebra, e U+2028/U+2029 também viram quebra.
- **Mídia:** o mapa id/URL é declarado pelo operador. A checagem de URL só limita a origem/caminho declarados e não prova que o attachment ID é aquele arquivo; com input não confiável, é preciso conferir cada attachment no WordPress.
- **Fontes:** o aviso fixo "font binaries not supplied" foi removido. Agora, só quando há famílias referenciadas, o helper avisa que disponibilidade e licença precisam de verificação externa.

**Proveniência do modelo:** o `prepared.json` privado foi gerado às 21:36 (-03), antes do commit `8b56e76` (blob `6914ca5`). Reexecutado em memória, o builder de `8b56e76` e o builder corrigido reproduzem o mesmo conteúdo normalizado (IDs aleatórios ignorados). As validações novas não geraram o modelo retroativamente. Para o input real, a única diferença é o relato de 7 traços omitidos nos avatares. Por isso a página 25 não foi reconstruída por causa de Q10/Q11.

**Evidências públicas corrigidas:**
- [Fontes](evidence/local-font-library-2026-12-01.json): rótulo `user-confirmed-license-keep-in-library`; tentativa a `fonts.googleapis.com` bloqueada, com os pesos locais carregando sem ela; e viewports e ordem de Tab rotulada da execução pós-fontes, tirados dos dados brutos existentes.
- [HERO histórica](evidence/assisted-native-hero-2026-12-01.json): marcada como histórico anterior às fontes. As medições foram preservadas e os campos superados apontam para os artefatos posteriores; os rótulos de Tab dessa execução não sobreviveram nos dados brutos.
- [Responsiva](evidence/responsive-hero-2026-12-02.json): SHAs dos helpers, ambiente, ponteiro privado, segunda revisão, T05/T11 parciais e o significado de cada comparação de pixels.

## Comandos, artefatos e continuidade

Executados, além de import/save/readback reais:

```powershell
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension test
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension typecheck
node --check apps/extension/scripts/bridge-atomic-layers.mjs
git diff --check
```

Resultado: 158 testes Vitest aprovados, incluindo oito regressões do helper; typecheck e syntax check aprovados. pnpm usado pela distribuição local pinada da coordenação, conforme [verificação anterior](NATIVE_PANEL.md). Nenhuma dependência, contrato, lockfile, infraestrutura ou documento de estado compartilhado foi alterado por esta frente.

Em 2026-12-02, os mesmos comandos de `test`, `typecheck` e `node --check` foram executados também para `atomic-responsive-layout.mjs`. Resultado: **166 testes aprovados** (158 anteriores + oito novos do helper responsivo, com entradas sintéticas que não certificam editor nem render), typecheck aprovado e `git diff --check` limpo. Nas correções da revisão, a suíte foi para **177 testes aprovados** (+7 regressões do builder e +4 das opções `minFontPx`, `desktopFlow` e `minWidthPx`); typecheck, `node --check` e `git diff --check` foram repetidos. Comandos locais da unidade, com scripts privados não versionados:

```powershell
node apps/extension/.local/hero/responsive-prepare.mjs
node apps/extension/.local/hero/responsive-run.mjs --mutate yes --verify yes --compare yes --secrets-dir <segredos B>
node apps/extension/.local/hero/responsive-run.mjs --t05 run --secrets-dir <segredos B>
node apps/extension/.local/hero/responsive-run.mjs --verify yes --compare yes
```

Plano privado em `responsive-plan.mjs`. Relatórios, readbacks, árvores antes/depois de T05 e capturas `vp-<largura>.png` ficam em `.local/hero/responsive/`, que é ignorado. A senha é lida em memória e não aparece na saída.

Material privado preservado em `apps/extension/.local/hero/`: `prepare.mjs`, `media.json`, `prepared.json`, `native-run.mjs`, `readback.json`, `reopened.json`, `render.json`, `independent-render.json` e `frontend.png`. O script local usa credencial do laboratório lida diretamente em memória, perfil isolado e destinos B fixos; não imprime senha/cookie/nonce. Comandos locais efetivos: `node apps/extension/.local/hero/prepare.mjs` e `node apps/extension/.local/hero/native-run.mjs --secrets-dir <diretório de segredos B> --browser chrome --site b --render-only yes`. A mutação é separada e recusa destino diferente da própria árvore registrada. Perfis e relatórios brutos permanecem em `test-results/`, ignorado. Não publicar esses diretórios.

Um pacote privado autocontido foi preparado em `.local/hero/package-uBIka3/`: dez PNGs individuais (10.981.937 bytes), SHA-256 dos bytes copiados, manifesto privado com procedência, árvore de entrada e árvore reaberta. Não contém a screenshot de referência nem binários de fontes. É material do caso local B; IDs precisam de remapeamento para outro site e não há selo de pacote comercial homologado. `package-location.json` aponta para esse diretório.

A coordenação deve integrar os commits após revisão e registrar em PROJECT_STATUS/POC_TEST_REPORT: resultado nativo assistido, fontes locais verificadas no laboratório B, paste/botão da extensão pendentes, ações não configuradas, responsividade adaptada e verificada no laboratório B, com piso de 12 px em 1025–1439, T05 e T11 parciais, e Q10/Q11 resolvidos no builder. Composição aproximada; a revisão visual contra o Figma continua pendente. F1 e gates posteriores permanecem abertos; sem deploy, push, merge ou modificação de cliente.

## Revalidação da coordenação — 2026-12-02

Após integrar o checkpoint Claude `993a9d2`, a coordenação repetiu somente a leitura do frontend nas oito larguras. Sete controles, foco por Tab, dez imagens locais e dois pesos de fonte carregados passaram em cada recorte, sem clipping horizontal/sobreposição. O excesso vertical de tinta dos glifos nas caixas de entrelinha curta permanece visível e sem corte; contraste e fidelidade integral continuam sem aprovação. [Evidência sanitizada da repetição](evidence/coordinator-hero-2026-12-02.json). Isso não reexecuta a edição/undo/save do editor nem amplia a matriz para Free/Edge.
