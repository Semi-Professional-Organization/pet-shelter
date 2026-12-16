import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { parse as parseDotenv } from "dotenv";
import { afterAll } from "vitest";
import { AMBIENT_VARIABLES } from "./ambientVariables";

/**
 * Tier-3b environment wiring, registered on the `integration-db` project only.
 *
 * Three jobs, all of which have to happen before anything from `src/lib` loads:
 *
 *  1. Keep the database tier hermetic against the developer's shell and
 *     `.env.local` — scrub `AMBIENT_VARIABLES` except `DATABASE_URL` and
 *     `ALLOW_REMOTE_DB_TESTS`, so local `PGSSLMODE`, `STORAGE_PROVIDER`,
 *     `RESEND_API_KEY`, etc. never leak into `npm run test:db`.
 *  2. If `DATABASE_URL` was not already exported (e.g. direct vitest run
 *     instead of `npm run test:db`), read ONLY `DATABASE_URL` from `.env.local`
 *     or `.env` without importing the rest of the file.
 *  3. Close the pg pool when the run ends.
 */

const PRESERVED_DB_TIER_VARIABLES = new Set<string>([
  "DATABASE_URL",
  "ALLOW_REMOTE_DB_TESTS",
]);

for (const name of AMBIENT_VARIABLES) {
  if (!PRESERVED_DB_TIER_VARIABLES.has(name)) {
    delete process.env[name];
  }
}

if (process.env.DATABASE_URL === undefined) {
  for (const filename of [".env.local", ".env"]) {
    const filePath = resolve(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    const parsed = parseDotenv(readFileSync(filePath));
    if (parsed.DATABASE_URL) {
      process.env.DATABASE_URL = parsed.DATABASE_URL;
      break;
    }
  }
}

/**
 * Closes the Prisma client and the pg pool once the file's tests finish.
 *
 * Vitest keeps a worker alive while any handle is open, so an integration file
 * that touched the database hangs at the end of the run without this. Imported
 * dynamically for the same reason `nextMocks.ts` defers its own imports: a
 * static import here would instantiate the real Prisma client before a test
 * file's own `vi.mock("@/lib/server/prisma")` could register.
 *
 * `disconnectPrisma()` is safe to call twice and safe when no connection was
 * ever made, so this is unconditional.
 */
afterAll(async () => {
  const { disconnectPrisma } = await import("@/lib/server/prisma");
  await disconnectPrisma();
});
