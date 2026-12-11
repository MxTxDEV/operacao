import type { Metadata } from "next";
import { requirePageContext } from "@/modules/identity/context";
import { db } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui/card";
import { OrgForm } from "@/components/forms/member-forms";
import { updateOrgAction } from "../actions";

export const metadata: Metadata = { title: "Empresa" };

export default async function Page() {
  const ctx = await requirePageContext("org.manage");
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  return (
    <>
      <PageHeader title="Empresa" description="Marca usada nos boletins, fuso das datas operacionais e prazo de envio." />
      <Card>
        <OrgForm action={updateOrgAction} org={org} />
      </Card>
    </>
  );
}
