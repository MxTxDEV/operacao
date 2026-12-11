import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Column<T> = { header: string; cell: (row: T) => ReactNode; className?: string; align?: "right" };

/**
 * Tabela no desktop; no celular vira lista de cartões (sem rolagem horizontal).
 * `mobile` define o conteúdo do cartão.
 */
export function DataTable<T>({ rows, columns, rowKey, mobile, caption }: { rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; mobile: (r: T) => ReactNode; caption: string }) {
  return (
    <>
      <ul className="space-y-2 md:hidden" aria-label={caption}>
        {rows.map((r) => (
          <li key={rowKey(r)} className="rounded-lg border border-line bg-white p-3">
            {mobile(r)}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-lg border border-line bg-white md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b border-line bg-gray-50 text-xs uppercase tracking-wide text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.header} scope="col" className={cn("px-3 py-2 font-semibold", c.align === "right" && "text-right", c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                {columns.map((c) => (
                  <td key={c.header} className={cn("px-3 py-2 align-top", c.align === "right" && "text-right tabular-nums", c.className)}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
