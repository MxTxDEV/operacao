import { cn } from "@/lib/utils";

// Status nunca depende só de cor: sempre há texto e um símbolo.
const MAP: Record<string, { label: string; cls: string; icon: string }> = {
  DRAFT: { label: "Rascunho", cls: "bg-gray-100 text-gray-800 border-gray-400", icon: "○" },
  SUBMITTED: { label: "Enviado", cls: "bg-blue-50 text-blue-900 border-blue-400", icon: "↑" },
  APPROVED: { label: "Aprovado", cls: "bg-green-50 text-green-900 border-green-500", icon: "✓" },
  RETURNED: { label: "Devolvido", cls: "bg-amber-50 text-amber-900 border-amber-500", icon: "↩" },
  CANCELLED: { label: "Cancelado", cls: "bg-gray-200 text-gray-700 border-gray-400 line-through", icon: "×" },
  CLOSED: { label: "Fechada", cls: "bg-blue-50 text-blue-900 border-blue-400", icon: "■" },
  PUBLISHED: { label: "Publicada", cls: "bg-indigo-50 text-indigo-900 border-indigo-400", icon: "◆" },
  SUPERSEDED: { label: "Substituída", cls: "bg-gray-200 text-gray-700 border-gray-400", icon: "⤳" },
  PENDING: { label: "Aceite pendente", cls: "bg-amber-50 text-amber-900 border-amber-500", icon: "…" },
  ACCEPTED: { label: "Aceita", cls: "bg-green-50 text-green-900 border-green-500", icon: "✓" },
  REJECTED: { label: "Rejeitada", cls: "bg-red-50 text-red-900 border-red-500", icon: "✕" },
  NOT_EXPORTED: { label: "Não exportada", cls: "bg-gray-100 text-gray-800 border-gray-400", icon: "○" },
  EXPORTED: { label: "Exportada", cls: "bg-green-50 text-green-900 border-green-500", icon: "⇥" },
  ACTIVE: { label: "Ativo", cls: "bg-green-50 text-green-900 border-green-500", icon: "●" },
  MAINTENANCE: { label: "Manutenção", cls: "bg-amber-50 text-amber-900 border-amber-500", icon: "⚠" },
  INACTIVE: { label: "Inativo", cls: "bg-gray-200 text-gray-700 border-gray-400", icon: "○" },
  SUSPENDED: { label: "Suspenso", cls: "bg-amber-50 text-amber-900 border-amber-500", icon: "‖" },
  REMOVED: { label: "Removido", cls: "bg-gray-200 text-gray-700 border-gray-400", icon: "×" },
};

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const s = MAP[status] ?? { label: status, cls: "bg-gray-100 text-gray-800 border-gray-400", icon: "•" };
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-semibold", s.cls, className)}>
      <span aria-hidden="true">{s.icon}</span>
      {label ?? s.label}
    </span>
  );
}

export function FlagBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-amber-500 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-950">
      <span aria-hidden="true">⚠</span>
      {label}
    </span>
  );
}
