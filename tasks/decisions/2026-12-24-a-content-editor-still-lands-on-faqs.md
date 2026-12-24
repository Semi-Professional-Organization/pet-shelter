# A Content Editor still lands on FAQs after the sidebar was grouped

**Decided:** 2026-12-24, by the agent that built the groups; the owner is told in the pull request.

This changes one rule in `2026-10-19-sessions-change-by-document-load.md`, which sent each member to the first
section in navigation order.

The sidebar now shows Animals, Money, Website and Admin, in that order, and a member lands on the first
section their role opens. By that rule alone a Content Editor would land on Transparency, because Money
comes before Website. No other role's landing would change.

`LANDING_FIRST` in `src/lib/security/adminSections.ts` tries Pets, Applications and FAQs before the
navigation order, so every role lands where it did before. Remove "/admin/faqs" from it to follow the
sidebar's order instead. `tests/unit/adminLanding.test.ts` holds each role to its landing.
