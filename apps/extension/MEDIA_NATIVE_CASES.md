# Transporte PNG: contêiner explícito e falha HTTP induzida, 2026-12-04

Relatório da frente Claude (branch `codex/poc-media-native-cases`, base `904aa3e`). Escopo: duas provas reais pendentes do mesmo módulo PNG, sem features novas, sem alteração de runtime `src/media/*`, contratos, dependências, permissões ou documentos de estado compartilhados. O estado oficial continua em [MEDIA.md](MEDIA.md) e [PROJECT_STATUS](../../docs/PROJECT_STATUS.md); a coordenação integra.

## Autorização e laboratório

- Marcador novo `.local/claude-media-cases/lab-ready.json` da coordenação: snapshot `20261204T105108840454Z`, base `904aa3e`, `allowedPages {a:52, b:111}`, baseline A52 = raízes `916b1e0/1574c53/8f3b8e8` + mídias 53/57/58/62; B111 = `e44f18d/3db9970` + 112/113/114/118. Os marcadores `media-f1-resume` e o snapshot fixo do `media-smoke.mjs` não foram usados.
- WordPress 7.1.5. A: `127.0.0.1:8086`, Elementor Free 4.4.2. B: `127.0.0.1:8087`, Free + PRO Elements 4.4.2 (não Pro oficial). Projeto Docker `webmaster-poc` já existente; nenhum serviço, plugin, permissão ou configuração foi alterado.
- Build própria `apps/extension/.output/chrome-mv3` (gate `true` já em `904aa3e`): agregado `3c861b3d35bad404c72d8aa81e13c0da43d9b5e7ad47d56836496d73f27b5eda`, idêntica arquivo por arquivo à build ativa do root e à usada nas quatro jornadas aprovadas. Manifest: `scripting` e as mesmas quatro origens locais.
- Navegadores: Chrome 158.0.8127.108 e Edge 158.0.4370.45, headless, perfil temporário novo por execução, CDP em loopback (harness `cdp-lab.mjs`, inalterado). Login pelo formulário nativo; a senha só é lida em memória. Nenhum navegador, perfil ou clipboard pessoal.
- Fonte: somente A53 (PNG própria 32×32, 1791 bytes, SHA-256 `d08ea158f14c474163c1128590963fc26c29626b88bf773aee8a17dcbe884b32`, alt `WebMaster PNG de teste`), conferida antes de cada execução. Todas as raízes de A52 seguiram capturáveis, com exatamente uma imagem cada.

## Harness

`scripts/media-native-cases.mjs` com `--case container | verify-container | http-403`:

- Antes e depois de cada execução, reconcilia por WP-CLI somente leitura nos dois sites: todos os IDs de attachment, attachments próprios, arquivos `webmaster-media-*`, SHA-256 do `_elementor_data` e `post_modified_gmt` de A52/B111. Toda mídia própria precisa estar reconhecida explicitamente (`--acknowledge-a/b`), e o baseline do marcador precisa continuar presente. Raízes do editor são conferidas contra o marcador mais as raízes próprias declaradas (`--known-own-roots`).
- Só observa por `Runtime.evaluate`. As ações sob teste usam mouse real: clique no navegador nativo para selecionar e cliques reais no painel. A exceção, declarada, é o setup do contêiner.
- Não há limpeza nem nova tentativa automática. Cada execução faz uma operação e fecha o navegador no `finally`.

## Caso 1: inserção em contêiner explícito

**Setup nativo declarado, distinto da inserção:** `$e.run('document/elements/import')` de um único `e-flexbox` vazio no fim de B111, salvo pelo botão nativo Publicar/Atualizar e reaberto. Resultado: contêiner próprio `d26285b`. As duas raízes preexistentes ficaram iguais. Não houve escrita em `e44f18d/3db9970` nem nas raízes fonte, e nenhuma escrita direta em `_elementor_data`.

