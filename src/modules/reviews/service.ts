import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { dateOnly, isDateString } from "@/lib/dates";
import { inc } from "@/lib/metrics";
import { audit } from "@/modules/audit/service";
import { entryScopeWhere } from "@/modules/field/service";
import { can } from "@/modules/identity/permissions";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Prisma } from "@/generated/prisma/client";

const decisionSchema = z.object({
  entryId: z.string().min(1),
  version: z.coerce.number().int().min(1),
  comment: z.string().trim().max(1000).optional().default(""),
});

const returnSchema = decisionSchema.extend({
  comment: z.string().trim().min(5, "Informe o motivo da devolução (mín. 5 caracteres)").max(1000),
});

const reopenSchema = z.object({
  entryId: z.string().min(1),
  comment: z.string().trim().min(5, "Informe o motivo (mín. 5 caracteres)").max(1000),
});

const batchSchema = z.object({
  items: z.array(z.object({ entryId: z.string().min(1), version: z.coerce.number().int().min(1) })).min(1).max(100),
});

export const queueFiltersSchema = z.object({
  jobSiteId: z.string().optional(),
  flagged: z.enum(["sim", "nao"]).optional(),
  from: z.string().refine(isDateString).optional(),
  to: z.string().refine(isDateString).optional(),
});

function zParse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string[]> = {};
    for (const i of r.error.issues) (fe[String(i.path[0] ?? "_")] ??= []).push(i.message);
    throw invalid("Revise os campos destacados.", fe);
  }
  return r.data;
}

