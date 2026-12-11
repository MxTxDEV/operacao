import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";

/**
 * Limitador de janela fixa persistido no Postgres (funciona com várias instâncias).
 * Lança AppError RATE_LIMITED ao exceder.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "app_rate_limit" ("key", "count", "windowStart")
    VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "app_rate_limit"."windowStart" < now() - make_interval(secs => ${windowSeconds}::int)
                     THEN 1 ELSE "app_rate_limit"."count" + 1 END,
      "windowStart" = CASE WHEN "app_rate_limit"."windowStart" < now() - make_interval(secs => ${windowSeconds}::int)
                     THEN now() ELSE "app_rate_limit"."windowStart" END
    RETURNING "count"`;
  const count = rows[0]?.count ?? 0;
  if (count > limit) {
    throw new AppError("RATE_LIMITED", "Muitas tentativas. Aguarde alguns minutos e tente novamente.");
  }
}
