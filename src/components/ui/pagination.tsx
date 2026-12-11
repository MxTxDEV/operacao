import Link from "next/link";

export function Pagination({ page, pageSize, total, basePath, params }: { page: number; pageSize: number; total: number; basePath: string; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return <p className="mt-3 text-sm text-muted">{total} registro(s)</p>;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    sp.set("page", String(p));
    return `${basePath}?${sp.toString()}`;
  };
  return (
    <nav aria-label="Paginação" className="mt-4 flex items-center justify-between gap-2 text-sm">
      <span className="text-muted">
        Página {page} de {pages} · {total} registro(s)
      </span>
      <span className="flex gap-2">
        {page > 1 ? (
          <Link className="rounded border border-line bg-white px-3 py-2 font-semibold" href={href(page - 1)} rel="prev">
            ← Anterior
          </Link>
        ) : null}
        {page < pages ? (
          <Link className="rounded border border-line bg-white px-3 py-2 font-semibold" href={href(page + 1)} rel="next">
            Próxima →
          </Link>
        ) : null}
      </span>
    </nav>
  );
}
