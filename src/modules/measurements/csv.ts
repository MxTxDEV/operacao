import { toCsv, text, num } from "@/lib/csv";
import { centsToDecimalString, decimalToScaled, UNIT_LABEL } from "@/lib/money";
import { formatDateBR } from "@/lib/dates";
import type { ExportData } from "./export-data";

/** Cabeçalhos fixos — não alterar a ordem sem versionar o layout de importação. */
export const CSV_HEADERS = [
  "medicao_numero",
  "medicao_versao",
  "contrato",
  "cliente",
  "periodo_inicio",
  "periodo_fim",
  "item_codigo",
  "item_descricao",
  "unidade",
  "quantidade_medida",
  "quantidade_faturada",
  "franquia_aplicada",
  "tarifa_reais",
  "valor_reais",
  "valor_centavos",
  "lancamentos",
] as const;

const commaDecimal = (s: string) => s.replace(".", ",");

function qty(q: { toString(): string }): string {
  const scaled = decimalToScaled(q);
  const int = scaled / 10_000n;
  const frac = (scaled % 10_000n).toString().padStart(4, "0");
  return `${int},${frac}`;
}

export function measurementCsv(d: ExportData): string {
  const rows = d.lines.map((l) => [
    num(String(d.number)),
    num(String(d.version)),
    text(d.snapshot.contract.code),
    text(d.snapshot.customer.name),
    text(formatDateBR(d.periodStart)),
    text(formatDateBR(d.periodEnd)),
    text(l.itemCode),
    text(l.description),
    text(UNIT_LABEL[l.unit]?.short ?? l.unit),
    num(qty(l.measuredQuantity)),
    num(qty(l.billedQuantity)),
    text(l.franchiseApplied ? "sim" : "nao"),
    num(commaDecimal(centsToDecimalString(l.rateCents))),
    num(commaDecimal(centsToDecimalString(l.amountCents))),
    num(l.amountCents.toString()),
    num(String(l.entryCount)),
  ]);
  return toCsv(CSV_HEADERS, rows);
}
