// Validação de conteúdo por assinatura (magic bytes). Nunca confiar na extensão/MIME do cliente.
export type Sniffed = "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | null;

export function sniff(buf: Buffer): Sniffed {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

/** Rejeita PDFs com JavaScript/ações automáticas embutidas. */
export function pdfLooksSafe(buf: Buffer): boolean {
  const s = buf.toString("latin1");
  if (!s.includes("%%EOF")) return false;
  return !/\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|AA)\b/.test(s);
}

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "arquivo";
  const cleaned = base.normalize("NFKD").replace(/[^\w.\- ]+/g, "").trim().slice(0, 80);
  return cleaned || "arquivo";
}
