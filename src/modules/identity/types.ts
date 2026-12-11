import type { Role } from "@/generated/prisma/enums";

/** Contexto mínimo exigido pelos serviços de aplicação (independente do Next). */
export type ServiceCtx = {
  userId: string;
  orgId: string;
  role: Role;
  membershipId: string;
  timezone: string;
  requestId?: string;
};
