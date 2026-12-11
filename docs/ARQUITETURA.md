# Arquitetura e decisões

## Visão geral

Monólito modular em **Next.js (App Router) + TypeScript strict**, PostgreSQL via **Prisma** (migrations versionadas), validação com **Zod** no servidor, UI com **Tailwind** e **Radix** (diálogos acessíveis).

```
src/
  app/                 rotas (páginas, server actions, route handlers /api)
  components/          UI (ui/, field/, measurements/, layout/, forms/)
  lib/                 infraestrutura: db, env, datas, dinheiro, CSV, logs, rate limit, erros
  modules/             domínio — serviços chamados por actions E por rotas
    identity/          auth (Better Auth), contexto, papéis, convites, membros
    contracts/         clientes, contratos, itens, tarifas, obras, equipamentos, alocações
    field/             apontamentos: regras puras (rules.ts) + serviço
    reviews/           aprovação, devolução, reabertura, lote
    measurements/      cálculo puro (calc.ts), serviço, escopo, PDF, CSV
    files/             validação, armazenamento (local/S3), upload/download, limpeza
    reports/           painel e relatórios (SQL)
    audit/             trilha de auditoria
    notifications/     adaptador de notificações (log na demo)
prisma/                schema, migrations, seed
tests/                 unit/, integration/ (Postgres real), e2e/ (Playwright)
```

**Regra central:** actions e rotas só resolvem o contexto (sessão + empresa + papel) e chamam os **mesmos serviços** de `src/modules`. Serviços recebem um `ServiceCtx` (sem dependência do Next), validam a entrada com Zod e aplicam escopo de empresa/papel em toda leitura e escrita. Os testes de integração chamam esses serviços diretamente contra PostgreSQL real.

## Multiempresa e acesso

- Toda tabela de negócio tem `orgId`. Relações usam **chaves estrangeiras compostas** `(orgId, id)`, então o banco recusa ligar registros de empresas diferentes.
- A empresa ativa vem do cookie `cm_org`, **revalidado contra `Membership` ACTIVE a cada requisição**; remover o acesso tem efeito imediato (sessões apagadas, alocações encerradas, concessões removidas).
- Papéis: Administrador, Gestor de operação, Operador, Financeiro, Cliente (leitor). Matriz em `modules/identity/permissions.ts`.
  - Operador só vê os próprios apontamentos; gestor vê as obras em que está alocado; financeiro/admin veem a empresa; cliente vê **apenas medições publicadas** dos contratos concedidos.
  - Sem autoaprovação: quem criou não revisa.
  - Valores financeiros só para Admin/Financeiro/Cliente; operador e gestor não veem valores.
- Registro fora do escopo responde **404** (não 403) em serviços, downloads e exportações — não revela existência. Páginas com `loading.tsx` respondem com o conteúdo de "não encontrado" (status 200 por causa do streaming), idêntico ao de um id inexistente.
- Autenticação: Better Auth (e-mail/senha, `disableSignUp`), sessões de 7 dias, cookies `Secure` em staging/produção, prefixo `cm`. Contas só por convite (token aleatório de 256 bits, armazenado como SHA-256, 7 dias, uso único por `UPDATE … WHERE usedAt IS NULL`, revogável).

## Apontamento de campo

- Estados: `DRAFT → SUBMITTED → APPROVED | RETURNED`, `RETURNED → SUBMITTED`, `APPROVED → RETURNED` (reabertura, se não medido), qualquer não-medido → `CANCELLED` (com motivo).
- **Versões congeladas**: ao enviar, a versão é congelada; editar um devolvido cria nova versão. Um trigger no banco impede alterar/apagar versão congelada.
- **Idempotência**: `clientRequestId` (UUID gerado no aparelho) é único por empresa — duplo clique ou reenvio de rede não duplica. Envio repetido da mesma versão é no-op.
- **Concorrência otimista**: `rowVersion` em cada edição; decisões de revisão travam a linha (`FOR UPDATE`) e conferem a versão decidida.
- Validações bloqueantes: data futura, obra sem alocação, item fora do contrato da obra, contrato inativo/fora de vigência, equipamento inativo ou de categoria errada, **sobreposição de equipamento** (contra enviados/aprovados/devolvidos), pausa ≥ duração.
- Pendências (não bloqueiam; exigem justificativa na aprovação e impedem lote): sem foto obrigatória, tarifa ausente, sobreposição do operador, acima do limite do item, horímetro divergente (> max(30 min, 20%)), envio atrasado.

## Medição

