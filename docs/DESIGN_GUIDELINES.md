# WebMaster — diretrizes preliminares de interface

Data: 2026-12-01. **Proposta para revisão, sem identidade visual definitiva ou telas implementadas.** Referência visual principal aprovada: [Shadcn UI Kit](https://shadcnuikit.com/). Referência funcional para integração: [Atomik](https://atomik.com.br/assinatura/). Usar organização e padrões como aprendizado, sem copiar marca, assets ou código pago.

## 1. Arquitetura de informação da plataforma

| Área de navegação | Conteúdo e acesso |
| --- | --- |
| Início | Recentes, favoritos, coleções e retomar projeto |
| Biblioteca | Seletor Oficial / Meu acervo / Workspace; categorias como navegação principal, busca e filtros |
| Favoritos | Itens pessoais visíveis no workspace atual |
| Coleções | Agrupamentos pessoais nomeados, sem publicação pública implícita |
| Clientes e projetos | Cadastro, contatos, identidade e design system por projeto |
| Recursos | Snippets, animações e assets básicos; mesma lógica de descoberta/permissões |
| Administração | Publicação oficial, categorias, direitos e manutenção, apenas para papéis autorizados |
| Configurações | Conta, equipe/workspace, sessões de extensão, aparência e privacidade |

Categorias e tipos são conceitos diferentes: Hero é categoria funcional; seção, template, animação ou snippet é tipo. Evitar colocar a mesma dimensão em menus, filtros e tags redundantes. Lista canônica das categorias em [SPEC](../SPEC.md#rf03--catálogo-e-categorias).

Navegação lateral da web permanece estável, com contexto do workspace e busca facilmente acessível. A lista extensa de categorias pode ser recolhida/rolada, com categoria ativa clara. Sem menus de IA/Builder/Registry vazios insinuando funcionalidades disponíveis.

## 2. Catálogo e detalhe

- Catálogo é uma grade de imagens consistentes, nome legível e metadados úteis: Atomic/híbrido, Free/Pro e implementação disponível.
- Screenshot representa a revisão oferecida. Não carregar iframe por card, vídeo automático ou dezenas de animações para “demonstrar” o catálogo.
- Busca/filtros/escopo permanecem ao abrir um item e voltar. Contagem e resultados respeitam autorização.
- Detalhe mostra preview responsivo real sob demanda, origem do preview, requisitos, limitações, opções de adaptação e ação principal.
- Na web, baixar/copiar abre o fluxo apropriado; na extensão, inserir é a ação contextual. Não obrigar usuário comum a escolher número de revisão.
- Genérico, original e adaptado têm descrições claras. Se uma opção não existe ou não é suportada no destino, explicar o motivo antes da ação.

## 3. Painel injetado no Elementor

A superfície principal é sidebar dentro do editor, não o painel lateral nativo do navegador. Proposta: botão WebMaster no ambiente autorizado, painel recolhível com largura ajustável e mínimo/máximo adequados ao espaço. A posição exata depende da PoC e do layout real V4; não fixar seletor/posição antes de testar.

| Estado do painel | Comportamento |
| --- | --- |
| Aberto no catálogo | Busca, escopo/categoria, filtros essenciais e cards compactos |
| Detalhe | Requisitos, preview sob demanda e ações copiar/inserir; voltar mantém contexto |
| Projeto ativo | Nome do projeto e modo original/genérico/projeto, sem expor dados privados desnecessários |
| Captura | Resumo do elemento selecionado, assets/lacunas, destino pessoal e confirmação explícita |
| Incompatível | Motivo, capacidades ausentes e caminho seguro; sem tentativa silenciosa de escrita |
| Sessão expirada | Estado local preservado quando seguro e retorno ao login, sem segredo no editor |

Não transportar toda a administração para o painel estreito. Edição de clientes, curadoria oficial e detalhes extensos podem abrir a plataforma web no contexto correto. Isso mantém o canvas utilizável.

Shadow DOM, estilos com escopo e ciclo de cleanup evitam conflitos; não confiar no isolamento visual para proteger credenciais. Painel não substitui controles do Elementor, não captura todos os atalhos e não intercepta digitação fora de seu foco.

## 4. Fluxos propostos

```text
Web: entrar → workspace → biblioteca/categoria → detalhe/preview
     → escolher modo → copiar/baixar ou abrir no ambiente de edição

Extensão: permitir origem → detectar editor → abrir painel → projeto
          → componente → compatibilidade → modo → copiar/colar ou inserir
          → revisar no Elementor → salvar/publicar pelo usuário

Captura: selecionar no editor → prévia de dados/assets/direitos
         → salvar no acervo pessoal → confirmar → organizar em coleção

Curadoria: importar pacote assistido → revisar relatório → render/validar
           → categoria/metadados/direitos → publicar revisão oficial
```

As telas completas só serão produzidas após revisão desta estrutura. O fluxo “abrir no ambiente” não implica acesso remoto ou publicação automática em site.

## 5. Temas, linguagem e aparência

Usar tokens semânticos para superfície, texto, borda, ação, foco e estado; cores/paleta/logotipo finais permanecem pendentes. Proposta inicial é neutra e tipográfica, sem efeitos decorativos que dificultem um catálogo de uso diário.

Modos claro, escuro e sistema são obrigatórios. Preferência explícita vence o sistema; aplicar antes da primeira pintura quando possível e compartilhar intenção entre plataforma/extensão. Sincronizar aparência pode usar armazenamento não sensível; nunca sincronizar tokens de acesso junto com ela.

Tipografia consistente e densidade confortável para comparar muitos componentes, espaçamento por escala e destaque somente nas ações importantes. Português brasileiro inicialmente; nomes técnicos de dependência permanecem reconhecíveis. Não usar badges/promessas vagas de “perfeito” ou “100% fiel”.

## 6. Estados e acessibilidade

- Skeletons somente durante carregamento real; vazio explica o próximo passo conforme permissão.
- Falha de upload mostra campo/limite e permite retomar; falha de inserção não some com conteúdo existente.
- Operações longas têm progresso e cancelamento quando seguro, sem bloquear todo o editor.
- Foco visível, ordem de Tab previsível, Escape fecha diálogo/painel quando apropriado e devolve foco ao acionador.
- Dialog/modal mantém foco apenas enquanto aberto; painel persistente não cria armadilha de teclado.
- Ícones têm nomes acessíveis; estados não dependem só de cor; alvos clicáveis e contraste são verificados em ambos os temas.
- Animações respeitam movimento reduzido; conteúdo não depende do efeito para ficar legível.
- Preview identifica viewport e modo de render; mudar largura não simula validação responsiva já feita.

Meta de acessibilidade e requisitos funcionais têm fonte na [SPEC](../SPEC.md); implementação com shadcn/ui não comprova conformidade sozinha.

## 7. Critérios antes da interface definitiva

Aprovar estrutura de navegação, distinção de escopos, conteúdo do card/detalhe e fluxo do painel; depois validar layout de baixa fidelidade com uma tarefa de busca/inserção e captura. Confirmar foco, espaço do canvas, tema e clareza de compatibilidade. Somente então propor identidade visual e componentes finais.

A PoC pode usar UI neutra mínima para verificar a integração; isso não aprova identidade comercial nem exige construir a plataforma completa.
