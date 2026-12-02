# HERO assistida — teste nativo de 2026-12-01

**Resultado: uma HERO desktop real foi inserida, salva e reaberta no Elementor do laboratório B, com 33 elementos Atomic e dez imagens locais.** O frontend foi capturado em 1920 × 900, anonimamente, após remover a extensão e bloquear origens externas. Isso conclui um experimento assistido; fidelidade integral, responsividade e a F1 continuam sem aprovação.

- [Frontend local](http://127.0.0.1:8087/?page_id=25)
- [Editor local](http://127.0.0.1:8087/wp-admin/post.php?post=25&action=elementor)
- [Evidência técnica sanitizada](evidence/assisted-native-hero-2026-12-01.json)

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

O frame mobile não existe. A montagem usa posições desktop: em 1440/768/390 px ficaram fora do viewport, respectivamente, **2/6/7 botões**. O documento não mostrou overflow horizontal porque o conteúdo é cortado. Isso é **falha de responsividade**, não aprovação por scrollWidth. Uma adaptação exige outro trabalho explícito; não foi inventada reprodução mobile.

O teste com `prefers-reduced-motion: reduce` não inclui animação adicionada por este helper. A verificação de teclado/semântica foi parcial; contraste sobre a textura fotográfica e alternativas textuais completas não foram homologados. T05 por edição nos controles, undo/redo, transporte entre sites, globals e a matriz completa de browsers/providers continuam pendentes. Remover a extensão e bloquear origens externas validou o recorte de frontend/mídia/fontes desta página no laboratório B; transporte para outro site ainda não foi testado.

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

## Comandos, artefatos e continuidade

Executados, além de import/save/readback reais:

```powershell
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension test
pnpm --config.verify-deps-before-run=false --filter @webmaster/extension typecheck
node --check apps/extension/scripts/bridge-atomic-layers.mjs
git diff --check
```

Resultado: 158 testes Vitest aprovados, incluindo oito regressões do helper; typecheck e syntax check aprovados. pnpm usado pela distribuição local pinada da coordenação, conforme [verificação anterior](NATIVE_PANEL.md). Nenhuma dependência, contrato, lockfile, infraestrutura ou documento de estado compartilhado foi alterado por esta frente.

Material privado preservado em `apps/extension/.local/hero/`: `prepare.mjs`, `media.json`, `prepared.json`, `native-run.mjs`, `readback.json`, `reopened.json`, `render.json`, `independent-render.json` e `frontend.png`. O script local usa credencial do laboratório lida diretamente em memória, perfil isolado e destinos B fixos; não imprime senha/cookie/nonce. Comandos locais efetivos: `node apps/extension/.local/hero/prepare.mjs` e `node apps/extension/.local/hero/native-run.mjs --secrets-dir <diretório de segredos B> --browser chrome --site b --render-only yes`. A mutação é separada e recusa destino diferente da própria árvore registrada. Perfis e relatórios brutos permanecem em `test-results/`, ignorado. Não publicar esses diretórios.

Um pacote privado autocontido foi preparado em `.local/hero/package-uBIka3/`: dez PNGs individuais (10.981.937 bytes), SHA-256 dos bytes copiados, manifesto privado com procedência, árvore de entrada e árvore reaberta. Não contém a screenshot de referência nem binários de fontes. É material do caso local B; IDs precisam de remapeamento para outro site e não há selo de pacote comercial homologado. `package-location.json` aponta para esse diretório.

A coordenação deve integrar os commits após revisão e registrar em PROJECT_STATUS/POC_TEST_REPORT: resultado nativo assistido, fontes locais verificadas no laboratório B, paste/botão da extensão pendentes, ações não configuradas e responsividade reprovada no recorte. F1 e gates posteriores permanecem abertos; sem deploy, push, merge ou modificação de cliente.
