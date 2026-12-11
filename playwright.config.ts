import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
// E2E_BASE_URL aponta para um ambiente já em execução (ex.: Docker Compose com seed aplicado);
// sem ele, o Playwright cria um banco novo, aplica migrations, roda o seed e sobe `next start`.
const EXTERNAL = process.env.E2E_BASE_URL;
const BASE = EXTERNAL ?? `http://localhost:${PORT}`;
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://campo:campo@localhost:5432/campo_e2e";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: BASE, trace: "off", locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: EXTERNAL
    ? undefined
    : {
        // Banco novo + migrations + seed, depois o build de produção (requer `npm run build` antes).
        command: `npx tsx scripts/e2e-prepare.ts && npx next start -p ${PORT}`,
        url: `${BASE}/api/health/ready`,
        timeout: 180_000,
        reuseExistingServer: false,
        stdout: "ignore",
        stderr: "pipe",
        env: {
          DATABASE_URL: DB,
          APP_ENV: "test",
          BETTER_AUTH_SECRET: "e2e-secret-0123456789abcdef0123456789",
          BETTER_AUTH_URL: BASE,
          STORAGE_DRIVER: "local",
          STORAGE_DIR: "./.data/e2e-uploads",
          LOG_LEVEL: "warn",
        },
      },
});
