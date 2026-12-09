# Desenvolvimento local e migração para Supabase

## Estado

O produto foi decidido para PostgreSQL + Supabase. O frontend raiz já usa Supabase Auth; o SDK, a configuração e a chave Admin locais do Firebase foram removidos da aplicação principal. A pasta `farmabis/` foi preservada como referência histórica e pode conter código Firebase, mas não faz parte do build raiz.

O esquema alvo está em `supabase/migrations/20261209000000_initial_saas.sql`; uma cópia legível está em `replica/schema.sql`. A migration é a fonte executável. Ela pressupõe o ambiente Supabase (schemas/roles `auth` e `authenticated`), então não deve ser executada diretamente numa base PostgreSQL vazia sem a camada Supabase.

## Requisitos locais

- Docker Desktop instalado e iniciado (daemon Linux disponível).
- Node/npm do projeto.
- CLI Supabase fixada no `package.json` para reprodutibilidade.
- O PostgreSQL instalado localmente pode servir para administração/inspeção; a stack Supabase local em Docker é a referência para Auth, RLS e compatibilidade de migrations.

## Comandos

```powershell
npm install
npm run db:start
npm run db:lint
npm run db:reset
npm run db:stop
```

O script `db:start` inicia apenas PostgreSQL, Auth, Kong e REST. Storage, Studio, Realtime, Mailpit, Analytics e serviços auxiliares ficam excluídos para reduzir o consumo. Quando for desenvolver uploads de logótipo/fotografia, iniciar Storage numa configuração separada ou remover `storage-api,imgproxy` da lista de exclusão.

`db:reset` recria a base **local** e reaplica todas as migrations; não executar contra produção. `db:lint` exige a stack local ativa. O comando `db:start` pode descarregar imagens Docker na primeira execução.

Neste ambiente, o CLI validou `supabase/config.toml`, mas a stack não iniciou porque o daemon Docker não estava disponível. O serviço PostgreSQL 19 aparece instalado no Windows, porém não respondeu em `localhost:5432`; por isso ainda não apliquei nem validei a migration contra um servidor. A configuração local Supabase usa PostgreSQL 17 para alinhar o ambiente containerizado do projeto; confirmar/alinhar a versão antes de escolher o banco cloud.

## Regras antes de apontar para um projeto cloud

1. Criar projeto Supabase de desenvolvimento separado da produção.
2. Aplicar migrations e revisar RLS, grants e funções `SECURITY DEFINER`.
3. Testar dois utilizadores de tenants diferentes contra cada tabela, RPC, Storage e exportação.
4. Implementar venda/stock por RPC transacional; as tabelas de venda e auditoria não concedem escrita direta ao browser no schema inicial.
5. Configurar backups/restauro e MFA administrativo.
6. Só então adicionar URL e chave Publishable via variáveis de ambiente do frontend. A Secret/service_role nunca vai para o browser.

## Migração do código React

O provider já usa Supabase Auth; o onboarding chama `bootstrap_tenant` para criar tenant/owner e carrega a associação. Adaptar cada consulta de negócio ao schema relacional. A aplicação deve permanecer funcional sem a chave `service_role`. Não atribuir papéis privilegiados diretamente no browser.

## Limitações ainda abertas

- O schema inicial é uma base de desenho e requer revisão quando a política final de papéis e venda offline for confirmada.
- RPC de venda idempotente, stock transacional, convites, regras Storage e fila IndexedDB ainda não existem.
- A migration não foi aplicada nem testada: Docker daemon estava parado e o PostgreSQL local não respondeu na porta padrão.
