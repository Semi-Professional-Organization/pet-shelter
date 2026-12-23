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

**Seen again on 2026-12-23, with the error.** `HookTimeoutError: Hook timed out in 10000ms`, in the
file's first `beforeEach`, which signs a member in. It failed in six of seven runs on one
Windows machine soon after `npm ci`, on a branch that does not touch this path, and in one of two
on an unmodified copy of main. The hook took 11 to 20 seconds. With `hookTimeout` at 60 seconds, on
that copy of main, all 17 tests passed. So the assertion is sound, and the first sign-in, which
loads the auth stack, can outlast the hook limit. The config raises `testTimeout` to 20 seconds and
leaves `hookTimeout` at its default of 10.

**Settles when:** the first sign-in fits the hook limit, by a raised `hookTimeout` or by loading the
auth stack before the hook, and ten loaded full runs pass.
