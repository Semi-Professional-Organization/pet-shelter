# Other log lines print a database error's own text

**Status:** ASSERTED · opened 2026-12-23 · reasoned from the code while fixing #296; list completed
the same day by reading every `console` call and every returned `err.message` in `src/`, and again
when the first part was fixed

A Prisma error's text can quote the row or the search terms it was given. Most log lines that can
receive one now go through `describeFailureWithoutValues` (`src/lib/failureForLog.ts`), and most
actions answer with fixed words
(`../decisions/2026-12-23-a-failed-query-is-logged-by-its-codes.md`). These are left, most of them
because other work was open in the same files.

## Log lines

- `src/actions/donations.ts`: a pledge that could not be written logs `err.cause`, whose query held
  the donor's name, email and phone. A failed settle, dismiss or queue read logs its error too.
- `src/actions/sponsorships.ts`: the lookup before a checkout, given the sponsor's email, logs the
  whole error, as do a failed settle, dismiss and queue read. The public summary's fallback logs the
  message. A failed pledge write is the opposite case: it logs nothing at all.
- `src/actions/applications.ts`: four lines use `describeFailureForLog`, which logs an error whole when
  it does not look like Prisma's. No database error of such a shape has been seen.
- `src/lib/server/prisma.ts`: with `PRISMA_LOG=true`, Prisma prints its own error text. It is off unless
  someone sets it, so the least it needs is a warning where the variable is documented.

## A cause the codes leave out

When the database cannot be reached, a raw query's error says so only in the driver's `cause.kind`, a
fixed word such as `DatabaseNotReachable`. `describeFailureWithoutValues` does not read it, so the shared
rate limit logs `P2010` alone during an outage. Add `kind`, with a test of a raw query that cannot connect.

## An outage an editor cannot tell apart

`actionFailureMessage` (`src/lib/actionFailure.ts`) gives one fixed sentence for every failure, so an FAQ
editor is not told that the database is down and the change can be saved later. The bulletins and
transparency editors are, through `isDatabaseUnavailable`. Give the helper the same check.

## Actions that return `err.message` to the browser

- `src/actions/donations.ts`: `fetchDonationReceiptsAction`, the receipt export, in any mode.
- `src/actions/pets.ts` (create, update) and `src/actions/sponsors.ts` (register) answer a rejected input
  with its serialised issues, in any mode. Not a database error, but the same `actionFailureMessage` fixes it.
- Only with `STRICT_PERSISTENCE=true`, where the repositories rethrow:
  - `src/actions/applications.ts`: schedule interview, record home visit, delete. The first two also
    answer a rejected input with its serialised issues, in any mode.
  - `src/actions/pets.ts`: create, update, archive and status change.

Checked, and cannot receive a database error: the failed email to a closed applicant
(`src/actions/applications.ts`), the input checks (`src/actions/sponsors.ts`,
`sponsorships.ts`), the revalidation line in `bulletins.ts`, the refused `after()` in
`src/lib/domain/auditLog.ts`, the two in `src/app/api/upload/route.ts`, `rehabNeeds.ts`,
`getFaqByIdAction` and `submitDonationPledgeAction`. The remaining actions return `err.message` only
for named errors of ours. Browser-side `console` calls see only what an action returned or Next.js
masked. Errors no code catches are logged by the framework and are not covered here.

**Settles when:** an unreachable database is named in the log, no `console` call in `src/` that can receive a database error prints its message or
the whole error, and no action returns such a message to the browser. Search `src/` again before
closing.
