# Captura de globals no painel — F1 (somente leitura, gate desligado)

**Atualização de 2026-12-05 — habilitada na integração.** A captura passou no Chrome e no Edge em A66/B135 na mesma build integrada. Só o caminho de leitura foi ativado; import continua recusado pelo roteador e pelo serviço sem journal. [Prova coordenadora](evidence/global-capture-coordinator-2026-12-05.json). Os registros abaixo descrevem os checkpoints anteriores com o gate desligado.

No painel, selecione uma raiz própria com classe global e use **Capturar com globais**. O resultado é temporário na extensão, com contagens e digest. Não há biblioteca pessoal, exportação ou importação de globals nesta entrega. Páginas de teste manual A9/B59 e a hero continuam fora desse recorte.

O harness agora aceita a fonte com o gate ligado ou desligado, cria uma cópia de teste habilitada e restaura exatamente a fonte original no `finally`. A ausência de POST durante a janela de captura continua obrigatória; uma requisição extra reprova a tentativa e fica registrada. Não é atribuída uma causa a partir do nome do script iniciador.

Data: 2026-12-05. Frente Claude Code (assinatura Pro, sem API paga, reset ou overage), branch `codex/poc-global-capture-native`, base `38d320b`. Conecta a captura já provada ([GLOBAL_CAPTURE.md](GLOBAL_CAPTURE.md)) ao painel existente. **O gate `GLOBALS_CAPTURE_ENABLED` em `src/globals/feature.ts` é `false`**. Nada foi executado em browser, CDP, WordPress, REST ou Docker neste lote; os testes são unitários e **não homologam a integração**.

## O que existe

- **`src/globals/feature.ts`**: o gate e `routeGlobalsCapture`, o filtro fechado do worker. Ele roda antes do serviço e recusa com `rejected` sem chamar o serviço quando:
  - o gate está desligado;
  - a mensagem passa dos limites;
  - a mensagem falha no schema estrito;
  - a ação é qualquer coisa diferente de `{type:'capture'}`.

  **`import` é sempre recusado**, mesmo com o gate ligado, schema válido e remetente B135. O serviço recebe só uma mensagem reconstruída, nunca o objeto original. Uma resposta de sucesso que não seja de captura vira `exception`.
- **`entrypoints/background.ts`**: o canal `webmaster.poc.globals` passa sempre pelo roteador. O `createGlobalsService` só é instanciado com o gate ligado, com o mesmo `executeInMain` MAIN/`documentIds` do nativo. Os canais nativo e de mídia não mudaram.
- **`src/globals/client.ts`** (content script isolado):
  - exige gesto real e trava `busy` antes do primeiro `await`;
  - recusa localmente, sem enviar, páginas fora de A66, B134 e B135;
  - revalida a resposta fora do MAIN: limites, schema, origem e post iguais aos da página, `parseGlobalBundle`, contagens e digest SHA-256 canônico recalculado;
  - descarta a resposta depois de `dispose`;
  - devolve só o resumo (elementos, classes, variáveis, digest, omissões), sem o bundle;
  - não tem ledger, storage, clipboard, log nem envio externo;
  - de uma falha, só o código fechado chega à UI, nunca o `detail` do worker.
- **`src/globals/GlobalsCapturePanel.tsx`** e `src/panel/Panel.tsx`: seção "Capturar com estilos globais" com um botão, status `role=status` polite/atomic e `aria-busy`.
  - O busy usa `aria-disabled`, não `disabled`, para o foco não sair do botão durante e depois da resposta.
  - Clique sintético ou reentrada não muda o estado nem chama o cliente.
  - Os textos são fechados por código; nada vindo da página ou do worker é exibido.
  - Usa as classes e o estilo neutro existentes, sem CSS novo. Escape e foco do painel não mudaram.
- **`entrypoints/editor.content/index.tsx`**: o cliente só é criado com o gate ligado; sem ele, a seção não é renderizada.

A captura continua só leitura: dois GETs fixos da função MAIN. O digest fica no ledger **em memória** do worker (serviço existente), apagado na hibernação. Não há import, salvar ou publicar, e nenhuma permissão nova.

## Comandos executados (em `apps/extension`)

O pnpm 12.25.1 pinado da coordenação (`node <integração>/.local/tools/pnpm-12.25.1/package/bin/pnpm.mjs --config.verify-deps-before-run=false --filter @webmaster/extension test|typecheck|build`) **recusou executar** com `ERR_PNPM_UNSAFE_TASK_RUN_STATE_PATH`, porque o `node_modules` deste worktree é um link. Não alterei o `node_modules`. Rodei os mesmos scripts do `package.json` pelos binários locais:

```
node_modules/.bin/vitest run src/globals/feature.test.ts src/globals/client.test.ts src/globals/GlobalsCapturePanel.test.tsx   → 33 aprovados
node_modules/.bin/vitest run                                     → 34 arquivos, 816 aprovados, 4 ignorados (opcionais por env)
node_modules/.bin/wxt prepare && node_modules/.bin/tsc --noEmit -p tsconfig.json → ok
node_modules/.bin/wxt build && node scripts/check-manifest.mjs   → ok; permissões [scripting], host_permissions exatas (8086/8087)
```

