"use client";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { ActionResult } from "@/lib/errors";
import { Alert } from "./card";

export type FormAction = (prev: ActionResult<unknown> | null, fd: FormData) => Promise<ActionResult<unknown>>;

/**
 * Formulário ligado a server action com mensagens de erro/sucesso acessíveis.
 * `children` recebe os erros por campo.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Salvando…",
  resetOnSuccess = false,
  className,
  submitVariant = "primary",
}: {
  action: FormAction;
  children: (fieldErrors: Record<string, string[]>) => ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  resetOnSuccess?: boolean;
  className?: string;
  submitVariant?: "primary" | "secondary" | "danger";
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  const fe = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const variant = { primary: "bg-accent text-white border-accent-strong hover:bg-accent-strong", secondary: "bg-white border-line hover:bg-gray-100", danger: "bg-bad text-white border-red-900" }[submitVariant];
  return (
    <form ref={ref} action={formAction} className={className ?? "space-y-4"} noValidate>
      {state && !state.ok && <Alert tone="bad">{state.message}</Alert>}
      {state?.ok && state.message && <Alert tone="ok">{state.message}</Alert>}
      {children(fe)}
      <button type="submit" disabled={pending} className={`inline-flex min-h-11 items-center justify-center rounded-md border px-4 text-sm font-semibold disabled:opacity-60 ${variant}`}>
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
