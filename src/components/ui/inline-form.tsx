"use client";
import { ActionForm, type FormAction } from "./action-form";

/** Botão de ação única com campos ocultos (ex.: ativar/desativar). */
export function InlineAction({ action, fields, label, variant = "secondary" }: { action: FormAction; fields: Record<string, string>; label: string; variant?: "primary" | "secondary" | "danger" }) {
  return (
    <ActionForm action={action} submitLabel={label} submitVariant={variant} className="inline-flex flex-col gap-1">
      {() =>
        Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)
      }
    </ActionForm>
  );
}
