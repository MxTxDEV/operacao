import { z } from "zod";
import { db, type DbOrTx, type Tx } from "@/lib/db";
import { AppError, conflict, forbidden, invalid, isUniqueViolation, notFound } from "@/lib/errors";
import { dateOnly, isDateString, toDateString } from "@/lib/dates";
import { decimalToScaled, scaledToDecimalString } from "@/lib/money";
import { inc } from "@/lib/metrics";
import { audit } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Prisma } from "@/generated/prisma/client";
import { buildLines, classify, type Candidate } from "./calc";
import { measurementScopeWhere } from "./scope";

function zParse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string[]> = {};
    for (const i of r.error.issues) (fe[String(i.path[0] ?? "_")] ??= []).push(i.message);
    throw invalid("Revise os campos destacados.", fe);
  }
  return r.data;
}

function requireManage(ctx: ServiceCtx) {
  if (!can(ctx.role, "measurements.manage")) throw forbidden();
}

const periodSchema = z
  .object({
    contractId: z.string().min(1, "Selecione o contrato"),
    periodStart: z.string().refine(isDateString, "Data inválida"),
    periodEnd: z.string().refine(isDateString, "Data inválida"),
  })
  .refine((v) => v.periodEnd >= v.periodStart, { message: "Fim antes do início", path: ["periodEnd"] })
  .refine((v) => (dateOnly(v.periodEnd).getTime() - dateOnly(v.periodStart).getTime()) / 86_400_000 <= 92, {
    message: "Período máximo de 93 dias",
    path: ["periodEnd"],
  });

// ---------------------------------------------------------------------------
// Candidatos e prévia
// ---------------------------------------------------------------------------

async function loadCandidates(
  tx: DbOrTx,
  orgId: string,
  m: { id: string; contractId: string; periodStart: Date; periodEnd: Date; supersedesId: string | null },
  lockIds?: string[],
): Promise<Candidate[]> {
  // Numa retificação, as alocações da versão substituída não contam como "já medido".
  const ownIds = m.supersedesId ? [m.id, m.supersedesId] : [m.id];
  const entries = await tx.fieldEntry.findMany({
    where: {
      orgId,
      contractId: m.contractId,
      workDate: { gte: m.periodStart, lte: m.periodEnd },
      status: { not: "DRAFT" },
      ...(lockIds ? { id: { in: lockIds } } : {}),
    },
    include: {
      jobSite: { select: { name: true } },
      equipment: { select: { code: true } },
      contractItem: { select: { id: true, code: true, description: true, unit: true, franchiseQuantity: true } },
      operator: { select: { user: { select: { name: true } } } },
      versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, version: true } },
      allocations: {
        where: { releasedAt: null, measurementId: { notIn: ownIds } },
        select: { measurement: { select: { number: true, version: true } } },
      },
      exclusions: { where: { measurementId: m.id }, select: { reason: true } },
    },
    orderBy: [{ workDate: "asc" }, { id: "asc" }],
  });

  const itemIds = [...new Set(entries.map((e) => e.contractItemId))];
  const rates = await tx.rateVersion.findMany({
    where: { orgId, contractItemId: { in: itemIds }, validFrom: { lte: m.periodEnd }, OR: [{ validTo: null }, { validTo: { gte: m.periodStart } }] },
  });
  const rateFor = (itemId: string, d: Date) =>
    rates.find((r) => r.contractItemId === itemId && r.validFrom <= d && (r.validTo === null || r.validTo >= d)) ?? null;

  return entries.map((e) => {
    const r = rateFor(e.contractItemId, e.workDate);
    const v = e.versions[0]!;
    return {
      entryId: e.id,
      versionId: v.id,
      version: v.version,
      status: e.status,
      workDate: toDateString(e.workDate),
      jobSiteName: e.jobSite.name,
      equipmentCode: e.equipment?.code ?? null,
      operatorName: e.operator.user.name,
      contractItemId: e.contractItemId,
      itemCode: e.contractItem.code,
      description: e.contractItem.description,
      unit: e.contractItem.unit,
      franchiseScaled: e.contractItem.franchiseQuantity ? decimalToScaled(e.contractItem.franchiseQuantity) : null,
      minutes: e.billableMinutes,
      qtyScaled: e.quantity ? decimalToScaled(e.quantity) : null,
      rate: r ? { id: r.id, rateCents: r.rateCents, validFrom: toDateString(r.validFrom) } : null,
      allocatedTo: e.allocations[0]?.measurement ?? null,
      manualExclusion: e.exclusions[0]?.reason ?? null,
    } satisfies Candidate;
  });
}

