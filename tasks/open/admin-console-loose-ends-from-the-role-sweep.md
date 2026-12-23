# Admin console loose ends found during the role dead-end sweep

**Status:** ASSERTED · opened 2026-10-19 · read from the code, not reproduced

Each was seen and left: none sends a role somewhere it cannot use, which is what that change fixed.

## 2. The receipts export is guarded by a role list

"Export Donations CSV" on `/admin/audit` calls `fetchDonationReceiptsAction`, which checks
`[ROLES.ADMIN, ROLES.COORDINATOR]` rather than a permission. The holders match `VIEW_AUDIT_LOG`
today and would drift apart if that permission were granted to another role.

## 4. Content editors are shown instructions only an operator can follow

The bulletin editor's outage text names a migration directory, and the transparency editor's
sample-data notice says to run `npm run db:push`.

## 6. In a database outage the boards still show demo records

The pets and applications pages no longer catch their read's failure, but in a deployment without
`STRICT_PERSISTENCE` the repositories do it a level down: `getServerApplicationsAsync` answers a
failed query with its in-memory mirror, and the pet reads fall back the same way. So during an
outage the boards show whatever the mirror holds — the bundled demo records on a fresh instance —
with nothing to say they are not the shelter's. Same family as
`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`, which settled the public write and payment paths and left display as it is.

## 8. Smaller ones

- "Export Audit Trail" ignores a filter or tab that matches nothing: it exports every loaded entry
  instead (`src/hooks/useAuditLogController.ts`), and its notice does not say so.
- The admin console has an `error.tsx` (`src/app/admin/error.tsx`); the public pages have none, and
  there is no `global-error.tsx`, so an uncaught error there shows the framework's page.
- A member whose session ended (suspended, or signed out elsewhere) and who reloads an admin page lands
  on the sign-in form with no reason. The server does answer with the 401 page, "Your session has
  ended", but `src/app/admin/layout.tsx` redirects before drawing it.

**Settles when:** each section is fixed or moved to `tasks/decisions/` as a deliberate non-fix.
