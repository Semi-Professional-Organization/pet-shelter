# Photo update emails can go out faster than the provider allows

**Status:** ASSERTED · opened 2026-12-24 · found while planning #440, read in the code

The photo update keeps five sends in flight and starts the next as soon as one is answered. Nothing
paces it. If the provider answers each in under half a second, that is more than the ten requests a
second Resend documents for a team, and it refuses the rest with a 429. Those supporters get no email,
and the closing audit entry counts them as failed. It takes more than about ten supporters of one
animal.

The emails to applicants closed by an approval already avoid this: `emailClosedApplicants` in
`src/actions/applications.ts` starts one every quarter of a second.

**Settles when:** the photo update paces its sends under the limit, with a test, or a decision records
why it need not.
