# The coordinator reads and deletes volunteer applications

**Decided:** 2026-12-23 · #264, the form and the list

By the owner, answering the plan's questions:

- **Under 18, a parent or guardian sends the form and comes along.** There is no minimum age. The parent
  writes "under 18" in the note, because the table has no field for it and one would need a migration.
- **`/privacy` gives the shelter's WhatsApp number instead of privacy@hopeforstrays.org**, which does not
  reach the owner. The words "our Data Protection Officer" went with it, because nothing in the
  repository names such a person. #468 asks for an address that somebody reads.

By the build, and open to change:

- **`REVIEW_APPLICATIONS` opens the list and deletes from it**: the coordinator and Super Admins. Deleting
  an adoption application needs a Super Admin. Here the coordinator is the one asked to remove
  somebody's details, and the row would go within a month anyway. The audit entry holds the id only,
  since a copy of the details would outlive the deletion.
- **No switch to hide the form.** It opens when the pull request is merged. A Vercel setting needs a
  deployment to change, as a merge does, and a setting in the database needs a new column.
- **The list hides nothing**: no limit, and rows past their month are shown. A limit would hide real
  people behind junk. Hiding old rows would hide that the daily deletion had stopped.
- **One sentence for each field and one for any failure.** The server answers in English and the form is
  in two languages, so its text is not shown. "Too many tries" and "database down" therefore read the
  same, and both ask the person to wait a few minutes.
- **No "contacted" mark, reply email, export or search.** Deleting the application is the mark.