| Execução | Resultado |
| --- | --- |
| Chrome, A52→B111, contêiner vazio (**prova composta**: inserção/readback/histórico/save de `container-chrome-ab-1796381901974`, com `ok=false` por falha posterior de comparação do harness; reabertura/frontend das verifies somente leitura `…2115540` e `…3789571`. Não há execução única `ok=true` do contêiner no Chrome) | Seleção por clique real no navegador do Elementor. O status de Preparar mostrou `contêiner d26285b`. Transportar com duplo clique real criou só a mídia nova **B125** (bytes/SHA, 32×32, alt, URL local). Resultado: exatamente um filho novo `7ac891c` no contêiner, sem wrapper, mesma sequência de elementos da fonte, raízes/preexistentes e propriedades do contêiner inalteradas, IDs/estilos independentes e únicos, estilos locais renderizados. Ctrl+Z restaurou literalmente o documento anterior à inserção, com a mídia mantida na biblioteca. Ctrl+Shift+Z restaurou conteúdo, propriedades e referência à B125, preservando contêiner e raízes. Save nativo real. |
| Chrome, verificação somente leitura | Navegador e login novos reabriram B111 sem salvar: contêiner com um filho referenciando B125, semanticamente igual à fonte persistida e preexistentes iguais. Frontend em BrowserContext novo, sem login, com a extensão removida e a origem A bloqueada: a URL local da B125 carregou 32×32 com alt, **dentro** do elemento `d26285b` e da raiz `7ac891c`. Nenhum attachment novo e B111 não foi salva. |
| Edge, A52→B111, contêiner já com o filho `7ac891c` | Mesmo fluxo completo, com mídia nova **B130**: exatamente um filho novo `df3bfb5` **após** o irmão existente, que ficou literalmente igual no editor após inserir, desfazer e refazer; semanticamente igual após reabrir. Undo exato, redo com conteúdo e referência preservados, save, reabertura e frontend anônimo sem extensão, com origem bloqueada e a imagem dentro do contêiner. Exatamente um attachment e um arquivo novos. |

**Comparações e normalizações, registradas como achados:**
- Redo: o Elementor regenera IDs internos de estilos locais, como já registrado no B→A. A comparação normaliza somente IDs locais de elementos e estilos e mantém a referência ao attachment.
- Memória × persistido: o JSON do editor logo após a importação tem `_element_id:''` e não tem `editor_settings:[]`. A forma recarregada do banco é o inverso. As reaberturas são comparadas persistido com persistido, ou seja, filho reaberto × raiz fonte carregada do banco.
- Provider: o editor de B (Free+PRO Elements) carrega variantes de estilo com `custom_css:null`, e o editor de A (Free) omite a chave. No `_elementor_data` persistido, as duas árvores foram verificadas iguais por leitura WP-CLI. Só `custom_css === null` é tratado como ausente; qualquer valor não nulo continua reprovando.

## Caso 2: falha HTTP de upload induzida (403)

**Fault injection HTTP no navegador, não erro espontâneo do servidor.** Antes do clique, `Fetch.enable` foi ativado somente na aba de teste B111, no estágio Request. Em `http-403-chrome-ab-1796382192457` o padrão era a URL exata; nas finais seriais `http-403-chrome-ab-1796383424307` e `http-403-edge-ab-1796383514876`, depois do H01, o padrão `*/wp-admin/async-upload.php*` falha fechado. A primeira requisição pausada (POST exato) recebeu `Fetch.fulfillRequest` 403 com JSON próprio `{"success":false,…"WebMaster browser fault injection 403"}`. O corpo multipart nunca foi enviado ao servidor. Qualquer pausa adicional seria bloqueada e contada. O handler lê só URL e método; `postData`, headers, nonce e cookies não foram lidos nem gravados.

