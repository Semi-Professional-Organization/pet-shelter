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

`Remove-Item -Recurse -Force` has no rule at all, while `rm -rf` in Bash asks first.

The rules stop a command an agent reaches for by habit, not one it sets out to disguise. The backslash paths
are the shape most likely to come up by accident here, since they are how Windows writes a path.

**Settles when:** a session runs a ruled command past its rule in one of these shapes, which makes that shape
worth a rule, or the owner decides the rules should cover some of them anyway.
