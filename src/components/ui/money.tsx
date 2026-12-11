import { formatBRL } from "@/lib/money";

/** Exibe valor em BRL. Só renderize para perfis autorizados (checado no servidor por quem chama). */
export function Money({ cents, className }: { cents: bigint | number | string; className?: string }) {
  return <span className={className ? `tabular-nums ${className}` : "tabular-nums"}>{formatBRL(cents)}</span>;
}