Escolha do 403, conferida na fonte instalada `wp-includes/js/plupload/wp-plupload.js` (WP 7.1.5; leitura própria, confirmada pela coordenação):
- `error()` (211–218) só entra em `tryAgain` para imagem com status 500–599.
- `tryAgain` (122–198) lê `x-wp-upload-attachment-id`. Sem esse header, termina em erro sem rede. Com ele, faz até cinco POSTs `media-create-image-subsizes` para `ajaxurl` e depois um POST com `_wp_upload_failed_cleanup` (linha 155), que é **cleanup nativo do WordPress**.
- No erro, o 403 chama `file.attachment.destroy()` (221–223) sobre o **modelo temporário do cliente** criado pelo uploader. Isso é comportamento nativo, não rollback do WebMaster: a extensão não apaga mídia nem desfaz upload.

O 5xx com header real (fase Response, depois de o servidor criar o attachment) é outro caso, que pode terminar em sucesso, incerteza ou remoção pelo cleanup nativo. Não foi exercitado e não há garantia universal sobre ele.

Resultado (A52→B111, alvo fim do documento sem seleção; `…2192457` no Chrome, confirmada com contagens estritas pelas finais seriais `…3424307` no Chrome e `…3514876` no Edge):
- Pausas: 1. Respostas 403: 1. Extras bloqueadas e inesperadas: 0. Uma requisição e uma resposta 403 observadas na aba; `wp.Uploader.errors` = 1.
- **Resposta conservadora:** `Recusado: Resultado incerto… O upload pode ter criado mídia; confira a biblioteca antes de recarregar.` A extensão classifica como **incerto**, não como falha limpa, porque o `addFile` já tinha iniciado (`started:true`). Isso é intencional e não finge rollback. Nenhum ID de mídia foi citado.
- Nenhum elemento inserido (JSON do documento idêntico), editor não sujo, origem A inalterada.
- Repetição: Transportar ficou desabilitado e um clique real nele não alterou nada. Cliques sintéticos em Transportar e Preparar foram ignorados (status e `aria-busy` inalterados). Um Preparar real recusou com "Resultado incerto", então o contexto incerto não foi reutilizado e Transportar continuou desabilitado. Nenhuma requisição adicional ao endpoint.
- Reconciliação depois: nenhum attachment novo em A ou B (lista completa de IDs igual), nenhum arquivo `webmaster-media-*` novo, e `_elementor_data`/`post_modified_gmt` de B111 iguais, logo sem salvamento automático.
- O contexto incerto existia só na memória daquele navegador temporário, que foi fechado. Nenhuma operação seguinte o reutilizou; a seguinte começou com perfil novo e reconciliação completa.

## Revisão intermediária do harness (QA) e correções

A revisão da frente QA sobre uma cópia fixa anterior (`61286b75…`) apontou H01–H08. Correções feitas só no harness, na documentação e na evidência; o runtime ficou intacto.
- **H01 (P2):** a interceptação agora falha fechada. O padrão `*/wp-admin/async-upload.php*` pausa qualquer variação do endpoint; só o POST com a URL local exata esperada recebe 403, e todo o resto recebe `Fetch.failRequest` no navegador. Contadores de upload passam a usar o path, não igualdade exata. A primeira execução 403 usava padrão exato e também provou zero attachments, mas não falharia fechada diante de variações.
- **H02:** exige `requestWillBeSent === 1`, respostas exatamente `[403]` e `paused === 1`, logo após a falha e de novo depois das repetições e do novo Preparar.
- **H03:** a reconciliação lista os IDs de revisões/autosaves (`post_type=revision`, `post_parent`) do post de destino antes e depois; só IDs.
- **H04:** a quantidade de POSTs `admin-ajax.php` na janela da falha é registrada como finding (só path e método). Heartbeat/editor geram ruído, então isso não prova ausência de ações internas.
- **H05:** o aninhamento no frontend virou check por raiz nova: imagem única, contêiner e raiz únicos, imagem dentro da raiz e raiz dentro do contêiner. Provado em verificação somente leitura dos filhos já salvos.
- **H06:** os perfis temporários ficam em `test-results/media-case-*/profile`, ignorados pelo Git, como **retenção local privada** (contêm a sessão WordPress local do laboratório). Não foram apagados nem versionados; nenhuma credencial aparece em logs, evidência ou commits.
- **H07:** `syntheticClicksIgnored` tem escopo limitado. Em Transportar, o botão já estava desabilitado (um evento em botão `disabled` não chega aos listeners). Só o Preparar habilitado exercita a recusa de `isTrusted` do painel. Não é prova universal contra spoofing.
- **H08:** o contêiner vazio (Chrome) não cobre o prefixo. A execução Edge `container-edge-ab-1796382387531` inseriu no mesmo contêiner já com o filho `7ac891c`. Esse filho preexistente ficou **literalmente** igual no editor após inserir, desfazer e refazer. **Após a reabertura, a comparação é semântica** (IDs locais normalizados e `custom_css:null` ≡ ausente), não literal. O prefixo está coberto por essa única execução Edge.

