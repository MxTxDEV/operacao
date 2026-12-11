import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/modules/identity/context";
import { first } from "@/lib/utils";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await getSession()) redirect("/painel");
  const sp = await searchParams;
  return (
    <>
      <h1 className="mb-4 text-xl font-bold">Entrar</h1>
      {first(sp.saiu) && <p className="mb-3 rounded bg-green-50 p-2 text-sm text-green-900" role="status">Você saiu da conta.</p>}
      <LoginForm next={first(sp.next) ?? ""} />
      <p className="mt-4 text-xs text-muted">Acesso somente por convite. Peça ao administrador da sua empresa.</p>
    </>
  );
}
