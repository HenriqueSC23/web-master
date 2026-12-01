# WebMaster — modelo de dados preliminar

Data: 2026-12-01. Proposta conceitual para SaaS comercial em Postgres/Drizzle, **sem migrações ou banco implementado**. Requisitos em [SPEC](../SPEC.md); decisões em [DECISIONS](DECISIONS.md). A modelagem substitui a hipótese anterior de workspace único.

## 1. Princípios e tipos

Identidade de design, implementação e revisão são distintos. Biblioteca oficial, compartilhada do workspace e pessoal têm políticas diferentes. Arquivos pertencem a um escopo verificável, não a uma URL pública. Sites recebem cópias independentes; não são réplicas sincronizadas destas tabelas.

UUID para entidades de domínio, salvo IDs definidos pela biblioteca de auth. Datas em timestamptz/UTC; viewport em pixels CSS, arquivo raster em pixels físicos; tamanhos em bytes. JSONB apenas para manifests, tokens, snapshots e relatórios validados, com limites/schema. Não armazenar imagens/base64 ou todo payload como modelo relacional do catálogo.

```mermaid
erDiagram
    LIBRARIES ||--o{ COMPONENTS : possui
    COMPONENTS ||--o{ IMPLEMENTATIONS : oferece
    IMPLEMENTATIONS ||--o{ IMPLEMENTATION_REVISIONS : versiona
    IMPLEMENTATION_REVISIONS ||--o{ PREVIEW_ARTIFACTS : apresenta
    WORKSPACES ||--o{ PROJECTS : organiza
    PROJECTS ||--o| DESIGN_SYSTEMS : define
    DESIGN_SYSTEMS ||--o{ DESIGN_SYSTEM_REVISIONS : versiona
```

Diagrama resumido; autorização, assets e associações estão descritos abaixo. Não transformar cada entidade em serviço.

## 2. Identidade, workspaces e direitos

| Entidade lógica | Campos e restrições principais |
| --- | --- |
| Usuário/auth | ID, nome, e-mail verificado, status/datas; tabela de usuário, contas OAuth, sessões e verificações pertencem à biblioteca escolhida |
| `workspaces` | ID, nome/slug, status, owner administrativo e datas; unidade de equipe e futura cobrança, sem billing agora |
| `memberships` | Workspace, usuário, papel owner/admin/editor/viewer, status; unique workspace/usuário |
| `platform_roles` | Usuário e papel administrativo global; concessão/revogação auditadas, sem acesso privado automático |
| `access_entitlements` | Workspace, capacidade concedida, início/expiração/revogação, origem administrativa e autor; permitir acesso oficial sem criar catálogo complexo de planos |
| `extension_devices` | Usuário, rótulo/instância, associação à sessão gerida por auth, último uso/revogação; não desenhar tokens caseiros |

“Conta” é identidade autenticada; workspace agrupa equipe/projetos. Não criar entidade redundante de billing account antes de necessidade. Provider accounts não são contas de cliente WordPress.

Proposta inicial de acesso comercial por convites é opção operacional pendente, não restrição arquitetural a uma agência. Revogar associação/entitlement/sessão deve ser efetivo nas próximas chamadas; não confiar só em claim antiga. O último owner ativo não é removido sem substituição.

Escolha de auth e protocolo da extensão determina tabelas concretas de sessão/token/consentimento; a biblioteca controla sua segurança. Não persistir chave de IA nem senha WordPress nessas entidades.

## 3. Bibliotecas e catálogo

