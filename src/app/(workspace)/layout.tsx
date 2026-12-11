import { AppShell } from "@/components/layout/app-shell";
import { getMemberships, requirePageContext } from "@/modules/identity/context";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageContext();
  const memberships = await getMemberships(ctx.userId);
  return (
    <AppShell ctx={ctx} orgs={memberships.map((m) => ({ id: m.orgId, name: m.org.name }))}>
      {children}
    </AppShell>
  );
}
