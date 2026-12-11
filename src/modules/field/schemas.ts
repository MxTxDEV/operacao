import { z } from "zod";
import { isDateString, isTimeString } from "@/lib/dates";
import { isValidQuantityString } from "@/lib/money";

const optStr = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const entryInputSchema = z.object({
  jobSiteId: z.string().min(1, "Selecione a obra"),
  contractItemId: z.string().min(1, "Selecione o item de contrato"),
  equipmentId: optStr,
  workDate: z.string().refine(isDateString, "Data inválida"),
  startTime: optStr.refine((v) => v === undefined || isTimeString(v), "Hora inválida (HH:MM)"),
  endTime: optStr.refine((v) => v === undefined || isTimeString(v), "Hora inválida (HH:MM)"),
  breakMinutes: z.coerce.number().int("Pausa em minutos inteiros").min(0, "Pausa não pode ser negativa").max(1440).optional().default(0),
  quantity: optStr.refine((v) => v === undefined || isValidQuantityString(v), "Quantidade inválida (até 4 casas decimais)"),
  hourmeterStart: optStr.refine((v) => v === undefined || /^\d{1,7}([.,]\d)?$/.test(v), "Leitura inválida"),
  hourmeterEnd: optStr.refine((v) => v === undefined || /^\d{1,7}([.,]\d)?$/.test(v), "Leitura inválida"),
  notes: z.string().trim().max(2000, "Máximo de 2000 caracteres").optional().default(""),
});

export type EntryInput = z.infer<typeof entryInputSchema>;

export const saveDraftSchema = entryInputSchema.extend({
  entryId: optStr,
  clientRequestId: z.string().uuid("Identificador de envio inválido"),
  rowVersion: z.coerce.number().int().min(0).optional(),
});

export const submitSchema = z.object({
  entryId: z.string().min(1),
  rowVersion: z.coerce.number().int().min(0),
});

export const cancelSchema = z.object({
  entryId: z.string().min(1),
  rowVersion: z.coerce.number().int().min(0),
  reason: z.string().trim().min(5, "Informe o motivo (mín. 5 caracteres)").max(500),
});

export const entryFiltersSchema = z.object({
  status: z.enum(["DRAFT", "SUBMITTED", "APPROVED", "RETURNED", "CANCELLED"]).optional(),
  jobSiteId: z.string().optional(),
  from: z.string().refine(isDateString).optional(),
  to: z.string().refine(isDateString).optional(),
});
export type EntryFilters = z.infer<typeof entryFiltersSchema>;

export const FLAG_LABEL: Record<string, { label: string; help: string }> = {
  PHOTO_MISSING: { label: "Sem foto obrigatória", help: "O item exige foto de evidência e nenhuma foi anexada." },
  RATE_MISSING: { label: "Tarifa pendente", help: "Não há tarifa vigente para o item na data do serviço. Não será precificado até o cadastro." },
  OPERATOR_OVERLAP: { label: "Sobreposição do operador", help: "O operador tem outro apontamento no mesmo horário." },
  QTY_ABOVE_LIMIT: { label: "Acima do limite do item", help: "Quantidade maior que o limite por lançamento do contrato." },
  HOURMETER_DIVERGENCE: { label: "Horímetro divergente", help: "A diferença do horímetro não bate com as horas informadas." },
  LATE_SUBMISSION: { label: "Enviado em atraso", help: "Enviado depois do prazo configurado pela empresa." },
};

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Rascunho",
  SUBMITTED: "Enviado",
  APPROVED: "Aprovado",
  RETURNED: "Devolvido",
  CANCELLED: "Cancelado",
};
