# The sign-out browser test failed once on CI and passed on its retry

**Status:** open · opened 2026-12-24 · from the review of the pull request for #145, which makes such a run fail

`e2e/specs/06_staff_sign_in.spec.ts:26`, "signs in through the form, opens the members page, and signing
out ends the session", failed at line 44 in run 51373541526 (2026-12-23, branch
`fix/bulletins-family-188`) and passed on its retry. After the click on "Sign Out" the page was still at
`/admin/members` when the ten seconds of `toHaveURL` were over. The other 38 specs passed, and the job
was green, so nobody was told. No earlier flake was found in the last 8 runs on `main`.

Why the page stayed is not known. Two causes fit, and neither was tried. The click may have come before
React attached the button's handler, so it did nothing. Or the sign-out ran and the first compile of the
sign-in page under `next dev` took longer than ten seconds.

Once #507 has merged and `failOnFlakyTests` is on, a pull request that meets this gets a red
"Playwright golden paths" check that names this test. Running the job again clears it, but the new report replaces the old one, so
download `playwright-report` first: its trace answers the question above.

Two sentences in `.github/workflows/ci.yml`, above "Upload the report", go out of date at that
moment: they say a flaky spec leaves the job green. Correct them after that merge, with the next change
to that file.

**Settles when:** a trace or a reproduction shows which cause it is and the spec or the page is fixed,
and the comment in the workflow says what happens now.
