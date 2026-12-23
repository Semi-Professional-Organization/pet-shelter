# The access-request deletion has not been seen running

**Status:** open · opened 2026-12-24 · from #346

A daily job deletes staff access requests 31 days after they lapse or are declined. A run that fails
shows only in the logs, and nobody is told. Once a deployment that holds the job is live:

1. The project's Cron Jobs page in Vercel lists `/api/cron/expired-access-requests`.
2. The next morning, Observability shows one call to it, between 3 and 4am in Malaysia, with no error.
   The free plan keeps that for 12 hours, so look before about 3pm.
3. The form opened on 2026-12-19, so nothing is old enough to delete before 19 January 2027. After that,
   the Members page lists no declined or lapsed request that is more than about 32 days past.

**Settles when:** all three have been seen.
