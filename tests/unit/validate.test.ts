import { describe, expect, it } from "vitest";
import { pdfLooksSafe, safeFileName, sniff } from "@/modules/files/validate";

describe("validação de arquivos", () => {
  it("identifica pelo conteúdo, não pela extensão", () => {
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/jpeg");
    expect(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniff(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
  });
  it("recusa PDF com JavaScript", () => {
    expect(pdfLooksSafe(Buffer.from("%PDF-1.4 /OpenAction /JavaScript %%EOF"))).toBe(false);
    expect(pdfLooksSafe(Buffer.from("%PDF-1.4 conteudo %%EOF"))).toBe(true);
  });
  it("normaliza nomes de arquivo", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("foto<script>.jpg")).toBe("fotoscript.jpg");
  });
});
