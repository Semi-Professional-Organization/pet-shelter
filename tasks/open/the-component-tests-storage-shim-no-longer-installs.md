# The component tests' storage shim no longer installs, and two comments say it does

**Status:** open · opened 2026-12-23 · found while fixing #344

`tests/setup/componentSetup.ts` replaces `localStorage` and `sessionStorage` with a plain object
when the global one throws. Its comment says Node 26 ships such a global and that it hides jsdom's
working one. Measured on Node 26.4.0 with Vitest 5.1.2 and jsdom 31: a component test gets jsdom's own
`Storage` (its prototype is `window.Storage.prototype`, and it does not own `removeItem`), so the
check passes and the shim is never put in place. The likely cause is one of the major upgrades of
Vitest and jsdom; which one was not looked for.

What follows from it:

- A local run and CI now use the same storage, so
  `NODE_OPTIONS=--no-experimental-webstorage`, which
  `tasks/lessons/2026-12-18-a-spy-on-jsdom-storage-stores-an-item-and-never-installs.md` gives for
  reproducing CI, should no longer make a difference. That lesson's rule about where to spy still holds.
- The comment in `tests/components/requestStaffAccess.test.ts` ("The setup's shim (Node 26) owns
  it") is out of date.
- The shim may be dead code. `engines` in `package.json` also allows Node 22 and 24, where the
  global was not measured.

Not changed with #344 because the shim is shared by every component test.

**Settles when:** the shim is removed and the component tests pass on every Node major that
`engines` allows, or its comment names the version that still needs it.
