# WebMaster — plano da prova de conceito

Data: 2026-12-01. **Fase 1 aprovada e iniciada.** O responsável solicitou implementar o plano de execução. Este documento continua sendo o plano de testes; resultados só são adicionados com evidência real.

## 1. Pergunta que o experimento deve responder

Uma extensão local WXT/MV3 consegue transportar uma seção de um frame Figma real para elementos Atomic editáveis no Elementor, incluindo classes/variáveis, responsividade e mídia local, por clipboard e botão, preservando o frontend sem WebMaster?

A resposta precisa de editor real e persistência real. Interface bonita, JSON plausível, chamada mockada ou screenshot isolado não demonstram integração.

## 2. Escopo pequeno e verificável

Inclui detecção, sidebar mínima neutra, biblioteca local de fixtures, adaptador Atomic, copiar/colar, inserção com clique e verificações de captura técnica/portabilidade. Um experimento de conversão assistida usa o Bridge e um frame autorizado. Não há plataforma completa, banco, autenticação comercial, billing ou API de IA nova.

Captura na PoC pode gerar pacote local para verificar extração; não simular backend/biblioteca pessoal comercial. Sem drag and drop obrigatório. MCP oficial Elementor é experimento opcional separado, sem substituir a demonstração da extensão.

## 3. Hipóteses e evidência exigida

| Hipótese técnica | Evidência para aceitar |
| --- | --- |
| Editor pode receber uma UI isolada | Painel funciona no editor real e se remove sem interferir em foco/controles |
| Clipboard transporta Atomic | Árvore editável, referências e estilos corretos após colar em outro site |
| Há mecanismo utilizável de inserção | Operação real no modelo, destino correto e readback após salvar/reabrir |
| Globals são portáveis | Classes/variáveis e variantes persistem, sem alterar recursos conflitantes preexistentes |
| Mídia é independente | Novos attachment IDs locais e frontend funcional sem URL/origem WebMaster |
| Conversão do acervo é viável | Frame real extraído e comparado com seção nativa, sem imagem de página/HTML gigante |
| Operação não exige plugin obrigatório | Teste feito apenas com WordPress/Elementor/recursos nativos autorizados; lacuna explicitada se houver |
| Fluxo é seguro | Permissões mínimas, nenhuma credencial de página enviada e nenhuma execução remota genérica |

Hipótese que falhar deve produzir mecanismo encontrado, erro e alternativa. Não trocar “não testado” por “viável” no relatório.

## 4. Ambiente necessário e estado atual

| Recurso | Necessidade | Estado na F0 |
| --- | --- | --- |
| Chrome e Edge desktop | Extensão unpacked e versões exatas registradas | Alvos definidos; teste ainda não executado |
| Site A / Site B de laboratório | Origem/destino distintos, usuário pode editar e enviar mídia | Nenhum laboratório selecionado/validado nesta fase |
| Elementor Free e PRO Elements inicialmente; Pro oficial depois | Atomic ativo, providers e recursos reais inventariados separadamente | Docker local autorizado; Pro oficial é homologação posterior |
| WordPress/PHP/tema | Snapshot de versões e configurações | Pendente; não presumir a partir do site de outra pessoa |
| Figma Desktop + plugin | Arquivo e frame próprios autorizados | Bridge disponível, mas lista de arquivos vazia |
| Servidor Bridge | Instalação local compatível e restrita ao host | 0.0.22 declarado; listener curinga observado, requer tratamento antes de designs privados |
| Assets de teste | Imagem inline/background e fonte com direito de uso | A selecionar, sem dados de cliente |
| VPS | Não necessária para a PoC local | Dados recebidos; não fazer deploy nesta fase |

Registrar export/backup do laboratório antes de escrever. Pode usar instalações locais em portas/origens distintas; não exigir compra de hosting/Pro para começar um teste Free disponível. Ausência de Pro deixa essa cobertura pendente e não permite alegar suporte Pro validado.

