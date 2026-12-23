# What the volunteer form needs before it goes live

**Status:** open · opened 2026-12-23 · from #263

#263 stores volunteer applications, tells the staff inbox and deletes them after a month. No page sends
one until #264 adds the form and the coordinator's list. Before those go live:

1. **One application has to be seen arriving.** Nothing shows that staff email works in production: the
   mail provider has no verified domain, and whether `SHELTER_NOTIFICATION_EMAIL`, `EMAIL_FROM` and
   `NEXT_PUBLIC_APP_URL` are set is not recorded. Without the last one, links in emails go to
   `hopeforstrays.org`, whose certificate had expired on 2026-12-23. The test button in Settings proves
   little, because it reads its sender from the settings table. A failed alert and a month's silence
   delete an application nobody read, so send one real application, open the link in the email, and
   read it with the coordinator's own account.
2. **The deletion has to be seen running.** Once a deployment that holds `vercel.json` is live, the
   project's Cron Jobs page in Vercel should list `/api/cron/expired-volunteer-applications`. It runs
   between 3 and 4am in Malaysia. The free plan keeps logs for one hour and Observability for 12, so on
   the first day look at the route in Observability before about 3pm: it should show one call and no
   error. A run that fails is tried again only the next day, and nobody is told. The proof that does not
   expire comes later: no row in `volunteer_applications` is ever older than 33 days.
3. **A month can end before the next orientation.** The FAQ puts orientation on the first Saturday, and
   those are 35 days apart about a third of the time: someone who applies on 2 January 2027 is deleted
   by 3 February, before the orientation on 6 February. Six weeks would cover every gap. It is one
   number, `RETENTION_MS` in `src/lib/server/volunteerApplicationRepository.ts`. For the owner.
4. **The privacy notice.** `/privacy` names no purpose for volunteers' details and no period. To add
   with the form: "Contacting people who apply to volunteer, and arranging when they can help." and
   "We remove volunteer applications from our website about one month after we receive them. Emails and
   backup copies may be kept longer. If you join us, we keep your contact details while you volunteer."
   The page is in English only, and two law firms' guides say a notice has to be in Malay too.
5. **Consent for someone under 18.** There is no minimum age. The same guides say Malaysia's Personal
   Data Protection Regulations 2013, regulation 3(3), need a parent's or guardian's consent; the
   regulation itself was not read. Beside the form: "Under 18? Please ask your parent or guardian to
   send this form with their own contact details." On the box: "I am 18 or older, or I am the parent or
   guardian of the person who wants to volunteer. The shelter may keep these details and contact me
   about volunteering."
6. **The FAQ says 13 to 17.** It has to match "no minimum age". The live text is in the database, so it
   is changed in the FAQ editor as well as in `src/data/faqs.json`.

**Settles when:** each point is in the form, the notice, the FAQ or a decision entry, and points
1 and 2 have been seen to work.
