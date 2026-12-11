import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { listCustomers } from "@/modules/contracts/service";
import { can } from "@/modules/identity/permissions";
import { first, pageParams } from "@/lib/utils";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { Checkbox, Input } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { CustomerEditForm, CustomerForm } from "@/components/forms/catalog-forms";
import { createCustomerAction, updateCustomerAction } from "../actions";

export const metadata: Metadata = { title: "Clientes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("catalog.view");
  const sp = await searchParams;
  const q = first(sp.q)?.slice(0, 100);
  const inactive = first(sp.inativos) === "on";
  const pg = pageParams(sp);
  const { total, rows } = await listCustomers(ctx, { q, inactive }, pg);
  const manage = can(ctx.role, "catalog.manage");
  return (
    <>
      <PageHeader title="Clientes" />
      {manage && (
        <Card className="mb-4">
          <h2 className="mb-3 font-bold">Novo cliente</h2>
          <CustomerForm action={createCustomerAction} />
        </Card>
      )}
      <FilterBar action="/cadastros/clientes" clearHref="/cadastros/clientes">
        <Input label="Buscar" name="q" defaultValue={q} placeholder="Nome ou documento" />
        <Checkbox label="Incluir inativos" name="inativos" defaultChecked={inactive} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Nenhum cliente encontrado" />
      ) : (
        <ul className="space-y-2">
          {rows.map((c) => (
            <li key={c.id}>
              <details className="rounded-lg border border-line bg-white p-3">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{c.name}</span>
                  <span className="flex items-center gap-2 text-sm text-muted">
                    {c._count.contracts} contrato(s) <StatusBadge status={c.active ? "ACTIVE" : "INACTIVE"} />
                  </span>
                </summary>
                <div className="mt-3">
                  {manage ? <CustomerEditForm action={updateCustomerAction} c={c} /> : <p className="text-sm">{c.taxId}</p>}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/cadastros/clientes" params={{ q, inativos: inactive ? "on" : undefined }} />
    </>
  );
}
