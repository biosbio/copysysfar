# Estado do backend

## Ambiente local

- Supabase local em Docker ativo e acessível em 2026-12-09.
- Migrations `20261209000000` a `20261209000022` aplicadas localmente.
- `npm run db:lint`: sem erros nos schemas `extensions` e `public`.
- O projeto cloud de staging `Saasfarmabis` (`kvpahdmcpwzzigkuisgt`, Paris) está vinculado; isso não certifica configuração de produção.
- QA local: `npm run test:e2e` percorre owner, admin de filial, manager, pharmacist, cashier e viewer; `npm run test:invite:local` verifica convite com TOTP real e Mailpit. Resultados em [test-plan.md](test-plan.md).

## Funcionalidades implementadas

- `bootstrap_tenant` cria tenant, owner e loja principal atomicamente. Lojas têm RLS e escrita limitada por papel.
- A Gestão/Admin Geral cria tenants e lojas, edita branding e associa/convoca contas com papel e loja. Administradores de filial são limitados à loja vinculada.
- Branding permite nome, cores, rodapé, logótipo e foto privada; contraste primário é validado e a foto aparece no painel.
- Produtos persistem nome, SKU/barcode, preço XOF, imagem privada e stock inicial por `create_product_with_stock`.
- `adjust_inventory_stock` exige papel de gestão e motivo, impede saldo negativo e regista movimento/auditoria na mesma transação.
- Receção e ajuste de lotes mantêm saldos por lote e saldos agregados sincronizados. O PDV consome FEFO e rejeita lotes vencidos.
- `complete_sale_checked` valida snapshots de preço/nome e chama atomicamente o checkout idempotente; acesso direto à função legada foi revogado. O terminal mantém catálogo e vendas pendentes no IndexedDB, sincroniza quando a ligação retorna e sinaliza divergências para revisão. Pagamento em dinheiro exige uma sessão aberta; vendas sincronizadas contam na sessão aberta no momento de confirmação no servidor.
- Histórico de vendas paginado por loja, com filtros de data, itens, lotes e pagamento.
- `get_store_report` fornece totais, média, margem rastreável, pagamentos, produtos mais vendidos, stock baixo e lotes a vencer/vencidos; UI exporta CSV e imprime/PDF.
- Exportação paginada de dados do tenant em JSON está disponível para owner/Admin Geral e regista contagens na auditoria.
- Fornecedores e receção de compras gravam pedido, itens, lote, custo, stock e auditoria atomicamente. Caixa grava abertura/fecho, contagem e diferença esperada auditada. Estorno restaura stock e preserva a venda original.
- Recuperação de palavra-passe e fluxo TOTP MFA estão implementados. MFA é exigido no app para owner/admin e Admin Geral; testar com configuração Auth de staging antes de produção.
- O convite foi testado localmente de ponta a ponta com TOTP AAL2, Mailpit, confirmação do link, ativação da associação e auditoria. A função valida explicitamente o JWT ao consultar user/claims. `invite-member` está publicada; Auth e `APP_URL`/CORS do staging aceitam localhost. SMTP externo, URL pública/redirects finais e teste com destinatário real continuam pendentes.
- Buckets privados de imagens de produto e branding têm políticas por tenant e limite configurado.

## Pendências funcionais e operacionais

- Configurar SMTP personalizado de Auth, publicar o frontend, substituir redirects e secrets de localhost pela URL pública e enviar um teste externo com destinatário escolhido.
- Validar sincronização offline em terminais reais, rede intermitente e recuperação de dados de navegador.
- Revisar RLS/autorização negativamente para cada papel, loja, RPC, Storage, relatório e exportação; lint não equivale a auditoria.
- O backup/restore foi alterado para dumps lógicos Supabase (roles, schema e data); o restore local foi validado numa base temporária com contagens de aplicação, Auth e metadados Storage coincidentes. Falta ensaiar num projeto cloud isolado e validar os ficheiros binários Storage, cifra `age`, destino S3 e retenção.
- Validar responsividade por rota/dispositivo e fluxo acessível por teclado.
- Confirmar requisitos fiscais, privacidade e operação com piloto local.

## Segurança e operação antes de produção

- [x] RLS presente em todas as 20 tabelas públicas operacionais consultadas e lint local sem erros.
- [x] Funções SECURITY DEFINER consultadas usam `search_path` vazio.
- [ ] Completar matriz de leitura/escrita de todas as tabelas, RPCs, Storage, relatórios e exportações entre tenants e papéis. Cobertura transversal dos seis papéis e de escopo por loja foi aprovada em E2E local.
- [x] Automatizar testes negativos de autorização dos seis papéis de tenant e administrador de filial, incluindo tentativa de gerir membro em outra loja no mesmo tenant.
- [ ] Revisar MFA/recuperação, rate limits, sessão, redirect URLs e configuração de email em staging.
- [ ] Confirmar e documentar bootstrap do Admin Geral sem dependência de email fixo antes da produção.
- [ ] Configurar ambiente de produção, domínio/HTTPS, cabeçalhos, CORS, logs e alertas.
- [ ] Configurar backups cifrados externos, retenção, RPO/RTO e restauração ensaiada.
- [ ] Rever upload real, remoção de metadados, retenção/eliminações e fluxo de incidentes.
- [ ] Validar fiscalidade, recibos, privacidade e contratos localmente antes do piloto.

O estado marcado como implementado descreve código e verificações locais já feitas; não equivale a auditoria independente nem a aprovação para dados reais. Ver [SECURITY.md](../SECURITY.md) e [SUPABASE_MIGRATION_GUIDE.md](../SUPABASE_MIGRATION_GUIDE.md).
