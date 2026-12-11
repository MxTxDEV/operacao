import type { DbOrTx } from "@/lib/db";
import { isSiteScoped } from "./permissions";
import type { Role } from "@/generated/prisma/enums";
import { toDateString } from "@/lib/dates";

export type ScopeCtx = { orgId: string; role: Role; membershipId: string };

/**
 * Obras visíveis ao usuário. `null` = todas as obras da empresa (admin/financeiro).
 * Operador e gestor enxergam apenas obras com alocação ativa (siteRole correspondente).
 */
export async function visibleJobSiteIds(tx: DbOrTx, ctx: ScopeCtx, onDate?: string): Promise<string[] | null> {
  if (!isSiteScoped(ctx.role)) return ctx.role === "CLIENT" ? [] : null;
  const date = onDate ? new Date(`${onDate}T00:00:00Z`) : undefined;
  const rows = await tx.jobAssignment.findMany({
    where: {
      orgId: ctx.orgId,
      membershipId: ctx.membershipId,
      active: true,
      siteRole: ctx.role === "MANAGER" ? "MANAGER" : "OPERATOR",
      ...(date ? { startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }] } : {}),
      jobSite: { active: true },
    },
    select: { jobSiteId: true },
  });
  return [...new Set(rows.map((r) => r.jobSiteId))];
}

export async function isAssigned(tx: DbOrTx, ctx: ScopeCtx, jobSiteId: string, workDate: string): Promise<boolean> {
  const ids = await visibleJobSiteIds(tx, ctx, workDate);
  return ids === null || ids.includes(jobSiteId);
}

export { toDateString };
