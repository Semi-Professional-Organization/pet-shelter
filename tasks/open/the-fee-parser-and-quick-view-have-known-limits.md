# The fee parser and the quick view photo have limits the review found

**Status:** open · opened 2026-12-23 · from the review of PR #412, all judged Low

1. **Parser tests do not pin the comma rule.** No row has a comma that is not a thousands separator
   ("RM 150,50"), so loosening the rule back to digit fusing would pass.
2. **A multiplier suffix is ignored.** "RM 1.5k" gives 1.5 and "RM 2k" gives 2.
3. **Only the English word counts as free.** "Percuma" gives no offer, where the old expression gave 0.
4. **A profile with no offer may not be a valid Product rich result (ASSERTED).** Not checked with
   Google's test tool.
5. **The quick view remembers one failed photo.** When two pets' photos both fail, reopening the
   first requests its broken address again before falling back.

**Settles when:** each point is fixed with a test, or accepted and moved to `tasks/decisions/`.
