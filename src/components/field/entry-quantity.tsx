import { formatMinutes } from "@/lib/dates";
import { decimalToScaled, formatQuantity, UNIT_LABEL } from "@/lib/money";

export function EntryQuantity({ unit, minutes, quantity }: { unit: string; minutes: number | null; quantity: string | null }) {
  if (unit === "HOUR") return <span className="tabular-nums">{minutes ? formatMinutes(minutes) : "—"}</span>;
  return (
    <span className="tabular-nums">
      {quantity ? formatQuantity(decimalToScaled(quantity)) : "—"} {UNIT_LABEL[unit]?.short}
    </span>
  );
}