Com o gate falso, o `background.js` construído não contém o serviço de globals (`keep_create` ausente), só o roteador que recusa. O `editor.js` contém o componente, mas sem cliente nada é renderizado.

## Testes de fronteira

- **Roteador**:
  - gate desligado e serviço nulo não chamam o serviço;
  - import válido com gate ligado e B135 não chama nem o serviço nem o MAIN;
  - formas forjadas são recusadas (`IMPORT`, campos extras na ação ou no topo, import contrabandeado, versão, não objeto, excesso de tamanho);
  - o serviço só recebe a mensagem reconstruída;
  - um sucesso que não é de captura e uma exceção viram `exception`;
  - com o serviço real e MAIN falso, A66 dá uma resposta válida no schema, enquanto 25, B59, A134, outra extensão e frame ≠ 0 nunca rodam o MAIN.
- **Cliente**, pela cadeia real cliente → roteador → serviço:
  - resumo sem bundle; pedido com chaves exatas;
  - gesto forjado e páginas não-fonte não enviam nada;
  - adulterações dão `invalid-reply`: digest, valor do bundle com o digest original, contagens, origem, post, campo extra, bundle fora do recorte e resposta tipada como import;
  - `detail` descartado;
  - `busy` antes do `await`; resposta tardia após `dispose`; worker inacessível sem retry.
- **Componente**:
  - clique forjado não faz nada;
  - duplo clique gera um pedido só;
  - `aria-busy` e `aria-disabled`, foco preservado e status acessível;
  - código desconhecido não é renderizado como HTML;
  - resposta depois de desmontar não atualiza nem avisa;
  - sem cliente não há seção; Escape a partir do botão fecha o painel.

## Limites

- Gate desligado. Ligar exige a prova real da coordenação, em Chrome/Edge e nas páginas próprias. Nenhum browser foi aberto neste lote.
- **Import continua explicitamente desligado** até existirem o journal privilegiado e a prova real. A guarda de service/protocol e o journal são de outra frente.
- As omissões exibidas são as que a revalidação do cliente encontra. O worker já devolve o bundle normalizado pelo parser, então a canonicalização de flags padrão vista na prova real (ver [GLOBAL_CAPTURE.md](GLOBAL_CAPTURE.md)) não aparece aqui; o protocolo não transporta esse dado.
- O digest usa `crypto.subtle` no content script. `127.0.0.1` e `localhost` são contextos seguros, mas sem `subtle` a resposta seria recusada como `invalid-reply`.
- A página pode forjar o editor e as respostas da função MAIN. O worker e o cliente validam a forma, mas não provam autenticidade, provider ou versão.

## Prova real somente leitura do painel empacotado — 2026-12-05

Harness: `scripts/global-tokens-panel.mjs` (base `95895ea`). Rodou no Chrome 158 headless, com perfil novo isolado, CDP em loopback, `Extensions.loadUnpacked` e `Extensions.triggerAction` (target do tipo `tab`). O login foi pelo formulário nativo com os secrets locais; nada de senha, cookie, nonce ou configuração foi lido ou registrado.

**Gate:** `GLOBALS_CAPTURE_ENABLED=true` existiu só num build temporário copiado para `test-results`. O `feature.ts` foi restaurado logo após o build, conferido byte a byte, e o `.output` foi reconstruído com o gate desligado. O commit não contém o gate ligado.

| Build | Árvore SHA-256 (5 arquivos) | Serviço no background | Seção no content |
| --- | --- | --- | --- |
| Testado (gate on) | `e01e367c1f3437d27ca68576443248c3a1a89d8417e3e2e0628a0d36423ba5f8` | sim | sim |
| Restaurado (gate off) | `cc08f62e489c0b2ba52cbe4a05bd4586e2bdf853e9738f1ab9b911ccbd760e68` | não | componente presente, não renderizado |

**Caminho real executado em cada página:**
1. Clique real no Navigator seleciona o root.
2. `triggerAction` abre o painel e a roda real do mouse leva até a seção.
3. Clique real no botão.
4. A partir daí: content → runtime → roteador fechado do background → serviço → `executeScript` MAIN com dois GETs fixos → parser fora do MAIN → revalidação no cliente → status na UI.

| Página | root | Status | Digest (32 hex) |
| --- | --- | --- | --- |
| A66 | `779ee20` | 4 elementos, 1 classe, 1 variável, omissões: nenhuma | `d3ced993aa6ce27f7f55092d592031f5` |
| B135 | `60632476` | 4 elementos, 1 classe, 1 variável, omissões: nenhuma | `55cbc72ca339fef9c6b3ab9145742a88` |

O digest é o do protocolo: SHA-256 truncado em 16 bytes, ou seja, 32 hex, não 64. Os dois digests da UI batem com o mesmo pipeline rodado offline (serviço real → roteador → cliente) sobre os artefatos privados da captura de 2026-12-04. Para isso há um teste opcional em `client.test.ts`, ativado por `WM_GLOBAL_CAPTURE_FILES` e `WM_GLOBAL_PANEL_DIGESTS`.

