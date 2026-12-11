import type { Metadata } from "next";
import Link from "next/link";
import { requirePageContext } from "@/modules/identity/context";
import { catalogOptions, listContracts } from "@/modules/contracts/service";
import { can } from "@/modules/identity/permissions";
import { formatDateBR, toDateString } from "@/lib/dates";
import { first, pageParams } from "@/lib/utils";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { ContractForm } from "@/components/forms/catalog-forms";
import { createContractAction } from "../actions";

export const metadata: Metadata = { title: "Contratos" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("catalog.view");
  const sp = await searchParams;
  const q = first(sp.q)?.slice(0, 100);
  const status = first(sp.status);
  const pg = pageParams(sp);
  const { total, rows } = await listContracts(ctx, { q, status }, pg);
  const manage = can(ctx.role, "catalog.manage");
  const opts = manage ? await catalogOptions(ctx) : null;
  return (
    <>
      <PageHeader title="Contratos" description="Itens mensuráveis, unidades e tarifas versionadas." />
      {opts && (
        <details className="mb-4 rounded-lg border border-line bg-white p-3">
          <summary className="cursor-pointer font-bold">+ Novo contrato</summary>
          <div className="mt-3">
            <ContractForm action={createContractAction} customers={opts.customers.map((c) => ({ id: c.id, label: c.name }))} />
          </div>
        </details>
      )}
      <FilterBar action="/cadastros/contratos" clearHref="/cadastros/contratos">
        <Input label="Buscar" name="q" defaultValue={q} placeholder="Código ou objeto" />
        <Select label="Status" name="status" defaultValue={status ?? ""}>
          <option value="">Todos</option>
          <option value="ACTIVE">Ativo</option>
          <option value="SUSPENDED">Suspenso</option>
          <option value="CLOSED">Encerrado</option>
        </Select>
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Nenhum contrato" />
      ) : (
        <DataTable
          caption="Contratos"
          rows={rows}
          rowKey={(c) => c.id}
          mobile={(c) => (
            <Link href={`/cadastros/contratos/${c.id}`} className="block">
              <span className="flex justify-between gap-2 font-semibold">
                {c.code} <StatusBadge status={c.status} />
              </span>
              <span className="block text-sm text-muted">
                {c.title} · {c.customer.name}
              </span>
            </Link>
          )}
          columns={[
            {
              header: "Código",
              cell: (c) => (
                <Link className="font-semibold underline" href={`/cadastros/contratos/${c.id}`}>
                  {c.code}
                </Link>
              ),
            },
            { header: "Objeto", cell: (c) => c.title },
            { header: "Cliente", cell: (c) => c.customer.name },
            { header: "Vigência", cell: (c) => `${formatDateBR(toDateString(c.startDate))}${c.endDate ? ` a ${formatDateBR(toDateString(c.endDate))}` : " (aberto)"}` },
            { header: "Itens/obras", cell: (c) => `${c._count.items} / ${c._count.jobSites}` },
            { header: "Status", cell: (c) => <StatusBadge status={c.status} /> },
          ]}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/cadastros/contratos" params={{ q, status }} />
      {!opts && <Card className="mt-4 text-sm text-muted">Somente administradores alteram contratos.</Card>}
    </>
  );
}
