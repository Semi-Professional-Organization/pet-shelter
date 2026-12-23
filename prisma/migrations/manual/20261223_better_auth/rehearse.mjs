/**
 * Rehearses every SQL file beside this one against the real schemas, in memory.
 *
 *     node prisma/migrations/manual/20261223_better_auth/rehearse.mjs
 *
 * pglite is PostgreSQL 17 compiled to WASM: no server, no port, no .env, no way to reach
 * production. CI builds its database from schema.prisma and never runs these files, and nothing
 * runs this one by itself: run it by hand after any edit to them or to the four models they
 * serve. "Before" and "after" are both Prisma's own DDL
 * (`prisma migrate diff`), and index and constraint NAMES are compared as well as columns: a
 * wrongly named index blocks `npm run db:push`, and a comparison of columns alone passes it.
 *
 * ceiling: "after" is the schema in this tree, so a later migration that changes these four
 * tables (step 5 drops "passwordHash") fails this file. Rehearse from this commit then.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..", "..", "..");
const require = createRequire(join(REPO, "package.json"));
const { PGlite } = require("@electric-sql/pglite");
const prismaCli = require.resolve("prisma/build/index.js");

const read = (f) => readFileSync(join(HERE, f), "utf8").replace(/\r\n/g, "\n");
const [MIGRATION, ROLLBACK, BACKFILL, VERIFY, VERIFY_BACKFILL] = [
  "migration.sql", "rollback.sql", "backfill.sql", "verify.sql", "verify-backfill.sql",
].map(read);

// The schema before this change, pinned so the rehearsal still means something after the merge.
// A shallow clone without the commit can fetch it: `git fetch --depth=1 origin <BASE>`,
// with all 40 characters.
const BASE = "cd513ed879a80b384d06f61891621f0c42661528";
const baseSchema = execFileSync("git", ["show", `${BASE}:prisma/schema.prisma`], { cwd: REPO });

const ddl = (schema) =>
  execFileSync(process.execPath, [prismaCli, "migrate", "diff", "--from-empty", "--to-schema", schema, "--script"], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"],
    // Without this, prisma.config.ts takes the URL in .env.local: production, in the main checkout.
    env: { ...process.env, DATABASE_URL: "postgresql://nobody@127.0.0.1:1/nothing" },
  })
    .toString()
    // prisma.config.ts loads dotenv, which prints its banner to stdout. No database is
    // contacted: --from-empty --to-schema diffs two datamodels.
    .split("\n")
    .filter((line) => !line.startsWith("◇") && !line.startsWith("Loaded Prisma config"))
    .join("\n");
const NEW_DDL = ddl(join(REPO, "prisma", "schema.prisma"));
const scratch = mkdtempSync(join(tmpdir(), "rehearse-better-auth-"));
let OLD_DDL;
try {
  writeFileSync(join(scratch, "schema.prisma"), baseSchema);
  OLD_DDL = ddl(join(scratch, "schema.prisma"));
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` -- ${detail}` : ""}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** What is in one list and not the other, for a failure message and for the controls below. */
const differences = (actual, expected) => [
  ...actual.filter((x) => !expected.includes(x)).map((x) => `unexpected: ${x}`),
  ...expected.filter((x) => !actual.includes(x)).map((x) => `missing: ${x}`),
];
const errorOf = async (fn) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e.message;
  }
};
const rows = async (db, sql, params) => (await db.query(sql, params)).rows;

/** Every column, index and constraint in "public", names included, one string each, sorted. */
async function catalogue(db) {
  const facts = await rows(db, `
    SELECT table_name AS t, concat_ws(' ', 'column', column_name, udt_name, datetime_precision,
             is_nullable, coalesce(column_default, 'no default')) AS fact
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL
    SELECT tablename, 'index ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL
    SELECT conrelid::regclass::text, 'constraint ' || conname || ' ' || pg_get_constraintdef(oid)
      FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    ORDER BY 1, 2`);
  return facts.map((r) => `${r.t}: ${r.fact}`);
}
const TABLES = ["users", "auth_sessions", "auth_accounts", "auth_verifications"];
const ours = (facts) => facts.filter((f) => TABLES.includes(f.slice(0, f.indexOf(":"))));

const STATUSES = ["ACTIVE", "INVITED", "SUSPENDED", "PENDING", "REJECTED"];
const ROLES = [
  "SUPER_ADMIN", "ANIMAL_MANAGER", "CONTENT_EDITOR", "VOLUNTEER_COORDINATOR",
  "STAFF", "ADMIN", "COORDINATOR", "VOLUNTEER",
];
const addUser = (db, id, status, hash, role = "STAFF") =>
  db.query(
    `INSERT INTO "users" ("id","email","name","passwordHash","role","status","updatedAt")
     VALUES ($1, $1 || '@example.test', $1, $2, $3::text::"Role", $4::text::"UserStatus", now())`,
    [id, hash, role, status]
  );

