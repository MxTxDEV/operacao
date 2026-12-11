import type { DbOrTx } from "@/lib/db";
import type { ServiceCtx } from "@/modules/identity/types";
import type { Prisma } from "@/generated/prisma/client";

export type AuditInput = {
  action: string;
  entityType: string;
  entityId?: string | null;
  data?: Prisma.InputJsonValue;
};

/** Registra evento de auditoria. Chame dentro da MESMA transação da escrita auditada. */
export async function audit(tx: DbOrTx, ctx: Pick<ServiceCtx, "orgId" | "userId" | "requestId"> | null, input: AuditInput) {
  await tx.auditEvent.create({
    data: {
      orgId: ctx?.orgId ?? null,
      actorUserId: ctx?.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      data: input.data,
      requestId: ctx?.requestId ?? null,
    },
  });
}

export const ACTION_LABEL: Record<string, string> = {
  "member.invited": "Convite enviado",
  "member.invite_revoked": "Convite revogado",
  "member.joined": "Membro entrou",
  "member.role_changed": "Papel alterado",
  "member.removed": "Acesso removido",
  "org.updated": "Empresa atualizada",
  "customer.created": "Cliente criado",
  "customer.updated": "Cliente atualizado",
  "contract.created": "Contrato criado",
  "contract.updated": "Contrato atualizado",
  "contract_item.created": "Item de contrato criado",
  "contract_item.updated": "Item de contrato atualizado",
  "rate.created": "Tarifa criada",
  "jobsite.created": "Obra criada",
  "jobsite.updated": "Obra atualizada",
  "equipment.created": "Equipamento criado",
  "equipment.updated": "Equipamento atualizado",
  "assignment.created": "Alocação criada",
  "assignment.ended": "Alocação encerrada",
  "entry.created": "Apontamento criado",
  "entry.updated": "Rascunho atualizado",
  "entry.submitted": "Apontamento enviado",
  "entry.approved": "Apontamento aprovado",
  "entry.returned": "Apontamento devolvido",
  "entry.reopened": "Apontamento reaberto",
  "entry.cancelled": "Apontamento cancelado",
  "entry.revision_started": "Correção iniciada",
  "attachment.uploaded": "Foto anexada",
  "attachment.removed": "Foto removida",
  "attachment.downloaded_admin": "Arquivo acessado (admin)",
  "measurement.created": "Medição criada",
  "measurement.exclusion_added": "Lançamento excluído da medição",
  "measurement.exclusion_removed": "Exclusão desfeita",
  "measurement.closed": "Medição fechada",
  "measurement.published": "Medição publicada",
  "measurement.cancelled": "Medição cancelada",
  "measurement.revision_created": "Retificação iniciada",
  "measurement.superseded": "Medição substituída por retificação",
  "measurement.acceptance_recorded": "Aceite registrado",
  "measurement.exported": "Exportada para faturamento",
  "measurement.pdf_downloaded": "PDF baixado",
  "measurement.csv_downloaded": "CSV baixado",
  "measurement.draft_deleted": "Rascunho de medição descartado",
};
