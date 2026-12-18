# A storage spy in the admin auth test never installs on CI

**Status:** open · opened 2026-12-18 · found while fixing #322's CI

`tests/components/useAdminAuth.test.tsx`, "signs out cleanly where the browser blocks storage",
makes `removeItem` throw with `vi.spyOn(localStorage, "removeItem")`. That only works where the
storage object owns `removeItem`.

On CI (Node 24, per `.nvmrc`) the test runs on jsdom's real `Storage`, which inherits
`removeItem` from `Storage.prototype`. Defining an own property on a jsdom `Storage` stores an
**item** with that name instead, so the spy never installs. `removeItem` keeps working, logout is
never made to meet a throwing store, and the test passes without testing what it names.

Locally on Node 26 the test does what it says, because `tests/setup/componentSetup.ts` swaps in
a plain-object shim that owns its methods.

The same trap made #322's `tests/components/requestStaffAccess.test.ts` fail on CI. It was fixed
there by spying on whichever object owns the method, plus a probe that the spy sees a real write.
To reproduce CI's storage locally on Node 26:
`NODE_OPTIONS=--no-experimental-webstorage npx vitest run --project components <file>`.

**Settles when:** the admin auth test spies where `removeItem` actually lives, proves the spy
installed, and passes under the command above.
