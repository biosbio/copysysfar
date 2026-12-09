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
- Auth `Site URL` e redirects configurados para o staging local: `http://localhost:5173` e `http://127.0.0.1:5173/**`.
- Ainda não há frontend público nem SMTP personalizado. O provedor padrão do Supabase permanece sujeito às restrições da plataforma.

## Executar a aplicação contra staging

As variáveis do projeto ficam no arquivo local ignorado pelo Git `.env.sasfarma.local`. Para iniciar o Vite no modo staging:

```powershell
npm run dev -- --mode sasfarma
```

O comando padrão `npm run dev` continua usando o Supabase local em Docker, configurado em `.env.local`. Não versionar arquivos `.env*` nem colocar `service_role`/secret keys no frontend.

## Convites — próximos passos

Os secrets da Edge Function `APP_URL` e `APP_ALLOWED_ORIGINS` estão limitados a `localhost:5173` para teste manual local. A configuração Auth local está alinhada; origem pública e redirects finais dependem da publicação do frontend. Convites reais ainda não foram enviados.

Antes de validar entrega externa:

1. Configurar SMTP de Auth no painel Supabase usando um remetente verificado.
2. Configurar `Site URL` e os redirect URLs permitidos para a origem pública do app.
3. Atualizar os secrets `APP_URL` e `APP_ALLOWED_ORIGINS` com a origem definitiva.
4. Criar ou registrar uma conta owner e uma farmácia/loja de teste no staging.
5. Enviar um convite para um endereço autorizado, aceitar o link e conferir membership e auditoria.

O teste local `npm run test:invite:local` cobre TOTP AAL2, envio/captura via Mailpit, aceitação e auditoria, mas não substitui o teste SMTP cloud.

## Antes de produção

- Validação local de dump e restauro PostgreSQL passou numa base temporária isolada: 20 tabelas públicas, 10 usuários Auth, 6 metadados Storage e 23 migrações tinham contagens iguais antes/depois. Isto não cobre os ficheiros binários do Storage, cifra `age`, envio S3 ou retenção.
- Criar projeto de produção separado; o staging não deve receber dados reais de clientes.
- Validar RLS e MFA com usuários cloud de cada papel.
- Configurar backup externo/S3 e executar ensaio completo de restauro, incluindo os ficheiros Storage.
- Definir domínio, redirects, monitoramento, alertas e política de retenção.
