/**
 * Seed de DEMONSTRAÇÃO com dados fictícios. Idempotente (não duplica) e bloqueado em produção/staging.
 * Uso: npm run db:seed
 * Cria os registros pelos mesmos serviços de aplicação usados pela interface.
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/lib/db";
import { addDays, monthBounds, todayInZone } from "../src/lib/dates";
import type { ServiceCtx } from "../src/modules/identity/types";
import { saveDraft, submitEntry, cancelEntry } from "../src/modules/field/service";
import { approveEntry, returnEntry } from "../src/modules/reviews/service";
import { addRate, createAssignment, createContract, createCustomer, createEquipment, createItem, createJobSite, setEquipmentStatus } from "../src/modules/contracts/service";
import { closeMeasurement, createDraft, markExported, previewMeasurement, publishMeasurement, recordAcceptance } from "../src/modules/measurements/service";
import { storage } from "../src/modules/files/storage";
import type { Role } from "../src/generated/prisma/enums";

export const DEMO_PASSWORD = "Demo@campo2026";
const TZ = "America/Sao_Paulo";

if (["production", "staging"].includes(process.env.APP_ENV ?? "")) {
  console.error("Seed de demonstração bloqueado em APP_ENV=production/staging.");
  process.exit(1);
}

async function user(email: string, name: string) {
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) return existing;
  const id = randomBytes(16).toString("hex");
  const u = await db.user.create({ data: { id, email, name, emailVerified: true } });
  await db.account.create({ data: { id: randomBytes(16).toString("hex"), accountId: id, providerId: "credential", userId: id, password: await hashPassword(DEMO_PASSWORD) } });
  return u;
}

async function member(orgId: string, userId: string, role: Role): Promise<ServiceCtx> {
  const m = await db.membership.create({ data: { orgId, userId, role } });
  return { orgId, userId, role, membershipId: m.id, timezone: TZ, requestId: "seed" };
}

async function photo(ctx: ServiceCtx, entryId: string, version: number, label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#a16207"/><rect y="420" width="800" height="180" fill="#57534e"/><text x="40" y="80" font-size="44" font-family="sans-serif" fill="#fff">${label}</text><text x="40" y="140" font-size="28" font-family="sans-serif" fill="#fff">Foto fictícia de demonstração</text></svg>`;
  const body = await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
  const key = `org/${ctx.orgId.toLowerCase()}/${randomBytes(16).toString("hex")}`;
  await storage().put(key, body, "image/jpeg");
  await db.attachment.create({
    data: { orgId: ctx.orgId, kind: "EVIDENCE_PHOTO", fieldEntryId: entryId, storageKey: key, mimeType: "image/jpeg", sizeBytes: body.length, sha256: "seed", width: 800, height: 600, originalName: "evidencia.jpg", status: "READY", addedInVersion: version, uploadedById: ctx.userId },
  });
}

type EntrySpec = { site: string; item: string; equipment?: string; date: string; start?: string; end?: string; breakMin?: number; qty?: string; notes?: string; photo?: boolean };

async function entry(op: ServiceCtx, ids: Record<string, string>, s: EntrySpec) {
  const e = await saveDraft(op, {
    jobSiteId: ids[s.site],
    contractItemId: ids[s.item],
    equipmentId: s.equipment ? ids[s.equipment] : "",
    workDate: s.date,
    startTime: s.start ?? "",
    endTime: s.end ?? "",
    breakMinutes: s.breakMin ?? 0,
    quantity: s.qty ?? "",
    notes: s.notes ?? "",
    clientRequestId: crypto.randomUUID(),
  });
  if (s.photo) await photo(op, e.id, 1, `${s.item} ${s.date}`);
  return e;
}

async function submit(op: ServiceCtx, e: { id: string; rowVersion: number }) {
  return submitEntry(op, { entryId: e.id, rowVersion: e.rowVersion });
}

async function main() {
  if (await db.organization.findUnique({ where: { slug: "terraplenagem-horizonte" } })) {
    console.log("Seed já aplicado (organização de demonstração existe). Nada a fazer.");
    return;
  }
  const today = todayInZone(TZ);
  const prev = monthBounds(addDays(monthBounds(today).start, -1));
  const prev2 = monthBounds(addDays(prev.start, -1));
  const d = (base: string, n: number) => addDays(base, n);
  const contractStart = `${Number(today.slice(0, 4)) - 1}-01-01`;

  // ---------------- Empresa 1 ----------------
  const org = await db.organization.create({
    data: { name: "Terraplenagem Horizonte", slug: "terraplenagem-horizonte", legalName: "Terraplenagem Horizonte Ltda. (fictícia)", taxId: "00.000.000/0001-91", timezone: TZ, brandColor: "#b45309" },
  });
  const ana = await user("admin@demo.campo", "Ana Administradora");
  const gus = await user("gestor@demo.campo", "Gustavo Gestor");
  const ota = await user("operador@demo.campo", "Otávio Operador");
  const olg = await user("operadora@demo.campo", "Olga Operadora");
  const fer = await user("financeiro@demo.campo", "Fernanda Financeiro");
  const car = await user("cliente@demo.campo", "Carlos Cliente");

  const admin = await member(org.id, ana.id, "ADMIN");
  const manager = await member(org.id, gus.id, "MANAGER");
  const op1 = await member(org.id, ota.id, "OPERATOR");
  const op2 = await member(org.id, olg.id, "OPERATOR");
  const fin = await member(org.id, fer.id, "FINANCE");

  const customer = await createCustomer(admin, { name: "Construtora Vale Verde S.A. (fictícia)", taxId: "00.000.000/0002-72", contactName: "Carlos Cliente", contactEmail: "cliente@demo.campo" });
  const contract = await createContract(admin, { customerId: customer.id, code: "CT-TER-014", title: "Terraplenagem do Loteamento Jardim das Águas", startDate: contractStart, endDate: "", notes: "Contrato fictício de demonstração." });
  const items = {
    ESC: await createItem(admin, { contractId: contract.id, code: "ESC-H", description: "Hora de escavadeira hidráulica com operador", unit: "HOUR", requiresPhoto: "on", requiresEquipment: "on", equipmentCategory: "Escavadeira", franchiseQuantity: "", maxQuantityPerEntry: "12" }),
    CB: await createItem(admin, { contractId: contract.id, code: "CB-V", description: "Viagem de caminhão basculante (bota-fora até 5 km)", unit: "TRIP", requiresPhoto: "", requiresEquipment: "", equipmentCategory: "", franchiseQuantity: "", maxQuantityPerEntry: "" }),
    ATR: await createItem(admin, { contractId: contract.id, code: "ATR-M3", description: "Aterro compactado em camadas", unit: "M3", requiresPhoto: "", requiresEquipment: "", equipmentCategory: "", franchiseQuantity: "", maxQuantityPerEntry: "" }),
    MOT: await createItem(admin, { contractId: contract.id, code: "MOT-D", description: "Diária de motoniveladora com operador", unit: "DAY", requiresPhoto: "", requiresEquipment: "on", equipmentCategory: "Motoniveladora", franchiseQuantity: "", maxQuantityPerEntry: "" }),
  };
  await addRate(admin, { contractItemId: items.ESC.id, rate: "220,00", validFrom: contractStart, note: "Tarifa contratual" });
  await addRate(admin, { contractItemId: items.ESC.id, rate: "230,00", validFrom: monthBounds(today).start, note: "Reajuste contratual (exemplo)" });
  await addRate(admin, { contractItemId: items.CB.id, rate: "180,00", validFrom: contractStart, note: "" });
  await addRate(admin, { contractItemId: items.ATR.id, rate: "18,50", validFrom: contractStart, note: "" });
  await addRate(admin, { contractItemId: items.MOT.id, rate: "2.400,00", validFrom: contractStart, note: "" });

  const esc1 = await createEquipment(admin, { code: "ESC-01", name: "Escavadeira CAT 320 (fictícia)", category: "Escavadeira", identifier: "SERIE-0001" });
  const esc2 = await createEquipment(admin, { code: "ESC-02", name: "Escavadeira PC200 (fictícia)", category: "Escavadeira", identifier: "SERIE-0002" });
  const mot1 = await createEquipment(admin, { code: "MOT-01", name: "Motoniveladora 140K (fictícia)", category: "Motoniveladora", identifier: "SERIE-0003" });
  await setEquipmentStatus(admin, { equipmentId: esc2.id, status: "MAINTENANCE" });

  const ob1 = await createJobSite(admin, { contractId: contract.id, code: "OB-01", name: "Jardim das Águas — Quadra A", city: "Campinas/SP", address: "" });
  const ob2 = await createJobSite(admin, { contractId: contract.id, code: "OB-02", name: "Acesso viário — Trecho 2", city: "Campinas/SP", address: "" });
  const since = prev2.start;
  for (const [site, m, r] of [
    [ob1, op1, "OPERATOR"],
    [ob2, op1, "OPERATOR"],
    [ob2, op2, "OPERATOR"],
    [ob1, manager, "MANAGER"],
    [ob2, manager, "MANAGER"],
  ] as const) {
    await createAssignment(admin, { jobSiteId: site.id, membershipId: m.membershipId, siteRole: r, startDate: since, endDate: "" });
  }
  const ids: Record<string, string> = { OB1: ob1.id, OB2: ob2.id, ESC: items.ESC.id, CB: items.CB.id, ATR: items.ATR.id, MOT: items.MOT.id, ESC1: esc1.id, MOT1: mot1.id };
  const approve = (e: { id: string }, comment = "Conferido com o diário de obra.") => approveEntry(manager, { entryId: e.id, version: 1, comment });

  // Dois meses atrás: medição fechada, aceita e exportada (histórico).
  for (const s of [
    { site: "OB1", item: "ESC", equipment: "ESC1", date: d(prev2.start, 9), start: "07:00", end: "17:00", breakMin: 60, photo: true },
    { site: "OB2", item: "CB", date: d(prev2.start, 10), qty: "10" },
  ] satisfies EntrySpec[]) {
    const e = await entry(s.item === "CB" ? op2 : op1, ids, s);
    await submit(s.item === "CB" ? op2 : op1, e);
    await approve(e);
  }
  const old = await createDraft(fin, { contractId: contract.id, periodStart: prev2.start, periodEnd: prev2.end });
  const oldPrev = await previewMeasurement(fin, old.id);
  await closeMeasurement(fin, { measurementId: old.id, expectedTotalCents: oldPrev.totalCents.toString(), expectedCount: oldPrev.includedCount });
  await publishMeasurement(fin, old.id);
  await recordAcceptance(fin, { measurementId: old.id, decision: "ACCEPTED", responsibleName: "Carlos Cliente", responsibleRole: "Engenheiro fiscal", decidedOn: d(prev.start, 3), notes: "Conferido em reunião." });
  await markExported(fin, old.id);

  // Mês anterior: aprovados prontos para a medição do roteiro de demonstração.
  const prevSpecs: [ServiceCtx, EntrySpec][] = [
    [op1, { site: "OB1", item: "ESC", equipment: "ESC1", date: d(prev.start, 2), start: "07:00", end: "17:00", breakMin: 60, photo: true, notes: "Escavação de vala." }],
    [op1, { site: "OB1", item: "ESC", equipment: "ESC1", date: d(prev.start, 3), start: "07:00", end: "16:30", breakMin: 60, photo: true }],
    [op2, { site: "OB2", item: "CB", date: d(prev.start, 3), qty: "12" }],
    [op2, { site: "OB2", item: "ATR", date: d(prev.start, 4), qty: "350,5", notes: "Camada de 20 cm." }],
    [op1, { site: "OB2", item: "MOT", equipment: "MOT1", date: d(prev.start, 5), qty: "1" }],
    [op1, { site: "OB1", item: "ESC", equipment: "ESC1", date: d(prev.start, 6), start: "22:00", end: "06:00", breakMin: 30, photo: true, notes: "Turno noturno (cruza a meia-noite)." }],
  ];
  for (const [op, s] of prevSpecs) {
    const e = await entry(op, ids, s);
    await submit(op, e);
    await approve(e);
  }

  // Mês corrente: estados variados para fila do gestor e telas do operador.
  const sub1 = await entry(op1, ids, { site: "OB1", item: "ESC", equipment: "ESC1", date: d(today, -2), start: "07:00", end: "15:00", breakMin: 60, photo: true });
  await submit(op1, sub1);
  const sub2 = await entry(op2, ids, { site: "OB2", item: "CB", date: d(today, -1), qty: "8" });
  await submit(op2, sub2);
  const ret = await entry(op1, ids, { site: "OB1", item: "ESC", equipment: "ESC1", date: d(today, -3), start: "08:00", end: "12:00", breakMin: 0 });
  await submit(op1, ret);
  await returnEntry(manager, { entryId: ret.id, version: 1, comment: "Faltou a foto da máquina trabalhando. Anexe e reenvie." });
  await entry(op1, ids, { site: "OB1", item: "ATR", date: today, qty: "120", notes: "Rascunho em andamento." });
  const canc = await entry(op2, ids, { site: "OB2", item: "CB", date: d(today, -1), qty: "3" });
  await cancelEntry(op2, { entryId: canc.id, rowVersion: canc.rowVersion, reason: "Lançado em duplicidade." });

  // Cliente leitor com acesso explícito ao contrato.
  const cm = await db.membership.create({ data: { orgId: org.id, userId: car.id, role: "CLIENT", customerId: customer.id } });
  await db.clientContractGrant.create({ data: { orgId: org.id, membershipId: cm.id, contractId: contract.id, createdById: ana.id } });

  // ---------------- Empresa 2 (isolada) ----------------
  const org2 = await db.organization.create({ data: { name: "Locadora Serra Azul", slug: "locadora-serra-azul", legalName: "Locadora Serra Azul Ltda. (fictícia)", timezone: TZ, brandColor: "#1d4ed8" } });
  const bea = await user("admin2@demo.campo", "Beatriz Admin (Serra Azul)");
  const mar = await user("gestor2@demo.campo", "Marta Gestora (Serra Azul)");
  const pau = await user("operador2@demo.campo", "Paulo Operador (Serra Azul)");
  const admin2 = await member(org2.id, bea.id, "ADMIN");
  const man2 = await member(org2.id, mar.id, "MANAGER");
  const op3 = await member(org2.id, pau.id, "OPERATOR");
  await member(org2.id, ana.id, "FINANCE"); // Ana pertence às duas empresas (troca de contexto)
  const c2 = await createCustomer(admin2, { name: "Indústria Metalúrgica Delta (fictícia)", taxId: "", contactName: "", contactEmail: "" });
  const k2 = await createContract(admin2, { customerId: c2.id, code: "LOC-007", title: "Locação de retroescavadeira com operador", startDate: contractStart, endDate: "", notes: "" });
  const i2 = await createItem(admin2, { contractId: k2.id, code: "RET-H", description: "Hora de retroescavadeira", unit: "HOUR", requiresPhoto: "", requiresEquipment: "on", equipmentCategory: "", franchiseQuantity: "", maxQuantityPerEntry: "" });
  await addRate(admin2, { contractItemId: i2.id, rate: "190,00", validFrom: contractStart, note: "" });
  const r2 = await createEquipment(admin2, { code: "RET-01", name: "Retroescavadeira 416 (fictícia)", category: "Retroescavadeira", identifier: "" });
  const s2 = await createJobSite(admin2, { contractId: k2.id, code: "PL-01", name: "Planta industrial — galpão 3", city: "Sorocaba/SP", address: "" });
  await createAssignment(admin2, { jobSiteId: s2.id, membershipId: op3.membershipId, siteRole: "OPERATOR", startDate: since, endDate: "" });
  await createAssignment(admin2, { jobSiteId: s2.id, membershipId: man2.membershipId, siteRole: "MANAGER", startDate: since, endDate: "" });
  const e2 = await entry(op3, { S: s2.id, I: i2.id, E: r2.id }, { site: "S", item: "I", equipment: "E", date: d(prev.start, 2), start: "08:00", end: "17:00", breakMin: 60 });
  await submit(op3, e2);
  await approveEntry(man2, { entryId: e2.id, version: 1, comment: "Conferido." });

  console.log("Seed de demonstração aplicado.");
  console.log(`Senha de todas as contas: ${DEMO_PASSWORD}`);
  console.log("Empresa 1: admin@demo.campo, gestor@demo.campo, operador@demo.campo, operadora@demo.campo, financeiro@demo.campo, cliente@demo.campo");
  console.log("Empresa 2: admin2@demo.campo, gestor2@demo.campo, operador2@demo.campo (admin@demo.campo também é Financeiro aqui)");
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
