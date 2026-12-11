import type { Metadata } from "next";
import Link from "next/link";
import { requirePageContext } from "@/modules/identity/context";
import { financialDashboard, operationalReport } from "@/modules/reports/service";
import { listMeasurements } from "@/modules/measurements/service";
import { can } from "@/modules/identity/permissions";
import { formatDateBR, todayInZone, toDateString, diffDays } from "@/lib/dates";
import { Card, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata: Metadata = { title: "Relatórios" };

export default async function Page() {
  const ctx = await requirePageContext("reports.operational");
  const op = await operationalReport(ctx, 30);
  const fin = can(ctx.role, "reports.financial") ? await financialDashboard(ctx) : null;
  const history = can(ctx.role, "measurements.view") ? await listMeasurements(ctx, {}, { skip: 0, take: 20 }) : null;
  return (
    <div className="space-y-5">
      <PageHeader title="Relatórios" description={`Últimos ${op.days} dias · prazo de envio: ${op.lateSubmissionDays} dia(s) após o serviço.`} />
      {fin && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Aprovado não medido (estimado)" value={<Money cents={fin.approvedNotMeasured.cents} />} hint={`${fin.approvedNotMeasured.count} lançamento(s)`} />
          <Stat label="Medido aguardando aceite" value={<Money cents={fin.awaitingAcceptance.cents} />} hint={`${fin.awaitingAcceptance.count} medição(ões)`} />
          <Stat label="Rejeitado pelo cliente" value={<Money cents={fin.rejected.cents} />} hint={`${fin.rejected.count} medição(ões)`} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-bold">Pendências por contrato</h2>
          {op.pendingByContract.length === 0 ? (
            <p className="text-sm text-muted">Sem pendências.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">Pendências por contrato</caption>
              <thead className="text-left text-xs uppercase text-muted">
                <tr>
                  <th scope="col">Contrato</th>
                  <th scope="col" className="text-right">Rascunho</th>
                  <th scope="col" className="text-right">Aguardando</th>
                  <th scope="col" className="text-right">Devolvidos</th>
                </tr>
              </thead>
              <tbody>
                {op.pendingByContract.map((p) => (
                  <tr key={p.contract.id} className="border-t border-gray-100">
                    <td>{p.contract.code}</td>
                    <td className="text-right tabular-nums">{p.draft}</td>
                    <td className="text-right tabular-nums">{p.submitted}</td>
                    <td className="text-right tabular-nums">{p.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Devoluções por operador</h2>
          {op.returnsByOperator.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma devolução no período.</p>
          ) : (
            <ul className="text-sm">
              {op.returnsByOperator.map((r) => (
                <li key={r.name} className="flex justify-between border-t border-gray-100 py-1">
                  <span>{r.name}</span>
                  <strong className="tabular-nums">{r.count}</strong>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card>
        <h2 className="mb-2 font-bold">Enviados em atraso</h2>
        {op.late.length === 0 ? (
          <p className="text-sm text-muted">Nenhum envio em atraso.</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm">
            {op.late.map((e) => (
              <li key={e.id} className="py-2">
                <Link href={`/apontamentos/${e.id}`} className="underline">
                  {formatDateBR(toDateString(e.workDate))} · {e.jobSite.name} · {e.operator.user.name}
                </Link>{" "}
                — enviado {e.firstSubmittedAt ? `${diffDays(todayInZone(ctx.timezone, e.firstSubmittedAt), toDateString(e.workDate))} dia(s) depois` : ""}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {history && (
        <Card>
          <h2 className="mb-2 font-bold">Histórico de medições</h2>
          {history.rows.length === 0 ? (
            <EmptyState title="Nenhuma medição" />
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {history.rows.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/medicoes/${m.id}`} className="underline">
                    Nº {m.number} v{m.version} · {m.contract.code} · {formatDateBR(toDateString(m.periodStart))} a {formatDateBR(toDateString(m.periodEnd))}
                  </Link>
                  <span className="flex items-center gap-2">
                    {m.status !== "DRAFT" && <Money cents={m.totalCents} />}
                    <StatusBadge status={m.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
