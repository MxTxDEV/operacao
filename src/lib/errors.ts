export type FieldErrors = Record<string, string[]>;

export type ErrorCode = "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "UNAUTHENTICATED" | "CONFLICT" | "RATE_LIMITED";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what = "Registro") => new AppError("NOT_FOUND", `${what} não encontrado.`);
export const forbidden = (msg = "Você não tem permissão para esta ação.") => new AppError("FORBIDDEN", msg);
export const conflict = (msg: string) => new AppError("CONFLICT", msg);
export const invalid = (msg: string, fieldErrors?: FieldErrors) => new AppError("VALIDATION", msg, fieldErrors);

export function isUniqueViolation(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const anyE = e as { code?: string; message?: string; cause?: unknown; meta?: { driverAdapterError?: { cause?: { kind?: string; originalCode?: string } } } };
  if (anyE.code === "P2002") return true;
  const cause = anyE.meta?.driverAdapterError?.cause;
  if (cause?.kind === "UniqueConstraintViolation" || cause?.originalCode === "23505") return true;
  return typeof anyE.message === "string" && /23505|unique constraint/i.test(anyE.message);
}

export function isExclusionViolation(e: unknown): boolean {
  const m = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";
  return /23P01|rate_version_no_overlap|exclusion constraint/i.test(m);
}

/** Resultado serializável para server actions. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; code: ErrorCode | "INTERNAL"; message: string; fieldErrors?: FieldErrors };
