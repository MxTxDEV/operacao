import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { addDays, monthBounds, todayInZone } from "@/lib/dates";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Role } from "@/generated/prisma/enums";
import * as catalog from "@/modules/contracts/service";
import { saveDraft, submitEntry } from "@/modules/field/service";
import { approveEntry } from "@/modules/reviews/service";
import { previewMeasurement, closeMeasurement, createDraft } from "@/modules/measurements/service";

export const TZ = "America/Sao_Paulo";

export async function resetDb() {
  await db.$executeRawUnsafe(`TRUNCATE "organization", "user", "app_rate_limit", "rate_limit", "verification" CASCADE`);
}

let n = 0;
export async function makeUser(name = "Pessoa") {
  n++;
  const id = randomBytes(12).toString("hex");
  return db.user.create({ data: { id, name: `${name} ${n}`, email: `u${n}-${id.slice(0, 6)}@teste.local`, emailVerified: true } });
}

export async function makeMember(orgId: string, role: Role, name?: string): Promise<ServiceCtx> {
  const u = await makeUser(name ?? role);
  const m = await db.membership.create({ data: { orgId, userId: u.id, role } });
  return { orgId, userId: u.id, role, membershipId: m.id, timezone: TZ, requestId: "test" };
}

export const today = () => todayInZone(TZ);
export const prevMonth = () => monthBounds(addDays(monthBounds(today()).start, -1));

/** Empresa completa: cliente, contrato, itens com tarifa, obra, equipamento, papéis e alocações. */
export async function makeOrg(slug: string) {
  const org = await db.organization.create({ data: { name: `Empresa ${slug}`, slug, timezone: TZ } });
  const admin = await makeMember(org.id, "ADMIN");
  const manager = await makeMember(org.id, "MANAGER");
  const operator = await makeMember(org.id, "OPERATOR");
  const finance = await makeMember(org.id, "FINANCE");
  const start = `${Number(today().slice(0, 4)) - 1}-01-01`;
  const customer = await catalog.createCustomer(admin, { name: `Cliente ${slug}` });
  const contract = await catalog.createContract(admin, { customerId: customer.id, code: `CT-${slug}`, title: "Contrato de teste", startDate: start });
  const hour = await catalog.createItem(admin, { contractId: contract.id, code: "ESC-H", description: "Hora de escavadeira", unit: "HOUR", requiresEquipment: "on", equipmentCategory: "Escavadeira" });
  const m3 = await catalog.createItem(admin, { contractId: contract.id, code: "ATR-M3", description: "Aterro", unit: "M3" });
  await catalog.addRate(admin, { contractItemId: hour.id, rate: "150,00", validFrom: start });
  await catalog.addRate(admin, { contractItemId: m3.id, rate: "18,50", validFrom: start });
  const equipment = await catalog.createEquipment(admin, { code: "ESC-01", name: "Escavadeira", category: "Escavadeira" });
  const site = await catalog.createJobSite(admin, { contractId: contract.id, code: `OB-${slug}`, name: `Obra ${slug}` });
  await catalog.createAssignment(admin, { jobSiteId: site.id, membershipId: operator.membershipId, siteRole: "OPERATOR", startDate: start });
  await catalog.createAssignment(admin, { jobSiteId: site.id, membershipId: manager.membershipId, siteRole: "MANAGER", startDate: start });
  return { org, admin, manager, operator, finance, customer, contract, hour, m3, equipment, site, start };
}

export type OrgFx = Awaited<ReturnType<typeof makeOrg>>;

export async function hourEntry(fx: OrgFx, date: string, start = "07:00", end = "08:30", breakMinutes = 0, op?: ServiceCtx) {
  return saveDraft(op ?? fx.operator, {
    jobSiteId: fx.site.id,
    contractItemId: fx.hour.id,
    equipmentId: fx.equipment.id,
    workDate: date,
    startTime: start,
    endTime: end,
    breakMinutes,
    clientRequestId: crypto.randomUUID(),
  });
}

export async function m3Entry(fx: OrgFx, date: string, qty: string) {
  return saveDraft(fx.operator, { jobSiteId: fx.site.id, contractItemId: fx.m3.id, workDate: date, quantity: qty, clientRequestId: crypto.randomUUID() });
}

export async function approved(fx: OrgFx, e: { id: string; rowVersion: number }) {
  await submitEntry(fx.operator, { entryId: e.id, rowVersion: e.rowVersion });
  const entry = await db.fieldEntry.findUniqueOrThrow({ where: { id: e.id } });
  await approveEntry(fx.manager, { entryId: e.id, version: entry.currentVersion, comment: entry.flags.length ? "Justificativa de teste" : "" });
  return entry;
}

export async function closedMeasurement(fx: OrgFx, start: string, end: string) {
  const d = await createDraft(fx.finance, { contractId: fx.contract.id, periodStart: start, periodEnd: end });
  const p = await previewMeasurement(fx.finance, d.id);
  await closeMeasurement(fx.finance, { measurementId: d.id, expectedTotalCents: p.totalCents.toString(), expectedCount: p.includedCount });
  return { id: d.id, totalCents: p.totalCents };
}
