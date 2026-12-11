// Dinheiro e quantidades com aritmética inteira exata (sem float).
// - Dinheiro: centavos inteiros (bigint para agregados).
// - Quantidades não horárias: inteiro escalado em 1/10000 (4 casas decimais, igual ao NUMERIC(14,4)).
// - Horas: minutos inteiros.
//
// REGRA DE ARREDONDAMENTO (por linha de medição):
//   valor_linha = arredonda_meio_para_cima(quantidade_total_da_linha × tarifa_em_centavos)
//   - Unidade HORA: quantidade = minutos/60 → valor = round_half_up(minutos × tarifa / 60).
//   - Demais unidades: valor = round_half_up(qtd_escalada × tarifa / 10000).
//   As quantidades dos lançamentos são somadas sem arredondar; o arredondamento acontece uma vez,
//   na linha. Ex.: 90 min a R$ 150,00/h → 90 × 15000 / 60 = 22500 centavos = R$ 225,00.

export const QTY_SCALE = 10_000n;

/** Divisão inteira positiva com arredondamento meio-para-cima. */
export function divRoundHalfUp(num: bigint, den: bigint): bigint {
  if (den <= 0n) throw new Error("Divisor inválido");
  if (num < 0n) throw new Error("Valor negativo não suportado");
  return (num * 2n + den) / (den * 2n);
}

export function amountForMinutes(minutes: number | bigint, rateCentsPerHour: number | bigint): bigint {
  return divRoundHalfUp(BigInt(minutes) * BigInt(rateCentsPerHour), 60n);
}

export function amountForScaledQty(qtyScaled: bigint, rateCents: number | bigint): bigint {
  return divRoundHalfUp(qtyScaled * BigInt(rateCents), QTY_SCALE);
}

const QTY_RE = /^\d{1,10}([.,]\d{1,4})?$/;

/** "12,5" | "12.5" | "12" → 125000n. Lança erro em formato inválido. */
export function parseQuantity(input: string): bigint {
  const s = input.trim();
  if (!QTY_RE.test(s)) throw new Error("Quantidade inválida");
  const [int, frac = ""] = s.replace(",", ".").split(".") as [string, string?];
  return BigInt(int) * QTY_SCALE + BigInt((frac ?? "").padEnd(4, "0"));
}

export function isValidQuantityString(input: string): boolean {
  return QTY_RE.test(input.trim());
}

/** 125000n → "12.5000" (formato aceito por NUMERIC/Prisma Decimal). */
export function scaledToDecimalString(q: bigint): string {
  const int = q / QTY_SCALE;
  const frac = (q % QTY_SCALE).toString().padStart(4, "0");
  return `${int}.${frac}`;
}

/** Decimal/strings vindos do banco ("12.5", "12.5000") → escalado. */
export function decimalToScaled(value: { toString(): string } | string | number): bigint {
  const s = typeof value === "number" ? value.toFixed(4) : value.toString();
  return parseQuantity(s);
}

export function minutesToHoursScaled(minutes: number | bigint): bigint {
  // 4 casas: minutos/60 arredondado meio-para-cima (apenas para exibição/exportação).
  return divRoundHalfUp(BigInt(minutes) * QTY_SCALE, 60n);
}

export function formatQuantity(q: bigint, maxDecimals = 4): string {
  const int = q / QTY_SCALE;
  let frac = (q % QTY_SCALE).toString().padStart(4, "0").slice(0, maxDecimals);
  frac = frac.replace(/0+$/, "");
  const intStr = new Intl.NumberFormat("pt-BR").format(int);
  return frac ? `${intStr},${frac}` : intStr;
}

export function centsToDecimalString(cents: bigint | number): string {
  const c = BigInt(cents);
  const neg = c < 0n;
  const abs = neg ? -c : c;
  return `${neg ? "-" : ""}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(cents: bigint | number | string): string {
  const c = typeof cents === "string" ? BigInt(cents) : BigInt(cents);
  // Intl aceita string decimal exata; evita converter centavos grandes para float.
  return brl.format(centsToDecimalString(c) as unknown as number);
}

/** "1.234,56" | "1234.56" | "150" → centavos. */
export function parseBRLToCents(input: string): number {
  const s = input.trim().replace(/^R\$\s?/, "");
  let normalized: string;
  if (/^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) {
    normalized = s.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+(\.\d{1,2})?$/.test(s)) {
    normalized = s;
  } else {
    throw new Error("Valor inválido");
  }
  const [int, frac = ""] = normalized.split(".") as [string, string?];
  const cents = Number(int) * 100 + Number((frac ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > 2_000_000_000) throw new Error("Valor fora do limite");
  return cents;
}

export const UNIT_LABEL: Record<string, { short: string; long: string }> = {
  HOUR: { short: "h", long: "hora de máquina" },
  DAY: { short: "diária", long: "diária" },
  M3: { short: "m³", long: "metro cúbico" },
  TRIP: { short: "viagem", long: "viagem" },
  UNIT: { short: "un", long: "unidade" },
};
