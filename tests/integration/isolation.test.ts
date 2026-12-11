import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/lib/db";
import { addDays } from "@/lib/dates";
import { getEntry, listEntries, saveDraft } from "@/modules/field/service";
import { approveEntry } from "@/modules/reviews/service";
import { openAttachment, uploadAttachment } from "@/modules/files/service";
import { loadExportData } from "@/modules/measurements/export-data";
import { listMeasurements, publishMeasurement, getMeasurement } from "@/modules/measurements/service";
import * as catalog from "@/modules/contracts/service";
import { approved, closedMeasurement, hourEntry, makeMember, makeOrg, prevMonth, resetDb, type OrgFx } from "../support/fixtures";

const code = (p: Promise<unknown>) => p.then(() => "OK", (e: { code?: string }) => e.code ?? String(e));

let A: OrgFx, B: OrgFx;
let entryA: string, photoA: string, measA: string, measOther: string;
let client: Awaited<ReturnType<typeof makeMember>>;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("a");
  B = await makeOrg("b");
  const { start, end } = prevMonth();
  const e = await hourEntry(A, start);
  const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#888" } }).jpeg().toBuffer();
  photoA = (await uploadAttachment(A.operator, { kind: "EVIDENCE_PHOTO", fieldEntryId: e.id, fileName: "f.jpg", bytes: jpeg })).id;
  await approved(A, await db.fieldEntry.findUniqueOrThrow({ where: { id: e.id } }));
  entryA = e.id;
  measA = (await closedMeasurement(A, start, end)).id;

  // Segundo contrato do mesmo cliente, sem concessão para o cliente leitor.
  const c2 = await catalog.createContract(A.admin, { customerId: A.customer.id, code: "CT-A2", title: "Outro contrato", startDate: A.start });
  const it2 = await catalog.createItem(A.admin, { contractId: c2.id, code: "X", description: "Diária", unit: "DAY" });
  await catalog.addRate(A.admin, { contractItemId: it2.id, rate: "1000,00", validFrom: A.start });
  const s2 = await catalog.createJobSite(A.admin, { contractId: c2.id, code: "OB-A2", name: "Obra A2" });
  await catalog.createAssignment(A.admin, { jobSiteId: s2.id, membershipId: A.operator.membershipId, siteRole: "OPERATOR", startDate: A.start });
  await catalog.createAssignment(A.admin, { jobSiteId: s2.id, membershipId: A.manager.membershipId, siteRole: "MANAGER", startDate: A.start });
  const e2 = await saveDraft(A.operator, { jobSiteId: s2.id, contractItemId: it2.id, workDate: addDays(start, 1), quantity: "1", clientRequestId: crypto.randomUUID() });
  await approved(A, e2);
  const fakeFx = { ...A, contract: c2 };
  measOther = (await closedMeasurement(fakeFx, start, end)).id;
  await publishMeasurement(A.finance, measOther);

  client = await makeMember(A.org.id, "CLIENT");
  await db.clientContractGrant.create({ data: { orgId: A.org.id, membershipId: client.membershipId, contractId: A.contract.id, createdById: A.admin.userId } });
});

describe("isolamento entre empresas", () => {
  it("usuários da empresa B não enxergam nada da A (404, não 403)", async () => {
    expect(await code(getEntry(B.manager, entryA))).toBe("NOT_FOUND");
    expect(await code(getEntry(B.admin, entryA))).toBe("NOT_FOUND");
    expect(await code(approveEntry(B.manager, { entryId: entryA, version: 1, comment: "tentativa" }))).toBe("NOT_FOUND");
    expect(await code(openAttachment(B.admin, photoA))).toBe("NOT_FOUND");
    expect(await code(loadExportData(B.finance, measA))).toBe("NOT_FOUND");
    expect(await code(getMeasurement(B.finance, measA))).toBe("NOT_FOUND");
    const listB = await listEntries(B.admin, {}, { skip: 0, take: 100 });
    expect(listB.rows.map((i) => i.id)).not.toContain(entryA);
  });

  it("não é possível lançar em obra/item de outra empresa", async () => {
    const r = await code(saveDraft(B.operator, { jobSiteId: A.site.id, contractItemId: A.hour.id, equipmentId: A.equipment.id, workDate: prevMonth().start, startTime: "07:00", endTime: "08:00", clientRequestId: crypto.randomUUID() }));
    expect(r).not.toBe("OK");
  });

  it("operador só vê os próprios apontamentos", async () => {
    const other = await makeMember(A.org.id, "OPERATOR");
    expect(await code(getEntry(other, entryA))).toBe("NOT_FOUND");
    expect(await code(openAttachment(other, photoA))).toBe("NOT_FOUND");
  });
});

describe("cliente leitor", () => {
  it("não vê medição fechada que ainda não foi publicada", async () => {
    expect(await code(loadExportData(client, measA))).toBe("NOT_FOUND");
  });
  it("vê a medição publicada do contrato concedido", async () => {
    await publishMeasurement(A.finance, measA);
    const d = await loadExportData(client, measA);
    expect(d.id).toBe(measA);
  });
  it("não vê medição publicada de contrato fora da concessão (nem na lista)", async () => {
    expect(await code(loadExportData(client, measOther))).toBe("NOT_FOUND");
    const list = await listMeasurements(client, {}, { skip: 0, take: 50 });
    expect(list.rows.map((m) => m.id)).toEqual([measA]);
  });
  it("não baixa fotos de campo nem acessa apontamentos", async () => {
    expect(await code(openAttachment(client, photoA))).toBe("NOT_FOUND");
    expect(await code(getEntry(client, entryA))).not.toBe("OK");
  });
});