| Entidade | Campos e restrições principais |
| --- | --- |
| `libraries` | ID, kind official/workspace/personal, workspace opcional, owner_user opcional, nome/status/datas; official sem workspace/titular, workspace com workspace e sem titular, personal com ambos |
| `categories` | ID, slug, nome, ordem, status; catálogo global de categorias aprovado e mantido administrativamente |
| `components` | ID, library_id, slug/título/descrição, tipo, status draft/published/archived, metadata_revision, procedência/direitos, autores/datas; unique biblioteca/slug |
| `component_categories` | Componente, categoria, principal; unique par e no máximo uma principal |
| `source_snapshots` | Biblioteca, origem figma/elementor/manual, metadados privados, raw_asset opcional, versões de extração/conversão, data e diagnóstico validado |
| `implementations` | ID, biblioteca/componente, tecnologia, família atomic/hybrid/traditional etc., perfil original/generic, revisão ativa opcional, datas; unique componente/tecnologia/família/perfil |
| `implementation_revisions` | ID, biblioteca/implementação, sequência interna, status draft/published/withdrawn, estado de validação, payload_asset, source_snapshot, manifesto/requisitos/evidências, changelog, autoria/publicação/retirada |
| `preview_artifacts` | Revisão, biblioteca, tipo screenshot/html_approx/elementor_snapshot/elementor_live, artefato ou recurso de render controlado, viewport/escala, ambiente/data e resultado de validação |

Proposta: uma biblioteca oficial; uma pessoal por usuário/workspace e uma compartilhada por workspace, com uniques apropriadas. É suficiente para o MVP, sem painel de bibliotecas arbitrárias ou marketplace.

Tipos de componente cobrem peças, seções, templates de página/site e recursos básicos. Tecnologia vem da implementação, não de tag livre. Categories são globais; sua existência não revela que um workspace possui conteúdo. Contagens e resultados sempre filtram por acesso.

Origem pode existir antes da implementação: importar um design Figma gera rascunho/snapshot sem fingir payload Elementor pronto. Referência a fonte/cliente é privada e só entra no DTO necessário. Condições de uso/redistribuição devem acompanhar revisão publicável, não apenas o cadastro editável.

Revisão ativa é ponteiro explícito por implementação, com FK composta garantindo que pertence à mesma implementação. Usuário comum não escolhe sequência. Selecionar implementação prioriza Atomic compatível; fallback exige requisitos e razão, sem esconder dependência Pro.

Perfil project é resultado de adaptação na inserção com tokens do projeto, não mutação da implementação oficial. Se usuário capturar resultado, cria novo componente pessoal e snapshot de origem; vínculo não ativa sincronização com o original.

## 4. Revisões, publicação e restauração

- Sequência inteira monotônica por implementação, unique implementação/sequência; alocar com lock/transação, sem MAX+1 desprotegido.
- Estados de revisão: draft, published e withdrawn; validação pending/valid/rejected é independente. Componentes sem implementação elegível continuam rascunho.
- Arquivos finalizados são imutáveis. Metadata/changelog/manifests/previews podem ser completados em draft; publicação congela o snapshot.
- Publicar verifica direitos, categoria, payload/artefatos válidos e evidência exigida; ativa revisão e estado do componente em transação, com auditoria.
- Atualizar cria outra revisão; não modifica arquivos de revisões publicadas nem sites que já receberam cópia.
- Retirar revisão ativa exige selecionar revisão publicada compatível anterior ou limpar o ponteiro; sem implementação elegível, componente deixa a descoberta. Tudo ocorre atomicamente.
- Restauração administrativa cria revisão nova a partir do snapshot anterior, com autoria/motivo; não reescreve passado nem faz rollback remoto em sites.
- metadata_revision oferece concorrência otimista para metadados; conflito preserva texto do formulário.
- Não duplicar is_latest em várias linhas nem criar versão global que force React/Figma/Elementor a avançar juntos.

## 5. Manifesto neutro e pacotes

O manifesto possui versão própria e schemas derivados dos contratos de runtime. Não é linguagem universal de interface.

| Campo conceitual | Finalidade |
| --- | --- |
| Identidade/referências | Component ID, implementação e origem autorizada, sem segredo |
| Versões | Pacote/manifesto, sequência interna, schema do payload e ambiente de origem separados |
| Formato/família/perfil | Elementor Atomic/híbrido/tradicional, original/genérico e requisitos |
| Dependências | Elementos, Pro/addons, fontes, mídia, scripts e globals; detectado vs declarado |
| Assets | Caminhos relativos/checksums, tipo, origem/licença e papel; não URLs privadas finais |
| Tokens | IDs semânticos/vínculos e variantes suportadas; nenhum valor arbitrário executável |
| Evidências | Ambientes exatos, screenshots, preview tipo/viewport, revisão responsiva e limitações |
| Templates de site | Entradas de páginas/payloads e instruções; não backup integral do WordPress |
| Conversão | Versão de regra/extrator, fonte, nós sem mapeamento e adaptações aceitas |

