import type { Metadata } from "next";
import Link from "next/link";
import { requirePageContext } from "@/modules/identity/context";
import { listMeasurements } from "@/modules/measurements/service";
import { can } from "@/modules/identity/permissions";
import { db } from "@/lib/db";
import { formatDateBR, toDateString } from "@/lib/dates";
import { first, pageParams } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/field";
import { Money } from "@/components/ui/money";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata: Metadata = { title: "Medições" };

const STATUS = { DRAFT: "Rascunho", CLOSED: "Fechada", PUBLISHED: "Publicada", SUPERSEDED: "Substituída", CANCELLED: "Cancelada" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("measurements.view");
  const sp = await searchParams;
  const status = first(sp.status);
  const filters = { status: status && status in STATUS ? status : undefined, contractId: first(sp.contrato) || undefined };
  const pg = pageParams(sp);
  const { total, rows } = await listMeasurements(ctx, filters, pg);
  const manage = can(ctx.role, "measurements.manage");
  const contracts = manage ? await db.contract.findMany({ where: { orgId: ctx.orgId }, select: { id: true, code: true }, orderBy: { code: "asc" } }) : [];
  return (
    <>
      <PageHeader
        title="Medições"
        description="Boletins de medição por contrato e período."
        actions={
          manage ? (
            <Link href="/medicoes/nova" className={buttonClass("primary")}>
              + Nova medição
            </Link>
          ) : null
        }
      />
      {manage && (
        <FilterBar action="/medicoes" clearHref="/medicoes">
          <Select label="Status" name="status" defaultValue={filters.status ?? ""}>
            <option value="">Todos</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select label="Contrato" name="contrato" defaultValue={filters.contractId ?? ""}>
            <option value="">Todos</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </Select>
        </FilterBar>
      )}
      {rows.length === 0 ? (
        <EmptyState title="Nenhuma medição" description={manage ? "Crie a primeira medição escolhendo contrato e período." : undefined} />
      ) : (
        <DataTable
          caption="Medições"
          rows={rows}
          rowKey={(m) => m.id}
          mobile={(m) => (
            <Link href={`/medicoes/${m.id}`} className="block">
              <span className="flex justify-between gap-2 font-semibold">
                <span>
                  Nº {m.number} v{m.version} · {m.contract.code}
                </span>
                <Money cents={m.totalCents} />
              </span>
              <span className="block text-sm text-muted">
                {formatDateBR(toDateString(m.periodStart))} a {formatDateBR(toDateString(m.periodEnd))}
              </span>
              <span className="mt-1 flex flex-wrap gap-1">
                <StatusBadge status={m.status} />
                {m.status !== "DRAFT" && m.status !== "CANCELLED" && <StatusBadge status={m.acceptanceStatus} />}
              </span>
            </Link>
          )}
          columns={[
            {
              header: "Nº",
              cell: (m) => (
                <Link href={`/medicoes/${m.id}`} className="font-semibold underline">
                  {m.number} v{m.version}
                </Link>
              ),
            },
            { header: "Contrato", cell: (m) => `${m.contract.code} · ${m.contract.customer.name}` },
            { header: "Período", cell: (m) => `${formatDateBR(toDateString(m.periodStart))} a ${formatDateBR(toDateString(m.periodEnd))}` },
            { header: "Total", align: "right", cell: (m) => (m.status === "DRAFT" ? "—" : <Money cents={m.totalCents} />) },
            {
              header: "Situação",
              cell: (m) => (
                <span className="flex flex-wrap gap-1">
                  <StatusBadge status={m.status} />
                  {(m.status === "CLOSED" || m.status === "PUBLISHED") && <StatusBadge status={m.acceptanceStatus} />}
                  {m.exportStatus === "EXPORTED" && <StatusBadge status="EXPORTED" />}
                </span>
              ),
            },
          ]}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/medicoes" params={{ status: filters.status, contrato: filters.contractId }} />
    </>
  );
}
