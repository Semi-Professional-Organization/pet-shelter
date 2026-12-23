---
name: writing-comments
description: Use when writing, editing, or reviewing any code comment or docstring in this repo, including when about to explain a fix inline, add a module/class/function docstring, note why a refactor moved something, cite a spec/decision/task ID, or narrate what a change does. Also use when reviewing a diff that adds comments, or when a comment feels like it needs a second line.
---

# Writing Comments

**A comment earns its place only if a reader who knows the language would get the code wrong without it.** Everything else belongs in the commit message, in `docs/`, or nowhere.

## The cut test

After writing a comment, cut it to the single fact that is not readable from the code. If nothing survives the cut, delete the comment.

## Replace reminders with enforcement

Use this when adding or editing a behavior reminder and when auditing existing comments.

1. Confirm the behavior from the callers, the current contract, or an existing test. Retain the
   reminder when the intended rule is uncertain.
2. Use the simplest existing enforcement that covers the rule. Make an invalid state impossible
   with a type or API, use lint for a forbidden code pattern, or check observable behavior in a
   regression test. Reuse a check that already covers the rule.
3. Deliberately violate the rule in an isolated checkout or fixture. Record the command and the
   expected failure. Restore the correct code and record that the same check passes before removing
   the reminder. A type error or lint error counts when it detects the intended violation.
4. Keep any brief explanation that conveys a separate constraint. Preserve licenses, tool
   directives, and generated source.

In a cleanup batch, record which files were checked and which behavior still needs evidence.
Narration and edit history can be cut once review confirms they carry no rule.

## A long comment means the code is wrong

If the comment has to be long to make the code understandable, the problem is the code, not the missing explanation. Fix the code instead. Rename the thing, split the function, pull the tricky part into a well named helper, or delete the cleverness. Then the comment shrinks to one line or disappears.

A long comment is the code asking to be rewritten. Treat it as a bug report, never as the fix.

## Rules

- One line where possible. Never a paragraph.
- Explain the **why**, never the what.
- **Never name or count the callers.** A comment cannot know who calls the code. The IDE can.
- **Never put a colon in the middle of a sentence.** Write the plain sentence instead.
- **Never use an em dash.** Not one, ever, in a comment, a docstring, or anything else you write. A sentence that seems to need one is built wrong. Split it in two, or use a comma.
- Prefer no module or class docstring over a descriptive one.
- No docstring on a function, component, or hook whose name and signature already say what it does.
- Tests: the test name is the documentation. Docstring only for a genuinely surprising setup.

## Banned outright

| Anti-pattern | Example |
|---|---|
| Restating the code | `# fetch the user` above `get_user()` |
| Naming or counting the callers | `# Shared by both callers`, `# used in three places`, `# only the worker calls this`, `# called from the webhook and the worker` |
| Narrating the edit | `// now sorted by date`, `# patches both caches because X was stale until the 15s poll` |
| Provenance / refactor archaeology | `# moved from core/settings_org.py`, `# formerly _all_priced_days`, `# split from the old 2043-line module` |
| Decision, spec, task or plan IDs | `decision D12`, `Spec 4`, `Task 8`, `deep-review High #8` |
| Design write-ups in a docstring | layering diagrams, merge-precedence rules, why an import is aliased |
| Explaining rejected alternatives | "we tried X but it deadlocked" |

Reference a document and the comment becomes a lie the moment that document is superseded. Describe the constraint itself, not the paper that mandated it. Git already records provenance.

## Never say who calls it

A comment that counts or names the call sites is wrong the moment someone adds a caller, deletes one, or moves one, and nothing in the build ever catches it. It is the one fact a reader can get for free from the editor, and the only fact a comment is guaranteed to get wrong over time. Say what the code must keep true, not who happens to depend on it today.

```python
# Shared by both callers: a second copy that drifts hides exhausted runs from
# the unhealthy-run filter again.
BUDGET_STOP_REASONS = {...}
```

becomes

```python
# A drifted second copy would hide exhausted runs from the unhealthy-run filter.
BUDGET_STOP_REASONS = {...}
```

"again" is the second tell in that comment. It dates the line to one bug fix nobody else remembers.

Use a shared function when callers can share code. Use a contract check when the callers must remain separate.

```python
def get_stop_reason_for_limit(limit_reason: str | None) -> AgentStopReason: ...
```

## No colon in the middle of a sentence

`# Not COMPLETED: the filter keys on these stop reasons` reads like a lecture slide. Nobody writes code comments that way. The colon is standing in for a sentence that was never written, so write the sentence.

| Written | Instead |
|---|---|
| `# Safe to cache: the catalogs are frozen at import.` | `# The catalogs are frozen at import, so this can be cached.` |
| `# Per payload, not around the loop: a 429 on one language must not kill the rest.` | `# A 429 on one language must not kill the rest, so retry per payload.` |
| `# Never in a group: a chat scope covers every member of that chat.` | `# A chat scope already covers every member of the group.` |

A docstring is not exempt. `"""Counted rather than fetched: ..."""` is the same shape with quotes around it.

## What a good comment looks like

- `// The API leaves the stored issue date unchanged when an update sends null.`
- `// Angular's injection context ends when the interceptor returns.`

## Exempt

Machine-read directives are not prose comments and stay: `# type: ignore[...]`, `# noqa`, `// biome-ignore lint/...: <reason>`, `// i18n-ok`, `# pragma`. Keep their reason text to a few words.

## Rejected example

```python
"""`org_setting` table plus the typed settings schema it stores overrides for.

Code IS the defaults (decision D12): DB rows hold only overrides, and
effective settings are `defaults <- org row <- estate row`, resolved by
`services/org_setting.py` over the row access in `crud/org_setting.py`.

The pydantic schema below is imported as `PydanticBaseModel`/`PydanticField`
so it can sit beside the SQLModel table without shadowing sqlmodel's `Field`.
"""
```

Every line is readable from the code, a decision-ID reference, or design documentation. The correct version is no docstring at all.

## Red flags

- Reaching for a second line, or a third
- Writing a long comment so the code makes sense. Fix the code instead
- Typing an em dash
- Typing a colon anywhere except after a short label that introduces a list
- Typing "both callers", "all call sites", "the only caller", "used in N places"
- Typing "again", "still", "no longer", "now" about the code's own history
- Typing "because we used to", "previously", "this was moved", "per the spec"
- Writing a docstring that describes the file's architecture
- Explaining the change instead of the code

**All of these mean the same thing. Cut it, and put the story in the commit message, in the format `AGENTS.md` gives, or in a doc under `docs/`.**
