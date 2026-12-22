# A home visit can be recorded before it happens

**Status:** ASSERTED · opened 2026-12-22 · raised by review round 10 of PR #334, read in the code

The review dialog's Home Visit tab says to record a visit once it has taken place, but neither the
form nor `recordHomeVisitSchema` refuses a future date. A coordinator who uses it to book next
week's visit, as the neighbouring tab books a meeting, marks the applicant's Home Visit step as
reached. The tab's default, today at 10:00, is itself in the future before ten.

The action accepted future dates before PR #334 gave it a caller. Refusing them needs the shelter's
clock rather than the server's UTC.

**Settles when:** a future visit is refused in the form and the action, compared in the shelter's
time zone, or a decision says a planned visit may be recorded.
