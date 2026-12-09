# Requisitos do produto — sistema SaaS para farmácias

Este documento consolida as decisões do proprietário registadas na conversa e no ficheiro `DOCUMENTAÇÃO.txt`. O texto antigo também contém respostas produzidas por outra IA: essas recomendações não são tratadas como decisões automáticas. Itens marcados **A confirmar** continuam abertos.

## 1. Produto

Aplicação web SaaS para revenda a várias farmácias. O núcleo é partilhado; cada cliente configura a identidade visual e os seus dados ficam isolados. A farmácia pode alterar logótipo, fotografia e dados de marca sem gerar uma versão de código separada.

## 2. Mercado e capacidade

- País de partida: Guiné-Bissau.
- Meta inicial: pelo menos três farmácias no primeiro ano.
- Planeamento de capacidade pedido pelo proprietário: até 1 milhão de unidades vendidas por farmácia/ano. Validar esta estimativa com os primeiros clientes e medir linhas por venda, lojas e terminais.
- Maioria das lojas pode ficar sem internet. POS offline é requisito prioritário.
- Suporte: a farmácia entra em contacto e combina atendimento no mesmo dia ou agendado.

## 3. Decisões técnicas

- PostgreSQL no desenvolvimento local; PostgreSQL gerido no Supabase quando o primeiro cliente justificar a operação cloud.
- O proprietário tem PostgreSQL instalado e Docker disponível.
- Não usar Firebase/Firestore como banco de negócio na nova arquitetura relacional. O SDK Firebase foi removido do app principal; Auth e onboarding agora usam Supabase. A base Supabase local foi iniciada e as migrations 00–22 passaram no lint em 2026-12-09; falta validar ambiente cloud.
- Multi-tenant desde o primeiro schema; PostgreSQL RLS em todas as tabelas de tenant.
- Cópias automáticas cifradas e recuperação testada. A retenção pedida é de três versões; recomenda-se combinar versões recentes com cópias semanais/mensais antes de produção.

## 4. Dados e privacidade

- Não guardar receitas médicas, imagens de receitas, diagnóstico ou conteúdo clínico.
- Guardar apenas os dados mínimos necessários de operação e venda.
- Dados pessoais do cliente da farmácia são opcionais e limitados: nome, contacto e data de nascimento opcional.
- Farmácias não podem consultar dados umas das outras, nem por API, relatório, exportação ou ficheiro.
- Cada pessoa usa a própria conta; evitar contas partilhadas.

## 5. Perfis

| Papel | Permissões de partida |
| --- | --- |
| Owner/Admin da farmácia | Configuração, marca, equipa e visão completa do tenant |
| Manager | Lojas, stock, compras, relatórios e fecho de caixa |
| Pharmacist | Operações autorizadas da farmácia, sem guardar receita no sistema |
| Cashier/Técnico | PDV e consulta de stock; sem gestão de utilizadores ou alterações privilegiadas |
| Viewer | Leitura limitada por loja |
| Suporte interno | Sem acesso permanente; eventual acesso assistido futuro requer autorização temporária e auditada |

Permissões finais por função e por loja **a confirmar com uma farmácia piloto**.

## 6. Funcionalidades

### Cadastro e personalização por farmácia

- Criar tenant, primeira conta owner e configuração básica.
- Nome comercial/legal, identificação fiscal, contactos e lojas.
- Upload/substituição de logótipo e fotografia; cores e texto de rodapé são opções configuráveis.
- Sugestão inicial da documentação: PNG/JPG (logo também SVG), até 2 MB, pré-visualização, validação real de formato, metadados removidos quando aplicável e versões. Validar limites com os formatos reais usados pelos clientes.
- Só owner/admin muda a marca. Alterações ficam em auditoria.
- Documentos antigos devem preservar os dados/versão visual usados no momento da emissão.

### Stock e inventário

- Produtos com SKU/código interno, código de barras, nome, categoria, custo e preço de venda.
- Estoque por loja e lote; lote e validade; alertas configuráveis para stock mínimo e produtos a expirar.
- Entradas, saídas, devoluções e ajustes com motivo, utilizador e data.
- Bloquear produto vencido e venda sem stock, após validar política com o cliente piloto.
- Inventário físico e comparação: prioridade seguinte.

