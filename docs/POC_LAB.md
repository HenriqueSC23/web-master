# WebMaster — laboratório local da PoC

Data: 2026-12-01, America/Sao_Paulo. Frente Qualidade/Laboratório (Claude Code), branch `test/poc-quality`, base `65e6f2a`. Escopo desta unidade: `infra/poc/**` e este documento.

**Estado observado: dois WordPress locais independentes estão em execução e saudáveis, com Elementor Free 4.4.2 (A) e Free 4.4.2 + PRO Elements 4.4.2 (B), Atomic (`e_atomic_elements`) ativo nos dois, página de teste vazia em cada site, login e carregamento HTTP do editor confirmados.** Isso prepara a infraestrutura; **nenhum caso T01–T19 foi executado** e nada aqui demonstra inserção, clipboard, mídia, persistência ou compatibilidade Free/PRO Elements. Elementor Pro oficial não faz parte deste laboratório e não deve ser inferido de B.

## Sites

| Site | Provider | URL | Página de teste (ID 5, vazia) | Editor Elementor |
| --- | --- | --- | --- | --- |
| A | Elementor Free | <http://127.0.0.1:8086> | <http://127.0.0.1:8086/?page_id=5> | <http://127.0.0.1:8086/wp-admin/post.php?post=5&action=elementor> |
| B | Free + PRO Elements | <http://127.0.0.1:8087> | <http://127.0.0.1:8087/?page_id=5> | <http://127.0.0.1:8087/wp-admin/post.php?post=5&action=elementor> |

Usuário administrador de laboratório: `wmpoc-admin` (e-mail sintético `lab-admin@example.test`). As senhas ficam **somente** em `infra/poc/.local/secrets/wp-a-admin-password` e `wp-b-admin-password` (diretório ignorado pelo Git via `infra/poc/.gitignore`). As páginas foram criadas publicadas, por slug (`webmaster-poc-a`/`webmaster-poc-b`), com `post_content` vazio e sem `_elementor_data`; o bootstrap nunca escreve dados Elementor. Os IDs coincidem (5) porque as instalações são novas e idênticas; IDs de mídia futuros devem ser comparados por site, não presumidos.

## Versões e procedência

