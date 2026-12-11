// Cálculo puro da medição (sem banco). Testado em tests/unit/measurement-calc.test.ts.
import { amountForMinutes, amountForScaledQty, divRoundHalfUp, minutesToHoursScaled, QTY_SCALE } from "@/lib/money";

export type Unit = "HOUR" | "DAY" | "M3" | "TRIP" | "UNIT";

export type Candidate = {
  entryId: string;
  versionId: string;
  version: number;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "RETURNED" | "CANCELLED";
  workDate: string;
  jobSiteName: string;
  equipmentCode: string | null;
  operatorName: string;
  contractItemId: string;
  itemCode: string;
  description: string;
  unit: Unit;
  franchiseScaled: bigint | null;
  minutes: number | null;
  qtyScaled: bigint | null;
  rate: { id: string; rateCents: number; validFrom: string } | null;
  allocatedTo: { number: number; version: number } | null;
  manualExclusion: string | null;
};

export type Exclusion = { candidate: Candidate; reason: string; manual: boolean };

export const EXCLUSION_REASON = {
  SUBMITTED: "Aguardando aprovação",
  RETURNED: "Devolvido para correção",
  CANCELLED: "Cancelado",
  DRAFT: "Rascunho não enviado",
  RATE_MISSING: "Tarifa pendente para a data do serviço",
} as const;

/** Separa elegíveis e excluídos com justificativa. Ordem dos critérios importa (primeiro motivo vence). */
export function classify(candidates: Candidate[]): { included: Candidate[]; excluded: Exclusion[] } {
  const included: Candidate[] = [];
  const excluded: Exclusion[] = [];
  for (const c of candidates) {
    if (c.status !== "APPROVED") {
      excluded.push({ candidate: c, reason: EXCLUSION_REASON[c.status as keyof typeof EXCLUSION_REASON] ?? c.status, manual: false });
    } else if (c.allocatedTo) {
      excluded.push({ candidate: c, reason: `Já medido na medição nº ${c.allocatedTo.number} (v${c.allocatedTo.version})`, manual: false });
    } else if (!c.rate) {
      excluded.push({ candidate: c, reason: EXCLUSION_REASON.RATE_MISSING, manual: false });
    } else if (c.manualExclusion) {
      excluded.push({ candidate: c, reason: `Excluído na conferência: ${c.manualExclusion}`, manual: true });
    } else {
      included.push(c);
    }
  }
  return { included, excluded };
}

export type Line = {
  contractItemId: string;
  itemCode: string;
  description: string;
  unit: Unit;
  rateVersionId: string;
  rateCents: number;
  rateValidFrom: string;
  measuredMinutes: number | null;
  measuredScaled: bigint;
  billedScaled: bigint;
  franchiseApplied: boolean;
  amountCents: bigint;
  entries: Candidate[];
};

/**
 * Agrupa por item de contrato + versão de tarifa (uma mudança de tarifa no meio do período gera duas linhas).
 * Quantidades somadas sem arredondar; valor arredondado uma vez por linha (meio para cima).
 * Franquia mínima: aplicada quando o item tem uma única linha no período; quantidade faturada = max(medida, franquia).
 */
export function buildLines(included: Candidate[]): { lines: Line[]; totalCents: bigint } {
  const groups = new Map<string, Candidate[]>();
  for (const c of included) {
    if (!c.rate) throw new Error("Candidato sem tarifa não pode ser precificado");
    const key = `${c.contractItemId}|${c.rate.id}`;
    const list = groups.get(key) ?? [];
    list.push(c);
    groups.set(key, list);
  }
  const linesPerItem = new Map<string, number>();
  for (const key of groups.keys()) {
    const item = key.split("|")[0]!;
    linesPerItem.set(item, (linesPerItem.get(item) ?? 0) + 1);
  }

  const lines: Line[] = [];
  for (const entries of groups.values()) {
    const first = entries[0]!;
    const rate = first.rate!;
    const franchise = first.franchiseScaled && linesPerItem.get(first.contractItemId) === 1 ? first.franchiseScaled : null;
    let measuredMinutes: number | null = null;
    let measuredScaled: bigint;
    let billedScaled: bigint;
    let amountCents: bigint;
    let franchiseApplied = false;

    if (first.unit === "HOUR") {
      measuredMinutes = entries.reduce((s, e) => s + (e.minutes ?? 0), 0);
      measuredScaled = minutesToHoursScaled(measuredMinutes);
      let billedMinutes = measuredMinutes;
      if (franchise !== null) {
        const franchiseMinutes = Number(divRoundHalfUp(franchise * 60n, QTY_SCALE));
        if (franchiseMinutes > measuredMinutes) {
          billedMinutes = franchiseMinutes;
          franchiseApplied = true;
        }
      }
      billedScaled = minutesToHoursScaled(billedMinutes);
      amountCents = amountForMinutes(billedMinutes, rate.rateCents);
    } else {
      measuredScaled = entries.reduce((s, e) => s + (e.qtyScaled ?? 0n), 0n);
      billedScaled = measuredScaled;
      if (franchise !== null && franchise > measuredScaled) {
        billedScaled = franchise;
        franchiseApplied = true;
      }
      amountCents = amountForScaledQty(billedScaled, rate.rateCents);
    }

    lines.push({
      contractItemId: first.contractItemId,
      itemCode: first.itemCode,
      description: first.description,
      unit: first.unit,
      rateVersionId: rate.id,
      rateCents: rate.rateCents,
      rateValidFrom: rate.validFrom,
      measuredMinutes,
      measuredScaled,
      billedScaled,
      franchiseApplied,
      amountCents,
      entries: [...entries].sort((a, b) => a.workDate.localeCompare(b.workDate) || a.entryId.localeCompare(b.entryId)),
    });
  }
  lines.sort((a, b) => a.itemCode.localeCompare(b.itemCode) || a.rateValidFrom.localeCompare(b.rateValidFrom));
  const totalCents = lines.reduce((s, l) => s + l.amountCents, 0n);
  return { lines, totalCents };
}

/** Valor indicativo de um lançamento isolado (apenas exibição; o valor oficial é o da linha). */
export function entryIndicativeCents(c: Pick<Candidate, "unit" | "minutes" | "qtyScaled" | "rate">): bigint | null {
  if (!c.rate) return null;
  return c.unit === "HOUR" ? amountForMinutes(c.minutes ?? 0, c.rate.rateCents) : amountForScaledQty(c.qtyScaled ?? 0n, c.rate.rateCents);
}
