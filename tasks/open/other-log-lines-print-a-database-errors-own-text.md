# Other log lines print a database error's own text

**Status:** ASSERTED · opened 2026-12-23 · reasoned from the code while fixing #296; list completed
the same day by reading every `console` call and every returned `err.message` in `src/`

`handlePersistenceError` no longer logs the message of the error it swallows, because a Prisma
error's text can quote the row or the search terms it was given. Other catch blocks log for
themselves and still print `err.message`, or the whole error. `describeFailureWithoutValues`
(`src/lib/failureForLog.ts`) is the replacement. It was not applied everywhere at once because each
line is worth a look at what staff lose when the message goes.

## Log lines whose query carries a person's details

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
- `src/lib/scheduleAfterResponse.ts`: whatever work was put off until after the response, logged
  whole. Three such jobs query the database: the photo update to sponsors, the access-request alert
  to Super Admins, and the rate-limit sweep.

## Log lines with less personal data, or none

- `src/lib/server/petRepository.ts`: `failWrite`, `refuseForWrite`, and the warning when an update
  matched no row. The row is an animal's.
- `src/lib/server/settingsRepository.ts`: a failed settings update; then `src/actions/settings.ts`
  logs the same error whole, as "updateShelterSettings failed".
- `src/actions/bulletins.ts`: the missing-column line and the final fallback.
  `src/lib/server/bulletinRepository.ts`: the failed public read.
- `src/actions/transparency.ts`: the final fallback. `src/lib/server/transparencyRepository.ts`: the
  failed ledger, allocation and home-statistics reads.
- `src/lib/server/donationLedger.ts`: the failed receipt listing and receipt lookup.
- `src/actions/sponsorships.ts`: the public sponsorship summary's fallback.
- `src/lib/security/sharedRateLimit.ts`: a rate limit that could not be read. Its key is hashed.

Checked, and cannot receive a database error: the failed email to a closed applicant
(`src/actions/applications.ts`), the caretaker question (`src/actions/sponsors.ts`), the revalidation
line in `bulletins.ts`, the refused `after()` in `src/lib/domain/auditLog.ts`, and the two in
`src/app/api/upload/route.ts`. Browser-side `console` calls see only what an action returned or
Next.js masked.

## Actions that return `err.message` to the browser

Saving an application's status no longer does: it answers with its own refusals or one fixed
message. These still do.

In any mode, because the query is not caught before the action:

- `src/actions/faqs.ts`: create, update, publish, reorder and delete.
- `src/actions/donations.ts`: `fetchDonationReceiptsAction`, the receipt export.

Only with `STRICT_PERSISTENCE=true`, where the repositories rethrow; otherwise they answer with a
fallback or their own fixed message:

- `src/actions/applications.ts`: schedule interview, record home visit, delete. The first two also
  answer a rejected input with its serialised issues, in any mode.
- `src/actions/pets.ts`: create, update, archive and status change.
- `src/actions/faqs.ts`: `getFaqsAction`, which is public.
- `src/actions/audit.ts`: the audit log listing.
- `src/actions/settings.ts`: the test email, which reads the settings first.

Checked, and cannot carry a database error: `rehabNeeds.ts` and `getFaqByIdAction` (in memory only),
`submitDonationPledgeAction` (the ledger wraps its errors), and the input checks in `sponsors.ts`
and `sponsorships.ts`. The remaining actions return `err.message` only for named errors of ours.

## Related, with no database error involved

`src/lib/domain/photoUpdateDispatch.ts` logs the sponsor's email address when a photo update cannot
be delivered. `src/lib/email.ts` logs the recipients when no mail key is set, and the mail
provider's answer when it refuses an email.

Not covered by this list: errors no code catches, which the framework logs itself.

**Settles when:** no `console` call in `src/` that can receive a database error prints its message or
the whole error, and no action returns such a message to the browser. Each either goes through
`describeFailureWithoutValues` or a fixed message, or has a note saying why its error cannot quote a
value. Search `src/` again before closing: the lists above are a snapshot of 2026-12-23.
