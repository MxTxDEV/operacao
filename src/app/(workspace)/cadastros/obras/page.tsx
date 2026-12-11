import type { Metadata } from "next";
import Link from "next/link";
import { requirePageContext } from "@/modules/identity/context";
import { catalogOptions, listJobSites } from "@/modules/contracts/service";
import { can } from "@/modules/identity/permissions";
import { first, pageParams } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { Checkbox, Input } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { JobSiteForm } from "@/components/forms/catalog-forms";
import { createJobSiteAction } from "../actions";

export const metadata: Metadata = { title: "Obras" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("catalog.view");
  const sp = await searchParams;
  const q = first(sp.q)?.slice(0, 100);
  const inactive = first(sp.inativos) === "on";
  const pg = pageParams(sp);
  const { total, rows } = await listJobSites(ctx, { q, inactive }, pg);
  const manage = can(ctx.role, "catalog.manage");
  const opts = manage ? await catalogOptions(ctx) : null;
  return (
    <>
      <PageHeader title="Obras" description="Frentes de serviço, contrato vinculado e equipe alocada." />
      {opts && (
        <details className="mb-4 rounded-lg border border-line bg-white p-3">
          <summary className="cursor-pointer font-bold">+ Nova obra</summary>
          <div className="mt-3">
            <JobSiteForm action={createJobSiteAction} contracts={opts.contracts.filter((c) => c.status === "ACTIVE").map((c) => ({ id: c.id, label: `${c.code} — ${c.title}` }))} />
          </div>
        </details>
      )}
      <FilterBar action="/cadastros/obras" clearHref="/cadastros/obras">
        <Input label="Buscar" name="q" defaultValue={q} placeholder="Nome, código ou cidade" />
        <Checkbox label="Incluir inativas" name="inativos" defaultChecked={inactive} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Nenhuma obra" />
      ) : (
        <DataTable
          caption="Obras"
          rows={rows}
          rowKey={(s) => s.id}
          mobile={(s) => (
            <Link href={`/cadastros/obras/${s.id}`} className="block">
              <span className="flex justify-between gap-2 font-semibold">
                {s.name} <StatusBadge status={s.active ? "ACTIVE" : "INACTIVE"} />
              </span>
              <span className="block text-sm text-muted">
                {s.code} · {s.contract.code} · {s._count.assignments} pessoa(s)
              </span>
            </Link>
          )}
          columns={[
            {
              header: "Obra",
              cell: (s) => (
                <Link className="font-semibold underline" href={`/cadastros/obras/${s.id}`}>
                  {s.code} · {s.name}
                </Link>
              ),
            },
            { header: "Cliente", cell: (s) => s.customer.name },
            { header: "Contrato", cell: (s) => s.contract.code },
            { header: "Cidade", cell: (s) => s.city ?? "—" },
            { header: "Equipe", cell: (s) => s._count.assignments },
            { header: "Status", cell: (s) => <StatusBadge status={s.active ? "ACTIVE" : "INACTIVE"} /> },
          ]}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/cadastros/obras" params={{ q, inativos: inactive ? "on" : undefined }} />
    </>
  );
}
