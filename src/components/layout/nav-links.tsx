"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav";

function active(path: string, href: string) {
  if (href === "/painel") return path === "/painel";
  if (href === "/apontamentos") return path === "/apontamentos" || (path.startsWith("/apontamentos/") && !path.startsWith("/apontamentos/novo"));
  return path === href || path.startsWith(href + "/");
}

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1 p-2">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active(path, i.href) ? "page" : undefined}
          className={cn("flex min-h-11 items-center gap-3 rounded px-3 text-sm font-medium hover:bg-gray-800", active(path, i.href) && "bg-gray-700 text-white")}
        >
          <span aria-hidden="true" className="w-4 text-center">
            {i.icon}
          </span>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** Barra inferior ao alcance do polegar (celular). */
export function MobileNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Navegação rápida" className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-gray-700 bg-gray-900 pb-[env(safe-area-inset-bottom)] md:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active(path, i.href) ? "page" : undefined}
          className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-gray-200", active(path, i.href) && "bg-gray-700 text-white")}
        >
          <span aria-hidden="true" className="text-lg leading-none">
            {i.icon}
          </span>
          <span className="truncate">{i.label}</span>
        </Link>
      ))}
    </nav>
  );
}