export async function previewMeasurement(ctx: ServiceCtx, measurementId: string) {
  requireManage(ctx);
  const m = await db.measurement.findFirst({ where: { orgId: ctx.orgId, id: measurementId } });
  if (!m) throw notFound("Medição");
  const candidates = await loadCandidates(db, ctx.orgId, m);
  const { included, excluded } = classify(candidates);
  const { lines, totalCents } = buildLines(included);
  return { measurement: m, lines, excluded, totalCents, includedCount: included.length };
}

// ---------------------------------------------------------------------------
// Rascunho
// ---------------------------------------------------------------------------

export async function createDraft(ctx: ServiceCtx, raw: unknown) {
  requireManage(ctx);
  const input = zParse(periodSchema, raw);
  return db.$transaction(async (tx) => {
    const contract = await tx.contract.findFirst({ where: { orgId: ctx.orgId, id: input.contractId } });
    if (!contract) throw invalid("Contrato inválido.", { contractId: ["Contrato não encontrado"] });
    const seq = await tx.$queryRaw<{ measurementSeq: number }[]>`
      UPDATE "organization" SET "measurementSeq" = "measurementSeq" + 1 WHERE id = ${ctx.orgId} RETURNING "measurementSeq"`;
    const m = await tx.measurement.create({
      data: {
        orgId: ctx.orgId,
        contractId: contract.id,
        number: seq[0]!.measurementSeq,
        periodStart: dateOnly(input.periodStart),
        periodEnd: dateOnly(input.periodEnd),
        createdById: ctx.userId,
      },
    });
    await audit(tx, ctx, {
      action: "measurement.created",
      entityType: "Measurement",
      entityId: m.id,
      data: { number: m.number, periodStart: input.periodStart, periodEnd: input.periodEnd },
    });
    return { id: m.id, number: m.number };
  });
}

export async function updateDraftPeriod(ctx: ServiceCtx, raw: unknown) {
  requireManage(ctx);
  const input = zParse(periodSchema.and(z.object({ measurementId: z.string().min(1) })), raw);
  return db.$transaction(async (tx) => {
    const m = await tx.measurement.findFirst({ where: { orgId: ctx.orgId, id: input.measurementId } });
    if (!m) throw notFound("Medição");
    if (m.status !== "DRAFT") throw conflict("Somente rascunhos podem ser alterados.");
    if (m.contractId !== input.contractId) throw invalid("Não é possível trocar o contrato de uma medição.");
    await tx.measurement.update({
      where: { id: m.id },
      data: { periodStart: dateOnly(input.periodStart), periodEnd: dateOnly(input.periodEnd), rowVersion: { increment: 1 } },
    });
    await audit(tx, ctx, { action: "measurement.created", entityType: "Measurement", entityId: m.id, data: { periodChanged: true, periodStart: input.periodStart, periodEnd: input.periodEnd } });
  });
}

export async function deleteDraft(ctx: ServiceCtx, measurementId: string) {
  requireManage(ctx);
  return db.$transaction(async (tx) => {
    const m = await tx.measurement.findFirst({ where: { orgId: ctx.orgId, id: measurementId } });
    if (!m) throw notFound("Medição");
    if (m.status !== "DRAFT") throw conflict("Somente rascunhos podem ser descartados.");
    await tx.measurementExclusion.deleteMany({ where: { measurementId: m.id } });
    await tx.measurement.update({ where: { id: m.id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.userId, cancelReason: "Rascunho descartado" } });
    await audit(tx, ctx, { action: "measurement.draft_deleted", entityType: "Measurement", entityId: m.id });
  });
}

