# Build log

- PDV / catálogo / estoque — 2026-12-09 — concluído para o fluxo online. O cadastro do produto mostra o saldo por loja e permite ajustes auditados; o PDV usa códigos, catálogo, preço e saldo persistidos; a confirmação manual registra a venda e baixa o saldo atomicamente. Faltam operação offline, lotes/validade e histórico de vendas no ecrã. Validação local: build, lint, lint do PostgreSQL, login de vendedor/admin, venda idempotente, pagamento registado, ajuste de saldo e rejeição de saldo negativo.
