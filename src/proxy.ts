import { NextResponse, type NextRequest } from "next/server";

/** Atribui request ID a todas as requisições (propagado para logs e auditoria). */
export function proxy(req: NextRequest) {
  const incoming = req.headers.get("x-request-id");
  const id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  const headers = new Headers(req.headers);
  headers.set("x-request-id", id);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("x-request-id", id);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
