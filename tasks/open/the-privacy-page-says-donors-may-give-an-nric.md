# The privacy page says that donors may give an NRIC

**Status:** open · opened 2026-12-23

Section 2 of `src/app/privacy/page.tsx` lists, for donors and sponsors, "if you provide it, your
NRIC / Passport / SSM number". No donation or sponsorship form asks for one: the shelter cannot
issue a tax receipt (#239), and the field and its columns are gone (#251, #253). A number that a
donor still posts is dropped.

The page is the shelter's PDPA notice, so its wording is the owner's to approve.

**Settles when:** the owner approves the donor line without the number, and the page says it.
