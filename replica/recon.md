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
| S03 | Painel | `/app` | Resumo da operação da farmácia | navegação autenticada, conteúdo do painel | carregando, sem dados |
| S04 | Lojas | `/app/loja` | Consultar lojas da farmácia | lista/estado vazio | dados do tenant; permissões aplicadas |
| S05 | Criar loja | `/app/lojas/nova` | Adicionar uma unidade | formulário de loja | validação; cadastro persistente |
| S06 | Produtos | `/app/produtos` | Criar e consultar catálogo e stock inicial | formulário, upload de imagem, cards e código de barras | sem loja; sem permissão; catálogo vazio; erro de upload |
| S07 | PDV | `/app/pdv` | Registar uma venda com confirmação manual | pesquisa de produto, carrinho, métodos de pagamento | carrinho vazio, venda demo, confirmação manual; persistência pendente |
| S08 | Perfil | `/app/perfil` | Ver dados e papel do utilizador | cartão de perfil | autenticado |
| S09 | Configuração da farmácia | a criar | Definir identidade visual e dados do tenant | nome, logo, cores, moeda, dados fiscais | primeira configuração, edição, validação |
| S10 | Utilizadores e convites | a criar | Adicionar membros e atribuir papéis | lista, convite, seletor de papel | vazio, convite pendente, erro/permissão |
| S11 | Administração geral | `/app/gestao` | Administrar tenants, lojas e acessos | criação de farmácia, seletor de tenant, edição de lojas, vínculo de contas | sem tenants, tenant selecionado, conta existente, conta não cadastrada, permissão negada |

## Fluxos principais

**F01 — Criar farmácia e personalizar**
S01 → S02 (registo) → criar tenant e utilizador proprietário atomicamente → S09 → S03. O proprietário recebe acesso apenas ao tenant criado.

**F02 — Associar equipa**
S03 → S11 → selecionar farmácia/loja → vincular conta já cadastrada → perfil recebe papel e escopo de loja. Convites e cadastro Auth pelo admin ainda não existem.

**F03 — Configurar operação**
S03 → S05 → S06 → criar produto, foto, barcode/SKU, preço XOF e stock inicial → consultar cards do catálogo. Ajustes de stock, lotes e validade ainda não existem.

**F04 — Registar venda**
S03 → S07 → pesquisar/adicionar artigos → selecionar dinheiro/cartão/Orange Money/Mobile Money → vendedor confirma recebimento fora do sistema → guardar venda e atualizar stock numa operação consistente. Hoje é apenas demonstração; não há gravação.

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
| Convite | id, tenantId, email, papel, lojaId, token/hash, estado, validade | necessário para SaaS; ainda não implementado | média |

Decisão de modelagem: todos os dados operacionais pertencem a um `tenantId`; a loja pode restringir acesso adicional. O isolamento por tenant é obrigatório também no servidor/regras, nunca apenas na interface. Branding é configuração por tenant e não altera o domínio nem o código do produto.

## Matriz de funcionalidades

Ver `features.csv`. O clone começa com funcionalidades em falta marcadas `no`.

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
- Próximo passo: `/replica-design` para definir tokens/componentes da marca própria; depois construir a fatia vertical em PostgreSQL/Supabase.
