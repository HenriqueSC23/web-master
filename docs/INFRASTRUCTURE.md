# WebMaster — infraestrutura e orçamento

Data: 2026-12-01. Proposta de operação na VPS existente, sem contratação, acesso SSH, configuração ou deploy na F0. Fontes de dados: prints fornecidos pelo responsável e documentações primárias abaixo.

## 1. Capacidade observada nos prints

| Item | Evidência fornecida |
| --- | --- |
| Provedor/plano | Hostinger KVM 1 |
| CPU/RAM | 1 núcleo/vCPU informado no painel; 4 GB de RAM |
| Disco | 50 GB totais; painel mostra cerca de 5 GB usados, aproximadamente 45 GB livres naquele instante |
| Sistema | Ubuntu 24.04 LTS |
| Região | Brasil, Campinas |
| Tráfego | Franquia informada de 4 TB; consumo baixo no instante do print |
| Utilização | CPU cerca de 1%, memória 14%, disco 9–10%; observação instantânea, não benchmark |
| Backup | Programação semanal; painel indica dois snapshots/backups, sem comprovar cobertura/retenção externa |
| Validade mostrada | 2027-11-01; preço de renovação não informado |
| Oferta não contratada | Print anuncia upgrade de backup diário por R$ 16,99/mês; valor do print, não cotação atual ou recomendação de compra |

Endereço IP, hostname e usuário SSH vistos nos prints não são necessários à documentação pública e não foram replicados aqui. Os prints não autorizam login root, mudança de firewall, reinicialização ou contratação.

**Informações ainda necessárias:** containers/processos/serviços existentes, uso real de disco por volume/log/backup, Docker/proxy já configurados, limites de I/O, política do provedor, DNS/domínio escolhido, destino externo de backup e responsável por operação. Não presumir uma VPS vazia porque o consumo está baixo.

## 2. Conclusão de dimensionamento

**Recomendação:** usar a VPS como candidata a piloto pequeno, com aplicação, banco e arquivos privados. Um vCPU é o limite mais evidente para builds, processamento de imagens e renderização concorrente. Quatro GB não comprovam capacidade comercial ou execução simultânea de Next, Postgres, WordPress/MariaDB e navegadores.

Build no computador/CI; runtime somente na VPS. Não hospedar runner GitHub irrestrito, Figma Bridge, browser Playwright ou job de conversão pesada permanentemente no mesmo host. PoC e renderizações de curadoria começam locais.

Orçamento de memória para planejar, **não consumo medido nem configuração final**:

| Responsabilidade | Reserva inicial para experimentar |
| --- | --- |
| App Node em uma réplica | Aproximadamente 768–1.024 MiB, com limite/concorrência e observação |
| PostgreSQL | Aproximadamente 512–768 MiB, pool pequeno e ajustes conservadores |
| Reverse proxy | Até cerca de 128 MiB como orçamento inicial |
| SO/Docker/cache e margem | Preservar aproximadamente 1 GiB ou mais para o host e picos |

Essas faixas se sobrepõem a caches/memória compartilhada e não são soma garantida de RSS; confirmar bytes reais disponíveis e medir. O piloto só avança após teste de carga/restore e ausência de OOM. Espaço em disco também precisa reservar imagens de deploy, banco, WAL, staging, mídia, logs e backups temporários.

Proposta: alerta com disco acima de 70%, ação antes de 80%, retenção de imagens/logs e margem livre mínima operacional definida após inventário. Quotas de upload/armazenamento evitam um usuário consumir todo o host. Não afirmar que os 45 GB aproximados estão todos disponíveis ao acervo.

## 3. Topologia proposta

```text
Internet HTTPS
    → reverse proxy (Caddy recomendado, ou Nginx existente)
        → app Next/Node (rede interna Compose)
            → PostgreSQL (rede interna, sem 5432 pública)
            → volume privado de arquivos
Preview em origem isolada; runtime/generação decidido após PoC
Backups cifrados → destino fora da VPS
```

