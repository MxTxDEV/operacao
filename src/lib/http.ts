import "server-only";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const STATUS: Record<string, number> = {
  VALIDATION: 422,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  UNAUTHENTICATED: 401,
  CONFLICT: 409,
  RATE_LIMITED: 429,
};

export function errorResponse(e: unknown, requestId?: string): Response {
  if (e instanceof AppError) {
    return Response.json({ error: e.message, code: e.code, fieldErrors: e.fieldErrors }, { status: STATUS[e.code] ?? 400 });
  }
  logger.error("route.failed", { err: e as Error, requestId });
  return Response.json({ error: "Erro inesperado", code: "INTERNAL" }, { status: 500 });
}

/** Proteção CSRF para rotas que mudam estado: Origin (ou Referer) precisa ser a própria aplicação. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin") ?? (req.headers.get("referer") ? new URL(req.headers.get("referer")!).origin : null);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) {
    throw new AppError("FORBIDDEN", "Origem da requisição não permitida.");
  }
}
