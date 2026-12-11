import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { isProductionLike } from "@/lib/env";

const trusted = (process.env.TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Autenticação por e-mail e senha via Better Auth.
 * Cadastro público desativado: contas são criadas apenas por convite (modules/identity/members.ts).
 */
function createAuth() {
  return betterAuth({
    appName: "Campo & Medição",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: prismaAdapter(db, { provider: "postgresql" }),
    trustedOrigins: trusted.length ? trusted : undefined,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 dias
      updateAge: 60 * 60 * 24, // renova a cada 24h de uso
    },
    rateLimit: {
      enabled: process.env.APP_ENV !== "test",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
      },
    },
    advanced: {
      useSecureCookies: isProductionLike(),
      cookiePrefix: "cm",
    },
    // Logs próprios em JSON (lib/logger); o Better Auth só registra erros, sem e-mails ou tokens.
    logger: { level: "error" },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/** Instância criada no primeiro uso (o build não recebe DATABASE_URL nem segredos). */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

export type AuthSession = Auth["$Infer"]["Session"];
