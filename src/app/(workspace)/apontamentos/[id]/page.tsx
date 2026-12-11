import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageContext } from "@/modules/identity/context";
import { attachmentsForVersion, getEntry } from "@/modules/field/service";
import { FLAG_LABEL } from "@/modules/field/schemas";
import { can } from "@/modules/identity/permissions";
import { AppError } from "@/lib/errors";
import { formatDateBR, formatDateTimeBR, formatMinutes, toDateString, utcToZoned } from "@/lib/dates";
import { first } from "@/lib/utils";
import { Alert, Card, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { FlagBadge, StatusBadge } from "@/components/ui/status-badge";
import { AuditTimeline } from "@/components/ui/audit-timeline";
import { EntryQuantity } from "@/components/field/entry-quantity";
import { ApprovalDialog } from "@/components/field/approval-dialog";
import { approveAction, reopenAction, returnAction } from "../../aprovacoes/actions";
import { cancelEntryAction } from "../actions";

export const metadata: Metadata = { title: "Apontamento" };

const DECISION: Record<string, string> = { APPROVED: "Aprovado", RETURNED: "Devolvido", CANCELLED: "Cancelado", REOPENED: "Reaberto para correção" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("entries.view");
  const { id } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await getEntry(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { entry, attachments, reviews, allocations, names } = data;
  const tz = ctx.timezone;
  const isOwner = entry.createdById === ctx.userId;
  const activeAlloc = allocations.find((a) => a.releasedAt === null);
  const canReview = can(ctx.role, "entries.review") && !isOwner;
  const t = (d: Date) => utcToZoned(d, tz).time;

  const timeline = [
    ...entry.versions.flatMap((v) => [
      { id: `v${v.version}c`, at: v.createdAt, title: v.version === 1 ? "Criado (versão 1)" : `Correção iniciada (versão ${v.version})`, who: names[v.createdById] },
      ...(v.submittedAt ? [{ id: `v${v.version}s`, at: v.submittedAt, title: `Enviado (versão ${v.version})`, who: names[v.createdById] }] : []),
    ]),
    ...reviews.map((r) => ({ id: r.id, at: r.createdAt, title: `${DECISION[r.decision] ?? r.decision} (versão ${r.version})`, who: names[r.actorId], detail: r.comment })),
    ...allocations.map((a) => ({
      id: a.id,
      at: a.createdAt,
      title: `Incluído na medição nº ${a.measurement.number} v${a.measurement.version}${a.releasedAt ? " (liberado)" : ""}`,
      detail: a.releasedReason,
    })),
  ]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((i) => ({ ...i, when: formatDateTimeBR(i.at, tz) }));

  return (
    <div className="space-y-5">
      {first(sp.enviado) && <Alert tone="ok" title="Apontamento enviado para aprovação">O gestor da obra será responsável pela revisão.</Alert>}
      <PageHeader
        title={`${entry.contractItem.code} · ${entry.jobSite.name}`}
        description={`${formatDateBR(toDateString(entry.workDate))} · ${entry.operator.user.name} · versão ${entry.currentVersion}`}
        actions={<StatusBadge status={entry.status} />}
      />
      {entry.flags.length > 0 && (
        <Alert tone="warn" title="Pendências para revisão">
          <ul className="mt-1 space-y-1">
            {entry.flags.map((f) => (
              <li key={f}>
                <FlagBadge label={FLAG_LABEL[f]?.label ?? f} /> <span className="text-sm">{FLAG_LABEL[f]?.help}</span>
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {entry.status === "CANCELLED" && <Alert tone="info" title="Cancelado">{entry.cancelReason}</Alert>}

      <div className="flex flex-wrap gap-2">
        {isOwner && ["DRAFT", "RETURNED"].includes(entry.status) && (
          <Link href={`/apontamentos/${entry.id}/editar`} className={buttonClass("primary")}>
            {entry.status === "RETURNED" ? "Corrigir e reenviar" : "Continuar editando"}
          </Link>
        )}
        {canReview && entry.status === "SUBMITTED" && (
          <>
            <ApprovalDialog mode="approve" action={approveAction} entryId={entry.id} version={entry.currentVersion} flagged={entry.flags.length > 0} />
            <ApprovalDialog mode="return" action={returnAction} entryId={entry.id} version={entry.currentVersion} />
          </>
        )}
        {canReview && entry.status === "APPROVED" && !activeAlloc && <ApprovalDialog mode="reopen" action={reopenAction} entryId={entry.id} />}
        {entry.status !== "CANCELLED" && !activeAlloc && ((isOwner && ["DRAFT", "RETURNED"].includes(entry.status)) || (ctx.role === "MANAGER" && !isOwner)) && (
          <ApprovalDialog mode="cancel" action={cancelEntryAction} entryId={entry.id} rowVersion={entry.rowVersion} />
        )}
        {activeAlloc && can(ctx.role, "measurements.manage") && (
          <Link href={`/medicoes/${activeAlloc.measurement.id}`} className={buttonClass("secondary")}>
            Ver medição nº {activeAlloc.measurement.number}
          </Link>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          {entry.versions.map((v) => {
            const photos = attachmentsForVersion(attachments, v.version);
            return (
              <Card key={v.id} className={v.version !== entry.currentVersion ? "opacity-80" : undefined}>
                <h2 className="font-bold">
                  Versão {v.version} {v.version === entry.currentVersion ? "(atual)" : "(histórico)"} {v.frozen ? "· enviada, congelada" : "· rascunho"}
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted">Data</dt>
                    <dd className="font-semibold">{formatDateBR(toDateString(v.workDate))}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Contrato</dt>
                    <dd className="font-semibold">{entry.contract.code}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Item</dt>
                    <dd className="font-semibold">{entry.contractItem.code}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Equipamento</dt>
                    <dd className="font-semibold">{v.equipmentId === entry.equipment?.id ? `${entry.equipment?.code} — ${entry.equipment?.name}` : v.equipmentId ? "(outro)" : "—"}</dd>
                  </div>
                  {v.startAt && v.endAt && (
                    <div>
                      <dt className="text-muted">Horário</dt>
                      <dd className="font-semibold">
                        {t(v.startAt)}–{t(v.endAt)}
                        {v.breakMinutes ? ` (pausa ${v.breakMinutes} min)` : ""}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-muted">Quantidade</dt>
                    <dd className="font-semibold">
                      <EntryQuantity unit={entry.contractItem.unit} minutes={v.billableMinutes} quantity={v.quantity?.toString() ?? null} />
                    </dd>
                  </div>
                  {v.hourmeterStart && (
                    <div>
                      <dt className="text-muted">Horímetro (evidência)</dt>
                      <dd className="font-semibold">
                        {v.hourmeterStart.toString()} → {v.hourmeterEnd?.toString()}
                      </dd>
                    </div>
                  )}
                  {v.billableMinutes && entry.contractItem.unit !== "HOUR" && (
                    <div>
                      <dt className="text-muted">Duração</dt>
                      <dd>{formatMinutes(v.billableMinutes)}</dd>
                    </div>
                  )}
                </dl>
                {v.notes && <p className="mt-3 whitespace-pre-wrap rounded bg-gray-50 p-2 text-sm">{v.notes}</p>}
                <div className="mt-3">
                  <p className="text-sm font-semibold">Fotos ({photos.length})</p>
                  {photos.length > 0 && (
                    <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {photos.map((p) => (
                        <li key={p.id}>
                          <a href={`/api/attachments/${p.id}`} target="_blank" rel="noopener" className="block overflow-hidden rounded border border-line">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/attachments/${p.id}`} alt={`Evidência: ${p.originalName}`} className="aspect-square w-full object-cover" loading="lazy" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
        <Card>
          <h2 className="mb-3 font-bold">Histórico</h2>
          <AuditTimeline items={timeline} />
        </Card>
      </div>
    </div>
  );
}
