"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { Alert } from "@/components/ui/card";
import { FlagBadge } from "@/components/ui/status-badge";
import { formatMinutes } from "@/lib/dates";
import { UNIT_LABEL } from "@/lib/money";
import type { FormAction } from "@/components/ui/action-form";

export type QueueRow = {
  id: string;
  version: number;
  workDate: string;
  site: string;
  item: string;
  unit: string;
  minutes: number | null;
  quantity: string | null;
  operator: string;
  equipment: string | null;
  photos: number;
  flags: { code: string; label: string }[];
  own: boolean;
};

/** Fila de aprovação com seleção para lote (somente sem pendência) e prévia do total. */
export function ReviewQueue({ rows, action }: { rows: QueueRow[]; action: FormAction }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [state, formAction, pending] = useActionState(action, null);
  const eligible = rows.filter((r) => r.flags.length === 0 && !r.own);
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const preview = useMemo(() => {
    const byUnit = new Map<string, number>();
    for (const r of rows.filter((x) => selected.has(x.id))) {
      const v = r.unit === "HOUR" ? (r.minutes ?? 0) : Number((r.quantity ?? "0").replace(",", "."));
      byUnit.set(r.unit, (byUnit.get(r.unit) ?? 0) + v);
    }
    return [...byUnit.entries()].map(([u, v]) => (u === "HOUR" ? formatMinutes(v) : `${v.toLocaleString("pt-BR")} ${UNIT_LABEL[u]?.short}`)).join(" · ");
  }, [rows, selected]);

  return (
    <form action={formAction} className="space-y-3">
      {state && !state.ok && <Alert tone="bad">{state.message}</Alert>}
      {state?.ok && <Alert tone="ok">{state.message}</Alert>}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-3">
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={eligible.length > 0 && eligible.every((r) => selected.has(r.id))}
            onChange={(e) => setSelected(e.target.checked ? new Set(eligible.map((r) => r.id)) : new Set())}
            disabled={eligible.length === 0}
          />
          Selecionar todos sem pendência ({eligible.length})
        </label>
        <span className="text-sm" aria-live="polite">
          {selected.size > 0 ? `${selected.size} selecionado(s) · ${preview}` : "Nenhum selecionado"}
        </span>
        <button type="submit" disabled={selected.size === 0 || pending} className="ml-auto min-h-11 rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">
          {pending ? "Aprovando…" : `Aprovar selecionados (${selected.size})`}
        </button>
      </div>
      {[...selected].map((id) => {
        const r = rows.find((x) => x.id === id);
        return r ? <input key={id} type="hidden" name="item" value={`${r.id}:${r.version}`} /> : null;
      })}
      <ul className="space-y-2">
        {rows.map((r) => {
          const canBatch = r.flags.length === 0 && !r.own;
          return (
            <li key={r.id} className="flex gap-3 rounded-lg border border-line bg-white p-3">
              <div className="pt-1">
                <input
                  type="checkbox"
                  className="h-6 w-6"
                  aria-label={`Selecionar ${r.item} de ${r.operator} em ${r.workDate}`}
                  checked={selected.has(r.id)}
                  onChange={() => toggle(r.id)}
                  disabled={!canBatch}
                  title={canBatch ? undefined : r.own ? "Você não pode aprovar o próprio apontamento" : "Com pendência: revise individualmente"}
                />
              </div>
              <Link href={`/apontamentos/${r.id}`} className="min-w-0 flex-1">
                <span className="block font-semibold underline">
                  {r.item} · {r.site}
                </span>
                <span className="block text-sm text-muted">
                  {r.workDate} · {r.operator}
                  {r.equipment ? ` · ${r.equipment}` : ""} · {r.unit === "HOUR" ? formatMinutes(r.minutes ?? 0) : `${r.quantity} ${UNIT_LABEL[r.unit]?.short}`} · {r.photos} foto(s) · v{r.version}
                </span>
                {r.flags.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {r.flags.map((f) => (
                      <FlagBadge key={f.code} label={f.label} />
                    ))}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </form>
  );
}
