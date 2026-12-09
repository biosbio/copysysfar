# Backend status

## Lojas e isolamento

- `public.stores` tem RLS ativa. Membros ativos podem ler as lojas do seu tenant.
- A política `stores_write` permite escrita apenas a `owner`, `admin` e `manager` do tenant, tanto na condição `USING` como em `WITH CHECK`.
- O formulário envia o `tenant_id` carregado no perfil autenticado; o PostgreSQL continua a validar tenant e papel. A chave usada no browser é pública.
- Validação local: `supabase db lint` sem erros; insert simulado como `owner` permitido e revertido na transação; insert simulado como `cashier` negado por RLS.
- `bootstrap_tenant` cria uma loja principal e vincula o proprietário na mesma transação. A migration `20261209000001_default_store.sql` preenche lojas/membros já existentes sem associação.
- O perfil carrega o nome da loja associada, enquanto as operações continuam usando o `store_id`.
- `platform_admins` separa o operador global das funções de tenant; `moi7-@hotmail.com` é promovido pela migration se a conta Auth já existir quando ela for aplicada.
- O Admin Geral pode criar tenants para responsáveis com conta já cadastrada, gerir lojas de qualquer tenant e vincular membros existentes a uma loja. Administradores de filial ficam limitados à própria loja nas políticas de operações e edição.
- Convites e criação de contas Auth ainda dependem de cadastro prévio; envio de convites por email ainda não está implementado.
- Produtos persistem nome, SKU/barcode, preço XOF, imagem privada e stock inicial por loja através de `create_product_with_stock`.
- `inventory_balances` mantém o saldo atual por produto/loja; `adjust_inventory_stock` exige papel de gestão e motivo, impede saldo negativo e grava movimento e auditoria na mesma transação.
- O PDV consulta o catálogo e o saldo da loja; `complete_sale` grava itens e pagamento manual, troco em dinheiro, movimento de stock e auditoria atomicamente. `terminal_id` + `operation_id` tornam a repetição idempotente.
- Formas suportadas na venda: dinheiro, cartão, Orange Money e Mobile Money. O aplicativo registra a confirmação do vendedor, não processa nem verifica a transação externa.
- Receções de lote validam código, validade, quantidade e custo; `inventory_lot_balances` acompanha o saldo por lote/loja. O PDV consome primeiro o lote válido com vencimento mais próximo e não vende lotes vencidos.
- Baixas de lote mantêm o saldo por lote e o saldo agregado sincronizados; ajustes gerais não podem reduzir o total abaixo das unidades ainda atribuídas a lotes.
- O histórico de vendas consulta apenas a loja da sessão, com itens, lote rastreável e confirmação/pagamento. A tela não substitui relatórios agregados.
- A tela de login permite pedir recuperação por email e atualizar senha através da sessão de recuperação do Supabase Auth.
- `product-images` aceita imagens privadas JPG/PNG/WebP até 2 MB; a pasta do objeto identifica o tenant e as políticas controlam leitura e gravação.
- Verificação local das contas demo: seis logins, doze produtos visíveis apenas no tenant autenticado e URLs assinadas para todas as imagens.

## Checklist de segurança

- [x] RLS ativa na tabela `stores`.
- [x] Política de escrita restringe os papéis e mantém o tenant validado no banco.
- [x] Formulário e lista consultam dados através do cliente Supabase com RLS.
- [x] Papel global separado e delegação de administrador limitada à loja vinculada.
- [x] Teste de isolamento de leitura do catálogo entre três tenants de demonstração.
- [x] Cadastro transacional de produto e stock inicial; preço, SKU/barcode e imagem persistidos.
- [ ] Revisão/testes de autorização de todas as tabelas e operações de escrita entre tenants.
- [x] Ajuste de stock com motivo, proteção contra saldo negativo e auditoria.
- [x] Venda, pagamento manual e baixa de stock persistidos em RPC transacional idempotente.
- [x] Lotes por loja, validade, alerta visual e baixa por FEFO.
- [x] Histórico de vendas com filtros de período e detalhe por loja.
- [x] Recuperação de palavra-passe pelo Supabase Auth.
- [ ] Operação offline do PDV e reconciliação de stock após sincronização.
- [ ] Limites de frequência para autenticação e recuperação de acesso.
- [ ] Revisão de backups, restauro, cabeçalhos de segurança e política de privacidade antes de produção.

O resultado de RLS aqui cobre apenas cadastro/leitura de lojas no Supabase local; não representa uma revisão de produção do sistema inteiro.
