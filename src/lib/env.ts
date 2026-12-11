import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET deve ter ao menos 32 caracteres"),
  BETTER_AUTH_URL: z.string().url(),
  APP_ENV: z.enum(["development", "test", "demo", "staging", "production"]).default("development"),
  STORAGE_DRIVER: z.enum(["local", "s3", "vercel-blob"]).default("local"),
  STORAGE_DIR: z.string().default("./.data/uploads"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),
  METRICS_TOKEN: z.string().optional(),
  TRUSTED_ORIGINS: z.string().optional(),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  UPLOAD_MAX_PER_ENTRY: z.coerce.number().int().positive().default(10),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Configuração de ambiente inválida: ${issues}`);
    }
    if (parsed.data.STORAGE_DRIVER === "s3" && !parsed.data.S3_BUCKET) {
      throw new Error("Configuração de ambiente inválida: S3_BUCKET é obrigatório com STORAGE_DRIVER=s3");
    }
    if (parsed.data.STORAGE_DRIVER === "vercel-blob" && !process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
      throw new Error("Configuração de ambiente inválida: conecte um Vercel Blob (BLOB_READ_WRITE_TOKEN) com STORAGE_DRIVER=vercel-blob");
    }
    cached = parsed.data;
  }
  return cached;
}

export function isProductionLike(): boolean {
  const e = process.env.APP_ENV;
  return e === "production" || e === "staging";
}

/** Cookies `Secure` em staging/produção e sempre que a URL pública for HTTPS (ex.: demo na Vercel). */
export function secureCookies(): boolean {
  return isProductionLike() || (process.env.BETTER_AUTH_URL ?? "").startsWith("https://");
}
