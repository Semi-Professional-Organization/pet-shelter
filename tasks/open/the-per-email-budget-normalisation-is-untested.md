# Nothing tests that the per-email budget is keyed on the normalised address

**Status:** open · opened 2026-12-17

Found by #322's review; `main` has the same gap. The staff access-request form
(`requestAccessAction` in `src/actions/auth.ts`) keys its per-email budget, 5 attempts a minute,
on the address after trimming and lower-casing it (`register:email:<address>`). No test sends the
same address with different letter case or padding. A probe that keyed the budget on the address
as typed passed all 123 tests in the five auth-related unit files. A refactor that did the same
would let anyone draw a fresh budget for one address by writing it as `Victim@x`, `VICTIM@x` or
` victim@x`, which the form still treats as one address, and nothing would fail.

Fix sketch: in `tests/unit/security/authSessionDal.test.ts`, "keeps the per-email budget", vary
the case and padding of the same address on each of the seven attempts and keep the expectation
that the seventh is refused.

**Settles when:** a test fails when the budget key is built from the address as typed.
