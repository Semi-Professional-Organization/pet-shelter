# A setting handed to a library fails the way the library fails

**Learned:** 2026-12-23

Better Auth asks for a base URL, and `NEXT_PUBLIC_APP_URL` was there to give. Until then a typo in it broke
links in emails. Better Auth refuses to start on an address without a scheme, so the same typo would have
stopped every staff sign-in, and the log would have named the library and not the setting. Nothing we
serve comes from that URL. Five kinds of test and 155 mutations had passed: each gave the setting a good
value or none. A reviewer found it by asking what a bad one does.

**Rule:** before passing an existing setting to new code, ask what a wrong value does there that it did not
do before. If the new code does not need the real value, give it a constant. If it does, test it with the
value people actually mistype, not only with none.
