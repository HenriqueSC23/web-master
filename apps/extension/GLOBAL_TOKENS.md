# Global classes e variáveis — prova nativa de inserção (2026-12-04)

Unidade F1 globals, frente Claude, branch `codex/poc-global-tokens`. Evidência enxuta: [evidence/global-tokens-native-2026-12-04.json](evidence/global-tokens-native-2026-12-04.json). Contexto anterior: [checkpoint](../../docs/experiments/GLOBAL_TOKENS_NATIVE_CHECKPOINT.md) e [preflight](../../docs/experiments/GLOBAL_TOKENS_NATIVE_PREFLIGHT.md).

**Resultado: parcial.** Passaram: inserção do template já importado em B135 com `keep_create`, remapeamento das referências, undo/redo, save/reopen e preview do editor depois de reabrir. **O frontend anônimo de B135 falhou**: a classe nova chega ao HTML e ao CSS, mas a variável importada não é emitida. **O probe de independência não foi executado**, porque depende de um positivo. A extensão ainda não transporta globals.

## Harness

`scripts/global-tokens-journey.mjs` (Node 24, sem dependências, usa `cdp-lab.mjs`):

```sh
# diff por chave entre dois snapshots somente leitura (keyed-snapshot da coordenação)
node scripts/global-tokens-journey.mjs compare --baseline <a.json> --current <b.json> --allow b:135
# jornada: login nativo, GUI da biblioteca, keep_create, undo/redo, Publish em B135, frontend
node scripts/global-tokens-journey.mjs journey --phase insert --secrets-dir <dir> --marker <ready.json> [--known-created <ids>]
# só frontend anônimo (somente leitura)
node scripts/global-tokens-journey.mjs journey --phase frontend --b135-root <id> --b135-class-label <l> --b135-var-label <l> --secrets-dir <dir> --marker <ready.json>
```

- O marcador da coordenação é validado antes de tudo. Ele precisa ter `ready` e B135 como única página gravável.
- Chrome headless, com perfil temporário próprio, CDP só em `127.0.0.1` e nenhuma extensão.
- Gestos reais (`Input.dispatchMouseEvent/KeyEvent`) só em alvos visíveis, com hit-test. O `Runtime.evaluate` só observa ou faz GET em rotas fixas via `wp.apiFetch` da própria sessão: `global-classes?context=frontend|preview`, `global-classes/styles?ids=` e `variables/list`.
- Falha fechada. Se B135 não estiver vazia e limpa, ou se as contagens/IDs de B divergirem do marcador e do conjunto `--known-created` declarado, nada é mutado.
- Os globals preexistentes (controle, import anterior e conjuntos de tentativas) são comparados byte a byte, nos contextos frontend e preview, depois da inserção e depois do save.
- O `compare` separa as mudanças em `allowed`, `globalStore` (metas do kit que guardam classes e variáveis, aceitas só com readback), `housekeeping` (escritas nativas ao abrir editor/biblioteca), `derived` (caches) e `changed`/`removed`, que reprovam.

## Achados (Elementor 4.4.2)

1. **Inserir um template da biblioteca local sempre abre o diálogo de estilos.** `sources/local.php` `get_data()` reanexa os snapshots. Por isso cada inserção com `keep_create` cria mais uma classe e uma variável. O servidor renomeia os labels para `DUP_<label>`, depois `DUP_<label>1`, `2`, e assim por diante. O padrão do diálogo é `match_site`.
2. **Variáveis importadas não chegam ao frontend.** O CRUD REST de variáveis chama `files_manager->clear_cache()`. O `save_data` do snapshot de variáveis (`template-library-variables-snapshot-builder.php:171-194`) só grava o repositório. Com isso, `post-4.css` (CSS do kit, onde ficam as variáveis em `:root`) fica obsoleto. Em B135, a regra `.DUP_wmf1-g0412-card7` existe, mas `--DUP_wmf1-g0412-color7` não está definida e o fundo fica transparente. O editor funciona porque imprime as variáveis dinamicamente. Isso afeta diretamente o transporte F05: depois de importar globals, o adaptador precisa provocar uma invalidação nativa de CSS ou detectar esse estado.
3. **Preview na mesma sessão.** Logo após a inserção, a custom property da variável nova existe no iframe, mas a classe nova não é aplicada nem tem regra CSS até recarregar o editor.
4. **Undo/redo.** O undo remove a árvore, e os globals permanecem: ficam no site, fora do histórico do documento. O redo restaura os mesmos IDs de elemento e as mesmas refs globais e de variável, mas **regenera os IDs de estilo local**. Por isso a comparação normaliza só esses IDs.
5. **Foco.** Os atalhos nativos de undo/redo excluem `input`. Depois do undo, o painel Elements foca a busca, então é preciso um clique neutro antes do redo. Com um elemento atômico selecionado, o cabeçalho legado `#elementor-panel-header-title` fica oculto; o alvo neutro passa a ser o título "Edit …" do painel V4.

## Recursos criados e preservação

O manifesto completo está na evidência. Foram 7 pares `DUP_wmf1-g0412-card{1..7}` / `color{1..7}` em B (CPTs `b:143..b:149`). Só `card7`/`color7` (`g-62dbf9b`/`e-gv-409c867`) são usados, por B135. Os pares 1 a 6 vieram de tentativas abortadas por defeitos do próprio harness, corrigidos em seguida; ficam órfãos e não foram apagados.

Snapshot final por chave contra a baseline `resume-before`:

- **Site A:** sem nenhuma diferença.
- **Site B:**
  - B135: gravação permitida.
  - Kit: metas de classes/variáveis, com readback dos IDs preexistentes idêntico.
  - 7 CPTs de classe próprios adicionados.
  - Housekeeping: `_elementor_migrations_state_d2a1` em B141 e 3 opções de promoção.
  - Caches derivados.
  - `changed`/`removed`: vazios.

Nem todos os bytes estão iguais. As mudanças são exatamente as listadas acima.

## Pendências para a coordenação

- Decidir se é autorizado regenerar o CSS de B pelo caminho nativo (Elementor → Tools → Regenerate CSS & Data). Isso invalida caches do site B inteiro. Depois, rodar de novo só `--phase frontend` e, se o resultado for positivo, o probe da variável A (`e-gv-7c25e70` `#1F6F5C`→`#2955D9`→`#1F6F5C`). O probe ainda não foi implementado no harness.
- Os perfis temporários em `test-results/globals/*/profile` (ignorados) ainda contêm a sessão do laboratório. A remoção foi bloqueada pela permissão da sessão; o operador precisa apagá-los.
- Variantes hover/focus, papéis, matriz Edge e adaptação da extensão continuam fora desta rodada.
