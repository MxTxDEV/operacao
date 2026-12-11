// Lista de migrations que este build espera encontrar aplicadas.
// O teste tests/unit/migrations.test.ts garante que ela acompanha prisma/migrations.
export const EXPECTED_MIGRATIONS = ["20261211002851_init", "20261211003000_integrity"] as const;
