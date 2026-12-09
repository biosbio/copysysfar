# Auditoria do projeto Farmabis SaaS

Data: 2026-12-09. O relatório usa o inventário `replica/features.csv` e o código atualmente presente.

O resultado mede a matriz de funcionalidades, não a prontidão para produção. Não foram produzidos diffs visuais porque não há capturas de referência pareadas. O app permanece **não pronto para produção** enquanto faltarem operações do PDV, segurança operacional completa e recuperação/backup.

## Resultado de feature parity
Parity: 44.3 / 100

features 44.3  (26 counted, must-haves 4 of 18 done)

Not shippable yet: 14 must-have features are not done.

By area, weakest first
- reports                        0.0  (1 features)
- admin                          0.0  (1 features)
- purchasing                     0.0  (1 features)
- operations                     0.0  (1 features)
- pos                           16.7  (3 features)
- security                      30.0  (2 features)
- identity                      37.5  (3 features)
- white_label                   50.0  (1 features)
- platform_admin                50.0  (1 features)
- teams                         50.0  (1 features)
- ux                            50.0  (1 features)
- infrastructure                50.0  (1 features)
- inventory                     59.1  (4 features)
- localization                  60.0  (2 features)
- marketing                    100.0  (1 features)
- onboarding                   100.0  (1 features)
- stores                       100.0  (1 features)

Missing, in build order
- [must] inventory: Lotes validade e alertas, no  (Requisito do documento-base; confirmar regras de validade no piloto)
- [must] operations: Backup cifrado e restauração, no  (Três últimas versões solicitadas; considerar cópia semanal/mensal)
- [must] pos: Operação offline do PDV, no  (Prioridade por conectividade instável; fila idempotente e reconciliação)
- [must] pos: Pesquisa e carrinho no PDV, no  (Protótipo visual existe; sem persistência)
- [must] identity: Autenticação por email e MFA administrativo, partial  (Login/cadastro Supabase Auth; MFA administrativo e recuperação de senha pendentes)
- [must] identity: Convidar utilizadores e atribuir papéis, partial  (Contas existentes podem ser vinculadas; convites por email ainda pendentes)
- [must] infrastructure: PostgreSQL local e Supabase cloud, partial  (Stack Supabase local pronta; projeto cloud de produção não configurado)
- [must] inventory: Catálogo e stock por loja, partial  (Cadastro com foto; SKU igual ao código de barras; preço XOF e stock inicial. Ajustes, lotes e validade pendentes)
- [must] platform_admin: Administração global de farmácias clientes, partial  (Admin Geral cria tenants e gere lojas; convite e criação de contas ainda pendentes)
- [must] pos: Registar métodos de pagamento externos, partial  (Interface de confirmação manual existe; integração com vendas persistidas pendente)
- [must] security: Isolamento de utilizadores e dados por tenant, partial  (RLS local e limites por loja implementados; falta revisão abrangente entre tenants e produção)
- [must] teams: Vincular membros e administradores a lojas, partial  (Gestão associa contas existentes por papel e loja; criação de conta e convite ainda pendentes)
- [must] ux: Interface responsiva, partial  (Página pública e alguns formulários adaptam-se)
- [must] white_label: Identidade visual por tenant, partial  (Nome e cores são carregados; aplicação completa de branding e upload de logo pendentes)
- [should] admin: Exportação de dados do tenant, no  (Importante para portabilidade e suporte)
- [should] identity: Recuperação de palavra-passe, no  (Fluxo não implementado)
- [should] localization: Idiomas português inglês francês, no  (Português principal; Inglês e Francês opcionais)
- [should] purchasing: Fornecedores e compras, no  (Encomenda receção e preço por lote)
- [should] reports: Relatórios de venda e stock, no  (Construir após dados consistentes)
- [should] security: Auditoria de alterações, no  (Registar ações administrativas e de venda)

Yours, not in the original (not scored)
- Cobrança automática ou gateway

## Diferenças de comportamento conhecidas
- A aplicação permite criar conta publicamente; o fluxo ainda não é baseado em convite.
- O responsável de uma farmácia precisa ter conta no Supabase Auth antes de o Admin Geral criar o tenant.
- Administradores e vendedores podem ser associados a lojas quando já têm conta; não há envio de convite por email.
- O catálogo salva produto, preço XOF, imagem privada e stock inicial. Movimentos posteriores de stock, lotes e validade ainda não estão implementados.
- O PDV continua demonstrativo: usa produtos fixos, não consulta o catálogo persistido e não grava vendas nem confirma pagamentos no banco.
- A execução local está configurada; hospedagem Supabase cloud, backups externos e restauração ainda não foram configurados.
