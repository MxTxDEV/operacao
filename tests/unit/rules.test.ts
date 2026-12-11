import { describe, expect, it } from "vitest";
import { canTransition, computeEntry, computeFlags } from "@/modules/field/rules";
import type { EntryInput } from "@/modules/field/schemas";

const hourItem = { unit: "HOUR" as const, requiresEquipment: true, equipmentCategory: "Escavadeira", maxQuantityPerEntry: "12" };
const base: EntryInput = { jobSiteId: "s", contractItemId: "i", equipmentId: "eq", workDate: "2026-03-10", breakMinutes: 0, notes: "" };

describe("regras do apontamento", () => {
  it("calcula minutos faturáveis descontando pausa", () => {
    const r = computeEntry({ ...base, startTime: "07:00", endTime: "17:00", breakMinutes: 60 }, hourItem, "America/Sao_Paulo");
    expect(r.ok && r.value.billableMinutes).toBe(540);
  });
  it("bloqueia pausa maior que o turno e hora igual", () => {
    expect(computeEntry({ ...base, startTime: "07:00", endTime: "08:00", breakMinutes: 60 }, hourItem, "America/Sao_Paulo").ok).toBe(false);
    expect(computeEntry({ ...base, startTime: "07:00", endTime: "07:00" }, hourItem, "America/Sao_Paulo").ok).toBe(false);
  });
  it("quantidade obrigatória e positiva para m³", () => {
    const m3 = { unit: "M3" as const, requiresEquipment: false, equipmentCategory: null, maxQuantityPerEntry: null };
    expect(computeEntry({ ...base }, m3, "America/Sao_Paulo").ok).toBe(false);
    expect(computeEntry({ ...base, quantity: "0" }, m3, "America/Sao_Paulo").ok).toBe(false);
    const ok = computeEntry({ ...base, quantity: "12,5" }, m3, "America/Sao_Paulo");
    expect(ok.ok && ok.value.quantityScaled).toBe(125000n);
  });
  it("sinaliza foto faltante, tarifa, atraso, limite e horímetro", () => {
    const r = computeEntry({ ...base, startTime: "06:00", endTime: "19:30", hourmeterStart: "100", hourmeterEnd: "105" }, hourItem, "America/Sao_Paulo");
    if (!r.ok) throw new Error("esperado ok");
    const flags = computeFlags({
      item: hourItem, computed: r.value, requiresPhoto: true, photoCount: 0, hasRate: false, operatorOverlap: true,
      submittedLocalDate: "2026-03-20", workDate: "2026-03-10", lateSubmissionDays: 3,
    });
    expect(flags.sort()).toEqual(["HOURMETER_DIVERGENCE", "LATE_SUBMISSION", "OPERATOR_OVERLAP", "PHOTO_MISSING", "QTY_ABOVE_LIMIT", "RATE_MISSING"]);
  });
  it("transições permitidas", () => {
    expect(canTransition("DRAFT", "SUBMITTED")).toBe(true);
    expect(canTransition("APPROVED", "DRAFT")).toBe(false);
    expect(canTransition("CANCELLED", "SUBMITTED")).toBe(false);
  });
});