## 5. Fixtures planejadas, ainda não criadas

| ID | Conteúdo | Objetivo |
| --- | --- | --- |
| F01 | Hero Atomic com texto, botão e Flexbox | Transporte mínimo, edição e destino de inserção |
| F02 | Grid com classes/variáveis, hover/focus e três larguras | Estilos globais e responsividade |
| F03 | Imagem inline e background, incluindo IDs locais distintos | Upload/remapeamento e independência |
| F04 | Seção híbrida com fallback tradicional justificado | Compatibilidade e indicação Free/Pro |
| F05 | Elemento selecionado com globals conflitantes no destino | Captura técnica, namespace e não sobrescrita |
| F06 | Frame real próprio do Figma, identificado pelo usuário | Pipeline completo e validação visual |

São propostas de dados, não arquivos existentes. Selecionar frame F06 suficientemente pequeno: layout, texto, CTA, ao menos uma imagem e tokens recuperáveis. Se o frame escolhido não trouxer algum recurso, testar esse recurso em F02/F03, sem inventar dado extraído do Figma.

## 6. Roteiro reproduzível após aprovação

1. Registrar OS, browser/build, WordPress, PHP, tema, Core/Pro, Atomic/capacidades, addons e permissões; fazer snapshot dos laboratórios.
2. Restringir Bridge ao transporte local e conferir par servidor/plugin; abrir arquivo autorizado no Figma Desktop, iniciar plugin, listar arquivos e escolher explicitamente fileKey/nodeId.
3. Criar extensão WXT mínima e fixtures locais, fixando dependências necessárias. Documentar os comandos reais gerados; não há script executável do WebMaster nesta F0.
4. Carregar o diretório de build informado pelo WXT no modo de desenvolvedor de Chrome e Edge. Conceder apenas a origem de laboratório.
5. Abrir documento limpo no Elementor com Atomic ativo, observar o painel e testar abrir/fechar/foco/cleanup antes de executar mutações.
6. Inserir F01 por copiar/colar nativo e por botão em páginas separadas. Inspecionar a árvore e editar propriedades pelo painel Elementor.
7. Executar F02–F05, comparando globals antes/depois, IDs de mídia do destino e operações de recuperação.
8. Extrair F06 com ferramentas de leitura, salvar pacote inspecionável, diagnosticar lacunas, converter assistidamente e transportar pela extensão. Não modificar o original Figma.
9. Salvar a página por ação do usuário, reabrir o editor, capturar frontend em larguras controladas e comparar com a referência.
10. Desativar extensão, expirar/remover acesso à central fictícia ou bloquear origem WebMaster, limpar cache pertinente e recarregar frontend. Conferir mídia/fontes/estilos/interações e abrir novamente o editor.
11. Registrar resultados/evidências e restaurar/limpar somente artefatos de laboratório identificados. Não apagar globals/mídias preexistentes ou conteúdo de outro teste inadvertidamente.

Se ambiente não estiver acessível, concluir somente preparação e instruções, com caso “não executado — bloqueado”. Não instalar WordPress, alterar firewall ou começar código antes da autorização da F1.

## 7. Casos de teste

