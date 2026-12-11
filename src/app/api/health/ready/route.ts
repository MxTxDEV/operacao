import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { storage } from "@/modules/files/storage";
import { EXPECTED_MIGRATIONS } from "@/lib/migrations";

export const dynamic = "force-dynamic";

/** Readiness: banco acessível e migrações aplicadas; armazenamento disponível. Não expõe detalhes. */
export async function GET() {
  const started = Date.now();
  const checks: Record<string, "ok" | "fail"> = { database: "fail", migrations: "fail", storage: "fail" };
  try {
    await db.$queryRaw`SELECT 1`;
    checks.database = "ok";
    // Todas as migrations esperadas por este build precisam estar concluídas (e nenhuma pela metade).
    const rows = await db.$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`
      SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"`;
    const done = new Set(rows.filter((r) => r.finished_at && !r.rolled_back_at).map((r) => r.migration_name));
    const broken = rows.some((r) => !r.finished_at && !r.rolled_back_at);
    checks.migrations = !broken && EXPECTED_MIGRATIONS.every((m) => done.has(m)) ? "ok" : "fail";
  } catch (e) {
    logger.warn("health.ready.db_failed", { err: e as Error });
  }
  try {
    await storage().check();
    checks.storage = "ok";
  } catch (e) {
    logger.warn("health.ready.storage_failed", { err: e as Error });
  }
  const ok = Object.values(checks).every((v) => v === "ok");
  return Response.json({ status: ok ? "ok" : "unavailable", checks, ms: Date.now() - started }, { status: ok ? 200 : 503 });
}
