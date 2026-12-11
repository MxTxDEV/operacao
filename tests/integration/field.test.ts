import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addDays } from "@/lib/dates";
import { cancelEntry, listEntries, saveDraft, submitEntry } from "@/modules/field/service";
import { approveEntry, batchApprove, returnEntry } from "@/modules/reviews/service";
import { hourEntry, m3Entry, makeOrg, prevMonth, resetDb, today, type OrgFx } from "../support/fixtures";

const code = (p: Promise<unknown>) => p.then(() => "OK", (e: { code?: string }) => e.code ?? String(e));
let A: OrgFx;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("f");
});

describe("apontamento de campo", () => {
  it("clique duplicado (mesmo clientRequestId) não duplica", async () => {
    const id = crypto.randomUUID();
    const input = { jobSiteId: A.site.id, contractItemId: A.m3.id, workDate: today(), quantity: "3", clientRequestId: id };
    const [r1, r2] = await Promise.all([saveDraft(A.operator, input), saveDraft(A.operator, input)]);
    expect(r1.id).toBe(r2.id);
    expect(await db.fieldEntry.count({ where: { clientRequestId: id } })).toBe(1);
    const s1 = await submitEntry(A.operator, { entryId: r1.id, rowVersion: r1.rowVersion });
    const s2 = await submitEntry(A.operator, { entryId: r1.id, rowVersion: r1.rowVersion });
    expect(s2.duplicate).toBe(true);
    expect(s1.id).toBe(s2.id);
  });

  it("concorrência otimista: rowVersion antigo é recusado", async () => {
    const e = await m3Entry(A, today(), "1");
    await saveDraft(A.operator, { entryId: e.id, rowVersion: e.rowVersion, jobSiteId: A.site.id, contractItemId: A.m3.id, workDate: today(), quantity: "2", clientRequestId: crypto.randomUUID() });
    expect(await code(saveDraft(A.operator, { entryId: e.id, rowVersion: e.rowVersion, jobSiteId: A.site.id, contractItemId: A.m3.id, workDate: today(), quantity: "5", clientRequestId: crypto.randomUUID() }))).toBe("CONFLICT");
  });

  it("data futura e sobreposição de equipamento são bloqueadas", async () => {
    expect(await code(hourEntry(A, addDays(today(), 1)))).toBe("VALIDATION");
    const d = addDays(prevMonth().start, 3);
    const first = await hourEntry(A, d, "07:00", "12:00");
    await submitEntry(A.operator, { entryId: first.id, rowVersion: first.rowVersion });
    expect(await code(hourEntry(A, d, "11:00", "13:00"))).toBe("VALIDATION");
    // Rascunhos não bloqueiam outros rascunhos, mas o envio revalida.
    const d2 = addDays(d, 1);
    const r1 = await hourEntry(A, d2, "07:00", "12:00");
    const r2 = await hourEntry(A, d2, "11:00", "13:00");
    await submitEntry(A.operator, { entryId: r1.id, rowVersion: r1.rowVersion });
    expect(await code(submitEntry(A.operator, { entryId: r2.id, rowVersion: r2.rowVersion }))).toBe("VALIDATION");
  });

  it("turno que cruza a meia-noite conta 8h", async () => {
    const e = await hourEntry(A, addDays(prevMonth().start, 4), "22:00", "06:00");
    const row = await db.fieldEntry.findUniqueOrThrow({ where: { id: e.id } });
    expect(row.billableMinutes).toBe(480);
  });

  it("devolver exige motivo; correção cria nova versão e a anterior fica congelada", async () => {
    const e = await hourEntry(A, addDays(prevMonth().start, 5));
    await submitEntry(A.operator, { entryId: e.id, rowVersion: e.rowVersion });
    expect(await code(returnEntry(A.manager, { entryId: e.id, version: 1, comment: "" }))).toBe("VALIDATION");
    await returnEntry(A.manager, { entryId: e.id, version: 1, comment: "Horário de fim incorreto" });
    const ret = await db.fieldEntry.findUniqueOrThrow({ where: { id: e.id } });
    expect(ret.status).toBe("RETURNED");
    await saveDraft(A.operator, { entryId: e.id, rowVersion: ret.rowVersion, jobSiteId: A.site.id, contractItemId: A.hour.id, equipmentId: A.equipment.id, workDate: addDays(prevMonth().start, 5), startTime: "07:00", endTime: "09:00", clientRequestId: crypto.randomUUID() });
    const versions = await db.fieldEntryVersion.findMany({ where: { fieldEntryId: e.id }, orderBy: { version: "asc" } });
    expect(versions.map((v) => [v.version, v.frozen, v.billableMinutes])).toEqual([[1, true, 90], [2, false, 120]]);
    // O banco recusa alterar versão congelada, mesmo por SQL direto.
    await expect(db.$executeRawUnsafe(`UPDATE field_entry_version SET "billableMinutes" = 1 WHERE id = '${versions[0]!.id}'`)).rejects.toThrow();
    // Aprovar a versão antiga é recusado (o operador já está corrigindo).
    expect(await code(approveEntry(A.manager, { entryId: e.id, version: 1, comment: "Justificativa ok" }))).toBe("CONFLICT");
  });

  it("aprovação em lote é tudo-ou-nada e recusa itens com pendência", async () => {
    const ok = await m3Entry(A, today(), "4");
    const s1 = await submitEntry(A.operator, { entryId: ok.id, rowVersion: ok.rowVersion });
    const late = await m3Entry(A, addDays(today(), -20), "4"); // sinalizado como atrasado
    const s2 = await submitEntry(A.operator, { entryId: late.id, rowVersion: late.rowVersion });
    expect(s2.flags).toContain("LATE_SUBMISSION");
    expect(await code(batchApprove(A.manager, { items: [{ entryId: s1.id, version: 1 }, { entryId: s2.id, version: 1 }] }))).not.toBe("OK");
    expect((await db.fieldEntry.findUniqueOrThrow({ where: { id: ok.id } })).status).toBe("SUBMITTED");
    await batchApprove(A.manager, { items: [{ entryId: s1.id, version: 1 }] });
    expect((await db.fieldEntry.findUniqueOrThrow({ where: { id: ok.id } })).status).toBe("APPROVED");
    // Com pendência: só individual e com justificativa.
    expect(await code(approveEntry(A.manager, { entryId: s2.id, version: 1, comment: "" }))).toBe("VALIDATION");
    await approveEntry(A.manager, { entryId: s2.id, version: 1, comment: "Atraso combinado com a obra" });
  });

  it("papéis sem permissão não lançam nem aprovam", async () => {
    expect(await code(m3Entry({ ...A, operator: A.finance }, today(), "1"))).toBe("FORBIDDEN");
    const e = await m3Entry(A, today(), "1");
    await submitEntry(A.operator, { entryId: e.id, rowVersion: e.rowVersion });
    expect(await code(approveEntry(A.finance, { entryId: e.id, version: 1 }))).toBe("FORBIDDEN");
    expect(await code(approveEntry(A.operator, { entryId: e.id, version: 1 }))).toBe("FORBIDDEN");
  });

  it("cancelamento exige motivo", async () => {
    const e = await m3Entry(A, today(), "1");
    expect(await code(cancelEntry(A.operator, { entryId: e.id, rowVersion: e.rowVersion, reason: "" }))).toBe("VALIDATION");
    await cancelEntry(A.operator, { entryId: e.id, rowVersion: e.rowVersion, reason: "Lançado em duplicidade" });
    expect((await db.fieldEntry.findUniqueOrThrow({ where: { id: e.id } })).status).toBe("CANCELLED");
  });

  it("paginação estável sem repetir registros", async () => {
    const all = await listEntries(A.admin, {}, { skip: 0, take: 1000 });
    const seen: string[] = [];
    for (let skip = 0; skip < all.total; skip += 3) {
      const page = await listEntries(A.admin, {}, { skip, take: 3 });
      seen.push(...page.rows.map((i) => i.id));
    }
    expect(seen.length).toBe(all.total);
    expect(new Set(seen).size).toBe(all.total);
  });
});
