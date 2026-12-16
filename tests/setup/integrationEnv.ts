import { afterAll } from "vitest";
import { AMBIENT_VARIABLES } from "./ambientVariables";

/**
 * Keep the database target set by npm or CI, and the optional explicit opt-in
 * used by direct Vitest invocations against a disposable remote database.
 * Ignore dotenv files and clear other inherited app and PostgreSQL settings
 * before Prisma or any code under test loads.
 */
for (const name of AMBIENT_VARIABLES) {
  if (name !== "DATABASE_URL" && name !== "ALLOW_REMOTE_DB_TESTS") {
    delete process.env[name];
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
