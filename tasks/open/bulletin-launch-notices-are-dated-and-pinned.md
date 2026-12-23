# The launch notices from August still lead the public feeds, and two are pinned

**Status:** open · opened 2026-10-14 · read again on the public site 2026-12-23 · decided, waiting
for an edit by staff

The four launch notices were seeded into production on 2026-10-15 and are ordinary rows now. On
2026-12-23 the two pinned ones, dated 2026-08-14 (a clinic "this Saturday") and 2026-08-12 (an urgent
foster appeal), still led the home page and `/bulletins`. A pinned notice sorts above everything else
until someone unpins, unpublishes or deletes it.

The owner decided on 2026-12-23, on issue #116:

- delete the clinic notice, and the test post dated 2026-12-14;
- unpublish the foster appeal unless it is still true;
- keep the other two only if they are still true;
- leave `src/data/bulletins.json` as it is. Production serves that file only when the table is
  missing, and the table exists.

This is an edit in `/admin/bulletins` by a Super Admin or a Content Editor, not a code change. The
public pages update at once.

**Settles when:** the home page and `/bulletins` no longer lead with notices from August.
