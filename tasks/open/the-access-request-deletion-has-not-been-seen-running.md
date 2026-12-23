# The access-request deletion has not been seen running

**Status:** open · opened 2026-12-24 · from #346

A daily job deletes staff access requests 31 days after they lapse or are declined. A run that fails
shows only in the logs, and nobody is told. Once a deployment that holds the job is live:

1. The project's Cron Jobs page in Vercel lists `/api/cron/expired-access-requests`.
2. The next morning, Observability shows one call to it, between 3 and 4am in Malaysia, with no error.
   The free plan keeps that for 12 hours, so look before about 3pm.
3. The form opened on 2026-12-19, so nothing is old enough to delete before 19 January 2027. From 21
   January this count, run in the Neon console, is 0:

   ```sql
   SELECT count(*) FROM "public"."users"
    WHERE "lastLoginAt" IS NULL AND "invitedBy" IS NULL
      AND (("status" = 'PENDING' AND "accessRequestExpiresAt" < (now() AT TIME ZONE 'UTC') - interval '32 days')
        OR ("status" = 'REJECTED' AND "updatedAt" < (now() AT TIME ZONE 'UTC') - interval '32 days'));
   ```

One more query is worth running **before the job is live**, because it could act on the first night. The
app never gives a staff account either status, and the job skips an account that has signed in or been
invited. This lists any other account that was given one of these statuses by hand, and should return no
rows:

```sql
SELECT "id", "status"::text, "role"::text FROM "public"."users" u
 WHERE "status" IN ('PENDING', 'REJECTED') AND "lastLoginAt" IS NULL AND "invitedBy" IS NULL
   AND ("role" <> 'STAFF' OR "createdAt" < '2026-12-18'
        OR EXISTS (SELECT 1 FROM "public"."auth_accounts" a WHERE a."userId" = u."id"));
```

**Settles when:** the three have been seen, and the last query returned no rows.
