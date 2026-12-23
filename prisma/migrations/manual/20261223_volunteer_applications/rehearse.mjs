/**
 * Rehearses migration.sql and rollback.sql beside this file, in memory.
 *
 *     node prisma/migrations/manual/20261223_volunteer_applications/rehearse.mjs
 *
 * pglite is PostgreSQL 17 compiled to WASM: no server, no port and no .env, so it cannot reach
 * production. Run it by hand after any edit to either file or to the VolunteerApplication model. The
 * migrated table is compared, names included, with the one Prisma makes from prisma/schema.prisma.
 *
 * ceiling: that is the schema in this tree, so a later change to the model fails this file. Rehearse
 * from the #263 commit then.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..", "..", "..");
const require = createRequire(join(REPO, "package.json"));
const { PGlite } = require("@electric-sql/pglite");

const MIGRATION = readFileSync(join(HERE, "migration.sql"), "utf8");
const ROLLBACK = readFileSync(join(HERE, "rollback.sql"), "utf8");
const PRISMA_DDL = execFileSync(
  process.execPath,
  [
    require.resolve("prisma/build/index.js"),
    ...["migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
  ],
  // The URL is never contacted. Without it prisma.config.ts takes the one in .env.local.
  { cwd: REPO, env: { ...process.env, DATABASE_URL: "postgresql://nobody@127.0.0.1:1/nothing" }, stdio: ["ignore", "pipe", "pipe"] }
)
  .toString()
  // prisma.config.ts loads dotenv, which prints its banner to stdout.
  .split("\n")
  .filter((line) => !line.startsWith("◇") && !line.startsWith("Loaded Prisma config"))
  .join("\n");

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed += 1;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` -- ${detail}`}`);
};

/** Every column, index and constraint of the table, names included. */
const describe = async (db) =>
  JSON.stringify(
    (
      await db.query(`
        SELECT 'column ' || column_name || ' ' || udt_name || ' ' || is_nullable || ' '
               || coalesce(datetime_precision::text, '') || ' ' || coalesce(column_default, '') AS fact
          FROM information_schema.columns WHERE table_name = 'volunteer_applications'
        UNION ALL SELECT 'index ' || indexdef FROM pg_indexes WHERE tablename = 'volunteer_applications'
        UNION ALL SELECT 'constraint ' || conname || ' ' || pg_get_constraintdef(oid)
          FROM pg_constraint WHERE conrelid = to_regclass('public.volunteer_applications')
        ORDER BY 1`)
    ).rows.map((row) => row.fact)
  );

const expected = new PGlite();
await expected.exec(PRISMA_DDL);
const db = new PGlite();

await db.exec(MIGRATION);
check("the table is the one Prisma expects", (await describe(db)) === (await describe(expected)), await describe(db));
await db.exec(`INSERT INTO "volunteer_applications" ("id","name","email","phone","helpTypes","availableDays","consentedAt")
  VALUES ('v1','Probe','probe@example.test','012-345 6789','{shifts}','{sat,sun}',now())`);
await db.exec(MIGRATION);
check(
  "a second run changes nothing and keeps the row",
  (await describe(db)) === (await describe(expected)) &&
    (await db.query(`SELECT 1 FROM "volunteer_applications"`)).rows.length === 1
);

const refusal = await db.exec(ROLLBACK).then(() => "", (error) => error.message);
check(
  "rollback refuses while an application is stored, and keeps it",
  refusal.includes("still holds applications") &&
    (await db.query(`SELECT 1 FROM "volunteer_applications"`)).rows.length === 1,
  refusal || "it ran"
);
await db.exec(`DELETE FROM "volunteer_applications"`);
await db.exec(ROLLBACK);
check("rollback removes an empty table", (await describe(db)) === "[]");
await db.exec(ROLLBACK);
check("a second rollback is a no-op", (await describe(db)) === "[]");
await db.exec(MIGRATION);
check("the migration applies again after a rollback", (await describe(db)) === (await describe(expected)));

await Promise.all([db.close(), expected.close()]);
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
