# A new export breaks the suites that replace its whole module

**Learned:** 2026-12-23

The plan for one shared pet guard put it in `src/lib/server/petRepository.ts`, as its ledger entry
suggested. Two suites replace that module with `vi.mock` and a double that lists only
`findPetForWriteAsync`, so the action would have called an export the double does not have, and the
suites meant to pass unchanged would have needed edits. In a file of its own, which imports the
readers, the guard ran over the same doubles with no edit.

**Rule:** before adding a function to a module that existing callers will switch to, run
`grep -rn 'vi.mock("<module>"' tests`. If a suite doubles the whole module, put the new function beside
it, so the suite still tests the real one.
