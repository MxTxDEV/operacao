"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireContext } from "@/modules/identity/context";
import {
  addExclusion,
  cancelMeasurement,
  closeMeasurement,
  createDraft,
  createRevision,
  deleteDraft,
  markExported,
  publishMeasurement,
  recordAcceptance,
  removeExclusion,
  updateDraftPeriod,
} from "@/modules/measurements/service";
import { formToObject, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";

const refresh = (id: string) => {
  revalidatePath(`/medicoes/${id}`);
  revalidatePath("/medicoes");
};

export async function createDraftAction(_p: ActionResult<unknown> | null, fd: FormData) {
  const r = await runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    return createDraft(ctx, formToObject(fd));
  });
  if (r.ok) redirect(`/medicoes/${r.data.id}`);
  return r;
}

export async function updatePeriodAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const raw = formToObject(fd);
    await updateDraftPeriod(ctx, raw);
    refresh(raw.measurementId!);
    return null;
  }, "Período atualizado.");
}

export async function deleteDraftAction(_p: ActionResult<unknown> | null, fd: FormData) {
  const r = await runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    await deleteDraft(ctx, String(fd.get("measurementId")));
    return null;
  });
  if (r.ok) redirect("/medicoes");
  return r;
}

export async function addExclusionAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const raw = formToObject(fd);
    await addExclusion(ctx, raw);
    refresh(raw.measurementId!);
    return null;
  }, "Lançamento excluído desta medição.");
}

export async function removeExclusionAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const raw = formToObject(fd);
    await removeExclusion(ctx, raw);
    refresh(raw.measurementId!);
    return null;
  }, "Exclusão desfeita.");
}

export async function closeAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const raw = formToObject(fd);
    const r = await closeMeasurement(ctx, raw);
    refresh(raw.measurementId!);
    return r;
  }, "Medição fechada. Os lançamentos e valores estão congelados.");
}

export async function publishAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const id = String(fd.get("measurementId"));
    await publishMeasurement(ctx, id);
    refresh(id);
    return null;
  }, "Medição publicada para o cliente.");
}

export async function acceptanceAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.view");
    const raw = formToObject(fd);
    await recordAcceptance(ctx, { ...raw, evidenceAttachmentId: raw.evidenceAttachmentId || undefined });
    refresh(raw.measurementId!);
    return null;
  }, "Conferência do cliente registrada.");
}

export async function exportAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const id = String(fd.get("measurementId"));
    await markExported(ctx, id);
    refresh(id);
    return null;
  }, "Marcada como exportada para faturamento.");
}

export async function cancelMeasurementAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    const raw = formToObject(fd);
    await cancelMeasurement(ctx, raw);
    refresh(raw.measurementId!);
    return null;
  }, "Medição cancelada; lançamentos liberados.");
}

export async function revisionAction(_p: ActionResult<unknown> | null, fd: FormData) {
  const r = await runAction(async () => {
    const ctx = await requireContext("measurements.manage");
    return createRevision(ctx, String(fd.get("measurementId")));
  });
  if (r.ok) redirect(`/medicoes/${r.data.id}`);
  return r;
}