/** The schema before this change, with one member of every status and role. */
async function before() {
  const db = new PGlite();
  await db.exec(OLD_DDL);
  for (const status of STATUSES)
    for (const role of ROLES) await addUser(db, `${status}-${role}`, status, `hash of ${status}-${role}`, role);
  return db;
}
const users = (db) => rows(db, `SELECT to_jsonb(u) - 'emailVerified' - 'image' AS u FROM "users" u ORDER BY "id"`);
const verdict = async (db) => (await rows(db, VERIFY)).map((r) => r.item);

const target = new PGlite();
await target.exec(NEW_DDL);
const NEW = await catalogue(target);
await target.close();

console.log("the files");
for (const [name, sql] of [["migration.sql", MIGRATION], ["rollback.sql", ROLLBACK], ["backfill.sql", BACKFILL]]) {
  const code = sql.split("\n").filter((l) => !l.startsWith("--")).join("\n").trim();
  check(`${name} is one DO block, so it applies completely or not at all`,
    /^DO \$\$ BEGIN\n[^$]*\nEND \$\$;$/.test(code));
}

console.log("migration.sql");
{
  const db = await before();
  const OLD = await catalogue(db);
  const people = await users(db);
  check("verify.sql says WRONG before it runs", (await verdict(db))[0] === "WRONG");

  await db.exec(MIGRATION);
  const once = await catalogue(db);
  check(`users and the new tables are exactly what Prisma creates (${ours(NEW).length} facts, names included)`,
    same(ours(once), ours(NEW)), differences(ours(once), ours(NEW)).join("; "));
  check("no existing column, index or constraint changed, on any table",
    OLD.every((f) => once.includes(f)), OLD.filter((f) => !once.includes(f)).join("; "));
  check("nothing was added outside users and the new tables",
    differences(once, OLD).every((d) => ours([d.replace("unexpected: ", "")]).length === 1));
  check(`every value in the ${people.length} existing users rows is unchanged`, same(await users(db), people));
  check("they arrive unverified and with no image", same(
    await rows(db, `SELECT DISTINCT "emailVerified", "image" FROM "users"`), [{ emailVerified: false, image: null }]));
  check("verify.sql says OK", same(await verdict(db), ["OK"]), (await verdict(db)).join(", "));
  // What a build from before this change sends: it does not know the new columns.
  check("the old code can still insert a user", (await errorOf(() => addUser(db, "later", "INVITED", "h"))) === null);

  await db.exec(`INSERT INTO "auth_verifications" ("id","identifier","value","expiresAt","updatedAt") VALUES ('v','i','x',now(),now())`);
  await db.exec(MIGRATION);
  check("a second run changes nothing", same(await catalogue(db), once));
  check("and keeps the rows already there", (await rows(db, `SELECT 1 FROM "auth_verifications"`)).length === 1);

  console.log("rollback.sql");
  await db.exec(`DELETE FROM "users" WHERE "id" = 'later'`);
  await db.exec(ROLLBACK);
  check("brings back the old schema exactly, names included", same(await catalogue(db), OLD),
    differences(await catalogue(db), OLD).join("; "));
  check("and leaves every users row as it was", same(await users(db), people));
  await db.exec(ROLLBACK);
  check("a second run changes nothing", same(await catalogue(db), OLD));
  await db.exec(MIGRATION);
  check("migration.sql applies again afterwards", same(await catalogue(db), once));

  await addUser(db, "trailing-newline", "ACTIVE", "salt:key\n");
  await db.exec(BACKFILL);
  await db.exec(ROLLBACK);
  check("runs after a backfill, when users holds every password too", same(await catalogue(db), OLD));
  const refuses = async () => {
    const was = await catalogue(db);
    const error = await errorOf(() => db.exec(ROLLBACK));
    return /a password that users does not/.test(error ?? "") && same(await catalogue(db), was);
  };
  await db.exec(MIGRATION);
  await db.exec(BACKFILL);
  await db.exec(`UPDATE "auth_accounts" SET "password" = 'newer' WHERE "userId" = 'ACTIVE-STAFF'`);
  check("refuses while auth_accounts holds a password users does not, and changes nothing", await refuses());
  await db.exec(`DELETE FROM "auth_accounts" WHERE "userId" = 'ACTIVE-STAFF'`);
  await db.exec(`ALTER TABLE "users" DROP COLUMN "passwordHash"`);
  check("and once users.passwordHash is gone (step 5)", await refuses());
  await db.close();
}
{
  // An object that is already there under one of the names, and is not the right one.
  const db = await before();
  await db.exec(`CREATE TABLE "auth_verifications" ("id" TEXT PRIMARY KEY)`);
  const OLD = await catalogue(db);
  check("a failure half way leaves nothing behind",
    (await errorOf(() => db.exec(MIGRATION))) !== null && same(await catalogue(db), OLD));
  await db.close();
}

