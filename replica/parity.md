# Paridade funcional e trabalho restante

Revisão: 2026-12-09. O código foi revisto contra migrations, telas e scripts. Esta matriz separa implementação local de implantação e validação em ambientes reais.

## Resultado

- **Requisitos obrigatórios completos em código/local: 12 de 18.** Os seis restantes estão parcialmente implementados ou aguardam configuração/validação externa.
- **Requisitos opcionais completos: 7 de 9.** Auditoria abrangente está parcial e idiomas inglês/francês ainda não foram adicionados. O gateway de pagamento segue fora do escopo.
- **Backend:** Supabase local em Docker ativo e lint sem erros. Staging `Saasfarmabis` criado em Paris (`eu-west-3`), ref `kvpahdmcpwzzigkuisgt`; as 23 migrations foram aplicadas e `invite-member` foi publicada.
- **Frontend:** `npm run build` aprovado; `npm run lint` terminou com código 0 e sem avisos.
- **QA local:** `npm run test:e2e` aprovado (9/9) em Chromium; RLS do cenário de gerente, login/acessibilidade, 9 rotas autenticadas responsivas, POS offline e caixa cobertos.
- SMTP local/Mailpit foi validado. Auth e secrets de convite no cloud aceitam apenas localhost; não há SMTP externo, frontend público/redirects finais, teste com destinatário real, teste em terminais físicos ou destino externo de backup configurados.
- Procedimento e estado do staging: [cloud-staging.md](cloud-staging.md).

## Seis requisitos obrigatórios ainda não fechados

1. **Isolamento multi-tenant — papéis principais validados localmente; cobertura de recursos ainda parcial.** Testes E2E percorrem owner, admin de filial, manager, pharmacist, cashier e viewer: isolamento entre tenants, estoque de filial, escrita forjada, dashboard, checkout legado/seguro e Storage. Owner/admin foram verificados sem AAL2 e com claim AAL2 assinado localmente; admin não lê nem altera membro de outra filial. Falta cobrir todos os recursos/RPCs, relatórios e exportações e validar MFA real em staging.
2. **Convites — fluxo local aprovado; implantação cloud feita, envio real pendente.** Owner autenticado com TOTP AAL2 enviou convite via Edge Function local; SMTP entregou ao Mailpit; link confirmou o destinatário e ativou o papel; auditoria registrada. `invite-member` está publicada no staging e valida explicitamente o JWT. Falta configurar SMTP de Auth, publicar a URL pública e ampliar a allowlist; depois repetir com destinatário real.
3. **Responsividade — validada em Chromium, pendente em hardware.** axe e overflow foram verificados na landing em 360/390/768/1280 px e em 9 rotas autenticadas em 375/768 px. Falta teclado/leitor de ecrã, zoom e conferência em telefones/tablets reais.
4. **PDV offline — fluxo principal aprovado localmente; conflito parcial.** E2E provou catálogo cacheado, venda enfileirada, persistência após reload offline e uma única sincronização ao reconectar. IndexedDB mantém estado por tenant/loja e sinaliza divergências para revisão. Falta decisão gerencial para resolver/cancelar divergências sem perder reconciliação de caixa/stock, além de rede intermitente prolongada e recuperação/atualização em dispositivos reais.
5. **Supabase cloud — parcial.** Staging foi criado e migrado em Paris; o modo Vite `sasfarma` aponta para ele e a função de convites está implantada. Produção separada, URL pública, redirects de Auth, SMTP e validação de políticas com usuários cloud ainda faltam.
6. **Backups/restauro — scripts corrigidos e restore lógico validado localmente.** O backup agora usa `supabase db dump` em três ficheiros (`roles.sql`, `schema.sql`, `data.sql`), evitando tentar restaurar funções internas de `realtime`. Os três foram restaurados numa base Supabase local temporária com `supabase_admin`; contagens conferidas: 20 tabelas públicas, 10 utilizadores Auth e 6 registos `storage.objects`, iguais à origem. A cópia dos ficheiros binários, cifra `age`, upload/retention S3 e ensaio completo cloud continuam pendentes por falta de destino e credenciais externos.
## Preparação adicional antes de produção

- Lint local não substitui testes de autorização, revisão MFA/email em staging, análise de uploads, alertas e ensaio do plano de incidentes.
- Falta confirmar recibos/fiscalidade, privacidade, retenção e contratos com uma farmácia piloto na Guiné-Bissau.

## Opcionais pendentes

- **Auditoria completa — parcial:** vendas, estornos, ajustes, membros, marca, compras, caixa e exportações gravam eventos; falta conferir cobertura total e consultar trilhas em cenários de erro.
- **Idiomas adicionais — pendente:** a interface permanece em português; inglês e francês continuam opcionais.
- **Relatórios PDF:** há impressão do navegador, que permite guardar em PDF; não há geração XLSX nem PDF com layout próprio.
- **Cobrança/gateway:** explicitamente fora do escopo atual; pagamentos continuam confirmados manualmente no PDV.

## Implementado localmente

- Onboarding transacional do tenant, owner e loja principal; MFA TOTP exigido no app para owner/admin.
- Gestão de lojas, membros existentes, convites, papéis, escopo por loja e suspensão/revogação auditadas.
- Branding por tenant com nome, cores, rodapé, logo e foto; contraste da cor primária validado.
- Catálogo, imagens privadas, XOF, stock, lotes/validade, FEFO, ajustes auditados e código de barras.
- PDV online/offline, métodos externos, sessão obrigatória para dinheiro, histórico e estorno com motivo.
- Compras e fornecedores com recebimento atômico de pedido, lote, custo e stock.
- Dashboard por loja, relatórios com margem rastreável, alertas, CSV/impressão, exportação JSON auditada.
- Workflow de backup automatizado preparado; requer credenciais e destino para ativação.

## Próximas ações para concluir os itens parciais

1. Configurar SMTP de Auth, publicar o frontend e trocar Site URL, redirects e `APP_URL`/`APP_ALLOWED_ORIGINS` de localhost pela origem pública; validar convite com um usuário real. Migrations e Edge Function já estão implantadas.
2. Executar matriz de autorização com contas de cada papel e tenants/lojas distintos; cobrir tabelas, RPCs, Storage e exports.
3. Configurar o bucket S3 e credenciais, bem como o destinatário `age`; executar o workflow diário, testar cópia dos ficheiros Storage e restaurar em projeto isolado para medir RPO/RTO.
4. Verificar POS offline e responsividade em dispositivos reais e registar os resultados.
5. Confirmar requisitos fiscais, privacidade e fluxo operacional com a farmácia piloto.

## Evidência automatizada local

- Execução `npm run test:e2e` em 2026-12-09: 9/9 aprovados; relatório detalhado em [test-plan.md](test-plan.md), problemas corrigidos nesta rodada em [bugs.md](bugs.md).
- A matriz automatizada é uma primeira verificação do papel de gerente e não substitui revisão para todos os papéis nem configuração/staging cloud.

O checkout direto da RPC legada foi revogado; `complete_sale_checked` agora aplica snapshots e exige sessão para dinheiro. Administradores de filial ficam limitados à sua loja ao gerir membros. Exportação de tenants filtra pelo identificador correto. Migrações locais e comandos de verificação preservaram os dados locais existentes.
