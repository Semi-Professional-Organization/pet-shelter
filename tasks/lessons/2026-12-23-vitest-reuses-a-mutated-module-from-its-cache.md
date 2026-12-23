# Vitest can hand one deliberate fault to the next run

**Learned:** 2026-12-23

The volunteer tests (#263) were checked by changing the source in memory through a Vite plugin, one
fault per run.

Vitest 5 keeps compiled modules on disk in `node_modules/.vitest-cache`, and that is on unless told
otherwise. Several runs shared one entry, so a fault meant for one run was served to all of them. Every
run then failed the same test, which reads as "every fault was caught". The run with no fault failed
too, and that was the only sign.

**Rule:** run in-memory mutations with `--fsModuleCache=false`, put the unchanged source in the same
batch and require it to pass, and require each run to say that its own fault was applied.
