# Run a security red on the Node major production uses

**Learned:** 2026-12-23

**What happened:** #295 says `decryptField` accepts a GCM tag cut to 4 bytes. The new tests for a
shortened tag passed on this machine before any fix, which reads as "the entry is stale". The
machine runs Node 26, which refuses a short tag itself. `.nvmrc` says 24, the version CI runs, and
there the same four tests failed until the fix went in.

**Rule:** when a test that should be red is green, and the behaviour belongs to the runtime
(crypto, URL parsing, dates), run it on the major in `.nvmrc` before calling the defect gone.
`npm i node@24` in the scratchpad gives a `node.exe` that runs
`node_modules/vitest/vitest.mjs` from this checkout, with nothing installed globally.
