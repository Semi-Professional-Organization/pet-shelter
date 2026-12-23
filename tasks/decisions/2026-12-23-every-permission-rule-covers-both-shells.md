# Every permission rule covers both shells, except `rm -rf`

**Decided:** 2026-12-23, by the owner · settles issue 160, opened 2026-10-20 · corrects what
[the fence decision](2026-09-05-first-party-permissions-replace-the-hand-rolled-fence.md) and
[the secrets decision](2026-10-20-agents-are-denied-the-secrets-scripts-by-their-common-handles.md) say about a
command behind a leading statement

## What was observed

Fresh headless sessions ran harmless commands in a scratch repository whose settings held stand-in rules.
Written down before the first run: a Bash rule does not bind PowerShell if PowerShell runs the command it
denies, and a leading statement escapes a PowerShell rule if the denied command runs after
`Set-Location .;`. Later runs widened it to more shapes. Results were read from the transcripts.

**A `Bash(...)` rule does not bind the PowerShell tool.** `whoami` was denied in Bash and ran in PowerShell.
So 16 rules that existed only for Bash now have a `PowerShell(...)` twin with the same answer, deny or ask:
the force pushes, `db:push`, `db:seed`, the Prisma commands, and the git commands that throw work away. A test
fails when a new Bash rule has no twin.

**Putting something in front of a command does not hide it from its rule.** Claude Code splits the line into
commands first, in both shells. This corrects what `tests/unit/agentGuard.test.ts` recorded.

| Tool | Refused behind a rule for the command | Ran |
| --- | --- | --- |
| Bash | `cd . && x`, `true; x`, `true & x`, `FOO=1 x`, `env x`, `echo a \| xargs x`, `echo $(x)`, `'x'` | `sh -c 'x'`, `bash -c "x"`, `git -c a=b tag` behind a rule for `git tag`, `npm run -s x`, `npm --silent run x`, `npm run-script x` |
| PowerShell | `Set-Location .; x`, `$env:FOO='1'; x`, `& x`, `x.exe`, `X`, `npm.cmd run x`, `if ($true) { x }` | `cmd /c x`, and `node .\scripts\y`, `node ./scripts/y`, `node scripts\y` behind a rule for `node scripts/y` |

The new rules themselves were tried with `git stash list`, which asked in PowerShell, alone, after
`Set-Location .;` and inside `if`. No denied production command was run.

## What is left out

- `rm -rf` has no twin. PowerShell deletes with `Remove-Item -Recurse -Force`, whose parameters can be
  shortened and reordered, so a rule copied from the Bash one would miss most of them.
  `PowerShell(Remove-Item *)` would catch them all, and would also ask before deleting one file. That is a
  new rule and not a twin, so it is left to the open entry below.
- The shapes that ran. They are in `tasks/open/permission-rules-miss-respelled-commands.md`.
