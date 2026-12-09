# Bugs observados

## Resolvidos durante a rodada de QA (2026-12-09)

- **Acessibilidade de login e alertas (axe, sério/moderado):** página de login não tinha H1 visível em mobile; texto de rodapé tinha contraste insuficiente; container de notificações usava `aria-label` num elemento genérico. Corrigido com H1, contraste maior e região nomeada.
- **Acessibilidade do perfil (axe, sério):** termos `dt`/`dd` estavam aninhados em wrappers adicionais incompatíveis com a estrutura do `dl`; pares foram reorganizados como grupos diretos.
- **Limpeza dos dados E2E:** vendas mantêm referência restritiva aos itens e produtos; teardown não removia os registros dependentes. Agora exclui filhos primeiro e limpa uma seed anterior se uma execução for interrompida.
- **Reconciliação offline no teste:** a asserção somava também a venda do fluxo de caixa. A verificação passou a comparar a contagem anterior e posterior ao checkout offline, comprovando que apenas uma nova venda foi criada.
- **Convites — erro interno (TypeError):** a Edge Function chamava `getClaims()` sem passar o JWT, apesar de o cliente não persistir sessão. Agora extrai o bearer token e o passa explicitamente a `getUser` e `getClaims`; teste local completo com TOTP/Mailpit confirmou o fluxo.

## Estado atual

Nenhum bug permanece aberto a partir dos 9 cenários automatizados aprovados. Cenários fora da automação constam em `replica/test-plan.md`; aprovação local não certifica configuração cloud ou operação em dispositivo físico.