- Rascunho por contrato e período (até 93 dias). A prévia classifica cada lançamento: incluído ou excluído **com motivo** (aguardando aprovação, devolvido, já medido, sem tarifa, exclusão manual justificada).
- **Fechamento** (`closeMeasurement`): trava a medição e os lançamentos do período (`FOR UPDATE` em ordem de id, evitando deadlock), recalcula, **confere com o total e a contagem que o usuário viu** (senão, conflito e nova conferência), congela linhas (código, descrição, unidade, tarifa, quantidades, valor), snapshot de cabeçalho e aloca cada lançamento à sua linha.
- **Garantia no banco contra alocação dupla**: índice único parcial `measurement_allocation(fieldEntryId) WHERE releasedAt IS NULL`. Dois fechamentos concorrentes: um vence, o outro recebe conflito (testado).
- Retificação: nova versão (`supersedesId`), que ao fechar libera as alocações da anterior e a marca como `SUPERSEDED`. Medição exportada não é retificada nem cancelada.
- Aceite: registro interno (responsável, data, observação, evidência opcional PDF/imagem), feito pelo financeiro ou pelo cliente no portal. Exportação para faturamento exige aceite.
- Tarifa alterada depois do fechamento não altera a medição: os valores estão congelados nas linhas (testado com PDF/CSV idênticos).

## Dinheiro, quantidades e datas

- Centavos em inteiros (`Int`/`BigInt`), minutos inteiros, quantidades em `NUMERIC(14,4)`; cálculo em **BigInt** com quantidades escaladas por 10⁴ — sem ponto flutuante.
- Instantes em UTC (`timestamptz`); datas operacionais em `DATE`; fuso por empresa (padrão `America/Sao_Paulo`). Exibição em pt-BR/BRL.

## Arquivos

- Chave opaca e privada (`org/<org>/<aleatório>`), nunca servida como estático; download só pela rota autenticada com o mesmo escopo do registro dono.
- Allowlist por **assinatura do conteúdo** (JPEG/PNG/WebP; PDF só como evidência de aceite, sem JavaScript/ações). SVG/HTML recusados.
- Imagens reprocessadas com `sharp` (rotação, limite 2560 px, JPEG): **remove EXIF/GPS**. Nenhuma geolocalização é coletada.
- Registro `PENDING → READY`; `npm run db:cleanup-orphans` remove pendentes antigos. Armazenamento local (volume) ou S3 compatível (bucket privado).

## Segurança operacional

- Server actions com verificação de origem do Next; rotas `POST/DELETE` com verificação explícita de mesma origem.
- Rate limit em PostgreSQL: login (IP e e-mail), convites, aceite de convite e upload; mais o limite do Better Auth em `/sign-in`.
- Cabeçalhos: CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS em staging/produção.
- Logs JSON com request ID; o logger redige chaves sensíveis e o código não registra tokens, senhas, e-mails ou conteúdo de arquivos.
- Auditoria append-only (trigger impede UPDATE/DELETE).
- O build não recebe segredos: banco e auth são inicializados no primeiro uso; a configuração é validada no boot (`src/instrumentation.ts`).

## Observabilidade

- `GET /api/health/live` (processo) e `GET /api/health/ready` (banco, todas as migrations esperadas pelo build aplicadas, armazenamento gravável).
- `GET /api/metrics` (formato Prometheus) protegido por `METRICS_TOKEN`.

## Decisões e alternativas descartadas

| Decisão | Motivo |
| --- | --- |
| Monólito modular | Um time pequeno, um deploy; fronteiras por módulo permitem extrair depois. |
| Serviços independentes do Next | Testáveis com banco real sem servidor; actions e API compartilham regras. |
| Garantias críticas no banco (FK composta, exclusão de sobreposição de tarifa, índice parcial, triggers) | Aplicação sozinha não resiste a concorrência nem a bugs futuros. |
| Rate limit em Postgres | Sem Redis na demo; suficiente para uma instância. Com várias instâncias, continua correto (estado compartilhado). |
| PDF com pdfkit | Texto pesquisável, controle de paginação/cabeçalho repetido, sem navegador headless no servidor. |
| Sem fila offline | Sincronização offline robusta exige resolução de conflitos e testes específicos; foi entregue rascunho local + proteção, e documentada a limitação. |

## Observações para manutenção

- `prisma migrate dev` não conhece objetos criados em SQL na migration `integrity` (exclusão, índice parcial, CHECKs, triggers) e pode propor removê-los num diff. Revise toda migration gerada e apague esses `DROP`.
- Ao criar migration nova, acrescente o nome em `src/lib/migrations.ts` (um teste unitário falha se esquecer).
