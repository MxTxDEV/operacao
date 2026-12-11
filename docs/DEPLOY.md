# Implantação e operação

> Nada foi implantado a partir deste repositório. Este guia descreve como fazer quando houver autorização e credenciais.

## Componentes

| Serviço | Imagem / alvo | Função |
| --- | --- | --- |
| `db` | `postgres:16.11-alpine` | Banco. Sem porta publicada; volume `db-data`. |
| `migrate` | `Dockerfile` alvo `migrate` | Roda `prisma migrate deploy` uma vez e sai. Também executa o seed de demo sob demanda. |
| `app` | `Dockerfile` alvo `runner` | Next.js standalone, Node 22.23.5, usuário `node` (não-root), porta 3000, `0.0.0.0`. Healthcheck em `/api/health/ready`. |

A build não recebe segredos (nenhum `ARG`/`ENV` sensível). Migração e seed **não** rodam na build.

## Docker Compose (servidor único)

```bash
cp .env.example .env
```

Edite `.env`: defina `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET` (`openssl rand -base64 48`), `BETTER_AUTH_URL` (URL pública exata) e `APP_ENV` (`production` em produção; `demo` para demonstração).

```bash
docker compose up -d --build --wait
```

Ordem garantida pelo Compose: `db` saudável → `migrate` termina com sucesso → `app` sobe e fica `healthy`.

Seed de dados fictícios (somente `APP_ENV=demo`/`development`; recusado em `staging`/`production`):

```bash
docker compose run --rm migrate npm run db:seed
```

### Rede corporativa com inspeção TLS (build)

Se o `npm ci` da build falhar por certificado, passe o CA como secret do BuildKit (não fica na imagem):

```bash
docker build --secret id=build_ca,src=/caminho/ca.crt --target runner -t campo-app .
```

## Vercel (demonstração)

Projeto `campo-medicao` (região de funções `gru1`, Node 22.x). O build usa o script
`vercel-build`: `prisma migrate deploy` (pela URL **sem pooler**) → seed fictício
opcional → `next build`.

| Item | Situação |
| --- | --- |
| Arquivos (fotos, PDFs) | Vercel Blob **privado** `campo-medicao-arquivos` (gru1), `STORAGE_DRIVER=vercel-blob`; o token `BLOB_READ_WRITE_TOKEN` é criado pela conexão do store |
| Banco | **Depende de configuração externa**: conectar um Postgres (Neon, região São Paulo) ao projeto em *Storage*; a integração cria `DATABASE_URL` (pooler) e `DATABASE_URL_UNPOOLED` (migrações) |
| Sessões | `BETTER_AUTH_SECRET` (sensível, gerado) e `BETTER_AUTH_URL=https://campo-medicao.vercel.app` |
| Dados | `APP_ENV=demo` + `SEED_DEMO_ON_BUILD=1`: o seed só roda nesse caso e é idempotente; recusa `production`/`staging` |
| Conexões | `DB_POOL_MAX=3` por instância de função |

Observações:

- O sistema de arquivos das funções é efêmero; por isso o driver `local` não serve na Vercel.
- A *Vercel Authentication* do projeto protege as URLs `*.vercel.app`; para uma demonstração
  pública, desative-a em *Settings → Deployment Protection* ou use domínio próprio.
- Os usuários do seed têm senha conhecida (documentada no README): use o ambiente só com dados fictícios.
- Para produção real: `APP_ENV=production`, remover `SEED_DEMO_ON_BUILD`, banco e Blob próprios.

## Coolify (ou similar)

1. Crie um recurso **Docker Compose** apontando para este repositório e use `compose.yaml`.
2. Defina as variáveis do `.env.example` no painel (segredos como "secret"). `BETTER_AUTH_URL` = domínio público com `https://`.
3. Publique apenas o serviço `app` (porta 3000) atrás do proxy do Coolify com HTTPS (Let's Encrypt). Não exponha `db`.
4. O proxy deve sobrescrever `X-Forwarded-For` (o rate limit de login usa esse cabeçalho). Não exponha a porta 3000 diretamente à internet.
5. Healthcheck: `/api/health/ready`.
6. Agende a limpeza de uploads órfãos (diária):
   `docker compose run --rm migrate npm run db:cleanup-orphans -- 24`

## Armazenamento S3 privado (depende de credenciais)

`STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (e `S3_ENDPOINT`/`S3_FORCE_PATH_STYLE=true` para MinIO/R2/etc.).

- Bucket **privado**, sem política pública, sem listagem pública; criptografia em repouso ativada.
- Credencial com permissão mínima no bucket: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `s3:ListBucket` (este só para o healthcheck).
- Os arquivos são sempre servidos pela aplicação (rota autenticada); não use URLs públicas.
- O adaptador S3 está implementado, mas **não foi testado contra um bucket real** neste ambiente (sem credenciais).

## HTTPS e cookies

Com `APP_ENV=production` ou `staging`: cookies `Secure`, HSTS (`max-age=31536000; includeSubDomains`). Em `demo` sobre `http://localhost`, cookies sem `Secure` para funcionar localmente. Nunca rode `demo` exposto publicamente com dados reais.

## Staging

Mesmo `compose.yaml`, banco e bucket separados, `APP_ENV=staging`, domínio próprio. Promova a mesma imagem (mesmo commit) de staging para produção.

## Backup e restauração

Backup lógico diário (retenção sugerida: 7 diários, 4 semanais, 12 mensais), guardado fora do servidor:

```bash
docker compose exec -T db pg_dump -U campo -d campo -Fc > backup-$(date +%F).dump
```

Arquivos: copie o volume `uploads` (ou ative versionamento/replicação no bucket S3).

Restauração (em banco vazio):

```bash
docker compose stop app
```

```bash
docker compose exec -T db pg_restore -U campo -d campo --clean --if-exists < backup-AAAA-MM-DD.dump
```

```bash
docker compose start app
```

Teste a restauração periodicamente em staging.

## Atualização e rollback

1. Faça backup.
2. `docker compose up -d --build --wait` (o `migrate` aplica migrations novas antes do `app`).
3. Se o `ready` falhar, veja `docker compose logs app migrate`.

Rollback:
- **Sem migration nova**: volte para a imagem/commit anterior e `docker compose up -d --wait`.
- **Com migration nova**: as migrations são aditivas por política; a versão anterior da aplicação deve continuar funcionando com o esquema novo. Se não for possível, restaure o backup feito antes da atualização. O Prisma não gera "down migrations"; não edite migrations já aplicadas.

## Observabilidade

- Logs: JSON em stdout (`docker compose logs app`), com `requestId`; nível por `LOG_LEVEL`.
- Saúde: `/api/health/live`, `/api/health/ready`.
- Métricas: `GET /api/metrics` com `Authorization: Bearer $METRICS_TOKEN` (vazio = desativado).
