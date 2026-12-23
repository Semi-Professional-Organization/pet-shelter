# Put a waiting branch's todo stream second, not first

**Learned:** 2026-12-24

Every session puts its stream at the top of `tasks/todo.md`, so every merge to main conflicts with
every open pull request that did the same. While #475 waited for its merge, main moved three times in
under an hour and that file was the only conflict each time. A conflicted pull request gets no CI run,
so each one cost a push and a full wait. With the stream moved below the newest one on main, the
changes that followed on main merged without a conflict.

**Rule:** start a stream at the top. When its pull request is ready and waits for a merge, move the
stream below the newest one on main as part of the next merge of main.
