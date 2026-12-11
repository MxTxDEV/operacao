// Métricas básicas em memória do processo (formato texto Prometheus em /api/metrics).
// Contadores reiniciam com o processo; para histórico use o coletor da plataforma.
const counters = new Map<string, number>();

export function inc(name: string, labels: Record<string, string> = {}, by = 1) {
  const key = name + JSON.stringify(Object.entries(labels).sort());
  counters.set(key, (counters.get(key) ?? 0) + by);
}

export function renderMetrics(): string {
  const lines: string[] = [];
  for (const [key, value] of counters) {
    const idx = key.indexOf("[");
    const name = key.slice(0, idx);
    const labels = JSON.parse(key.slice(idx)) as [string, string][];
    const l = labels.length ? `{${labels.map(([k, v]) => `${k}="${v.replace(/"/g, "")}"`).join(",")}}` : "";
    lines.push(`campo_${name}${l} ${value}`);
  }
  lines.push(`campo_process_uptime_seconds ${Math.round(process.uptime())}`);
  return lines.join("\n") + "\n";
}