Dependências podem começar em JSONB estruturado em vez de um grafo relacional de pacotes. Validar tipo/tamanho, aliases/ciclos de tokens e URLs. “Homologado” vem de evidência aprovada e não de JSON enviado pelo usuário.

## 6. Arquivos, propriedade e upload

| Entidade | Campos e restrições principais |
| --- | --- |
| `assets` | ID, library_id **ou** workspace_id, tipo/purpose, state staging/ready/rejected, provider local, chave aleatória, nome original, MIME verificado, bytes/checksum, dimensões, licença/procedência, autores/datas |
| `upload_sessions` | Titular e escopo de destino, finalidade, staging/final asset, limites, chave de idempotência, pending/validating/complete/rejected/expired, expiração e erro resumido |

Asset de componente/snapshot/preview pertence à mesma biblioteca; asset de projeto/cliente pertence ao workspace. CHECK exige exatamente um desses proprietários. A biblioteca pessoal determina seu titular; não basta um workspace correto para autorizar acesso a arquivo pessoal.

Usar FKs compostas biblioteca/ID para implementação, revisão, payload e previews; workspace/ID para projeto/cliente/design system/logo. Reutilizar um arquivo de outro escopo exige cópia/importação explícita autorizada, preservando direitos. Oficial e privado não compartilham arquivo mutável ou caminho previsível.

Fluxo: upload em staging → verificação de bytes/schema/licença e sanitização → arquivo final novo com bytes efetivamente validados → transação que vincula asset/revisão e conclui sessão. No filesystem, cópia/leitura de staging mutável após a validação não pode trocar o conteúdo final. Falha entre arquivo e banco pode deixar órfão, nunca publicação de revisão sem arquivo.

Finalização é idempotente pelo upload/escopo/finalidade; chave repetida com corpo diferente retorna conflito. Arquivos rejeitados não são executados ou servidos como preview. URLs temporárias são geradas na leitura com permissão e expiração, não persistidas como propriedade de asset.

Cleanup considera todas as referências (revisões históricas, previews, snapshots, projetos, tokens e backups), não só a revisão ativa. Proposta: expirar staging em 24 h e só excluir órfãos finais após sete dias/janela de backup; política em [INFRASTRUCTURE](INFRASTRUCTURE.md). Não usar contador ingênuo como única prova de ausência de referência.

## 7. Clientes, projetos e design systems

| Entidade | Campos e restrições principais |
| --- | --- |
| `clients` | Workspace, nome, contatos/endereço/redes e informações institucionais/comerciais estruturadas, logo opcional e status |
| `projects` | Workspace, cliente opcional, nome, domínio e informações do projeto; referências garantem mesmo workspace |
| `design_systems` | Workspace/projeto, nome e revisão ativa; inicialmente um por projeto |
| `design_system_revisions` | Design system, sequência, tokens validados, assets de fonte/logo, notas e autoria; snapshots imutáveis ao ativar |
| `project_sites` | Workspace/projeto, origem canônica, ambiente, vínculo aprovado e capacidades detectadas; sem cookies/senhas |
| `site_design_mappings` | Site, revisão de design system, mapa de IDs/classes/variáveis do destino, data e validade da verificação |

Tipos de tokens: cores, famílias/pesos/escala tipográfica, espaçamentos, radius, sombras e estilos de botão. Usar IDs estáveis por token e JSONB tipado, sem exigir padrão universal completo agora. Fonte tem metadado e eventual arquivo autorizado; família textual não dá direito de redistribuição.

Mapa registrado não garante que o usuário não apagou um global depois. Revalidar IDs/valores no destino antes de reutilizar. Mudar token na plataforma não atualiza automaticamente site; nova aplicação é ação explícita com plano e confirmação de sobrescrita.

Dados de contato/projeto são privados do workspace. Não embutir endereço/WhatsApp/textos no frontend de todo componente sem escolha explícita. Nenhuma tabela central precisa armazenar credencial administrativa WordPress para cumprir esses fluxos.

