# WebMaster — pesquisa, evidências e riscos

Consulta: **2026-12-01**, referência America/Sao_Paulo. Pesquisa do novo briefing para a Fase 0. As propostas anteriores de plugin principal, produto apenas interno, clássico primeiro e Figma fora do MVP foram substituídas.

## 1. Método e evidência

- **Fato verificado:** página/documentação/código primário ou observação local identificada. Marketing verificado significa que o fornecedor anuncia algo, não que o resultado foi auditado.
- **Hipótese:** comportamento que ainda exige teste real, incluindo conversão, inserção, fidelidade e capacidade da VPS.
- **Recomendação:** escolha arquitetural proposta, distinta das decisões do responsável já aprovadas em [DECISIONS](DECISIONS.md).

Foram reconsultadas as seis referências, os links técnicos indicados e fontes oficiais complementares. Foram inspecionados o diretório, o pacote Bridge configurado, sua superfície de ferramentas e listener local; somente a consulta de arquivos conectados foi executada no Bridge. A VPS foi descrita pelos prints do usuário, sem SSH.

Não houve sessão autenticada das referências, extração de recurso pago, inspeção visual completa em dispositivos, teste Elementor, conversão Figma ou ensaio de infraestrutura. A experiência analisada é a organização/funcionalidade exposta publicamente, não uma auditoria de UX ou qualidade do código comercial.

Algumas páginas oficiais retornaram timeout na ferramenta de navegação; os artigos de design systems e MCP foram lidos também pelo HTML público original, sem executar scripts. O domínio designs.here não pôde ser lido diretamente; seu repositório oficial serviu de fonte. Fontes de branch/commit não equivalem a APIs públicas ou versões instaladas.

## 2. Referências de produto

