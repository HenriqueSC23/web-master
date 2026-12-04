# QA — independência da cópia e finalização do cache (globals F1)

Data: 2026-12-04. Revisão Claude QA, branch `codex/poc-global-tokens-qa`, base `527eeae` (merge da integração `1cd8474`). **Esta frente só leu artefatos e fonte e executou verificações offline:** sem browser, WordPress, Docker ou REST. As provas de WordPress foram executadas pela coordenação e não foram repetidas. Continua o [review nativo](GLOBAL_TOKENS_NATIVE_REVIEW_2026-12-04.md), adendo 7.

## 1. Insumos (checkout de integração, privados)

| Artefato | SHA-256 |
| --- | --- |
| `apps/extension/test-results/globals/independence-probe-1796404009154/results.json` | `381cf75e…b427` |
| `.local/claude-globals/finalize-owned-1796404538892/results.json` | `60ed9b78…cdc98` |
| marcadores `independence-ready.json` / `finalize-owned-ready.json` | `016f7ed6…73e5` / `908b1936…90b5` |
| ledgers `independence-ready.attempted.json` / `finalize-owned-ready.json.attempted` | `4b0e8f9e…ad60` / `3b200ac1…a7ba` |
| snapshots `cache-after` → `probe-before` → `independence-after` → `finalize-after` | `c3255657…ebba` → `de1ba95e…2de1` → `acd15e62…cfe2` → `b8a67d96…8550` |
| `keyed-snapshot.php` / `.py`, iguais aos do review nativo | `72857cd2…1628` / `515af2bb…7dc7` |

Fonte: ZIP pinado `elementor.4.4.2.zip`, SHA-256 `e767e637…c4a3ed5`, reconferido e lido por `zipfile`. Também foram lidos os scripts `apps/extension/scripts/global-tokens-independence.mjs` (commit `1cd8474`) e `.local/claude-globals/finalize-owned-color.mjs`. Os arquivos de perfil não foram lidos.

## 2. Fatos dos artefatos runtime

**Independência (`mode: probe`, Chrome 158, `passed: true`, sem `failure`/`restoreFailure`).** A troca ocorreu na GUI nativa, pelo gerenciador Design System → Variables de A66, com um clique em *Save changes* para azul e outro para restaurar. Readback de A: só existe `e-gv-7c25e70`. Watermark `1 → 2 → 3`. No azul, muda apenas `value` (`#1F6F5C → #2955D9`) e `updated_at`. Restaurado, o registro é igual ao original, exceto `updated_at`. Frontend anônimo em 1440/768/390, sem admin bar, painel ou overflow:

| Fase | A66 | B135 cópia | B134 controle |
| --- | --- | --- | --- |
| antes | verde | verde | vermelho |
| A azul | `rgb(41,85,217)` | verde | vermelho |
| restaurado | verde | verde | vermelho |

O script compara com `isDeepStrictEqual` as classes e o store de B (labels de 9 classes, estilos e `variables/list` com watermark), além da classe de origem `g-7882e1d`. Faz isso depois da troca e da restauração. Também compara o SHA do modelo da página A66. **Limite:** o payload `beforeB` não foi persistido, só o booleano. A independência de B é corroborada no §3 pelo hash inalterado do store de B no snapshot. O readback das 9 variáveis de B em `cache-read-1796402532927` também é idêntico ao `before` da finalização.

**Finalização (`passed: true`).** Houve exatamente um `PUT /elementor/v1/variables/update` para `e-gv-409c867`, com mesmo label/valor/tipo, feito pelo editor B135 sem salvar a página. O `.attempted` foi gravado com `wx` antes do PUT. As 9 variáveis de B ficaram idênticas antes e depois, exceto `updated_at` da própria variável. Watermark `9 → 10`, e a resposta coincide com o readback. Logo após o PUT, `_elementor_css` do kit B e `post-4.css` foram removidos. Depois do frontend, foram regenerados com a variável definida. O arquivo regenerado tem o **mesmo SHA** do anterior, e a meta tem SHA novo. O frontend A66/B134/B135 ficou verde/vermelho/verde nas 3 larguras.

