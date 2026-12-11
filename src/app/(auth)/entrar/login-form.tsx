"use client";
import { useActionState } from "react";
import { signInAction } from "@/app/actions/session";
import { Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInAction, null);
  return (
    <form action={action} className="space-y-4">
      {state && !state.ok && <Alert tone="bad">{state.message}</Alert>}
      <input type="hidden" name="next" value={next} />
      <Input label="E-mail" name="email" type="email" autoComplete="username" required inputMode="email" />
      <Input label="Senha" name="password" type="password" autoComplete="current-password" required />
      <button type="submit" disabled={pending} className="min-h-12 w-full rounded-md bg-accent font-semibold text-white hover:bg-accent-strong disabled:opacity-60">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
