import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, forbidden, invalid, isExclusionViolation, isUniqueViolation, notFound } from "@/lib/errors";
import { addDays, dateOnly, toDateString } from "@/lib/dates";
import { parseBRLToCents } from "@/lib/money";
import { audit } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Prisma } from "@/generated/prisma/client";
import {
  assignmentSchema,
  contractSchema,
  contractStatusSchema,
  customerSchema,
  equipmentSchema,
  equipmentStatusSchema,
  itemSchema,
  itemUpdateSchema,
  jobSiteSchema,
  rateSchema,
} from "./schemas";

function zParse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string[]> = {};
    for (const i of r.error.issues) (fe[String(i.path[0] ?? "_")] ??= []).push(i.message);
    throw invalid("Revise os campos destacados.", fe);
  }
  return r.data;
}

function manage(ctx: ServiceCtx) {
  if (!can(ctx.role, "catalog.manage")) throw forbidden();
}
function view(ctx: ServiceCtx) {
  if (!can(ctx.role, "catalog.view")) throw forbidden();
}

async function uniqueGuard<T>(fn: () => Promise<T>, field: string, msg: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isUniqueViolation(e)) throw invalid(msg, { [field]: [msg] });
    throw e;
  }
}

const qWhere = (q: string | undefined, fields: string[]) =>
  q ? { OR: fields.map((f) => ({ [f]: { contains: q, mode: "insensitive" as const } })) } : {};

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

export async function listCustomers(ctx: ServiceCtx, f: { q?: string; inactive?: boolean }, page: { skip: number; take: number }) {
  view(ctx);
  const where: Prisma.CustomerWhereInput = { orgId: ctx.orgId, ...(f.inactive ? {} : { active: true }), ...qWhere(f.q, ["name", "taxId"]) };
  const [total, rows] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: page.skip, take: page.take, include: { _count: { select: { contracts: true } } } }),
  ]);
  return { total, rows };
}

export async function createCustomer(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(customerSchema, raw);
  return db.$transaction(async (tx) => {
    const c = await tx.customer.create({ data: { orgId: ctx.orgId, ...input } });
    await audit(tx, ctx, { action: "customer.created", entityType: "Customer", entityId: c.id, data: { name: c.name } });
    return c;
  });
}

export async function updateCustomer(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(customerSchema.extend({ customerId: z.string().min(1), active: z.preprocess((v) => v === "on" || v === true || v === "true", z.boolean()) }), raw);
  return db.$transaction(async (tx) => {
    const { customerId, ...data } = input;
    const r = await tx.customer.updateMany({ where: { orgId: ctx.orgId, id: customerId }, data });
    if (!r.count) throw notFound("Cliente");
    await audit(tx, ctx, { action: "customer.updated", entityType: "Customer", entityId: customerId, data: { active: data.active } });
  });
}

// ---------------------------------------------------------------------------
// Contratos, itens e tarifas
// ---------------------------------------------------------------------------

export async function listContracts(ctx: ServiceCtx, f: { q?: string; status?: string }, page: { skip: number; take: number }) {
  view(ctx);
  const where: Prisma.ContractWhereInput = {
    orgId: ctx.orgId,
    ...(f.status && ["ACTIVE", "SUSPENDED", "CLOSED"].includes(f.status) ? { status: f.status as "ACTIVE" } : {}),
    ...qWhere(f.q, ["code", "title"]),
  };
  const [total, rows] = await Promise.all([
    db.contract.count({ where }),
    db.contract.findMany({
      where,
      orderBy: { code: "asc" },
      skip: page.skip,
      take: page.take,
      include: { customer: { select: { name: true } }, _count: { select: { items: true, jobSites: true } } },
    }),
  ]);
  return { total, rows };
}