## 8. Favoritos, coleções e recursos complementares

| Entidade | Regra |
| --- | --- |
| `favorites` | Workspace, usuário e componente; unique tripla; validação de acesso ao item em cada leitura |
| `collections` | Workspace, titular, nome, ordem e datas; pessoal no MVP |
| `collection_items` | Coleção, componente e posição; unique coleção/componente; item pode ser oficial ou privado autorizado |
| Snippets/animações/assets do catálogo | Reutilizam identidade/categoria/revisões/manifests; campos especializados validados no payload, sem executor genérico |

Uma coleção pode referenciar biblioteca oficial (sem workspace) ou conteúdo do próprio contexto permitido; uma FK ingênua exigindo workspace idêntico impediria o caso oficial. FK garante existência, e serviço/RLS verificam visibilidade/titularidade em cada leitura. Perda de direito oculta item sem vazar seu conteúdo.

Recursos de código preservam linguagem, instruções, dependências e local de aplicação; nunca processar PHP/JS como job do servidor ou da extensão. Aplicação futura de código é operação distinta e autorizada.

## 9. Segurança, índices e auditoria

`audit_events`: ator de sessão/usuário, workspace/biblioteca quando aplicável, ação, recurso/ID, request ID, metadados mínimos e data. Append-only para aplicação; leituras respeitam escopo. Eventos: acesso administrativo, papéis/entitlements, sessão de extensão, upload/captura, publicação/retirada/restore e adaptação confirmada. Não registrar segredo, payload completo, dados comerciais ou URL temporária.

Backend valida associação, titular, biblioteca e entitlement; RLS é recomendação adicional para o SaaS, com papel runtime sem BYPASSRLS/posse e contexto autenticado por transação. Separar migração/admin; testar contexto de pool e limpeza entre requisições. RLS não protege contra uma aplicação que atribui contexto arbitrário de um header não validado. [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

Índices iniciais: biblioteca/status/categoria para catálogo; FKs de joins; unique biblioteca/slug; implementação/sequência e ponteiro ativo; favorites por titular; coleções/itens; project/workspace; upload status/expiração; auditoria por escopo/data. Não indexar todo JSONB por padrão.

Busca inicial parametrizada com normalização de acentos/caixa em título/descrição/categorias e paginação estável. Medir 1.000 itens antes de exigir pg_trgm ou motor externo. Quotas/limites por workspace e pessoa são política de serviço, com consumo derivado/contabilizado com consistência; não introduzir billing para contar bytes.

Privacidade exige política de retenção e exclusão/exportação: desativar acesso não equivale a apagar dados; histórico privado/backup deve seguir o ciclo aprovado. Autoria pode usar identificador mínimo em tombstone sem manter PII desnecessária. Reuso/publicação oficial não ocorre automaticamente como forma de preservar um dado que o usuário pediu para remover.

## 10. Invariantes para validar nas fases futuras

1. Dois workspaces e duas bibliotecas pessoais não leem nem associam arquivos um do outro; administrador oficial não obtém acesso privado implícito.
2. Publicar sem direito, asset ready, categoria ou evidência falha sem ativação parcial.
3. Upload repetido não cria duas revisões; publicação concorrente não escolhe ponteiro incorreto.
4. Trocar arquivo de staging não altera bytes finais validados; restore cria revisão nova.
5. Revogar sessão/entitlement bloqueia nova distribuição, sem afetar site com cópia local já instalada.
6. Coleção/favorito não vaza título/preview de item inacessível.
7. Mapas de globals são revalidados e não sobrescrevem estilos preexistentes silenciosamente.
8. Pacote Figma incompleto vira rascunho/diagnóstico, não implementação homologada fictícia.
9. Backup/restore recupera DB e arquivos/checksums; cleanup nunca apaga asset histórico referenciado.
10. Captura pessoal não concede publicação oficial nem transfere dados à IA por consequência.

Planos/pagamentos, marketplace, embeddings, Builder e chaves BYOK comerciais não ganham tabelas implementadas agora. Entitlements, ownership e revisões permitem acrescentar monetização posteriormente sem enfraquecer isolamento.
