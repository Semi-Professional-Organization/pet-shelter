# The permission rules miss a command that is spelled another way

**Status:** open · opened 2026-12-23

The `deny` and `ask` rules in `.claude/settings.json` name one spelling of each command. On 2026-12-23 these
shapes ran past a stand-in rule
([what was tried](../decisions/2026-12-23-every-permission-rule-covers-both-shells.md)):

- a shell inside the shell: `sh -c '…'`, `bash -c "…"`, `cmd /c …`;
- an option before the subcommand: `git -c key=value reset --hard`, `npm run -s <script>`,
  `npm --silent run <script>`, and `npm run-script <script>`;
- another spelling of a script's path in PowerShell: `node .\scripts\secrets.mjs …`,
  `node ./scripts/secrets.mjs …`, `node scripts\secrets.mjs …`.

`Remove-Item -Recurse -Force` has no rule at all, while `rm -rf` in Bash asks first. `PowerShell(Remove-Item *)`
would cover it, and would also ask before a single file is deleted.

Read from the rules, and not tried, because the commands are real ones:

- **An argument after an exact rule**, in both shells: `npm run db:push -- --accept-data-loss` and
  `npm run db:seed -- …` match no rule. In the main checkout they reach production. This is the one most worth
  closing.
- **A flag that does not come first**, in both shells: `git push origin <branch> --force`,
  `git push origin <branch> -f` and `git clean -df`.

Three smaller points from the review of the PowerShell rules:

- PowerShell rules ignore case, so `PowerShell(git branch -D*)` also asks before the safe `git branch -d`.
- In `tests/unit/agentGuard.test.ts`, the comment on respelled paths says each shape ran. Only the `node`
  ones did; the `npx tsx` ones were not tried.
- The same file checks that `npm run db:push*` is not a Bash rule, which would block the local variant. It
  does not check that for PowerShell.

The rules stop a command an agent reaches for by habit, not one it sets out to disguise. The backslash paths
are the shape most likely to come up by accident here, since they are how Windows writes a path.

**Settles when:** a session runs a ruled command past its rule in one of these shapes, which makes that shape
worth a rule, or the owner decides the rules should cover some of them anyway.
