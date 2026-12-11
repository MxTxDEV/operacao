export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">Carregando…</span>
      <div className="h-8 w-48 animate-pulse rounded bg-gray-300" />
      <div className="h-24 animate-pulse rounded bg-gray-200" />
      <div className="h-24 animate-pulse rounded bg-gray-200" />
    </div>
  );
}
