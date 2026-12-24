# Supporters a photo update did not reach are only counted

**Status:** open · opened 2026-12-24 · from code-review pass 1 of pull request #510, confirmed by reading

A photo update stops starting sends after 45 seconds (#440) and counts the rest as `notAttempted`. That
takes more than about 30 supporters of one animal and a mail provider that does not answer.

1. **The entry says how many, not who.** A failed send has its own EMAIL_FAILED entry. A supporter who
   was not attempted has none, so staff must work out who was missed from the sponsor list.
2. **Trying again soon does nothing and says nothing.** The result is kept for ten minutes under the
   animal and its photos (`withIdempotency`). Removing the photo and adding it again in that time
   returns the kept result on the same server: no email and no audit entry. A send that failed has
   always been treated this way. After ten minutes everybody is emailed, those already reached included.

**Settles when:** a second try reaches only the supporters who were missed, or the owner decides the
count is enough.