**Fonte 4.4.2 confirma a premissa da coordenação:**

- `modules/variables/classes/rest-api.php:82–85,45–46`: `/variables/update` exige `manage_options`.
- `:308–331`: a rota chama `service->update` e, em seguida, `files_manager->clear_cache()` sem comparar valores.
- `services/variables-service.php:200–211` e `storage/variables-repository.php:29–34`: `save` sempre incrementa o watermark e regrava a meta do kit.

Um PUT de valor igual **não é neutro**: tem efeito de metadados (`updated_at`, watermark), aciona limpeza global de CSS do site e exige capacidade de administrador. Na inserção por template, `template-library-variables-snapshot-builder.php:186` grava pelo repositório. Não encontrei `clear_cache` nesse caminho nem em `includes/template-library/manager.php`. Isso é compatível com a falha do render sem *clear* registrada no adendo 7. Trata-se de leitura estática; não exclui hooks indiretos.

## 3. Comparação por chave

O auxiliar privado `.local/indep/interval-compare.py` fica neste worktree, é ignorado pelo Git e tem SHA `d0d20bec…0087`. Ele reaproveita as tabelas de `.local/globals-native-compare.py`. Só aceita `_elementor_global_variables` do kit do site operado como `READBACK_VERIFIED` quando todas as provas do runtime acima passam. A amarração com os snapshots, que contêm apenas hash/bytes, usa três verificações:

- A: bytes `236 → 236`, compatível com watermark de um dígito e timestamps de mesmo tamanho; o hash muda.
- B: bytes `1875 → 1876`, igual ao `+1` de `9 → 10`.
- O SHA de `_elementor_css` do kit B no `cssBefore`/`cssAfterFrontend` coincide com os dos snapshots `independence-after`/`finalize-after`.

| Intervalo | Veredito | Não-cache | Cache |
| --- | --- | --- | --- |
| `cache-after → probe-before` (só `inspect`, sem escrita) | `REVIEW` | A74 `_elementor_migrations_state_d2a1` **adicionada** (`MIGRATION_REVIEW`); 8 options de promoção em A | 2 |
| `probe-before → independence-after` | `PASS_KEYED` | A kit `_elementor_global_variables` `READBACK_VERIFIED` | 12 (A4/A66 `_elementor_css`, A66 `_element_cache`, A74 `_page_assets` removida, options de validade/design-system em A; `_elementor_assets_data` e validade em B) |
| `independence-after → finalize-after` | `REVIEW` | B kit `_elementor_global_variables` `READBACK_VERIFIED`; 3 options de promoção em B | 14 (B4/B134/B135 `_elementor_css`/`_element_cache`, options de validade/design-system, `_elementor_assets_data` removida) |

Resultado geral: **REVIEW**, sem `FAIL`, `UNKNOWN` ou `NEEDS_READBACK`. Os seguintes registros não têm mudança fora de cache nos três intervalos:

- A66 e a classe de origem A67;
- B134, B135, B136 (controle), B140 (cópia anterior), B141 e B143–B149 (sete pares próprios, incluindo seis órfãos mantidos).

Nenhum post foi criado ou removido, nenhuma classe mudou de mapa e o kit ativo não mudou. O store de B ficou com hash idêntico durante a sonda; o de A, idêntico durante a finalização.

**Itens que eu não posso ocultar:**

