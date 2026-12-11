import { Money } from "@/components/ui/money";
import { formatMinutes } from "@/lib/dates";
import { formatQuantity, UNIT_LABEL } from "@/lib/money";

export type TotalsLine = {
  key: string;
  itemCode: string;
  description: string;
  unit: string;
  rateCents: number;
  measuredMinutes: number | null;
  measuredScaled: bigint;
  billedScaled: bigint;
  franchiseApplied: boolean;
  amountCents: bigint;
  entryCount: number;
};

/** Tabela de linhas por item de contrato com total. Uso restrito a perfis com acesso financeiro. */
export function MeasurementTotals({ lines, totalCents }: { lines: TotalsLine[]; totalCents: bigint }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-white">
      <table className="w-full text-sm">
        <caption className="sr-only">Itens da medição</caption>
        <thead className="bg-gray-50 text-left text-xs uppercase text-muted">
          <tr>
            <th scope="col" className="px-3 py-2">Item</th>
            <th scope="col" className="hidden px-3 py-2 sm:table-cell">Lanç.</th>
            <th scope="col" className="px-3 py-2 text-right">Quantidade</th>
            <th scope="col" className="hidden px-3 py-2 text-right sm:table-cell">Tarifa</th>
            <th scope="col" className="px-3 py-2 text-right">Valor</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key} className="border-t border-gray-100 align-top">
              <td className="px-3 py-2">
                <span className="font-semibold">{l.itemCode}</span> <span className="text-muted">{l.description}</span>
                <span className="block text-xs text-muted sm:hidden">
                  {l.entryCount} lanç. · <Money cents={l.rateCents} />/{UNIT_LABEL[l.unit]?.short}
                </span>
              </td>
              <td className="hidden px-3 py-2 sm:table-cell">{l.entryCount}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {l.unit === "HOUR" && l.measuredMinutes !== null ? `${formatMinutes(l.measuredMinutes)} (${formatQuantity(l.measuredScaled, 2)} h)` : `${formatQuantity(l.measuredScaled)} ${UNIT_LABEL[l.unit]?.short}`}
                {l.franchiseApplied && (
                  <span className="block text-xs font-semibold text-amber-900">
                    Franquia: fatura {formatQuantity(l.billedScaled, 2)} {UNIT_LABEL[l.unit]?.short}
                  </span>
                )}
              </td>
              <td className="hidden px-3 py-2 text-right sm:table-cell">
                <Money cents={l.rateCents} />/{UNIT_LABEL[l.unit]?.short}
              </td>
              <td className="px-3 py-2 text-right font-semibold">
                <Money cents={l.amountCents} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-gray-800 bg-gray-50">
            <th scope="row" colSpan={2} className="px-3 py-3 text-left text-base sm:hidden">
              Total
            </th>
            <th scope="row" colSpan={4} className="hidden px-3 py-3 text-left text-base sm:table-cell">
              Total
            </th>
            <td className="px-3 py-3 text-right text-lg font-bold" colSpan={1} data-testid="measurement-total">
              <Money cents={totalCents} />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
