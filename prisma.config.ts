import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Usado só pela CLI (migrate). Prefere a conexão DIRETA: migrações não devem passar por pooler
    // (Neon/Vercel expõem DATABASE_URL_UNPOOLED). `prisma generate` não precisa de banco.
    url:
      process.env.DIRECT_DATABASE_URL ??
      process.env.DATABASE_URL_UNPOOLED ??
      process.env.DATABASE_URL ??
      "postgresql://invalid:invalid@localhost:5432/invalid",
  },
});
