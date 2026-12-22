# The Home Visit milestone has a coordinator control, not yet seen lighting on the live portal

**Status:** open · opened 2026-09-08 · narrowed 2026-12-17, when the control shipped

The public tracking portal renders five milestones, and `homeVisitAt` on `adoption_applications`
is what lights the fourth. Until 2026-12-16 nothing called `recordApplicationHomeVisit` in
`src/actions/applications.ts`, the action that writes it, so the step could not light for a real
application.

**The control exists now.** `ApplicationDetailDialog` has a Home Visit tab, shown to members who
may review applications, which calls `recordApplicationHomeVisit({ applicationId, homeVisitDate,
homeVisitTime })` and shows the action's error when it refuses. What has been observed:

- the tab and its call, in `tests/components/ApplicationReviewControls.test.tsx`, against a mocked
  action;
- the action against a real PostgreSQL server, in
  `tests/integration/db/applications.postgres.test.ts`: it writes `homeVisitAt`, and the tracking
  lookup then answers with the `HOME_VISIT` milestone.

What has not: the fourth step lighting on the deployed `/applications/track` page for a real
application. No test renders that page from a recorded visit, and no deployed page has been looked
at since the control shipped.

Related: `tasks/decisions/2026-09-08-interview-and-home-visit-are-milestones-not-statuses.md`
explains why this is a timestamp rather than an `ApplicationStatus` member.

**Settles when:** a home visit recorded from the admin application view on the deployed site is
observed lighting the fourth milestone on that application's tracking page.
