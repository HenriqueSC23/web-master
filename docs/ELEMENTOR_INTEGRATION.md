# WebMaster — integração com Elementor

Consulta: 2026-12-01. **Atomic First e extensão principal são decisões aprovadas.** Este documento distingue capacidade documentada, indício em fonte e resultado experimental. Nesta Fase 0 nenhuma inserção, captura, classe, imagem ou publicação foi testada no Elementor.

## 1. Evidência atual e limites

| Fonte primária | Fato verificado na documentação | Limite |
| --- | --- | --- |
| [Atomic Elements](https://developers.elementor.com/docs/data-structure/atomic-elements) | Estruturas Atomic têm tipo/ID, versão de schema, dados/estilos, filhos e metadados de editor; suportam nesting | Schema não é API pública de inserção |
| [Atomic Styles](https://developers.elementor.com/docs/data-structure/atomic-styles) | Estilos têm identidade e variantes de breakpoint/estado com valores tipados | Nome visível e classe CSS não são equivalentes em todos os casos |
| [FAQ V4](https://elementor.com/products/website-builder/v4-faq/) | Atomic e widgets legados podem conviver; núcleo continua gratuito e há capacidades adicionais Pro | Não demonstra que toda combinação/efeito esteja disponível no destino |
| [Design systems](https://elementor.com/help/how-to-import-and-export-design-systems/) | Core/Pro com Atomic ativo podem importar/exportar classes e variáveis em ZIP; há tratamento de conflitos | Export/import é do conjunto; seleção individual e novos prefixos não são recursos garantidos desse fluxo |
| [Copiar entre sites](https://elementor.com/help/how-do-i-copy-elements-from-one-site-to-another/) | Fluxo nativo exige ação de copiar/colar de outro site e ambientes com recursos compatíveis; a página cita mínimo histórico 3.11 | Esse mínimo não é baseline Atomic nem valida imagens/classes em V4 |

As páginas de ajuda foram consultadas integralmente no trecho do artigo, evitando inferir recursos da navegação global do site. As afirmações de desempenho do fornecedor não são benchmark do WebMaster.

## 2. Caminhos de integração e ordem de investigação

| Caminho | Uso proposto | Estado da evidência |
| --- | --- | --- |
| Clipboard nativo | Primeiro transporte de uma fixture Atomic conhecida e fluxo assistido copiar/colar | Documentado para elementos; contrato Atomic completo depende de captura/teste |
| Comandos/modelo do editor | Inserção com clique e captura da seleção, por ponte mínima no contexto da página | Necessário investigar recursos reais da instalação; nenhuma assinatura pública universal foi validada |
| Import/export de design system | Baseline manual para comparar persistência de classes/variáveis | Documentado, com restrições de granularidade/conflitos |
| Importação de template | Alternativa de transporte/manutenção quando suportada pelo formato | Não equivale automaticamente a inserir no local selecionado com undo |
| REST WordPress existente | Enviar mídia e consultar recursos permitidos pela sessão local | [Media](https://developer.wordpress.org/rest-api/reference/media/) e [autenticação](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/) documentadas |
| MCP oficial / Abilities | Experimento opcional de inspeção/conversão/testes, se habilitado/autorizado | Condições e divergências abaixo; não obrigatório |
| Plugin WordPress auxiliar | Apenas lacuna específica que não tenha solução adequada na extensão | Exige justificativa e aprovação; não substituir a decisão de integração principal |

**Indício de código, não API pública:** no commit consultado `ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9`, a função interna de clipboard lê o armazenamento do editor. Isso ajuda a localizar investigação, sem autorizar depender do símbolo ou assumir estabilidade. [Fonte fixada](https://github.com/elementor/elementor/blob/ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9/packages/packages/core/editor-canvas/src/utils/get-local-clipboard-elements.ts).

Não documentar comando fictício como API disponível. Na PoC, registrar assinatura encontrada, versão, pré-condições, alteração real do modelo e readback após salvar/recarregar.

## 3. Estrutura do adaptador

Proposta de interface lógica: detectar capacidades; ler seleção; preparar clipboard; planejar inserção; inserir; capturar; resolver estilos/variáveis/mídia; conferir readback. Os nomes são operações internas propostas, não ferramentas/API já existentes.

Cada operação retorna capacidades, limitações e erro seguro. Adaptador por família/capacidade, com versão testada; não um grande conjunto de condicionais baseado somente em número do plugin. Identificar Core/Pro, Atomic ativo, tipos de elementos, recursos de estilo, importação de mídia e destino de inserção.

A extensão só modifica após ação do usuário. DOM pode localizar/injetar o painel e ler sinais da interface; não cria o documento substituindo visualmente o canvas. Não escrever diretamente em `_elementor_data`, injetar HTML genérico para fingir Atomic nem publicar por consequência de inserir.

## 4. Atomic, híbrido e fallback

Atomic é o primeiro alvo para layout Flexbox/Grid, texto, imagens e elementos disponíveis. Converter funções para elementos nativos realmente existentes, preservando tags semânticas, hierarchy, constraints e editabilidade. Os tipos concretos serão obtidos de exports/recursos da versão alvo.

Fallback tradicional nativo somente quando faltar capacidade Atomic necessária. Registrar quais nós, razão, dependência Free/Pro e consequências de estilo. Não substituir toda uma seção por legado por causa de um nó; também não sacrificar fidelidade/funcionamento para obter selo Atomic.

Manifesto diferencia atomic, híbrido e tradicional. O catálogo indica Pro quando qualquer recurso necessário exigir Pro. Assets de Pro/addons não são redistribuídos como substituto da licença instalada. Não prometer compatibilidade de addons de terceiros pelo clipboard documentado.

## 5. Classes, variáveis e design systems

Proposta de importação:

1. Inventariar classes/variáveis e referências usadas pela subárvore, inclusive variantes responsivas e pseudoestados.
2. Resolver tokens do projeto e modo original/genérico/projeto escolhido.
3. Montar plano de identidades: origem → destino, valores, dependências e conflitos. Nome igual com valor diferente não é equivalência.
4. Criar namespace estável por pacote/projeto e IDs próprios quando necessário, respeitando o schema nativo. Não inferir CSS class apenas do label.
5. Reutilizar recurso existente somente com equivalência explícita; sobrescrita global pede confirmação antes da alteração.
6. Aplicar referências remapeadas, gerar/atualizar estilos pelos mecanismos reais do editor e verificar persistência/recarregamento.
7. Registrar o mapa da operação no contexto do projeto/site, sem criar dependência de lookup na API para o frontend.

**Limite verificado:** o importador nativo de design systems não garante merge seletivo com prefixos novos. Portanto o plano de granularidade/namespace ainda depende de API/capacidade real; não prometer suporte só por existir ZIP de design system.

Na PoC, usar colisão deliberada de cor/fonte/classe e provar que o global anterior não mudou silenciosamente. Verificar hover/focus e pelo menos três breakpoints. Em falha parcial, identificar artefatos criados; não apagar recurso preexistente/reutilizado para simular rollback.

## 6. Imagens e outros assets

Risco concreto de pesquisa: uma issue pública relata imagem Atomic copiada com ID de attachment do site de origem e URL ausente, gerando perda ao colar. É relato externo, não reprodução nossa nem defeito confirmado em toda versão atual. [Issue #37042](https://github.com/elementor/elementor/issues/37042).

Proposta para o WebMaster: manifesto contém asset real autorizado, checksum e referência portátil; extensão baixa os bytes por acesso temporário, valida e transporta ao WordPress. No site, cliente/API same-origin usa a sessão/capacidades existentes, verifica upload e remapeia novo ID/URL. Não ler/transmitir cookies ou senhas; nonce local não vai à central.

Testes exigem imagem inline e background Atomic, duas instalações com IDs de mídia diferentes, nomes repetidos, formato/tamanho inválidos e falha de upload. Verificar frontend após expirar URL central e bloquear todos os domínios WebMaster. Não basta a imagem continuar visível no cache do editor.

Fontes precisam de autorização para distribuição e instalação; metadado de família não é arquivo de fonte. SVG deve ser sanitizado e ter estratégia compatível com o WordPress; não ampliar permissões globais de SVG do site sem decisão explícita. Animações não dependem de CDN privada ou runtime WebMaster.

## 7. Captura pessoal

Ler a seleção real/subárvore e suas referências, não reconstruir a partir do DOM frontend. Extrair configurações e dependências disponíveis; screenshot é evidência visual separada. Relatório lista assets/fontes/classes não recuperáveis e conteúdo dinâmico.

Enviar somente após revisão, para biblioteca pessoal da conta autorizada. A captura não autoriza redistribuir marca/dados/terceiros, e nunca publica oficialmente. Teste de reinserção em outro laboratório demonstra portabilidade do subconjunto; dados ausentes impedem selo completo.

## 8. MCP oficial Elementor e WordPress Abilities

A documentação de uso informa Atomic, globals, edição e operações de página; a de conexão descreve habilitação no painel e criação explícita de Application Password, revogável no perfil. Isso é fluxo distinto da sessão browser da extensão; não criá-lo ou exigir MCP automaticamente. [Uso](https://elementor.com/help/how-to-build-and-edit-your-site-using-elementor-mcp/), [Conexão](https://elementor.com/help/how-to-connect-elementor-to-an-ai-tool-using-mcp/).

**Condições e divergências verificadas:**

- Guia de uso consultado: Core 4.3.0+ e WordPress 6.8+, com Pro 4.3.0+ para ferramentas adicionais.
- Guia de conexão menciona Core e Pro 4.3.0+. Não inferir a partir disso um requisito universal de Pro nem suporte Free integral: testar o fluxo exato.
- A documentação WordPress situa a Abilities API no core em 6.9+. A diferença para o requisito 6.8 da ajuda Elementor exige conferir os pacotes/capacidades instalados. [Abilities API](https://developer.wordpress.org/apis/abilities-api/).
- Habilitação, papel WordPress, Application Password/possível revogação e exposição do endpoint precisam de consentimento operacional. O agente pode ter capacidades de publicação; no laboratório restringir escopo e nunca publicar em cliente por inferência.
- Não foi estabelecida nesta F0 uma tabela de preço/limite universal para MCP. Assinatura Pro/serviços opcionais e API do provedor de IA têm condições próprias; não prometer custo zero fim a fim.

Recomendação: opcional para inspecionar recursos e comparar uma implementação nativa assistida em laboratório. Não é backend da extensão nem requisito para site publicado. Código da árvore upstream, como [módulo MCP](https://github.com/elementor/elementor/blob/ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9/modules/mcp/module.php), é evidência de implementação consultada, não API pública garantida.

## 9. Matriz de compatibilidade inicial

Nenhuma linha abaixo está homologada por execução WebMaster. “Documentado” não significa “testado”.

| Recurso/ambiente | Base verificada | Estado runtime WebMaster |
| --- | --- | --- |
| Atomic + legado na mesma página | FAQ V4 e schemas oficiais | Não testado |
| Design system ZIP Core/Pro com Atomic ativo | Guia oficial | Não testado; granularidade limitada |
| Clipboard entre sites | Guia oficial, mínimo histórico 3.11/recursos alinhados | Atomic/mídia/globals não testados |
| Inserção com clique | Investigação do editor necessária | Não testado, risco crítico |
| Core gratuito vs Pro | Núcleo gratuito documentado; dependências específicas variam | Ambientes ainda não selecionados |
| MCP Core/Pro 4.3.0+, WordPress 6.8 citado | Guias Elementor, com divergência descrita | Não conectado nem requisito do MVP |
| Abilities core WordPress 6.9+ | Documentação WordPress | Não testado em site |
| Chrome/Edge/Chromium | Alvo aprovado; APIs MV3 documentadas | Extensão inexistente nesta fase |
| Persistência sem WebMaster | Requisito do produto | Não testado |

Na F1 registrar: OS/browser/build, WordPress, PHP, tema, Core/Pro, addons, Atomic ativo, tipos/capacidades, adaptador, caso, resultado, screenshot e erro. Homologar capacidades exatas; versões novas precisam de regressão. Sem ambiente Pro, marcar cobertura pendente.

## 10. Falhas e alternativas

| Risco | Tratamento principal | Alternativa a apresentar se falhar |
| --- | --- | --- |
| API de inserção interna mudou | Detecção, adaptador empacotado e teste/readback | Clipboard assistido como contingência, sem declarar clique concluído |
| Globals não portáveis | Mapa de identidades e operação nativa verificada | Importação guiada de design system; explicar limitações antes de propor recorte |
| Mídia perde referência | Pacote de bytes e upload/remapeamento local | Seleção/revinculação guiada; não chamar isso de importação automática completa |
| Atomic não cobre recurso | Fallback nativo pontual e manifesto híbrido | Reprojetar o componente com aprovação de desvio visual |
| Falha de undo/redo | Registrar suporte real e agrupar operações quando possível | Recuperação explícita sem apagar dados preexistentes |
| Limite sem plugin | Documentar operação impossível e evidência | Pedir aprovação de plugin auxiliar específico, nunca torná-lo obrigatório silenciosamente |

Critérios executáveis e roteiro completo pertencem ao [plano de PoC](PROOF_OF_CONCEPT.md); estado real ao [PROJECT_STATUS](PROJECT_STATUS.md).
