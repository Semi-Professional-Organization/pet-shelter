# Retiring a secret does not reach the deployments already built with it

**Learned:** 2026-12-23

Removing the legacy admin cookie (#377), I wrote in the runbook that an older build refuses the cookie
once `ADMIN_SECRET_KEY` is deleted from Vercel. It does not. Vercel fixes a deployment's variables when
it is created, so an Instant Rollback brings the cookie back with its old key, and every older
deployment still answers at its own address. The code review caught it; the tests could not, because
they only ever run the new build.

**Rule:** when a change closes a way in, ask where the old code still runs, and with which values. Name
the change (#377), not a date, as the line between closed and open, and give the operator the step that
closes the older deployments.
