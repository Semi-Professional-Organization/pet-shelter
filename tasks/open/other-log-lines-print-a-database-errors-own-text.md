# Other log lines print a database error's own text

**Status:** ASSERTED · opened 2026-12-23 · reasoned from the code while fixing #296

`handlePersistenceError` no longer logs the message of the error it swallows, because a Prisma
error's text can quote the row or the search terms it was given. Other catch blocks log for
themselves and still print `err.message`, or the whole error. The ones whose query carries a
person's details:

- `src/actions/donations.ts`: a pledge that could not be written logs `err.cause`, whose query held
  the donor's name, email and phone. A failed settle, dismiss or queue read logs its error too.
- `src/actions/sponsorships.ts`: the lookup before a checkout, given the sponsor's email, logs the
  whole error, as do a failed settle, dismiss and queue read. A failed pledge write is the opposite
  case: it logs nothing at all.
- `src/actions/auth.ts`: a staff access request that could not be recorded (name, email, note).
- `src/actions/members.ts`: any unexpected failure on the members screen.
- `src/lib/server/notificationPreferences.ts`: a failed consent lookup, whose query lists sponsors'
  email addresses.
- `src/lib/domain/sponsorAccess.ts`: a failed sponsor session check.

Every refused pet write with a database configured is one of these too: `failWrite` in
`petRepository.ts` logs the message itself and calls `handlePersistenceError` only without one. The
row there is an animal's, not a person's.

`settingsRepository.ts`, `donationLedger.ts`, `bulletinRepository.ts`,
`transparencyRepository.ts` and `sharedRateLimit.ts` do the same with less personal data, or
with a query that holds none.

One line prints a person's details with no database error involved: `photoUpdateDispatch.ts` in
`src/lib/domain/` names the sponsor's email address when a photo update cannot be delivered.

A related case is not a log: several staff actions return `err.message` to the browser when a write
fails, `updateApplicationStatus` among them.

`describeFailureWithoutValues` (`src/lib/failureForLog.ts`) is the replacement. It was not applied
here because #296 was scoped to the one shared function, and each of these is worth a look at what
staff lose when the message goes.

**Settles when:** the listed log lines go through `describeFailureWithoutValues`, or a note at each
says why its error cannot quote a person's details.
