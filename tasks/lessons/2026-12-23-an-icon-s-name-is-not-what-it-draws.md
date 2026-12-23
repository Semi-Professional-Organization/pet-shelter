# An icon's name is not what it draws

**Learned:** 2026-12-23

While checking issue #243 the lead read `litterBoxTrained: LitterBox` in the icon map and a test
asserting the class `lucide-litter-box`, and reported "the litter box icon is no longer a cat". Two
independent reviews of PR #410 then opened `src/components/icons/pet-icons.ts`: `LitterBox` is the top
of Lucide's `cat` outline over a tray. The verdict was wrong, and the PR had already deleted the
ledger entry that carried the point. It was caught only because the reviewers read the deleted entry
line by line.

**Rule:** a verdict of "already fixed" needs the thing itself read, not a name that suggests it. And
before deleting a `tasks/open/` entry, list every separate claim in it and say where each one went:
fixed, decided, or carried to a new entry.
