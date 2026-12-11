import { db, type DbOrTx, type Tx } from "@/lib/db";
import { AppError, conflict, forbidden, invalid, isUniqueViolation, notFound } from "@/lib/errors";
import { dateOnly, toDateString, todayInZone, utcToZoned } from "@/lib/dates";
import { scaledToDecimalString } from "@/lib/money";
import { inc } from "@/lib/metrics";
import { audit } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import { isAssigned, visibleJobSiteIds } from "@/modules/identity/scope";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Prisma } from "@/generated/prisma/client";
import { computeEntry, computeFlags, type Computed } from "./rules";
import {
  cancelSchema,
  entryFiltersSchema,
  saveDraftSchema,
  submitSchema,
  type EntryFilters,
  type EntryInput,
} from "./schemas";

const ACTIVE_FOR_OVERLAP = ["SUBMITTED", "APPROVED", "RETURNED"] as const;

function parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) {
    const fe: Record<string, string[]> = {};
    for (const i of r.error.issues) (fe[String(i.path[0] ?? "_")] ??= []).push(i.message);
    throw invalid("Revise os campos destacados.", fe);
  }
  return r.data;
}

// ---------------------------------------------------------------------------
// Visibilidade
// ---------------------------------------------------------------------------

/** Filtro de escopo para apontamentos. Lança FORBIDDEN para papéis sem acesso. */
export async function entryScopeWhere(tx: DbOrTx, ctx: ServiceCtx): Promise<Prisma.FieldEntryWhereInput> {
  if (!can(ctx.role, "entries.view")) throw forbidden();
  if (ctx.role === "OPERATOR") return { orgId: ctx.orgId, operatorMembershipId: ctx.membershipId };
  const sites = await visibleJobSiteIds(tx, ctx);
  return sites === null ? { orgId: ctx.orgId } : { orgId: ctx.orgId, jobSiteId: { in: sites } };
}

async function loadVisibleEntry(tx: DbOrTx, ctx: ServiceCtx, entryId: string) {
  const where = await entryScopeWhere(tx, ctx);
  const entry = await tx.fieldEntry.findFirst({ where: { ...where, id: entryId } });
  if (!entry) throw notFound("Apontamento");
  return entry;
}

// ---------------------------------------------------------------------------
// Validação contextual (banco)
// ---------------------------------------------------------------------------

type Resolved = {
  jobSite: { id: string; contractId: string; name: string };
  item: Awaited<ReturnType<typeof loadItem>>;
  computed: Computed;
  equipmentId: string | null;
};

async function loadItem(tx: DbOrTx, orgId: string, id: string) {
  return tx.contractItem.findFirst({
    where: { orgId, id },
    include: { contract: true },
  });
}

/** Valida obra/contrato/item/equipamento/vigência/escopo. Erros aqui BLOQUEIAM o salvamento. */
async function resolveAndValidate(tx: DbOrTx, ctx: ServiceCtx, input: EntryInput, excludeEntryId?: string): Promise<Resolved> {
  const errors: Record<string, string[]> = {};
  const add = (k: string, m: string) => (errors[k] ??= []).push(m);

  const today = todayInZone(ctx.timezone);
  if (input.workDate > today) add("workDate", "A data do serviço não pode ser futura");

  const jobSite = await tx.jobSite.findFirst({ where: { orgId: ctx.orgId, id: input.jobSiteId, active: true } });
  if (!jobSite || !(await isAssigned(tx, ctx, jobSite.id, input.workDate))) {
    add("jobSiteId", "Obra não encontrada ou você não está alocado nela nesta data");
  }
  const item = await loadItem(tx, ctx.orgId, input.contractItemId);
  if (!item || !item.active) add("contractItemId", "Item de contrato inválido ou inativo");

  if (jobSite && item) {
    if (item.contractId !== jobSite.contractId) add("contractItemId", "Item não pertence ao contrato desta obra");
    const c = item.contract;
    const wd = dateOnly(input.workDate);
    if (c.status !== "ACTIVE") add("contractItemId", "Contrato não está ativo");
    else if (wd < c.startDate || (c.endDate && wd > c.endDate)) add("workDate", "Data fora da vigência do contrato");
  }

  let equipmentId: string | null = null;
  if (input.equipmentId) {
    const eq = await tx.equipment.findFirst({ where: { orgId: ctx.orgId, id: input.equipmentId } });
    if (!eq) add("equipmentId", "Equipamento não encontrado");
    else if (eq.status !== "ACTIVE") add("equipmentId", eq.status === "MAINTENANCE" ? "Equipamento em manutenção" : "Equipamento inativo");
    else if (item?.equipmentCategory && eq.category !== item.equipmentCategory) {
      add("equipmentId", `Item exige equipamento da categoria “${item.equipmentCategory}”`);
    } else equipmentId = eq.id;
  }

  if (!item || !jobSite || Object.keys(errors).length) {
    throw invalid("Revise os campos destacados.", errors);
  }

  const c = computeEntry(input, item, ctx.timezone);
  if (!c.ok) throw invalid("Revise os campos destacados.", c.errors);

  // Conflito BLOQUEANTE: o mesmo equipamento não pode estar em dois apontamentos sobrepostos.
  if (equipmentId && c.value.startAt && c.value.endAt) {
    const clash = await tx.fieldEntry.findFirst({
      where: {
        orgId: ctx.orgId,
        equipmentId,
        status: { in: [...ACTIVE_FOR_OVERLAP] },
        id: excludeEntryId ? { not: excludeEntryId } : undefined,
        startAt: { lt: c.value.endAt },
        endAt: { gt: c.value.startAt },
      },
      select: { id: true },
    });
    if (clash) throw invalid("Conflito de horário.", { equipmentId: ["Equipamento já apontado em horário sobreposto"] });
  }

  return { jobSite, item, computed: c.value, equipmentId };
}

