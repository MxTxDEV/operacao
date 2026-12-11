import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageContext } from "@/modules/identity/context";
import { catalogOptions, getJobSite } from "@/modules/contracts/service";
import { can, ROLE_LABEL } from "@/modules/identity/permissions";
import { AppError } from "@/lib/errors";
import { formatDateBR, todayInZone, toDateString } from "@/lib/dates";
import { Card, PageHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { InlineAction } from "@/components/ui/inline-form";
import { AssignmentForm } from "@/components/forms/catalog-forms";
import { createAssignmentAction, endAssignmentAction, jobSiteActiveAction } from "../../actions";

export const metadata: Metadata = { title: "Obra" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext("catalog.view");
  const { id } = await params;
  let s;
  try {
    s = await getJobSite(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const manage = can(ctx.role, "catalog.manage");
  const opts = manage ? await catalogOptions(ctx) : null;
  return (
    <div className="space-y-5">
      <PageHeader
        title={`${s.code} · ${s.name}`}
        description={
          <>
            {s.customer.name} · contrato{" "}
            <Link className="underline" href={`/cadastros/contratos/${s.contract.id}`}>
              {s.contract.code}
            </Link>
            {s.city ? ` · ${s.city}` : ""}
          </>
        }
        actions={<StatusBadge status={s.active ? "ACTIVE" : "INACTIVE"} />}
      />
      {manage && <InlineAction action={jobSiteActiveAction} fields={{ jobSiteId: s.id, active: String(!s.active) }} label={s.active ? "Desativar obra" : "Reativar obra"} />}
      <Card>
        <h2 className="mb-3 font-bold">Equipe e alocações</h2>
        {s.assignments.length === 0 ? (
          <p className="text-sm text-muted">Ninguém alocado. Operadores só lançam em obras onde estão alocados.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {s.assignments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <strong>{a.membership.user.name}</strong> · {a.siteRole === "MANAGER" ? "Gestor" : "Operador"} ({ROLE_LABEL[a.membership.role]}) · desde {formatDateBR(toDateString(a.startDate))}
                  {a.endDate ? ` até ${formatDateBR(toDateString(a.endDate))}` : ""}
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge status={a.active ? "ACTIVE" : "INACTIVE"} />
                  {manage && a.active && <InlineAction action={endAssignmentAction} fields={{ assignmentId: a.id, jobSiteId: s.id }} label="Encerrar" />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {opts && (
        <Card>
          <h2 className="mb-3 font-bold">Alocar pessoa</h2>
          <AssignmentForm action={createAssignmentAction} jobSiteId={s.id} today={todayInZone(ctx.timezone)} members={opts.members.map((m) => ({ id: m.id, role: m.role, label: `${m.user.name} (${ROLE_LABEL[m.role]})` }))} />
        </Card>
      )}
    </div>
  );
}