| ID | Ação | Resultado exigido |
| --- | --- | --- |
| T01 | Invocar em origem permitida/editor e fora dele | Detecta capacidades; não injeta/escreve indevidamente |
| T02 | Abrir/fechar, redimensionar, Tab/Escape e navegar | Uma UI isolada, cleanup e foco corretos, sem quebrar Elementor |
| T03 | Copiar F01 e colar no outro site | Elementos nativos e referências válidas, sem depender só da aparência |
| T04 | Inserir F01 pelo botão no ponto selecionado | Modelo real alterado uma vez; readback; clique repetido da mesma operação não duplica |
| T05 | Alterar texto, gap e tipografia pelo Elementor | Elementos continuam nativos/editáveis e independentes do catálogo |
| T06 | Importar F02 com classe/variável conflitante | Mapa válido e variantes preservadas; globals anteriores não são sobrescritos sem confirmação |
| T07 | Inspecionar breakpoints, hover e focus | Regras persistem e não são substituídas por CSS genérico incoerente |
| T08 | Transportar F03 com IDs diferentes e falha de upload | Attachment/URL locais; falha não aparece como sucesso ou perde conteúdo |
| T09 | Capturar F05 para pacote local e reinserir | Árvore/referências/assets disponíveis descritos; lacunas explícitas |
| T10 | Usar F04 em Free e Pro disponíveis | Dependência real detectada; ausência recusa ou fallback aprovado, nunca Pro fingido |
| T11 | Undo/redo de inserção e mudanças associadas | Registrar suporte efetivo; sem apagar recursos preexistentes; ausência é limitação explícita |
| T12 | Salvar, fechar/reabrir editor e frontend | Estrutura, globals, mídia e estilo persistem; sem auto-publicação |
| T13 | Desativar extensão e bloquear domínios WebMaster | Frontend e edição continuam, sem URLs temporárias/privadas necessárias |
| T14 | Extrair/converter F06 e comparar render real | Pipeline completo com origem e relatório, sem modificar original |
| T15 | Payload inválido, nó não suportado e mensagens falsas | Falha fechada/erro seguro, sem executor genérico ou corrupção do documento |
| T16 | Inspecionar tráfego/mensagens/armazenamento | Nenhuma senha/cookie/nonce WordPress ou chave SaaS/IA enviada indevidamente |
| T17 | Medir screenshots em 1440/768/390 e largura intermediária | Sem overflow/clipping; tolerâncias e adaptações explícitas conforme RF14 |
| T18 | Rodar novamente em Chrome e Edge | Resultados por browser, sem homologação por extrapolação |
| T19 | Conferir UI simples de biblioteca com fixtures | Screenshots leves; preview real sob demanda identificado, sem renderizar todos os cards |

T19 na PoC investiga o modo de preview do componente; não implementa catálogo comercial. Caso opcional MCP: conectar somente após consentimento e registrar requisitos/custos/escopos, sem usar uma publicação feita por MCP como prova da inserção pelo botão da extensão.

## 8. Métricas, relatório e gate

Critérios visuais têm fonte em [SPEC RF14](../SPEC.md#rf14--validação-visual-e-responsiva). Medir geometria, tipografia, cores, mídias, semântica e responsividade; pixel diff é sinal auxiliar, não aprovação automática.

Relatório por caso: fixture, etapas, ambiente exato, mecanismo/API usada, resultado esperado/observado, screenshot da árvore/editor/frontend, logs sem segredo, classificação e limitação. Estados: passou, falhou, não executado/bloqueado e não aplicável com justificativa.

**Obrigatórios para validar o risco central:** inserção nativa por ambos os métodos; globals e mídia reais; salvar/reabrir; independência; frame Figma real e verificações de segurança. Undo/redo é testado quando suportado, com limitação documentada. Recursos Pro indisponíveis não viram sucesso presumido.

- Tudo crítico passou: apresentar evidências e solicitar aprovação da F2.
- Funciona com API interna: apresentar acoplamento, detecção e testes de regressão; aprovação consciente antes de ampliar.
- Só clipboard funciona: PoC parcial; clique continua pendente. Apresentar alternativa e custo sem declarar escopo cumprido.
- Falta ambiente/frame: bloqueado para execução, preparação concluída; aguardar acesso e autorização.
- Atomic/globals/mídia não são viáveis no recorte: apresentar falha reproduzível e opções. Alterar recorte ou considerar plugin auxiliar exige decisão específica.

Nenhum teste desta tabela foi executado nesta entrega documental. O próximo agente deve atualizar [PROJECT_STATUS](PROJECT_STATUS.md) com evidência real, sem reclassificar pesquisa como teste.
