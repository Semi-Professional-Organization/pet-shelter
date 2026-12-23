# The pre-commit hook is dropped, not installed

**Decided:** 2026-12-23, by the owner · settles issue 66, opened 2026-08-30

`.claude/hooks/pre-commit` was written to refuse commits that hold secrets and was never installed.
It is deleted.

- **It would have refused ordinary work.** Replayed over 259 first-parent commits, its rule for
  database URLs matched 24 of them, among them tests and runbooks. Its file-name rule matched 8, all
  for `.env.example`, which is tracked on purpose.
- **Installing it is not one session's choice.** Hooks live in the common git folder, so it would have
  applied to every worktree at once.
- **GitHub can check at the push, for everybody.** Push protection is a repository setting. It was off
  on 2026-12-23, and turning it on is the owner's step. It knows the key formats of known providers,
  so it may not catch every database URL.

The `commit-msg` hook is separate and stays installed. Its comment still mentions `pre-commit`: the
installer compares the installed copy with the file, so editing the comment would make it refuse to
update or remove the hook already in place.

This would be reversed by a secret that reached the repository and that push protection missed.
