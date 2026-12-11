"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/field";
import { acceptExisting, acceptNew } from "./actions";

export function AcceptNewForm({ token }: { token: string }) {
  return (
    <ActionForm action={acceptNew} submitLabel="Criar conta e entrar" pendingLabel="Criando…">
      {(fe) => (
        <>
          <input type="hidden" name="token" value={token} />
          <Input label="Nome completo" name="name" autoComplete="name" required error={fe.name} />
          <Input label="Senha" name="password" type="password" autoComplete="new-password" required hint="Mínimo de 10 caracteres" error={fe.password} />
          <Input label="Confirme a senha" name="confirm" type="password" autoComplete="new-password" required error={fe.confirm} />
        </>
      )}
    </ActionForm>
  );
}

export function AcceptExistingForm({ token }: { token: string }) {
  return (
    <ActionForm action={acceptExisting} submitLabel="Aceitar convite">
      {() => <input type="hidden" name="token" value={token} />}
    </ActionForm>
  );
}
