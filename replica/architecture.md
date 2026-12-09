# Arquitetura — SaaS de gestão para farmácias

## Decisões confirmadas pelo proprietário

- Produto web SaaS vendido a várias farmácias, com dados isolados por cliente e personalização de marca.
- Mercado inicial: Guiné-Bissau; Português principal, Inglês e Francês como opções.
- Moeda operacional: XOF (franco CFA da CEDEAO).
- O sistema não guarda receitas nem dados clínicos.
- Pagamentos processados fora da aplicação. No PDV aparecem dinheiro, cartão, Orange Money e Mobile Money; o vendedor confirma o recebimento manualmente. Nenhuma API de pagamento.
- Conectividade instável: o POS offline é prioridade.
- Meta de dimensionamento informada: até 1 milhão de unidades vendidas por farmácia/ano; pelo menos 3 farmácias no primeiro ano.
- Banco preferido: PostgreSQL local no desenvolvimento e Supabase na nuvem quando houver cliente. PostgreSQL e Docker estão disponíveis no computador do proprietário.
- Suporte é combinado por contacto; no mesmo dia ou agendado.

## Stack proposta

- **Web:** React + TypeScript + Vite, reaproveitando o código/telas deste repositório.
- **Banco:** PostgreSQL local no desenvolvimento; Supabase PostgreSQL em produção, com RLS. Uma base por ambiente.
- **Auth:** Supabase Auth; nunca guardar senha própria.
- **Acesso a dados:** cliente Supabase com chave pública + RLS para operações do utilizador. `service_role` apenas em serviço confiável e nunca no browser.
- **Offline:** IndexedDB no terminal, fila local de operações com UUID idempotente e sincronização explícita. A implementação deve definir o que pode ser criado offline e como resolver divergências.
- **Docker:** serviço PostgreSQL local e, opcionalmente, Supabase local via Docker; não é um provedor de hospedagem.
- **Armazenamento:** Supabase Storage com bucket privado e políticas por tenant para logos/fotos. Não publicar ficheiros de clientes.
- **Hospedagem:** definir depois de validar latência, pagamentos disponíveis e região Supabase. Não expor o computador do proprietário como servidor público de produção.

## Modelo relacional

O esquema inicial executável está em `replica/schema.sql`. Todas as tabelas de negócio têm `tenant_id`; chaves estrangeiras compostas impedem relações acidentais entre tenants. RLS é ativada em cada tabela. Funções auxiliares de autorização são `SECURITY DEFINER`, com `search_path` fixo e execução mínima.

Entidades de primeira fase:

- `tenants`: nome legal/comercial, país, moeda e estado da conta SaaS.
- `tenant_branding`: logo, fotografia, cores, rodapé de documento e configuração visual.
- `tenant_members`: associação de auth user ao tenant e papel (owner, admin, manager, pharmacist, cashier, viewer).
- `stores`: lojas/unidades dentro de um tenant.
- `products`, `product_lots`, `inventory_movements`: catálogo, lote/validade e histórico de stock.
- `customers`: dados mínimos opcionais; sem receitas, diagnóstico ou histórico clínico.
- `suppliers`, `purchase_orders`, `purchase_order_items`: fornecedores e receção de mercadoria.
- `sales`, `sale_items`, `sale_payments`, `cash_sessions`: vendas, snapshots de preço, pagamentos manuais e fecho de caixa.
- `audit_logs`: trilho de alterações administrativas/operacionais sem guardar segredos.
- `sync_operations`: idempotência para sincronização offline.

Dinheiro é guardado como inteiro em XOF, sem casas decimais. Cada linha de venda mantém snapshots de nome e preço. Venda e movimento de stock precisam de transação. Particionamento mensal de vendas/movimentos fica condicionado a benchmark, retenção e suporte do Supabase; não particionar antes de medir sem necessidade.

## Multi-tenancy e autorização

- Nunca confiar em `tenant_id` vindo do cliente. Obter tenant permitido pela associação `tenant_members` para `auth.uid()`.
- Ativar RLS em todas as tabelas, incluindo tabelas de junção e arquivos.
- Papéis iniciais: owner/admin (configuração e equipa), manager (stock/compras/relatórios), pharmacist (operações farmacêuticas sem guardar receita), cashier (venda e consulta de stock) e viewer (somente leitura limitada).
- Alteração de papel, suspensão de membros e suporte delegado devem ser registados em auditoria.
- Um operador interno de suporte não tem acesso permanente aos dados. Acesso assistido deverá exigir autorização explícita, prazo de validade e log; fora do MVP.
- Testes automatizados RLS: usuário A não consegue ler, inserir, alterar ou inferir contagens do tenant B.

## Fluxos e rotas