async function hasRate(tx: DbOrTx, orgId: string, contractItemId: string, workDate: string) {
  const d = dateOnly(workDate);
  const r = await tx.rateVersion.findFirst({
    where: { orgId, contractItemId, validFrom: { lte: d }, OR: [{ validTo: null }, { validTo: { gte: d } }] },
    select: { id: true },
  });
  return !!r;
}

async function operatorOverlap(tx: DbOrTx, orgId: string, operatorMembershipId: string, entryId: string, c: Computed) {
  if (!c.startAt || !c.endAt) return false;
  const other = await tx.fieldEntry.findFirst({
    where: {
      orgId,
      operatorMembershipId,
      id: { not: entryId },
      status: { in: [...ACTIVE_FOR_OVERLAP] },
      startAt: { lt: c.endAt },
      endAt: { gt: c.startAt },
    },
    select: { id: true },
  });
  return !!other;
}

function versionData(c: Computed, input: EntryInput, equipmentId: string | null) {
  return {
    workDate: dateOnly(input.workDate),
    contractItemId: input.contractItemId,
    equipmentId,
    startAt: c.startAt,
    endAt: c.endAt,
    breakMinutes: c.breakMinutes,
    billableMinutes: c.billableMinutes,
    quantity: c.quantityScaled !== null ? scaledToDecimalString(c.quantityScaled) : null,
    hourmeterStart: c.hourmeterStart,
    hourmeterEnd: c.hourmeterEnd,
    notes: input.notes || null,
  };
}

function entryCurrentData(r: Resolved, input: EntryInput) {
  return {
    jobSiteId: r.jobSite.id,
    contractId: r.jobSite.contractId,
    contractItemId: input.contractItemId,
    equipmentId: r.equipmentId,
    workDate: dateOnly(input.workDate),
    startAt: r.computed.startAt,
    endAt: r.computed.endAt,
    billableMinutes: r.computed.billableMinutes,
    quantity: r.computed.quantityScaled !== null ? scaledToDecimalString(r.computed.quantityScaled) : null,
  };
}

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

/**
 * Cria ou atualiza o rascunho. Idempotente por clientRequestId (duplo clique / reenvio de rede).
 * Em um apontamento DEVOLVIDO, a primeira edição cria uma nova versão (a versão enviada fica congelada).
 */
