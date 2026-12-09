# Staging Supabase — Saasfarmabis

Estado verificado em 2026-12-09.

## Projeto

- Organização: FARMABIS (`raghdqooctgpjtxzuvat`).
- Projeto: `Saasfarmabis`.
- Região: Paris, França (`eu-west-3`).
- Project ref: `kvpahdmcpwzzigkuisgt`.
- Estado: ativo.
- As migrations `20261209000000`–`20261209000022` (23 no total) foram aplicadas e conferidas no histórico remoto.
- Edge Function `invite-member` publicada. A preflight CORS de `http://localhost:5173` respondeu 200; chamada sem sessão foi rejeitada com 401.

## Executar a aplicação contra staging

As variáveis do projeto ficam no arquivo local ignorado pelo Git `.env.sasfarma.local`. Para iniciar o Vite no modo staging:

```powershell
npm run dev -- --mode sasfarma
```

O comando padrão `npm run dev` continua usando o Supabase local em Docker, configurado em `.env.local`. Não versionar arquivos `.env*` nem colocar `service_role`/secret keys no frontend.

## Convites — próximos passos

Os secrets da Edge Function `APP_URL` e `APP_ALLOWED_ORIGINS` estão limitados a `localhost:5173` para teste manual local. Convites reais ainda não foram enviados.

Antes de validar entrega externa:

1. Configurar SMTP de Auth no painel Supabase usando um remetente verificado.
2. Configurar `Site URL` e os redirect URLs permitidos para a origem pública do app.
3. Atualizar os secrets `APP_URL` e `APP_ALLOWED_ORIGINS` com a origem definitiva.
4. Criar ou registrar uma conta owner e uma farmácia/loja de teste no staging.
5. Enviar um convite para um endereço autorizado, aceitar o link e conferir membership e auditoria.

O teste local `npm run test:invite:local` cobre TOTP AAL2, envio/captura via Mailpit, aceitação e auditoria, mas não substitui o teste SMTP cloud.

## Antes de produção

- Criar projeto de produção separado; o staging não deve receber dados reais de clientes.
- Validar RLS e MFA com usuários cloud de cada papel.
- Configurar backup externo e executar restauração em projeto isolado.
- Definir domínio, redirects, monitoramento, alertas e política de retenção.
