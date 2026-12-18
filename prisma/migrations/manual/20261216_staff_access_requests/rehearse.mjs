/**
 * Rehearses migration.sql and rollback.sql beside this file.
 *
 *     node prisma/migrations/manual/20261216_staff_access_requests/rehearse.mjs
 *
 * Runs entirely in memory: pglite is PostgreSQL 17 compiled to WASM, so this starts no server,
 * opens no port, reads no .env and cannot reach production. It resolves out of the repo's
 * node_modules as a transitive dependency rather than a declared one.
 *
 * The starting shape is production's "users" as prisma/schema.prisma declared it before #322:
 * the three-value "UserStatus" and the columns the table carried. Only the columns and types
 * this migration touches or depends on are modelled; the rest of the schema is not involved.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..", "..", "..");
const require = createRequire(join(REPO, "package.json"));
const { PGlite } = require("@electric-sql/pglite");

const MIG = readFileSync(join(HERE, "migration.sql"), "utf8");
const ROLL = readFileSync(join(HERE, "rollback.sql"), "utf8");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) {
    pass += 1;
    console.log(`  ok   ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}${detail ? ` -- ${detail}` : ""}`);
  }
};

const BEFORE = `
  CREATE TYPE "public"."Role" AS ENUM ('SUPER_ADMIN','ANIMAL_MANAGER','CONTENT_EDITOR',
    'VOLUNTEER_COORDINATOR','STAFF','ADMIN','COORDINATOR','VOLUNTEER');
  CREATE TYPE "public"."UserStatus" AS ENUM ('ACTIVE','INVITED','SUSPENDED');
  CREATE TABLE "public"."users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL UNIQUE,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "public"."Role" NOT NULL DEFAULT 'STAFF',
    "status" "public"."UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "pinHash" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "invitedBy" TEXT,
    "inviteTokenHash" TEXT,
    "inviteTokenExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
  );
  CREATE INDEX "users_status_idx" ON "public"."users"("status");
  INSERT INTO "public"."users" ("id","email","name","passwordHash","role","status","updatedAt") VALUES
    ('u1','owner@example.test','Owner','h','SUPER_ADMIN','ACTIVE',now()),
    ('u2','invitee@example.test','Invitee','h','STAFF','INVITED',now()),
    ('u3','gone@example.test','Gone','h','STAFF','SUSPENDED',now());
`;

const enumLabels = async (db) =>
  (
    await db.query(
      `SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname = 'UserStatus' ORDER BY e.enumsortorder`
    )
  ).rows.map((r) => r.enumlabel);

const statusCounts = async (db) =>
  Object.fromEntries(
    (
      await db.query(`SELECT status::text AS s, count(*)::int AS n FROM "public"."users" GROUP BY 1`)
    ).rows.map((r) => [r.s, r.n])
  );

async function main() {
  const db = new PGlite();
  await db.exec(BEFORE);
  const before = await statusCounts(db);

  console.log("migration.sql");
  await db.exec(MIG);
  check(
    "UserStatus gains PENDING and REJECTED, in order, after the old three",
    JSON.stringify(await enumLabels(db)) ===
      JSON.stringify(["ACTIVE", "INVITED", "SUSPENDED", "PENDING", "REJECTED"]),
    JSON.stringify(await enumLabels(db))
  );
  const cols = (
    await db.query(
      `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
       WHERE table_schema='public' AND table_name='users'
         AND column_name IN ('accessRequestExpiresAt','accessRequestNote') ORDER BY column_name`
    )
  ).rows;
  check(
    "two nullable columns, no default, of the types Prisma maps",
    cols.length === 2 &&
      cols[0].data_type === "timestamp without time zone" &&
      cols[1].data_type === "text" &&
      cols.every((c) => c.is_nullable === "YES" && c.column_default === null),
    JSON.stringify(cols)
  );
  check(
    "no existing row changed",
    JSON.stringify(await statusCounts(db)) === JSON.stringify(before)
  );

  await db.exec(MIG);
  check("re-running migration.sql is a no-op", (await enumLabels(db)).length === 5);

  // What the #322 code writes, in a later transaction as it would be in production.
  await db.exec(`
    INSERT INTO "public"."users" ("id","email","name","passwordHash","status",
      "accessRequestExpiresAt","accessRequestNote","updatedAt") VALUES
      ('r1','asker@example.test','Asker','h','PENDING', now() + interval '7 days','I foster cats',now()),
      ('r2','declined@example.test','Declined','h','REJECTED', NULL,'hello',now());
  `);
  check("a PENDING and a REJECTED row can be written after COMMIT", (await statusCounts(db)).PENDING === 1);

  let refused = false;
  try {
    await db.exec(`UPDATE "public"."users" SET status = 'APPROVED' WHERE id = 'r1'`);
  } catch {
    refused = true;
  }
  check("a status outside the enum is still refused", refused);

  console.log("rollback.sql");
  await db.exec(ROLL);
  const after = await statusCounts(db);
  check(
    "no PENDING or REJECTED row remains; both became SUSPENDED",
    !after.PENDING && !after.REJECTED && after.SUSPENDED === 3,
    JSON.stringify(after)
  );
  check(
    "ACTIVE and INVITED rows untouched",
    after.ACTIVE === before.ACTIVE && after.INVITED === before.INVITED
  );
  const note = (await db.query(`SELECT "accessRequestNote" FROM "public"."users" WHERE id='r1'`)).rows[0];
  check("the request's note survives rollback", note.accessRequestNote === "I foster cats");

  await db.exec(ROLL);
  check("re-running rollback.sql is a no-op", (await statusCounts(db)).SUSPENDED === 3);

  await db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
