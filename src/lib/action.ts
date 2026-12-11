import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AppError, type ActionResult } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { inc } from "@/lib/metrics";

/** Executa uma server action convertendo erros de domínio em resultado serializável. */
export async function runAction<T>(fn: () => Promise<T>, successMessage?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message: successMessage };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) {
      return { ok: false, code: e.code, message: e.message, fieldErrors: e.fieldErrors };
    }
    inc("action_errors_total");
    logger.error("action.failed", { err: e as Error });
    return { ok: false, code: "INTERNAL", message: "Erro inesperado. Tente novamente; se persistir, avise o suporte." };
  }
}

export function formToObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  return out;
}
