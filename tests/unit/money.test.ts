import { describe, expect, it } from "vitest";
import { amountForMinutes, amountForScaledQty, divRoundHalfUp, formatBRL, parseBRLToCents, parseQuantity, scaledToDecimalString } from "@/lib/money";

describe("dinheiro e arredondamento", () => {
  it("90 min a R$ 150,00/h = R$ 225,00", () => {
    expect(amountForMinutes(90, 15000)).toBe(22500n);
    expect(formatBRL(22500n).replace(/\s/g, " ")).toBe("R$ 225,00");
  });
  it("arredonda meio centavo para cima, por linha", () => {
    // 1 min a R$ 0,30/h = 0,5 centavo → 1 centavo
    expect(amountForMinutes(1, 30)).toBe(1n);
    // 7 min a R$ 100,00/h = 1166,666… → 1167
    expect(amountForMinutes(7, 10000)).toBe(1167n);
    expect(divRoundHalfUp(5n, 2n)).toBe(3n);
    expect(divRoundHalfUp(4n, 3n)).toBe(1n);
  });
  it("soma de quantidades sem arredondar, arredonda o valor uma vez", () => {
    const q = parseQuantity("12,3456") + parseQuantity("0,0001");
    expect(scaledToDecimalString(q)).toBe("12.3457");
    expect(amountForScaledQty(q, 1850)).toBe(22840n); // 12,3457 × 18,50 = 228,39545 → R$ 228,40
  });
  it("quantidade com mais de 4 casas é rejeitada", () => {
    expect(() => parseQuantity("1,23456")).toThrow();
  });
  it("lê valores em reais digitados", () => {
    expect(parseBRLToCents("1.234,56")).toBe(123456);
    expect(parseBRLToCents("150")).toBe(15000);
    expect(parseBRLToCents("R$ 0,05")).toBe(5);
  });
  it("valores grandes sem perda de precisão (BigInt)", () => {
    expect(amountForMinutes(60 * 1_000_000, 99_999_999)).toBe(99_999_999_000_000n);
  });
});