| Referência | Verificado publicamente | Aprendizado recomendado | Não comprovado |
| --- | --- | --- | --- |
| [Section.Express](https://get.section.express/) | Blocos/seções/templates Elementor e Prototyper de composição antes da importação | Unidade visual reutilizável; composição posterior inspira Builder | Fluxo pago, qualidade e automação completa de export |
| [designs.here — repositório oficial](https://github.com/designs-here/designs.here) | Peças/seções/e-mails, React/HTML/Figma, preview/cópia e integração para agentes; licença do website distinta dos designs | Design com várias formas de consumo e identidade única | Área paga, experiência ao vivo e direito de redistribuir seus designs |
| [React Bits Pro](https://pro.reactbits.dev/) | Organização de animações/componentes, blocos e templates; documentação de distribuição | Separar tipo de recurso e requisitos de implementação | Desempenho anunciado, código pago e equivalentes Elementor |
| [shadcncraft](https://shadcncraft.com/) | Categorias de blocos, componentes/apps e caminhos CLI/registry/MCP | Descoberta próxima da entrega ao projeto | API interna, suporte de todos os assets ou licença de redistribuição do catálogo |
| [Shadcn UI Kit](https://shadcnuikit.com/) | Navegação entre dashboards, componentes, blocos/templates e Figma kit, com páginas categorizadas | Referência visual/organizacional principal: hierarquia, cards, detalhe e categorias | Paridade integral Figma/código, conformidade acessível ou autorização para copiar o kit |
| [Atomik](https://atomik.com.br/assinatura/) | Extensão Chrome e biblioteca contextual anunciadas | Referência funcional principal para reduzir troca de contexto no editor | Mecanismo proprietário, fidelidade, segurança e ganho de tempo |

Nenhum asset/código proprietário foi copiado. Recomendamos aproveitar padrões de descoberta e contextualização, sem reproduzir marca ou tratar o catálogo de uma referência como fonte licenciada do WebMaster. Números, descontos e promessas não viraram critérios do produto.

### Atomik: investigação funcional dirigida

| Função solicitada no briefing | Evidência pública encontrada | Tratamento no WebMaster |
| --- | --- | --- |
| Extensão/biblioteca no Elementor | Anunciada | Direção aprovada; própria PoC precisa provar o mecanismo |
| Figma e código para Elementor | Anunciados como conversão nativa editável | Figma assistido no MVP; conversor universal de código depois |
| Design systems e alteração em massa | Anunciados para fontes/cores e operações de conteúdo | Tokens/projeto básicos no MVP; ferramentas de massa posteriores |
| Animações e snippets | Anúncio de efeitos e armazenamento CSS/JS | Catálogo básico e cópia/instalação explícita, sem executor remoto |
| Imagens | Otimização anunciada | Pacotes e persistência local primeiro; otimização avançada incremental |
| Copy/tradução por IA | Anunciadas | Planejamento progressivo limitado aos provedores aprovados |
| MCP | Página anuncia ponte com agentes | Investigar MCP oficial separadamente; MCP WebMaster fica depois |

Essas linhas descrevem posicionamento público, não teste dos recursos. Nenhuma funcionalidade deve ser reproduzida mediante acesso a código protegido.

## 3. Elementor Atomic, extensão e interoperabilidade

Fatos, fontes e matriz detalhada estão em [ELEMENTOR_INTEGRATION](ELEMENTOR_INTEGRATION.md), fonte de verdade do assunto. A documentação atual possui schema Atomic e variantes de estilo; isso melhora a base de investigação, mas não demonstra API estável para inserir uma árvore completa pela extensão.

Pontos materiais verificados:

- V4 admite convivência Atomic/legado e capacidades adicionais Pro; prioridade Atomic é compatível com fallback nativo pontual.
- Design system possui export/import de classes/variáveis, com limites de granularidade e conflitos relevantes para o namespace proposto.
- Clipboard entre sites é documentado, mas mídia Atomic apresenta relato externo de falha; é necessário teste com IDs distintos.
- Fonte de clipboard consultada aponta armazenamento interno, sem elevar esse símbolo a contrato público.
- MCP Elementor documenta edição nativa e usa autorização própria; guias divergem no requisito Pro e citam WordPress 6.8, enquanto a Abilities API core é documentada desde 6.9. Não torná-lo obrigatório sem validar a instalação.
- Operação de DOM frontend não substitui criação nativa do documento.

Extensão MV3 tem mundos de execução distintos e mensagens entre contextos. WXT ajuda no build/UI, mas não altera privilégios do navegador. Recomendação: worker para sessão/API, content script isolado/Shadow DOM para painel e ponte MAIN com comandos limitados; sem segredos na página nem lógica recebida do servidor. Fontes em EXT01–EXT06 abaixo.

## 4. Figma e Bridge reaproveitado

Resultado local: pacote declarado 0.0.22, upstream consultado 0.0.29, ferramentas de leitura presentes e nenhum arquivo conectado. O listener local observado usa endereço curinga na porta 1994, enquanto o README upstream atual descreve loopback. Esta diferença exige tratamento, não exposição à VPS.

Licença MIT foi verificada no repositório, com obrigação de preservar avisos aplicáveis. Não dá direitos sobre designs/fontes/imagens lidos. Não foi provada recuperação de asset original, fonte ou vetor pelo par instalado, pois não houve arquivo conectado.

Recomendação: Bridge local → pacote inspecionável → upload autenticado na plataforma. Reusar o projeto sem novo servidor/fork por padrão. Conversão determinística de subconjunto, assistência delimitada e evidência real. Fonte de verdade para inventário, licenciamento, transporte e pipeline: [FIGMA_INTEGRATION](FIGMA_INTEGRATION.md).

## 5. Stack, custo e licenciamento

Arquitetura proposta em [ARCHITECTURE](../ARCHITECTURE.md): Next/React/TS, WXT/MV3, Postgres/Drizzle/Zod, pnpm, Vitest/Playwright e Compose; sem Redis/filas/banco vetorial/microsserviços. Ferramentas adicionais só com consumidor/necessidade da fase.

**Fatos de orçamento:** o usuário já possui VPS/domínio; prints mostram 1 vCPU/4 GB/50 GB e backup semanal. Não houve benchmark, inventário de serviços, cotação de renovação ou confirmação de backup externo. [INFRASTRUCTURE](INFRASTRUCTURE.md) contém capacidade, opções de armazenamento, plano de restore e estimativas condicionais. Não recomendar serviço externo pago como requisito.

**GSAP:** a licença oficial consultada permite uso comercial nos termos definidos e possui restrições específicas para certos construtores visuais de animação concorrentes. Isso não permite classificá-la como MIT nem concluir automaticamente que qualquer produto WebMaster está coberto. Priorizar nativo/CSS; revisar o modo de distribuição e o futuro editor de efeitos antes de incorporar. [Licença oficial](https://gsap.com/community/standard-license/).

**Bridge/WXT e demais dependências:** preservar licenças/notices conforme os componentes efetivamente distribuídos. Manter inventário de dependências/licenças e avaliar assets separadamente. Código aberto de um website não licencia seu catálogo, e acesso a projeto de cliente não comprova direito de redistribuição.

### IA e BYOK

Proposta futura: adaptadores apenas OpenAI/Anthropic, com chave do usuário opcional e cifrada no servidor, revogação, limites, orçamento/estimativa antes da chamada e consentimento para dados privados. A chave não vai ao painel injetado ou frontend. BYOK transfere parte da cobrança ao titular da chave, não elimina custo, responsabilidade operacional ou risco de abuso.

Não presumir créditos gratuitos com assinatura de chat. OpenAI informa faturamento de API separado do Plus; a documentação Claude consultada descreve créditos condicionais de API para alguns planos elegíveis e resgate específico, sem equivaler a API ilimitada ou direito automático de revenda. Não há créditos do usuário verificados nem chamada de API comercial feita nesta F0. [OpenAI](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus), [Claude](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans).

Não escolher modelo/custo por token agora, pois uso comercial não está autorizado e condições mudam. Apresentar cotação e controles quando o módulo for aprovado.

## 6. Segurança e privacidade comercial

Riscos incluem tenant confusion, exposição de bibliotecas pessoais, mensagens falsificadas, executor remoto disfarçado de snippet, uploads ativos, SVG/HTML/ZIP maliciosos e SSRF por URLs do acervo.

Recomendações: autorização no serviço e RLS testada como defesa adicional; sessão de extensão por dispositivo revogável; permissão por origem; schemas/limites e comandos fechados; nenhum cookie/senha WordPress coletado; bytes e dependências finais persistidos no site. Shadow DOM e CORS não são barreiras suficientes de autenticação.

LGPD: desenhar minimização, finalidades/bases legais, direitos dos titulares, retenção e política de privacidade antes da distribuição comercial; não afirmar conformidade apenas pela arquitetura. Código/arquivo enviado ao provedor de IA é tratamento externo a avaliar, não efeito obrigatório de cadastrar um design. [Texto legal oficial](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm), [OWASP uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

## 7. Registro de riscos e alternativas

Classificação qualitativa para planejamento, não incidentes do WebMaster.

| Risco | Impacto e evidência | Solução principal | Alternativa/gate |
| --- | --- | --- | --- |
| Inserção Atomic por clique | Crítico; API completa não testada | Adaptador detectável, fonte/versão e readback | Clipboard parcial; alteração de escopo só com aprovação |
| Mudança de versão/capacidade | Alto; schema e editor evoluem | Matriz exata e regressão | Recusar operação incompatível, sem voltar ao clássico silenciosamente |
| Classes/variáveis globais | Alto; importador ZIP tem limitações | Mapa de IDs, equivalência e confirmação | Import guiado ou investigação de API; não sobrescrever globals |
| Mídia Atomic entre sites | Alto; relato externo de ID sem URL | Bytes portáveis + upload local + remapeamento | Revinculação guiada declarada; não homologar automação incompleta |
| Fidelidade Figma | Alto; dados incompletos/mapeamento não universal | Subconjunto determinístico e comparação real | Diagnóstico e correção aprovada, sem screenshot de página |
| Responsividade inferida | Alto; ausência de mobile não define intenção | Proposta sinalizada, larguras intermediárias e review | Solicitar/curar referência adicional quando necessário |
| Assets/fontes originais | Alto; screenshot/metadados não garantem binário | Provar extração e licença | Arquivo autorizado manual ou derivado identificado |
| Bridge local/rede | Alto; listener curinga observado | Restringir à máquina, compatibilizar par instalado | Pacote offline; nunca túnel público para MCP |
| Segurança de extensão | Crítico; página compartilha ambiente e dados escolhidos | Worker/isolated/MAIN, mensagens fechadas, permissões mínimas | Falhar fechado; sem executor genérico/código remoto |
| SaaS e bibliotecas privadas | Crítico; vários escopos e direitos | Policies/RLS, fixtures de isolamento e DTO mínimo | Não liberar comercialmente sem teste negativo real |
| Preview real no host pequeno | Alto; 1 vCPU/4 GB, runtime não ensaiado | Artefato Elementor homologado ou ambiente real medido | Manter requisito pendente, sem chamar HTML aproximado de real |
| Dependência após publicação | Crítico; urls privadas expiram | Recursos no site e teste com WebMaster bloqueado | Impedir homologação até resolver cada dependência |
| Perda da VPS | Alto; backup semanal não comprova restore completo | Backup cifrado externo e ensaio | Operação não liberada sem destino/recuperação definidos |
| Licença comercial | Alto; cada código/asset tem termos | Inventário e curadoria de direitos; avaliar GSAP | Excluir/substituir recurso sem autorização de distribuição |
| Custo não previsto | Médio/alto; serviços/quota API/CI variam | Infra existente, limites e orçamento explícito | Aprovação antes de nova cobrança/serviço |
| Escopo excessivo | Alto; MVP amplo e integração de risco | PoC primeiro, módulos com aceite | Não antecipar AI/Builder/billing para contornar problema central |

## 8. Hipóteses e próximos experimentos

A F1 precisa demonstrar inserção, mídia, globals e o frame real; seu plano está em [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md). Não executar agora.

Hipóteses abertas: o subconjunto inicial do acervo mapeia com fidelidade aceitável; a extensão consegue usar mecanismos nativos sem plugin obrigatório; um preview Elementor isolado cabe no orçamento; armazenamento local e banco suportam o piloto; o Bridge retorna dados suficientes ou requer export manual de certos assets. Medir antes de escolher ferramentas extras.

O comportamento da plataforma após cancelamento é requisito aprovado, não hipótese negociável: o experimento deve mostrar que a cópia local não depende de direito de acesso futuro à biblioteca.

## Fontes técnicas

Links abaixo foram consultados nesta sessão de planejamento, incluindo a pesquisa anterior no mesmo dia quando ainda aplicável. Especializados registram detalhes para evitar duplicação.

| ID | Fonte primária e contribuição |
| --- | --- |
| EL01 | [Atomic Elements](https://developers.elementor.com/docs/data-structure/atomic-elements): estrutura nativa |
| EL02 | [Atomic Styles](https://developers.elementor.com/docs/data-structure/atomic-styles): variantes/valores tipados |
| EL03 | [FAQ V4](https://elementor.com/products/website-builder/v4-faq/): Free/Pro e coexistência |
| EL04 | [Design systems](https://elementor.com/help/how-to-import-and-export-design-systems/): ZIP/classes/variáveis/limitações |
| EL05 | [Copiar entre sites](https://elementor.com/help/how-do-i-copy-elements-from-one-site-to-another/): fluxo e condições |
| EL06 | [Uso MCP](https://elementor.com/help/how-to-build-and-edit-your-site-using-elementor-mcp/), [Conectar MCP](https://elementor.com/help/how-to-connect-elementor-to-an-ai-tool-using-mcp/): capacidades, mínimos e autorização |
| EL07 | [Fonte de clipboard fixada](https://github.com/elementor/elementor/blob/ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9/packages/packages/core/editor-canvas/src/utils/get-local-clipboard-elements.ts), [módulo MCP](https://github.com/elementor/elementor/blob/ff43c6684968913dbbbeac1f3f6fd30ba8f74bc9/modules/mcp/module.php): implementação consultada |
| EL08 | [Issue de mídia Atomic](https://github.com/elementor/elementor/issues/37042): relato externo a reproduzir |
| WP01 | [Abilities API](https://developer.wordpress.org/apis/abilities-api/): registry de capacidades, core 6.9+ |
| WP02 | [REST Authentication](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/), [Nonces](https://developer.wordpress.org/apis/security/nonces/), [Media](https://developer.wordpress.org/rest-api/reference/media/): sessão, permissões e assets |
| EXT01 | [WXT introduction](https://wxt.dev/guide/introduction.html), [content scripts/UI](https://wxt.dev/guide/essentials/content-scripts.html): build e superfícies |
| EXT02 | [Chrome content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts): mundos de execução |
| EXT03 | [Chrome messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging): comunicação de contextos |
| EXT04 | [Manifest V3 security](https://developer.chrome.com/docs/extensions/develop/migrate/improve-security): restrições de código remoto |
| EXT05 | [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab): acesso temporário por invocação |
| EXT06 | [Identity](https://developer.chrome.com/docs/extensions/reference/api/identity), [Storage](https://developer.chrome.com/docs/extensions/reference/api/storage): auth browser e armazenamento |
| FG01 | [Bridge](https://github.com/gethopp/figma-mcp-bridge), [package fixado](https://github.com/gethopp/figma-mcp-bridge/blob/17c62e44236aed32e1f180f35549287a7b17f253/server/package.json), [MIT](https://github.com/gethopp/figma-mcp-bridge/blob/17c62e44236aed32e1f180f35549287a7b17f253/LICENSE.md): arquitetura/dependências/licença |
| FG02 | [Figma Plugin API](https://developers.figma.com/docs/plugins/), [manifest](https://developers.figma.com/docs/plugins/manifest/), [variables](https://developers.figma.com/docs/plugins/api/figma-variables/), [export](https://developers.figma.com/docs/plugins/api/properties/nodes-exportasync/), [fontes](https://developers.figma.com/docs/plugins/api/properties/figma-loadfontasync/): extração e limites |
| APP01 | [React](https://react.dev/learn), [TypeScript](https://www.typescriptlang.org/docs/handbook/intro.html), [Node LTS](https://nodejs.org/en/about/previous-releases): base da stack |
| APP02 | [Next auth](https://nextjs.org/docs/app/guides/authentication), [data security](https://nextjs.org/docs/app/guides/data-security), [self-hosting](https://nextjs.org/docs/app/guides/self-hosting): servidor, acesso e VPS |
| APP03 | [Tailwind](https://tailwindcss.com/docs/installation/using-vite), [shadcn dark mode](https://ui.shadcn.com/docs/dark-mode/next): UI/tokens/temas |
| APP04 | [Drizzle overview](https://orm.drizzle.team/docs/overview), [migrações](https://orm.drizzle.team/docs/migrations), [transações](https://orm.drizzle.team/docs/transactions), [Zod](https://zod.dev/): dados e contratos |
| APP05 | [Better Auth Drizzle](https://better-auth.com/docs/adapters/drizzle): candidato de auth, sem fluxo extensão verificado |
| DB01 | [Postgres RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html), [backup](https://www.postgresql.org/docs/current/backup-dump.html): isolamento/busca/recuperação |
| DEV01 | [pnpm](https://pnpm.io/workspaces), [Turborepo](https://turborepo.dev/docs), [Vitest](https://vitest.dev/guide/), [Playwright](https://playwright.dev/docs/intro): workspace e verificação |
| OPS01 | [Compose](https://docs.docker.com/compose/), [volumes](https://docs.docker.com/engine/storage/volumes/), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https), [restic](https://restic.readthedocs.io/en/stable/040_backup.html), [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions): operação/custo |
| MOT01 | [GSAP docs](https://gsap.com/docs/v3/), [licença](https://gsap.com/community/standard-license/), [Motion React](https://motion.dev/docs/react): capacidades e restrições |
| FUT01 | [shadcn registry](https://ui.shadcn.com/docs/registry), [shadcn MCP](https://ui.shadcn.com/docs/mcp), [MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture): evolução futura, sem implementação |
| SEC01 | [OWASP upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm): qualidade/privacidade |
| AI01 | [OpenAI billing Plus/API](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus), [Claude créditos condicionais](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans): não presumir cobertura |
| LOCAL01 | package.json/dist e listener da instalação Bridge; ferramenta list_files; diretório sem Git; prints VPS fornecidos pelo responsável. Observações locais, não dados publicados em URL |

Licenças/requisitos/limites precisam ser reconferidos antes da implementação/distribuição correspondente. Não converter fonte consultada em teste realizado.
