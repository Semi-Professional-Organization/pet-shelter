# The test that `secrets:edit` refuses a CRLF file cannot see a late refusal

**Status:** open · opened 2026-12-23 · left by the review of the change that added it (Low)

`tests/unit/sopsConfig.test.ts` checks that three commands refuse a CRLF copy "before calling sops".
It does so by finding no `--decrypt` in the fake sops's log. `edit` never passes `--decrypt`, so for
that row the check always holds: if `refuseCrlf` moved below the call to sops in `scripts/secrets.mjs`,
the row would still pass. It does fail if the refusal is removed.

**Settles when:** the shared assertion is that the log does not exist. That holds for all three
commands today, because none of them calls sops first.
