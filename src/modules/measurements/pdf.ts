import "server-only";
import PDFDocument from "pdfkit";
import { brand } from "@/lib/brand";
import { formatBRL, formatQuantity, decimalToScaled, UNIT_LABEL } from "@/lib/money";
import { formatDateBR, formatDateTimeBR } from "@/lib/dates";
import type { ExportData } from "./export-data";

type Photo = { buffer: Buffer; caption: string };

const A4 = { w: 595.28, h: 841.89 };
const M = 40;

const COLS = [
  { key: "code", title: "Item", w: 55, align: "left" as const },
  { key: "desc", title: "Descrição", w: 170, align: "left" as const },
  { key: "unit", title: "Un.", w: 40, align: "left" as const },
  { key: "qty", title: "Quantidade", w: 70, align: "right" as const },
  { key: "rate", title: "Tarifa", w: 80, align: "right" as const },
  { key: "amount", title: "Valor", w: 100, align: "right" as const },
];

/** PDF A4 com texto pesquisável (fontes padrão), cabeçalho de tabela repetido e paginação "x de y". */
export async function measurementPdf(d: ExportData, photos: Photo[] = []): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: M, bottom: M + 20, left: M, right: M },
    bufferPages: true,
    info: {
      Title: `Boletim de medição nº ${d.number} v${d.version}`,
      Author: d.snapshot.org.name,
      Creator: brand.productName,
    },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const accent = /^#[0-9a-f]{6}$/i.test(d.snapshot.org.brandColor) ? d.snapshot.org.brandColor : brand.defaultAccent;
  const tz = d.snapshot.org.timezone;

  // Cabeçalho do documento
  doc.rect(0, 0, A4.w, 8).fill(accent);
  doc.fillColor("#111827").font("Helvetica-Bold").fontSize(16).text(d.snapshot.org.name, M, M);
  if (d.snapshot.org.legalName || d.snapshot.org.taxId) {
    doc.font("Helvetica").fontSize(9).fillColor("#374151").text([d.snapshot.org.legalName, d.snapshot.org.taxId].filter(Boolean).join(" · "));
  }
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#111827").text(`Boletim de Medição nº ${d.number} — versão ${d.version}`);
  doc.moveDown(0.4);
  doc.font("Helvetica").fontSize(10).fillColor("#111827");
  const meta: [string, string][] = [
    ["Cliente", `${d.snapshot.customer.name}${d.snapshot.customer.taxId ? ` (${d.snapshot.customer.taxId})` : ""}`],
    ["Contrato", `${d.snapshot.contract.code} — ${d.snapshot.contract.title}`],
    ["Período", `${formatDateBR(d.periodStart)} a ${formatDateBR(d.periodEnd)}`],
    ["Fechada em", `${formatDateTimeBR(d.closedAt, tz)} por ${d.snapshot.closedByName}`],
  ];
  for (const [k, v] of meta) {
    doc.font("Helvetica-Bold").text(`${k}: `, { continued: true }).font("Helvetica").text(v);
  }
  if (d.status === "SUPERSEDED") {
    doc.moveDown(0.3).font("Helvetica-Bold").fillColor("#b91c1c").text("VERSÃO SUBSTITUÍDA POR RETIFICAÇÃO — sem validade comercial.").fillColor("#111827");
  }
  doc.moveDown(0.8);

  // Tabela
  const tableX = M;
  const rowH = 18;
  const drawHeader = () => {
    const y = doc.y;
    doc.rect(tableX, y, COLS.reduce((s, c) => s + c.w, 0), rowH).fill("#1f2937");
    let x = tableX;
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#ffffff");
    for (const c of COLS) {
      doc.text(c.title, x + 4, y + 5, { width: c.w - 8, align: c.align, lineBreak: false });
      x += c.w;
    }
    doc.fillColor("#111827").font("Helvetica").fontSize(9);
    doc.y = y + rowH;
  };
  const bottomLimit = A4.h - M - 40;
  drawHeader();

  d.lines.forEach((l, i) => {
    const unit = UNIT_LABEL[l.unit]?.short ?? l.unit;
    const qtyText = formatQuantity(decimalToScaled(l.billedQuantity), 2) + (l.franchiseApplied ? " *" : "");
    const cells: Record<string, string> = {
      code: l.itemCode,
      desc: l.description,
      unit,
      qty: qtyText,
      rate: `${formatBRL(l.rateCents)}/${unit}`,
      amount: formatBRL(l.amountCents),
    };
    const descH = doc.heightOfString(cells.desc!, { width: COLS[1]!.w - 8 });
    const h = Math.max(rowH, descH + 8);
    if (doc.y + h > bottomLimit) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    if (i % 2 === 1) doc.rect(tableX, y, COLS.reduce((s, c) => s + c.w, 0), h).fill("#f3f4f6").fillColor("#111827");
    let x = tableX;
    for (const c of COLS) {
      doc.text(cells[c.key]!, x + 4, y + 4, { width: c.w - 8, align: c.align });
      x += c.w;
    }
    doc.y = y + h;
  });

  if (doc.y + 60 > bottomLimit) doc.addPage();
  doc.moveDown(0.5);
  const totalW = COLS.reduce((s, c) => s + c.w, 0);
  doc.rect(tableX, doc.y, totalW, 24).fill(accent);
  const ty = doc.y;
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11);
  doc.text("TOTAL DA MEDIÇÃO", tableX + 6, ty + 7, { width: totalW / 2 });
  doc.text(formatBRL(d.totalCents), tableX + totalW / 2, ty + 7, { width: totalW / 2 - 6, align: "right" });
  doc.y = ty + 32;
  doc.fillColor("#111827").font("Helvetica").fontSize(8);
  if (d.lines.some((l) => l.franchiseApplied)) doc.text("* Quantidade faturada pela franquia mínima contratada.");
  doc.text(d.snapshot.roundingRule);
  doc.moveDown(0.8);

  // Resumo de evidências
  doc.font("Helvetica-Bold").fontSize(10).text("Resumo de evidências");
  doc.font("Helvetica").fontSize(9);
  doc.text(`${d.snapshot.entryCount} apontamentos aprovados incluídos · ${d.snapshot.photoCount} fotos de evidência registradas.`);
  for (const s of d.bySite) doc.text(`• ${s.site}: ${s.entries} apontamento(s)`);
  if (d.acceptances.length) {
    doc.moveDown(0.6).font("Helvetica-Bold").fontSize(10).text("Conferência do cliente");
    doc.font("Helvetica").fontSize(9);
    for (const a of d.acceptances) {
      doc.text(
        `${a.decision === "ACCEPTED" ? "Aceita" : "Rejeitada"} por ${a.responsibleName}${a.responsibleRole ? ` (${a.responsibleRole})` : ""} em ${formatDateBR(a.decidedOn)}${a.notes ? ` — ${a.notes}` : ""}`,
      );
    }
  }
  doc.moveDown(0.6);
  doc.fontSize(8).fillColor("#4b5563").text(
    "Este boletim é um demonstrativo de serviços medidos para conferência comercial. Não é nota fiscal nem documento de cobrança, e o registro de aceite não constitui assinatura eletrônica certificada.",
  );

  // Anexo de fotos (opcional, conforme permissão)
  if (photos.length) {
    doc.addPage();
    doc.fillColor("#111827").font("Helvetica-Bold").fontSize(12).text("Anexo — fotos de evidência");
    doc.moveDown(0.5);
    const cellW = (A4.w - 2 * M - 12) / 2;
    const cellH = 200;
    let col = 0;
    for (const p of photos) {
      if (doc.y + cellH + 24 > bottomLimit) {
        doc.addPage();
        col = 0;
      }
      const x = M + col * (cellW + 12);
      const y = doc.y;
      try {
        doc.image(p.buffer, x, y, { fit: [cellW, cellH], align: "center", valign: "center" });
      } catch {
        doc.rect(x, y, cellW, cellH).stroke("#9ca3af");
      }
      doc.font("Helvetica").fontSize(8).text(p.caption, x, y + cellH + 4, { width: cellW });
      if (col === 1) doc.y = y + cellH + 24;
      else doc.y = y;
      col = (col + 1) % 2;
    }
  }

  // Rodapé com paginação
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // evita quebra automática ao escrever no rodapé
    const y = A4.h - M - 10;
    doc.font("Helvetica").fontSize(8).fillColor("#6b7280");
    doc.text(`Medição nº ${d.number} v${d.version} · ${d.snapshot.contract.code}`, M, y, { width: 300, lineBreak: false });
    doc.text(`Página ${i - range.start + 1} de ${range.count}`, A4.w - M - 150, y, { width: 150, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
