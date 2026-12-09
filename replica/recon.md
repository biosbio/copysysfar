# Mapa de produto — SaaS white-label para farmácias

## Escopo confirmado

- Plataforma: aplicação web.
- Público: farmácias clientes que contratam o sistema.
- Fluxo central: provisionar uma farmácia (tenant), personalizar nome/logo/cores, convidar e vincular utilizadores, gerir lojas, produtos, stock e vendas.
- Pagamentos no PDV: o sistema regista o método; cartão, dinheiro, Orange Money e Mobile Money são recebidos fora do sistema e confirmados manualmente pelo vendedor.
- Moeda: XOF (franco CFA da CEDEAO).

## Fontes consultadas

| Fonte | URL | Evidência usada |
| --- | --- | --- |
| Farmasync — site público | https://farmasync.farm/ | Estrutura de apresentação: navegação, proposta, funcionalidades, benefícios, métricas, CTA e rodapé. Não foi usado conteúdo privado nem código. |
| Supabase — Row Level Security | https://supabase.com/docs/guides/database/postgres/row-level-security | Referência para isolamento por tenant no banco escolhido. |
| Supabase — Local development | https://supabase.com/docs/guides/local-development | Referência para desenvolvimento local com Docker e migrações reproduzíveis. |
| Repositório do projeto | https://github.com/biosbio/copysysfar | Código local usado para inventariar fluxos e rotas existentes. |

## Inventário de ecrãs

| ID | Ecrã | Rota | Objetivo | Componentes principais | Estados identificados |
| --- | --- | --- | --- | --- | --- |
| S01 | Página pública | `/` | Apresentar o produto e levar a contacto/acesso | Header, hero, funcionalidades, benefícios, métricas, CTA, footer | responsivo; CTA |
| S02 | Acesso e registo | `/login` | Autenticar ou iniciar criação de conta | formulário, alternância login/registo, mensagens toast | carregando, erro, login, registo |
| S03 | Painel | `/app` | Dar acesso às áreas operacionais e resumir a farmácia | indicadores reais da loja e atalhos | carregando, sem dados, erro |
| S04 | Lojas | `/app/loja` | Consultar lojas da farmácia | lista/estado vazio | dados do tenant; permissões aplicadas |
| S05 | Criar loja | `/app/lojas/nova` | Adicionar uma unidade | formulário de loja | validação; cadastro persistente |
| S06 | Produtos | `/app/produtos` | Criar e consultar catálogo e stock inicial | formulário, upload de imagem, cards e código de barras | sem loja; sem permissão; catálogo vazio; erro de upload |
| S07 | PDV | `/app/pdv` | Registar uma venda online com confirmação manual | pesquisa por código, carrinho, método de pagamento e RPC transacional | carrinho vazio, sem ligação, stock insuficiente, confirmação e erro |
| S08 | Perfil | `/app/perfil` | Ver dados/papel e configurar MFA administrativo | cartão de perfil, enrollment e challenge TOTP | autenticado, MFA pendente/verificado |
| S09 | Identidade visual | secção em `/app/gestao` | Personalizar nome, logo, foto, cores e rodapé | editor, upload privado, contraste, pré-visualização |
| S10 | Equipe | secção em `/app/gestao` | Vincular conta ou enviar convite por email, definir papel/loja e suspender acesso | formulários de associação/convite, estado pendente/ativo/suspenso e motivo | Edge Function publicada no staging; teste cloud depende de SMTP, URL/redirects e destinatário real |
| S11 | Administração geral | `/app/gestao` | Administrar tenants, lojas e acessos | criação de farmácia, seletor de tenant, edição de lojas, branding, exportação JSON e vínculo de contas | sem tenants, tenant selecionado, conta existente/não cadastrada, permissão negada |
| S12 | Histórico de vendas | `/app/vendas` | Consultar vendas da loja | filtros, lista paginada, detalhe dos itens/pagamentos | sem vendas, filtro, paginação, erro |
| S13 | Relatórios | `/app/relatorios` | Consultar vendas e alertas de stock/validade da loja | período, totais, pagamentos, produtos mais vendidos, alertas | carregando, vazio, erro, resultado |
| S14 | Auditoria | `/app/auditoria` | Consultar alterações registadas | filtros e eventos de venda, stock e branding | sem eventos, carregando, erro, resultado |
| S15 | Compras | `/app/compras` | Cadastrar fornecedor e receber mercadoria | fornecedor, produtos, lote, validade, quantidade e custo | vazio, validação, recebimento e erro |
| S16 | Caixa | `/app/caixa` | Abrir e reconciliar uma sessão | fundo, dinheiro contado, vendas esperadas e diferença | sem sessão, aberta, pendência offline, fechada |

## Fluxos principais

**F01 — Criar farmácia e personalizar**
S01 → S02 (registo) → criar tenant, utilizador proprietário e loja principal atomicamente → `/app/gestao` para editar nome, cores, logo e rodapé → S03. O proprietário recebe acesso ao tenant criado. A fotografia da farmácia não tem fluxo de edição.

**F02 — Associar equipa**
S03 → S11 → selecionar farmácia/loja → vincular conta já cadastrada ou enviar convite por email → destinatário confirma email → associação `invited` passa a `active`; gestão pode suspender/revogar com motivo e trilha auditada. A Edge Function está publicada; envio externo ainda depende de SMTP e URL pública.

