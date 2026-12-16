# Hand-off: Urgent applications and tracking batch

**Status:** open · opened 2026-12-17

- **From session:** `f75c55df-1694-4555-b55f-bc728f0eb338`, whose transcript `node scripts/agent.mjs recall <term>` searches.
- **Where:** `D:/Dev/Repos/pet-shelter/.claude/worktrees/urgent-applications` on `fix/urgent-applications-and-tracking` at `6132fedb`; 4 ahead and 1 behind `origin/main`; 0 uncommitted paths. Note: origin/HEAD names origin/master: likely a clone from before the rename of master to main; see .github/CONTRIBUTING.md, "Clones made before the rename".
- **Context at hand-off:** 344K tokens on claude-opus-5-5.

## Decided

- Brief critiqued and adversarially reviewed (independent agent, no anchoring). Revisions adopted and
  built: id leg lower-cased in the repository (index-friendly, ceiling comment); caller-side
  `|| findServerApplicationById` fallbacks removed from 3 admin actions (they re-opened #206);
  #215 uses `updateManyAndReturn({ select: { id } })` so mirror + audit follow exactly what Postgres
  closed (cold-mirror siblings audited too; no-DB path uses non-empty petId only); meet-and-greet
  notes are APPENDED inside the transaction from the row it read (owner's brief chose append; #169
  sec. 3 said it was a product call, so record a decision); `publicNotes` guard changed from
  `startsWith` to `includes(MEET_AND_GREET_NOTE_MARKER)` so applicant-facing output is unchanged by
  the append; board = `useOptimistic` over props (every action already calls revalidatePath; no
  router.refresh needed, confirmed in node_modules/next/dist/docs revalidatePath.md:19 and
  interactive-apps.md:141-174); dialog reads its application by id, resets only on id/open; Home
  Visit tab calls recordApplicationHomeVisit; applicationStore.ts deleted + legacy localStorage key
  purged on form open.
- 4 commits pushed: e5d537f9 board+home visit, 9b1725d7 repository, f53ecd01 actions, 6132fedb store.
- Every new test was run against origin/main's code and failed for its reason (14/17 server, 6
  component, 2 adoption form); the passers on old code are deliberate controls.

## Open

- Item 5, the real-Postgres suite, is NOT written yet: tests/integration/db/applications.postgres.test.ts.
- Ledger at close: DELETE tracking-lookup-by-application-id-misses-in-the-database.md,
  the-public-status-lookup-returns-raw-error-text.md,
  single-application-readers-serve-fixtures-after-an-empty-read.md,
  an-approval-auto-rejects-applications-postgres-never-rejected.md,
  the-client-application-store-is-written-but-never-read.md,
  applications-board-shows-its-own-copy-after-a-change.md (all 4 sections done; sec. 3 by decision).
  KEEP home-visit-milestone-has-no-coordinator-ui.md but narrow it: control shipped, settles when
  observed on the deployed portal. CREATE tasks/open/review-notes-reach-the-applicant-as-public-notes.md
  (src/actions/applications.ts publicNotesOf comment already cites that path; pre-existing: review
  notes are sent to anonymous callers as publicNotes before any meeting, while
  src/lib/validations/applicationTracking.ts:34-35 claims they are absent; fixture app-001 shows it).
  CREATE tasks/decisions/2026-12-16-a-meet-and-greet-appends-to-the-review-notes.md.
- Lessons to write: (a) RTL waitFor does not flush React's act queue, so a useOptimistic revert
  scheduled outside act never shows until an act flush; (b) a reader fix is undone by a caller's
  `|| mirror` fallback, grep callers when changing a reader's empty-read semantics.
- Close-out not done: drift log, todo.md stream (prepend), build, /code-review loop, merge-tree,
  draft PR. Memory says build fails on main too (Next 16.4.2 advisory); check and report.

## Next step

Write tests/integration/db/applications.postgres.test.ts, then run it on a throwaway Postgres:
`docker run --rm -d --name ps-apps-db-test -e POSTGRES_PASSWORD=postgrespassword -e POSTGRES_DB=pet_shelter -p 5432:5432 postgres:17`
then `npm run db:push:local && npm run db:seed:local && npm run test:db`, then `docker stop
ps-apps-db-test` and confirm port 5432 refuses. Check port 5432 is free FIRST: at 23:24 another live
session (ad3d8e54) ran a PGlite socket server on [::1]:5432 and Windows resolves localhost to ::1,
so the scripts would have hit its database. It was free at ~00:20. Do not edit package.json (the
auto-mode classifier only clears db:push:local while package.json is unedited).

Test design (from the adversarial review): probe pets `probe-2999-pet-<uuid>`, twin name
`Probe Twin <uuid>` (NOT Milo: the seed has pet-002 Milo and app-002 open); legacy rows with petId
NULL; sign-in via vi.mock("@/lib/server/memberStore") findMemberAuthStateById as in
tests/unit/applicationInterviewScheduling.test.ts (do not depend on seeded users, #322 area);
approval via atomicUpdateApplicationStatus(…, TEST_ADMIN_ACTOR); empty-read probe = insert, then
delete the DB row with prisma directly so only the mirror holds it (seed upserts app-001..003, so a
fixture id is not empty in Postgres); flushAuditLogWrites() before audit assertions; assert the
lookup's milestone is HOME_VISIT after recording; clean up applications, pets and audit rows by
tracked ids in afterAll.

## Paths

- src/lib/server/applicationRepository.ts (readers ~172-245, ReviewNotesChange + cascade ~360-620)
- src/actions/applications.ts (schedule ~430, publicNotesOf + lookup catch ~650-760)
- src/hooks/useApplicationTableController.ts, src/components/admin/ApplicationDetailDialog.tsx
- src/hooks/useAdoptionFormController.ts (LEGACY_APPLICATION_STORAGE_KEY purge)
- tests/integration/{trackingLookupReadsTheDatabase,approvalClosesWhatTheDatabaseClosed,staleMirrorDoesNotRefuseADecision}.test.ts
- tests/unit/{approvalClosesOnlyItsAnimalsApplications,applicationInterviewScheduling,layerBoundaries}.test.ts
- tests/components/{ApplicationReviewControls,AdoptionForm}.test.tsx
- tests/integration/db/support/database.ts (requireDatabaseUrl, assertDatabaseReachable)

## Commands and results

- npm run typecheck: clean. npm run docs:check: OK. npm run arch:check: exit 0.
- eslint on touched files: 0 errors, 1 pre-existing warning (useReactTable incompatible-library).
- npm run test:all: 188 files passed, 3088 passed, 7 skipped (after raising layerBoundaries'
  client-module floor 6 -> 5).
- ApplicationReviewControls 13/13 three runs in a row.
- npm ci in the worktree done (node_modules present, prisma client generated).

## Verified

Observed: every gate above. Not run: test:db (suite unwritten; port was held), npm run build,
/code-review, merge-tree. Not observed: the Home Visit step lighting on a deployed tracking page.

**Settles when:** the session that continues this work closes it and deletes this file.
