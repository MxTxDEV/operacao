"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/modules/identity/context";
import { cancelEntry, saveDraft, submitEntry } from "@/modules/field/service";
import { formToObject, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";

export async function saveDraftAction(input: unknown) {
  return runAction(async () => {
    const ctx = await requireContext("entries.create");
    const r = await saveDraft(ctx, input);
    return { id: r.id, rowVersion: r.rowVersion, status: r.status };
  });
}

export async function submitEntryAction(input: unknown) {
  return runAction(async () => {
    const ctx = await requireContext("entries.create");
    const r = await submitEntry(ctx, input);
    revalidatePath("/apontamentos");
    return { id: r.id, rowVersion: r.rowVersion, flags: r.flags };
  });
}

export async function cancelEntryAction(_p: ActionResult<unknown> | null, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("entries.cancel");
    await cancelEntry(ctx, formToObject(fd));
    revalidatePath("/apontamentos");
    return null;
  }, "Apontamento cancelado.");
}
