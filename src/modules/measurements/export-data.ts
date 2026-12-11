import { db } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { toDateString } from "@/lib/dates";
import type { ServiceCtx } from "@/modules/identity/types";
import { measurementScopeWhere } from "./scope";

export type MeasurementSnapshot = {
  org: { name: string; legalName: string | null; taxId: string | null; brandColor: string; timezone: string };
  customer: { name: string; taxId: string | null };
  contract: { code: string; title: string };
  closedByName: string;
  roundingRule: string;
  entryCount: number;
  photoCount: number;
};

/** Dados congelados para PDF/CSV. Só medições fechadas (imutáveis) são exportáveis. */
export async function loadExportData(ctx: ServiceCtx, id: string) {
  const scope = await measurementScopeWhere(ctx);
  const m = await db.measurement.findFirst({
    where: { AND: [scope, { id }, { status: { in: ["CLOSED", "PUBLISHED", "SUPERSEDED"] } }] },
    include: { lines: { orderBy: { sortOrder: "asc" } }, acceptances: { orderBy: { createdAt: "asc" } } },
  });
  if (!m || !m.snapshot) throw notFound("Medição");
  const bySite = await db.$queryRaw<{ site: string; entries: bigint }[]>`
    SELECT js.name AS site, COUNT(*)::bigint AS entries
    FROM "measurement_allocation" a
    JOIN "field_entry" fe ON fe.id = a."fieldEntryId"
    JOIN "job_site" js ON js.id = fe."jobSiteId"
    WHERE a."measurementId" = ${m.id} AND a."orgId" = ${ctx.orgId}
    GROUP BY js.name ORDER BY js.name`;
  return {
    id: m.id,
    number: m.number,
    version: m.version,
    status: m.status,
    acceptanceStatus: m.acceptanceStatus,
    periodStart: toDateString(m.periodStart),
    periodEnd: toDateString(m.periodEnd),
    closedAt: m.closedAt!,
    totalCents: m.totalCents,
    snapshot: m.snapshot as unknown as MeasurementSnapshot,
    lines: m.lines,
    acceptances: m.acceptances,
    bySite: bySite.map((r) => ({ site: r.site, entries: Number(r.entries) })),
  };
}

export type ExportData = Awaited<ReturnType<typeof loadExportData>>;
