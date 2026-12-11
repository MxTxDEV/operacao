"use client";
import { ActionForm } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { createDraftAction } from "../actions";

export function PeriodForm({ contracts, defaultStart, defaultEnd }: { contracts: { id: string; label: string }[]; defaultStart: string; defaultEnd: string }) {
  return (
    <div className="max-w-xl rounded-lg border border-line bg-white p-4">
      <ActionForm action={createDraftAction} submitLabel="Continuar para conferência" pendingLabel="Criando rascunho…">
        {(fe) => (
          <>
            <Select label="Contrato" name="contractId" required error={fe.contractId}>
              <option value="">Selecione…</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Início do período" name="periodStart" type="date" defaultValue={defaultStart} required error={fe.periodStart} />
              <Input label="Fim do período" name="periodEnd" type="date" defaultValue={defaultEnd} required error={fe.periodEnd} />
            </div>
            <p className="text-sm text-muted">As datas consideram a data do serviço no fuso da empresa. Nada é reservado até o fechamento.</p>
          </>
        )}
      </ActionForm>
    </div>
  );
}
