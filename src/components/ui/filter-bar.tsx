import type { ReactNode } from "react";
import Link from "next/link";
import { buttonClass } from "./button";

/** Filtros via GET: ficam preservados na URL (compartilháveis e com voltar do navegador). */
export function FilterBar({ action, children, clearHref }: { action: string; children: ReactNode; clearHref: string }) {
  return (
    <form method="get" action={action} className="mb-4 grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" role="search">
      {children}
      <div className="flex gap-2">
        <button type="submit" className={buttonClass("secondary")}>
          Filtrar
        </button>
        <Link href={clearHref} className={buttonClass("ghost")}>
          Limpar
        </Link>
      </div>
    </form>
  );
}
