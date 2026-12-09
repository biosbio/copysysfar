# Farmabis — SaaS de gestão para farmácias

Produto web multi-tenant para revenda a farmácias, com identidade visual configurável por cliente, operação em XOF e POS offline prioritário. A documentação consolidada está em [PROJECT_REQUIREMENTS.md](PROJECT_REQUIREMENTS.md), [SECURITY.md](SECURITY.md) e na pasta [replica](replica/recon.md).

## Executar

```bash
npm install
npm run dev
```

## Supabase local

1. Inicie o Docker Desktop.
2. Execute `npm run db:start` e depois `npx supabase status` para obter a URL e a chave pública local. O comando inicia Postgres, Auth, Kong, REST e Storage; os serviços restantes ficam excluídos para reduzir o uso de recursos.
3. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` com os valores locais do comando `npx supabase status`.
4. Reinicie o servidor Vite para carregar as variáveis.

`npm run db:reset` recria a base local com as migrations; `npm run db:lint` verifica o schema local. Não use `db:reset` contra produção.

## Staging cloud

O projeto `Saasfarmabis` está na região Paris (`eu-west-3`). As variáveis cloud ficam em `.env.sasfarma.local`, ignorado pelo Git. Para abrir o frontend contra o staging, execute `npm run dev -- --mode sasfarma`; `npm run dev` sem modo continua usando o Supabase local em Docker. O URL de convite está limitado a localhost enquanto a URL pública do app e o SMTP não forem configurados. Estado e próximos passos em [replica/cloud-staging.md](replica/cloud-staging.md).

## Verificações

```bash
npm run build
npm run lint
```

## Estado atual do código

- Página pública, login, registo, recuperação de palavra-passe e onboarding de tenant/owner usam Supabase Auth.
- Gestão de lojas, membros existentes, catálogo, imagens privadas, stock, lotes/validade e ajustes auditados usam Supabase.
- PDV online grava vendas e pagamentos confirmados manualmente numa RPC transacional idempotente; histórico por loja e relatórios básicos também estão disponíveis.
- Admin Geral/owner gere tenants, lojas, acessos, convites por email (Edge Function), marca, suspensão/revogação e exportação JSON auditada.
- O painel mostra os indicadores reais da loja. Há fluxos de compras/fornecedores, caixa com reconciliação, estorno auditado e relatórios com CSV/impressão.
- O PDV mantém catálogo e vendas pendentes neste terminal com IndexedDB, service worker, snapshots de preço e sincronização idempotente; conflitos ficam em revisão.
- A stack Supabase local está ativa, as migrations 00–22 estão aplicadas e `npm run db:lint` não encontrou erros em 2026-12-09. O staging `Saasfarmabis` (`eu-west-3`, Paris) está configurado no modo Vite `sasfarma`; as 23 migrations foram aplicadas e `invite-member` foi publicada. SMTP externo e URL pública do app ainda estão pendentes.
- A pasta `farmabis/` foi preservada como referência; o build ativo usa a raiz deste repositório.

## Pagamentos

Os pagamentos são feitos fora do Farmabis. O PDV apresenta dinheiro, cartão, Orange Money e Mobile Money. O vendedor confirma manualmente o recebimento; não há integração com gateway nem validação automática. Vendas online são persistidas com os itens, o método de pagamento e a baixa de stock na mesma operação.

## Migração do backend

O frontend raiz usa Supabase Auth e PostgreSQL/RLS. O SDK, as configurações e a chave Admin locais do Firebase foram removidos do app principal. A pasta `farmabis/` foi preservada como referência histórica e ainda pode conter ficheiros Firebase; não faz parte do build raiz.

As migrations em `supabase/migrations/` definem o modelo relacional, políticas RLS, Storage e RPCs de operação. O staging cloud está configurado; SMTP, projeto/segredos de produção, backup externo e ensaio de restauro precisam ser concluídos antes de produção. A matriz e a lista atualizada de pendências estão em [replica/parity.md](replica/parity.md).

### QA local

Com o Supabase em Docker iniciado (`npm run db:start`), execute `npm run test:e2e`. A suíte compila o frontend, abre o preview, cria tenants/contas/imagens sintéticos isolados, executa fluxos de responsividade, segurança, caixa e PDV offline e remove os fixtures no teardown. Use apenas dados de teste; o ambiente local exclui Edge Runtime e Mailpit, então não verifica envio de convites por email.

Para testar convites localmente, execute `npm run test:invite:local`. O comando prepara Mailpit e Edge Runtime se necessário, cria um owner sintético, verifica TOTP AAL2, envia e captura o email, aceita o link e valida a membership/auditoria. Os fixtures são removidos ao final. A função também foi publicada no staging, mas SMTP externo, redirects permitidos e destinatário real ainda precisam ser configurados; veja [SUPABASE_MIGRATION_GUIDE.md](SUPABASE_MIGRATION_GUIDE.md).

## Próximo passo técnico

Pendências: validação abrangente de segurança e responsividade, idiomas opcionais, SMTP/armazenamento de backup, ensaio de restauração, projeto de produção e confirmação de requisitos fiscais. Ver [replica/parity.md](replica/parity.md), [replica/backend.md](replica/backend.md) e [replica/architecture.md](replica/architecture.md).
