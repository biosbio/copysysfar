# Build log

## Estado consolidado — 2026-12-09

As etapas abaixo são históricas e devem ser lidas em sequência. Estado consolidado: 23 migrations locais e de staging aplicadas; `npm run db:lint`, `npm run build` e `npm run lint` aprovados sem avisos. O projeto `Saasfarmabis` está ativo em Paris, com `invite-member` publicada. A revisão funcional mais recente está em [parity.md](parity.md). Ainda faltam SMTP cloud, backup externo e validações com dispositivos/contas reais.

- Staging cloud — 2026-12-09 — criado `Saasfarmabis` na organização FARMABIS, região `eu-west-3` (Paris); migrations 00–22 aplicadas; frontend configurado no modo Vite `sasfarma`; Edge Function `invite-member` publicada e preflight CORS/JWT verificada. SMTP, URL pública/redirects e teste com destinatário real pendentes.
- Backup/restauro — 2026-12-09 — dump PostgreSQL custom restaurado em base temporária local com `supabase_admin`; o role `postgres` falhou ao criar uma função `realtime` que define `log_min_messages`. Restore cloud, cifra `age`, ficheiros binários Storage e upload/retention S3 continuam pendentes e exigem rever o procedimento.

- PDV / catálogo / estoque — 2026-12-09 — cadastro, códigos, preços XOF, imagens privadas, stock, ajustes auditados, lotes/validade FEFO, checkout idempotente, fila offline IndexedDB, reconciliação de conflitos e histórico por loja implementados. Dinheiro exige sessão aberta. Build/lint e lint PostgreSQL validados localmente.
- Operações / administração — 2026-12-09 — branding com foto/contraste, compras, caixa, estorno, relatórios CSV/impressos, dashboard, exportação JSON auditada, convites, suspensão e auditoria de catálogo/lojas implementados.
- Backup — 2026-12-09 — scripts/workflow diário cifram Postgres + Storage com `age`, carregam para S3 e retêm ao menos três cópias e 90 dias. O workflow e um restauro ainda não foram executados sem destino e segredos externos.
- Operações adicionais — 2026-12-09 — compras/fornecedores, abertura/fecho e reconciliação de caixa, estorno com motivo, relatórios de margem/CSV/impressão, dashboard por loja, convites por email, suspensão de membros, branding com foto/contraste, auditoria de exportação e modo offline do POS implementados. Migrations 15–20 acrescentam os fluxos e limites de acesso; dinheiro exige sessão aberta e a RPC legada de venda direta deixou de ser executável por authenticated.
- Backup — 2026-12-09 — workflow diário, dump de Postgres e Storage, cifra `age`, upload S3 e retenção mínima de 90 dias preparados. Não executado sem projeto/destino/segredos externos; restauração real não ensaiada.
