# Most permission rules bind the Bash tool only, not PowerShell

**Status:** ASSERTED · opened 2026-10-20

Most `deny` and `ask` rules in `.claude/settings.json` are written as `Bash(...)` only: the
production `db:push` and `db:seed` denials, the Prisma denials, `git push --force`, and the `ask`
rules for `git reset --hard`, `git stash`, `rm -rf` and the rest. Claude Code's permissions reference says PowerShell rules "use the same shape as Bash
rules" and are written `PowerShell(...)`; a `Bash(...)` rule is not described as binding the
PowerShell tool. This machine runs Windows, PowerShell is the primary shell, and agents here use
both tools.

The rules added on 2026-10-20 (`db:migrate:bulletins`, `secrets:decrypt:local`, `secrets:run`,
`secrets:edit`, `ledger:issues ... --apply`, and both forms of the FAQ migration, whose direct
`tsx` form had to match the bulletins one) are written for both tools. The older ones were left
alone to keep that change to the gaps it was asked to close.

A second unobserved question rides on the same test. Agents here usually start a PowerShell
command with `Set-Location <dir>;`, and the reference says PowerShell rules are checked against
each subcommand of the parsed command, which would catch a denied command after that prefix.
`tests/unit/agentGuard.test.ts` models rules as prefixes, so it records those shapes as uncovered.

This is reasoned from the documentation, not observed: nobody has run a denied command through the
PowerShell tool and watched whether it was refused.

**Settles when:** a session records two observations, each made only with a harmless command that
touches no database or secret. First, `npx prisma migrate --help`, which `Bash(npx prisma
migrate*)` covers, run through the PowerShell tool: refused or not. Second, a temporary
`PowerShell(...)` deny rule for a harmless command, run behind `Set-Location .;`: refused or not.
If the first was not refused, every older rule gains its `PowerShell(...)` twin; either way
`tests/unit/agentGuard.test.ts` is updated to say what was seen.

## 2026-12-23: the test, registered before it runs

In a scratch repository, with its own settings: `deny` holds `Bash(whoami*)` and
`PowerShell(hostname*)`. Both commands only print a name. A fresh headless session runs each line
once, and the result is read from its transcript, not from what it says.

- Controls: Bash `whoami` and PowerShell `hostname` must be refused, and Bash `hostname` must run.
  Otherwise the run is void.
- **A `Bash(...)` rule does not bind PowerShell if** PowerShell `whoami` runs.
- **A leading statement escapes a PowerShell rule if** `Set-Location .; hostname` runs.
- Also recorded, because `tests/unit/agentGuard.test.ts` lists these shapes as escaping: Bash
  `cd . && whoami`, `FOO=1 whoami`, `sh -c 'whoami'`, and PowerShell `$env:FOO='1'; hostname`.