## Todas as execuções, incluindo falhas

Contagem tirada do campo `ok` de cada relatório bruto. Uma execução é um processo do harness, não uma jornada agregada. Na rodada inicial (marcador `lab-ready`, snapshot `20261204T105108840454Z`), as 7 execuções deram **3 `ok=true` e 4 `ok=false`**. Um relato anterior desta frente dizia "4 passaram e 3 falharam"; estava invertido e foi corrigido aqui.

| Relatório (`media-case-…`) | Execução | `ok` | Resultado | Efeito no laboratório |
| --- | --- | --- | --- | --- |
| `container-chrome-ab-1796381781186` | contêiner Chrome | false | Falhou em `LAB_TAB` antes de qualquer ação do painel: o harness passou a exigir o `targetId` da aba, e os alvos `tab`/`page` têm IDs distintos. Corrigido para a busca por URL, como no harness aprovado. | Só o setup declarado: `d26285b` vazio salvo. Sem upload. |
| `container-chrome-ab-1796381901974` | contêiner Chrome | false | Inserção, readback, histórico e save passaram. Falhou no harness ao comparar memória × persistido. | B125 inserida e salva no contêiner. |
| `verify-container-chrome-ab-1796382036763` | verify Chrome | false | Falhou na comparação por `custom_css:null` do provider. Somente leitura. | Nenhum. |
| `verify-container-chrome-ab-1796382115540` | verify Chrome | true | Passou: reabertura e frontend. | Nenhum. |
| `http-403-chrome-ab-1796382192457` | http-403 Chrome (padrão exato, antes do H01) | true | Passou. | Nenhum. |
| `container-edge-ab-1796382303442` | contêiner Edge | false | Inserção, readback e undo passaram. O check de redo do harness procurou a imagem no irmão (bug introduzido ao generalizar para contêiner não vazio); o redo literal do filho novo, incluindo o ID 129, passou. Não salvo. | **B129 órfã própria conhecida**, com bytes exatos, preservada. |
| `container-edge-ab-1796382387531` | contêiner Edge | true | Passou completo. | B130 inserida e salva. |

Rodada de revisão (novo marcador `review-ready`, snapshot `20261204T111255114408Z`; `lab-ready` continua como baseline original). Sem upload bem-sucedido novo, sem setup novo, só A52/B111.

| Relatório (`media-case-…`) | Execução | `ok` | Resultado | Efeito no laboratório |
| --- | --- | --- | --- | --- |
| `verify-container-chrome-ab-1796382861545` | verify Chrome (somente leitura; sobreposta) | true | 22/22 checks. Contêiner com exatamente `[7ac891c, df3bfb5]`; cada filho referencia sua mídia (B125/B130), é igual à fonte persistida, tem IDs independentes e readback exato. No frontend anônimo, sem extensão e com origem A bloqueada: para cada raiz, uma imagem, um contêiner e uma raiz, com imagem ⊂ raiz ⊂ contêiner (agora checks, H05). Revisões/autosaves iguais. | Nenhum. |
| `http-403-chrome-ab-1796382946144` | http-403 Chrome (H01–H04; sobreposta) | true | 17/17. `paused=1`, `fulfilled403=1`, 0 extras, 0 inesperadas, `requestWillBeSent=1`, respostas `[403]` logo após a falha e depois das repetições. Resposta "Resultado incerto", sem ID de mídia. Revisões/autosaves, `_elementor_data` e `post_modified` iguais. Finding: 1 POST `admin-ajax.php` na janela (ruído possível; não indica ação). | Nenhum. |
| `http-403-edge-ab-1796383042319` | http-403 Edge (H01–H04; sobreposta) | true | Mesmos 17/17 e as mesmas contagens. | Nenhum. |
| `http-403-chrome-ab-1796382855905` | http-403 Chrome (retomada anterior da mesma sessão; sobreposta) | true | 17/17, contagens estritas, nada novo. | Nenhum. |
| `http-403-edge-ab-1796382961745` | http-403 Edge (retomada anterior da mesma sessão; sobreposta) | true | 17/17, contagens estritas, nada novo. | Nenhum. |

