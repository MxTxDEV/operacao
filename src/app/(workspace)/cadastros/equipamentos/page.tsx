import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { listEquipment } from "@/modules/contracts/service";
import { can } from "@/modules/identity/permissions";
import { first, pageParams } from "@/lib/utils";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { EquipmentForm, EquipmentStatusForm } from "@/components/forms/catalog-forms";
import { createEquipmentAction, equipmentStatusAction } from "../actions";

export const metadata: Metadata = { title: "Equipamentos" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("catalog.view");
  const sp = await searchParams;
  const q = first(sp.q)?.slice(0, 100);
  const status = first(sp.status);
  const pg = pageParams(sp);
  const { total, rows } = await listEquipment(ctx, { q, status }, pg);
  const manage = can(ctx.role, "catalog.manage");
  return (
    <>
      <PageHeader title="Equipamentos" description="Equipamentos em manutenção ou inativos não podem receber apontamentos." />
      {manage && (
        <Card className="mb-4">
          <h2 className="mb-3 font-bold">Novo equipamento</h2>
          <EquipmentForm action={createEquipmentAction} />
        </Card>
      )}
      <FilterBar action="/cadastros/equipamentos" clearHref="/cadastros/equipamentos">
        <Input label="Buscar" name="q" defaultValue={q} placeholder="Código, nome, categoria" />
        <Select label="Status" name="status" defaultValue={status ?? ""}>
          <option value="">Todos</option>
          <option value="ACTIVE">Ativo</option>
          <option value="MAINTENANCE">Manutenção</option>
          <option value="INACTIVE">Inativo</option>
        </Select>
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Nenhum equipamento" />
      ) : (
        <DataTable
          caption="Equipamentos"
          rows={rows}
          rowKey={(e) => e.id}
          mobile={(e) => (
            <div>
              <p className="flex justify-between gap-2 font-semibold">
                {e.code} · {e.name} <StatusBadge status={e.status} />
              </p>
              <p className="text-sm text-muted">
                {e.category}
                {e.identifier ? ` · ${e.identifier}` : ""}
              </p>
              {manage && <EquipmentStatusForm action={equipmentStatusAction} id={e.id} status={e.status} />}
            </div>
          )}
          columns={[
            { header: "Código", cell: (e) => <strong>{e.code}</strong> },
            { header: "Nome", cell: (e) => e.name },
            { header: "Categoria", cell: (e) => e.category },
            { header: "Identificação", cell: (e) => e.identifier ?? "—" },
            { header: "Status", cell: (e) => (manage ? <EquipmentStatusForm action={equipmentStatusAction} id={e.id} status={e.status} /> : <StatusBadge status={e.status} />) },
          ]}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/cadastros/equipamentos" params={{ q, status }} />
    </>
  );
}