async function loadForReview(tx: Tx, ctx: ServiceCtx, entryId: string) {
  if (!can(ctx.role, "entries.review")) throw forbidden();
  const scope = await entryScopeWhere(tx, ctx);
  // Trava a linha para serializar decisões concorrentes sobre o mesmo apontamento.
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "field_entry" WHERE id = ${entryId} AND "orgId" = ${ctx.orgId} FOR UPDATE`;
  if (!locked.length) throw notFound("Apontamento");
  const entry = await tx.fieldEntry.findFirst({ where: { ...scope, id: entryId } });
  if (!entry) throw notFound("Apontamento");
  if (entry.createdById === ctx.userId) throw forbidden("Você não pode revisar um apontamento criado por você.");
  return entry;
}

async function decide(tx: Tx, ctx: ServiceCtx, entryId: string, version: number, comment: string) {
  const entry = await loadForReview(tx, ctx, entryId);
  if (entry.status === "APPROVED" && entry.currentVersion === version) return { entry, duplicate: true };
  if (entry.status !== "SUBMITTED") throw conflict("Apontamento não está aguardando aprovação.");
  if (entry.currentVersion !== version) throw conflict("O operador enviou uma versão mais nova. Recarregue a fila.");
  if (entry.flags.length > 0 && comment.length < 5) {
    throw invalid("Apontamento com pendências: justifique a aprovação.", { comment: ["Justificativa obrigatória (mín. 5 caracteres)"] });
  }
  const now = new Date();
  await tx.fieldEntry.update({
    where: { id: entry.id },
    data: { status: "APPROVED", approvedAt: now, approvedById: ctx.userId, rowVersion: { increment: 1 } },
  });
  await tx.review.create({
    data: { orgId: ctx.orgId, fieldEntryId: entry.id, version, decision: "APPROVED", comment: comment || null, actorId: ctx.userId },
  });
  await audit(tx, ctx, { action: "entry.approved", entityType: "FieldEntry", entityId: entry.id, data: { version, flags: entry.flags, comment } });
  inc("entries_approved_total");
  return { entry, duplicate: false };
}

export async function approveEntry(ctx: ServiceCtx, raw: unknown) {
  const input = zParse(decisionSchema, raw);
  return db.$transaction(async (tx) => {
    const r = await decide(tx, ctx, input.entryId, input.version, input.comment);
    return { id: r.entry.id, duplicate: r.duplicate };
  });
}

export async function returnEntry(ctx: ServiceCtx, raw: unknown) {
  const input = zParse(returnSchema, raw);
  return db.$transaction(async (tx) => {
    const entry = await loadForReview(tx, ctx, input.entryId);
    if (entry.status === "RETURNED" && entry.currentVersion === input.version) return { id: entry.id, duplicate: true };
    if (entry.status !== "SUBMITTED") throw conflict("Apontamento não está aguardando aprovação.");
    if (entry.currentVersion !== input.version) throw conflict("O operador enviou uma versão mais nova. Recarregue a fila.");
    await tx.fieldEntry.update({ where: { id: entry.id }, data: { status: "RETURNED", rowVersion: { increment: 1 } } });
    await tx.review.create({
      data: { orgId: ctx.orgId, fieldEntryId: entry.id, version: input.version, decision: "RETURNED", comment: input.comment, actorId: ctx.userId },
    });
    await audit(tx, ctx, { action: "entry.returned", entityType: "FieldEntry", entityId: entry.id, data: { version: input.version, comment: input.comment } });
    inc("entries_returned_total");
    return { id: entry.id, duplicate: false };
  });
}

/** Devolve um aprovado ainda não medido para correção (gera nova versão rastreável). */
export async function reopenEntry(ctx: ServiceCtx, raw: unknown) {
  const input = zParse(reopenSchema, raw);
  return db.$transaction(async (tx) => {
    const entry = await loadForReview(tx, ctx, input.entryId);
    if (entry.status !== "APPROVED") throw conflict("Somente apontamentos aprovados podem ser reabertos.");
    const allocated = await tx.measurementAllocation.findFirst({ where: { orgId: ctx.orgId, fieldEntryId: entry.id, releasedAt: null } });
    if (allocated) throw conflict("Apontamento já incluído em medição fechada. Retifique a medição antes.");
    await tx.fieldEntry.update({
      where: { id: entry.id },
      data: { status: "RETURNED", approvedAt: null, approvedById: null, rowVersion: { increment: 1 } },
    });
    await tx.review.create({
      data: { orgId: ctx.orgId, fieldEntryId: entry.id, version: entry.currentVersion, decision: "REOPENED", comment: input.comment, actorId: ctx.userId },
    });
    await audit(tx, ctx, { action: "entry.reopened", entityType: "FieldEntry", entityId: entry.id, data: { comment: input.comment } });
    return { id: entry.id };
  });
}

/**
 * Aprovação em lote: somente registros sem pendência. Tudo ou nada, com auditoria por registro.
 */
export async function batchApprove(ctx: ServiceCtx, raw: unknown) {
  const input = zParse(batchSchema, raw);
  return db.$transaction(async (tx) => {
    let approved = 0;
    for (const it of [...input.items].sort((a, b) => a.entryId.localeCompare(b.entryId))) {
      const entry = await loadForReview(tx, ctx, it.entryId);
      if (entry.flags.length > 0) throw conflict("Há registros com pendência no lote. Revise-os individualmente.");
      const r = await decide(tx, ctx, it.entryId, it.version, "");
      if (!r.duplicate) approved++;
    }
    return { approved };
  });
}

export async function reviewQueue(ctx: ServiceCtx, rawFilters: unknown, page: { skip: number; take: number }) {
  if (!can(ctx.role, "entries.review") && !can(ctx.role, "reports.operational")) throw forbidden();
  const f = queueFiltersSchema.parse(rawFilters ?? {});
  const scope = await entryScopeWhere(db, ctx);
  const where: Prisma.FieldEntryWhereInput = {
    ...scope,
    status: "SUBMITTED",
    ...(f.jobSiteId ? { jobSiteId: f.jobSiteId } : {}),
    ...(f.flagged === "sim" ? { NOT: { flags: { isEmpty: true } } } : f.flagged === "nao" ? { flags: { isEmpty: true } } : {}),
    ...(f.from || f.to ? { workDate: { ...(f.from ? { gte: dateOnly(f.from) } : {}), ...(f.to ? { lte: dateOnly(f.to) } : {}) } } : {}),
  };
  const [total, rows] = await Promise.all([
    db.fieldEntry.count({ where }),
    db.fieldEntry.findMany({
      where,
      orderBy: [{ workDate: "asc" }, { submittedAt: "asc" }, { id: "asc" }],
      skip: page.skip,
      take: page.take,
      include: {
        jobSite: { select: { name: true, code: true } },
        contractItem: { select: { code: true, description: true, unit: true } },
        equipment: { select: { code: true } },
        operator: { select: { user: { select: { name: true } } } },
        _count: { select: { attachments: { where: { status: "READY", removedInVersion: null } } } },
      },
    }),
  ]);
  return { total, rows };
}
