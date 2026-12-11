import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXPECTED_MIGRATIONS } from "@/lib/migrations";

describe("migrations", () => {
  it("a lista usada no readiness acompanha a pasta prisma/migrations", () => {
    const dirs = readdirSync(path.resolve(__dirname, "../../prisma/migrations"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect([...EXPECTED_MIGRATIONS]).toEqual(dirs);
  });
});