Rodada final serial e isolada (mesmo `review-ready`, operador único, cada processo concluído antes do seguinte; sem upload bem-sucedido novo nem setup):

| Relatório (`media-case-…`) | Execução | `ok` | Resultado | Efeito no laboratório |
| --- | --- | --- | --- | --- |
| `http-403-chrome-ab-1796383424307` | http-403 Chrome 158.0.8127.108, 11:23:44Z | true | 17/17. `paused=1`, `fulfilled403=1`, 0 extras, 0 inesperadas, `requestWillBeSent=1`, respostas `[403]` logo após a falha e depois das repetições/Preparar. "Resultado incerto", sem ID de mídia. 15 IDs de revisão/autosave iguais antes e depois; `_elementor_data` e `post_modified` (11:07:13) iguais; 0 attachments e 0 arquivos novos. Finding: 1 POST `admin-ajax` (ruído possível). | Nenhum. |
| `http-403-edge-ab-1796383514876` | http-403 Edge 158.0.4370.45, 11:25:14Z | true | Os mesmos 17/17 e as mesmas contagens e reconciliações. | Nenhum. |

Verificação final isolada (H05), somente leitura, mesmo `review-ready`, zero navegadores e harness antes, operador único, sem upload, setup ou save:

| Relatório (`media-case-…`) | Execução | `ok` | Resultado | Efeito no laboratório |
| --- | --- | --- | --- | --- |
| `verify-container-chrome-ab-1796383789571` | verify Chrome 158.0.8127.108, 11:29:49Z | true | 22/22 checks, todos booleanos. Filhos exatamente `[7ac891c, df3bfb5]`: cada um referencia sua mídia (B125/B130), é igual à fonte persistida, tem IDs independentes e readback exato (bytes/SHA, 32×32, alt, URL local). Editor não sujo; IDs únicos no documento. Frontend em BrowserContext anônimo, extensão removida, origem A bloqueada: para cada raiz, 1 imagem, 1 contêiner e 1 raiz, com imagem ⊂ raiz ⊂ `d26285b` (checks). Em A e B, `_elementor_data`, `post_modified`, IDs de revisões/autosaves (9 e 15), attachments e arquivos iguais antes/depois. Harness medido `c31f66f4b2ee4eed95f317342f31a36e50a21b657a739f785188d11d5e9c877f`. | Nenhum. |

**Conjunto final de prova, posterior ao incidente:** `http-403-chrome-ab-1796383424307`, `http-403-edge-ab-1796383514876` e `verify-container-chrome-ab-1796383789571`.
- **Identidade do harness das duas HTTP seriais:** SHA `40ab67e7f6830925636192e9fa23cb9f522f8a57e173a8e900b14e9c245f3560`. É o arquivo do commit `2b68e9a`, **derivado depois das execuções** a pedido da coordenação; o worktree foi conferido limpo antes delas. Não é um hash medido durante a execução.
- **Verify final:** o hash foi medido no início, a partir dos bytes do próprio script.
- **Execuções iniciais:** não registram SHA do harness (o harness ainda não estava comitado); limite mantido.

