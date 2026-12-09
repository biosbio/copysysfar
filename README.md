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

## Verificações

```bash
npm run build
npm run lint
```

## Estado atual do código

- Página pública com apresentação dos recursos e acesso ao sistema.
- Login e registo com Supabase Auth e onboarding para criar tenant/owner.
- Painel ainda sem indicadores persistidos; gestão de lojas, catálogo de produtos, fotos privadas, códigos de barras, preços XOF e stock inicial já usam PostgreSQL/Supabase.
- Admin Geral para criar farmácias clientes, gerir lojas e vincular contas existentes a papéis/lojas.
- PDV demonstrativo em XOF (franco CFA da CEDEAO) com confirmação manual de pagamento fora do sistema.
- A pasta `farmabis/` foi preservada como referência; o build ativo usa a raiz deste repositório.

## Pagamentos

Os pagamentos são feitos fora do Farmabis. O PDV apresenta dinheiro, cartão, Orange Money e Mobile Money. O vendedor confirma manualmente o recebimento; não há integração com gateway nem validação automática. A gravação de vendas reais ainda não está habilitada.

## Migração do backend

O frontend raiz usa Supabase Auth e PostgreSQL/RLS. O SDK, as configurações e a chave Admin locais do Firebase foram removidos do app principal. A pasta `farmabis/` foi preservada como referência histórica e ainda pode conter ficheiros Firebase; não faz parte do build raiz.

As migrations em `supabase/migrations/` definem o modelo relacional, as políticas RLS e o catálogo/Storage de imagens. As vendas ainda não têm uma RPC transacional e o POS offline não está implementado.

## Próximo passo técnico

Implementar persistência transacional do PDV, movimentos de stock e lotes/validade; configurar MFA, convites, backups/restauro e um projeto Supabase cloud antes de produção. O Supabase local já foi validado com três tenants fictícios. Ver [replica/parity.md](replica/parity.md) e [replica/architecture.md](replica/architecture.md).
