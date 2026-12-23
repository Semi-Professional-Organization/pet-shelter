# The bulletin editor offers "Adoption directory", but that page shows no notices

**Status:** open · opened 2026-12-23 · read at `4f08a018`

In `/admin/bulletins`, "Show on" offers "Adoption directory + Bulletins page"
(`BULLETIN_TARGET_PAGE_LABELS` in `src/lib/presentation/bulletinPresentation.ts`). The adoption
directory, `/pets`, stopped showing notices on 2026-10-29 (`0b542f5c`, #226). An editor who picks
that option reaches `/bulletins` only, and nothing says so. "Every feed" has the same gap: it reaches
the home page and `/bulletins`.

The intro on `/admin/bulletins` (`src/app/admin/bulletins/page.tsx`) also tells editors that notices show
there. Comments still say there are three public feeds, among them `BULLETIN_PATHS` in
`src/actions/bulletins.ts`, the header of `src/components/features/bulletins/BulletinFeed.tsx` and
the index note on the `Bulletin` model in `prisma/schema.prisma`.

Two ways to settle it: show pets-targeted notices on `/pets` again, or stop offering the target. The
second leaves an enum value in the database that existing notices may hold (one launch notice does),
so the form must still be able to show it.

**Settles when:** either `/pets` shows the notices aimed at it, or the editor no longer offers a page
that does not show them.
