"use client";
import { useActionState, useState } from "react";
import { ActionForm, type FormAction } from "@/components/ui/action-form";
import { Alert } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import type { ActionResult } from "@/lib/errors";

export function InviteForm({ action, contracts }: { action: (p: ActionResult<{ link: string }> | null, fd: FormData) => Promise<ActionResult<{ link: string }>>; contracts: { id: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState(action, null);
  const [role, setRole] = useState("OPERATOR");
  const fe = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <form action={formAction} className="space-y-3">
      {state && !state.ok && <Alert tone="bad">{state.message}</Alert>}
      {state?.ok && (
        <Alert tone="ok" title={state.message}>
          <input readOnly value={state.data.link} aria-label="Link do convite" className="mt-2 w-full rounded border border-gray-400 bg-white p-2 font-mono text-xs" onFocus={(e) => e.target.select()} data-testid="invite-link" />
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="E-mail" name="email" type="email" required error={fe.email} />
        <Select label="Papel" name="role" value={role} onChange={(e) => setRole(e.target.value)} error={fe.role}>
          <option value="OPERATOR">Operador</option>
          <option value="MANAGER">Gestor de operação</option>
          <option value="FINANCE">Financeiro</option>
          <option value="ADMIN">Administrador</option>
          <option value="CLIENT">Cliente (leitor)</option>
        </Select>
      </div>
      {role === "CLIENT" && (
        <fieldset className="rounded border border-gray-300 p-3">
          <legend className="px-1 text-sm font-semibold">Contratos autorizados (mesmo cliente)</legend>
          {contracts.map((c) => (
            <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="contractIds" value={c.id} className="h-5 w-5" /> {c.label}
            </label>
          ))}
          {fe.contractIds && <p className="text-sm text-bad">{fe.contractIds.join(" ")}</p>}
        </fieldset>
      )}
      <p className="text-xs text-muted">O convite expira em 7 dias e só pode ser usado uma vez. O envio por e-mail depende de configuração externa; por ora copie o link.</p>
      <button type="submit" disabled={pending} className="min-h-11 rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-60">
        {pending ? "Gerando…" : "Gerar convite"}
      </button>
    </form>
  );
}

export function RoleForm({ action, membershipId, role }: { action: FormAction; membershipId: string; role: string }) {
  return (
    <ActionForm action={action} submitLabel="Alterar" submitVariant="secondary" className="flex items-end gap-2">
      {() => (
        <>
          <input type="hidden" name="membershipId" value={membershipId} />
          <label htmlFor={`role-${membershipId}`} className="sr-only">
            Papel
          </label>
          <select id={`role-${membershipId}`} name="role" defaultValue={role} className="min-h-11 rounded border border-gray-400 bg-white px-2 text-sm">
            <option value="OPERATOR">Operador</option>
            <option value="MANAGER">Gestor</option>
            <option value="FINANCE">Financeiro</option>
            <option value="ADMIN">Administrador</option>
          </select>
        </>
      )}
    </ActionForm>
  );
}

export function OrgForm({ action, org }: { action: FormAction; org: { name: string; legalName: string | null; taxId: string | null; brandColor: string; lateSubmissionDays: number; timezone: string } }) {
  return (
    <ActionForm action={action} submitLabel="Salvar">
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Nome" name="name" defaultValue={org.name} error={fe.name} />
          <Input label="Razão social" name="legalName" defaultValue={org.legalName ?? ""} error={fe.legalName} />
          <Input label="CNPJ" name="taxId" defaultValue={org.taxId ?? ""} error={fe.taxId} />
          <Input label="Cor da marca (#RRGGBB)" name="brandColor" defaultValue={org.brandColor} error={fe.brandColor} />
          <Input label="Fuso horário" name="timezone" defaultValue={org.timezone} error={fe.timezone} hint="Ex.: America/Sao_Paulo" />
          <Input label="Prazo de envio (dias após o serviço)" name="lateSubmissionDays" type="number" min={0} max={30} defaultValue={org.lateSubmissionDays} error={fe.lateSubmissionDays} />
        </div>
      )}
    </ActionForm>
  );
}