**Checks aprovados nos dois sites:**
- Clique forjado via `.click()` da página: nenhum GET e nenhuma mudança de status.
- Com o GET de classes retido pelo CDP na fase Response:
  - `aria-busy` e `aria-disabled` ligados, botão não `disabled`, texto "Capturando…" e foco no botão;
  - um segundo clique real durante a pendência não gerou outro GET.
- A resposta foi liberada sem alteração; nada foi simulado.
- Na janela da captura houve exatamente dois GETs (`global-classes/styles` e `variables/list`) e nenhuma requisição que não fosse GET.
- Foco no botão depois da resposta e status com `role=status` polite/atomic.
- `isChanged` booleano `false` antes e depois, a seleção continua o root e o modelo do documento tem o mesmo hash.

**Só em A66 (largura 390 px, tema escuro):**
- Painel inteiro dentro da viewport, sem overflow horizontal, fundo escuro `rgb(31, 31, 30)`.
- Uma nova captura pela UI também deu certo.
- Escape fecha o painel e o documento continua limpo.
- Tab a partir do botão, que é o último focável, sai do painel não-modal para o `BODY`, e Shift+Tab volta ao botão. Não há foco preso; esse comportamento já existia no painel.

**Snapshots por chave** (nomes novos `panel-{before,after}-1796488269339`): posts, postmeta, kit e CPTs de globals sem mudança. Mudaram só opções de housekeeping do Elementor em B: `_elementor_free_to_pro_upsell`, `_elementor_notifications_data`, `_elementor_v4_promotions` e `elementor_pro_setup_panel_promotion_assets_data`.

**Tentativa 1:** falhou no roteiro, antes de qualquer clique de captura. `Extensions.triggerAction` recebeu o target `page` em vez do `tab`. O comparador também falhou fechado porque `_elementor_notifications_data` (site A) não estava na lista explícita; a opção foi incluída nominalmente.

Evidência sanitizada: [evidence/global-capture-panel-2026-12-05.json](evidence/global-capture-panel-2026-12-05.json). Os perfis e a cópia do build testado ficam ignorados em `test-results/globals/panel-*`; a remoção desses diretórios foi bloqueada pela política e não foi contornada.

**Limites:**
- Só Chrome; Edge não foi testado.
- Import continua desligado e não foi exercitado.
- Não houve matriz completa nem prova de reduced motion.
- Com o gate ligado e o editor limpo, a página ainda pode forjar as respostas da função MAIN; o worker e o cliente validam a forma, não a autenticidade.

## Política restrita do snapshot e opção Edge — ajuste pós-QA (2026-12-05)

A revisão QA `8b26358` (achado N1) apontou que a regex de housekeeping do harness era ampla demais. Ela foi substituída pelo helper puro `scripts/global-snapshot-policy.mjs`, com três vereditos:

- **`unchanged`**: diff vazio.
- **`review`**: somente `{site:'a'|'b', option}`, com `option` exatamente igual a uma das quatro opções observadas na prova anterior: `_elementor_free_to_pro_upsell`, `_elementor_notifications_data`, `_elementor_v4_promotions` e `elementor_pro_setup_panel_promotion_assets_data`. É uma revisão explícita, listada em `report.snapshots.review`; nunca é tratada como "inalterado".
- **`fail`**: qualquer outra coisa. Isso inclui outra opção, nome parecido, campo extra, site desconhecido, entrada malformada e qualquer mudança em post, meta, kit ou recurso global, mesmo ao lado de opções conhecidas.

Nomes antes tolerados pela regex agora falham, como `_elementor_assets_data`, `elementor_atomic_cache_validity__*` e outros `*_assets_data`. O harness só passa com veredito `unchanged` ou `review` e grava `snapshots.verdict`, `snapshots.review` e `snapshots.unknownCount`.

A prova anterior (`panel-1796488269339`) teve exatamente as quatro opções em B. Pela política nova ela seria `review`, não `fail`. O histórico e os perfis privados foram preservados.

Teste do helper, que usa `node:test` e por isso fica fora do include do Vitest:

```
node --test scripts/global-snapshot-policy.node-test.mjs   → 5 aprovados
node --check scripts/global-tokens-panel.mjs                → ok
```

**Navegador:** o harness aceita `--browser chrome|edge` (lista fechada, padrão `chrome`). Passa o nome para `launch()` e grava `browserName` no relatório. A interface, os parsers e o gate não mudaram. O comando para a coordenação rodar no Edge é:

```
node scripts/global-tokens-panel.mjs --browser edge --secrets-dir <secrets> --snapshot-script <integração>/.local/claude-globals/keyed-snapshot.py
```

**O Edge não foi executado nesta frente e não há aprovação Edge.** Neste ajuste não houve browser, WordPress, REST, Docker nem rebuild, e o gate continua `false`.
