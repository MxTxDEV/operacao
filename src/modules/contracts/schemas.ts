import { z } from "zod";
import { isDateString } from "@/lib/dates";
import { isValidQuantityString } from "@/lib/money";

const optText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const bool = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());
const date = z.string().refine(isDateString, "Data inválida");
const optDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isDateString(v), "Data inválida");
const optQty = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isValidQuantityString(v), "Quantidade inválida");

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome").max(160),
  taxId: optText(32),
  contactName: optText(120),
  contactEmail: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || z.email().safeParse(v).success, "E-mail inválido"),
});

export const contractSchema = z
  .object({
    customerId: z.string().min(1, "Selecione o cliente"),
    code: z.string().trim().min(2, "Informe o código").max(40),
    title: z.string().trim().min(3, "Informe o objeto").max(200),
    startDate: date,
    endDate: optDate,
    notes: optText(2000),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { message: "Fim antes do início", path: ["endDate"] });

export const contractStatusSchema = z.object({
  contractId: z.string().min(1),
  status: z.enum(["ACTIVE", "SUSPENDED", "CLOSED"]),
});

export const itemSchema = z.object({
  contractId: z.string().min(1),
  code: z.string().trim().min(1, "Informe o código").max(30),
  description: z.string().trim().min(3, "Informe a descrição").max(200),
  unit: z.enum(["HOUR", "DAY", "M3", "TRIP", "UNIT"]),
  requiresPhoto: bool,
  requiresEquipment: bool,
  equipmentCategory: optText(60),
  franchiseQuantity: optQty,
  maxQuantityPerEntry: optQty,
});

export const itemUpdateSchema = itemSchema.omit({ contractId: true, code: true, unit: true }).extend({
  itemId: z.string().min(1),
  active: bool,
});

export const rateSchema = z.object({
  contractItemId: z.string().min(1),
  rate: z.string().trim().min(1, "Informe a tarifa"),
  validFrom: date,
  note: optText(300),
});

export const jobSiteSchema = z.object({
  contractId: z.string().min(1, "Selecione o contrato"),
  code: z.string().trim().min(2, "Informe o código").max(30),
  name: z.string().trim().min(2, "Informe o nome").max(160),
  address: optText(240),
  city: optText(120),
});

export const equipmentSchema = z.object({
  code: z.string().trim().min(2, "Informe o código").max(30),
  name: z.string().trim().min(2, "Informe o nome").max(120),
  category: z.string().trim().min(2, "Informe a categoria").max(60),
  identifier: optText(60),
});

export const equipmentStatusSchema = z.object({
  equipmentId: z.string().min(1),
  status: z.enum(["ACTIVE", "MAINTENANCE", "INACTIVE"]),
});

export const assignmentSchema = z.object({
  jobSiteId: z.string().min(1),
  membershipId: z.string().min(1, "Selecione a pessoa"),
  siteRole: z.enum(["OPERATOR", "MANAGER"]),
  startDate: date,
  endDate: optDate,
});
