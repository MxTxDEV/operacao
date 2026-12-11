import { beforeAll, describe, expect, it } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import { db } from "@/lib/db";
import { addDays } from "@/lib/dates";
import * as catalog from "@/modules/contracts/service";
import { loadExportData } from "@/modules/measurements/export-data";
import { measurementCsv, CSV_HEADERS } from "@/modules/measurements/csv";
import { measurementPdf } from "@/modules/measurements/pdf";
import { addExclusion, cancelMeasurement, closeMeasurement, createDraft, createRevision, markExported, previewMeasurement, recordAcceptance } from "@/modules/measurements/service";
import { reopenEntry } from "@/modules/reviews/service";
import { approved, closedMeasurement, hourEntry, m3Entry, makeOrg, resetDb, type OrgFx } from "../support/fixtures";

const code = (p: Promise<unknown>) => p.then(() => "OK", (e: { code?: string }) => e.code ?? String(e));
let A: OrgFx, B: OrgFx;

// Períodos fixos no passado, dentro da vigência das tarifas do fixture.
const P1 = { start: "2026-03-01", end: "2026-03-31" };

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("m");
  B = await makeOrg("mb");
});

async function pdfText(buf: Buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return { text: text as string, pages: pdf.numPages };
}

describe("medição", () => {
  it("fecha com total correto, dia limítrofe incluído e dia seguinte fora", async () => {
    await approved(A, await hourEntry(A, P1.end)); // 90 min
    await approved(A, await hourEntry(A, "2026-03-01", "07:00", "08:00")); // 60 min
    await approved(A, await m3Entry(A, "2026-03-15", "10,5"));
    await approved(A, await hourEntry(A, "2026-04-01", "07:00", "09:00")); // fora
    const m = await closedMeasurement(A, P1.start, P1.end);
    // 150 min × R$150/h = R$375,00 ; 10,5 m³ × R$18,50 = R$194,25
    expect(m.totalCents).toBe(37500n + 19425n);
    const row = await db.measurement.findUniqueOrThrow({ where: { id: m.id }, include: { lines: true, allocations: true } });
    expect(row.status).toBe("CLOSED");
    expect(row.allocations).toHaveLength(3);
    expect(row.lines.map((l) => [l.itemCode, l.amountCents]).sort()).toEqual([["ATR-M3", 19425n], ["ESC-H", 37500n]]);
  });

  it("clique duplicado no fechamento não duplica; lançamento não entra em duas medições", async () => {
    const m = await db.measurement.findFirstOrThrow({ where: { orgId: A.org.id, status: "CLOSED" } });
    const again = await closeMeasurement(A.finance, { measurementId: m.id, expectedTotalCents: m.totalCents.toString(), expectedCount: 3 });
    expect(again.duplicate).toBe(true);
    const d2 = await createDraft(A.finance, { contractId: A.contract.id, periodStart: P1.start, periodEnd: P1.end });
    const p = await previewMeasurement(A.finance, d2.id);
    expect(p.includedCount).toBe(0);
    expect(p.excluded.every((x) => x.reason.startsWith("Já medido"))).toBe(true);
  });

  it("tarifa alterada depois não muda medição fechada", async () => {
    const m = await db.measurement.findFirstOrThrow({ where: { orgId: A.org.id, status: "CLOSED" }, include: { lines: true } });
    const before = await loadExportData(A.finance, m.id);
    await catalog.addRate(A.admin, { contractItemId: A.hour.id, rate: "999,00", validFrom: "2026-03-15" });
    const after = await loadExportData(A.finance, m.id);
    expect(after.totalCents).toBe(before.totalCents);
    expect(after.lines.map((l) => l.rateCents)).toEqual(before.lines.map((l) => l.rateCents));
    expect(measurementCsv(after)).toBe(measurementCsv(before));
  });

  it("dois fechamentos concorrentes do mesmo período: no máximo um aloca cada lançamento", async () => {
    const P = { start: "2026-05-01", end: "2026-05-31" };
    for (let d = 1; d <= 6; d++) await approved(A, await hourEntry(A, `2026-05-0${d}`, "07:00", "09:00"));
    const d1 = await createDraft(A.finance, { contractId: A.contract.id, periodStart: P.start, periodEnd: P.end });
    const d2 = await createDraft(A.finance, { contractId: A.contract.id, periodStart: P.start, periodEnd: P.end });
    const [p1, p2] = await Promise.all([previewMeasurement(A.finance, d1.id), previewMeasurement(A.finance, d2.id)]);
    expect(p1.includedCount).toBe(6);
    const results = await Promise.allSettled([
      closeMeasurement(A.finance, { measurementId: d1.id, expectedTotalCents: p1.totalCents.toString(), expectedCount: p1.includedCount }),
      closeMeasurement(A.finance, { measurementId: d2.id, expectedTotalCents: p2.totalCents.toString(), expectedCount: p2.includedCount }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.code).toBe("CONFLICT");
    const active = await db.measurementAllocation.groupBy({ by: ["fieldEntryId"], where: { orgId: A.org.id, releasedAt: null }, _count: true });
    expect(active.every((g) => g._count === 1)).toBe(true);
    // E o banco recusa uma alocação ativa duplicada mesmo por SQL direto.
    const a = await db.measurementAllocation.findFirstOrThrow({ where: { orgId: A.org.id, releasedAt: null } });
    await expect(
      db.$executeRawUnsafe(
        `INSERT INTO measurement_allocation (id, "orgId", "measurementId", "measurementLineId", "fieldEntryId", "fieldEntryVersionId", "entryVersion", "createdAt")
         SELECT 'dup', "orgId", "measurementId", "measurementLineId", "fieldEntryId", "fieldEntryVersionId", "entryVersion", now() FROM measurement_allocation WHERE id = '${a.id}'`,
      ),
    ).rejects.toThrow();
  });

  it("retorno após erro: fechamento com prévia desatualizada é recusado e pode ser refeito", async () => {
    const P = { start: "2026-06-01", end: "2026-06-30" };
    await approved(A, await m3Entry(A, "2026-06-10", "2"));
    const d = await createDraft(A.finance, { contractId: A.contract.id, periodStart: P.start, periodEnd: P.end });
    const p = await previewMeasurement(A.finance, d.id);
    await approved(A, await m3Entry(A, "2026-06-11", "3")); // chegou depois da prévia
    expect(await code(closeMeasurement(A.finance, { measurementId: d.id, expectedTotalCents: p.totalCents.toString(), expectedCount: p.includedCount }))).toBe("CONFLICT");
    expect((await db.measurement.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("DRAFT");
    const p2 = await previewMeasurement(A.finance, d.id);
    await closeMeasurement(A.finance, { measurementId: d.id, expectedTotalCents: p2.totalCents.toString(), expectedCount: p2.includedCount });
    expect(p2.totalCents).toBe(9250n); // 5 m³ × 18,50
  });

  it("exclusão justificada e retificação por nova versão", async () => {
    const P = { start: "2026-07-01", end: "2026-07-31" };
    const e1 = await m3Entry(A, "2026-07-02", "1");
    await approved(A, e1);
    await approved(A, await m3Entry(A, "2026-07-03", "1"));
    const d = await createDraft(A.finance, { contractId: A.contract.id, periodStart: P.start, periodEnd: P.end });
    expect(await code(addExclusion(A.finance, { measurementId: d.id, entryId: e1.id, reason: "" }))).toBe("VALIDATION");
    await addExclusion(A.finance, { measurementId: d.id, entryId: e1.id, reason: "Serviço refeito por conta da contratada" });
    const p = await previewMeasurement(A.finance, d.id);
    expect(p.includedCount).toBe(1);
    await closeMeasurement(A.finance, { measurementId: d.id, expectedTotalCents: p.totalCents.toString(), expectedCount: 1 });
    // Retificação inclui o lançamento antes excluído; versão anterior vira SUPERSEDED.
    const rev = await createRevision(A.finance, d.id);
    const pr = await previewMeasurement(A.finance, rev.id);
    expect(pr.includedCount).toBe(2);
    await closeMeasurement(A.finance, { measurementId: rev.id, expectedTotalCents: pr.totalCents.toString(), expectedCount: 2 });
    const [old, nw] = await Promise.all([db.measurement.findUniqueOrThrow({ where: { id: d.id } }), db.measurement.findUniqueOrThrow({ where: { id: rev.id } })]);
    expect([old.status, nw.status, nw.number, nw.version]).toEqual(["SUPERSEDED", "CLOSED", old.number, old.version + 1]);
    expect(await db.measurementAllocation.count({ where: { measurementId: d.id, releasedAt: null } })).toBe(0);
  });

  it("lançamento aprovado e já medido não pode ser reaberto", async () => {
    const alloc = await db.measurementAllocation.findFirstOrThrow({ where: { orgId: A.org.id, releasedAt: null } });
    expect(await code(reopenEntry(A.manager, { entryId: alloc.fieldEntryId, comment: "Rever horário" }))).toBe("CONFLICT");
  });

  it("aceite antes da exportação; cancelamento libera os lançamentos", async () => {
    const m = await db.measurement.findFirstOrThrow({ where: { orgId: A.org.id, periodStart: new Date("2026-06-01"), status: "CLOSED" } });
    expect(await code(markExported(A.finance, m.id))).toBe("CONFLICT");
    expect(await code(recordAcceptance(A.manager, { measurementId: m.id, decision: "ACCEPTED", responsibleName: "Fulano", decidedOn: "2026-07-05" }))).toBe("FORBIDDEN");
    await recordAcceptance(A.finance, { measurementId: m.id, decision: "ACCEPTED", responsibleName: "Eng. Responsável", decidedOn: "2026-07-05" });
    await markExported(A.finance, m.id);
    expect(await code(cancelMeasurement(A.finance, { measurementId: m.id, reason: "Tentativa de cancelar exportada" }))).toBe("CONFLICT");
  });

  it("PDF e CSV conferem com o total e não vazam dados de outra empresa", async () => {
    // Empresa B com nome distinto, para checar vazamento.
    await approved(B, await m3Entry(B, "2026-03-05", "7"));
    await closedMeasurement(B, P1.start, P1.end);
    const m = await db.measurement.findFirstOrThrow({ where: { orgId: A.org.id, periodStart: new Date(P1.start), status: "CLOSED" } });
    const data = await loadExportData(A.finance, m.id);
    const csv = measurementCsv(data);
    const rows = csv.replace(/^﻿/, "").trim().split("\r\n").map((l) => l.split(";"));
    expect(rows[0]).toEqual([...CSV_HEADERS]);
    const centsCol = CSV_HEADERS.indexOf("valor_centavos");
    const sum = rows.slice(1).reduce((s, r) => s + BigInt(r[centsCol]!), 0n);
    expect(sum).toBe(m.totalCents);
    expect(csv).not.toContain("Empresa mb");
    expect(csv).not.toContain("@");

    const pdf = await measurementPdf(data);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const { text, pages } = await pdfText(pdf);
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(text).toContain("569,25"); // 375,00 + 194,25
    expect(text).toContain("ESC-H");
    expect(text).toMatch(/Página 1 de \d+/);
    expect(text).not.toContain("Empresa mb");
    expect(text).toMatch(/não é nota fiscal/i);
  });

  it("PDF longo pagina e repete o cabeçalho da tabela", async () => {
    const P = { start: "2026-08-01", end: "2026-08-31" };
    // Muitas tarifas → muitas linhas: um item por linha
    for (let k = 0; k < 45; k++) {
      const it = await catalog.createItem(A.admin, { contractId: A.contract.id, code: `IT-${String(k).padStart(2, "0")}`, description: `Serviço ${k}`, unit: "UNIT" });
      await catalog.addRate(A.admin, { contractItemId: it.id, rate: "10,00", validFrom: A.start });
      const e = await (await import("@/modules/field/service")).saveDraft(A.operator, { jobSiteId: A.site.id, contractItemId: it.id, workDate: addDays(P.start, k % 28), quantity: "1", clientRequestId: crypto.randomUUID() });
      await approved(A, e);
    }
    const m = await closedMeasurement(A, P.start, P.end);
    const buf = await measurementPdf(await loadExportData(A.finance, m.id));
    const { text, pages } = await pdfText(buf);
    expect(pages).toBeGreaterThan(1);
    // Cabeçalho da tabela ("Quantidade") presente em cada página com linhas.
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const perPage = (await extractText(pdf, { mergePages: false })).text as string[];
    const withRows = perPage.filter((t) => /IT-\d\d/.test(t));
    expect(withRows.length).toBeGreaterThan(1);
    expect(withRows.every((t) => t.includes("Quantidade") && t.includes("Descrição"))).toBe(true);
    expect(text).toContain(`Página ${pages} de ${pages}`);
    expect(text).toContain("450,00");
  });
});
