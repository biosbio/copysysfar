## Parity: 62.5 / 100

Data: 2026-12-09. Relatório calculado da matriz `replica/features.csv`; não há comparação visual porque faltam capturas de referência pareadas. A pontuação mede funcionalidades e não prontidão para produção.

features 62.5  (27 counted, must-haves 8 of 18 done)

Not shippable yet: 10 must-have features are not done.

## By area, weakest first
- admin                          0.0  (1 features)
- purchasing                     0.0  (1 features)
- operations                     0.0  (1 features)
- white_label                   50.0  (1 features)
- security                      50.0  (2 features)
- platform_admin                50.0  (1 features)
- teams                         50.0  (1 features)
- reports                       50.0  (2 features)
- ux                            50.0  (1 features)
- infrastructure                50.0  (1 features)
- localization                  60.0  (2 features)
- identity                      62.5  (3 features)
- pos                           66.7  (3 features)
- marketing                    100.0  (1 features)
- onboarding                   100.0  (1 features)
- stores                       100.0  (1 features)
- inventory                    100.0  (4 features)

## Missing, in build order
- [must] operations: Backup cifrado e restauração, no  (Três últimas versões solicitadas; considerar cópia semanal/mensal)
- [must] pos: Operação offline do PDV, no  (Prioridade por conectividade instável; fila idempotente e reconciliação)
- [must] identity: Autenticação por email e MFA administrativo, partial  (Login e recuperação de senha via Supabase Auth; MFA administrativo ainda pendente)
- [must] identity: Convidar utilizadores e atribuir papéis, partial  (Contas existentes podem ser vinculadas; convites por email ainda pendentes)
- [must] infrastructure: PostgreSQL local e Supabase cloud, partial  (Stack Supabase local pronta; projeto cloud de produção não configurado)
- [must] platform_admin: Administração global de farmácias clientes, partial  (Admin Geral cria tenants e gere lojas; convite e criação de contas ainda pendentes)
- [must] security: Isolamento de utilizadores e dados por tenant, partial  (RLS local e limites por loja implementados; falta revisão abrangente entre tenants e produção)
- [must] teams: Vincular membros e administradores a lojas, partial  (Gestão associa contas existentes por papel e loja; criação de conta e convite ainda pendentes)
- [must] ux: Interface responsiva, partial  (Página pública e alguns formulários adaptam-se)
- [must] white_label: Identidade visual por tenant, partial  (Nome e cores são carregados; aplicação completa de branding e upload de logo pendentes)
- [should] admin: Exportação de dados do tenant, no  (Importante para portabilidade e suporte)
- [should] localization: Idiomas português inglês francês, no  (Português principal; Inglês e Francês opcionais)
- [should] purchasing: Fornecedores e compras, no  (Encomenda receção e preço por lote)
- [should] reports: Relatórios de venda e stock, no  (Resumo agregado e exportação ficam pendentes)
- [should] security: Auditoria de alterações, partial  (Ajustes de estoque e vendas registram ator, operação e dados essenciais; falta cobertura das demais ações administrativas)

## Yours, not in the original (not scored)
- Cobrança automática ou gateway

## Diferenças de comportamento conhecidas

- O PDV opera online; fila offline e reconciliação continuam pendentes.
- A confirmação manual registra a confirmação do vendedor; a aplicação não verifica a transação externa.
- O histórico mostra vendas e itens por loja; relatórios agregados e exportação ainda não existem.
- Recuperação de senha depende da entrega e uso do email de recuperação configurado no Supabase.
- MFA administrativo, convites por email, ambiente cloud e backups externos ainda não estão configurados.

## Próximas cinco prioridades

1. Operação offline do PDV e sincronização idempotente.
2. Backups cifrados e restauração testada.
3. MFA administrativo e convites de equipe.
4. Relatórios agregados de vendas e estoque.
5. Configuração e revisão de segurança do ambiente Supabase cloud.
