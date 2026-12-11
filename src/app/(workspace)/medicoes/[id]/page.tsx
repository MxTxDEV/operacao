import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageContext } from "@/modules/identity/context";
import { getMeasurement, measurementAllocations, previewMeasurement } from "@/modules/measurements/service";
import type { MeasurementSnapshot } from "@/modules/measurements/export-data";
import { entryIndicativeCents } from "@/modules/measurements/calc";
import { can } from "@/modules/identity/permissions";
import { ACTION_LABEL } from "@/modules/audit/service";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatDateBR, formatDateTimeBR, formatMinutes, todayInZone, toDateString } from "@/lib/dates";
import { decimalToScaled, formatBRL, formatQuantity, UNIT_LABEL } from "@/lib/money";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { AuditTimeline } from "@/components/ui/audit-timeline";
import { MeasurementWizard } from "@/components/measurements/measurement-wizard";
import { MeasurementTotals } from "@/components/measurements/measurement-totals";
import { AcceptanceForm, CloseForm, PeriodEditForm, ReasonDialogButton, SimpleActionForm } from "@/components/measurements/measurement-actions";
import {
  acceptanceAction,
  addExclusionAction,
  cancelMeasurementAction,
  closeAction,
  deleteDraftAction,
  exportAction,
  publishAction,
  removeExclusionAction,
  revisionAction,
  updatePeriodAction,
} from "../actions";

