# Campo & Medição

SaaS B2B, mobile-first, para operação em campo e medição de serviços — começando por **terraplenagem** (hora de máquina, viagem, m³, diária), com o mesmo modelo servindo a locadoras e manutenção industrial.

**Fluxo:** obra/contrato → apontamento em campo (com foto) → aprovação do gestor → boletim de medição → conferência do cliente → exportação para faturamento.

> Nome provisório, centralizado em `src/lib/brand.ts`. Documentos: [Plano](docs/PLANO.md) · [Arquitetura](docs/ARQUITETURA.md) · [Implantação](docs/DEPLOY.md).

## Como rodar

### Docker (recomendado — banco novo, migração e app)

```bash
cp .env.example .env
```

No `.env`, preencha `POSTGRES_PASSWORD` e `BETTER_AUTH_SECRET` (gere com `openssl rand -base64 48`) e mantenha `APP_ENV=demo`.

```bash
docker compose up -d --build --wait
```

```bash
docker compose run --rm migrate npm run db:seed
```

Abra http://localhost:3000.

### Local (Node 22.12+ e PostgreSQL 16)

```bash
npm ci
```

```bash
cp .env.example .env
```

Ajuste `DATABASE_URL` e `BETTER_AUTH_SECRET`, depois:

```bash
npm run db:migrate && npm run db:seed && npm run dev
```

## Contas de demonstração (dados fictícios)

Senha de todas: `Demo@campo2026`

| E-mail | Papel | Empresa |
| --- | --- | --- |
| `operador@demo.campo` | Operador | Terraplenagem Horizonte |
| `operadora@demo.campo` | Operadora | Terraplenagem Horizonte |
| `gestor@demo.campo` | Gestor de operação | Terraplenagem Horizonte |
| `financeiro@demo.campo` | Financeiro | Terraplenagem Horizonte |
| `cliente@demo.campo` | Cliente (leitor), contrato CT-TER-014 | Terraplenagem Horizonte |
| `admin@demo.campo` | Administrador (e Financeiro na empresa 2) | as duas |
| `admin2@`, `gestor2@`, `operador2@demo.campo` | Admin / Gestor / Operador | Locadora Serra Azul |

O seed cria 2 empresas isoladas, 1 cliente, 2 obras, 1 contrato com 4 itens e tarifas (inclusive mudança de tarifa no mês), 3 equipamentos (1 em manutenção), apontamentos em todos os estados, um turno noturno e uma medição já fechada/aceita/exportada. O seed é idempotente e **recusado** com `APP_ENV=staging|production`.

## Roteiro de 5 minutos

