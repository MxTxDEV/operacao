"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/modules/identity/context";
import { changeRole, createInvite, removeMember, revokeInvite, updateOrganization } from "@/modules/identity/members";
import { notifier } from "@/modules/notifications/notifier";
import { formToObject, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";

type P = ActionResult<unknown> | null;

export async function inviteAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("members.manage");
    const raw = { ...formToObject(fd), contractIds: fd.getAll("contractIds").map(String) };
    const r = await createInvite(ctx, raw);
    await notifier().send({ type: "invite.created", orgId: ctx.orgId, inviteId: r.id });
    const h = await headers();
    const base = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
    revalidatePath("/configuracoes/membros");
    return { link: `${base}/convite/${r.token}` };
  }, "Convite criado. Copie o link abaixo e envie à pessoa — ele não será exibido novamente.");
}

export async function revokeInviteAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await revokeInvite(await requireContext("members.manage"), String(fd.get("inviteId")));
    revalidatePath("/configuracoes/membros");
    return null;
  }, "Convite revogado.");
}

export async function changeRoleAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await changeRole(await requireContext("members.manage"), formToObject(fd));
    revalidatePath("/configuracoes/membros");
    return null;
  }, "Papel alterado.");
}

export async function removeMemberAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await removeMember(await requireContext("members.manage"), String(fd.get("membershipId")));
    revalidatePath("/configuracoes/membros");
    return null;
  }, "Acesso removido e sessões encerradas.");
}

export async function updateOrgAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await updateOrganization(await requireContext("org.manage"), formToObject(fd));
    revalidatePath("/", "layout");
    return null;
  }, "Empresa atualizada.");
}
