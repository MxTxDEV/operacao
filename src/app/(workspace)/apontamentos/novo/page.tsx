import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { formOptions } from "@/modules/field/service";
import { todayInZone } from "@/lib/dates";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { FieldEntryForm } from "@/components/field/field-entry-form";

export const metadata: Metadata = { title: "Novo apontamento" };

export default async function Page() {
  const ctx = await requirePageContext("entries.create");
  const opts = await formOptions(ctx);
  return (
    <>
      <PageHeader title="Novo apontamento" description="Registre o serviço executado em campo." />
      {opts.jobSites.length === 0 ? (
        <EmptyState title="Você não está alocado em nenhuma obra ativa" description="Peça ao administrador para incluir você na equipe da obra." />
      ) : (
        <FieldEntryForm storageKey={`${ctx.userId}:${ctx.orgId}`} today={todayInZone(ctx.timezone)} jobSites={opts.jobSites} items={opts.items} equipment={opts.equipment} />
      )}
    </>
  );
}
