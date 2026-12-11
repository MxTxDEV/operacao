import { switchOrgAction } from "@/app/actions/session";

/** Troca de empresa: o servidor valida o vínculo antes de gravar o cookie. */
export function OrgSwitcher({ current, orgs }: { current: { id: string; name: string }; orgs: { id: string; name: string }[] }) {
  if (orgs.length <= 1) return <span className="truncate text-sm font-semibold">{current.name}</span>;
  return (
    <form action={switchOrgAction} className="flex items-center gap-2">
      <label htmlFor="org-switch" className="sr-only">
        Empresa
      </label>
      <select id="org-switch" name="orgId" defaultValue={current.id} className="min-h-11 max-w-[10rem] rounded border border-gray-400 bg-white px-2 text-sm font-semibold sm:max-w-xs">
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <button type="submit" className="min-h-11 rounded border border-line px-3 text-sm font-semibold hover:bg-gray-100">
        Trocar
      </button>
    </form>
  );
}
