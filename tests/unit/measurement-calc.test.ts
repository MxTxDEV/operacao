import { describe, expect, it } from "vitest";
import { buildLines, classify, type Candidate } from "@/modules/measurements/calc";

let i = 0;
function c(p: Partial<Candidate>): Candidate {
  i++;
  return {
    entryId: `e${i}`, versionId: `v${i}`, version: 1, status: "APPROVED", workDate: "2026-03-10", jobSiteName: "Obra", equipmentCode: null,
    operatorName: "Op", contractItemId: "item-h", itemCode: "ESC-H", description: "Hora", unit: "HOUR", franchiseScaled: null,
    minutes: 90, qtyScaled: null, rate: { id: "r1", rateCents: 15000, validFrom: "2026-01-01" }, allocatedTo: null, manualExclusion: null, ...p,
  };
}

describe("cálculo da medição", () => {
  it("90 min × R$150/h = R$225,00 na linha", () => {
    const { lines, totalCents } = buildLines([c({})]);
    expect(lines[0]!.amountCents).toBe(22500n);
    expect(totalCents).toBe(22500n);
  });
  it("arredonda uma vez por linha, não por lançamento", () => {
    // 3 × 7 min a R$100/h: por linha = 21 min = 3500; por lançamento seria 3 × 1167 = 3501
    const { totalCents } = buildLines([c({ minutes: 7, rate: { id: "r", rateCents: 10000, validFrom: "2026-01-01" } }), c({ minutes: 7, rate: { id: "r", rateCents: 10000, validFrom: "2026-01-01" } }), c({ minutes: 7, rate: { id: "r", rateCents: 10000, validFrom: "2026-01-01" } })]);
    expect(totalCents).toBe(3500n);
  });
  it("mudança de tarifa no período gera duas linhas", () => {
    const { lines, totalCents } = buildLines([
      c({ minutes: 60, rate: { id: "a", rateCents: 22000, validFrom: "2026-01-01" } }),
      c({ minutes: 60, rate: { id: "b", rateCents: 23000, validFrom: "2026-03-01" } }),
    ]);
    expect(lines.map((l) => l.rateCents)).toEqual([22000, 23000]);
    expect(totalCents).toBe(45000n);
  });
  it("franquia mínima aplicada quando medido abaixo", () => {
    const { lines } = buildLines([c({ unit: "M3", minutes: null, qtyScaled: 50_000n, franchiseScaled: 100_000n, rate: { id: "m", rateCents: 1850, validFrom: "2026-01-01" } })]);
    expect(lines[0]!.franchiseApplied).toBe(true);
    expect(lines[0]!.amountCents).toBe(18500n);
  });
  it("exclui não aprovados, já medidos, sem tarifa e excluídos manualmente com motivo", () => {
    const { included, excluded } = classify([
      c({}), c({ status: "SUBMITTED" }), c({ allocatedTo: { number: 3, version: 1 } }), c({ rate: null }), c({ manualExclusion: "Serviço refeito" }),
    ]);
    expect(included).toHaveLength(1);
    expect(excluded.map((e) => e.reason)).toEqual([
      "Aguardando aprovação", "Já medido na medição nº 3 (v1)", "Tarifa pendente para a data do serviço", "Excluído na conferência: Serviço refeito",
    ]);
  });
});