| Rota/ação | Autorização | Resultado/estado atual |
| --- | --- | --- |
| `/` | público | Apresentação do produto — implementada |
| `/login` | público | Login, registo e recuperação — implementados |
| cadastro + `bootstrap_tenant` | sessão recém-criada; função valida `auth.uid()` | Tenant, owner e loja principal atomicamente — implementados |
| `/app` | membro ativo | Painel com indicadores da loja |
| `/app/gestao` | Admin Geral/owner/admin | Gestão de tenants, lojas, branding, membros, convites e exportação |
| `/app/loja` e `/app/lojas/nova` | papel autorizado | Consulta/cadastro de lojas — implementados |
| `/app/produtos` | papel autorizado | Catálogo, lotes, validade e stock — implementados |
| `/app/pdv` | cashier/pharmacist/manager/admin | Venda online/offline, confirmação manual e reconciliação de conflitos |
| `/app/vendas` | membro da loja | Histórico de vendas — implementado |
| `/app/relatorios` | owner/admin/manager | Resumo, margem rastreável, alertas, CSV e impressão/PDF |
| `/app/auditoria` | owner/Admin Geral | Consulta de eventos registados — parcial |
| `/app/compras` | owner/admin/manager | Fornecedores e recebimento de mercadoria por lote |
| `/app/caixa` | owner/admin/manager/cashier | Abrir/fechar sessão, contar caixa e reconciliar diferenças |

## Sincronização offline

1. Operações locais recebem `operation_id` UUID, `tenant_id`, terminal, data local, utilizador e versão do esquema.
2. Criar venda offline guarda um snapshot mínimo do catálogo e marca pagamento conforme confirmação local. Não afirmar liquidação de rede digital sem o operador confirmar o comprovativo.
3. Na reconexão, enviar lotes idempotentes; repetir o mesmo UUID retorna o resultado anterior sem duplicar venda.
4. Conflitos de stock, produto desativado ou preço alterado nunca são descartados silenciosamente. Registrar conflito e enviar para revisão de gerente.
5. Testar desligamento durante envio, repetição, relógio incorreto, duas lojas simultâneas e recuperação de dispositivo perdido.

## Personalização e ficheiros

Nome, logótipo, fotografia, paleta e rodapé são dados/configurações do tenant, não forks do código. Validar conteúdo real, tamanho, resolução e permissões; criar nomes aleatórios; impedir execução; processar imagem para remover metadados quando aplicável; conservar versões referenciadas por documentos emitidos. Limite inicial de 2 MB é proposta da documentação fornecida e deve ser ajustável.

## Segurança, operação e conformidade

- TLS/HTTPS, MFA obrigatório para owner/admin, rate limits de autenticação e recuperação, sessões revogáveis e princípio do menor privilégio.
- Segredos fora do repositório; `.env` local ignorado; credenciais de produção apenas no provedor de segredos.
- Cabeçalhos CSP, HSTS, `X-Content-Type-Options`, política de frame e `Referrer-Policy`; validar CORS e redirects de Auth.
- Dependências atualizadas e revisadas; análise de segredo no CI; ambientes dev/staging/prod separados.
- Backups diários cifrados e fora do provedor primário. A política solicitada de três versões deve ser combinada com retenção semanal/mensal para reduzir risco de corrupção descoberta tarde. Testar restauro mensal.
- Auditoria de venda, stock, preço, permissões, identidade visual, exportações e suporte. Logs não devem conter senhas, tokens, cartão ou conteúdo clínico.
- Confirmação fiscal com DGCI/contabilista guineense antes de emitir documentos tratados como fiscais. Impostos/taxas são responsabilidade do proprietário da farmácia conforme a decisão registada; isso não dispensa campos/numeração exigidos localmente.
- A documentação de origem contém afirmações legais geradas por IA; não as tratar como parecer jurídico. Validar legislação e obrigações atuais com profissional local.

## Plano de construção

1. **Concluído localmente:** iniciar Supabase em Docker, aplicar as 23 migrations e executar `db:lint` sem erros (2026-12-09).
2. **Implementado localmente:** Auth, onboarding, gestão de loja, catálogo, branding, convites, vendas e autorização por função/loja.
3. **Implementado localmente:** lotes/validade, fila offline IndexedDB, sincronização idempotente, revisão explícita de divergências, compras, caixa, estornos, relatórios e exportação.
4. **Parcial:** testar offline e interface responsiva em dispositivos reais; concluir revisão negativa abrangente de RLS, RPCs, Storage e exportações.
5. **Pendente de configuração:** SMTP/URL pública no staging, destino e segredos de backup, execução do backup e restauro ensaiado; confirmar obrigações fiscais/contratuais com piloto.
6. **Pendente antes de produção:** projeto cloud de produção, revisão de segurança independente, backups/restauração, monitoramento, requisitos fiscais/contratuais e piloto.

## Estimativa

Produto completo: XL. Fluxos principais de operação estão implementados localmente. Antes de produção ainda falta configurar cloud, SMTP e backup externo, testar restauração e offline em dispositivos reais, revisar autorização de ponta a ponta e confirmar requisitos fiscais. Consultar `recon.md`, `features.csv` e `parity.md` para estado atualizado.
