import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/modules/identity/auth";

// Handler resolvido por requisição: a instância de auth só é criada em tempo de execução.
export const GET = (req: Request) => toNextJsHandler(getAuth()).GET(req);
export const POST = (req: Request) => toNextJsHandler(getAuth()).POST(req);