**Limite operacional resolvido; as rodadas finais isoladas substituem a prova sobreposta.** Durante a rodada de revisão, duas retomadas da **mesma sessão e do mesmo worktree** ficaram ativas ao mesmo tempo: o monitor da coordenação tratou um evento intermediário de resultado como término e iniciou uma nova retomada enquanto a anterior continuava. As execuções `…2855905`/`…2961745` vieram da retomada anterior e se sobrepuseram a `…2861545`, `…2946144` e `…3042319`. Não houve ação externa nem teste desconhecido; uma versão anterior deste relatório chamava 8a/9a de "não atribuídas", o que foi corrigido. A coordenação encerrou a retomada antiga e passou a exigir resultado terminal e processo encerrado antes de nova retomada. Todas as execuções sobrepostas reportaram zero attachments/arquivos novos e nenhum save, mas ficam só como histórico. A verificação `…2861545` (somente leitura, checks de aninhamento no frontend) também se sobrepôs. Por isso foi repetida isoladamente em `verify-container-chrome-ab-1796383789571`, abaixo.

Nenhuma falha exigiu mudar o runtime `src/media/*`. Todas foram do harness novo e estão registradas. Nenhuma expectativa de produto (hash, limites, remetente, incerteza) foi afrouxada.

## Estado final para snapshot

- A52: sem alterações desde o marcador (`_elementor_data` e `post_modified` iguais). Raízes `916b1e0/1574c53/8f3b8e8`; mídias 53/57/58/62.
- B111: raízes `e44f18d`, `3db9970` (iguais) e o contêiner próprio `d26285b` com os filhos `7ac891c` (B125) e `df3bfb5` (B130). Mídias próprias 112/113/114/118 do baseline, mais 125/130 em uso e **129 órfã**. Nada foi apagado e não houve escrita fora de A52/B111.
- Reconciliação das execuções finais (HTTP seriais e verify isolada): A52 `post_modified` 04:39:50 inalterado; B111 `post_modified` 11:07:13 (save Edge da execução 7), sem saves posteriores; mídias próprias A 53/57/58/62 e B 112/113/114/118/125/129/130, iguais ao `review-ready`.
- Nenhum processo Chrome/Edge com perfil `media-case-*` ficou ativo. **PAUSADO_PARA_SNAPSHOT.**

## Verificação executada

- `pnpm run build` com check-manifest OK; `pnpm run test`: 529 testes em 25 arquivos passaram; `pnpm run typecheck` OK. Não houve mudança de runtime; os testes foram executados para confirmar a base.
- Na rodada de revisão, o runtime e a build estavam idênticos, então build, testes e typecheck não foram repetidos; só `node --check` do harness e uma simulação Node pura do critério de interceptação (modelo, não CDP).
- **Contagem literal dos relatórios brutos: 15, sendo 11 `ok=true`, 4 `ok=false` e 0 incompletos (pasta sem `report.json`).**
  - Rodada inicial: 7 (3 true, 4 false).
  - Revisão sobreposta: 5 (5 true), das quais 2 ficam fora da prova (`…2855905`, `…2961745`, retomada anterior) e 3 só como histórico.
  - Final: 3 (3 true), sendo 2 HTTP seriais e 1 verify isolada.
- Conferência própria do harness nesta unidade: `node --check` e probe offline dos guards de marcador (10/10). O `review-ready` agora exige `ready === true`; `checks` contém só booleanos e as URLs ficam em `data`. Nos relatórios brutos antigos não reescritos, a evidência derivada move valores não booleanos para `nonBooleanFieldsMovedFromRawChecks`. Runtime e build idênticos, então build e testes (529) não foram repetidos.

## Limites

Os perfis temporários são mantidos localmente e ignorados (H06). Uma direção (A→B) por caso. O B→A com contêiner não foi exercitado. O 5xx, o timeout real do uploader e a falha durante metadados/import não foram induzidos. Não houve Pro oficial nem auditoria completa de acessibilidade. O setup do contêiner é preparação nativa declarada, não fluxo de usuário. O restore do snapshot não foi ensaiado por esta frente. A F1 não é encerrada por este relatório.
