# WebMaster — estado do projeto

Atualizado: 2026-12-01, America/Sao_Paulo. Fonte de verdade de progresso e evidências; decisões em [DECISIONS](DECISIONS.md), sequência em [ROADMAP](../ROADMAP.md).

## Estado atual

Fase autorizada: **preparação operacional e F1 — PoC local**, após aprovação do plano pelo responsável. A entrega documental F0 está concluída. Contratos, instruções de continuidade e preparação das frentes estão em implementação na branch integration/fase-1. Nenhuma integração Elementor/Figma real foi declarada validada.

O novo prompt substituiu o anterior: SaaS comercial, extensão principal, Atomic First, bibliotecas oficial/privadas, clientes/projetos/tokens, preview real, Figma assistido e recursos básicos no MVP. As antigas propostas contraditórias foram removidas dos documentos ativos.

## Inspeção e evidências realizadas

| Verificação | Resultado observado | O que não demonstra |
| --- | --- | --- |
| Inspeção inicial do diretório | Sete documentos do planejamento anterior, sem código ou dependências do produto; naquele momento Git informou não ser repositório | O versionamento foi autorizado posteriormente; CI e deploy continuam não implementados |
| Referências | Seis referências reconsultadas por conteúdo público/repositório oficial | Não houve login/compra/teste dos produtos ou auditoria visual completa |
| Elementor | Documentação Atomic/styles/design systems/clipboard/MCP e fonte selecionada lidas | Nenhum editor, import, imagem ou publicação testados |
| Figma Bridge instalado | Pacote e endpoint de saúde confirmam 0.0.22; ferramentas de leitura disponíveis | Plugin conectado e arquivo acessível ainda não verificados |
| Bridge list_files | Lista vazia na consulta | Não houve extração de frame ou asset real |
| Transporte local | Código de listener sem bind restrito; porta 1994 em endereço curinga observada | Exposição à internet não testada; nenhuma alteração de firewall/configuração feita |
| Upstream Bridge | Commit consultado e versão declarada 0.0.29, licença MIT | Não significa versão instalada nem compatibilidade do par plugin/servidor |
| VPS | Prints mostram KVM 1, 1 vCPU, 4 GB RAM, 50 GB, Ubuntu 24.04 LTS e backup semanal | Sem acesso SSH, inventário de serviços, benchmark ou restore |

Nenhum segredo de configuração foi copiado para os documentos. IP/hostname/root vistos no painel não foram necessários à proposta nem replicados nela.

## Entregáveis documentais

Atualizados: README.md, AGENTS.md, SPEC.md, ARCHITECTURE.md, ROADMAP.md, docs/RESEARCH.md e docs/DATA_MODEL.md.

Criados: docs/ELEMENTOR_INTEGRATION.md, docs/FIGMA_INTEGRATION.md, docs/PROOF_OF_CONCEPT.md, docs/INFRASTRUCTURE.md, docs/DESIGN_GUIDELINES.md, docs/DECISIONS.md e este docs/PROJECT_STATUS.md.

São **14 arquivos Markdown**, acompanhados de `.gitignore` e `.gitattributes` na etapa de versionamento. O índice e as responsabilidades estão no [README](../README.md). Não foram adicionados package.json, lockfile, extensão, backend, migração, configuração Docker ou workflow.

## Versionamento autorizado

Em 2026-12-01, o responsável autorizou organizar os commits e enviar o projeto ao [repositório GitHub](https://github.com/HenriqueSC23/web-master). Git foi inicializado na branch `main`, com `origin` apontando ao remoto informado, inicialmente vazio. Essa autorização cobre o versionamento e a publicação dos documentos, sem iniciar a F1.

Os commits são organizados por configuração, produto/arquitetura, pesquisa/integrações e fluxo de trabalho. `.gitignore` protege configuração privada, dados locais e arquivos gerados; `.gitattributes` padroniza arquivos de texto com LF. A evidência de commits e sincronização é o histórico Git e a comparação com a referência remota, sem registrar hashes autorreferentes neste arquivo.

## Verificação desta entrega

- Leitura e comparação de escopo com o novo briefing: realizada durante a revisão documental.
- Verificação automatizada: 14 arquivos Markdown esperados, acompanhados de dois arquivos de configuração Git, 55 links locais/âncoras válidos, encoding, fences e colunas de tabelas sem erros. Conferida presença dos 16 requisitos RF, 20 decisões aprovadas, 11 propostas e 19 casos planejados de PoC.
- Registrados 110 links externos de fontes/referências e do repositório; páginas técnicas foram consultadas na pesquisa. A checagem documental final não repetiu teste HTTP de todas as URLs externas.
- Na preparação dos commits, a busca por padrões comuns de credenciais não encontrou apontamentos; regras de ignore foram verificadas para configuração privada, dependências, builds e backups, preservando exemplos e fixtures versionáveis.
- Testes de aplicação/extensão, conversão, visual, responsivo, WordPress e backup: **não executados**; não há implementação nesta fase.
- Metas de desempenho, fidelidade e produtividade: propostas, sem resultado medido.

## Bloqueios e informações para a próxima fase

| Item | Efeito | Próxima ação |
| --- | --- | --- |
| Aprovação da PoC | Resolvido | Responsável solicitou implementar o plano; F1 está autorizada |
| Laboratórios WordPress | Impede integração real | Selecionar ambientes Free/Pro disponíveis, versões e permissões de edição/mídia |
| Arquivo/frame Figma | Impede experimento com acervo | Abrir Desktop/plugin, conectar e indicar frame próprio autorizado |
| Segurança do Bridge local | Pré-condição para dados privados | Restringir transporte e conferir compatibilidade sem expor MCP |
| Inventário da VPS | Impede confirmar dimensionamento/deploy | Listar serviços/volumes/proxy/Docker existentes em etapa autorizada |
| Backup externo | Impede prometer recuperação diária/produção | Escolher destino fora da VPS e ensaiar restore |
| Licenças do acervo | Impede publicação comercial de certos assets | Identificar direitos de designs, imagens, fontes e código |

Não chamar esses itens de falhas de uma PoC: ela ainda não foi iniciada. Informações de auth, domínio final e distribuição comercial podem ser resolvidas na fase correspondente, sem bloquear uma PoC local sem backend.

## Próxima ação autorizável

Executar a F1 conforme [plano aprovado](DEVELOPMENT_PLAN.md) e [PROOF_OF_CONCEPT](PROOF_OF_CONCEPT.md), com extensão local WXT, fixtures e um frame real, sem auth/banco comercial. Registrar casos passou/falhou/bloqueado, matriz exata e APIs internas encontradas. Ao terminar, apresentar relatório e aguardar aprovação para F2.

Não solicitar novamente decisões já aprovadas. Estado inicial desta execução: 60% restante na janela de cinco horas; Claude sem autenticação confirmada; Docker Desktop iniciado para preparar os laboratórios; Bridge sem arquivo conectado. Fallback Claude requer autenticação da assinatura, sem API paga alternativa.
