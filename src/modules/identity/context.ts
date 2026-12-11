import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { db } from "@/lib/db";
import { AppError, forbidden } from "@/lib/errors";
import type { Role } from "@/generated/prisma/enums";
import { can, type Permission } from "./permissions";

export const ORG_COOKIE = "cm_org";

export type Ctx = {
  userId: string;
  userName: string;
  email: string;
  orgId: string;
  orgName: string;
  timezone: string;
  brandColor: string;
  role: Role;
  membershipId: string;
  customerId: string | null;
  requestId: string;
};

export const getSession = cache(async () => {
  const h = await headers(); // marca a rota como dinâmica antes de tocar no banco
  return getAuth().api.getSession({ headers: h });
});

export async function requestId(): Promise<string> {
  const h = await headers();
  return h.get("x-request-id") ?? crypto.randomUUID();
}

export const getMemberships = cache(async (userId: string) => {
  return db.membership.findMany({
    where: { userId, status: "ACTIVE" },
    include: { org: { select: { id: true, name: true, slug: true, timezone: true, brandColor: true } } },
    orderBy: { org: { name: "asc" } },
  });
});

/**
 * Resolve usuário + empresa ativa a partir da sessão e do cookie de empresa.
 * O vínculo é checado a cada requisição: remover o acesso tem efeito imediato.
 */
const resolveContext = cache(async (): Promise<Ctx | "NO_SESSION" | "NO_ORG"> => {
  const session = await getSession();
  if (!session) return "NO_SESSION";
  const memberships = await getMemberships(session.user.id);
  if (memberships.length === 0) return "NO_ORG";
  const cookieOrg = (await cookies()).get(ORG_COOKIE)?.value;
  const m = memberships.find((x) => x.orgId === cookieOrg) ?? (memberships.length === 1 ? memberships[0] : undefined);
  if (!m) return "NO_ORG";
  return {
    userId: session.user.id,
    userName: session.user.name,
    email: session.user.email,
    orgId: m.orgId,
    orgName: m.org.name,
    timezone: m.org.timezone,
    brandColor: m.org.brandColor,
    role: m.role,
    membershipId: m.id,
    customerId: m.customerId,
    requestId: await requestId(),
  };
});

/** Para páginas: redireciona quando não autenticado / sem empresa / sem permissão. */
export async function requirePageContext(permission?: Permission): Promise<Ctx> {
  const r = await resolveContext();
  if (r === "NO_SESSION") redirect("/entrar");
  if (r === "NO_ORG") redirect("/selecionar-empresa");
  if (permission && !can(r.role, permission)) redirect("/painel?negado=1");
  return r;
}

/** Para actions e rotas: lança erro em vez de redirecionar. */
export async function requireContext(permission?: Permission): Promise<Ctx> {
  const r = await resolveContext();
  if (r === "NO_SESSION") throw new AppError("UNAUTHENTICATED", "Sessão expirada. Entre novamente.");
  if (r === "NO_ORG") throw forbidden("Selecione uma empresa.");
  if (permission && !can(r.role, permission)) throw forbidden();
  return r;
}

export function assertCan(ctx: Pick<Ctx, "role">, permission: Permission) {
  if (!can(ctx.role, permission)) throw forbidden();
}
