export const dynamic = "force-dynamic";

/** Liveness: o processo responde. Não toca no banco. */
export function GET() {
  return Response.json({ status: "ok" });
}
