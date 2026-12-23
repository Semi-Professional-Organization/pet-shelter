-- Run this after every run of backfill.sql. Read-only: paste it and run it. It shows no password hash.
--
-- Expect no rows: every ACTIVE and SUSPENDED member has a sign-in row with the password hash "users"
-- holds, and nobody else has one.
--
-- What to do about each problem:
--   * "no sign-in row": run backfill.sql again.
--   * "sign-in row holds a different password hash": find out which password is the right one. If it is
--     the one in "users", delete that person's "auth_accounts" row and run backfill.sql again. If it is
--     the one in "auth_accounts", copy it into "users"."passwordHash".
--   * "sign-in row is filed under another id" or "has a sign-in row but is not a member": the row was
--     added or changed by hand. Delete it and run backfill.sql again.

SELECT u."email", u."status"::text AS "status",
       CASE WHEN u."status" NOT IN ('ACTIVE', 'SUSPENDED') THEN 'has a sign-in row but is not a member'
            WHEN a."id" IS NULL THEN 'no sign-in row'
            WHEN a."accountId" <> u."id" THEN 'sign-in row is filed under another id'
            ELSE 'sign-in row holds a different password hash' END AS "problem"
  FROM "public"."users" u
  LEFT JOIN "public"."auth_accounts" a
    ON a."providerId" = 'credential' AND a."userId" = u."id"
 WHERE CASE WHEN u."status" IN ('ACTIVE', 'SUSPENDED')
            THEN a."password" IS DISTINCT FROM u."passwordHash" OR a."accountId" <> u."id"
            ELSE a."id" IS NOT NULL END
 ORDER BY u."email";
