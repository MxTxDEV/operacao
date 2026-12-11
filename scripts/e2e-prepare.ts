// Prepara um banco NOVO para o E2E: recria o banco, aplica migrations reais e roda o seed de demonstração.
// Uso exclusivo em teste/CI. Recusa rodar se APP_ENV não for "test".
import { execSync } from "node:child_process";
import { Client } from "pg";

async function main() {
  if (process.env.APP_ENV !== "test") throw new Error("e2e-prepare só roda com APP_ENV=test");
  const url = new URL(process.env.DATABASE_URL ?? "");
  const name = url.pathname.slice(1);
  if (!/_e2e$/.test(name)) throw new Error("O banco de E2E deve terminar em _e2e (proteção contra apagar outro banco)");
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const c = new Client({ connectionString: admin.toString() });
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await c.query(`CREATE DATABASE "${name}"`);
  await c.end();
  execSync("npx prisma migrate deploy", { stdio: "inherit" });
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
