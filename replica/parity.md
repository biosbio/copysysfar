## Parity: 52.1 / 100

Data: 2026-12-09. Relatório calculado da matriz `replica/features.csv`; não há comparação visual porque faltam capturas de referência pareadas. A pontuação mede funcionalidades e não prontidão para produção.

features 52.1  (26 counted, must-haves 6 of 18 done)

Not shippable yet: 12 must-have features are not done.

## By area, weakest first
- reports                        0.0  (1 features)
- admin                          0.0  (1 features)
- purchasing                     0.0  (1 features)
- operations                     0.0  (1 features)
- identity                      37.5  (3 features)
- white_label                   50.0  (1 features)
- security                      50.0  (2 features)
- platform_admin                50.0  (1 features)
- teams                         50.0  (1 features)
- ux                            50.0  (1 features)
- infrastructure                50.0  (1 features)
- inventory                     59.1  (4 features)
- localization                  60.0  (2 features)
- pos                           66.7  (3 features)
- marketing                    100.0  (1 features)
- onboarding                   100.0  (1 features)
- stores                       100.0  (1 features)

## Missing, in build order
- [must] inventory: Lotes validade e alertas, no  (Requisito do documento-base; confirmar regras de validade no piloto)
- [must] operations: Backup cifrado e restauração, no  (Três últimas versões solicitadas; considerar cópia semanal/mensal)
- [must] pos: Operação offline do PDV, no  (Prioridade por conectividade instável; fila idempotente e reconciliação)
- [must] identity: Autenticação por email e MFA administrativo, partial  (Login/cadastro Supabase Auth; MFA administrativo e recuperação de senha pendentes)
- [must] identity: Convidar utilizadores e atribuir papéis, partial  (Contas existentes podem ser vinculadas; convites por email ainda pendentes)
- [must] infrastructure: PostgreSQL local e Supabase cloud, partial  (Stack Supabase local pronta; projeto cloud de produção não configurado)
- [must] inventory: Catálogo e stock por loja, partial  (Cadastro com foto e preço XOF; saldo por loja, ajustes com motivo e trilho de movimentos. Lotes e validade pendentes)
- [must] platform_admin: Administração global de farmácias clientes, partial  (Admin Geral cria tenants e gere lojas; convite e criação de contas ainda pendentes)
- [must] security: Isolamento de utilizadores e dados por tenant, partial  (RLS local e limites por loja implementados; falta revisão abrangente entre tenants e produção)
- [must] teams: Vincular membros e administradores a lojas, partial  (Gestão associa contas existentes por papel e loja; criação de conta e convite ainda pendentes)
- [must] ux: Interface responsiva, partial  (Página pública e alguns formulários adaptam-se)
- [must] white_label: Identidade visual por tenant, partial  (Nome e cores são carregados; aplicação completa de branding e upload de logo pendentes)
- [should] admin: Exportação de dados do tenant, no  (Importante para portabilidade e suporte)
- [should] identity: Recuperação de palavra-passe, no  (Fluxo não implementado)
- [should] localization: Idiomas português inglês francês, no  (Português principal; Inglês e Francês opcionais)
- [should] purchasing: Fornecedores e compras, no  (Encomenda receção e preço por lote)
- [should] reports: Relatórios de venda e stock, no  (Construir após dados consistentes)
- [should] security: Auditoria de alterações, partial  (Ajustes de estoque e vendas registram ator, operação e dados essenciais; falta cobertura das demais ações administrativas)

## Yours, not in the original (not scored)
- Cobrança automática ou gateway

## Diferenças de comportamento conhecidas

- O PDV está funcional online com catálogo e saldo reais. Operação offline, fila local e reconciliação continuam pendentes.
- A confirmação manual registra o que o vendedor confirmou; a aplicação não verifica o pagamento externo.
- As vendas são persistidas com itens, pagamento e baixa de estoque na mesma transação. Falta histórico de vendas visível na interface e relatórios.
- Administração de equipe ainda requer contas Auth criadas antes do vínculo; convite por email não existe.
- Hospedagem Supabase cloud, backup externo e restauração ainda não foram configurados.

## Próximas cinco prioridades

1. Lotes, validade e alertas.
2. Operação offline do PDV e sincronização idempotente.
3. Convites e recuperação de acesso.
4. Relatórios e histórico de vendas.
5. Backup externo cifrado e teste de restauração.
