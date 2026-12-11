import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requirePageContext } from "@/modules/identity/context";
import { attachmentsForVersion, formOptions, getEntry } from "@/modules/field/service";
import { todayInZone, toDateString, utcToZoned } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { PageHeader } from "@/components/ui/card";
import { FieldEntryForm } from "@/components/field/field-entry-form";

export const metadata: Metadata = { title: "Editar apontamento" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext("entries.create");
  const { id } = await params;
  let data;
  try {
    data = await getEntry(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { entry, attachments, reviews } = data;
  if (entry.createdById !== ctx.userId || !["DRAFT", "RETURNED"].includes(entry.status)) redirect(`/apontamentos/${id}`);
  const v = entry.versions[0]!;
  const opts = await formOptions(ctx);
  const lastReturn = [...reviews].reverse().find((r) => r.decision === "RETURNED" || r.decision === "REOPENED");
  const tz = ctx.timezone;
  const photos = attachmentsForVersion(attachments, entry.currentVersion).map((a) => ({ id: a.id, name: a.originalName }));
  return (
    <>
      <PageHeader title={entry.status === "RETURNED" ? "Corrigir apontamento" : "Editar rascunho"} description={`Versão ${entry.currentVersion}${v.frozen ? " (enviada) — ao salvar, uma nova versão será criada" : ""}`} />
      <FieldEntryForm
        storageKey={`${ctx.userId}:${ctx.orgId}`}
        today={todayInZone(tz)}
        jobSites={opts.jobSites}
        items={opts.items}
        equipment={opts.equipment}
        initial={{
          entryId: entry.id,
          rowVersion: entry.rowVersion,
          returnedComment: entry.status === "RETURNED" ? (lastReturn?.comment ?? null) : null,
          photos,
          values: {
            jobSiteId: entry.jobSiteId,
            contractItemId: v.contractItemId,
            equipmentId: v.equipmentId ?? "",
            workDate: toDateString(v.workDate),
            startTime: v.startAt ? utcToZoned(v.startAt, tz).time : "",
            endTime: v.endAt ? utcToZoned(v.endAt, tz).time : "",
            breakMinutes: String(v.breakMinutes ?? 0),
            quantity: v.quantity ? v.quantity.toString().replace(/\.?0+$/, "").replace(".", ",") : "",
            hourmeterStart: v.hourmeterStart?.toString() ?? "",
            hourmeterEnd: v.hourmeterEnd?.toString() ?? "",
            notes: v.notes ?? "",
          },
        }}
      />
    </>
  );
}
