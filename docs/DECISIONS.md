# WebMaster — decisões e aprovações

Data: 2026-12-01. Fonte de verdade para distinguir decisões do responsável, recomendações técnicas e questões abertas. O novo briefing substitui o anterior; a aprovação do produto não comprova viabilidade de uma API nem autoriza começar outra fase.

## Decisões aprovadas pelo responsável

| ID | Decisão | Consequência |
| --- | --- | --- |
| A01 | Nome WebMaster e produto SaaS comercial | Modelar usuários/workspaces/direitos desde o início, sem billing complexo prematuro |
| A02 | WordPress/Elementor como primeiro alvo; Free e Pro | Requisitos por capacidade e Pro visível; não presumir recursos em todas as instalações |
| A03 | Extensão Chrome/Edge/Chromium como integração principal | Plugin WordPress não é requisito obrigatório; Firefox/Safari ficam fora do MVP |
| A04 | Interface injetada dentro do editor | Painel isolado e adaptável; sidebar nativa Chrome não é a interface principal |
| A05 | Prioridade absoluta Atomic V4 | Fallback tradicional nativo só por necessidade, com dependência Pro indicada |
| A06 | Plataforma central e acervo na nuvem | VPS pode hospedar nuvem própria com arquivos privados; S3 pago não é exigência |
| A07 | Acervo inicial Figma e reaproveitamento do Figma MCP Bridge | Fluxo assistido viável faz parte do MVP; não criar outro servidor Figma |
| A08 | Categorias como organização principal | A lista de 23 categorias está na SPEC; tags são complemento |
| A09 | Clientes/projetos e design system individual | Oferecer original, genérico disponível e adaptação ao projeto; confirmar sobrescrita global |
| A10 | IA inicialmente apenas OpenAI/Anthropic | Outros provedores não entram; custos, consentimento e BYOK exigem avaliação |
| A11 | Light/dark/sistema | Preferência consistente na web e painel; identidade definitiva ainda não aprovada |
| A12 | Aprovação ao final de cada módulo/fase | Preparação e F1 autorizadas pelo plano de execução; demais gates permanecem |
| A13 | Sites independentes após inserção | Elementos, mídias, estilos e dependências locais; cancelamento não quebra uso anterior |
| A14 | Cópias editáveis e atualizações sem propagação retroativa | Revisões internas para manutenção; sem sincronização automática com sites |
| A15 | MVP inclui web, extensão, Figma assistido e recursos básicos | Não reduzir a upload/download manual de JSON ou screenshots |
| A16 | Monólito modular e expansão incremental | Nomes de módulos não viram microsserviços |
| A17 | VPS/domínio existentes; evitar recorrência e teto informado R$ 50/mês | Não contratar serviço adicional nem presumir custo total/renovação |
| A18 | Segurança, LGPD, permissões mínimas e ausência de código remoto arbitrário | Autorização backend e fronteiras da extensão verificáveis |
| A19 | Originais Figma e sites de clientes só mudam com autorização | Diagnóstico sugere correções; PoC usa laboratório e frame autorizado |
| A20 | Marketplace, billing completo, registry/MCP próprios e conversões universais adiados | Registrar roadmap, sem dependências ou scaffolds agora |

A13 trata dependências do WebMaster; WordPress/Elementor e recursos de terceiros necessários continuam sujeitos às suas próprias condições. Não prometer eliminar licenças Pro ou obrigações de fornecedores.

## Recomendações técnicas ainda propostas

| ID | Proposta concreta | Quando decidir |
| --- | --- | --- |
| P01 | Next/React/TS + WXT/MV3 + Postgres/Drizzle/Zod; pnpm; Vitest/Playwright; sem Turborepo inicial | Aprovar direção ao fechar F0; versões na fase correspondente |
| P02 | Biblioteca de auth mantida, candidata Better Auth; autorização de extensão pública com PKCE/sessões revogáveis; piloto comercial controlado por convites | Antes da F2, após verificar suporte real dos fluxos e escolher provedor |
| P03 | Preview em origem isolada, real ao vivo ou snapshot interativo produzido pelo Elementor e homologado | Experimento F1 e decisão antes da F3; imagem/HTML aproximado não satisfaz o requisito |
| P04 | Tokens versionados por projeto, namespaces e mapa por site; sem sobrescrita global silenciosa | Validar capacidade no experimento; confirmar política antes da F4 |
| P05 | RBAC no serviço + RLS no banco, com runtime sem bypass e testes multiworkspace | Fundação F2; custo de implementação justificado pelo SaaS |
| P06 | Arquivos em volume privado na VPS, limites de pacote/upload, quotas e métricas da SPEC; builds externos | Confirmar com fixtures e inventário da VPS antes de deploy |
| P07 | Backup diário cifrado fora da VPS e ensaio de restauração; nenhum serviço novo contratado | Escolher destino externo existente antes de produção |
| P08 | BYOK opcional no futuro, exclusivamente no servidor, com consumo/limites e consentimento | Aprovação específica antes de implementar IA comercial |
| P09 | GSAP só em presets necessários e após avaliação da licença para o modo de distribuição | Antes de incorporar/distribuir biblioteca de animações |
| P10 | Navegação/fluxos e diretrizes preliminares de DESIGN_GUIDELINES, sem marca/paleta definitiva | Antes da interface completa; PoC pode usar UI neutra funcional |
| P11 | PoC local descrita em PROOF_OF_CONCEPT, sem auth/banco/comercial | Aprovada pelo responsável com a instrução de implementar o plano |

