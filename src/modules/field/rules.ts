// Regras puras de apontamento (sem banco). Testadas em tests/unit.
import { diffDays, shiftInterval } from "@/lib/dates";
import { parseQuantity, decimalToScaled } from "@/lib/money";
import type { FieldErrors } from "@/lib/errors";
import type { EntryInput } from "./schemas";

export type ItemInfo = {
  unit: "HOUR" | "DAY" | "M3" | "TRIP" | "UNIT";
  requiresEquipment: boolean;
  equipmentCategory: string | null;
  maxQuantityPerEntry: { toString(): string } | null;
};

export type Computed = {
  startAt: Date | null;
  endAt: Date | null;
  breakMinutes: number | null;
  billableMinutes: number | null;
  quantityScaled: bigint | null;
  crossesMidnight: boolean;
  hourmeterStart: string | null;
  hourmeterEnd: string | null;
};

const MAX_SHIFT_MINUTES = 24 * 60;

/**
 * Calcula duração/quantidade e retorna erros BLOQUEANTES por campo.
 * - Hora de máquina: início e fim obrigatórios; fim <= início = turno cruzando a meia-noite.
 * - Pausas devem ser menores que a duração.
 * - Demais unidades: quantidade > 0 obrigatória; horários opcionais (evidência).
 * - Horímetro é evidência separada (não define hora faturável).
 */
export function computeEntry(input: EntryInput, item: ItemInfo, timeZone: string): { ok: true; value: Computed } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const add = (k: string, m: string) => (errors[k] ??= []).push(m);

  let startAt: Date | null = null;
  let endAt: Date | null = null;
  let crossesMidnight = false;
  let duration: number | null = null;

  if (input.startTime && input.endTime) {
    if (input.startTime === input.endTime) {
      add("endTime", "Fim igual ao início");
    } else {
      const s = shiftInterval(input.workDate, input.startTime, input.endTime, timeZone);
      startAt = s.startAt;
      endAt = s.endAt;
      crossesMidnight = s.crossesMidnight;
      duration = s.durationMinutes;
      if (duration > MAX_SHIFT_MINUTES) add("endTime", "Turno maior que 24 horas");
    }
  } else if (input.startTime || input.endTime) {
    add(input.startTime ? "endTime" : "startTime", "Informe início e fim");
  }

  let billableMinutes: number | null = null;
  let quantityScaled: bigint | null = null;
  const breakMinutes = input.breakMinutes ?? 0;

  if (item.unit === "HOUR") {
    if (!input.startTime) add("startTime", "Informe o início");
    if (!input.endTime) add("endTime", "Informe o fim");
    if (duration !== null) {
      if (breakMinutes >= duration) add("breakMinutes", "Pausas devem ser menores que a duração do turno");
      else billableMinutes = duration - breakMinutes;
    }
  } else {
    if (!input.quantity) add("quantity", "Informe a quantidade");
    else {
      quantityScaled = parseQuantity(input.quantity);
      if (quantityScaled <= 0n) add("quantity", "A quantidade deve ser maior que zero");
    }
    if (duration !== null && breakMinutes >= duration) add("breakMinutes", "Pausas devem ser menores que a duração do turno");
  }

  const hs = input.hourmeterStart?.replace(",", ".") ?? null;
  const he = input.hourmeterEnd?.replace(",", ".") ?? null;
  if ((hs && !he) || (!hs && he)) add(hs ? "hourmeterEnd" : "hourmeterStart", "Informe as duas leituras do horímetro");
  if (hs && he && Number(he) < Number(hs)) add("hourmeterEnd", "Leitura final menor que a inicial");

  if (item.requiresEquipment && !input.equipmentId) add("equipmentId", "Este item exige equipamento");

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      startAt,
      endAt,
      breakMinutes: input.startTime ? breakMinutes : null,
      billableMinutes,
      quantityScaled,
      crossesMidnight,
      hourmeterStart: hs,
      hourmeterEnd: he,
    },
  };
}

/** Sinalizações (não bloqueiam envio; vão para a revisão do gestor). */
export function computeFlags(args: {
  item: ItemInfo;
  computed: Computed;
  requiresPhoto: boolean;
  photoCount: number;
  hasRate: boolean;
  operatorOverlap: boolean;
  submittedLocalDate: string | null;
  workDate: string;
  lateSubmissionDays: number;
}): string[] {
  const flags: string[] = [];
  const { item, computed } = args;
  if (args.requiresPhoto && args.photoCount === 0) flags.push("PHOTO_MISSING");
  if (!args.hasRate) flags.push("RATE_MISSING");
  if (args.operatorOverlap) flags.push("OPERATOR_OVERLAP");
  if (item.maxQuantityPerEntry) {
    const max = decimalToScaled(item.maxQuantityPerEntry);
    const qty = item.unit === "HOUR" ? BigInt(computed.billableMinutes ?? 0) * 10_000n / 60n : (computed.quantityScaled ?? 0n);
    if (qty > max) flags.push("QTY_ABOVE_LIMIT");
  }
  if (computed.hourmeterStart && computed.hourmeterEnd && computed.billableMinutes) {
    const meterMinutes = Math.round((Number(computed.hourmeterEnd) - Number(computed.hourmeterStart)) * 60);
    const tolerance = Math.max(30, Math.round(computed.billableMinutes * 0.2));
    if (Math.abs(meterMinutes - computed.billableMinutes) > tolerance) flags.push("HOURMETER_DIVERGENCE");
  }
  if (args.submittedLocalDate && diffDays(args.submittedLocalDate, args.workDate) > args.lateSubmissionDays) {
    flags.push("LATE_SUBMISSION");
  }
  return flags;
}

/** Transições permitidas do apontamento. */
export const TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "RETURNED", "CANCELLED"],
  RETURNED: ["SUBMITTED", "CANCELLED"],
  APPROVED: ["RETURNED", "CANCELLED"],
  CANCELLED: [],
};

export function canTransition(from: string, to: string): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}