1. **Reclassificação explícita:** `elementor_sticky_panel_promotion_assets_data` e `elementor_theme_builder_promotion_assets_data` seriam `UNKNOWN` na tabela anterior. Eu os movi para `PROMO_ASSETS` porque a fonte os define como `TRANSIENT_KEY` de `EditorAssetsAPI` (`modules/promotions/sticky-panel-promotion.php:14`, `theme-builder-promotion.php:16`), cache de assets remotos de promoção. A regra antiga continua valendo: o nome sozinho não libera uma option. Não sei se houve requisição externa real do servidor.
2. **A74 migração:** a chave é a mesma já revisada em B141. Ela apareceu no intervalo em que só houve `inspect`, com login e editor A66 aberto, sem save. A causa provável é o carregamento do editor ou da biblioteca de templates; isso não foi provado. Fica em `REVIEW`, separada de cache.
3. Fora da cobertura do snapshot: revisões, `_edit_lock`, transients e options sem `elementor` no nome. Arquivos de uploads ficam fora, exceto os hashes de `post-4.css` de B registrados pela finalização.

Validação do próprio auxiliar com `.local/indep/verify-neg.py`: **12/12** casos sintéticos sobre cópias passaram. Os casos foram baseline, definição da classe de controle, `_elementor_data` de B135, option desconhecida, store de A na finalização, store de B na sonda, readback adulterado, origem não restaurada, B135 azul, post novo, migração em outro post e hash do CSS do kit divergente. Os retornos esperados eram `REVIEW`, `FAIL`, `INCONCLUSIVE` e `FAIL` conforme o caso. Esses testes verificam o comparador, não o WordPress.

## 4. Conclusão do recorte

A evidência sustenta, **apenas** para este recorte, os seguintes resultados:

- **Independência:** alterar a variável própria de A, de verde para azul e de volta para verde, pela GUI nativa não afetou a cópia B135 nem o controle B134, no frontend anônimo e no store de B. A origem foi restaurada com readback.
- **Finalização:** um PUT nativo de valor igual na variável **recém-criada** pela operação (`e-gv-409c867`, item do manifesto) invalidou e regenerou o CSS do kit B. Os valores e os labels ficaram iguais, sem novo recurso e sem tocar globals preexistentes.

Limites e condições:

- Esse PUT só é aceitável sobre recursos novos do manifesto. Ele não deve virar um mecanismo genérico de "refresh": limpa o CSS do site inteiro, altera metadados e exige `manage_options`.
- Sobrescrever global preexistente continua reprovado.
- B135 já tem insert/undo/redo/save/reopen e frontend após *clear* aprovados. O render sem *clear* falhou; os dois resultados estão registrados.
- Os seis pares órfãos continuam no site e não foram homologados.
- Os perfis privados não foram apagados, por bloqueio da política automática; não houve tentativa de contornar.

Valem um template, uma classe, uma variável, desktop/estado nulo, ProElements 4.4.2 em B e Chrome. T06/T07/T11–T13, a F1 e o MVP **não** ficam aprovados por esta revisão.

## 5. Revisão estática de captura/bundle integrados (sem aprovar runtime)

Lidos `src/globals/capture-page.ts`, `bundle.ts`, `snapshot.ts` (labels/shape), `capture-page.test.ts`, `GLOBAL_CAPTURE.md` e `GLOBAL_BUNDLE.md`. Os quatro arquivos de teste de globals tiveram **197 aprovados e 2 ignorados**; os ignorados são testes opcionais de arquivo real, sem env definido aqui. Pontos positivos verificados:

- só há dois GETs fixos;
- IDs são validados antes do path;
- há prazo com abort;
- o contexto e a árvore são reconferidos antes e depois de cada leitura;
- o JSON é limitado sem executar getters;
- o lab local tem escopo fechado.

O shape de classe preview, `{id,label,type,variants}`, e as chaves de variável observadas em `cache-read` (`label`, `value`, `type`, `order`, `created_at`, `updated_at`) são aceitos pelo snapshot. Labels `DUP_…` passam no regex. Isso é compatibilidade estática; a prova runtime A66/B135 está com a outra frente.

**Achados reais.** Reproduzidos offline por `.local/indep/drift.test.ts`, com o editor falso dos testes e `parseGlobalBundle` sobre o `bundleJson`:

