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
    WHERE ("status" = 'PENDING' AND "accessRequestExpiresAt" < (now() AT TIME ZONE 'UTC') - interval '32 days')
       OR ("status" = 'REJECTED' AND "updatedAt" < (now() AT TIME ZONE 'UTC') - interval '32 days');
   ```

Before 18 January, one more query is worth running. The app never gives a staff account either status,
but a status typed by hand could. This lists any account that would be deleted by mistake, and should
return no rows:

```sql
SELECT "id", "status"::text, "role"::text FROM "public"."users" u
 WHERE "status" IN ('PENDING', 'REJECTED')
   AND ("lastLoginAt" IS NOT NULL OR "invitedBy" IS NOT NULL OR "role" <> 'STAFF'
        OR EXISTS (SELECT 1 FROM "public"."auth_accounts" a WHERE a."userId" = u."id"));
```

**Settles when:** the three have been seen, and the second query returned no rows.
