# The years and weeks unit boundaries are now pinned by tests

**Decided:** 2026-12-23 · reverses `2026-10-14-the-years-and-weeks-unit-boundaries-are-left-unpinned.md`

That entry left the two boundaries untested because the only inputs that told them apart were
regressions such as `2 yrsold`, and pinning one would have asserted a wrong answer. It named its
own reversal: once those shapes read correctly with the boundary in place. They do now, through an
explicit `old` suffix, so `tests/unit/petAge.test.ts` pins that `3 young pups`, `2 males` and
`2 weekends` hold no unit. Removing the end rule from `agePattern` turns all three red.

The rule that replaced the bare boundary: a unit ends at a word boundary, or runs straight into a
number that has a unit of its own. The first draft allowed any digit to follow, which read the
litter note `2m3f 8 weeks` as two months instead of eight weeks.

**Reverse this when** the age strings stop being parsed at all.
