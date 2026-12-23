# What the volunteer form needs before and after it goes live

**Status:** open · opened 2026-12-23 · from #263, rewritten with #264

#263 stores volunteer applications, tells the staff inbox and deletes them after a month. #264 adds the
form, the list at `/admin/volunteers`, the privacy notice and the FAQ text. The form opens to the public
the moment #264 is live, so the owner decides when it is merged.

**Before the merge, the owner:**

1. In Vercel's Production settings: `RESEND_API_KEY` is set, `SHELTER_NOTIFICATION_EMAIL` is the address
   that owns the Resend account, `NEXT_PUBLIC_APP_URL` is the address the site is served from, and
   `EMAIL_FROM` does not exist. Until a domain is verified, Resend delivers only to the address that
   owns the account. Whether any of these is set is not recorded. Adoption alerts go to the same
   address, with applicants' home addresses, and once a domain is verified applicants may see it too:
   change it to a shelter inbox then (#468).
2. One morning before 3pm, in Vercel's Observability: `/api/cron/expired-volunteer-applications` shows
   one call and no error. It runs between 3 and 4am in Malaysia. A run that fails is tried again only
   the next day, and nobody is told.
3. Checks the Malay. The merge waits for the consent, under-18 and privacy sentences.
4. Tells whoever answers the shelter's WhatsApp number that the form is live. The form, its answer and
   `/privacy` send people there, and that person may have no account that opens the list. They pass on
   anybody who has waited two weeks or asks to see, correct or remove their details. Act only on a
   message from the phone number in the application. The list has no editing: to correct an application,
   delete it and ask the person to send a new one.

**The same day, after the merge, the owner:**

5. Sends one application, opens the link in the email, reads it in the list and deletes it. This is the
   first proof that staff email works in production: the test button in Settings reads its sender from
   the settings table, and the other emails do not. If only the email fails, change nothing and open
   the list by hand. If the form or the list fails, fix it forward. An older build has no list and still
   deletes.
6. Copies the new answer to "How do I sign up to volunteer" (`faq-014` in `src/data/faqs.json`) into the
   FAQ editor, in both languages. The live text is in the database.

**From then on:** the owner opens the list every Monday, email or no email, and answers people within
two weeks. A failed alert is never sent again. An application whose "Deleted on or after" date is
some days past means that the daily deletion has stopped.

**Not answered by anybody:**

- Whether orientation is still on the first Saturday and one four-hour shift a month is still asked. The
  FAQ answer kept both, because nobody has said that they changed.
- Whether a month is long enough. First Saturdays are 35 days apart about a third of the time: someone
  who applies on 2 January 2027 is deleted by 3 February, before the orientation on 6 February. Answering
  people within two weeks and keeping the details of those who are joining covers it. If that is not how
  it goes, `RETENTION_MS` in `src/lib/server/volunteerApplicationRepository.ts` is the one number.
- Whether `/privacy` has to be in Malay too, as two law firms' guides say. The page is in English only, and
  the form's Malay text says so beside the link.

**Settles when:** steps 1 to 6 are done, and the clean-up has been seen to delete an application.
