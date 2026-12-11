import type { Metadata } from "next";
import Link from "next/link";
import { requirePageContext } from "@/modules/identity/context";
import { listEntries } from "@/modules/field/service";
import { STATUS_LABEL } from "@/modules/field/schemas";
import { visibleJobSiteIds } from "@/modules/identity/scope";
import { db } from "@/lib/db";
import { formatDateBR, isDateString, toDateString } from "@/lib/dates";
import { first, pageParams } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { FlagBadge, StatusBadge } from "@/components/ui/status-badge";
import { EntryQuantity } from "@/components/field/entry-quantity";
import { FLAG_LABEL } from "@/modules/field/schemas";

export const metadata: Metadata = { title: "Apontamentos" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("entries.view");
  const sp = await searchParams;
  const status = first(sp.status);
  const filters = {
    status: status && status in STATUS_LABEL ? status : undefined,
    jobSiteId: first(sp.obra) || undefined,
    from: first(sp.de) && isDateString(first(sp.de)!) ? first(sp.de) : undefined,
    to: first(sp.ate) && isDateString(first(sp.ate)!) ? first(sp.ate) : undefined,
  };
  const pg = pageParams(sp);
  const { total, rows } = await listEntries(ctx, filters, pg);
  const ids = await visibleJobSiteIds(db, ctx);
  const sites = await db.jobSite.findMany({ where: { orgId: ctx.orgId, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } });

  return (
    <>
      <PageHeader
        title={ctx.role === "OPERATOR" ? "Meus apontamentos" : "Apontamentos"}
        actions={
          ctx.role === "OPERATOR" ? (
            <Link href="/apontamentos/novo" className={buttonClass("primary")}>
              + Novo apontamento
            </Link>
          ) : null
        }
      />
      <FilterBar action="/apontamentos" clearHref="/apontamentos">
        <Select label="Status" name="status" defaultValue={filters.status ?? ""}>
          <option value="">Todos</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <Select label="Obra" name="obra" defaultValue={filters.jobSiteId ?? ""}>
          <option value="">Todas</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Input label="De" name="de" type="date" defaultValue={filters.from} />
        <Input label="Até" name="ate" type="date" defaultValue={filters.to} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Nenhum apontamento encontrado" description="Ajuste os filtros ou crie um novo apontamento." />
      ) : (
        <DataTable
          caption="Apontamentos"
          rows={rows}
          rowKey={(r) => r.id}
          mobile={(e) => (
            <Link href={`/apontamentos/${e.id}`} className="block">
              <span className="flex items-start justify-between gap-2">
                <span className="font-semibold">
                  {e.contractItem.code} · {e.jobSite.name}
                </span>
                <StatusBadge status={e.status} />
              </span>
              <span className="mt-1 block text-sm text-muted">
                {formatDateBR(toDateString(e.workDate))} · <EntryQuantity unit={e.contractItem.unit} minutes={e.billableMinutes} quantity={e.quantity?.toString() ?? null} />
                {ctx.role !== "OPERATOR" && ` · ${e.operator.user.name}`}
              </span>
              {e.flags.length > 0 && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {e.flags.map((f) => (
                    <FlagBadge key={f} label={FLAG_LABEL[f]?.label ?? f} />
                  ))}
                </span>
              )}
            </Link>
          )}
          columns={[
            { header: "Data", cell: (e) => formatDateBR(toDateString(e.workDate)) },
            {
              header: "Serviço",
              cell: (e) => (
                <Link className="font-semibold underline" href={`/apontamentos/${e.id}`}>
                  {e.contractItem.code} — {e.contractItem.description}
                </Link>
              ),
            },
            { header: "Obra", cell: (e) => e.jobSite.name },
            { header: "Equip.", cell: (e) => e.equipment?.code ?? "—" },
            { header: "Operador", cell: (e) => e.operator.user.name },
            { header: "Qtd.", align: "right", cell: (e) => <EntryQuantity unit={e.contractItem.unit} minutes={e.billableMinutes} quantity={e.quantity?.toString() ?? null} /> },
            {
              header: "Status",
              cell: (e) => (
                <span className="flex flex-wrap gap-1">
                  <StatusBadge status={e.status} />
                  {e.flags.map((f) => (
                    <FlagBadge key={f} label={FLAG_LABEL[f]?.label ?? f} />
                  ))}
                </span>
              ),
            },
          ]}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/apontamentos" params={{ status: filters.status, obra: filters.jobSiteId, de: filters.from, ate: filters.to }} />
    </>
  );
}