1. **Celular** (ou janela estreita), `operador@demo.campo` → *Novo apontamento*: obra OB-01, item `ESC-H` (hora de escavadeira), equipamento ESC-01, início/fim → o total de horas aparece na hora. *Tirar foto* ou *Galeria* → *Enviar para aprovação*. Teste o duplo toque: não duplica.
2. `gestor@demo.campo` → *Aprovações*: abra o apontamento → *Devolver* com motivo.
3. Operador vê o alerta de devolução → *Corrigir e reenviar* (vira versão 2; a versão 1 fica congelada no histórico).
4. Gestor → *Aprovar*. Note que itens com pendência (ex.: sem foto, enviado em atraso) exigem justificativa e não entram no lote.
5. `financeiro@demo.campo` → *Medições → Nova*: contrato CT-TER-014, mês anterior → confira incluídos/excluídos (com motivo); o item `ESC-H` usa R$ 220,00/h (a tarifa de R$ 230,00 vale só a partir do 1º dia do mês atual) e inclui o turno noturno 22:00–06:00 → marque a conferência → *Fechar medição*.
6. *Baixar PDF* / *Baixar CSV* → *Publicar para o cliente* → registre a conferência do cliente → *Marcar como exportada*.
7. `cliente@demo.campo` vê só medições publicadas do seu contrato. `gestor2@demo.campo` não enxerga nada da empresa 1.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` / `build` / `start` | Desenvolvimento / build de produção (standalone) / servidor |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript strict |
| `npm run test:unit` | Regras puras (dinheiro, datas, CSV, regras de campo, cálculo da medição, validação de arquivos) |
| `npm run test:integration` | Serviços contra **PostgreSQL real** (cria `campo_test` e aplica as migrations) |
| `npm run test:e2e` | Playwright/Chromium: cria banco `campo_e2e` novo, migra, semeia e sobe `next start` (rode `npm run build` antes). Com `E2E_BASE_URL` testa um ambiente já no ar (ex.: Docker) |
| `npm run db:migrate` | `prisma migrate deploy` |
| `npm run db:seed` | Seed de demonstração (bloqueado em staging/produção) |
| `npm run db:cleanup-orphans -- 24` | Remove uploads incompletos com mais de 24 h |

## Resultados verificados neste ambiente

Executados em 11/12/2026 (Node 22.23.5, PostgreSQL 16, Docker 29.9 / Compose 5.7):

| Verificação | Resultado |
| --- | --- |
| `npm run lint` | 0 erros, 0 avisos |
| `npm run typecheck` | sem erros |
| `npm run test:unit` | **27/27** (7 arquivos) |
| `npm run test:integration` (Postgres real) | **32/32** (4 arquivos), estável em execuções repetidas |
| `npm run build` **sem `.env`** (sem segredos) | sucesso |
| `npm run test:e2e` (banco novo + build de produção) | **4/4** |
| `docker compose up --build --wait` em volumes novos | `db` healthy → `migrate` exit 0 → `app` healthy; `/api/health/ready` = ok |
| Seed no container | ok; com `APP_ENV=production` é recusado (exit 1) |
| E2E contra o app **no Docker** (`E2E_BASE_URL`) | **4/4** |

O E2E central verifica conteúdo, não só status: operador no Pixel 7 cria apontamento de 12,5 m³ com foto (servida sem EXIF) → gestor devolve com motivo → operador corrige para 14 m³ → gestor aprova a versão 2 → financeiro fecha o dia; tela mostra **R$ 259,00** (14 × 18,50); o **PDF** (texto extraído) contém o item, o total e "Página 1 de 1"; o **CSV** tem 1 linha com `valor_centavos = 25900` e nenhum e-mail → publicação → aceite → exportação → cliente baixa o PDF mas não a foto de campo → usuário de outra empresa recebe 404 em PDF/CSV/foto/páginas.

Cobertura de integração inclui: acesso cruzado entre empresas e cliente fora do contrato (inclusive download), conta removida (vínculo, sessões e alocações), convites (uso único, revogado, expirado), upload inválido (SVG, HTML disfarçado, vazio, PDF como foto, JPEG corrompido) e remoção de EXIF/GPS, tarifa alterada sem afetar medição fechada (PDF/CSV idênticos), dia limítrofe do período, clique duplicado (rascunho, envio, fechamento), **dois fechamentos concorrentes** (um vence, o outro recebe conflito; o banco recusa alocação dupla mesmo por SQL direto), retorno após erro (prévia desatualizada → conflito → refazer), retificação, exportação exige aceite, paginação sem repetição, PDF longo com cabeçalho da tabela em todas as páginas.

## O que está entregue

**Implementado e testado**
- Multiempresa com FKs compostas; 5 papéis; escopo por empresa/obra/contrato em leitura, escrita, exportação e download; 404 fora do escopo.
- Login (Better Auth), cadastro público desativado, convites com expiração/uso único/revogação, troca de empresa, remoção de acesso com revogação imediata de sessões, sem autoaprovação.
- Cadastros com busca, paginação, desativação e histórico: clientes, contratos, itens, tarifas versionadas (sem sobreposição no banco), obras, equipamentos, alocações.
- Campo mobile: alvos ≥ 44 px, câmera/galeria, upload com progresso e nova tentativa, rascunho automático no aparelho, indicador de conexão, idempotência, versões congeladas, pendências, devolução/correção/aprovação/lote/reabertura/cancelamento.
- Medição: conferência com motivos, exclusão justificada, fechamento com trava e conferência do total, congelamento, alocação única garantida no banco, retificação, cancelamento, publicação, aceite (registro interno), exportação; PDF A4 (marca, cabeçalho repetido, paginação, texto pesquisável) e CSV (`;`, UTF-8 BOM, proteção contra fórmulas).
- Relatórios operacionais e painel financeiro calculados no banco; auditoria append-only.
- Segurança: cookies seguros em produção, verificação de origem, rate limit (login, convites, upload), CSP e cabeçalhos, logs JSON com request ID sem dados pessoais/tokens, arquivos privados com validação por conteúdo e remoção de metadados.
- Operação: `/api/health/live`, `/api/health/ready`, `/api/metrics` (com token), Docker multi-stage não-root, Compose com ordem db → migrate → app, CI (lint, tipos, unitários, integração com Postgres, build, E2E, smoke Docker).

**Depende de configuração externa (não executado aqui)**
- **E-mail**: convites geram link para o administrador copiar; envio real exige um adaptador SMTP/API e credenciais (`src/modules/notifications/notifier.ts`).
- **S3**: adaptador implementado, não testado contra bucket real (sem credenciais).
- **HTTPS/domínio, staging, backups agendados, implantação (Coolify)**: documentados em `docs/DEPLOY.md`; nada foi implantado.
- **CI no GitHub**: workflow criado; não executado no GitHub (nada foi enviado ao remoto).

**Fora do escopo desta entrega**
- Modo offline robusto (fila de sincronização com resolução de conflitos).
- Assinatura eletrônica certificada (o aceite é registro interno) e emissão de nota fiscal.
- Integração com ERP/faturamento (a exportação é CSV + marcação de status).
- Recuperação de senha por e-mail (depende do e-mail acima).

## Limitações conhecidas

- **Offline**: sem rede, o formulário guarda o rascunho no aparelho e bloqueia o envio com aviso; não há fila automática. Fotos selecionadas offline não persistem se a página for fechada.
- Páginas com `loading.tsx` respondem status 200 com o conteúdo de "não encontrado" (streaming do Next); rotas de API/download respondem 404.
- O aviso de depreciação do `pg` ("client.query() when the client is already executing a query") vem do adaptador do Prisma 7 em transações interativas, não do código da aplicação.
- `prisma migrate dev` pode propor remover objetos criados em SQL (exclusão de tarifas, índice parcial, CHECKs, triggers) — revise migrations geradas (ver `docs/ARQUITETURA.md`).
- Rate limit de login usa `X-Forwarded-For`: o proxy reverso deve sobrescrevê-lo (não exponha a porta 3000 diretamente).
- `next start` avisa sobre `output: standalone`; em produção a imagem usa `node server.js`. O E2E local usa `next start` por praticidade e o E2E no Docker cobre o standalone.

## Próximos passos sugeridos

1. Adaptador de e-mail transacional (convite, devolução, medição publicada) + recuperação de senha.
2. Validar S3 em staging com bucket privado real.
3. Fila offline (IndexedDB + service worker) com testes de conflito.
4. Exportação para o ERP de faturamento do cliente piloto.
5. Executar o CI no GitHub e configurar staging no Coolify.

## Estrutura

```
src/app            páginas, server actions e rotas /api
src/modules        serviços de domínio (identity, contracts, field, reviews, measurements, files, reports, audit)
src/lib            infraestrutura (db, env, datas, dinheiro, CSV, logs, rate limit)
src/components     UI acessível (Tailwind + Radix)
prisma             schema, migrations versionadas, seed
tests              unit · integration (Postgres real) · e2e (Playwright)
scripts            preparação do E2E e limpeza de órfãos
docs               PLANO, ARQUITETURA, DEPLOY
```
