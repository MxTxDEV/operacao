import Link from "next/link";
import type { ReactNode } from "react";
import { brand } from "@/lib/brand";
import { ROLE_LABEL } from "@/modules/identity/permissions";
import type { Ctx } from "@/modules/identity/context";
import { signOutAction } from "@/app/actions/session";
import { navFor } from "./nav";
import { NavLinks, MobileNav } from "./nav-links";
import { OrgSwitcher } from "./org-switcher";

export function AppShell({ ctx, orgs, children }: { ctx: Ctx; orgs: { id: string; name: string }[]; children: ReactNode }) {
  const items = navFor(ctx.role);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        Pular para o conteúdo
      </a>
      <aside className="hidden border-r border-gray-800 bg-gray-900 text-gray-100 md:flex md:flex-col" aria-label="Navegação principal">
        <div className="border-b border-gray-700 p-4">
          <p className="text-lg font-extrabold tracking-tight">
            <span style={{ color: ctx.brandColor }} aria-hidden="true">■ </span>
            {brand.productName}
          </p>
        </div>
        <NavLinks items={items} />
        <div className="mt-auto space-y-2 border-t border-gray-700 p-4 text-sm">
          <p className="font-semibold">{ctx.userName}</p>
          <p className="text-gray-400">{ROLE_LABEL[ctx.role]}</p>
          <form action={signOutAction}>
            <button type="submit" className="min-h-11 w-full rounded border border-gray-600 px-3 text-left hover:bg-gray-800">
              Sair
            </button>
          </form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-white px-4 py-2" style={{ borderTop: `4px solid ${ctx.brandColor}` }}>
          <Link href="/painel" className="font-extrabold md:hidden">
            {brand.shortName}
          </Link>
          <OrgSwitcher current={{ id: ctx.orgId, name: ctx.orgName }} orgs={orgs} />
          <form action={signOutAction} className="md:hidden">
            <button type="submit" className="min-h-11 rounded px-3 text-sm font-semibold hover:bg-gray-100">
              Sair
            </button>
          </form>
          <span className="hidden text-sm text-muted md:block">
            {ctx.userName} · {ROLE_LABEL[ctx.role]}
          </span>
        </header>
        <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 md:pb-10">
          {children}
        </main>
        <MobileNav items={items.filter((i) => i.mobile)} />
      </div>
    </div>
  );
}
