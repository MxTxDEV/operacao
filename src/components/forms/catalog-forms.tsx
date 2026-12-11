"use client";
import { ActionForm, type FormAction } from "@/components/ui/action-form";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/field";
import { UNIT_LABEL } from "@/lib/money";

type Opt = { id: string; label: string };

export function CustomerForm({ action }: { action: FormAction }) {
  return (
    <ActionForm action={action} submitLabel="Criar cliente" resetOnSuccess>
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Nome / razão social" name="name" required error={fe.name} />
          <Input label="CNPJ/CPF (opcional)" name="taxId" error={fe.taxId} />
          <Input label="Contato (opcional)" name="contactName" error={fe.contactName} />
          <Input label="E-mail do contato (opcional)" name="contactEmail" type="email" error={fe.contactEmail} />
        </div>
      )}
    </ActionForm>
  );
}

export function CustomerEditForm({ action, c }: { action: FormAction; c: { id: string; name: string; taxId: string | null; contactName: string | null; contactEmail: string | null; active: boolean } }) {
  return (
    <ActionForm action={action} submitLabel="Salvar" submitVariant="secondary">
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="customerId" value={c.id} />
          <Input label="Nome" name="name" defaultValue={c.name} error={fe.name} />
          <Input label="CNPJ/CPF" name="taxId" defaultValue={c.taxId ?? ""} error={fe.taxId} />
          <Input label="Contato" name="contactName" defaultValue={c.contactName ?? ""} error={fe.contactName} />
          <Input label="E-mail" name="contactEmail" defaultValue={c.contactEmail ?? ""} error={fe.contactEmail} />
          <Checkbox label="Ativo" name="active" defaultChecked={c.active} />
        </div>
      )}
    </ActionForm>
  );
}

export function ContractForm({ action, customers }: { action: FormAction; customers: Opt[] }) {
  return (
    <ActionForm action={action} submitLabel="Criar contrato">
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Cliente" name="customerId" error={fe.customerId}>
            <option value="">Selecione…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
          <Input label="Código" name="code" error={fe.code} hint="Ex.: CT-2026-001" />
          <Input label="Objeto do contrato" name="title" error={fe.title} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Início" name="startDate" type="date" error={fe.startDate} />
            <Input label="Fim (opcional)" name="endDate" type="date" error={fe.endDate} />
          </div>
          <Textarea label="Observações" name="notes" error={fe.notes} />
        </div>
      )}
    </ActionForm>
  );
}

export function ItemForm({ action, contractId }: { action: FormAction; contractId: string }) {
  return (
    <ActionForm action={action} submitLabel="Adicionar item" resetOnSuccess>
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="contractId" value={contractId} />
          <Input label="Código" name="code" error={fe.code} />
          <Input label="Descrição" name="description" error={fe.description} />
          <Select label="Unidade" name="unit" error={fe.unit} defaultValue="HOUR">
            {Object.entries(UNIT_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v.long}
              </option>
            ))}
          </Select>
          <Input label="Categoria de equipamento (opcional)" name="equipmentCategory" error={fe.equipmentCategory} hint="Ex.: Escavadeira" />
          <Input label="Franquia mínima por medição (opcional)" name="franchiseQuantity" inputMode="decimal" error={fe.franchiseQuantity} hint="Na unidade do item (horas para hora de máquina)" />
          <Input label="Limite por lançamento (opcional)" name="maxQuantityPerEntry" inputMode="decimal" error={fe.maxQuantityPerEntry} />
          <Checkbox label="Exige foto de evidência" name="requiresPhoto" />
          <Checkbox label="Exige equipamento" name="requiresEquipment" />
        </div>
      )}
    </ActionForm>
  );
}

export function RateForm({ action, contractId, itemId, today }: { action: FormAction; contractId: string; itemId: string; today: string }) {
  return (
    <ActionForm action={action} submitLabel="Registrar tarifa" submitVariant="secondary" resetOnSuccess className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
      {(fe) => (
        <>
          <input type="hidden" name="contractId" value={contractId} />
          <input type="hidden" name="contractItemId" value={itemId} />
          <Input label="Tarifa (R$)" name="rate" inputMode="decimal" placeholder="150,00" error={fe.rate} />
          <Input label="Vigente a partir de" name="validFrom" type="date" defaultValue={today} error={fe.validFrom} />
          <Input label="Nota (opcional)" name="note" error={fe.note} />
        </>
      )}
    </ActionForm>
  );
}

export function JobSiteForm({ action, contracts }: { action: FormAction; contracts: Opt[] }) {
  return (
    <ActionForm action={action} submitLabel="Criar obra">
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Contrato" name="contractId" error={fe.contractId}>
            <option value="">Selecione…</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
          <Input label="Código" name="code" error={fe.code} />
          <Input label="Nome" name="name" error={fe.name} />
          <Input label="Cidade (opcional)" name="city" error={fe.city} />
          <Input label="Endereço (opcional)" name="address" error={fe.address} />
        </div>
      )}
    </ActionForm>
  );
}

export function EquipmentForm({ action }: { action: FormAction }) {
  return (
    <ActionForm action={action} submitLabel="Criar equipamento" resetOnSuccess>
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-4">
          <Input label="Código" name="code" error={fe.code} />
          <Input label="Nome/modelo" name="name" error={fe.name} />
          <Input label="Categoria" name="category" error={fe.category} hint="Ex.: Escavadeira" />
          <Input label="Placa/série (opcional)" name="identifier" error={fe.identifier} />
        </div>
      )}
    </ActionForm>
  );
}

export function EquipmentStatusForm({ action, id, status }: { action: FormAction; id: string; status: string }) {
  return (
    <ActionForm action={action} submitLabel="Alterar" submitVariant="secondary" className="flex items-end gap-2">
      {() => (
        <>
          <input type="hidden" name="equipmentId" value={id} />
          <label className="sr-only" htmlFor={`st-${id}`}>
            Status
          </label>
          <select id={`st-${id}`} name="status" defaultValue={status} className="min-h-11 rounded border border-gray-400 bg-white px-2 text-sm">
            <option value="ACTIVE">Ativo</option>
            <option value="MAINTENANCE">Manutenção</option>
            <option value="INACTIVE">Inativo</option>
          </select>
        </>
      )}
    </ActionForm>
  );
}

export function AssignmentForm({ action, jobSiteId, members, today }: { action: FormAction; jobSiteId: string; members: { id: string; label: string; role: string }[]; today: string }) {
  return (
    <ActionForm action={action} submitLabel="Alocar" resetOnSuccess>
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-4">
          <input type="hidden" name="jobSiteId" value={jobSiteId} />
          <Select label="Pessoa" name="membershipId" error={fe.membershipId}>
            <option value="">Selecione…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
          <Select label="Função na obra" name="siteRole" error={fe.siteRole}>
            <option value="OPERATOR">Operador</option>
            <option value="MANAGER">Gestor</option>
          </Select>
          <Input label="Início" name="startDate" type="date" defaultValue={today} error={fe.startDate} />
          <Input label="Fim (opcional)" name="endDate" type="date" error={fe.endDate} />
        </div>
      )}
    </ActionForm>
  );
}