export async function saveDraft(ctx: ServiceCtx, raw: unknown) {
  if (!can(ctx.role, "entries.create")) throw forbidden();
  const input = parse(saveDraftSchema, raw);

  if (!input.entryId) {
    const existing = await db.fieldEntry.findFirst({
      where: { orgId: ctx.orgId, clientRequestId: input.clientRequestId, createdById: ctx.userId },
      select: { id: true, rowVersion: true, status: true },
    });
    if (existing) return existing;
    try {
      return await db.$transaction(async (tx) => {
        const r = await resolveAndValidate(tx, ctx, input);
        const entry = await tx.fieldEntry.create({
          data: {
            orgId: ctx.orgId,
            operatorMembershipId: ctx.membershipId,
            createdById: ctx.userId,
            clientRequestId: input.clientRequestId,
            ...entryCurrentData(r, input),
          },
        });
        await tx.fieldEntryVersion.create({
          data: { orgId: ctx.orgId, fieldEntryId: entry.id, version: 1, createdById: ctx.userId, ...versionData(r.computed, input, r.equipmentId) },
        });
        await audit(tx, ctx, { action: "entry.created", entityType: "FieldEntry", entityId: entry.id });
        inc("entries_created_total");
        return { id: entry.id, rowVersion: entry.rowVersion, status: entry.status };
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        const again = await db.fieldEntry.findFirst({
          where: { orgId: ctx.orgId, clientRequestId: input.clientRequestId, createdById: ctx.userId },
          select: { id: true, rowVersion: true, status: true },
        });
        if (again) return again;
      }
      throw e;
    }
  }

  return db.$transaction(async (tx) => {
    const entry = await tx.fieldEntry.findFirst({ where: { orgId: ctx.orgId, id: input.entryId, createdById: ctx.userId } });
    if (!entry) throw notFound("Apontamento");
    if (entry.status !== "DRAFT" && entry.status !== "RETURNED") {
      throw conflict("Este apontamento não pode mais ser editado. Peça ao gestor para devolvê-lo se precisar corrigir.");
    }
    if (input.rowVersion !== undefined && input.rowVersion !== entry.rowVersion) {
      throw conflict("Este apontamento foi alterado em outra tela ou dispositivo. Recarregue para ver a versão atual.");
    }
    const r = await resolveAndValidate(tx, ctx, input, entry.id);
    const current = await tx.fieldEntryVersion.findUniqueOrThrow({
      where: { fieldEntryId_version: { fieldEntryId: entry.id, version: entry.currentVersion } },
    });
    let newVersion = entry.currentVersion;
    if (current.frozen) {
      newVersion = entry.currentVersion + 1;
      await tx.fieldEntryVersion.create({
        data: { orgId: ctx.orgId, fieldEntryId: entry.id, version: newVersion, createdById: ctx.userId, ...versionData(r.computed, input, r.equipmentId) },
      });
      await audit(tx, ctx, { action: "entry.revision_started", entityType: "FieldEntry", entityId: entry.id, data: { version: newVersion } });
    } else {
      await tx.fieldEntryVersion.update({ where: { id: current.id }, data: versionData(r.computed, input, r.equipmentId) });
      await audit(tx, ctx, { action: "entry.updated", entityType: "FieldEntry", entityId: entry.id, data: { version: newVersion } });
    }
    const updated = await tx.fieldEntry.updateMany({
      where: { id: entry.id, rowVersion: entry.rowVersion },
      data: { ...entryCurrentData(r, input), currentVersion: newVersion, rowVersion: { increment: 1 } },
    });
    if (updated.count !== 1) throw conflict("Este apontamento foi alterado ao mesmo tempo em outro lugar. Recarregue.");
    return { id: entry.id, rowVersion: entry.rowVersion + 1, status: entry.status };
  });
}

/** Envia para aprovação. Congela a versão. Repetir o envio da mesma versão não duplica nada. */
export async function submitEntry(ctx: ServiceCtx, raw: unknown) {
  if (!can(ctx.role, "entries.create")) throw forbidden();
  const input = parse(submitSchema, raw);
  return db.$transaction(async (tx) => {
    const entry = await tx.fieldEntry.findFirst({ where: { orgId: ctx.orgId, id: input.entryId, createdById: ctx.userId } });
    if (!entry) throw notFound("Apontamento");
    const current = await tx.fieldEntryVersion.findUniqueOrThrow({
      where: { fieldEntryId_version: { fieldEntryId: entry.id, version: entry.currentVersion } },
    });
    if (entry.status === "SUBMITTED" && current.frozen) {
      return { id: entry.id, rowVersion: entry.rowVersion, status: entry.status, flags: entry.flags, duplicate: true };
    }
    if (entry.status !== "DRAFT" && entry.status !== "RETURNED") throw conflict("Apontamento não está em rascunho.");
    if (current.frozen) throw conflict("Faça a correção solicitada antes de reenviar.");
    if (input.rowVersion !== entry.rowVersion) throw conflict("Este apontamento foi alterado em outro lugar. Recarregue antes de enviar.");

    // Revalida tudo contra o estado atual do banco (vigência, escopo, sobreposição de equipamento).
    const input2: EntryInput = {
      jobSiteId: entry.jobSiteId,
      contractItemId: current.contractItemId,
      equipmentId: current.equipmentId ?? undefined,
      workDate: toDateString(current.workDate),
      startTime: current.startAt ? utcToZoned(current.startAt, ctx.timezone).time : undefined,
      endTime: current.endAt ? utcToZoned(current.endAt, ctx.timezone).time : undefined,
      breakMinutes: current.breakMinutes ?? 0,
      quantity: current.quantity?.toString(),
      hourmeterStart: current.hourmeterStart?.toString(),
      hourmeterEnd: current.hourmeterEnd?.toString(),
      notes: current.notes ?? "",
    };
    const r = await resolveAndValidate(tx, ctx, input2, entry.id);
    const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { lateSubmissionDays: true } });
    const photoCount = await tx.attachment.count({
      where: {
        orgId: ctx.orgId,
        fieldEntryId: entry.id,
        status: "READY",
        kind: "EVIDENCE_PHOTO",
        addedInVersion: { lte: entry.currentVersion },
        OR: [{ removedInVersion: null }, { removedInVersion: { gt: entry.currentVersion } }],
      },
    });
    const now = new Date();
    const flags = computeFlags({
      item: r.item!,
      computed: r.computed,
      requiresPhoto: r.item!.requiresPhoto,
      photoCount,
      hasRate: await hasRate(tx, ctx.orgId, current.contractItemId, input2.workDate),
      operatorOverlap: await operatorOverlap(tx, ctx.orgId, entry.operatorMembershipId, entry.id, r.computed),
      submittedLocalDate: todayInZone(ctx.timezone, entry.firstSubmittedAt ?? now),
      workDate: input2.workDate,
      lateSubmissionDays: org.lateSubmissionDays,
    });

    await tx.fieldEntryVersion.update({ where: { id: current.id }, data: { frozen: true, submittedAt: now, flags } });
    const updated = await tx.fieldEntry.updateMany({
      where: { id: entry.id, rowVersion: entry.rowVersion },
      data: {
        status: "SUBMITTED",
        flags,
        submittedAt: now,
        firstSubmittedAt: entry.firstSubmittedAt ?? now,
        rowVersion: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw conflict("Este apontamento foi alterado ao mesmo tempo em outro lugar. Recarregue.");
    await audit(tx, ctx, { action: "entry.submitted", entityType: "FieldEntry", entityId: entry.id, data: { version: entry.currentVersion, flags } });
    inc("entries_submitted_total");
    return { id: entry.id, rowVersion: entry.rowVersion + 1, status: "SUBMITTED" as const, flags, duplicate: false };
  });
}

/**
 * Cancelamento exige motivo. Operador: só os próprios em rascunho/devolvido.
 * Gestor: lançamentos das suas obras ainda não incluídos em medição.
 */
export async function cancelEntry(ctx: ServiceCtx, raw: unknown) {
  if (!can(ctx.role, "entries.cancel")) throw forbidden();
  const input = parse(cancelSchema, raw);
  return db.$transaction(async (tx) => {
    const entry = await loadVisibleEntry(tx, ctx, input.entryId);
    if (entry.status === "CANCELLED") return { id: entry.id, duplicate: true };
    if (ctx.role === "OPERATOR") {
      if (entry.createdById !== ctx.userId || !["DRAFT", "RETURNED"].includes(entry.status)) {
        throw forbidden("Somente o gestor pode cancelar apontamentos enviados ou aprovados.");
      }
    }
    if (input.rowVersion !== entry.rowVersion) throw conflict("Este apontamento foi alterado. Recarregue antes de cancelar.");
    const allocated = await tx.measurementAllocation.findFirst({ where: { orgId: ctx.orgId, fieldEntryId: entry.id, releasedAt: null } });
    if (allocated) throw conflict("Apontamento incluído em medição fechada. Retifique a medição antes.");
    await tx.fieldEntry.update({
      where: { id: entry.id },
      data: { status: "CANCELLED", cancelReason: input.reason, rowVersion: { increment: 1 } },
    });
    await tx.review.create({
      data: { orgId: ctx.orgId, fieldEntryId: entry.id, version: entry.currentVersion, decision: "CANCELLED", comment: input.reason, actorId: ctx.userId },
    });
    await audit(tx, ctx, { action: "entry.cancelled", entityType: "FieldEntry", entityId: entry.id, data: { reason: input.reason, from: entry.status } });
    return { id: entry.id, duplicate: false };
  });
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

export async function listEntries(ctx: ServiceCtx, rawFilters: unknown, page: { skip: number; take: number }) {
  const scope = await entryScopeWhere(db, ctx);
  const f: EntryFilters = entryFiltersSchema.parse(rawFilters ?? {});
  const where: Prisma.FieldEntryWhereInput = {
    ...scope,
    ...(f.status ? { status: f.status } : {}),
    ...(f.jobSiteId ? { jobSiteId: f.jobSiteId } : {}),
    ...(f.from || f.to ? { workDate: { ...(f.from ? { gte: dateOnly(f.from) } : {}), ...(f.to ? { lte: dateOnly(f.to) } : {}) } } : {}),
  };
  const [total, rows] = await Promise.all([
    db.fieldEntry.count({ where }),
    db.fieldEntry.findMany({
      where,
      orderBy: [{ workDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip: page.skip,
      take: page.take,
      include: {
        jobSite: { select: { name: true, code: true } },
        contractItem: { select: { code: true, description: true, unit: true } },
        equipment: { select: { code: true, name: true } },
        operator: { select: { user: { select: { name: true } } } },
      },
    }),
  ]);
  return { total, rows };
}

export async function getEntry(ctx: ServiceCtx, entryId: string) {
  const entry = await loadVisibleEntry(db, ctx, entryId);
  const [full, attachments, reviews, allocations] = await Promise.all([
    db.fieldEntry.findUniqueOrThrow({
      where: { id: entry.id },
      include: {
        jobSite: { select: { id: true, name: true, code: true } },
        contract: { select: { code: true, title: true } },
        contractItem: { select: { id: true, code: true, description: true, unit: true, requiresPhoto: true } },
        equipment: { select: { id: true, code: true, name: true } },
        operator: { select: { user: { select: { name: true } } } },
        versions: { orderBy: { version: "desc" } },
      },
    }),
    db.attachment.findMany({
      where: { orgId: ctx.orgId, fieldEntryId: entry.id, status: "READY", kind: "EVIDENCE_PHOTO" },
      orderBy: { createdAt: "asc" },
      select: { id: true, originalName: true, sizeBytes: true, width: true, height: true, addedInVersion: true, removedInVersion: true, createdAt: true },
    }),
    db.review.findMany({ where: { orgId: ctx.orgId, fieldEntryId: entry.id }, orderBy: { createdAt: "asc" } }),
    db.measurementAllocation.findMany({
      where: { orgId: ctx.orgId, fieldEntryId: entry.id },
      include: { measurement: { select: { id: true, number: true, version: true, status: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const actorIds = [...new Set(reviews.map((r) => r.actorId).concat(full.versions.map((v) => v.createdById)))];
  const users = await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
  const names = Object.fromEntries(users.map((u) => [u.id, u.name]));
  return { entry: full, attachments, reviews, allocations, names };
}

/** Evidência visível em determinada versão. */
export function attachmentsForVersion<T extends { addedInVersion: number | null; removedInVersion: number | null }>(list: T[], version: number): T[] {
  return list.filter((a) => (a.addedInVersion ?? 0) <= version && (a.removedInVersion === null || a.removedInVersion > version));
}

/** Dados para o formulário: obras alocadas, itens por contrato, equipamentos ativos. */
export async function formOptions(ctx: ServiceCtx) {
  const sites = await visibleJobSiteIds(db, ctx, todayInZone(ctx.timezone));
  const jobSites = await db.jobSite.findMany({
    where: { orgId: ctx.orgId, active: true, ...(sites ? { id: { in: sites } } : {}), contract: { status: "ACTIVE" } },
    select: { id: true, name: true, code: true, contractId: true, contract: { select: { code: true } } },
    orderBy: { name: "asc" },
  });
  const contractIds = [...new Set(jobSites.map((s) => s.contractId))];
  const [items, equipment] = await Promise.all([
    db.contractItem.findMany({
      where: { orgId: ctx.orgId, active: true, contractId: { in: contractIds } },
      select: { id: true, code: true, description: true, unit: true, contractId: true, requiresPhoto: true, requiresEquipment: true, equipmentCategory: true },
      orderBy: { code: "asc" },
    }),
    db.equipment.findMany({
      where: { orgId: ctx.orgId, status: "ACTIVE" },
      select: { id: true, code: true, name: true, category: true },
      orderBy: { code: "asc" },
    }),
  ]);
  return { jobSites, items, equipment };
}

/** Edição de evidências só no rascunho corrente do próprio operador. */
export async function assertEvidenceEditable(tx: Tx | DbOrTx, ctx: ServiceCtx, entryId: string) {
  const entry = await tx.fieldEntry.findFirst({ where: { orgId: ctx.orgId, id: entryId, createdById: ctx.userId } });
  if (!entry) throw notFound("Apontamento");
  if (!["DRAFT", "RETURNED"].includes(entry.status)) throw conflict("Apontamento enviado: evidências congeladas.");
  const current = await tx.fieldEntryVersion.findUniqueOrThrow({
    where: { fieldEntryId_version: { fieldEntryId: entry.id, version: entry.currentVersion } },
  });
  if (current.frozen) {
    throw new AppError("CONFLICT", "Inicie a correção (salve o formulário) antes de alterar as fotos.");
  }
  return entry;
}
