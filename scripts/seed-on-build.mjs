// Usado pelo build da Vercel (`npm run vercel-build`). Só roda o seed de dados FICTÍCIOS quando
// APP_ENV=demo e SEED_DEMO_ON_BUILD=1. O seed é idempotente (não duplica se já existir) e é
// recusado pelo próprio seed em staging/produção.
import { execSync } from "node:child_process";

if (process.env.APP_ENV === "demo" && process.env.SEED_DEMO_ON_BUILD === "1") {
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
} else {
  console.log("seed-on-build: ignorado (requer APP_ENV=demo e SEED_DEMO_ON_BUILD=1)");
}
