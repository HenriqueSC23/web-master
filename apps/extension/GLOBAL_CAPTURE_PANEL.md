# Captura de globals no painel — F1 (somente leitura, gate desligado)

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
