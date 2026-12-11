"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/modules/identity/auth";
import { acceptInviteExistingUser, acceptInviteNewUser } from "@/modules/identity/members";
import { getSession, ORG_COOKIE } from "@/modules/identity/context";
import { formToObject, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { isProductionLike } from "@/lib/env";

async function ip() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function acceptNew(_p: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult<unknown>> {
  const raw = formToObject(fd);
  const r = await runAction(async () => {
    const out = await acceptInviteNewUser(raw, await ip());
    await getAuth().api.signInEmail({ body: { email: out.email, password: raw.password ?? "" }, headers: await headers() });
    (await cookies()).set(ORG_COOKIE, out.orgId, { httpOnly: true, sameSite: "lax", secure: isProductionLike(), path: "/" });
    return out.orgId;
  });
  if (r.ok) redirect("/painel");
  return r;
}

export async function acceptExisting(_p: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult<unknown>> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const r = await runAction(async () => {
    const out = await acceptInviteExistingUser(String(fd.get("token") ?? ""), { id: session.user.id, email: session.user.email }, await ip());
    (await cookies()).set(ORG_COOKIE, out.orgId, { httpOnly: true, sameSite: "lax", secure: isProductionLike(), path: "/" });
    return out.orgId;
  });
  if (r.ok) redirect("/painel");
  return r;
}
