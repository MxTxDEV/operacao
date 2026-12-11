import { timingSafeEqual } from "node:crypto";
import { renderMetrics } from "@/lib/metrics";

export const dynamic = "force-dynamic";

/** Métricas em texto (Prometheus). Exige METRICS_TOKEN; sem token configurado, desativado. */
export function GET(req: Request) {
  const token = process.env.METRICS_TOKEN;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!token || given.length !== token.length || !timingSafeEqual(Buffer.from(given), Buffer.from(token))) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(renderMetrics(), { headers: { "content-type": "text/plain; version=0.0.4" } });
}
