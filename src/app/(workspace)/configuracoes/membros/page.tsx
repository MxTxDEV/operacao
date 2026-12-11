import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { listMembers } from "@/modules/identity/members";
import { ROLE_LABEL } from "@/modules/identity/permissions";
import { db } from "@/lib/db";
import { formatDateTimeBR } from "@/lib/dates";
import { Card, PageHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { InlineAction } from "@/components/ui/inline-form";
import { InviteForm, RoleForm } from "@/components/forms/member-forms";
import { changeRoleAction, inviteAction, removeMemberAction, revokeInviteAction } from "../actions";

export const metadata: Metadata = { title: "Membros" };

export default async function Page() {
  const ctx = await requirePageContext("members.manage");
  const { members, invites } = await listMembers(ctx);
  const contracts = await db.contract.findMany({ where: { orgId: ctx.orgId }, select: { id: true, code: true, title: true, customer: { select: { name: true } } }, orderBy: { code: "asc" } });
  return (
    <div className="space-y-5">
      <PageHeader title="Membros e permissões" description="Acesso por convite. Remover o acesso encerra as sessões da pessoa imediatamente." />
      <Card>
        <h2 className="mb-3 font-bold">Convidar</h2>
        <InviteForm action={inviteAction} contracts={contracts.map((c) => ({ id: c.id, label: `${c.code} — ${c.customer.name}` }))} />
      </Card>
      {invites.length > 0 && (
        <Card>
          <h2 className="mb-2 font-bold">Convites pendentes</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {i.email} · {ROLE_LABEL[i.role]} · expira {formatDateTimeBR(i.expiresAt, ctx.timezone)}
                </span>
                <InlineAction action={revokeInviteAction} fields={{ inviteId: i.id }} label="Revogar" variant="danger" />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <h2 className="mb-2 font-bold">Membros</h2>
        <ul className="divide-y divide-gray-100">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <span>
                <strong>{m.user.name}</strong> · {m.user.email}
                <span className="block text-muted">
                  {ROLE_LABEL[m.role]}
                  {m.contractGrants.length ? ` · contratos: ${m.contractGrants.map((g) => g.contract.code).join(", ")}` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge status={m.status} />
                {m.status === "ACTIVE" && m.id !== ctx.membershipId && (
                  <>
                    {m.role !== "CLIENT" && <RoleForm action={changeRoleAction} membershipId={m.id} role={m.role} />}
                    <InlineAction action={removeMemberAction} fields={{ membershipId: m.id }} label="Remover acesso" variant="danger" />
                  </>
                )}
                {m.id === ctx.membershipId && <span className="text-xs text-muted">(você)</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
