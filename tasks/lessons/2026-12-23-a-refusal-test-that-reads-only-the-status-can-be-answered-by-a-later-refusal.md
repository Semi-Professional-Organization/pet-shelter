# A refusal test that reads only the status can be answered by a later refusal

**Learned:** 2026-12-23

`/api/upload` refuses a caller with no session at its first check, and further down refuses a
non-PDF from anyone who lacks pet media. The one test that posted without a session sent a JPEG
and asserted `403`. With the first check switched off, the request ran on, reached the PDF-only
rule and was refused there, so the test stayed green: 3,897 of 3,897 passed. An anonymous PDF
would have been stored, and nothing would have said so.

The issue that listed the gap (#147) called the 403 branches "untested", which was by then half
wrong and half worse than stated: a test existed, named the behaviour, and could not fail on it.
Reading the test would not have shown it. Only breaking the check did.

**Rule:** a test of a refusal asserts which refusal it was (the `code`, not only the status) and
that nothing was written, and it sends an input every later check would accept, so the check under
test is the only one that can refuse it. Then switch that check off once and watch it fail.
