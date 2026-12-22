# A migration someone pastes into an editor should be one statement

**Learned:** 2026-12-23

Most manual migrations here open with `BEGIN`, take an advisory lock, and end with `COMMIT`. That is
sound when the file is sent in one piece. The owner pastes it into a web editor, and three headers
already admitted that nobody knew whether the editor does that. Each carried a paragraph of warnings
instead of a fix.

Tested four ways, the `BEGIN` form had real faults in some of them. It waited without limit on the
advisory lock, refused a second paste after a lock timeout, and kept `users` locked if `COMMIT` never
arrived. The same statements inside one `DO` block had none of these, because one statement cannot be
split.

**Rule:** when a file's safety depends on how an unknown tool will send it, do not document the
dependency; remove it. For hand-applied SQL, put everything in one `DO` block, with
`set_config('lock_timeout', …, true)` first and the advisory lock second. `CREATE INDEX CONCURRENTLY`
cannot run in one, nor in `BEGIN … COMMIT`.
