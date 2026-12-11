"use client";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, type FormAction } from "@/components/ui/action-form";
import { Textarea } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";

type Mode = "approve" | "return" | "reopen" | "cancel";

const TEXT: Record<Mode, { button: string; title: string; label: string; required: boolean; submit: string; variant: "primary" | "secondary" | "danger" }> = {
  approve: { button: "Aprovar", title: "Aprovar apontamento", label: "Comentário", required: false, submit: "Confirmar aprovação", variant: "primary" },
  return: { button: "Devolver", title: "Devolver para correção", label: "Motivo da devolução", required: true, submit: "Devolver ao operador", variant: "secondary" },
  reopen: { button: "Reabrir para correção", title: "Reabrir apontamento aprovado", label: "Motivo", required: true, submit: "Reabrir", variant: "secondary" },
  cancel: { button: "Cancelar apontamento", title: "Cancelar apontamento", label: "Motivo do cancelamento", required: true, submit: "Cancelar apontamento", variant: "danger" },
};

/** Diálogo de decisão. A versão enviada protege contra decidir sobre dados desatualizados. */
export function ApprovalDialog({ mode, action, entryId, version, rowVersion, flagged }: { mode: Mode; action: FormAction; entryId: string; version?: number; rowVersion?: number; flagged?: boolean }) {
  const [open, setOpen] = useState(false);
  const t = TEXT[mode];
  const needsText = t.required || (mode === "approve" && flagged);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(t.variant === "danger" ? "danger" : t.variant, "md")}>
        {t.button}
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={t.title} description={mode === "approve" && flagged ? "Este apontamento tem pendências. A aprovação exige justificativa." : undefined}>
        <ActionForm action={action} submitLabel={t.submit} submitVariant={t.variant}>
          {(fe) => (
            <>
              <input type="hidden" name="entryId" value={entryId} />
              {version !== undefined && <input type="hidden" name="version" value={version} />}
              {rowVersion !== undefined && <input type="hidden" name="rowVersion" value={rowVersion} />}
              <Textarea
                label={needsText ? `${mode === "approve" ? "Justificativa" : t.label} (obrigatório)` : `${t.label} (opcional)`}
                name={mode === "cancel" ? "reason" : "comment"}
                required={needsText}
                error={fe.comment ?? fe.reason}
              />
            </>
          )}
        </ActionForm>
      </Dialog>
    </>
  );
}
