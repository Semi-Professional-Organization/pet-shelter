# A revoked session is refused however its cookie is spelled

**Decided:** 2026-12-23, by the owner (#294)

Next percent-decodes a cookie or query value before our code reads it, so a token with any character
written as `%XX` arrives as the issued one. #294 asked that whatever revokes a token key on the decoded
value, with a test that an encoded copy of a revoked token is refused.

- **Staff sessions meet it.** Since #408 a session is a database row, found by the decoded token, and
  signing out deletes it. `tests/unit/auth.test.ts` signs in, sends a fully encoded copy, signs out,
  and sees the copy refused.
- **Sponsor sessions and email-preference links are still signed tokens that nothing can revoke.** The
  owner chose not to build revocation for them. Whoever does must key on the decoded token, or on an id
  inside the payload, and never on the raw `Cookie` header or URL.
- The same goes for an access log, a firewall rule or a block list outside `src/`: matching the raw
  text of a request misses the encoded spellings.
