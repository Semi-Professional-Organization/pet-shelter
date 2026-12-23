# Publish a result only in a command after the one that produced it

**Learned:** 2026-12-23

One command reran seven timed-out test files and, in the same line, edited the pull request to say that
they pass alone. They timed out again. The pull request carried a false claim until the output was read
and the text corrected.

The same day a before-and-after render passed for both languages. The helper had been given the language
in the wrong shape, so both runs rendered English. It meant something only once the test also required a
Malay phrase to be on the page.

**Rule:** Text that states a result is written in a step after the output has been read, never chained to
the check. A comparison also asserts something that is true only of the case it is meant to cover.
