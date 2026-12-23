# The sponsor sign-in test file's one failure is closed as a one-off

**Decided:** 2026-12-24 · closes #152

On 2026-10-20 `tests/unit/sponsorAuth.test.ts` failed to load once, in an `npm test` that ran beside
`npm run build`. The output had been filtered, so the error was lost. The entry was to close when a
recurrence showed the cause, or when five more such runs passed.

Five `npm test` runs passed on 2026-12-24, one after another, each started together with an
`npm run build` that also succeeded, on `a42e09e2`. Each had 156 files and 3,269 passed tests, and took 39 to
63 s. The builds took 30 to 88 s. The whole output was kept and holds no failed file and no worker error.

The cause was never found. Two things have changed since: the build no longer regenerates the Prisma
client when it is current, and Vitest went from 4 to 5.

**Reverse this when** the file fails again: keep the whole output (`npm test > run.log 2>&1`) and open a
new entry with the error. A hook that times out in the first test of a file is another fault, #459.
