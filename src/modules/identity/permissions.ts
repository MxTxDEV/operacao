import type { Role } from "@/generated/prisma/enums";

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Administrador",
  MANAGER: "Gestor de operação",
  OPERATOR: "Operador",
  FINANCE: "Financeiro",
  CLIENT: "Cliente (leitor)",
};

/**
 * Matriz de permissões. Toda checagem de autorização passa por aqui (servidor).
 * Esconder botões na UI é apenas conveniência.
 */
const MATRIX = {
  "org.manage": ["ADMIN"],
  "members.manage": ["ADMIN"],
  "audit.view": ["ADMIN"],
  "catalog.manage": ["ADMIN"],
  "catalog.view": ["ADMIN", "MANAGER", "FINANCE"],
  "entries.create": ["OPERATOR"],
  "entries.view": ["ADMIN", "MANAGER", "OPERATOR", "FINANCE"],
  "entries.review": ["MANAGER"],
  "entries.cancel": ["MANAGER", "OPERATOR"],
  "measurements.manage": ["FINANCE"],
  "measurements.view": ["ADMIN", "FINANCE", "CLIENT"],
  "finance.view": ["ADMIN", "FINANCE", "CLIENT"],
  "reports.operational": ["ADMIN", "MANAGER", "FINANCE"],
  "reports.financial": ["ADMIN", "FINANCE"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof MATRIX;

export function can(role: Role, permission: Permission): boolean {
  return (MATRIX[permission] as readonly Role[]).includes(role);
}

/** Papéis cujo escopo de apontamentos é limitado às obras alocadas. */
export function isSiteScoped(role: Role): boolean {
  return role === "OPERATOR" || role === "MANAGER";
}
