# syntax=docker/dockerfile:1.7
# Build multi-stage: deps → builder → runner (app) | migrate (migrações e seed explícito).
# Nenhum segredo entra em ARG/ENV de build. Migração e seed NÃO rodam na build.

ARG NODE_IMAGE=node:22.23.5-bookworm-slim

# ---------- dependências (com devDependencies, para build e para o alvo migrate)
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# postinstall roda `prisma generate` (não acessa banco).
# CA extra opcional (rede corporativa com inspeção TLS): `--secret id=build_ca,src=ca.crt`.
# Entra como secret do BuildKit: não fica em camada nem no histórico da imagem.
RUN --mount=type=secret,id=build_ca \
    if [ -s /run/secrets/build_ca ]; then export npm_config_cafile=/run/secrets/build_ca NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --no-audit --no-fund

# ---------- build de produção (standalone)
FROM deps AS builder
WORKDIR /app
COPY . .
RUN npx prisma generate && npm run build

# ---------- alvo de migração: `prisma migrate deploy` (e seed de demo sob demanda)
FROM ${NODE_IMAGE} AS migrate
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json prisma.config.ts tsconfig.json ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node src ./src
COPY --from=deps --chown=node:node /app/src/generated ./src/generated
COPY --chown=node:node scripts ./scripts
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# ---------- imagem final da aplicação
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    STORAGE_DIR=/data/uploads
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
