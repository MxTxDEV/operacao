import { db } from "@/lib/db";
import { forbidden } from "@/lib/errors";
import { can } from "@/modules/identity/permissions";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Escopo de leitura de medições.
 * - Financeiro/Admin: todas da empresa.
 * - Cliente leitor: apenas medições PUBLICADAS de contratos explicitamente concedidos.
 */
export async function measurementScopeWhere(ctx: ServiceCtx): Promise<Prisma.MeasurementWhereInput> {
  if (!can(ctx.role, "measurements.view")) throw forbidden();
  if (ctx.role === "CLIENT") {
    const grants = await db.clientContractGrant.findMany({
      where: { orgId: ctx.orgId, membershipId: ctx.membershipId },
      select: { contractId: true },
    });
    return { orgId: ctx.orgId, status: "PUBLISHED", contractId: { in: grants.map((g) => g.contractId) } };
  }
  return { orgId: ctx.orgId };
}
