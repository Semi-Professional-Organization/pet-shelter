# A future intake date is refused, and the intake date must be a real day

**Decided:** 2026-12-30, by the owner (future dates) · closes issue 547

The admin pet form has an Intake Date field, pre-filled with today, so staff can enter the day an
animal arrived and correct a wrong one. The owner chose to refuse a day that has not happened yet:
the intake date records an arrival, and the public page and medical timeline would otherwise show
events that have not happened. Staff add an animal when it arrives.

The form's own limit is today on the device's calendar. The schema allows one more day than UTC,
because the server runs in UTC and Malaysia is ahead of it. So the server alone can accept tomorrow.

**The schema now requires a real `YYYY-MM-DD` day.** It used to accept any four characters, because a
stricter rule would have left a pet with a malformed stored date impossible to edit. The field lets
staff correct such a date, so that reason is gone. Left loose, the date input would show the bad
value as blank and the save would send it back unchanged.

**What this costs.** A stored date that is malformed, impossible or in the future must be corrected
before that pet's next save. On 2026-12-23 production had 0 malformed dates in 8 pets. That query did
not look for impossible days such as `2024-02-30` or for future ones.

`2026-12-23-a-birthday-after-the-intake-date-stays-refused.md` stands. It asked for a line of help if
this field arrived, and the field has one: an animal born at the shelter uses its birth date.
