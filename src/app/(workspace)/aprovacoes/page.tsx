import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { reviewQueue } from "@/modules/reviews/service";
import { FLAG_LABEL } from "@/modules/field/schemas";
import { visibleJobSiteIds } from "@/modules/identity/scope";
import { db } from "@/lib/db";
import { formatDateBR, isDateString, toDateString } from "@/lib/dates";
import { decimalToScaled, formatQuantity } from "@/lib/money";
import { first, pageParams } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { ReviewQueue } from "@/components/field/review-queue";
import { batchApproveAction } from "./actions";

export const metadata: Metadata = { title: "Aprovações" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext("entries.review");
  const sp = await searchParams;
  const pend = first(sp.pendencia);
  const filters = {
    jobSiteId: first(sp.obra) || undefined,
    flagged: pend === "sim" || pend === "nao" ? pend : undefined,
    from: first(sp.de) && isDateString(first(sp.de)!) ? first(sp.de) : undefined,
    to: first(sp.ate) && isDateString(first(sp.ate)!) ? first(sp.ate) : undefined,
  };
  const pg = pageParams(sp, 50);
  const { total, rows } = await reviewQueue(ctx, filters, pg);
  const ids = await visibleJobSiteIds(db, ctx);
  const sites = await db.jobSite.findMany({ where: { orgId: ctx.orgId, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } });

  return (
    <>
      <PageHeader title="Fila de aprovação" description="Apontamentos enviados nas obras sob sua gestão. Itens com pendência exigem revisão individual." />
      <FilterBar action="/aprovacoes" clearHref="/aprovacoes">
        <Select label="Obra" name="obra" defaultValue={filters.jobSiteId ?? ""}>
          <option value="">Todas</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select label="Pendências" name="pendencia" defaultValue={filters.flagged ?? ""}>
          <option value="">Todas</option>
          <option value="sim">Com pendência</option>
          <option value="nao">Sem pendência</option>
        </Select>
        <Input label="De" name="de" type="date" defaultValue={filters.from} />
        <Input label="Até" name="ate" type="date" defaultValue={filters.to} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Nada aguardando aprovação" description="Quando operadores enviarem apontamentos, eles aparecem aqui." />
      ) : (
        <ReviewQueue
          action={batchApproveAction}
          rows={rows.map((r) => ({
            id: r.id,
            version: r.currentVersion,
            workDate: formatDateBR(toDateString(r.workDate)),
            site: r.jobSite.name,
            item: `${r.contractItem.code} — ${r.contractItem.description}`,
            unit: r.contractItem.unit,
            minutes: r.billableMinutes,
            quantity: r.quantity ? formatQuantity(decimalToScaled(r.quantity)) : null,
            operator: r.operator.user.name,
            equipment: r.equipment?.code ?? null,
            photos: r._count.attachments,
            flags: r.flags.map((f) => ({ code: f, label: FLAG_LABEL[f]?.label ?? f })),
            own: r.createdById === ctx.userId,
          }))}
        />
      )}
      <Pagination page={pg.page} pageSize={pg.pageSize} total={total} basePath="/aprovacoes" params={{ obra: filters.jobSiteId, pendencia: filters.flagged, de: filters.from, ate: filters.to }} />
    </>
  );
}
