Historical external example only. Follow AGENTS.md for local vault paths and access.

# Seshat VAULT mode — Nexometry Layer-N zettelkasten

Use this reference only when MODE=VAULT and the target is the Layer-N/Obsidian-style notes vault.

## Vault root

The vault root is supplied by the operator (in the audit request) or read from the `NEXO_LAYER_VAULT`
environment variable — never a hardcoded path. Set it to your vault's absolute root, for example
`C:/Users/<you>/Documents/<Your Vault>/`.

Layer-N notes are under `03 - Areas/System Layers/`, with `00 - Layer Map.md` alongside the layer
folders. An earlier `Documents/GGApp/` root and the old MCP-exposed vault path are stale.

If a supplied path does not resolve, search once for `00 - Layer Map.md` under the supplied vault
root. If that fails, stop rather than auditing a guessed folder.

## Inventory

- Read every note in the target layer; do not sample.
- Identify numbering scheme and master/index note.
- Include un-numbered legacy notes in scope.

## Domain map

Explicitly map exact domains to the notes that cover them and state what is not in scope.

## Verify every code-referencing claim

Check file names, classes, config keys, attributes, numeric limits, counts, and behavioral claims
against the live repo. Search the whole relevant stack before NOT-FOUND.

Recurring traps:

- "hardcoded" when value comes from options/config;
- "plaintext secret" when committed value is an environment/user-secret placeholder;
- "controller doesn't validate" when validation lives in service/domain layer;
- a flag called "bypass" that actually performs an authorization check;
- stale counts/categories;
- blockers already resolved in code;
- false NOT-FOUND from searching only one frontend/backend path.

## Correct notes while preserving audit history

Follow the vault's established convention:

`~~original claim~~ **INACCURATE / RESOLVED / ALREADY ADDRESSED (YYYY-MM-DD)**: <evidence + path>.`

- **INACCURATE:** claim was not true.
- **RESOLVED:** claim was true, code now fixes it.
- **ALREADY ADDRESSED:** existing design already satisfies the concern.

Propagate a changed verdict/count/status to every in-scope note that repeats it.

## Structural integrity

- Duplicate IDs: choose next free ID in series; update backlinks before rename.
- Master index: every note reachable.
- Un-numbered legacy notes: audit, consolidate unique verified content, keep/report appropriately.
- Contradictions: reconcile.
- Wiki-links: preserve bidirectional discoverability where the vault convention expects it.
- External links to other layers may remain; do not break them.

## Add zettels only when grounded

One cohesive verified subsystem per note. Follow existing ID/header/link conventions, register in
the index, cross-link, date verification, and name evidence files.

Never create a note whose facts were not established in the current audit.
