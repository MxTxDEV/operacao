import "server-only";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { inc } from "@/lib/metrics";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/service";
import { assertEvidenceEditable, entryScopeWhere } from "@/modules/field/service";
import { measurementScopeWhere } from "@/modules/measurements/scope";
import { can } from "@/modules/identity/permissions";
import type { ServiceCtx } from "@/modules/identity/types";
import { storage } from "./storage";
import { pdfLooksSafe, safeFileName, sniff } from "./validate";

const MAX_PIXELS = 40_000_000;
const MAX_EDGE = 2560;

type UploadInput = {
  kind: "EVIDENCE_PHOTO" | "ACCEPTANCE_EVIDENCE";
  fieldEntryId?: string;
  measurementId?: string;
  fileName: string;
  bytes: Buffer;
};

/**
 * Upload com proprietário/empresa definidos pelo servidor, chave opaca, validação real do conteúdo,
 * reprocessamento das imagens (remove EXIF/GPS) e registro PENDING → READY para limpeza de órfãos.
 */
export async function uploadAttachment(ctx: ServiceCtx, input: UploadInput) {
  await rateLimit(`upload:${ctx.userId}`, 120, 600);
  const e = env();
  if (input.bytes.length === 0) throw invalid("Arquivo vazio.");
  if (input.bytes.length > e.UPLOAD_MAX_BYTES) {
    throw invalid(`Arquivo maior que ${Math.round(e.UPLOAD_MAX_BYTES / 1024 / 1024)} MB.`);
  }
  const type = sniff(input.bytes);

  let version: number | null = null;
  if (input.kind === "EVIDENCE_PHOTO") {
    if (!input.fieldEntryId) throw invalid("Apontamento não informado.");
    if (type === null || type === "application/pdf") throw invalid("Formato não permitido. Envie JPEG, PNG ou WebP.");
    const entry = await assertEvidenceEditable(db, ctx, input.fieldEntryId);
    version = entry.currentVersion;
    const count = await db.attachment.count({
      where: { orgId: ctx.orgId, fieldEntryId: entry.id, removedInVersion: null, kind: "EVIDENCE_PHOTO" },
    });
    if (count >= e.UPLOAD_MAX_PER_ENTRY) throw invalid(`Limite de ${e.UPLOAD_MAX_PER_ENTRY} fotos por apontamento.`);
  } else {
    if (!can(ctx.role, "measurements.manage")) throw forbidden();
    if (!input.measurementId) throw invalid("Medição não informada.");
    const m = await db.measurement.findFirst({ where: { orgId: ctx.orgId, id: input.measurementId } });
    if (!m) throw notFound("Medição");
    if (m.status !== "CLOSED" && m.status !== "PUBLISHED") throw conflict("Medição não está fechada.");
    if (type === null) throw invalid("Formato não permitido. Envie JPEG, PNG, WebP ou PDF.");
    if (type === "application/pdf" && !pdfLooksSafe(input.bytes)) throw invalid("PDF inválido ou com conteúdo ativo não permitido.");
  }

  let body: Buffer;
  let mimeType: string;
  let width: number | null = null;
  let height: number | null = null;
  if (type === "application/pdf") {
    body = input.bytes;
    mimeType = type;
  } else {
    try {
      const out = await sharp(input.bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" })
        .rotate()
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      body = out.data;
      width = out.info.width;
      height = out.info.height;
      mimeType = "image/jpeg";
    } catch {
      throw invalid("Imagem corrompida ou não suportada.");
    }
  }

  const key = `org/${ctx.orgId.toLowerCase()}/${randomBytes(16).toString("hex")}`;
  const sha256 = createHash("sha256").update(body).digest("hex");
  const name = safeFileName(input.fileName).replace(/\.[^.]+$/, "") + (mimeType === "image/jpeg" ? ".jpg" : ".pdf");

  const row = await db.attachment.create({
    data: {
      orgId: ctx.orgId,
      kind: input.kind,
      fieldEntryId: input.fieldEntryId ?? null,
      measurementId: input.measurementId ?? null,
      storageKey: key,
      mimeType,
      sizeBytes: body.length,
      sha256,
      width,
      height,
      originalName: name,
      status: "PENDING",
      addedInVersion: version,
      uploadedById: ctx.userId,
    },
  });
  try {
    await storage().put(key, body, mimeType);
  } catch (err) {
    logger.error("upload.storage_failed", { attachmentId: row.id, err: err as Error, requestId: ctx.requestId });
    throw new Error("Falha ao gravar o arquivo. Tente novamente.");
  }
  // Confirma somente se o apontamento ainda estiver editável (evita anexar após envio concorrente).
  const ready = await db.$transaction(async (tx) => {
    if (input.fieldEntryId) await assertEvidenceEditable(tx, ctx, input.fieldEntryId);
    const r = await tx.attachment.update({ where: { id: row.id }, data: { status: "READY" } });
    await audit(tx, ctx, {
      action: "attachment.uploaded",
      entityType: input.fieldEntryId ? "FieldEntry" : "Measurement",
      entityId: input.fieldEntryId ?? input.measurementId,
      data: { attachmentId: row.id, sizeBytes: body.length, mimeType },
    });
    return r;
  });
  inc("uploads_total", { kind: input.kind });
  return { id: ready.id, name: ready.originalName, sizeBytes: ready.sizeBytes, width, height };
}

/** Remove foto do rascunho corrente. Fotos de versões já enviadas são apenas marcadas como removidas. */
export async function removeAttachment(ctx: ServiceCtx, attachmentId: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.attachment.findFirst({ where: { orgId: ctx.orgId, id: attachmentId, kind: "EVIDENCE_PHOTO" } });
    if (!a || !a.fieldEntryId) throw notFound("Arquivo");
    const entry = await assertEvidenceEditable(tx, ctx, a.fieldEntryId);
    if (a.addedInVersion === entry.currentVersion) {
      await tx.attachment.delete({ where: { id: a.id } });
      await storage().delete(a.storageKey).catch(() => undefined);
    } else {
      await tx.attachment.update({ where: { id: a.id }, data: { removedInVersion: entry.currentVersion } });
    }
    await audit(tx, ctx, { action: "attachment.removed", entityType: "FieldEntry", entityId: entry.id, data: { attachmentId: a.id } });
  });
}

/**
 * Autoriza o download pelo mesmo escopo de leitura do registro dono.
 * Retorna 404 (não 403) para não revelar a existência do arquivo.
 */
export async function openAttachment(ctx: ServiceCtx, attachmentId: string) {
  const a = await db.attachment.findFirst({ where: { orgId: ctx.orgId, id: attachmentId, status: "READY" } });
  if (!a) throw notFound("Arquivo");
  if (a.fieldEntryId) {
    if (!can(ctx.role, "entries.view")) throw notFound("Arquivo");
    const scope = await entryScopeWhere(db, ctx);
    const ok = await db.fieldEntry.count({ where: { ...scope, id: a.fieldEntryId } });
    if (!ok) throw notFound("Arquivo");
  } else if (a.measurementId) {
    const scope = await measurementScopeWhere(ctx);
    const ok = await db.measurement.count({ where: { ...scope, id: a.measurementId } });
    if (!ok) throw notFound("Arquivo");
  } else {
    throw notFound("Arquivo");
  }
  const obj = await storage().get(a.storageKey);
  if (ctx.role === "ADMIN") {
    await audit(db, ctx, { action: "attachment.downloaded_admin", entityType: "Attachment", entityId: a.id });
  }
  return { ...obj, mimeType: a.mimeType, name: a.originalName, sha256: a.sha256 };
}

export { cleanupOrphans } from "./cleanup";