export async function getContract(ctx: ServiceCtx, id: string) {
  view(ctx);
  const c = await db.contract.findFirst({
    where: { orgId: ctx.orgId, id },
    include: {
      customer: true,
      items: { orderBy: { code: "asc" }, include: { rates: { orderBy: { validFrom: "desc" } } } },
      jobSites: { orderBy: { name: "asc" } },
    },
  });
  if (!c) throw notFound("Contrato");
  return c;
}

export async function createContract(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(contractSchema, raw);
  const customer = await db.customer.findFirst({ where: { orgId: ctx.orgId, id: input.customerId, active: true } });
  if (!customer) throw invalid("Cliente inválido.", { customerId: ["Cliente não encontrado"] });
  return uniqueGuard(
    () =>
      db.$transaction(async (tx) => {
        const c = await tx.contract.create({
          data: {
            orgId: ctx.orgId,
            customerId: customer.id,
            code: input.code,
            title: input.title,
            startDate: dateOnly(input.startDate),
            endDate: input.endDate ? dateOnly(input.endDate) : null,
            notes: input.notes,
          },
        });
        await audit(tx, ctx, { action: "contract.created", entityType: "Contract", entityId: c.id, data: { code: c.code } });
        return c;
      }),
    "code",
    "Já existe contrato com este código",
  );
}

export async function updateContractStatus(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(contractStatusSchema, raw);
  return db.$transaction(async (tx) => {
    const r = await tx.contract.updateMany({ where: { orgId: ctx.orgId, id: input.contractId }, data: { status: input.status } });
    if (!r.count) throw notFound("Contrato");
    await audit(tx, ctx, { action: "contract.updated", entityType: "Contract", entityId: input.contractId, data: { status: input.status } });
  });
}

export async function createItem(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(itemSchema, raw);
  const contract = await db.contract.findFirst({ where: { orgId: ctx.orgId, id: input.contractId } });
  if (!contract) throw notFound("Contrato");
  return uniqueGuard(
    () =>
      db.$transaction(async (tx) => {
        const it = await tx.contractItem.create({ data: { orgId: ctx.orgId, ...input } });
        await audit(tx, ctx, { action: "contract_item.created", entityType: "ContractItem", entityId: it.id, data: { code: it.code, unit: it.unit } });
        return it;
      }),
    "code",
    "Já existe item com este código no contrato",
  );
}

export async function updateItem(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(itemUpdateSchema, raw);
  const { itemId, ...data } = input;
  return db.$transaction(async (tx) => {
    const r = await tx.contractItem.updateMany({ where: { orgId: ctx.orgId, id: itemId }, data });
    if (!r.count) throw notFound("Item");
    await audit(tx, ctx, { action: "contract_item.updated", entityType: "ContractItem", entityId: itemId, data: { active: data.active } });
  });
}

/**
 * Nova tarifa encerra a vigência aberta anterior no dia anterior. Tarifas nunca têm o valor editado;
 * medições fechadas guardam a tarifa congelada e não são afetadas.
 */
