# Volunteer applications wait on some owner answers

**Status:** open · opened 2026-12-23 · from #263

#263 stores volunteer applications and emails the staff inbox. No page sends one until #264 adds the
form. These are not settled, and each should be before that form goes live:

1. **How long an application is kept.** Nothing deletes one. Access requests have the same gap
   (`access-requests-are-kept-with-no-retention-rule.md`).
2. **The privacy notice does not say why volunteers' details are used.** `/privacy` lists what is
   collected from volunteers, but its list of purposes covers adoption, donations and appointments. The
   consent text on the form should link to a notice that names this purpose.
3. **Who gets the email.** It goes to `SHELTER_NOTIFICATION_EMAIL`. Whether that inbox is read by the
   volunteer coordinator, and whether production can send to it, was not checked.
4. **Whether the form offers fostering.** #263 lists it, and the server accepts it. But
   `../decisions/2026-10-02-foster-uses-the-adoption-process.md` sends fosterers to the adoption
   application, so offering it here too would give them two routes.
5. **Consent for someone under 18.** There is no minimum age (owner, 2026-12-23), and the application
   does not ask for one. Two law firms' guides say Malaysia's Personal Data Protection Regulations 2013,
   regulation 3(3), need a parent's or guardian's consent to hold a minor's details; the regulation
   itself was not read. The consent text on the form can cover both cases: "I am 18 or older, or my
   parent or guardian agrees". Two pages still state an age: the FAQ (13 to 17 with a parent or
   guardian) and `/get-involved` (18, shown only with a Google Form link).

**Settles when:** each point has an answer that is in the form, the notice or a decision entry.
