import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/lib/db";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/service";
import { can } from "./permissions";
import type { ServiceCtx } from "./types";
import type { Role } from "@/generated/prisma/enums";

const INVITE_TTL_DAYS = 7;

function zParse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string[]> = {};
    for (const i of r.error.issues) (fe[String(i.path[0] ?? "_")] ??= []).push(i.message);
    throw invalid("Revise os campos destacados.", fe);
  }
  return r.data;
}

function admin(ctx: ServiceCtx) {
  if (!can(ctx.role, "members.manage")) throw forbidden();
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function listMembers(ctx: ServiceCtx) {
  admin(ctx);
  const [members, invites] = await Promise.all([
    db.membership.findMany({
      where: { orgId: ctx.orgId },
      include: {
        user: { select: { name: true, email: true } },
        contractGrants: { select: { contract: { select: { code: true } } } },
      },
      orderBy: [{ status: "asc" }, { user: { name: "asc" } }, { id: "asc" }],
    }),
    db.invite.findMany({
      where: { orgId: ctx.orgId, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return { members, invites };
}

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("E-mail inválido")),
  role: z.enum(["ADMIN", "MANAGER", "OPERATOR", "FINANCE", "CLIENT"]),
  contractIds: z.array(z.string()).optional().default([]),
});

/** Cria convite de uso único com expiração. Retorna o token em claro apenas nesta chamada. */
export async function createInvite(ctx: ServiceCtx, raw: unknown) {
  admin(ctx);
  const input = zParse(inviteSchema, raw);
  await rateLimit(`invite:${ctx.orgId}`, 30, 3600);
  if (input.role === "CLIENT" && input.contractIds.length === 0) {
    throw invalid("Selecione ao menos um contrato.", { contractIds: ["Cliente leitor precisa de contrato autorizado"] });
  }
  const existingMember = await db.membership.findFirst({
    where: { orgId: ctx.orgId, status: "ACTIVE", user: { email: input.email } },
  });
  if (existingMember) throw conflict("Esta pessoa já é membro da empresa.");
  if (input.contractIds.length) {
    const contracts = await db.contract.findMany({ where: { orgId: ctx.orgId, id: { in: input.contractIds } }, select: { customerId: true } });
    if (contracts.length !== input.contractIds.length) throw invalid("Contrato inválido.");
    if (new Set(contracts.map((c) => c.customerId)).size > 1) throw invalid("Contratos devem ser do mesmo cliente.");
  }
  const token = randomBytes(32).toString("base64url");
  return db.$transaction(async (tx) => {
    await tx.invite.updateMany({
      where: { orgId: ctx.orgId, email: input.email, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const inv = await tx.invite.create({
      data: {
        orgId: ctx.orgId,
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        contractIds: input.role === "CLIENT" ? input.contractIds : [],
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
        invitedById: ctx.userId,
      },
    });
    await audit(tx, ctx, { action: "member.invited", entityType: "Invite", entityId: inv.id, data: { role: input.role } });
    return { id: inv.id, token };
  });
}

export async function revokeInvite(ctx: ServiceCtx, inviteId: string) {
  admin(ctx);
  return db.$transaction(async (tx) => {
    const r = await tx.invite.updateMany({ where: { orgId: ctx.orgId, id: inviteId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw notFound("Convite");
    await audit(tx, ctx, { action: "member.invite_revoked", entityType: "Invite", entityId: inviteId });
  });
}

export type InviteState = "valid" | "expired" | "used" | "revoked" | "invalid";

export async function lookupInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { state: "invalid" as InviteState };
  const inv = await db.invite.findUnique({ where: { tokenHash: hashToken(token) }, include: { org: { select: { name: true } } } });
  if (!inv) return { state: "invalid" as InviteState };
  const state: InviteState = inv.revokedAt ? "revoked" : inv.usedAt ? "used" : inv.expiresAt < new Date() ? "expired" : "valid";
  const userExists = !!(await db.user.findUnique({ where: { email: inv.email }, select: { id: true } }));
  return { state, invite: inv, orgName: inv.org.name, userExists };
}

const acceptNewSchema = z
  .object({
    token: z.string().min(20),
    name: z.string().trim().min(3, "Informe seu nome completo").max(120),
    password: z.string().min(10, "Mínimo de 10 caracteres").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem", path: ["confirm"] });

async function consumeInvite(tx: Parameters<Parameters<typeof db.$transaction>[0]>[0], token: string, userId: string, email: string) {
  const inv = await tx.invite.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!inv || inv.revokedAt || inv.usedAt || inv.expiresAt < new Date()) throw conflict("Convite inválido, expirado ou já utilizado.");
  if (inv.email !== email.toLowerCase()) throw forbidden("Este convite foi emitido para outro e-mail.");
  // Uso único garantido pela condição usedAt IS NULL na atualização.
  const used = await tx.invite.updateMany({ where: { id: inv.id, usedAt: null }, data: { usedAt: new Date(), usedByUserId: userId } });
  if (used.count !== 1) throw conflict("Convite já utilizado.");
  let customerId: string | null = null;
  if (inv.role === "CLIENT" && inv.contractIds.length) {
    const c = await tx.contract.findFirst({ where: { orgId: inv.orgId, id: inv.contractIds[0] } });
    customerId = c?.customerId ?? null;
  }
  const existing = await tx.membership.findUnique({ where: { orgId_userId: { orgId: inv.orgId, userId } } });
  const membership = existing
    ? await tx.membership.update({
        where: { id: existing.id },
        data: { role: inv.role, status: "ACTIVE", removedAt: null, removedById: null, customerId },
      })
    : await tx.membership.create({ data: { orgId: inv.orgId, userId, role: inv.role, customerId } });
  if (inv.role === "CLIENT") {
    await tx.clientContractGrant.deleteMany({ where: { membershipId: membership.id } });
    await tx.clientContractGrant.createMany({
      data: inv.contractIds.map((contractId) => ({ orgId: inv.orgId, membershipId: membership.id, contractId, createdById: inv.invitedById })),
    });
  }
  await audit(tx, { orgId: inv.orgId, userId }, { action: "member.joined", entityType: "Membership", entityId: membership.id, data: { role: inv.role, inviteId: inv.id } });
  return { orgId: inv.orgId, email: inv.email };
}

/** Aceite por quem ainda não tem conta: cria usuário + credencial + vínculo na mesma transação. */
export async function acceptInviteNewUser(raw: unknown, ip: string) {
  const input = zParse(acceptNewSchema, raw);
  await rateLimit(`invite-accept:${ip}`, 20, 900);
  const look = await lookupInvite(input.token);
  if (look.state !== "valid" || !look.invite) throw conflict("Convite inválido, expirado ou já utilizado.");
  if (look.userExists) throw conflict("Já existe conta com este e-mail. Entre com sua senha para aceitar.");
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    const userId = randomBytes(16).toString("hex");
    await tx.user.create({ data: { id: userId, name: input.name, email: look.invite!.email, emailVerified: true } });
    await tx.account.create({
      data: { id: randomBytes(16).toString("hex"), accountId: userId, providerId: "credential", userId, password: passwordHash },
    });
    return consumeInvite(tx, input.token, userId, look.invite!.email);
  });
}

/** Aceite por usuário já autenticado (pertence a outra empresa). */
export async function acceptInviteExistingUser(token: string, user: { id: string; email: string }, ip: string) {
  await rateLimit(`invite-accept:${ip}`, 20, 900);
  return db.$transaction((tx) => consumeInvite(tx, token, user.id, user.email));
}

const roleSchema = z.object({ membershipId: z.string().min(1), role: z.enum(["ADMIN", "MANAGER", "OPERATOR", "FINANCE"]) });

export async function changeRole(ctx: ServiceCtx, raw: unknown) {
  admin(ctx);
  const input = zParse(roleSchema, raw);
  return db.$transaction(async (tx) => {
    const m = await tx.membership.findFirst({ where: { orgId: ctx.orgId, id: input.membershipId, status: "ACTIVE" } });
    if (!m) throw notFound("Membro");
    if (m.id === ctx.membershipId) throw forbidden("Você não pode alterar o próprio papel.");
    if (m.role === "CLIENT") throw invalid("Cliente leitor é gerido por convite com contratos.");
    await tx.membership.update({ where: { id: m.id }, data: { role: input.role as Role } });
    // Alocações de obra dependem do papel: encerra as incompatíveis.
    await tx.jobAssignment.updateMany({
      where: { membershipId: m.id, active: true, siteRole: { not: input.role === "MANAGER" ? "MANAGER" : "OPERATOR" } },
      data: { active: false },
    });
    await audit(tx, ctx, { action: "member.role_changed", entityType: "Membership", entityId: m.id, data: { from: m.role, to: input.role } });
  });
}

/** Remove o acesso: vínculo REMOVED, alocações encerradas e sessões revogadas imediatamente. */
export async function removeMember(ctx: ServiceCtx, membershipId: string) {
  admin(ctx);
  return db.$transaction(async (tx) => {
    const m = await tx.membership.findFirst({ where: { orgId: ctx.orgId, id: membershipId, status: "ACTIVE" } });
    if (!m) throw notFound("Membro");
    if (m.id === ctx.membershipId) throw forbidden("Você não pode remover o próprio acesso.");
    if (m.role === "ADMIN") {
      const admins = await tx.membership.count({ where: { orgId: ctx.orgId, role: "ADMIN", status: "ACTIVE" } });
      if (admins <= 1) throw conflict("A empresa precisa de ao menos um administrador.");
    }
    await tx.membership.update({ where: { id: m.id }, data: { status: "REMOVED", removedAt: new Date(), removedById: ctx.userId } });
    await tx.jobAssignment.updateMany({ where: { membershipId: m.id, active: true }, data: { active: false } });
    await tx.clientContractGrant.deleteMany({ where: { membershipId: m.id } });
    await tx.session.deleteMany({ where: { userId: m.userId } });
    await audit(tx, ctx, { action: "member.removed", entityType: "Membership", entityId: m.id, data: { role: m.role } });
  });
}

const orgSchema = z.object({
  name: z.string().trim().min(2).max(120),
  legalName: z.string().trim().max(160).optional().transform((v) => v || null),
  taxId: z.string().trim().max(32).optional().transform((v) => v || null),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor no formato #RRGGBB"),
  lateSubmissionDays: z.coerce.number().int().min(0).max(30),
  timezone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Fuso inválido"),
});

export async function updateOrganization(ctx: ServiceCtx, raw: unknown) {
  if (!can(ctx.role, "org.manage")) throw forbidden();
  const input = zParse(orgSchema, raw);
  return db.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: ctx.orgId }, data: input });
    await audit(tx, ctx, { action: "org.updated", entityType: "Organization", entityId: ctx.orgId, data: input });
  });
}
