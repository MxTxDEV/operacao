import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export { Prisma } from "@/generated/prisma/client";
export type { PrismaClient } from "@/generated/prisma/client";

type Db = InstanceType<typeof PrismaClient>;

const globalForDb = globalThis as unknown as { __db?: Db };

function createClient(): Db {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL não configurada");
  const adapter = new PrismaPg({ connectionString, max: Number(process.env.DB_POOL_MAX ?? 10) });
  return new PrismaClient({ adapter });
}

let client: Db | undefined;
function getClient(): Db {
  if (!client) {
    client = globalForDb.__db ?? createClient();
    if (process.env.NODE_ENV !== "production") globalForDb.__db = client;
  }
  return client;
}

/**
 * Cliente criado sob demanda: importar este módulo não exige DATABASE_URL
 * (o build da imagem não recebe segredos). A validação ocorre no primeiro uso e no boot (instrumentation).
 */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const c = getClient();
    const value = Reflect.get(c, prop, c);
    return typeof value === "function" ? value.bind(c) : value;
  },
});

/** Cliente de transação interativa. */
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;
