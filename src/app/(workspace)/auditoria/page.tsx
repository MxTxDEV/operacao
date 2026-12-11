import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { ACTION_LABEL } from "@/modules/audit/service";
import { db } from "@/lib/db";
import { formatDateTimeBR } from "@/lib/dates";
import { first, pageParams } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { DataTable } from "@/components/ui/data-table";

export const metadata: Metadata = { title: "Auditoria" };

const TYPES = ["FieldEntry", "Measurement", "Membership", "Invite", "Contract", "ContractItem", "JobSite", "Equipment", "Customer", "Organization", "Attachment"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("audit.view");
  const sp = await searchParams;
  const type = first(sp.tipo);
  const entityType = type && TYPES.includes(type) ? type : undefined;
  const pg = pageParams(sp, 50);
  const where = { orgId: ctx.orgId, ...(entityType ? { entityType } : {}) };
  const [total, rows] = await Promise.all([
    db.auditEvent.count({ where }),
    db.auditEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: pg.skip, take: pg.take }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorUserId).filter(Boolean) as string[])] } }, select: { id: true, name: true } });
  const names = Object.fromEntries(users.map((u) => [u.id, u.name]));
  return (
    <>
      <PageHeader title="Auditoria" description="Trilha somente-inclusão de ações relevantes. Ninguém edita ou apaga eventos." />
      <FilterBar action="/auditoria" clearHref="/auditoria">
        <Select label="Tipo de registro" name="tipo" defaultValue={entityType ?? ""}>
          <option value="">Todos</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Sem eventos" />
      ) : (
        <DataTable
          caption="Eventos de auditoria"
          rows={rows}
          rowKey={(r) => r.id}
          mobile={(r) => (
            <div className="text-sm">
              <p className="font-semibold">{ACTION_LABEL[r.action] ?? r.action}</p>
              <p className="text-muted">
                {formatDateTimeBR(r.createdAt, ctx.timezone)} · {r.actorUserId ? (names[r.actorUserId] ?? "—") : "sistema"}
              </p>
            </div>
          )}
          columns={[
            { header: "Quando", cell: (r) => formatDateTimeBR(r.createdAt, ctx.timezone) },
            { header: "Ação", cell: (r) => ACTION_LABEL[r.action] ?? r.action },
            { header: "Quem", cell: (r) => (r.actorUserId ? (names[r.actorUserId] ?? "—") : "sistema") },
            { header: "Registro", cell: (r) => `${r.entityType}${r.entityId ? ` ${r.entityId.slice(-8)}` : ""}` },
            { header: "Requisição", cell: (r) => <span className="font-mono text-xs">{r.requestId?.slice(0, 8) ?? "—"}</span> },
          ]}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/auditoria" params={{ tipo: entityType }} />
    </>
  );
}
