# A suspended-member test failed once in a full run, and the error was not kept

**Status:** open · opened 2026-12-23 · seen once, on one Windows machine under load

`tests/unit/security/suspendedMemberContentActions.test.ts`, "refuses the transparency snapshot,
which includes unpublished drafts" (the first case of the file, for a suspended member), failed
once after 10.7 s in a run of the unit, integration and component tiers together. Only the summary
line was read, so whether it was an assertion or a hook is not known. It passed alone straight
after (17 of 17), and in the full runs before and after that one.

The run it failed in had two source files changed on purpose for a mutation probe: the first
refusal in `src/app/api/upload/route.ts` and `replacePet` in `src/lib/client/petStore.ts`. The
test imports neither, so the mutation is not thought to be the cause, but that is reasoning, not
an observation. It is the first test of its file and imports `@/actions/transparency` inside the
test, which is the shape that failed for load in `rbacAuthorization` before its import was made
static.

**Seen again the same evening, with the error kept.** Three full runs in a row each failed one to
four tests with `HookTimeoutError: Hook timed out in 10000ms`, always the first test of its file:
this one, `donationEarmarkIsDonorNote`, `donationQrAudit`, `donationReconciliationBoundary` and
`volunteerForm`. Each file passed when run alone. The machine read 100% CPU with 49 `node` and
`claude` processes from other sessions at the time. So it is a hook, not an assertion, and it is
not this file: it is whichever file a worker starts while the machine is saturated.

**A third session saw it with this file run alone,** soon after `npm ci`: six of seven runs on a
branch that does not touch this path, and one of two on an unmodified copy of main. For this file the
hook is the first `beforeEach`, which signs a member in and so loads the auth stack. It took 11 to
20 seconds. With `hookTimeout` at 60 seconds, on that copy of main, all 17 tests passed. The config
raises `testTimeout` to 20 seconds and leaves `hookTimeout` at its default of 10.

**The hook and what it waits on, found later the same evening.** Three of those files failed again, in a
full run and then again when only four files were run, with the machine at 100% CPU. The hook is each
suite's own `beforeEach`, which calls `signInAs`. That function imports `@/lib/server/auth` when it is
called, and with it the `better-auth` library, so the first test of the file pays for loading the
library inside a ten-second hook. Timed twice in one test: the library 7.6 s and 5.5 s, our own module
112 ms and 82 ms, the sign-in itself 45 ms and 57 ms. With the hook limit at 60 s the three files
pass (34 tests).

A file that also imports an action statically loads the library before any clock starts. The likely fix
is one line, `import "better-auth";` at the top of `tests/setup/authSession.ts`: the library imports
nothing of ours, so it cannot load the real Prisma client ahead of a file's own mock. Tried and taken
back: with it the same three files passed twice at the default limit, under the same load.
`settingsSaveFailClosed` timed out once in that full run too, at the 20 s limit of a test and not of a
hook; it signs in inside the test, and passed when run again.

**The line is in** since the pull request for #142 (2026-12-24): `import "better-auth";` at the top of
`tests/setup/authSession.ts`. The ten loaded runs are what is left.

**Settles when:** ten full runs on a loaded machine pass with that import, or another cause is named.
