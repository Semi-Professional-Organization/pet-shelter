# Remove the Google Form links and their two columns (#265), claim and kill conditions

**Status:** plan approved by the owner on 2026-12-24, waiting for #473 to be live · opened 2026-12-23 · session 9c28df64-5c1f-4fd7-b87b-f89693e7eff0

Branch `chore/remove-volunteer-google-form-265`. Lane GRAVE: the last step drops two production columns.
The plan, the draft SQL and the owner's questions are in `tasks/todo.md`, stream "Remove the Google Form
settings: #265".

Problem: the site has its own volunteer form in #473, and the links to the old one are still stored, edited
and shown.
Claim: take the links out of the code first, then drop the columns by hand once no build that the site can
fall back to reads them.

## Kill conditions (registered before any build; do not edit)

- K1: the owner's query shows a real link in either column. Then nothing merges until the owner has
  opened that form and its sheet, because people may have applied there.
- K2: on a real PostgreSQL with the columns still present, the new code cannot read, create or save the
  settings row. Then the drop needs an expand step first.
- K3: on a real PostgreSQL after the drop, the new code cannot read, create or save the settings row, or
  `prisma migrate diff` against the new schema still lists a statement.
- K4: something outside the plan's list reads either field. Then the list is wrong and the plan is redone.
- K5: when the drop is due, the live production deployment, or the one Vercel's Instant Rollback offers,
  was built from a commit that does not contain the code removal. Then the drop waits.
- K6: an existing test of something that stays passes only by being weakened.

Added after the decision review the same day, before any build:

- K7: the owner's query shows a real link in the audit log, or the coordinator says that a Google Form was
  used. Treated as K1.
- K8: the donation code on `/pets` differs before and after the drop. Then the plan's recovery runs.

**Settles when:** the columns are gone from production and `db:check-drift` names nothing in `shelter_settings`, or the owner stops it.