**F03 — Configurar operação**
S03 → S05 → S06 → criar produto, foto privada, barcode/SKU, preço XOF e stock inicial → receber/ajustar lotes com validade → consultar alertas e saldo. Gestão também cadastra fornecedor e recebe compra com custo/lote/validade em transação.

**F04 — Registar venda**
S03 → S07 → pesquisar/adicionar artigos → selecionar dinheiro/cartão/Orange Money/Mobile Money → vendedor confirma recebimento fora do sistema → `complete_sale_checked` valida snapshot de preço e `complete_sale` grava venda, itens, pagamento e baixa de stock numa operação transacional idempotente. Offline, venda confirmada é guardada em IndexedDB e sincronizada; diferenças de preço/stock ficam para revisão. Dinheiro exige sessão de caixa aberta.

**F05 — Reconciliar caixa**
S03 → S16 → abrir sessão com fundo → vender em dinheiro no S07 → sincronizar vendas pendentes → contar numerário → fechar; o servidor compara fundo + recebimentos da sessão com a contagem e guarda a diferença em auditoria. O fecho é bloqueado enquanto houver venda em dinheiro pendente no IndexedDB desse terminal.

**F06 — Comprar e analisar**
S03 → S15 → cadastrar fornecedor → receber produtos com lote, validade e custo numa transação → S13 filtra período, mostra vendas, margem rastreável, stock/validade e permite CSV ou impressão/PDF.

## Componentes reutilizáveis

| Componente | Variações/estados | Ecrãs |
| --- | --- | --- |
| Navegação pública | desktop, menu responsivo | S01 |
| Navegação autenticada | ativo, inativo, sair | S03–S08 |
| Botão | primário, secundário, carregando, desativado | todos |
| Campo de formulário | texto, email, palavra-passe, numérico, erro | S02, S05, S06, S09, S10 |
| Toast | sucesso, informação, erro | fluxos autenticados |
| Estado vazio | sem lojas/produtos/vendas | S03–S07 |
| Badge de papel | proprietário/admin/gerente/caixa/visualizador | S08, S10 |
| Seletor de pagamento | quatro métodos, confirmação manual explícita | S07 |

## Modelo de dados inferido

| Entidade | Campos e relações | Evidência | Confiança |
| --- | --- | --- | --- |
| Tenant/Farmácia | id, nome, slug, branding (logo, cores), moeda, estado, ownerUid, createdAt | objetivo confirmado; branding solicitado; app atual é de uma farmácia | alta |
| Utilizador | uid, tenantId, nome, email, role, lojaId, estado | perfis e papéis presentes no código atual; no produto, autenticação será Supabase Auth | alta |
| Loja | id, tenantId, nome, identificador fiscal, estado | formulários atuais | alta |
| Produto | id, tenantId, lojaId ou escopo global da farmácia, nome, código, preço XOF, stock | formulário atual e fluxo PDV | alta |
| Venda | id, tenantId, lojaId, vendedorUid, linhas, totalXof, método, confirmação manual, estado, createdAt | comportamento PDV definido pelo utilizador | alta |
| Convite | Auth invitation, tenantId, email, papel, lojaId, estado | Implementado pela Edge Function; publicada no staging. Envio real depende de SMTP cloud | alta |

Decisão de modelagem: todos os dados operacionais pertencem a um `tenantId`; a loja pode restringir acesso adicional. O isolamento por tenant é obrigatório também no servidor/regras, nunca apenas na interface. Branding é configuração por tenant e não altera o domínio nem o código do produto.

## Matriz de funcionalidades

Ver `features.csv` e `parity.md`; a matriz descreve o estado do código e marca `partial` quando a entrega cobre apenas parte do requisito.

## Fora de escopo

- Processamento, liquidação ou integração com adquirentes e carteiras digitais; a confirmação é manual, conforme decisão do proprietário.
- Copiar marca, textos, imagens ou código proprietário de Farmasync. A referência informa padrões de UX e apresentação; a marca final deve ser própria/definida pelo tenant.
- Dados reais de clientes, transações ou catálogo de terceiros.
- Garantir conformidade fiscal/regulatória para cada país sem requisitos locais validados.

## Tamanho e partes difíceis

**Tamanho: XL** para SaaS comercializável, devido a multi-tenancy seguro, gestão de membros, catálogo/stock/vendas consistentes e operação multi-país. Uma fatia vertical de onboarding + branding + primeiro tenant é M.

Três riscos principais: (1) isolamento de dados e autorização multi-tenant; (2) concorrência entre vendas e atualização de stock; (3) onboarding e suporte de configuração white-label em vários países. Também precisam de decisão: formatos fiscais locais, backups/exportação e armazenamento de logos.

## Resumo do mapa

- Fluxo central: criar tenant → aplicar marca → convidar equipa → operar lojas, stock e vendas.
- Inventário: 10 ecrãs mapeados e 4 fluxos principais.
- Três partes difíceis: isolamento multi-tenant; vendas/stock consistentes com sincronização offline; personalização e operação fiscal por país.
- Fora do âmbito: integração/processamento de pagamentos, armazenamento de receitas e cópia de código/ativos da referência.
- Estado: cadastro, stock/lotes, venda online/offline, histórico, convites, branding, caixa, compras e relatórios implementados. Supabase local e staging aplicam migrations 00–22; `db:lint` local passou (2026-12-09). Pendências: SMTP cloud, backup/restauração ensaiada, revisão RLS e validação em dispositivos.
