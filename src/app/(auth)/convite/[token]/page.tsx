import type { Metadata } from "next";
import Link from "next/link";
import { lookupInvite } from "@/modules/identity/members";
import { getSession } from "@/modules/identity/context";
import { ROLE_LABEL } from "@/modules/identity/permissions";
import { AcceptNewForm, AcceptExistingForm } from "./accept-forms";

export const metadata: Metadata = { title: "Convite" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const look = await lookupInvite(token);
  if (look.state !== "valid" || !look.invite) {
    const msg = { expired: "Este convite expirou.", used: "Este convite já foi utilizado.", revoked: "Este convite foi revogado.", invalid: "Convite inválido." }[look.state as "expired"] ?? "Convite inválido.";
    return (
      <>
        <h1 className="text-xl font-bold">Convite indisponível</h1>
        <p className="mt-2 text-sm text-muted">{msg} Peça um novo convite ao administrador.</p>
        <Link href="/entrar" className="mt-4 inline-block font-semibold text-accent underline">
          Ir para o login
        </Link>
      </>
    );
  }
  const session = await getSession();
  return (
    <>
      <h1 className="text-xl font-bold">Convite para {look.orgName}</h1>
      <p className="mt-1 text-sm text-muted">
        Papel: <strong>{ROLE_LABEL[look.invite.role]}</strong> · {look.invite.email}
      </p>
      <div className="mt-4">
        {look.userExists ? (
          session && session.user.email === look.invite.email ? (
            <AcceptExistingForm token={token} />
          ) : (
            <p className="text-sm">
              Você já tem conta. <Link className="font-semibold text-accent underline" href={`/entrar?next=/convite/${token}`}>Entre com {look.invite.email}</Link> para aceitar.
            </p>
          )
        ) : (
          <AcceptNewForm token={token} />
        )}
      </div>
    </>
  );
}
