// Remove uploads que ficaram PENDING (envio interrompido) há mais de N horas.
// Uso: npm run db:cleanup-orphans -- [horas]   (padrão: 24). Agende diariamente em produção.
import "dotenv/config";
import { cleanupOrphans } from "../src/modules/files/cleanup";
import { db } from "../src/lib/db";

const hours = Number(process.argv[2] ?? 24);
if (!Number.isFinite(hours) || hours < 1) {
  console.error("Informe as horas (>= 1).");
  process.exit(1);
}
cleanupOrphans(hours)
  .then((r) => console.log(JSON.stringify({ msg: "cleanup_orphans.done", ...r })))
  .finally(() => db.$disconnect());
