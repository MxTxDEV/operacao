"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/modules/identity/auth";
import { getMemberships, getSession, ORG_COOKIE } from "@/modules/identity/context";
import { rateLimit } from "@/lib/rate-limit";
import { AppError, type ActionResult } from "@/lib/errors";
import { isProductionLike } from "@/lib/env";
import { logger } from "@/lib/logger";

const orgCookie = { httpOnly: true, sameSite: "lax" as const, secure: isProductionLike(), path: "/", maxAge: 60 * 60 * 24 * 90 };

export async function signInAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { ok: false, code: "VALIDATION", message: "Informe e-mail e senha." };
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  try {
    if (process.env.APP_ENV !== "test") {
      await rateLimit(`login:${ip}`, 30, 600);
      await rateLimit(`login-email:${email}`, 10, 600);
    }
    await getAuth().api.signInEmail({ body: { email, password }, headers: h });
  } catch (e) {
    if (e instanceof AppError) return { ok: false, code: e.code, message: e.message };
    logger.info("auth.sign_in_failed", { reason: (e as Error).name });
    return { ok: false, code: "UNAUTHENTICATED", message: "E-mail ou senha incorretos." };
  }
  const next = String(fd.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/painel");
}

export async function signOutAction() {
  await getAuth().api.signOut({ headers: await headers() });
  (await cookies()).delete(ORG_COOKIE);
  redirect("/entrar?saiu=1");
}

export async function switchOrgAction(fd: FormData) {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const orgId = String(fd.get("orgId") ?? "");
  const memberships = await getMemberships(session.user.id);
  if (!memberships.some((m) => m.orgId === orgId)) redirect("/selecionar-empresa?erro=1");
  (await cookies()).set(ORG_COOKIE, orgId, orgCookie);
  redirect("/painel");
}