const exclusionSchema = z.object({
  measurementId: z.string().min(1),
  entryId: z.string().min(1),
  reason: z.string().trim().min(5, "Justifique a exclusão (mín. 5 caracteres)").max(500),
});

export async function addExclusion(ctx: ServiceCtx, raw: unknown) {
  requireManage(ctx);
  const input = zParse(exclusionSchema, raw);
  return db.$transaction(async (tx) => {
    const m = await tx.measurement.findFirst({ where: { orgId: ctx.orgId, id: input.measurementId } });
    if (!m) throw notFound("Medição");
    if (m.status !== "DRAFT") throw conflict("Somente rascunhos podem ser alterados.");
    const entry = await tx.fieldEntry.findFirst({ where: { orgId: ctx.orgId, id: input.entryId, contractId: m.contractId } });
    if (!entry) throw notFound("Apontamento");
    await tx.measurementExclusion.upsert({
      where: { measurementId_fieldEntryId: { measurementId: m.id, fieldEntryId: entry.id } },
      create: { orgId: ctx.orgId, measurementId: m.id, fieldEntryId: entry.id, reason: input.reason, createdById: ctx.userId },
      update: { reason: input.reason },
    });
    await tx.measurement.update({ where: { id: m.id }, data: { rowVersion: { increment: 1 } } });
    await audit(tx, ctx, { action: "measurement.exclusion_added", entityType: "Measurement", entityId: m.id, data: { entryId: entry.id, reason: input.reason } });
  });
}

export async function removeExclusion(ctx: ServiceCtx, raw: unknown) {
  requireManage(ctx);
  const input = zParse(z.object({ measurementId: z.string().min(1), entryId: z.string().min(1) }), raw);
  return db.$transaction(async (tx) => {
    const m = await tx.measurement.findFirst({ where: { orgId: ctx.orgId, id: input.measurementId } });
    if (!m) throw notFound("Medição");
    if (m.status !== "DRAFT") throw conflict("Somente rascunhos podem ser alterados.");
    await tx.measurementExclusion.deleteMany({ where: { orgId: ctx.orgId, measurementId: m.id, fieldEntryId: input.entryId } });
    await tx.measurement.update({ where: { id: m.id }, data: { rowVersion: { increment: 1 } } });
    await audit(tx, ctx, { action: "measurement.exclusion_removed", entityType: "Measurement", entityId: m.id, data: { entryId: input.entryId } });
  });
}

// ---------------------------------------------------------------------------
// Fechamento
// ---------------------------------------------------------------------------

const closeSchema = z.object({
  measurementId: z.string().min(1),
  expectedTotalCents: z.string().regex(/^\d+$/),
  expectedCount: z.coerce.number().int().min(0),
});

/**
 * Fecha a medição: trava os lançamentos (FOR UPDATE, em ordem de id), recalcula, confere com o que o
 * usuário viu, congela linhas/tarifas/versões e aloca. O índice único parcial em
 * measurement_allocation garante que dois fechamentos concorrentes não aloquem o mesmo lançamento.
 */