| Componente | Versão exata | Procedência / verificação |
| --- | --- | --- |
| WordPress | 7.1.5 | Imagem oficial `wordpress:7.1.5-php8.3-apache@sha256:5514072b…06d5`; versão atual segundo `api.wordpress.org/core/version-check/1.7` (2026-12-01) |
| PHP (web) | 8.3.37 | Mesma imagem; WordPress recomenda PHP ≥ 8.3 ([requisitos](https://wordpress.org/about/requirements/)) |
| Banco | MariaDB 11.8.10 (`ubu2404`) | Imagem oficial `mariadb:11.8.10@sha256:73c35e84…8088`; requisito WordPress: MariaDB ≥ 10.11 |
| WP-CLI | 2.12.0 (PHP 8.3.37) | Imagem oficial `wordpress:cli-2.12.0-php8.3@sha256:fc50189a…1029` |
| Tema ativo | Twenty Twenty-Five 1.5 | Padrão do WordPress 7.1.5; nenhum tema adicional |
| Elementor | 4.4.2 | <https://downloads.wordpress.org/plugin/elementor.4.4.2.zip>, SHA-256 `e767e637b89254293a219d4a3e3f2db0140e392de18b027df1585cf90c4a3ed5` (calculado localmente; WordPress.org não publica hash do ZIP). `wp plugin verify-checksums elementor`: **pass** nos dois sites (checksums por arquivo do WordPress.org) |
| PRO Elements | 4.4.2 (somente B) | Release oficial [proelements/proelements v4.4.2](https://github.com/proelements/proelements/releases/tag/v4.4.2), link do botão de download de <https://proelements.org/>; tag no commit `339414f2813dcbc99260cb63c7b076343b57f6a3`, asset `pro-elements.zip` enviado por `github-actions[bot]`. SHA-256 `9e0b51e48c0aaf3179c54b1a84ff8cbd50404b77a6aedcba0b2db5cb86097531` igual ao `digest` publicado pela API de Releases do GitHub e ao cálculo local |
| Outros plugins | Akismet 5.7.2 e Hello Dolly 1.7.2, **inativos** | Incluídos na distribuição WordPress; não ativados |

Pins e fontes estão em [`infra/poc/lab.lock.json`](../infra/poc/lab.lock.json). Consultas às fontes: 2026-12-01. O cabeçalho do PRO Elements 4.4.2 declara `Elementor tested up to: 4.4.0`, enquanto o Free instalado é 4.4.2: a combinação carrega e o editor responde, mas compatibilidade funcional não foi testada. Licença do repositório PRO Elements reportada como `NOASSERTION` pela API do GitHub; não presumir termos além do que o projeto publica.

## Atomic / Editor V4

Fonte na versão instalada (ZIP Elementor 4.4.2): `modules/atomic-widgets/module.php` registra o experimento `e_atomic_elements` (“Atomic Widgets”, oculto, beta) com `default` inativo, mas `new_site.default_active = true` para instalações a partir de `4.0.0`. `core/experiments/wp-cli.php` fornece `wp elementor experiments status|activate|deactivate`.

Observado por `wp elementor experiments status e_atomic_elements`: **`active` antes de qualquer ação** nos dois sites (instalações novas 4.4.2), portanto o bootstrap não precisou ativar nada. A listagem de features via `Experiments_Manager` também mostrou `e_opt_in_v4=active` em A e B e `e_pro_atomic_form=active` em B (PRO Elements). Isso confirma o estado das opções no servidor; **não** confirma que o painel V4 renderiza corretamente num navegador nem quais elementos Atomic estão disponíveis — isso fica para T01/T02 com Chrome/Edge reais.

## Arquitetura do Compose

[`infra/poc/compose.yaml`](../infra/poc/compose.yaml), projeto exclusivo `webmaster-poc`:

- Serviços `db-a`/`wp-a` na rede `net-a` e `db-b`/`wp-b` na rede `net-b`; sites não compartilham banco, rede nem volume (`db-a-data`, `wp-a-html`, `db-b-data`, `wp-b-html`).
- Somente `wp-a`/`wp-b` publicam porta, em `127.0.0.1:8086` e `127.0.0.1:8087` (conferido por `docker inspect`: `HostIp 127.0.0.1`). Bancos sem porta no host.
- Limites: banco 512 MiB/1 CPU/256 PIDs; web 768 MiB/1 CPU/512 PIDs; CLI 512 MiB/1 CPU. `no-new-privileges` em todos; `restart: unless-stopped`.
- Healthchecks: `healthcheck.sh --connect --innodb_initialized` (MariaDB) e `curl` local a `wp-login.php` aceitando 2xx–4xx (web).
- `cli-a`/`cli-b` (perfil `cli`) só executam via `compose run --rm`, como UID 33, com o volume do site e `.local/downloads` somente leitura.
- Senhas de banco via `secrets:` de arquivo (`*_FILE` nas imagens oficiais); salts gerados pelo entrypoint oficial no `wp-config.php` do volume. `WORDPRESS_CONFIG_EXTRA` define `WP_ENVIRONMENT_TYPE=local` e `AUTOMATIC_UPDATER_DISABLED` para manter os pins.
- Todos os recursos carregam o rótulo `org.webmaster.poc=lab` além dos rótulos do Compose.

## Bootstrap

[`infra/poc/bootstrap.mjs`](../infra/poc/bootstrap.mjs) (Node 24, sem dependências), modos `up` (padrão) e `check` (somente leitura):

1. Inventário restrito ao projeto: recusa contêiner/volume/rede com nome `webmaster-poc` sem rótulo do Compose, recurso rotulado fora do conjunto esperado ou sem `org.webmaster.poc=lab`. Não lista nem inspeciona outros projetos.
2. Segredos: gera com `crypto.randomBytes(32)` (base64url) apenas os ausentes, criação exclusiva (`wx`); **recusa** gerar se volumes já existem (senhas novas não casariam com bancos gravados). Não há senha padrão.
3. Arquivos de plugin: baixa da URL fixada só se ausente, confere SHA-256 antes de gravar e a cada execução.
4. `docker compose config --quiet`, `up -d --wait` dos quatro serviços e verificação `running healthy`.
5. Por site, via WP-CLI: `core install` só se não instalado (senha por stdin com `--prompt=admin_password`, nunca na linha de comando); confere `siteurl`/`home` e o administrador; instala do ZIP verificado só se ausente, recusa versão divergente e recusa PRO Elements em A; ativa se inativo; `verify-checksums` para Elementor; registra/ativa `e_atomic_elements` somente se inativo; cria a página só se o slug não existe e recusa duplicata.
6. Verificações HTTP do host: frontend, `wp-login.php`, editor anônimo (deve redirecionar ao login), POST de login e editor autenticado. Só status e booleanos são registrados; cookies ficam em memória. Se o editor redirecionar uma vez para página de admin da mesma origem (onboarding pós-ativação), registra só o caminho e repete uma vez.
7. Saída redigida contra todos os valores secretos conhecidos; estado não secreto em `infra/poc/.local/lab-state.json`.

## Operação (somente o projeto `webmaster-poc`)

Na raiz do worktree, com `DOCKER="C:/Program Files/Docker/Docker/resources/bin/docker.exe"`:

```sh
node infra/poc/bootstrap.mjs            # subir/completar e verificar (idempotente)
node infra/poc/bootstrap.mjs check      # verificar sem alterar
"$DOCKER" compose -p webmaster-poc -f infra/poc/compose.yaml ps
"$DOCKER" compose -p webmaster-poc -f infra/poc/compose.yaml stop           # parar, preserva tudo
"$DOCKER" compose -p webmaster-poc -f infra/poc/compose.yaml start          # retomar
"$DOCKER" compose -p webmaster-poc -f infra/poc/compose.yaml restart wp-a   # reiniciar um serviço
```

Não usar `down -v`, `docker system prune`, `volume prune` ou comandos sem `-p webmaster-poc`. `down` sem `-v` remove contêineres/redes do projeto mas preserva volumes; não é necessário para o uso normal. Não imprimir `compose config` completo (contém o ambiente). Antes de escrever no laboratório para T03–T13, fazer snapshot/backup dos volumes do projeto e serializar escritas em globals/documentos.

## Comandos executados e resultados

| Comando | Resultado observado |
| --- | --- |
| `docker version`, `docker compose version`, `docker context show` | Engine 29.1.5 linux/amd64, Compose v5.0.1, contexto `desktop-linux` (não alterado) |
| Inventário filtrado por `label=com.docker.compose.project=webmaster-poc` e nomes `webmaster` | Nenhum recurso preexistente; portas 8086/8087 livres em 127.0.0.1 |
| Consultas Docker Hub, WordPress.org, GitHub Releases e proelements.org | Versões e digests da tabela acima |
| `docker pull` das três imagens por digest | Concluído; `RepoDigests` locais iguais aos pins |
| `curl` dos dois ZIPs para `.local/downloads` + `sha256sum` | Hashes da tabela; PRO Elements igual ao digest publicado |
| `node infra/poc/bootstrap.mjs` (1ª execução) | Segredos gerados, sites instalados, plugins instalados/ativados, Atomic já ativo, páginas criadas, frontend/login 200/302; **saída 1** porque o editor autenticado respondeu 302 (primeiro acesso admin após ativação). Diagnóstico seguro: na requisição seguinte o editor respondeu 200. O bootstrap passou a registrar e repetir uma vez esse redirecionamento de mesma origem |
| `node infra/poc/bootstrap.mjs` (2ª execução, repetição) | Saída 0; “already installed; preserved” nos dois sites; nenhuma reinstalação, página mantida (ID 5); 4 serviços `running healthy`; editor autenticado 200 com marcadores `elementor-editor` e `ElementorConfig`; editor anônimo 302 para login. Varredura do log: 0 valores secretos |
| `node infra/poc/bootstrap.mjs check` | Saída 0, mesmos resultados sem alterações |
| Teste de recusa: segredo `db-b-password` renomeado temporariamente e `bootstrap.mjs up` | Saída 1 antes de qualquer ação Docker de escrita: “Lab volumes exist but secret files are missing … refusing”; arquivo restaurado em seguida |
| `docker inspect --format` (campos de limites/portas/redes dos 4 contêineres do projeto) | Memória 512/768 MiB, 1 CPU, PIDs 256/512, portas só `127.0.0.1:8086/8087`, cada site na sua rede |

Logs sanitizados ficam em `infra/poc/.local/logs/` (ignorado). A saída da 1ª execução foi visualizada apenas parcialmente no terminal e não foi guardada.

## Limitações e riscos

- Verificação do editor é HTTP + marcadores no HTML; nenhum navegador executou o JavaScript do editor. Painel V4, elementos Atomic disponíveis e erros de console ficam para T01/T02 com Chrome/Edge e versões exatas.
- Ambos os sites usam o host `127.0.0.1`; cookies não são isolados por porta. Os nomes de cookie do WordPress incluem hash do `siteurl`, então as sessões não colidem, mas cada site recebe cookies do outro. Para testes de isolamento/vazamento (T16), considerar perfis de navegador separados.
- `verify-checksums` e a instalação baixaram dados de WordPress.org a partir do contêiner CLI (saída de rede do laboratório não foi bloqueada). T13 precisará controlar rede explicitamente.
- Permissão dos segredos: `mode 0600` não tem efeito em NTFS; os arquivos herdam a ACL do worktree do usuário. Não endureci com `icacls` para não arriscar a montagem pelo Docker Desktop.
- O primeiro acesso ao editor após ativação redireciona para outra página de admin (onboarding); o caminho exato não foi registrado nessa execução.
- Pins por digest dependem do Docker Hub manter as imagens; os ZIPs ficam em cache local ignorado, sem redistribuição no repositório.
- Elementor Pro oficial: não instalado, não testado; matriz Pro oficial permanece pendente em ambiente separado.

## Próximos passos

1. Snapshot/backup dos volumes do projeto antes da primeira escrita de teste.
2. T01/T02 com a extensão real em Chrome e Edge (versões registradas), conferindo painel V4 e elementos Atomic nesses sites.
3. Exportar uma fixture Atomic nativa pelo próprio editor (não inventada) para F01 e seguir T03–T13 com readback real.

## Snapshot local antes das escritas — lote 2026-12-01

O coordenador acrescentou `infra/poc/snapshot.py` (Python 3.11+ da máquina, sem pacotes externos). `plan` só consulta inventário; `capture` confere nomes/labels/volumes, para somente `wp-a` e `wp-b`, exporta cada banco em transação e copia os arquivos por helper com imagem pinada, rede desabilitada e volume somente leitura. O helper tem nome/labels exclusivos desta captura; o cleanup confere ownership antes de removê-lo. Em `finally`, o comando tenta recuperar os serviços até três vezes e aguarda saúde. Não para bancos, não remove volumes e não opera outros projetos. O backup não inclui a pasta local de segredos de administração; sua recuperação depende de preservar também essa pasta privada.

```powershell
python infra/poc/snapshot.py plan --lab-dir C:/Users/henri/.codex/worktrees/c03b/web-master/infra/poc
python infra/poc/snapshot.py capture --lab-dir C:/Users/henri/.codex/worktrees/c03b/web-master/infra/poc
python infra/poc/test_snapshot.py
```

Usar `--lab-dir` somente com o checkout operacional que já possui os segredos. Sem ele, o diretório `infra/poc` do script é usado. Serializar a captura com testes de navegador/escritas no editor: os sites ficam brevemente indisponíveis. Arquivos SQL, arquivos WordPress (inclusive configuração privada) e o manifesto ficam em `.local/snapshots/<UTC>/`, ignorados. Não publicar esses artefatos.

Captura real `20261201T225052740415Z`: código zero, quatro artefatos (SQL e tar.gz de cada site), hashes conferidos, headers MariaDB e presença do WordPress no tar confirmados, gzip verificado sem extração. Os quatro serviços retornaram saudáveis na primeira tentativa. Quatro testes Python, sem Docker real, cobrem repetição limitada de recuperação após timeout, falha limitada e recusa de cleanup de helper alheio. **Restauração não ensaiada**; integridade e captura não certificam restore. CLI externa, processo morto à força ou host interrompido ainda podem exigir recuperação manual do projeto.

## Renovação do snapshot — 2026-12-02

Antes de retomar a hero pelo Claude, os quatro contêineres existentes do projeto `webmaster-poc` foram iniciados; não houve novo bootstrap nem novos segredos. A coordenação executou `python infra/poc/snapshot.py capture --lab-dir <checkout operacional>/infra/poc` pela integração.

Snapshot privado `20261202T204237873985Z`: quatro artefatos SQL/arquivos, captura completa e quatro serviços saudáveis após a primeira tentativa de recuperação. Preserva a página25 da hero e biblioteca de fontes32 anteriores à adaptação. Backup e manifesto continuam em `infra/poc/.local/snapshots/` do checkout operacional, ignorados; não publicar esses dados. Restore ainda não ensaiado. A nova captura não implica repetição dos testes unitários Python do lote anterior.


## Piloto de inserção e captura — 2026-12-03

Snapshot renovado antes das novas escritas: `20261203T211714777954Z`, quatro artefatos completos (SQL/arquivos A/B) no checkout operacional; quatro serviços saudáveis após recuperação. Restore ainda não ensaiado. Segredos, snapshot e manifestos operacionais continuam privados/ignorados; não houve novo bootstrap, rede pública ou VPS.

Páginas próprias registradas para o piloto: A8/A9/A10 e B57/B58/B59/B69/B70. B57 originou a fixture sintética F01 por comandos nativos, Publish real e reabertura/readback. B58 pertence a tentativas anteriores ao fix do redo/IDs; não é o caso final de aprovação. B59 e A9 reservadas para investigações locais de clipboard; T03 continua pendente. Matriz final usa A8 (Chrome), A10 (Edge), B69 (Chrome), B70 (Edge). Somente esses IDs explícitos são aceitos pelo consumidor; 5/25/32 protegidos.

[Guia do piloto](../apps/extension/NATIVE_INSERTION.md) e [evidência](../apps/extension/evidence/native-insertion-2026-12-03.json). Página manual recomendada: http://127.0.0.1:8087/wp-admin/post.php?post=69&action=elementor . Recarregar extensão e aba antes do teste; somente `scripting` e hosts locais no manifesto. O botão insere/captura sem autosave; o harness salva páginas próprias por Publish nativo. A/B usam perfis temporários separados. Provider B é PRO Elements, não Pro oficial.

Comparação privada antes/depois: quatro recursos protegidos permaneceram iguais — A5 post JSON, B5/B25 `_elementor_data` somente lido, B32 meta de fonte excluindo locks. Isso não é comparação completa de todos os bytes dos volumes. Hero25 e fontes32 não foram alterados; assets/clientes não foram usados na fixture. Relatos brutos estão ignorados nos worktrees da frente e coordenação. As limitações gerais descritas nos lotes anteriores são históricas; novos recortes de navegador estão registrados por data.


## Fechamento do clipboard — 2026-12-04

Mutações só em A9/B59, raízes sintéticas anexadas sem limpar anteriores. Snapshot20261204T020638924104Z, quatro artefatos completos/serviços recuperados; restore não ensaiado. Oito recursos antes/depois iguais: A5 post JSON, B5/B25 árvores, B32 metadados de fontes sem locks e A8/A10/B69/B70 árvores. Não equivale a comparar todos os bytes dos volumes.

Browser headless Chrome/Edge, clipboard próprio entre abas do mesmo processo, sem alterar contador Windows nem ler seu conteúdo. Nenhuma nova permissão. Native dialog redo colidiu estilos e o estado foi desfeito antes do save; assistido preservou estilos/IDs após duas colagens e undo/redo. [Guia](../apps/extension/CLIPBOARD.md) e [evidência](../apps/extension/evidence/clipboard-2026-12-03.json). Modelos, perfis e logs brutos continuam ignorados. Usar127.0.0.1 nas portas8086/8087, páginas9/59; aliases localhost não homologados para clipboard. Sem novos plugins, redes, serviços, clientes ou VPS.
