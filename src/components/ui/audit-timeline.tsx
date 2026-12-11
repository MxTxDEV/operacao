export type TimelineItem = { id: string; when: string; title: string; who?: string; detail?: string | null };

export function AuditTimeline({ items, label = "Histórico" }: { items: TimelineItem[]; label?: string }) {
  if (items.length === 0) return <p className="text-sm text-muted">Sem eventos.</p>;
  return (
    <ol aria-label={label} className="relative space-y-3 border-l-2 border-gray-300 pl-4">
      {items.map((i) => (
        <li key={i.id} className="relative">
          <span aria-hidden="true" className="absolute -left-[1.4rem] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-gray-600" />
          <p className="text-sm font-semibold">{i.title}</p>
          <p className="text-xs text-muted">
            {i.when}
            {i.who ? ` · ${i.who}` : ""}
          </p>
          {i.detail && <p className="mt-1 whitespace-pre-wrap text-sm">{i.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
