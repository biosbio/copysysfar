# Desenvolvimento local e migração para Supabase

## Estado atual

O frontend da raiz usa Supabase Auth e PostgreSQL. A stack Supabase local em Docker está ativa; migrations `20261209000000` a `20261209000022` estão aplicadas e `npm run db:lint` terminou sem erros. O staging cloud `Saasfarmabis` está criado na organização FARMABIS, região Paris (`eu-west-3`), ref `kvpahdmcpwzzigkuisgt`; as mesmas 23 migrations foram aplicadas e a função `invite-member` foi publicada. Auth aceita temporariamente redirects locais (`localhost:5173`); frontend público e SMTP personalizado ainda não existem. A pasta `farmabis/` é uma referência histórica e não faz parte do build da raiz.

O ambiente local é a referência para testar Auth, RLS, Storage e migrations. Não publicar nem partilhar as chaves de desenvolvimento apresentadas pelo comando `npx supabase status`; o frontend deve receber somente a Publishable key local ou de um ambiente correspondente.

Para manter os ambientes separados, `.env.local` usa o Supabase local em Docker e `.env.sasfarma.local` contém as variáveis do staging (arquivo ignorado pelo Git). Use `npm run dev -- --mode sasfarma` para abrir o app contra `Saasfarmabis`; o modo padrão continua local.

O estado e os passos restantes do staging estão em [replica/cloud-staging.md](replica/cloud-staging.md).

## Requisitos locais

- Docker Desktop ativo.
- Node/npm do projeto.
- CLI Supabase fixada no `package.json`.
- `.env.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`; o arquivo é ignorado pelo Git.

## Comandos

```powershell
npm install
npm run db:start
npx supabase status
npm run db:lint
npx supabase migration list --local
npm run db:reset
npm run db:stop
```

`db:start` inicia PostgreSQL, Auth, Kong, REST e Storage. Realtime, Imgproxy, Mailpit, Studio, Edge Runtime e outros serviços auxiliares são excluídos para reduzir o consumo. `db:reset` recria somente a base local e reaplica as migrations; nunca o execute contra produção. `db:lint` requer a stack ativa.

## Migrations e modelo

As migrations em `supabase/migrations/` são a fonte executável. `replica/schema.sql` é uma cópia de referência e deve ser mantida sincronizada quando o schema mudar. As migrations pressupõem a camada Supabase (`auth`, roles e Storage); não devem ser executadas diretamente numa base PostgreSQL vazia.

O estado local confirmado em 2026-12-09: migrations `20261209000000` a `20261209000022` aplicadas; lint de `extensions` e `public` sem erros. Isso confirma schema e estado local, mas não substitui testes de autorização para cada papel/tenant nem revisão de segurança.

## Antes de usar um projeto cloud

1. Staging criado como `Saasfarmabis`; ainda falta criar um projeto separado de produção antes do lançamento.
2. Definir região, responsáveis, faturação, domínio, URLs de Auth e política de segredos.
3. Aplicar migrations primeiro em staging e revisar grants, RLS, Storage e funções `SECURITY DEFINER`.
4. Automatizar testes positivos e negativos entre tenants para tabelas, RPCs, Storage, relatórios e exportação.
5. Validar o fluxo de venda idempotente e stock concorrente, incluindo o POS offline e conflitos em terminais reais.
6. Configurar SMTP de Auth com remetente verificado, testar convite com destinatário real, ativar backups e executar restauração antes de dados reais.
7. Usar no frontend apenas URL e Publishable key do ambiente correspondente. Secret/service_role somente em serviço confiável, nunca no browser.

## Funcionalidades já ligadas ao Supabase

- Auth, recuperação de palavra-passe, bootstrap de tenant/owner e loja principal.
- Lojas, convites/membros, branding, catálogo, imagens privadas, saldos, lotes e ajustes auditados.
- Venda online/offline por RPC transacional idempotente, fila IndexedDB e conflitos em revisão; sessões de caixa e estorno auditado.
- Compras e fornecedores, dashboard, relatórios de margem, CSV/impressão e exportação JSON auditada.

## Pendências relacionadas ao backend

- Revisão abrangente de RLS, autorização por papel/loja, Storage, RPCs e exportações.
- Edge Function `invite-member` publicada; `APP_URL` e `APP_ALLOWED_ORIGINS` estão temporariamente limitados a localhost para teste.
- Backups externos, retenção, restauração ensaiada, monitoramento e controlos de produção.
- Staging cloud e 23 migrations confirmados; falta validar políticas e fluxos com usuários reais nesse ambiente.
- SMTP externo de Auth, URL pública/redirects do app, convite por email real, backups cloud e ensaio de restauração continuam pendentes.

## Ativar os backups

O workflow `.github/workflows/database-backup.yml` executa diariamente às 03:17 UTC e também pode ser iniciado manualmente. Configure no GitHub Actions:

- Secrets: `FARMABIS_BACKUP_DATABASE_URL`, `FARMABIS_BACKUP_AGE_RECIPIENT`, `FARMABIS_STORAGE_S3_ENDPOINT`, `FARMABIS_STORAGE_ACCESS_KEY_ID`, `FARMABIS_STORAGE_SECRET_ACCESS_KEY`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.
- Variables: `FARMABIS_BACKUP_BUCKET`, `FARMABIS_BACKUP_REGION`; opcional `FARMABIS_BACKUP_PREFIX` (padrão `farmabis/database`).
- O bucket precisa aceitar uploads e exclusão de objetos antigos com o perfil AWS configurado. Os buckets Storage copiados são `product-images` e `tenant-branding`.
- A rotina conserva todos os backups com menos de 90 dias e, no mínimo, os três mais recentes. O payload é cifrado com `age` antes do upload.
- Um dump PostgreSQL custom foi restaurado numa base local temporária somente com `supabase_admin`; o usuário `postgres` falhou ao criar uma função `realtime` que define `log_min_messages`. O script de restore ainda não está validado contra Supabase cloud e a estratégia precisa ser ajustada ao papel permitido no serviço gerido. A cifra `age` + S3 e o restauro dos objetos binários Storage também não foram executados. Consulte a [documentação oficial de backups](https://supabase.com/docs/guides/platform/backups) e de [backup/restore entre projetos](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) antes de usar os scripts com dados reais.

Para convites cloud, `supabase/functions/invite-member` já está publicada em `Saasfarmabis`; `APP_URL` e `APP_ALLOWED_ORIGINS` estão temporariamente limitados ao localhost para teste. Antes de convidar alguém, configure SMTP de Auth e redirects permitidos no painel Supabase e atualize esses secrets para a URL real do app. `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são variáveis reservadas fornecidas pelo runtime; não as copie para o frontend. A inicialização local padrão exclui Edge Runtime e Mailpit. `npm run test:invite:local` prepara serviços locais isolados e valida TOTP AAL2, entrega/captura de email, confirmação do link, ativação de membership e auditoria; isso não valida o SMTP externo do staging.

Consulte [replica/backend.md](replica/backend.md), [SECURITY.md](SECURITY.md) e [replica/parity.md](replica/parity.md) para o estado funcional e os critérios de lançamento.