export async function addRate(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(rateSchema, raw);
  let rateCents: number;
  try {
    rateCents = parseBRLToCents(input.rate);
  } catch {
    throw invalid("Tarifa inválida.", { rate: ["Use o formato 150,00"] });
  }
  if (rateCents <= 0) throw invalid("Tarifa inválida.", { rate: ["Tarifa deve ser maior que zero"] });
  try {
    return await db.$transaction(async (tx) => {
      const item = await tx.contractItem.findFirst({ where: { orgId: ctx.orgId, id: input.contractItemId } });
      if (!item) throw notFound("Item");
      const latest = await tx.rateVersion.findFirst({ where: { orgId: ctx.orgId, contractItemId: item.id }, orderBy: { validFrom: "desc" } });
      if (latest && toDateString(latest.validFrom) >= input.validFrom) {
        throw invalid("Vigência inválida.", { validFrom: [`Deve ser posterior a ${toDateString(latest.validFrom)} (início da tarifa atual)`] });
      }
      if (latest && (latest.validTo === null || toDateString(latest.validTo) >= input.validFrom)) {
        await tx.rateVersion.update({ where: { id: latest.id }, data: { validTo: dateOnly(addDays(input.validFrom, -1)) } });
      }
      const r = await tx.rateVersion.create({
        data: { orgId: ctx.orgId, contractItemId: item.id, rateCents, validFrom: dateOnly(input.validFrom), note: input.note, createdById: ctx.userId },
      });
      await audit(tx, ctx, {
        action: "rate.created",
        entityType: "ContractItem",
        entityId: item.id,
        data: { rateCents, validFrom: input.validFrom, previousRateCents: latest?.rateCents ?? null },
      });
      return r;
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw conflict("Vigência sobreposta a outra tarifa do item.");
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Obras, equipamentos, alocações
// ---------------------------------------------------------------------------

export async function listJobSites(ctx: ServiceCtx, f: { q?: string; inactive?: boolean }, page: { skip: number; take: number }) {
  view(ctx);
  const where: Prisma.JobSiteWhereInput = { orgId: ctx.orgId, ...(f.inactive ? {} : { active: true }), ...qWhere(f.q, ["name", "code", "city"]) };
  const [total, rows] = await Promise.all([
    db.jobSite.count({ where }),
    db.jobSite.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: page.skip,
      take: page.take,
      include: { contract: { select: { code: true } }, customer: { select: { name: true } }, _count: { select: { assignments: { where: { active: true } } } } },
    }),
  ]);
  return { total, rows };
}

export async function getJobSite(ctx: ServiceCtx, id: string) {
  view(ctx);
  const s = await db.jobSite.findFirst({
    where: { orgId: ctx.orgId, id },
    include: {
      contract: { select: { id: true, code: true, title: true } },
      customer: { select: { name: true } },
      assignments: {
        orderBy: [{ active: "desc" }, { startDate: "desc" }],
        include: { membership: { select: { role: true, user: { select: { name: true, email: true } } } } },
      },
    },
  });
  if (!s) throw notFound("Obra");
  return s;
}

export async function createJobSite(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(jobSiteSchema, raw);
  const contract = await db.contract.findFirst({ where: { orgId: ctx.orgId, id: input.contractId } });
  if (!contract) throw invalid("Contrato inválido.", { contractId: ["Contrato não encontrado"] });
  return uniqueGuard(
    () =>
      db.$transaction(async (tx) => {
        const s = await tx.jobSite.create({ data: { orgId: ctx.orgId, customerId: contract.customerId, ...input } });
        await audit(tx, ctx, { action: "jobsite.created", entityType: "JobSite", entityId: s.id, data: { code: s.code } });
        return s;
      }),
    "code",
    "Já existe obra com este código",
  );
}

export async function setJobSiteActive(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(z.object({ jobSiteId: z.string().min(1), active: z.enum(["true", "false"]) }), raw);
  return db.$transaction(async (tx) => {
    const r = await tx.jobSite.updateMany({ where: { orgId: ctx.orgId, id: input.jobSiteId }, data: { active: input.active === "true" } });
    if (!r.count) throw notFound("Obra");
    await audit(tx, ctx, { action: "jobsite.updated", entityType: "JobSite", entityId: input.jobSiteId, data: { active: input.active } });
  });
}

export async function listEquipment(ctx: ServiceCtx, f: { q?: string; status?: string }, page: { skip: number; take: number }) {
  view(ctx);
  const where: Prisma.EquipmentWhereInput = {
    orgId: ctx.orgId,
    ...(f.status && ["ACTIVE", "MAINTENANCE", "INACTIVE"].includes(f.status) ? { status: f.status as "ACTIVE" } : {}),
    ...qWhere(f.q, ["code", "name", "category", "identifier"]),
  };
  const [total, rows] = await Promise.all([
    db.equipment.count({ where }),
    db.equipment.findMany({ where, orderBy: { code: "asc" }, skip: page.skip, take: page.take }),
  ]);
  return { total, rows };
}

export async function createEquipment(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(equipmentSchema, raw);
  return uniqueGuard(
    () =>
      db.$transaction(async (tx) => {
        const e = await tx.equipment.create({ data: { orgId: ctx.orgId, ...input } });
        await audit(tx, ctx, { action: "equipment.created", entityType: "Equipment", entityId: e.id, data: { code: e.code } });
        return e;
      }),
    "code",
    "Já existe equipamento com este código",
  );
}

export async function setEquipmentStatus(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(equipmentStatusSchema, raw);
  return db.$transaction(async (tx) => {
    const r = await tx.equipment.updateMany({ where: { orgId: ctx.orgId, id: input.equipmentId }, data: { status: input.status } });
    if (!r.count) throw notFound("Equipamento");
    await audit(tx, ctx, { action: "equipment.updated", entityType: "Equipment", entityId: input.equipmentId, data: { status: input.status } });
  });
}

export async function createAssignment(ctx: ServiceCtx, raw: unknown) {
  manage(ctx);
  const input = zParse(assignmentSchema, raw);
  return db.$transaction(async (tx) => {
    const site = await tx.jobSite.findFirst({ where: { orgId: ctx.orgId, id: input.jobSiteId } });
    if (!site) throw notFound("Obra");
    const m = await tx.membership.findFirst({ where: { orgId: ctx.orgId, id: input.membershipId, status: "ACTIVE" } });
    if (!m) throw invalid("Pessoa inválida.", { membershipId: ["Membro não encontrado"] });
    const expected = input.siteRole === "MANAGER" ? "MANAGER" : "OPERATOR";
    if (m.role !== expected) {
      throw invalid("Papel incompatível.", { membershipId: [`Esta pessoa não tem o papel ${expected === "MANAGER" ? "Gestor" : "Operador"}`] });
    }
    const dup = await tx.jobAssignment.findFirst({ where: { orgId: ctx.orgId, jobSiteId: site.id, membershipId: m.id, active: true } });
    if (dup) throw conflict("Esta pessoa já está alocada nesta obra.");
    const a = await tx.jobAssignment.create({
      data: {
        orgId: ctx.orgId,
        jobSiteId: site.id,
        membershipId: m.id,
        siteRole: input.siteRole,
        startDate: dateOnly(input.startDate),
        endDate: input.endDate ? dateOnly(input.endDate) : null,
        createdById: ctx.userId,
      },
    });
    await audit(tx, ctx, { action: "assignment.created", entityType: "JobSite", entityId: site.id, data: { membershipId: m.id, siteRole: input.siteRole } });
    return a;
  });
}

export async function endAssignment(ctx: ServiceCtx, assignmentId: string, today: string) {
  manage(ctx);
  return db.$transaction(async (tx) => {
    const a = await tx.jobAssignment.findFirst({ where: { orgId: ctx.orgId, id: assignmentId, active: true } });
    if (!a) throw notFound("Alocação");
    await tx.jobAssignment.update({ where: { id: a.id }, data: { active: false, endDate: dateOnly(today) } });
    await audit(tx, ctx, { action: "assignment.ended", entityType: "JobSite", entityId: a.jobSiteId, data: { assignmentId: a.id } });
  });
}

export async function catalogOptions(ctx: ServiceCtx) {
  view(ctx);
  const [customers, contracts, members] = await Promise.all([
    db.customer.findMany({ where: { orgId: ctx.orgId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.contract.findMany({ where: { orgId: ctx.orgId }, select: { id: true, code: true, title: true, status: true }, orderBy: { code: "asc" } }),
    db.membership.findMany({
      where: { orgId: ctx.orgId, status: "ACTIVE", role: { in: ["OPERATOR", "MANAGER"] } },
      select: { id: true, role: true, user: { select: { name: true } } },
      orderBy: { user: { name: "asc" } },
    }),
  ]);
  return { customers, contracts, members };
}
