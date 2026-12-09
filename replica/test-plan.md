# Plano de verificação — Farmabis

Build: local, migrations `20261209000000`–`20261209000022` · Data: 2026-12-09 · Ambiente: Supabase local Docker + Vite preview do build + Chromium.

Os testes automatizados criam duas farmácias sintéticas, contas de cada papel e imagens de teste. `globalTeardown` apaga tenants, contas e arquivos criados. Não usar credenciais ou dados reais neste conjunto.

| Caso | Fluxo | Tipo | Passos | Resultado esperado | Automação | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| F01-H1 | Página pública/acesso | feliz | Abrir `/`, seguir para `/login` e inspecionar os campos | Página e formulário visíveis, rotulados e acessíveis | E2E + axe | Aprovado; incluído em 9/9 em 2026-12-09 |
| F01-E1 | Página pública | responsivo | Conferir 360, 390, 768 e 1280 px | Sem overflow horizontal e sem violações axe | E2E + axe | Aprovado nos quatro viewports; 9/9 |
| F02-N1–N4 | Isolamento entre tenants/filiais | negativo | Os seis papéis consultam recursos de B e outra filial; tentam escrita, dashboard, checkout, imagem e gestão de membro de outra loja | Nenhum acesso fora do escopo; owner respeita MFA AAL2 e admin respeita a loja atribuída | E2E/PostgREST/Storage | Aprovado para owner, admin de filial, manager, pharmacist, cashier e viewer; AAL1 negado para funções administrativas; suíte completa 9/9 |
| F03-E1 | Interface autenticada | responsivo | Abrir dashboard, lojas, produtos, PDV, vendas, relatórios, compras, caixa e perfil em 375/768 px | Sem overflow e sem violações axe | E2E + axe | Aprovado em 9 rotas × 2 viewports; 9/9 |
| F04-E1 | POS offline | edge | Carregar catálogo, desconectar, registrar venda confirmada, recarregar offline e reconectar | Fila persiste; a venda sincroniza uma vez e sai da fila | E2E/IndexedDB | Aprovado; diferença de contagem usa baseline isolado; 9/9 |
| F05-H1 | Caixa | feliz + negativo | Tentar dinheiro sem sessão, abrir sessão, vender e fechar contando o saldo | Primeira venda negada; segunda entra na sessão; diferença calculada | E2E/UI + DB | Aprovado; recusa HTTP 400 esperada e reconciliação conferida; 9/9 |
| F06-H1 | Compras e relatórios | smoke | Abrir rota autenticada em desktop e mobile | Conteúdo carregado, sem erro visual/overflow | E2E + axe | Aprovado junto de F03 nas rotas Compras e Relatórios; 9/9 |
| F07-M1 | Convite | integração | Owner com TOTP AAL2 chama Edge Function, recebe email SMTP, abre link, confirma email e aceita membership | Destinatário confirma email; membership fica ativo e auditado | E2E local/Mailpit + staging | Aprovado localmente; função publicada e endpoint protegido/CORS verificados; SMTP externo e convite real pendentes |
| F08-M1 | RLS completo | segurança | Repetir matriz por cada papel, RPC, Storage, relatório e exportação em tenants/lojas distintos | Nenhum acesso fora do escopo | E2E + manual | Seis papéis aprovados nos cenários transversais automatizados; falta cobertura de todos os recursos e rotas de relatório/exportação |
| F09-M1 | Backup/restauro | recuperação | Executar workflow, restaurar para Supabase isolado e validar Auth, RLS e Storage | Dados e imagens recuperados dentro do RPO/RTO acordado | Manual/cloud | Bloqueado por destino e credenciais |

### Casos manuais restantes

- Autenticação: confirmação de email, recuperação e MFA em staging; senha errada, sessão expirada e refresh.
- Inventário/compras: criar produto com acentos/emoji, upload inválido/grande, lote vencido, custo, receção duplicada e ajuste negativo.
- Equipe: convite expirado/revogado, conta já existente, papel inválido e administração de outra filial.
- POS: clique duplo, troca de preço/stock durante venda, perda de rede durante request, terminal concorrente, mudança de utilizador e conflito sem resolução.
- Teclado/leitor de ecrã, zoom, tablet/telefone físico, portrait/landscape e conexão intermitente prolongada.
- Restauração: medir duração, volumes, RPO/RTO e conferir cadeia de email e links Storage no ambiente restaurado.

### Execução local — 2026-12-09

- `npm run test:e2e`: **9 aprovados, 0 falhas** após ampliar a matriz de segurança a todos os papéis; duração 1,8 min, Chromium headless, Supabase local em Docker e Vite preview.
- A suíte cria dados sintéticos isolados para dois tenants e apaga registros, contas e imagens no teardown. A limpeza dos fixtures foi verificada.
- `F02` percorre os seis papéis, as barreiras de filial para `admin`, e AAL1/AAL2 para operações owner/admin. O JWT AAL2 é assinado localmente para exercitar a policy; MFA real continua a ser validado em staging.
- `F03` cobre 9 rotas autenticadas a 375 e 768 px e axe; `F01` cobre a landing em 360/390/768/1280 px e o login.
- `F07`: `npm run test:invite:local` passou com MFA TOTP real do Supabase local, entrega SMTP para Mailpit, verificação do link, ativação do papel `cashier` e evento de auditoria. O script remove tenant e contas sintéticos.
- Esta evidência não cobre aparelhos físicos, provedor SMTP externo/staging, falhas prolongadas de rede ou restauração de um backup real.