export async function closeMeasurement(ctx: ServiceCtx, raw: unknown) {
  requireManage(ctx);
  const input = zParse(closeSchema, raw);
  try {
    return await db.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "measurement" WHERE id = ${input.measurementId} AND "orgId" = ${ctx.orgId} FOR UPDATE`;
        if (!locked.length) throw notFound("Medição");
        const m = await tx.measurement.findUniqueOrThrow({ where: { id: input.measurementId } });
        if (m.status === "CLOSED" || m.status === "PUBLISHED") {
          return { id: m.id, totalCents: m.totalCents.toString(), duplicate: true };
        }
        if (m.status !== "DRAFT") throw conflict("Esta medição não está em rascunho.");

        // 1) Trava candidatos do período em ordem determinística (evita deadlock).
        const ids = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "field_entry"
          WHERE "orgId" = ${ctx.orgId} AND "contractId" = ${m.contractId}
            AND "workDate" BETWEEN ${m.periodStart} AND ${m.periodEnd} AND status <> 'DRAFT'
          ORDER BY id FOR UPDATE`;

        // 2) Recalcula com dados confirmados após a trava.
        const candidates = await loadCandidates(tx, ctx.orgId, m, ids.map((r) => r.id));
        const { included } = classify(candidates);
        const { lines, totalCents } = buildLines(included);
        if (totalCents.toString() !== input.expectedTotalCents || included.length !== input.expectedCount) {
          throw conflict("Os lançamentos elegíveis mudaram desde a conferência (aprovações, devoluções ou outra medição). Revise a prévia e feche novamente.");
        }
        if (included.length === 0) throw invalid("Não há lançamentos elegíveis no período.");

        // 3) Retificação: libera a versão anterior ANTES de alocar a nova.
        if (m.supersedesId) {
          const prev = await tx.measurement.findUniqueOrThrow({ where: { id: m.supersedesId } });
          if (prev.exportStatus === "EXPORTED") throw conflict("A versão anterior já foi exportada para faturamento.");
          await tx.measurementAllocation.updateMany({
            where: { measurementId: prev.id, releasedAt: null },
            data: { releasedAt: new Date(), releasedReason: `Retificada pela versão ${m.version}` },
          });
          await tx.measurement.update({ where: { id: prev.id }, data: { status: "SUPERSEDED", rowVersion: { increment: 1 } } });
          await audit(tx, ctx, { action: "measurement.superseded", entityType: "Measurement", entityId: prev.id, data: { by: m.id, version: m.version } });
        }

        // 4) Congela linhas e alocações.
        let order = 0;
        for (const l of lines) {
          const line = await tx.measurementLine.create({
            data: {
              orgId: ctx.orgId,
              measurementId: m.id,
              contractItemId: l.contractItemId,
              itemCode: l.itemCode,
              description: l.description,
              unit: l.unit,
              rateVersionId: l.rateVersionId,
              rateCents: l.rateCents,
              measuredMinutes: l.measuredMinutes,
              measuredQuantity: scaledToDecimalString(l.measuredScaled),
              billedQuantity: scaledToDecimalString(l.billedScaled),
              franchiseApplied: l.franchiseApplied,
              amountCents: l.amountCents,
              entryCount: l.entries.length,
              sortOrder: order++,
            },
          });
          await tx.measurementAllocation.createMany({
            data: l.entries.map((e) => ({
              orgId: ctx.orgId,
              measurementId: m.id,
              measurementLineId: line.id,
              fieldEntryId: e.entryId,
              fieldEntryVersionId: e.versionId,
              entryVersion: e.version,
              minutes: e.minutes,
              quantity: scaledToDecimalString(e.unit === "HOUR" ? BigInt(e.minutes ?? 0) * 10_000n / 60n : (e.qtyScaled ?? 0n)),
            })),
          });
        }

        const contract = await tx.contract.findUniqueOrThrow({ where: { id: m.contractId }, include: { customer: true } });
        const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
        const closer = await tx.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { name: true } });
        const snapshot = {
          org: { name: org.name, legalName: org.legalName, taxId: org.taxId, brandColor: org.brandColor, timezone: org.timezone },
          customer: { name: contract.customer.name, taxId: contract.customer.taxId },
          contract: { code: contract.code, title: contract.title },
          closedByName: closer.name,
          roundingRule: "Valor por linha = quantidade total × tarifa, arredondado ao centavo (meio para cima). Horas calculadas em minutos.",
          entryCount: included.length,
          photoCount: await tx.attachment.count({
            where: { orgId: ctx.orgId, fieldEntryId: { in: included.map((e) => e.entryId) }, status: "READY", removedInVersion: null },
          }),
        };
        await tx.measurement.update({
          where: { id: m.id },
          data: {
            status: "CLOSED",
            totalCents,
            closedAt: new Date(),
            closedById: ctx.userId,
            snapshot,
            rowVersion: { increment: 1 },
          },
        });
        await audit(tx, ctx, {
          action: "measurement.closed",
          entityType: "Measurement",
          entityId: m.id,
          data: { totalCents: totalCents.toString(), entries: included.length, lines: lines.length, version: m.version },
        });
        inc("measurements_closed_total");
        return { id: m.id, totalCents: totalCents.toString(), duplicate: false };
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  } catch (e) {
    if (isUniqueViolation(e)) {
      throw conflict("Algum lançamento foi incluído em outra medição ao mesmo tempo. Revise a prévia e feche novamente.");
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Pós-fechamento
// ---------------------------------------------------------------------------

async function lockMeasurement(tx: Tx, ctx: ServiceCtx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "measurement" WHERE id = ${id} AND "orgId" = ${ctx.orgId} FOR UPDATE`;
  if (!rows.length) throw notFound("Medição");
  return tx.measurement.findUniqueOrThrow({ where: { id } });
}

export async function publishMeasurement(ctx: ServiceCtx, measurementId: string) {
  requireManage(ctx);
  return db.$transaction(async (tx) => {
    const m = await lockMeasurement(tx, ctx, measurementId);
    if (m.status === "PUBLISHED") return { duplicate: true };
    if (m.status !== "CLOSED") throw conflict("Somente medições fechadas podem ser publicadas.");
    await tx.measurement.update({
      where: { id: m.id },
      data: { status: "PUBLISHED", publishedAt: new Date(), publishedById: ctx.userId, rowVersion: { increment: 1 } },
    });
    await audit(tx, ctx, { action: "measurement.published", entityType: "Measurement", entityId: m.id });
    return { duplicate: false };
  });
}

const acceptanceSchema = z.object({
  measurementId: z.string().min(1),
  decision: z.enum(["ACCEPTED", "REJECTED"]),
  responsibleName: z.string().trim().min(3, "Informe o responsável do cliente").max(120),
  responsibleRole: z.string().trim().max(120).optional().default(""),
  decidedOn: z.string().refine(isDateString, "Data inválida"),
  notes: z.string().trim().max(2000).optional().default(""),
  evidenceAttachmentId: z.string().optional(),
});

/**
 * Registro de aceite/rejeição comercial. Não é assinatura eletrônica certificada:
 * é o registro interno de quem aceitou, quando e com qual evidência.
 */
export async function recordAcceptance(ctx: ServiceCtx, raw: unknown) {
  const input = zParse(acceptanceSchema, raw);
  const viaPortal = ctx.role === "CLIENT";
  if (!viaPortal) requireManage(ctx);
  if (input.decision === "REJECTED" && input.notes.length < 5) {
    throw invalid("Informe o motivo da rejeição.", { notes: ["Obrigatório na rejeição (mín. 5 caracteres)"] });
  }
  return db.$transaction(async (tx) => {
    const scope = await measurementScopeWhere(ctx);
    const visible = await tx.measurement.count({ where: { ...scope, id: input.measurementId } });
    if (!visible) throw notFound("Medição");
    const m = await lockMeasurement(tx, ctx, input.measurementId);
    if (m.status !== "CLOSED" && m.status !== "PUBLISHED") throw conflict("Medição não está fechada.");
    if (m.acceptanceStatus !== "PENDING") throw conflict("O aceite desta medição já foi registrado.");
    if (input.evidenceAttachmentId) {
      const a = await tx.attachment.findFirst({ where: { orgId: ctx.orgId, id: input.evidenceAttachmentId, measurementId: m.id, status: "READY" } });
      if (!a) throw invalid("Evidência inválida.");
    }
    await tx.clientAcceptance.create({
      data: {
        orgId: ctx.orgId,
        measurementId: m.id,
        decision: input.decision,
        responsibleName: input.responsibleName,
        responsibleRole: input.responsibleRole || null,
        decidedOn: dateOnly(input.decidedOn),
        notes: input.notes || null,
        evidenceAttachmentId: input.evidenceAttachmentId ?? null,
        viaPortal,
        recordedById: ctx.userId,
      },
    });
    await tx.measurement.update({ where: { id: m.id }, data: { acceptanceStatus: input.decision, rowVersion: { increment: 1 } } });
    await audit(tx, ctx, {
      action: "measurement.acceptance_recorded",
      entityType: "Measurement",
      entityId: m.id,
      data: { decision: input.decision, responsibleName: input.responsibleName, viaPortal },
    });
  });
}

export async function markExported(ctx: ServiceCtx, measurementId: string) {
  requireManage(ctx);
  return db.$transaction(async (tx) => {
    const m = await lockMeasurement(tx, ctx, measurementId);
    if (m.exportStatus === "EXPORTED") return { duplicate: true };
    if (m.status !== "CLOSED" && m.status !== "PUBLISHED") throw conflict("Medição não está fechada.");
    if (m.acceptanceStatus !== "ACCEPTED") throw conflict("Registre o aceite do cliente antes de exportar para faturamento.");
    await tx.measurement.update({
      where: { id: m.id },
      data: { exportStatus: "EXPORTED", exportedAt: new Date(), exportedById: ctx.userId, rowVersion: { increment: 1 } },
    });
    await audit(tx, ctx, { action: "measurement.exported", entityType: "Measurement", entityId: m.id, data: { totalCents: m.totalCents.toString() } });
    return { duplicate: false };
  });
}

const cancelSchema = z.object({
  measurementId: z.string().min(1),
  reason: z.string().trim().min(10, "Informe o motivo (mín. 10 caracteres)").max(500),
});

/** Cancela medição fechada não exportada, liberando os lançamentos com trilha. */
export async function cancelMeasurement(ctx: ServiceCtx, raw: unknown) {
  requireManage(ctx);
  const input = zParse(cancelSchema, raw);
  return db.$transaction(async (tx) => {
    const m = await lockMeasurement(tx, ctx, input.measurementId);
    if (m.status !== "CLOSED" && m.status !== "PUBLISHED") throw conflict("Somente medições fechadas podem ser canceladas.");
    if (m.exportStatus === "EXPORTED") throw conflict("Medição já exportada para faturamento não pode ser cancelada aqui.");
    const pendingRevision = await tx.measurement.findFirst({ where: { supersedesId: m.id, status: "DRAFT" } });
    if (pendingRevision) throw conflict("Há uma retificação em rascunho. Descarte-a antes.");
    const released = await tx.measurementAllocation.updateMany({
      where: { measurementId: m.id, releasedAt: null },
      data: { releasedAt: new Date(), releasedReason: `Medição cancelada: ${input.reason}` },
    });
    await tx.measurement.update({
      where: { id: m.id },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.userId, cancelReason: input.reason, rowVersion: { increment: 1 } },
    });
    await audit(tx, ctx, { action: "measurement.cancelled", entityType: "Measurement", entityId: m.id, data: { reason: input.reason, released: released.count } });
  });
}

/** Retificação: cria nova versão em rascunho; a anterior só é substituída quando a nova for fechada. */
export async function createRevision(ctx: ServiceCtx, measurementId: string) {
  requireManage(ctx);
  try {
    return await db.$transaction(async (tx) => {
      const m = await lockMeasurement(tx, ctx, measurementId);
      if (m.status !== "CLOSED" && m.status !== "PUBLISHED") throw conflict("Somente medições fechadas podem ser retificadas.");
      if (m.exportStatus === "EXPORTED") throw conflict("Medição já exportada: trate o ajuste no faturamento.");
      const existing = await tx.measurement.findFirst({ where: { supersedesId: m.id } });
      if (existing && existing.status === "DRAFT") return { id: existing.id, duplicate: true };
      if (existing) {
        // Rascunho de retificação descartado anteriormente: libera o vínculo único.
        await tx.measurement.update({ where: { id: existing.id }, data: { supersedesId: null } });
      }
      const rev = await tx.measurement.create({
        data: {
          orgId: ctx.orgId,
          contractId: m.contractId,
          number: m.number,
          version: m.version + 1 + (await tx.measurement.count({ where: { orgId: ctx.orgId, number: m.number, version: { gt: m.version } } })),
          supersedesId: m.id,
          periodStart: m.periodStart,
          periodEnd: m.periodEnd,
          createdById: ctx.userId,
        },
      });
      await audit(tx, ctx, { action: "measurement.revision_created", entityType: "Measurement", entityId: rev.id, data: { supersedes: m.id, version: rev.version } });
      return { id: rev.id, duplicate: false };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe uma retificação para esta medição.");
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

export const listFiltersSchema = z.object({
  status: z.enum(["DRAFT", "CLOSED", "PUBLISHED", "SUPERSEDED", "CANCELLED"]).optional(),
  contractId: z.string().optional(),
});

export async function listMeasurements(ctx: ServiceCtx, rawFilters: unknown, page: { skip: number; take: number }) {
  const scope = await measurementScopeWhere(ctx);
  const f = listFiltersSchema.parse(rawFilters ?? {});
  const where: Prisma.MeasurementWhereInput = {
    AND: [scope, f.status ? { status: f.status } : {}, f.contractId ? { contractId: f.contractId } : {}],
  };
  const [total, rows] = await Promise.all([
    db.measurement.count({ where }),
    db.measurement.findMany({
      where,
      orderBy: [{ number: "desc" }, { version: "desc" }],
      skip: page.skip,
      take: page.take,
      include: { contract: { select: { code: true, title: true, customer: { select: { name: true } } } } },
    }),
  ]);
  return { total, rows };
}

export async function getMeasurement(ctx: ServiceCtx, id: string) {
  const scope = await measurementScopeWhere(ctx);
  const m = await db.measurement.findFirst({
    where: { AND: [scope, { id }] },
    include: {
      contract: { select: { id: true, code: true, title: true, customer: { select: { name: true, taxId: true } } } },
      lines: { orderBy: { sortOrder: "asc" } },
      acceptances: { orderBy: { createdAt: "asc" } },
      supersedes: { select: { id: true, number: true, version: true } },
      revisedBy: { select: { id: true, number: true, version: true, status: true } },
    },
  });
  if (!m) throw notFound("Medição");
  return m;
}

/** Lançamentos alocados (para detalhar por obra/equipamento e navegar até a evidência). */
export async function measurementAllocations(ctx: ServiceCtx, measurementId: string) {
  requireManage(ctx);
  const m = await db.measurement.findFirst({ where: { orgId: ctx.orgId, id: measurementId }, select: { id: true } });
  if (!m) throw notFound("Medição");
  return db.measurementAllocation.findMany({
    where: { orgId: ctx.orgId, measurementId },
    include: {
      entry: {
        select: {
          id: true,
          workDate: true,
          jobSite: { select: { name: true, code: true } },
          equipment: { select: { code: true } },
          operator: { select: { user: { select: { name: true } } } },
          contractItem: { select: { code: true, unit: true } },
        },
      },
    },
    orderBy: [{ measurementLineId: "asc" }, { entry: { workDate: "asc" } }],
  });
}

export async function measurementEvidencePhotos(ctx: ServiceCtx, measurementId: string, limit = 24) {
  requireManage(ctx);
  const allocs = await db.measurementAllocation.findMany({
    where: { orgId: ctx.orgId, measurementId },
    select: { fieldEntryId: true, entryVersion: true },
  });
  if (!allocs.length) return [];
  const photos = await db.attachment.findMany({
    where: { orgId: ctx.orgId, fieldEntryId: { in: allocs.map((a) => a.fieldEntryId) }, status: "READY", kind: "EVIDENCE_PHOTO" },
    include: { fieldEntry: { select: { workDate: true, jobSite: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const versionOf = new Map(allocs.map((a) => [a.fieldEntryId, a.entryVersion]));
  return photos
    .filter((p) => {
      const v = versionOf.get(p.fieldEntryId!)!;
      return (p.addedInVersion ?? 0) <= v && (p.removedInVersion === null || p.removedInVersion > v);
    })
    .slice(0, limit);
}

export function assertFinanceVisible(ctx: ServiceCtx) {
  if (!can(ctx.role, "finance.view")) throw new AppError("FORBIDDEN", "Sem permissão para valores financeiros.");
}
