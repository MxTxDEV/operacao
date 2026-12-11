import { db } from "@/lib/db";
import { forbidden } from "@/lib/errors";
import { addDays, dateOnly, todayInZone } from "@/lib/dates";
import { can } from "@/modules/identity/permissions";
import { visibleJobSiteIds } from "@/modules/identity/scope";
import type { ServiceCtx } from "@/modules/identity/types";

/**
 * Painel financeiro calculado no banco.
 * - Aprovado não medido: aprovados sem alocação ativa, valor indicativo por lançamento
 *   (arredondamento por lançamento, por isso "estimado"; o oficial é por linha na medição).
 * - Medido aguardando aceite: medições fechadas/publicadas com aceite pendente.
 */
export async function financialDashboard(ctx: ServiceCtx) {
  if (!can(ctx.role, "reports.financial")) throw forbidden();
  const [approved] = await db.$queryRaw<{ priced: bigint | null; count: bigint; unpriced: bigint }[]>`
    SELECT
      COALESCE(SUM(CASE WHEN rv.id IS NULL THEN 0
        WHEN ci.unit = 'HOUR' THEN ROUND(fe."billableMinutes"::numeric * rv."rateCents" / 60)
        ELSE ROUND(fe.quantity * rv."rateCents") END), 0)::bigint AS priced,
      COUNT(*)::bigint AS count,
      COUNT(*) FILTER (WHERE rv.id IS NULL)::bigint AS unpriced
    FROM "field_entry" fe
    JOIN "contract_item" ci ON ci.id = fe."contractItemId"
    LEFT JOIN "rate_version" rv ON rv."contractItemId" = fe."contractItemId"
      AND rv."validFrom" <= fe."workDate" AND (rv."validTo" IS NULL OR rv."validTo" >= fe."workDate")
    WHERE fe."orgId" = ${ctx.orgId} AND fe.status = 'APPROVED'
      AND NOT EXISTS (SELECT 1 FROM "measurement_allocation" a WHERE a."fieldEntryId" = fe.id AND a."releasedAt" IS NULL)`;
  const groups = await db.measurement.groupBy({
    by: ["acceptanceStatus", "exportStatus"],
    where: { orgId: ctx.orgId, status: { in: ["CLOSED", "PUBLISHED"] } },
    _sum: { totalCents: true },
    _count: true,
  });
  const sum = (pred: (g: (typeof groups)[number]) => boolean) =>
    groups.filter(pred).reduce((s, g) => ({ cents: s.cents + (g._sum.totalCents ?? 0n), count: s.count + g._count }), { cents: 0n, count: 0 });
  return {
    approvedNotMeasured: { cents: approved?.priced ?? 0n, count: Number(approved?.count ?? 0), unpriced: Number(approved?.unpriced ?? 0) },
    awaitingAcceptance: sum((g) => g.acceptanceStatus === "PENDING"),
    acceptedNotExported: sum((g) => g.acceptanceStatus === "ACCEPTED" && g.exportStatus === "NOT_EXPORTED"),
    rejected: sum((g) => g.acceptanceStatus === "REJECTED"),
  };
}

async function siteFilterSql(ctx: ServiceCtx) {
  const sites = await visibleJobSiteIds(db, ctx);
  return sites; // null = todas
}

/** Relatórios operacionais (últimos `days` dias), no escopo de obras do usuário. */
export async function operationalReport(ctx: ServiceCtx, days = 30) {
  if (!can(ctx.role, "reports.operational")) throw forbidden();
  const sites = await siteFilterSql(ctx);
  const since = dateOnly(addDays(todayInZone(ctx.timezone), -days));
  const siteWhere = sites === null ? {} : { jobSiteId: { in: sites } };

  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { lateSubmissionDays: true } });

  const late = await db.fieldEntry.findMany({
    where: { orgId: ctx.orgId, ...siteWhere, workDate: { gte: since }, flags: { has: "LATE_SUBMISSION" } },
    include: { jobSite: { select: { name: true } }, operator: { select: { user: { select: { name: true } } } } },
    orderBy: { workDate: "desc" },
    take: 50,
  });

  const returns = await db.review.groupBy({
    by: ["fieldEntryId"],
    where: { orgId: ctx.orgId, decision: "RETURNED", createdAt: { gte: since }, entry: siteWhere },
    _count: true,
  });
  const returnedEntries = returns.length
    ? await db.fieldEntry.findMany({
        where: { id: { in: returns.map((r) => r.fieldEntryId) } },
        select: { id: true, operator: { select: { id: true, user: { select: { name: true } } } } },
      })
    : [];
  const byOperator = new Map<string, { name: string; count: number }>();
  for (const r of returns) {
    const e = returnedEntries.find((x) => x.id === r.fieldEntryId);
    if (!e) continue;
    const cur = byOperator.get(e.operator.id) ?? { name: e.operator.user.name, count: 0 };
    cur.count += r._count;
    byOperator.set(e.operator.id, cur);
  }

  const pending = await db.fieldEntry.groupBy({
    by: ["contractId", "status"],
    where: { orgId: ctx.orgId, ...siteWhere, status: { in: ["DRAFT", "SUBMITTED", "RETURNED"] } },
    _count: true,
  });
  const contracts = await db.contract.findMany({
    where: { orgId: ctx.orgId, id: { in: [...new Set(pending.map((p) => p.contractId))] } },
    select: { id: true, code: true, title: true },
  });
  const pendingByContract = contracts.map((c) => ({
    contract: c,
    draft: pending.find((p) => p.contractId === c.id && p.status === "DRAFT")?._count ?? 0,
    submitted: pending.find((p) => p.contractId === c.id && p.status === "SUBMITTED")?._count ?? 0,
    returned: pending.find((p) => p.contractId === c.id && p.status === "RETURNED")?._count ?? 0,
  }));

  return {
    days,
    lateSubmissionDays: org.lateSubmissionDays,
    late,
    returnsByOperator: [...byOperator.values()].sort((a, b) => b.count - a.count),
    pendingByContract,
  };
}

/** Contadores do painel por papel. */
export async function dashboardCounts(ctx: ServiceCtx) {
  if (ctx.role === "OPERATOR") {
    const g = await db.fieldEntry.groupBy({ by: ["status"], where: { orgId: ctx.orgId, operatorMembershipId: ctx.membershipId }, _count: true });
    return Object.fromEntries(g.map((x) => [x.status, x._count])) as Record<string, number>;
  }
  if (ctx.role === "CLIENT") return {};
  const sites = await visibleJobSiteIds(db, ctx);
  const g = await db.fieldEntry.groupBy({
    by: ["status"],
    where: { orgId: ctx.orgId, ...(sites === null ? {} : { jobSiteId: { in: sites } }) },
    _count: true,
  });
  return Object.fromEntries(g.map((x) => [x.status, x._count])) as Record<string, number>;
}