O responsável também aprovou: coordenação neste chat; três frentes isoladas (duas implementam e uma revisa); worktrees/branches próprios; Google com convites na F2; Docker local com Free + PRO Elements no laboratório inicial e Pro oficial posteriormente; continuidade por Claude Code com assinatura existente quando a janela de cinco horas do Codex ficar abaixo de 50% restante. A janela semanal não aciona esse limiar. Fonte operacional: [plano de execução](DEVELOPMENT_PLAN.md).

Não é necessário implementar login, billing ou futura IA para executar a PoC sem backend. Demais gates de aprovação permanecem.

## Fatos locais e informações ainda necessárias — atualização F1 em 2026-12-02

- Bridge instalado 0.0.22, sem atualização/fork. Ajuste local reversível e helper restringiram o listener a 127.0.0.1 antes da extração; conferir bind real em cada nova sessão. [Registro](FIGMA_HERO_TEST.md).
- A consulta inicial vazia foi superada: arquivo conectado e hero 281:79 do frame 281:78 fornecido pelo responsável foram lidos pelo Bridge, sem modificar original.
- Listener do experimento confirmado em loopback; isso não autentica clientes locais nem comprova segurança de toda a instalação. Não houve exposição pública/túnel/firewall novo.
- VPS fornecida por prints: 1 vCPU, 4 GB RAM, 50 GB disco, Ubuntu 24.04 LTS, Campinas, backup semanal. Serviços concorrentes, Docker/proxy existentes, destino de backup externo e custo de renovação não foram verificados.
- Laboratórios locais Free e Free + PRO Elements 4.4.2 registrados em [POC_LAB](POC_LAB.md). Pro oficial continua pendente. Segredos ficam fora do Git; não solicitar senhas em documentos.
- Definir direitos de uso/redistribuição do primeiro acervo, domínio/subdomínios e responsável operacional antes de publicar conteúdo real.

## Propostas anteriores superadas

O registro D01–D10 do primeiro planejamento não é mais a lista de decisões vigente. Foram superados: produto restrito à agência/workspace único; plugin WordPress principal; clássico antes de Atomic; Figma e coleções fora do MVP; previews exclusivamente por screenshot; plataforma antes da PoC; S3 como requisito inicial.

Princípios compatíveis foram preservados: identidade neutra, revisões independentes, segurança, editabilidade e evolução modular. Não manter dois documentos contraditórios como orientação ativa.

## Como registrar decisões futuras

Registrar data, decisão do responsável, contexto, alternativas, consequências e fase autorizada. Não atribuir aprovação à criação de documentação ou à ausência de resposta. Questões rotineiras e reversíveis de um módulo já autorizado podem ser resolvidas sem repetir autorização, preservando limites e decisões.

## Exceção de quota aprovada em 2026-12-01

O responsável solicitou continuar o próximo passo e autorizou usar o limite de cinco horas do GPT/Codex até 100% enquanto a janela de cinco horas do Claude estiver indisponível. Essa instrução posterior substitui temporariamente o limiar de 50%; mantém escopo F1, gates de aprovação e proibição de API paga/crédito extra/overage. A retomada começa pela validação do painel real.


## Aprovação da unidade F1 — classes e variáveis globais, 2026-12-04

Após a publicação dos testes de imagem/contêiner/falha HTTP, o responsável aprovou expressamente: “Sim, avançar com o Claude”, para iniciar classes e variáveis globais nos laboratórios, tratando conflitos e preservando os estilos existentes. A autorização cobre essa unidade da PoC local, com investigação das APIs reais, baseline/backup e recursos novos próprios antes de mutações. Não autoriza sobrescrever recursos preexistentes, F2/SaaS, fontes pagas no repositório, cliente ou deploy. O executor continua pela assinatura Claude existente, sem API paga/crédito extra/overage.
