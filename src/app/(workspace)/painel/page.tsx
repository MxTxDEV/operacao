import type { Metadata } from "next";
import Link from "next/link";
import { requirePageContext } from "@/modules/identity/context";
import { dashboardCounts, financialDashboard } from "@/modules/reports/service";
import { listEntries } from "@/modules/field/service";
import { listMeasurements } from "@/modules/measurements/service";
import { visibleJobSiteIds } from "@/modules/identity/scope";
import { db } from "@/lib/db";
import { formatDateBR, todayInZone, toDateString } from "@/lib/dates";
import { first } from "@/lib/utils";
import { Alert, Card, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Money } from "@/components/ui/money";
import { EntryQuantity } from "@/components/field/entry-quantity";

export const metadata: Metadata = { title: "Início" };

export default async function Painel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const denied = first(sp.negado) ? <Alert tone="warn">Você não tem permissão para acessar aquela tela.</Alert> : null;

  if (ctx.role === "OPERATOR") {
    const [counts, recent, siteIds] = await Promise.all([
      dashboardCounts(ctx),
      listEntries(ctx, {}, { skip: 0, take: 8 }),
      visibleJobSiteIds(db, ctx, todayInZone(ctx.timezone)),
    ]);
    const sites = await db.jobSite.findMany({ where: { orgId: ctx.orgId, id: { in: siteIds ?? [] }, active: true }, select: { id: true, name: true, code: true, city: true } });
    return (
      <div className="space-y-5">
        {denied}
        <PageHeader title={`Olá, ${ctx.userName.split(" ")[0]}`} description={`${ctx.orgName} · hoje ${formatDateBR(todayInZone(ctx.timezone))}`} />
        <Link href="/apontamentos/novo" className={buttonClass("primary", "lg", "w-full text-lg sm:w-auto")}>
          + Novo apontamento
        </Link>
        {(counts.RETURNED ?? 0) > 0 && (
          <Alert tone="warn" title={`${counts.RETURNED} apontamento(s) devolvido(s) para correção`}>
            <Link href="/apontamentos?status=RETURNED" className="font-semibold underline">
              Ver devoluções
            </Link>
          </Alert>
        )}
        <section aria-labelledby="obras">
          <h2 id="obras" className="mb-2 text-lg font-bold">
            Obras autorizadas
          </h2>
          {sites.length === 0 ? (
            <EmptyState title="Você não está alocado em nenhuma obra" description="Peça ao administrador para incluir você na equipe da obra." />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {sites.map((s) => (
                <li key={s.id} className="rounded-lg border border-line bg-white p-3">
                  <p className="font-semibold">{s.name}</p>
                  <p className="text-sm text-muted">
                    {s.code}
                    {s.city ? ` · ${s.city}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="ultimos">
          <h2 id="ultimos" className="mb-2 text-lg font-bold">
            Últimos lançamentos
          </h2>
          {recent.rows.length === 0 ? (
            <EmptyState title="Nenhum apontamento ainda" />
          ) : (
            <ul className="space-y-2">
              {recent.rows.map((e) => (
                <li key={e.id}>
                  <Link href={`/apontamentos/${e.id}`} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-white p-3 hover:border-accent">
                    <span className="min-w-0">
                      <span className="block font-semibold">{e.contractItem.code} · {e.jobSite.name}</span>
                      <span className="block text-sm text-muted">
                        {formatDateBR(toDateString(e.workDate))} · <EntryQuantity unit={e.contractItem.unit} minutes={e.billableMinutes} quantity={e.quantity?.toString() ?? null} />
                      </span>
                    </span>
                    <StatusBadge status={e.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  if (ctx.role === "CLIENT") {
    const ms = await listMeasurements(ctx, {}, { skip: 0, take: 10 });
    return (
      <div className="space-y-5">
        {denied}
        <PageHeader title="Medições publicadas" description={ctx.orgName} />
        {ms.rows.length === 0 ? (
          <EmptyState title="Nenhuma medição publicada para seus contratos" />
        ) : (
          <ul className="space-y-2">
            {ms.rows.map((m) => (
              <li key={m.id}>
                <Link href={`/medicoes/${m.id}`} className="flex justify-between gap-3 rounded-lg border border-line bg-white p-3 hover:border-accent">
                  <span>
                    <span className="block font-semibold">Medição nº {m.number} v{m.version} · {m.contract.code}</span>
                    <span className="block text-sm text-muted">
                      {formatDateBR(toDateString(m.periodStart))} a {formatDateBR(toDateString(m.periodEnd))}
                    </span>
                  </span>
                  <span className="text-right">
                    <Money cents={m.totalCents} className="font-bold" />
                    <br />
                    <StatusBadge status={m.acceptanceStatus} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const counts = await dashboardCounts(ctx);
  const fin = ctx.role === "FINANCE" || ctx.role === "ADMIN" ? await financialDashboard(ctx) : null;
  return (
    <div className="space-y-5">
      {denied}
      <PageHeader title="Painel" description={ctx.orgName} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Aguardando aprovação" value={counts.SUBMITTED ?? 0} />
        <Stat label="Devolvidos" value={counts.RETURNED ?? 0} />
        <Stat label="Aprovados" value={counts.APPROVED ?? 0} />
        <Stat label="Rascunhos" value={counts.DRAFT ?? 0} />
      </div>
      {ctx.role === "MANAGER" && (
        <Link href="/aprovacoes" className={buttonClass("primary", "lg")}>
          Abrir fila de aprovação
        </Link>
      )}
      {fin && (
        <section aria-labelledby="fin" className="space-y-3">
          <h2 id="fin" className="text-lg font-bold">
            Financeiro
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Stat
              label="Aprovado ainda não medido (estimado)"
              value={<Money cents={fin.approvedNotMeasured.cents} />}
              hint={`${fin.approvedNotMeasured.count} lançamento(s)${fin.approvedNotMeasured.unpriced ? ` · ${fin.approvedNotMeasured.unpriced} sem tarifa` : ""}`}
            />
            <Stat label="Medido aguardando aceite" value={<Money cents={fin.awaitingAcceptance.cents} />} hint={`${fin.awaitingAcceptance.count} medição(ões)`} />
            <Stat label="Aceito, não exportado" value={<Money cents={fin.acceptedNotExported.cents} />} hint={`${fin.acceptedNotExported.count} medição(ões)`} />
          </div>
          {ctx.role === "FINANCE" && (
            <Link href="/medicoes/nova" className={buttonClass("primary")}>
              Nova medição
            </Link>
          )}
        </section>
      )}
      {ctx.role === "ADMIN" && (
        <Card>
          <h2 className="font-bold">Configuração</h2>
          <ul className="mt-2 list-inside list-disc text-sm">
            <li>
              <Link className="underline" href="/configuracoes/membros">Convidar membros e definir papéis</Link>
            </li>
            <li>
              <Link className="underline" href="/cadastros/contratos">Contratos, itens e tarifas</Link>
            </li>
            <li>
              <Link className="underline" href="/cadastros/obras">Obras e equipes</Link>
            </li>
          </ul>
        </Card>
      )}
    </div>
  );
}
