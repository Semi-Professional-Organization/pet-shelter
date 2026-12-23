# Two log tests cannot see an error's message

**Status:** VERIFIED · opened 2026-12-23 · found while reviewing #263

Two tests assert that a log line leaves out an error's text by searching `JSON.stringify` of the logged
calls. An `Error` turns into JSON without its message, so neither can fail for the reason it was written.
The code is right today. Changed to log the raw error, each file still passed:

- `tests/unit/auth.test.ts`, sign-in unavailable, with `src/lib/server/auth.ts` logging `error` in place
  of `describeFailureWithoutValues(error)`;
- `tests/components/AdminSectionError.test.tsx`, with `src/app/admin/error.tsx` logging `error` in place
  of `error.digest ?? error.name`.

`tests/unit/security/staffAuthConfiguration.test.ts` has the same shape for a refused secret and was not
tried with an error that quotes one.

**Settles when:** each renders the calls with `inspect` from `node:util` and is seen failing with the raw
error logged. See `../lessons/2026-12-23-json-hides-an-errors-message-from-a-log-assertion.md`.