console.log("backfill.sql");
{
  const db = await before();
  check("refuses to run before migration.sql", /auth_accounts/.test(await errorOf(() => db.exec(BACKFILL))));
  await db.exec(MIGRATION);
  // Both exist in practice: the lockdown runbook has the owner paste a hash into SQL by hand.
  await addUser(db, "trailing-newline", "ACTIVE", "salt:key\n");
  await addUser(db, "empty-hash", "ACTIVE", "");
  const people = await users(db);
  const account = async (id) => (await rows(db, `SELECT "password" FROM "auth_accounts" WHERE "userId" = $1`, [id]))[0]?.password;
  const problems = async () => (await rows(db, VERIFY_BACKFILL)).map((r) => `${r.email}: ${r.problem}`);

  check("its check lists every member before it runs", (await problems()).length === 2 * ROLES.length + 2);
  await db.exec(BACKFILL);
  const copied = await rows(db, `
    SELECT u."status"::text AS s, count(*)::int AS n,
           bool_and(a."password" = u."passwordHash" AND a."accountId" = u."id" AND a."providerId" = 'credential') AS exact
      FROM "auth_accounts" a JOIN "users" u ON u."id" = a."userId" GROUP BY 1 ORDER BY 1`);
  check("copies ACTIVE and SUSPENDED members of all eight roles exactly, odd hashes included, and nobody else",
    same(copied, [{ s: "ACTIVE", n: 10, exact: true }, { s: "SUSPENDED", n: 8, exact: true }]), JSON.stringify(copied));
  check("its check then lists nobody", same(await problems(), []), (await problems()).join("; "));
  check("it writes nothing to users", same(await users(db), people));

  // Between two runs: an invitation accepted on the old build, and a password reset on the new one.
  await db.exec(`UPDATE "users" SET "status" = 'ACTIVE', "passwordHash" = 'chosen' WHERE "id" = 'INVITED-STAFF'`);
  check("its check lists someone who accepted an invitation since",
    same(await problems(), ["INVITED-STAFF@example.test: no sign-in row"]), (await problems()).join("; "));
  await db.exec(`UPDATE "auth_accounts" SET "password" = 'newer' WHERE "userId" = 'ACTIVE-STAFF'`);
  await db.exec(BACKFILL);
  check("a second run gives them the password they chose", (await account("INVITED-STAFF")) === "chosen");
  check("and keeps a newer password held only in auth_accounts", (await account("ACTIVE-STAFF")) === "newer");
  check("which its check reports",
    same(await problems(), ["ACTIVE-STAFF@example.test: sign-in row holds a different password hash"]), (await problems()).join("; "));
  const accounts = () => rows(db, `SELECT * FROM "auth_accounts" ORDER BY "id"`);
  const settled = await accounts();
  await db.exec(BACKFILL);
  check("a third run changes nothing", same(await accounts(), settled));
  await db.exec(`INSERT INTO "auth_accounts" ("id","userId","accountId","providerId","updatedAt")
                 VALUES ('x','PENDING-STAFF','PENDING-STAFF','credential',now())`);
  check("its check reports a sign-in row for someone who is not a member",
    (await problems()).includes("PENDING-STAFF@example.test: has a sign-in row but is not a member"));
  await db.exec(`INSERT INTO "auth_accounts" ("id","userId","accountId","providerId","updatedAt")
                 VALUES ('y','REJECTED-STAFF','somebody-else','credential',now()), ('z','ACTIVE-STAFF','nobody','credential',now())`);
  const problemsNow = await problems();
  check("and one filed under another person's id", ["REJECTED-STAFF@example.test: has a sign-in row but is not a member",
    "ACTIVE-STAFF@example.test: sign-in row is filed under another id"].every((p) => problemsNow.includes(p)));

  await db.exec(`INSERT INTO "auth_sessions" ("id","userId","token","expiresAt","updatedAt") VALUES ('s','ACTIVE-ADMIN','t',now(),now())`);
  await db.exec(`DELETE FROM "users" WHERE "id" = 'ACTIVE-ADMIN'`);
  check("deleting a user deletes their account and session rows", (await account("ACTIVE-ADMIN")) === undefined &&
    (await rows(db, `SELECT 1 FROM "auth_sessions"`)).length === 0);
  await db.close();
}

// Controls. Each breaks migration.sql in one place and must be noticed; a rehearsal that passes
// one of these is not looking. The first is the mistake the plan's own draft made.
console.log("a broken migration.sql is noticed");
for (const [name, from, to] of [
  ["the unique index under the name PostgreSQL would pick", `"auth_accounts_providerId_accountId_key"`, `"auth_accounts_providerId_accountId_idx"`],
  ["an index that is not unique", `CREATE UNIQUE INDEX IF NOT EXISTS "auth_sessions_token_key"`, `CREATE INDEX IF NOT EXISTS "auth_sessions_token_key"`],
  ["a foreign key under another name", `"auth_sessions_userId_fkey"`, `"auth_sessions_user_fkey"`],
  ["a default Prisma does not declare", `"updatedAt" TIMESTAMP(3) NOT NULL,`, `"updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now(),`],
  ["a missing column", `    "scope" TEXT,\n`, ``],
  ["a nullable emailVerified", `BOOLEAN NOT NULL DEFAULT false`, `BOOLEAN DEFAULT false`],
]) {
  const broken = MIGRATION.replace(from, to);
  const db = new PGlite();
  await db.exec(OLD_DDL);
  await db.exec(broken);
  check(name, broken !== MIGRATION && !same(ours(await catalogue(db)), ours(NEW)) && (await verdict(db))[0] === "WRONG");
  await db.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