export const metadata: Metadata = { title: "Medição" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext("measurements.view");
  const { id } = await params;
  let m;
  try {
    m = await getMeasurement(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const manage = can(ctx.role, "measurements.manage");
  const tz = ctx.timezone;
  const period = `${formatDateBR(toDateString(m.periodStart))} a ${formatDateBR(toDateString(m.periodEnd))}`;
  const title = `Medição nº ${m.number} — v${m.version}`;

  if (m.status === "DRAFT") {
    if (!manage) notFound();
    const p = await previewMeasurement(ctx, m.id);
    const manualExcluded = p.excluded.filter((x) => x.manual);
    const autoExcluded = p.excluded.filter((x) => !x.manual);
    return (
      <div className="space-y-5">
        <PageHeader title={title} description={`${m.contract.code} · ${m.contract.customer.name} · ${period}`} actions={<StatusBadge status="DRAFT" />} />
        <MeasurementWizard step={2} />
        {m.supersedes && <Alert tone="info">Retificação da medição nº {m.supersedes.number} v{m.supersedes.version}. A versão anterior só será substituída quando esta for fechada.</Alert>}
        <Card>
          <h2 className="mb-3 font-bold">Período</h2>
          <PeriodEditForm action={updatePeriodAction} measurementId={m.id} contractId={m.contractId} start={toDateString(m.periodStart)} end={toDateString(m.periodEnd)} />
        </Card>
        <section aria-labelledby="conf" className="space-y-3">
          <h2 id="conf" className="text-lg font-bold">
            Conferência — {p.includedCount} lançamento(s) elegível(is)
          </h2>
          {p.lines.length === 0 ? (
            <EmptyState title="Nenhum lançamento aprovado elegível no período" description="Verifique o período, aprovações pendentes e tarifas." />
          ) : (
            <>
              <MeasurementTotals
                totalCents={p.totalCents}
                lines={p.lines.map((l) => ({ key: `${l.contractItemId}-${l.rateVersionId}`, itemCode: l.itemCode, description: l.description, unit: l.unit, rateCents: l.rateCents, measuredMinutes: l.measuredMinutes, measuredScaled: l.measuredScaled, billedScaled: l.billedScaled, franchiseApplied: l.franchiseApplied, amountCents: l.amountCents, entryCount: l.entries.length }))}
              />
              {p.lines.map((l) => (
                <details key={`${l.contractItemId}-${l.rateVersionId}`} className="rounded-lg border border-line bg-white p-3">
                  <summary className="cursor-pointer font-semibold">
                    Detalhar {l.itemCode} ({l.entries.length}) — tarifa {formatBRL(l.rateCents)}/{UNIT_LABEL[l.unit]?.short} desde {formatDateBR(l.rateValidFrom)}
                  </summary>
                  <ul className="mt-2 divide-y divide-gray-100">
                    {l.entries.map((e) => (
                      <li key={e.entryId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <Link href={`/apontamentos/${e.entryId}`} className="underline">
                          {formatDateBR(e.workDate)} · {e.jobSiteName}
                          {e.equipmentCode ? ` · ${e.equipmentCode}` : ""} · {e.operatorName} · {e.unit === "HOUR" ? formatMinutes(e.minutes ?? 0) : `${formatQuantity(e.qtyScaled ?? 0n)} ${UNIT_LABEL[e.unit]?.short}`} · ≈ {formatBRL(entryIndicativeCents(e) ?? 0n)}
                        </Link>
                        <ReasonDialogButton action={addExclusionAction} measurementId={m.id} extra={{ entryId: e.entryId }} label="Excluir" title="Excluir lançamento desta medição" description="O lançamento continua aprovado e poderá entrar em outra medição." />
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </>
          )}
          {(autoExcluded.length > 0 || manualExcluded.length > 0) && (
            <Card>
              <h3 className="font-bold">Fora desta medição ({p.excluded.length})</h3>
              <ul className="mt-2 divide-y divide-gray-100 text-sm">
                {[...manualExcluded, ...autoExcluded].map((x) => (
                  <li key={x.candidate.entryId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <Link href={`/apontamentos/${x.candidate.entryId}`} className="underline">
                        {formatDateBR(x.candidate.workDate)} · {x.candidate.itemCode} · {x.candidate.jobSiteName}
                      </Link>{" "}
                      — <strong>{x.reason}</strong>
                    </span>
                    {x.manual && <SimpleActionForm action={removeExclusionAction} measurementId={m.id} label="Desfazer exclusão" />}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
        <section aria-labelledby="fech" className="space-y-3">
          <h2 id="fech" className="text-lg font-bold">
            Fechamento
          </h2>
          {p.includedCount > 0 ? (
            <Card>
              <CloseForm action={closeAction} measurementId={m.id} totalCents={p.totalCents.toString()} count={p.includedCount} totalText={formatBRL(p.totalCents)} />
            </Card>
          ) : (
            <p className="text-sm text-muted">Sem lançamentos elegíveis para fechar.</p>
          )}
          <SimpleActionForm action={deleteDraftAction} measurementId={m.id} label="Descartar rascunho" variant="danger" />
        </section>
      </div>
    );
  }

  const snap = m.snapshot as unknown as MeasurementSnapshot | null;
  const [allocations, events] = await Promise.all([
    manage ? measurementAllocations(ctx, m.id) : Promise.resolve([]),
    manage || ctx.role === "ADMIN"
      ? db.auditEvent.findMany({ where: { orgId: ctx.orgId, entityType: "Measurement", entityId: m.id }, orderBy: { createdAt: "asc" }, take: 100 })
      : Promise.resolve([]),
  ]);
  const actorIds = [...new Set(events.map((e) => e.actorUserId).filter(Boolean) as string[])];
  const actors = Object.fromEntries((await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const valid = m.status === "CLOSED" || m.status === "PUBLISHED";
  const today = todayInZone(tz);

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={`${m.contract.code} — ${m.contract.title} · ${m.contract.customer.name} · ${period}`}
        actions={
          <span className="flex flex-wrap gap-1">
            <StatusBadge status={m.status} />
            {valid && <StatusBadge status={m.acceptanceStatus} />}
            {m.exportStatus === "EXPORTED" && <StatusBadge status="EXPORTED" />}
          </span>
        }
      />
      {m.status === "SUPERSEDED" && m.revisedBy && (
        <Alert tone="warn">
          Substituída pela <Link className="font-semibold underline" href={`/medicoes/${m.revisedBy.id}`}>versão {m.revisedBy.version}</Link>.
        </Alert>
      )}
      {m.status === "CANCELLED" && <Alert tone="info" title="Medição cancelada">{m.cancelReason}</Alert>}
      {m.revisedBy && m.revisedBy.status === "DRAFT" && manage && (
        <Alert tone="info">
          Há uma <Link className="font-semibold underline" href={`/medicoes/${m.revisedBy.id}`}>retificação em rascunho (v{m.revisedBy.version})</Link>.
        </Alert>
      )}

      {m.status !== "CANCELLED" && (
        <div className="flex flex-wrap gap-2">
          <a href={`/api/medicoes/${m.id}/pdf`} className={buttonClass("primary")} target="_blank" rel="noopener">
            Baixar PDF
          </a>
          {manage && (
            <a href={`/api/medicoes/${m.id}/pdf?fotos=1`} className={buttonClass("secondary")} target="_blank" rel="noopener">
              PDF com fotos
            </a>
          )}
          <a href={`/api/medicoes/${m.id}/csv`} className={buttonClass("secondary")}>
            Baixar CSV
          </a>
        </div>
      )}

      <MeasurementTotals
        totalCents={m.totalCents}
        lines={m.lines.map((l) => ({ key: l.id, itemCode: l.itemCode, description: l.description, unit: l.unit, rateCents: l.rateCents, measuredMinutes: l.measuredMinutes, measuredScaled: decimalToScaled(l.measuredQuantity), billedScaled: decimalToScaled(l.billedQuantity), franchiseApplied: l.franchiseApplied, amountCents: l.amountCents, entryCount: l.entryCount }))}
      />
      {snap && (
        <p className="text-sm text-muted">
          Fechada em {m.closedAt ? formatDateTimeBR(m.closedAt, tz) : "—"} por {snap.closedByName} · {snap.entryCount} lançamentos · {snap.photoCount} fotos. {snap.roundingRule}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {valid && m.acceptanceStatus === "PENDING" && (manage || (ctx.role === "CLIENT" && m.status === "PUBLISHED")) && (
          <Card>
            <h2 className="mb-3 font-bold">Conferência do cliente</h2>
            <AcceptanceForm action={acceptanceAction} measurementId={m.id} today={today} portal={ctx.role === "CLIENT"} userName={ctx.userName} />
          </Card>
        )}
        {m.acceptances.length > 0 && (
          <Card>
            <h2 className="mb-2 font-bold">Registro de conferência</h2>
            <ul className="space-y-2 text-sm">
              {m.acceptances.map((a) => (
                <li key={a.id}>
                  <StatusBadge status={a.decision} /> {a.responsibleName}
                  {a.responsibleRole ? ` (${a.responsibleRole})` : ""} em {formatDateBR(toDateString(a.decidedOn))}
                  {a.viaPortal ? " · pelo portal" : ""}
                  {a.notes && <span className="block text-muted">{a.notes}</span>}
                  {a.evidenceAttachmentId && (
                    <a className="block font-semibold underline" href={`/api/attachments/${a.evidenceAttachmentId}?download=1`}>
                      Baixar evidência
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {manage && valid && (
          <Card>
            <h2 className="mb-3 font-bold">Ações</h2>
            <div className="flex flex-wrap items-start gap-2">
              {m.status === "CLOSED" && <SimpleActionForm action={publishAction} measurementId={m.id} label="Publicar para o cliente" />}
              {m.acceptanceStatus === "ACCEPTED" && m.exportStatus === "NOT_EXPORTED" && (
                <SimpleActionForm action={exportAction} measurementId={m.id} label="Marcar como exportada para faturamento" variant="primary" />
              )}
              {m.exportStatus === "NOT_EXPORTED" && !m.revisedBy && <SimpleActionForm action={revisionAction} measurementId={m.id} label="Retificar (nova versão)" />}
              {m.exportStatus === "NOT_EXPORTED" && (
                <ReasonDialogButton action={cancelMeasurementAction} measurementId={m.id} label="Cancelar medição" title="Cancelar medição" variant="danger" description="Os lançamentos serão liberados para outra medição. O histórico é preservado." />
              )}
            </div>
            <p className="mt-3 text-xs text-muted">A medição não é nota fiscal. A exportação marca que o boletim foi conferido e entregue ao faturamento; nenhuma cobrança é emitida automaticamente.</p>
          </Card>
        )}
      </div>

      {manage && allocations.length > 0 && (
        <details className="rounded-lg border border-line bg-white p-3">
          <summary className="cursor-pointer font-bold">Lançamentos incluídos ({allocations.length}) — detalhe por obra/equipamento</summary>
          <ul className="mt-2 divide-y divide-gray-100 text-sm">
            {allocations.map((a) => (
              <li key={a.id} className="py-2">
                <Link href={`/apontamentos/${a.entry.id}`} className="underline">
                  {formatDateBR(toDateString(a.entry.workDate))} · {a.entry.contractItem.code} · {a.entry.jobSite.name}
                  {a.entry.equipment ? ` · ${a.entry.equipment.code}` : ""} · {a.entry.operator.user.name} · {a.minutes !== null ? formatMinutes(a.minutes) : formatQuantity(decimalToScaled(a.quantity))} · versão {a.entryVersion}
                </Link>
                {a.releasedAt && <span className="ml-2 text-xs text-muted">(liberado: {a.releasedReason})</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {events.length > 0 && (
        <Card>
          <h2 className="mb-3 font-bold">Histórico</h2>
          <AuditTimeline items={events.map((e) => ({ id: e.id, when: formatDateTimeBR(e.createdAt, tz), title: ACTION_LABEL[e.action] ?? e.action, who: e.actorUserId ? actors[e.actorUserId] : undefined }))} />
        </Card>
      )}
      {ctx.role === "CLIENT" && <p className="text-xs text-muted">Valores conforme boletim publicado. Dúvidas: fale com o financeiro da {ctx.orgName}.</p>}
    </div>
  );
}