Reusar proxy existente se estiver adequado; não instalar um segundo por preferência. Caddy é candidato por configuração simples/HTTPS automático, não ferramenta já instalada. Verificar DNS, portas, limites de body, timeouts e headers antes do deploy. [Next self-hosting](https://nextjs.org/docs/app/guides/self-hosting), [Docker volumes](https://docs.docker.com/engine/storage/volumes/), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https).

Aplicação e banco têm usuários/segredos distintos, containers sem privilégios desnecessários e volumes persistentes fora das camadas efêmeras. Secret de sessão, chave de cifragem e credenciais não vão ao Git, imagem, frontend ou configuração de extensão. Expor somente HTTP/HTTPS e SSH restrito conforme política aprovada; banco/arquivos não ficam em diretório público.

## 4. Armazenamento: escolha simples primeiro

| Opção | Avaliação para este host |
| --- | --- |
| Volume local privado | Recomendação inicial: sem recorrência extra, simples e adequado a uma réplica; depende de quota/backup e falha junto da VPS |
| Serviço S3 no mesmo host | Não é backup externo; acrescenta operação/recursos. Sem benefício comprovado, não instalar |
| S3 externo/R2/outro | Pode facilitar escala/backup, mas limites/saída/operações/região/preços exigem avaliação e aprovação; não requisito do MVP |
| Franquia gratuita | Não contar como custo zero permanente sem verificar conta, limite, egress, suspensão e necessidade de cartão |

Arquivos são lidos por serviço autorizado, com links temporários próprios ou streaming controlado; não usar URL estática previsível como barreira de privacidade. O adapter deve permitir trocar filesystem por S3 depois, sem simular todas as APIs S3 agora.

Staging tem expiração; conteúdo final usa chave aleatória/imutável e checksum. Cleanup só remove órfãos sem referência e fora de janela de backup, com margem de segurança. Banco e volume não compartilham transação; [DATA_MODEL](DATA_MODEL.md) descreve recuperação.

## 5. Preview real e custo operacional

O MVP exige preview real interativo, portanto não eliminá-lo para caber na máquina. Há duas estratégias para validar na F1:

- Gerar, em laboratório local Elementor, artefato do frontend com assets/dependências incorporados e interações verificadas; servir em origem isolada como **snapshot interativo Elementor**, não render ao vivo. Só é aceitável onde conserva o comportamento suportado.
- Para componentes com backend/dados dinâmicos, manter ambiente Elementor dedicado e controlado. WordPress exige seu runtime/banco compatível além do Postgres do SaaS; recursos e segurança precisam ser medidos. Não iniciar esse conjunto automaticamente na VPS de 1 vCPU.

Se snapshot não reproduzir a interação e não houver runtime real disponível, requisito permanece bloqueado; screenshot/HTML aproximado não fecha o MVP. Avaliar perfil de renderização sob demanda, concorrência um e desligamento após uso, ou infraestrutura já existente autorizada. Serviço pago adicional não está aprovado.

Previews privados não usam cookies administrativos nem URLs permanentes públicas. Origem separada, sandbox/CSP, limites e autorização de acesso são parte da arquitetura; scripts do preview nunca se tornam lógica remota da extensão.

## 6. Backups fora da VPS e restauração

Backup semanal do painel não prova RPO diário, cópia sob controle independente, cobertura dos volumes ou recuperação após perda da conta/provedor. Volume no mesmo disco e snapshot na mesma máquina não atendem à falha total do host.

**Proposta:** dump diário Postgres + manifesto de assets imutáveis + configuração operacional necessária, cifrados e copiados para destino existente fora da VPS (outro servidor, NAS ou computador controlado). Idealmente manter também cópia offline/independente. Sem destino selecionado e agenda comprovada, backup externo continua pendente; não prometer RPO.

- Banco: dump consistente com ferramenta Postgres compatível; exportar roles/configurações necessárias de modo protegido, sem copiar diretório de dados ativo como se fosse dump seguro.
- Arquivos: durante snapshot lógico, suspender publicação/garbage collection o tempo de estabelecer dump e manifesto coerentes; depois copiar bytes imutáveis referenciados. Não permitir cleanup durante backup/restore.
- Cifra/chaves: segredo de backup separado do repositório e guardado fora da VPS; um backup sem chave recuperável é inutilizável.
- Retenção proposta: sete diários e quatro semanais, com prune/limites conforme disco/destino; não guardar várias cópias completas locais indefinidamente.
- Verificação: checagem de integridade e restauração em outra máquina antes do piloto; ensaio periódico e após mudança importante. Conferir banco, checksums, permissões, login, previews e download.
- Metas propostas: RPO ≤ 24 h e RTO ≤ um dia útil, condicionadas ao destino, automação e ensaio. Laptop offline ou só backup semanal não cumprem automaticamente essa meta.

Ferramentas candidatas: pg_dump/pg_restore e restic para repositório cifrado. Sem instalação nesta fase. [PostgreSQL SQL dump](https://www.postgresql.org/docs/current/backup-dump.html), [restic backup](https://restic.readthedocs.io/en/stable/040_backup.html).

## 7. Deploy, CI e monitoramento

Proposta de F2: Git/remote definidos pelo responsável; GitHub Actions para lint/tipos/Vitest e builds reprodutíveis, E2E quando houver laboratório. Gerar artefato/imagem fora da VPS, instalar versão identificada, executar migrations revisadas, healthcheck e rollback de aplicativo. Migrações destrutivas não são revertidas por trocar imagem: planejar backup e compatibilidade.

Deploy inicial manual/revisável, com usuário operacional restrito e segredos da infraestrutura protegidos. PR externo não recebe segredo de produção. Não publicar extensão em lojas nem ativar deploy contínuo em cliente por inferência.

GitHub Actions e armazenamento de artefatos têm franquias/regras dependentes da conta; não presumir minutos ilimitados gratuitos. Confirmar limites e bloqueio de gastos, limitar retenção/cache, evitar runner pesado na VPS. [Billing oficial](https://docs.github.com/en/billing/concepts/product-billing/github-actions).

Logs estruturados com request ID, rotação e tamanho limitado; sem tokens, payloads completos, URLs temporárias ou dados de cliente. Acompanhar CPU/RAM/disco, OOM/restarts, latência/erros, banco/conexões, expiração de certificados e execução/idade do último backup. Monitoramento simples existente é suficiente; não exigir SaaS pago.

## 8. Custos e limites

| Item | Estimativa/condição inicial |
| --- | --- |
| VPS/domínio existentes | Custo já assumido pelo responsável, valor mensal equivalente/renovação desconhecidos |
| Next, Postgres, Compose e armazenamento local | Objetivo de R$ 0 adicionais em serviços recorrentes; consomem capacidade já contratada |
| Build local | R$ 0 de novo serviço; usa computador existente, sem promessa de ausência de custo operacional |
| GitHub Actions | R$ 0 incremental apenas dentro da franquia confirmada e com gastos controlados |
| Backup externo existente | Pode evitar novo contrato; capacidade/disponibilidade/custo real ainda precisam de confirmação |
| Upgrade diário do painel | Oferta de R$ 16,99/mês vista no print; não selecionada nem necessária por padrão |
| IA API/OpenAI/Anthropic | Consumo não incluído no orçamento por presunção; sem novas chamadas nesta fase; BYOK ainda depende de aprovação |
| Lojas de extensão | Chrome Web Store documenta taxa única de registro; valor/tributos e eventual conta já existente precisam ser confirmados antes de pagar. PoC unpacked não exige publicação |
| Email transacional e crescimento | Franquias/requisitos e eventuais taxas a verificar antes de recomendar serviço; não contratados ou presumidos gratuitos |

O alvo inicial é **não criar recorrência adicional**. Não é possível afirmar que o custo total fica abaixo de R$ 50 sem saber como VPS/domínio/renovações entram no limite. Não oferecer plano gratuito externo como solução garantida sem verificar suas condições. Fonte da exigência de registro: [Chrome Web Store](https://developer.chrome.com/docs/webstore/register); [políticas oficiais](https://developer.chrome.com/docs/webstore/program-policies/policies) também devem orientar consentimento e declarações de dados antes da distribuição.

## 9. Gate antes de operar

Inventariar serviços/volumes; confirmar domínio/proxy/HTTPS e segredos; escolher backup externo; aprovar auth e quotas; testar isolamento, carga, uploads e restore; decidir preview real; registrar responsabilidades e limitações. Não requer upgrade de plano antecipado, mas também não pressupõe que a máquina atual comportará todo o SaaS comercial.
