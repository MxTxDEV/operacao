import { describe, expect, it } from "vitest";
import { num, sanitizeText, text, toCsv } from "@/lib/csv";

describe("CSV", () => {
  it("neutraliza fórmulas em campos de texto", () => {
    for (const v of ["=1+1", "+SOMA(A1)", "-2", "@cmd", "\tx", "\rx"]) expect(sanitizeText(v).startsWith("'")).toBe(true);
    expect(sanitizeText("Escavadeira")).toBe("Escavadeira");
  });
  it("gera BOM, ; e CRLF com aspas quando necessário", () => {
    const csv = toCsv(["a", "b"], [[text('x;"y"'), num("225,00")], [text("=HYPERLINK()"), num("1")]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe('﻿a;b\r\n"x;""y""";225,00\r\n\'=HYPERLINK();1\r\n');
  });
  it("rejeita número mal formatado e colunas faltando", () => {
    expect(() => num("=1")).toThrow();
    expect(() => toCsv(["a", "b"], [[text("x")]])).toThrow();
  });
});
