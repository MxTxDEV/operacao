"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/modules/identity/context";
import { approveEntry, batchApprove, reopenEntry, returnEntry } from "@/modules/reviews/service";
import { formToObject, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";

function refresh(id?: string) {
  revalidatePath("/aprovacoes");
  revalidatePath("/apontamentos");
  if (id) revalidatePath(`/apontamentos/${id}`);
}

export async function approveAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("entries.review");
    const r = await approveEntry(ctx, formToObject(fd));
    refresh(r.id);
    return r;
  }, "Apontamento aprovado.");
}

export async function returnAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("entries.review");
    const r = await returnEntry(ctx, formToObject(fd));
    refresh(r.id);
    return r;
  }, "Apontamento devolvido ao operador.");
}

export async function reopenAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("entries.review");
    const r = await reopenEntry(ctx, formToObject(fd));
    refresh(r.id);
    return r;
  }, "Apontamento reaberto para correção.");
}

export async function batchApproveAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("entries.review");
    const items = fd.getAll("item").map((v) => {
      const [entryId, version] = String(v).split(":");
      return { entryId, version };
    });
    const r = await batchApprove(ctx, { items });
    refresh();
    return r;
  }, "Lote aprovado.");
}
