import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { db } from "@/lib/db";
import { addDays, monthBounds, todayInZone } from "@/lib/dates";
import { PageHeader } from "@/components/ui/card";
import { MeasurementWizard } from "@/components/measurements/measurement-wizard";
import { PeriodForm } from "./period-form";

export const metadata: Metadata = { title: "Nova medição" };

export default async function Page() {
  const ctx = await requirePageContext("measurements.manage");
  const contracts = await db.contract.findMany({
    where: { orgId: ctx.orgId, status: { in: ["ACTIVE", "SUSPENDED"] } },
    select: { id: true, code: true, title: true, customer: { select: { name: true } } },
    orderBy: { code: "asc" },
  });
  const today = todayInZone(ctx.timezone);
  const prev = monthBounds(addDays(monthBounds(today).start, -1));
  return (
    <>
      <PageHeader title="Nova medição" />
      <MeasurementWizard step={1} />
      <PeriodForm contracts={contracts.map((c) => ({ id: c.id, label: `${c.code} — ${c.title} (${c.customer.name})` }))} defaultStart={prev.start} defaultEnd={prev.end} />
    </>
  );
}
