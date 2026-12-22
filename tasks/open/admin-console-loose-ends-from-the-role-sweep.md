# Admin console loose ends found during the role dead-end sweep

**Status:** ASSERTED · opened 2026-10-19 · read from the code, not reproduced

Each was seen and left: none sends a role somewhere it cannot use, which is what that change fixed.

## 2. The receipts export is guarded by a role list and reports failure as success

"Export Receipts CSV (LHDN)" on `/admin/audit` calls `fetchDonationReceiptsAction`, which checks
`[ROLES.ADMIN, ROLES.COORDINATOR]` rather than a permission. The holders match `VIEW_AUDIT_LOG`
today and would drift apart if that permission were granted to another role. A failed export is
shown in the green success banner. So is every other export notice: `AuditLogViewer.tsx` gives them
all success styling and a check icon, including "Nothing was exported" and "Do not treat this as
complete". The notice needs a tone.

## 4. Content editors are shown instructions only an operator can follow

The bulletin editor's outage text names a migration directory, and the transparency editor's
sample-data notice says to run `npm run db:push`.

## 5. The legacy admin cookie authorises pet writes but not the pet list

`verifyAdminSession` accepts the shared-secret `admin_session` cookie for pet writes and uploads;
`getAdminPets` does not. A session that carries it is shown the browser's demo animals while its
writes land on real rows. Removing that branch is already proposed in
`.claude/commands/remove-legacy-admin-token.md`.

## 6. In a database outage the boards still show demo records

The pets and applications pages no longer catch their read's failure, but in a deployment without
`STRICT_PERSISTENCE` the repositories do it a level down: `getServerApplicationsAsync` answers a
failed query with its in-memory mirror, and the pet reads fall back the same way. So during an
outage the boards show whatever the mirror holds — the bundled demo records on a fresh instance —
with nothing to say they are not the shelter's. Same family as
`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`, which settled the public write and payment paths and left display as it is.

## 8. Smaller ones

- An Animal Manager can trigger supporter photo-update emails (pet saves need only `MANAGE_PETS`)
  without holding `SEND_SHELTER_EMAIL`.
- There is no `error.tsx` anywhere under `src/app`, so any uncaught error shows the framework's
  page. The FAQ editor, which has no outage fallback by design, does this without a database.

**Settles when:** each section is fixed or moved to `tasks/decisions/` as a deliberate non-fix.