### PDV e pagamentos

- Carrinho com um ou mais itens; método(s) de pagamento definidos pela farmácia.
- Moeda XOF, valores inteiros sem centavos.
- Métodos base: dinheiro, cartão, Orange Money e Mobile Money. O rótulo de Mobile Money pode identificar Teletaku/PSI conforme a farmácia configurar e confirmar.
- Cartão é processado numa máquina física. Orange/Mobile Money são recebidos na aplicação do provedor. O sistema não chama APIs nem inicia pagamento.
- O vendedor confirma manualmente que recebeu. Não guardar número completo de cartão, PIN, senha, OTP ou credenciais de carteira.
- Pagamento misto é desejável, condicionado a confirmar o fluxo de caixa e reconciliação.
- Cancelamento/estorno nunca apaga a venda original: exige motivo, responsável e auditoria.
- Emissão fiscal, recibo e numeração dependem de validação local (ver pendências); não prometer conformidade fiscal antes disso.

### Clientes, fornecedores, compras e relatórios

- Cliente é opcional e recolhe só nome/contacto/data de nascimento opcional.
- Fornecedores, encomendas, receção e custo por lote.
- Relatórios: vendas por período/método, produtos mais vendidos, stock parado/baixo, validade, margens e fecho diário; exportação Excel/PDF é necessária para lançamento completo.
- Relatórios por loja e tenant, respeitando papel.

## 7. Idiomas e moeda

- Português é o idioma principal.
- Inglês e Francês são opções; crioulo está fora da primeira fase.
- XOF (franco CFA da CEDEAO) é a moeda inicial.

## 8. Segurança e operação

Requisitos obrigatórios de lançamento estão em [SECURITY.md](SECURITY.md). Incluem isolamento testado em RLS, MFA de administradores, HTTPS, auditoria, gestão de segredos, backup cifrado/restauro, proteção de uploads e fluxo de incidentes.

## 9. Critérios de aceitação iniciais

1. Uma conta nova cria uma farmácia e owner de forma idempotente; outro tenant não consegue ver nem inferir os dados dela.
2. Owner muda nome, logo e fotografia; um membro sem permissão recebe negação e a alteração é auditada.
3. Farmácia A não consegue ler, inserir, alterar, eliminar nem exportar dados da farmácia B por chamadas diretas à API.
4. PDV offline regista uma operação com identificador único; reenvio não duplica venda; divergência de stock fica explícita para revisão.
5. Nenhum caminho de pagamento pede ou persiste dados completos do cartão ou credenciais de carteira.
6. Não existe tabela nem campo para armazenar imagem/texto da receita ou diagnóstico.
7. Uma venda preserva os preços e nomes originais dos produtos e seus pagamentos manuais.
8. Backup de uma base de teste é restaurado num ambiente isolado dentro da janela operacional definida.

## 10. Questões em aberto antes de piloto/produção

- Requisitos fiscais, recibos, séries/numeração e eventual certificação na Guiné-Bissau, com DGCI/contabilista local.
- Se venda fiscal será emitida pelo produto, impressora externa ou sistema já usado pela farmácia.
- Papéis e restrições finais por função/loja.
- Confirmação do identificador de comprovativo de Orange Money, Teletaku e PSI; PSI só entra como opção configurável se o cliente usar.
- Política de venda sem internet, divergência de estoque, relógio incorreto, troca de terminal e restauração local.
- Região Supabase, latência, meios de pagamento dos serviços de nuvem e local de armazenamento dos dados.
- Prazo de retenção e eliminação, contratos, privacidade e responsabilidades legais. O documento-base contém alegações legais geradas por IA; confirmar com profissional guineense.
- Branding: campos obrigatórios, formato/fonte de fotos, limites de upload e domínio personalizado.
- Modelo comercial SaaS: planos, cobrança do cliente e suspensão por inadimplência. Nenhuma cobrança é processada dentro do PDV nesta versão.
