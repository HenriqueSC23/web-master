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
| Chrome, A52→B111, contêiner vazio | Seleção por clique real no navegador do Elementor. O status de Preparar mostrou `contêiner d26285b`. Transportar com duplo clique real criou só a mídia nova **B125** (bytes/SHA, 32×32, alt, URL local). Resultado: exatamente um filho novo `7ac891c` no contêiner, sem wrapper, mesma sequência de elementos da fonte, raízes/preexistentes e propriedades do contêiner inalteradas, IDs/estilos independentes e únicos, estilos locais renderizados. Ctrl+Z restaurou literalmente o documento anterior à inserção, com a mídia mantida na biblioteca. Ctrl+Shift+Z restaurou conteúdo, propriedades e referência à B125, preservando contêiner e raízes. Save nativo real. |
| Chrome, verificação somente leitura | Navegador e login novos reabriram B111 sem salvar: contêiner com um filho referenciando B125, semanticamente igual à fonte persistida e preexistentes iguais. Frontend em BrowserContext novo, sem login, com a extensão removida e a origem A bloqueada: a URL local da B125 carregou 32×32 com alt, **dentro** do elemento `d26285b` e da raiz `7ac891c`. Nenhum attachment novo e B111 não foi salva. |
| Edge, A52→B111, contêiner já com o filho `7ac891c` | Mesmo fluxo completo, com mídia nova **B130**: exatamente um filho novo `df3bfb5` **após** o irmão existente, que ficou literalmente igual após inserir, desfazer, refazer e reabrir. Undo exato, redo com conteúdo e referência preservados, save, reabertura e frontend anônimo sem extensão, com origem bloqueada e a imagem dentro do contêiner. Exatamente um attachment e um arquivo novos. |

**Comparações e normalizações, registradas como achados:**
- Redo: o Elementor regenera IDs internos de estilos locais, como já registrado no B→A. A comparação normaliza somente IDs locais de elementos e estilos e mantém a referência ao attachment.
- Memória × persistido: o JSON do editor logo após a importação tem `_element_id:''` e não tem `editor_settings:[]`. A forma recarregada do banco é o inverso. As reaberturas são comparadas persistido com persistido, ou seja, filho reaberto × raiz fonte carregada do banco.
- Provider: o editor de B (Free+PRO Elements) carrega variantes de estilo com `custom_css:null`, e o editor de A (Free) omite a chave. No `_elementor_data` persistido, as duas árvores foram verificadas iguais por leitura WP-CLI. Só `custom_css === null` é tratado como ausente; qualquer valor não nulo continua reprovando.

## Caso 2: falha HTTP de upload induzida (403)

**Fault injection HTTP no navegador, não erro espontâneo do servidor.** Antes do clique, `Fetch.enable` foi ativado somente na aba de teste B111, com o padrão exato `http://127.0.0.1:8087/wp-admin/async-upload.php` no estágio Request. A primeira requisição pausada (POST exato) recebeu `Fetch.fulfillRequest` 403 com JSON próprio `{"success":false,…"WebMaster browser fault injection 403"}`. O corpo multipart nunca foi enviado ao servidor. Qualquer pausa adicional seria bloqueada e contada. O handler lê só URL e método; `postData`, headers, nonce e cookies não foram lidos nem gravados.

Escolha do 403: no `wp-includes/js/plupload/wp-plupload.js` instalado (WP 7.1.5), linhas 216–217, um 5xx de imagem chama `tryAgain`. Sem header `X-WP-Upload-Attachment-ID`, ele termina em erro (linhas 125–137), mas o caminho com header faria `admin-ajax media-create-image-subsizes`. O 403 vai direto a `error()`, sem nenhuma requisição adicional. O 5xx não foi exercitado.