1. **Deriva captura → bundle, variável em estilo local.** A captura aceita e busca uma variável referenciada por estilo local; isso está até coberto por teste: "collects a color variable from a local style…". O bundle recusa com `local-variable-unsupported`. Resultado reproduzido: captura `ok:true`, bundle `ok:false`.
2. **Deriva de limites/forma.** As divergências são:
   - classes por elemento: captura `≤ 20`, bundle `≤ 4`;
   - valores da árvore: captura `5000`, `SUBSET_LIMITS` `4000`;
   - envelope: captura `8000`, `BUNDLE_LIMITS` `5000`.

   Com cinco classes locais extras no root, a captura retornou `ok:true` e o bundle recusou com `tree/classes`. Não é falha de segurança, porque o bundle é a autoridade. O efeito é captura "verde" que o consumidor rejeitará.
3. **Falta teste de contrato** captura → `parseGlobalBundle`, mesmo no caminho feliz. Executei o caminho feliz offline e ele passou, mas isso não está na suíte.

**Recomendações antes de runtime e wiring.** Esta revisão não editou código.

- (a) Alinhar a captura ao bundle. Recusar variável em estilo local com `unsupported`. Usar `≤ 4` classes por elemento e os limites 4000/5000 inline, com teste que compare os literais aos `SUBSET_LIMITS`/`BUNDLE_LIMITS`/`SNAPSHOT_LIMITS` exportados, já que a função MAIN não pode importar.
- (b) Adicionar teste de contrato captura → `parseGlobalBundle` no caminho feliz e nos dois casos acima.
- (c) Na prova runtime, registrar `sourceWatermark`, a ordem `meta.order` devolvida pelo preview e o resultado de `parseGlobalBundle` do JSON capturado em A66 e B135. Não basta `ok` da captura.
- (d) Não adicionar à captura nenhum PUT ou "refresh" de cache. O PUT de valor igual é escrita administrativa (§2) e, se algum dia entrar no fluxo, precisa de gate próprio, restrito ao manifesto de recursos recém-criados.

**Critérios futuros para import-page/protocol/service.** Esses arquivos estão em mutação em outro worktree e **não foram lidos nem aprovados aqui**:

- revalidar no worker todo o bundle por `parseGlobalBundle`;
- não aceitar path, comando ou JS do input;
- limitar escrita a `keep_create` ou recursos novos com manifesto por ID;
- nunca sobrescrever global preexistente;
- não fazer escrita direta de meta;
- tratar invalidação de cache como passo explícito e autorizado, com readback e frontend anônimo;
- usar ledger `wx` para operações de efeito único;
- escrever testes que diferenciem mocks de prova nativa.

## 6. Comandos executados nesta revisão

- `git log`/`status`; leitura de AGENTS.md, do review nativo e dos scripts/artefatos citados. README, DECISIONS (incl. P04 "sem sobrescrita global silenciosa") e PROJECT_STATUS foram lidos pelo início e por busca das seções de globals/autorização, não integralmente.
- `sha256sum` do ZIP pinado e dos insumos; Python `-I` + `zipfile` para as linhas de fonte citadas.
- `.local/indep/rawdiff.py` (diff bruto por chave), `.local/indep/interval-compare.py <integração> .local/indep` → `REVIEW`, exit 0. Saída `.local/indep/interval-compare.json`, SHA `1d00d18a…4d9b`.
- `.local/indep/verify-neg.py` → 12/12.
- `npx vitest run src/globals/capture-page.test.ts src/globals/bundle.test.ts src/globals/snapshot.test.ts src/globals/snapshot.review.test.ts` → 197 aprovados e 2 ignorados.
- `npx vitest run --root ../../.local/indep --config ../../.local/indep/vitest.qa.config.mjs` (sonda de deriva, 3 casos, privada) → reproduziu os achados 1–2.
- Nenhuma suíte completa, browser, Docker, WordPress ou REST. Nenhum auxiliar `.local` foi commitado.
