import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMemberships, getSession } from "@/modules/identity/context";
import { ROLE_LABEL } from "@/modules/identity/permissions";
import { signOutAction, switchOrgAction } from "@/app/actions/session";
import { brand } from "@/lib/brand";

export const metadata: Metadata = { title: "Selecionar empresa" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const memberships = await getMemberships(session.user.id);
  return (
    <main className="mx-auto max-w-md p-4 pt-12">
      <p className="mb-6 text-xl font-extrabold">{brand.productName}</p>
      <h1 className="text-2xl font-bold">Selecione a empresa</h1>
      {memberships.length === 0 ? (
        <p className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm">Sua conta não tem acesso ativo a nenhuma empresa. Fale com o administrador.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {memberships.map((m) => (
            <li key={m.id}>
              <form action={switchOrgAction}>
                <input type="hidden" name="orgId" value={m.orgId} />
                <button type="submit" className="flex min-h-14 w-full items-center justify-between rounded-lg border border-line bg-white px-4 text-left hover:border-accent">
                  <span className="font-semibold">{m.org.name}</span>
                  <span className="text-sm text-muted">{ROLE_LABEL[m.role]}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <form action={signOutAction} className="mt-6">
        <button type="submit" className="min-h-11 font-semibold text-accent underline">
          Sair
        </button>
      </form>
    </main>
  );
}
