import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageContext } from "@/modules/identity/context";
import { getContract } from "@/modules/contracts/service";
import { can } from "@/modules/identity/permissions";
import { AppError } from "@/lib/errors";
import { formatDateBR, todayInZone, toDateString } from "@/lib/dates";
import { formatBRL, decimalToScaled, formatQuantity, UNIT_LABEL } from "@/lib/money";
import { Card, PageHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { InlineAction } from "@/components/ui/inline-form";
import { ItemForm, RateForm } from "@/components/forms/catalog-forms";
import { addRateAction, contractStatusAction, createItemAction, updateItemAction } from "../../actions";

export const metadata: Metadata = { title: "Contrato" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext("catalog.view");
  const { id } = await params;
  let c;
  try {
    c = await getContract(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const manage = can(ctx.role, "catalog.manage");
  const showMoney = can(ctx.role, "finance.view");
  const today = todayInZone(ctx.timezone);
  return (
    <div className="space-y-5">
      <PageHeader
        title={`${c.code} — ${c.title}`}
        description={`${c.customer.name} · vigência ${formatDateBR(toDateString(c.startDate))}${c.endDate ? ` a ${formatDateBR(toDateString(c.endDate))}` : " (sem fim)"}`}
        actions={<StatusBadge status={c.status} />}
      />
      {manage && (
        <div className="flex flex-wrap gap-2">
          {c.status !== "ACTIVE" && <InlineAction action={contractStatusAction} fields={{ contractId: c.id, status: "ACTIVE" }} label="Reativar" />}
          {c.status === "ACTIVE" && <InlineAction action={contractStatusAction} fields={{ contractId: c.id, status: "SUSPENDED" }} label="Suspender" />}
          {c.status !== "CLOSED" && <InlineAction action={contractStatusAction} fields={{ contractId: c.id, status: "CLOSED" }} label="Encerrar" variant="danger" />}
        </div>
      )}
      <Card>
        <h2 className="font-bold">Obras ({c.jobSites.length})</h2>
        <ul className="mt-2 flex flex-wrap gap-2 text-sm">
          {c.jobSites.map((s) => (
            <li key={s.id}>
              <Link href={`/cadastros/obras/${s.id}`} className="underline">
                {s.code} · {s.name}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <section className="space-y-3" aria-labelledby="itens">
        <h2 id="itens" className="text-lg font-bold">
          Itens de contrato
        </h2>
        {c.items.map((it) => {
          const current = it.rates.find((r) => toDateString(r.validFrom) <= today && (!r.validTo || toDateString(r.validTo) >= today));
          return (
            <Card key={it.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {it.code} — {it.description}
                  </p>
                  <p className="text-sm text-muted">
                    {UNIT_LABEL[it.unit]?.long}
                    {it.requiresPhoto ? " · exige foto" : ""}
                    {it.requiresEquipment ? " · exige equipamento" : ""}
                    {it.equipmentCategory ? ` (${it.equipmentCategory})` : ""}
                    {it.franchiseQuantity ? ` · franquia ${formatQuantity(decimalToScaled(it.franchiseQuantity))}` : ""}
                    {it.maxQuantityPerEntry ? ` · limite/lanç. ${formatQuantity(decimalToScaled(it.maxQuantityPerEntry))}` : ""}
                  </p>
                </div>
                <span className="flex items-center gap-2">
                  {showMoney && <span className="font-bold">{current ? `${formatBRL(current.rateCents)}/${UNIT_LABEL[it.unit]?.short}` : "Sem tarifa vigente"}</span>}
                  <StatusBadge status={it.active ? "ACTIVE" : "INACTIVE"} />
                </span>
              </div>
              {showMoney && it.rates.length > 0 && (
                <table className="mt-3 w-full text-sm">
                  <caption className="sr-only">Histórico de tarifas de {it.code}</caption>
                  <thead className="text-left text-xs uppercase text-muted">
                    <tr>
                      <th scope="col">Vigência</th>
                      <th scope="col" className="text-right">
                        Tarifa
                      </th>
                      <th scope="col" className="hidden sm:table-cell">
                        Nota
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {it.rates.map((r) => (
                      <tr key={r.id} className="border-t border-gray-100">
                        <td>
                          {formatDateBR(toDateString(r.validFrom))} → {r.validTo ? formatDateBR(toDateString(r.validTo)) : "atual"}
                        </td>
                        <td className="text-right tabular-nums">{formatBRL(r.rateCents)}</td>
                        <td className="hidden text-muted sm:table-cell">{r.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {manage && (
                <div className="mt-3 space-y-3 border-t border-gray-100 pt-3">
                  <RateForm action={addRateAction} contractId={c.id} itemId={it.id} today={today} />
                  <InlineAction
                    action={updateItemAction}
                    fields={{
                      contractId: c.id,
                      itemId: it.id,
                      description: it.description,
                      requiresPhoto: String(it.requiresPhoto),
                      requiresEquipment: String(it.requiresEquipment),
                      equipmentCategory: it.equipmentCategory ?? "",
                      franchiseQuantity: it.franchiseQuantity?.toString() ?? "",
                      maxQuantityPerEntry: it.maxQuantityPerEntry?.toString() ?? "",
                      active: String(!it.active),
                    }}
                    label={it.active ? "Desativar item" : "Reativar item"}
                  />
                </div>
              )}
            </Card>
          );
        })}
        {manage && (
          <Card>
            <h3 className="mb-3 font-bold">Novo item</h3>
            <ItemForm action={createItemAction} contractId={c.id} />
          </Card>
        )}
      </section>
    </div>
  );
}