Resultado (Chrome, A52→B111, alvo fim do documento sem seleção):
- Pausas: 1. Respostas 403: 1. Extras bloqueadas e inesperadas: 0. Uma requisição e uma resposta 403 observadas na aba; `wp.Uploader.errors` = 1.
- **Resposta conservadora:** `Recusado: Resultado incerto… O upload pode ter criado mídia; confira a biblioteca antes de recarregar.` A extensão classifica como **incerto**, não como falha limpa, porque o `addFile` já tinha iniciado (`started:true`). Isso é intencional e não finge rollback. Nenhum ID de mídia foi citado.
- Nenhum elemento inserido (JSON do documento idêntico), editor não sujo, origem A inalterada.
- Repetição: Transportar ficou desabilitado e um clique real nele não alterou nada. Cliques sintéticos em Transportar e Preparar foram ignorados (status e `aria-busy` inalterados). Um Preparar real recusou com "Resultado incerto", então o contexto incerto não foi reutilizado e Transportar continuou desabilitado. Nenhuma requisição adicional ao endpoint.
- Reconciliação depois: nenhum attachment novo em A ou B (lista completa de IDs igual), nenhum arquivo `webmaster-media-*` novo, e `_elementor_data`/`post_modified_gmt` de B111 iguais, logo sem salvamento automático.
- O contexto incerto existia só na memória daquele navegador temporário, que foi fechado. Nenhuma operação seguinte o reutilizou; a seguinte começou com perfil novo e reconciliação completa.

## Todas as tentativas, incluindo falhas

| # | Execução | Resultado | Efeito no laboratório |
| --- | --- | --- | --- |
| 1 | contêiner Chrome | Falhou em `LAB_TAB` antes de qualquer ação do painel: o harness passou a exigir o `targetId` da aba, e os alvos `tab`/`page` têm IDs distintos. Corrigido para a busca por URL, como no harness aprovado. | Só o setup declarado: `d26285b` vazio salvo. Sem upload. |
| 2 | contêiner Chrome | Inserção, readback, histórico e save passaram. Falhou no harness ao comparar memória × persistido. | B125 inserida e salva no contêiner. |
| 3 | verify Chrome | Falhou na comparação por `custom_css:null` do provider. Somente leitura. | Nenhum. |
| 4 | verify Chrome | Passou: reabertura e frontend. | Nenhum. |
| 5 | http-403 Chrome | Passou. | Nenhum. |
| 6 | contêiner Edge | Inserção, readback e undo passaram. O check de redo do harness procurou a imagem no irmão (bug introduzido ao generalizar para contêiner não vazio); o redo literal do filho novo, incluindo o ID 129, passou. Não salvo. | **B129 órfã própria conhecida**, com bytes exatos, preservada. |
| 7 | contêiner Edge | Passou completo. | B130 inserida e salva. |

Nenhuma falha exigiu mudar o runtime `src/media/*`. Todas foram do harness novo e estão registradas. Nenhuma expectativa de produto (hash, limites, remetente, incerteza) foi afrouxada.

## Estado final para snapshot

- A52: sem alterações desde o marcador (`_elementor_data` e `post_modified` iguais). Raízes `916b1e0/1574c53/8f3b8e8`; mídias 53/57/58/62.
- B111: raízes `e44f18d`, `3db9970` (iguais) e o contêiner próprio `d26285b` com os filhos `7ac891c` (B125) e `df3bfb5` (B130). Mídias próprias 112/113/114/118 do baseline, mais 125/130 em uso e **129 órfã**. Nada foi apagado e não houve escrita fora de A52/B111.
- Todos os navegadores temporários desta frente foram fechados. **PAUSADO_PARA_SNAPSHOT.**

## Verificação executada

- `pnpm run build` com check-manifest OK; `pnpm run test`: 529 testes em 25 arquivos passaram; `pnpm run typecheck` OK. Não houve mudança de runtime; os testes foram executados para confirmar a base.
- Sete execuções reais acima. [Evidência sanitizada](evidence/media-native-cases-2026-12-04.json): checks, IDs, SHAs, status e reconciliações, sem bytes, árvores brutas, caminhos de perfil ou segredos. Relatórios brutos ficam ignorados em `test-results/media-case-*`.

## Limites

Uma direção (A→B) por caso. O B→A com contêiner e o 403 no Edge não foram exercitados. O 5xx, o timeout real do uploader e a falha durante metadados/import não foram induzidos. Não houve Pro oficial nem auditoria completa de acessibilidade. O setup do contêiner é preparação nativa declarada, não fluxo de usuário. O restore do snapshot não foi ensaiado por esta frente. A F1 não é encerrada por este relatório.
