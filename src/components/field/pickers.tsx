"use client";
import { Select } from "@/components/ui/field";
import { UNIT_LABEL } from "@/lib/money";

export type ItemOption = { id: string; code: string; description: string; unit: string; contractId: string; requiresPhoto: boolean; requiresEquipment: boolean; equipmentCategory: string | null };
export type EquipmentOption = { id: string; code: string; name: string; category: string };

/** Só lista itens do contrato da obra escolhida (impede escolher item incompatível). */
export function ContractItemPicker({ items, contractId, value, onChange, error }: { items: ItemOption[]; contractId: string | null; value: string; onChange: (v: string) => void; error?: string[] }) {
  const list = items.filter((i) => i.contractId === contractId);
  return (
    <Select label="Item de contrato (serviço)" name="contractItemId" value={value} onChange={(e) => onChange(e.target.value)} error={error} disabled={!contractId} hint={!contractId ? "Escolha a obra primeiro" : undefined}>
      <option value="">Selecione…</option>
      {list.map((i) => (
        <option key={i.id} value={i.id}>
          {i.code} — {i.description} ({UNIT_LABEL[i.unit]?.short})
        </option>
      ))}
    </Select>
  );
}

export function EquipmentPicker({ equipment, category, required, value, onChange, error }: { equipment: EquipmentOption[]; category: string | null; required: boolean; value: string; onChange: (v: string) => void; error?: string[] }) {
  const list = category ? equipment.filter((e) => e.category === category) : equipment;
  return (
    <Select label={`Equipamento${required ? "" : " (opcional)"}`} name="equipmentId" value={value} onChange={(e) => onChange(e.target.value)} error={error} hint={category ? `Categoria exigida: ${category}` : undefined}>
      <option value="">{required ? "Selecione…" : "Nenhum"}</option>
      {list.map((e) => (
        <option key={e.id} value={e.id}>
          {e.code} — {e.name}
        </option>
      ))}
    </Select>
  );
}
