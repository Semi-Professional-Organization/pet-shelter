# A spy on jsdom's Storage stores an item and never installs

**Learned:** 2026-12-18

`tests/components/requestStaffAccess.test.ts` passed on this machine and failed on CI with
`expected 1 to be +0` on `localStorage.length`, while `expect(setItem).not.toHaveBeenCalled()`
passed beside it.

CI runs Node 24 (`.nvmrc`), so components run on jsdom's real `Storage`, which inherits `setItem`
from `Storage.prototype`. `vi.spyOn(localStorage, "setItem")` defines an own property, and on a
jsdom `Storage` that is a named-property setter: it stores an **item** called `"setItem"`. The
spy never installs, real writes bypass it, and every "nothing was written" assertion made
through it passes whatever happens.

Locally, Node 26 ships a `localStorage` that throws, so `tests/setup/componentSetup.ts` installs
a plain-object shim that owns its methods. There the spy works, so the defect is invisible.

A plain jsdom probe settled it: after the spy, `length` is 1 and `key(0)` is `"setItem"`. A later
real `setItem` call adds an item and the spy counts 0 calls.

**Rule:** spy on the object that owns a Storage method:
`Object.hasOwn(localStorage, m) ? localStorage : Object.getPrototypeOf(localStorage)`. Add a
probe test that a real write reaches the spy. Run any test that touches storage once on jsdom's
real Storage before pushing:
`NODE_OPTIONS=--no-experimental-webstorage npx vitest run --project components <file>`.
