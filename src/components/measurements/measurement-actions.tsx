"use client";
import { useState } from "react";
import { ActionForm, type FormAction } from "@/components/ui/action-form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";

export function SimpleActionForm({ action, measurementId, label, variant = "secondary", confirmText }: { action: FormAction; measurementId: string; label: string; variant?: "primary" | "secondary" | "danger"; confirmText?: string }) {
  return (
    <ActionForm action={action} submitLabel={label} submitVariant={variant} className="inline-block space-y-2">
      {() => (
        <>
          <input type="hidden" name="measurementId" value={measurementId} />
          {confirmText && <p className="text-sm text-muted">{confirmText}</p>}
        </>
      )}
    </ActionForm>
  );
}

export function ReasonDialogButton({ action, measurementId, label, title, fieldName = "reason", extra, variant = "secondary", description }: { action: FormAction; measurementId: string; label: string; title: string; fieldName?: string; extra?: Record<string, string>; variant?: "secondary" | "danger"; description?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={buttonClass(variant, "sm")} onClick={() => setOpen(true)}>
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={title} description={description}>
        <ActionForm action={action} submitLabel="Confirmar" submitVariant={variant}>
          {(fe) => (
            <>
              <input type="hidden" name="measurementId" value={measurementId} />
              {Object.entries(extra ?? {}).map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              <Textarea label="Justificativa (obrigatória)" name={fieldName} required error={fe[fieldName]} />
            </>
          )}
        </ActionForm>
      </Dialog>
    </>
  );
}

export function CloseForm({ action, measurementId, totalCents, count, totalText }: { action: FormAction; measurementId: string; totalCents: string; count: number; totalText: string }) {
  const [checked, setChecked] = useState(false);
  return (
    <ActionForm action={action} submitLabel={`Fechar medição (${totalText})`} pendingLabel="Fechando…">
      {() => (
        <>
          <input type="hidden" name="measurementId" value={measurementId} />
          <input type="hidden" name="expectedTotalCents" value={totalCents} />
          <input type="hidden" name="expectedCount" value={count} />
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" required className="mt-1 h-5 w-5" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span>
              Conferi {count} lançamento(s) e o total de <strong>{totalText}</strong>. Ao fechar, quantidades, tarifas e versões ficam congeladas e os lançamentos ficam reservados a esta medição.
            </span>
          </label>
        </>
      )}
    </ActionForm>
  );
}

export function PeriodEditForm({ action, measurementId, contractId, start, end }: { action: FormAction; measurementId: string; contractId: string; start: string; end: string }) {
  return (
    <ActionForm action={action} submitLabel="Atualizar período" submitVariant="secondary" className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
      {(fe) => (
        <>
          <input type="hidden" name="measurementId" value={measurementId} />
          <input type="hidden" name="contractId" value={contractId} />
          <Input label="Início" name="periodStart" type="date" defaultValue={start} error={fe.periodStart} />
          <Input label="Fim" name="periodEnd" type="date" defaultValue={end} error={fe.periodEnd} />
        </>
      )}
    </ActionForm>
  );
}

/** Registro do aceite/rejeição. Evidência (PDF/foto do aceite) opcional, enviada antes do registro. */
export function AcceptanceForm({ action, measurementId, today, portal, userName }: { action: FormAction; measurementId: string; today: string; portal: boolean; userName?: string }) {
  const [evidenceId, setEvidenceId] = useState("");
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploadMsg("Enviando evidência…");
    const fd = new FormData();
    fd.append("file", f);
    fd.append("kind", "ACCEPTANCE_EVIDENCE");
    fd.append("measurementId", measurementId);
    const res = await fetch("/api/attachments", { method: "POST", body: fd });
    const body = await res.json().catch(() => ({}));
    if (res.status === 201) {
      setEvidenceId(body.id);
      setUploadMsg(`✓ Evidência anexada: ${body.name}`);
    } else {
      setEvidenceId("");
      setUploadMsg(`✕ ${body.error ?? "Falha no envio"}`);
    }
  }
  return (
    <ActionForm action={action} submitLabel="Registrar conferência do cliente" pendingLabel="Registrando…">
      {(fe) => (
        <>
          <input type="hidden" name="measurementId" value={measurementId} />
          <input type="hidden" name="evidenceAttachmentId" value={evidenceId} />
          <Select label="Decisão" name="decision" defaultValue="ACCEPTED" error={fe.decision}>
            <option value="ACCEPTED">Aceita</option>
            <option value="REJECTED">Rejeitada</option>
          </Select>
          {portal ? (
            <>
              <input type="hidden" name="responsibleName" value={userName ?? ""} />
              <input type="hidden" name="decidedOn" value={today} />
              <p className="text-sm">Responsável: {userName}</p>
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Responsável no cliente" name="responsibleName" required error={fe.responsibleName} />
              <Input label="Cargo (opcional)" name="responsibleRole" error={fe.responsibleRole} />
              <Input label="Data da decisão" name="decidedOn" type="date" defaultValue={today} max={today} error={fe.decidedOn} />
            </div>
          )}
          <Textarea label="Observação (obrigatória na rejeição)" name="notes" error={fe.notes} />
          {!portal && (
            <div className="space-y-1">
              <label htmlFor="evidence" className="block text-sm font-semibold">
                Evidência do aceite (PDF ou imagem, opcional)
              </label>
              <input id="evidence" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={upload} className="block min-h-11 text-sm" />
              {uploadMsg && (
                <p className="text-sm" role="status">
                  {uploadMsg}
                </p>
              )}
            </div>
          )}
          <p className="text-xs text-muted">Registro interno de conferência comercial. Não é assinatura eletrônica certificada.</p>
        </>
      )}
    </ActionForm>
  );
}
