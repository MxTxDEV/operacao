import { defineConfig } from "vitest/config";
import path from "node:path";

const alias = {
  "@": path.resolve(__dirname, "src"),
  "server-only": path.resolve(__dirname, "tests/support/server-only-stub.ts"),
};

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://campo:campo@localhost:5432/campo_test";

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/support/global-setup.ts"],
          pool: "forks",
          poolOptions: { forks: { singleFork: true } },
          testTimeout: 30_000,
          hookTimeout: 60_000,
          env: {
            DATABASE_URL: TEST_DB,
            APP_ENV: "test",
            BETTER_AUTH_SECRET: "test-secret-0123456789abcdef0123456789",
            BETTER_AUTH_URL: "http://localhost:3000",
            STORAGE_DRIVER: "local",
            STORAGE_DIR: path.resolve(__dirname, ".data/test-uploads"),
            LOG_LEVEL: "error",
          },
        },
      },
    ],
  },
});
