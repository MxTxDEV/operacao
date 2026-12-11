import { db } from "@/lib/db";
import { storage } from "./storage";

/** Remove uploads que ficaram PENDING (falha no meio do envio) há mais de `olderThanHours`. */
export async function cleanupOrphans(olderThanHours = 24) {
  const cutoff = new Date(Date.now() - olderThanHours * 3600_000);
  const orphans = await db.attachment.findMany({ where: { status: "PENDING", createdAt: { lt: cutoff } }, take: 500 });
  let removed = 0;
  for (const o of orphans) {
    await storage().delete(o.storageKey).catch(() => undefined);
    await db.attachment.delete({ where: { id: o.id } });
    removed++;
  }
  return { removed };
}
