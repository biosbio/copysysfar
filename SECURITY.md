# Base de segurança do produto

Este é um plano de requisitos para orientar o desenvolvimento, não uma certificação de que a aplicação atual já cumpre estes controlos. Não ligar dados reais até fechar a RLS e os fluxos de autenticação.

## Dados e tenants

- PostgreSQL RLS em todas as tabelas expostas pela API; política deny-by-default.
- `tenant_id` em cada entidade de negócio, com chaves estrangeiras compostas para impedir relações entre tenants.
- O tenant autorizado é obtido da associação do utilizador autenticado; nunca confiado a partir de um campo enviado pelo browser.
- Testes RLS positivos e negativos: membros do tenant A tentam ler/escrever B usando chamadas diretas, filtros manipulados, joins, views, RPCs, contagens e exportações.
- Chave Supabase `service_role` apenas no servidor confiável; nunca no frontend, app offline ou repositório.
- Todas as funções `SECURITY DEFINER` devem fixar `search_path`, validar `auth.uid()`, ter permissões de execução restritas e ser revisadas contra escalada de papel.

## Identidade e sessões

- Supabase Auth; senha não é armazenada pela aplicação.
- MFA obrigatório para owner/admin; sessão pode ser revogada e conta desativada imediatamente.
- Rate limit e mensagens que evitem enumeração de conta no login/recuperação.
- Convites com uso único, validade, email normalizado e papel atribuído pelo admin; utilizador não escolhe papel privilegiado para si.
- Uma pessoa por conta. Rever sessões e membros ativos periodicamente.

## Permissões

- Menor privilégio por papel e por loja.
- Ações de alto impacto: alterar papel, suspender utilizador, mudar dados legais, ajustar stock, mudar preço, fechar caixa, anular venda e exportar.
- Logs de auditoria append-only para utilizadores comuns, com actor, tenant, entidade, ação, motivo e timestamp. Nunca pôr senha, token, OTP, cartão completo ou receita nos logs.
- Suporte sem acesso permanente: ativação por consentimento expresso, escopo e prazo definidos; registo de início/fim e ação executada.

## PDV offline

- IndexedDB separada por tenant/terminal, com dados locais mínimos e política de expiração.
- Dispositivo com conta de sistema restrita, bloqueio automático e disco cifrado.
- UUID idempotente por operação; sincronização autenticada, reenvio seguro e tratamento visível de conflito.
- Nunca assumir que a confirmação local equivale a sincronização ou liquidação digital. Operador confirma o recebimento externo.
- Plano de perda/roubo do equipamento: revogar credenciais, invalidar sessão e recuperar fila local de forma controlada.

## Pagamentos e dados pessoais

- Não integrar API de pagamento no escopo inicial.
- Nunca recolher PAN completo, CVV, PIN, senha da carteira, OTP ou segredo de Orange/Mobile Money.
- Guardar apenas método, valor, ator/hora de confirmação e referência mínima do comprovativo se o processo do cliente exigir.
- Não armazenar receitas, diagnósticos, imagem clínica ou texto médico.
- Contacto e nascimento de clientes são opcionais; definir retenção, exportação e eliminação antes da operação real.

## Ficheiros e web

- Upload privado por caminho de tenant; verificar MIME real, tamanho e conteúdo; nomes aleatórios; não permitir execução; gerar versões de imagem e remover metadados de localização quando aplicável.
- Checar autorização do tenant também em downloads e URLs assinadas; expiração curta para links privados.
- HTTPS, HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, restrição de framing, cookies seguros quando aplicável, CORS e redirect URLs explícitos.
- Escapar conteúdo renderizado; não injetar HTML de cliente diretamente no DOM.
- Validar parâmetros e entradas no servidor/DB; consultas parametrizadas e constraints; limites de tamanho/paginação.

## Segredos e cadeia de software

- Separar desenvolvimento, staging e produção. `.env` e ficheiros de chave fora do Git.
- Credenciais/URLs públicas não são confundidas com segredos; rodar chaves após suspeita de exposição.
- Atualizar dependências, rever advisories, fixar lockfile e remover pacotes não usados.
- CI bloqueia build, lint, teste de RLS e detecção de segredos antes de release.
- Fazer revisão de alterações SQL; aplicar migrações reproduzíveis, nunca editar manualmente apenas o banco remoto.

## Backup, disponibilidade e resposta

- Backup diário cifrado, cópia fora do fornecedor e retenção acordada. A política de só três cópias pode não permitir voltar a um estado anterior a corrupção descoberta tarde; preservar cópia semanal/mensal se o custo permitir.
- Testar restauração pelo menos mensalmente; guardar resultado, duração e responsável.
- Monitorar indisponibilidade, falhas de sincronização, permissões negadas em massa, tentativas de login e exportações incomuns sem registar conteúdo sensível.
- Incidente: conter/revogar, preservar evidência, avaliar escopo, informar farmácias conforme contrato/lei, recuperar de backup limpo e documentar causa/correção.
- Definir RPO/RTO e nível de suporte após piloto, sem prometer disponibilidade ainda não medida.

## Portão de lançamento

Antes de dados reais: revisão independente das políticas RLS, teste multi-tenant automatizado, MFA administrativo, cabeçalhos web, revisão de secrets/dependências, teste de upload, transação de venda/stock, fluxo offline com reconciliação, restauração de backup e validação dos requisitos fiscais/contratuais locais.
