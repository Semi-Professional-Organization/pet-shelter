# Bulletin bylines are a fixed list of teams, or the editor's own name by choice

**Decided:** 2026-12-23, by the owner, on issue #115

Settles `tasks/open/bulletin-bylines-publish-staff-names.md`. Changes one rule of
`tasks/decisions/2026-09-22-bulletins-get-a-server-side-store.md`, "The byline is taken, not given":
until now every notice was signed with the posting editor's display name, on public pages, and
nobody could sign as a team.

## What was decided

- A new notice is signed "Shelter Team" unless the editor chooses otherwise. A personal name goes on
  a public page only when the person posting picks "My name". A blank name, or one with an "@" in it,
  is signed "Shelter Team", so an email address is never published.
- The teams are the four already on the site: Shelter Team, Veterinary Team, Foster Coordinator and
  Adoption Coordinator.
- Anyone who can post may sign as any of them. The audit log records the person and the byline.
- Notices already published are not changed by code. Staff change one by editing it and choosing a
  team. An edit never offers "My name", so correcting a colleague's notice still does not make it
  yours.

## How, and what it gives up

The list is code, in `src/lib/domain/bulletinBylines.ts`. The form sends a key and the server turns
it into the text it stores, so the old protection holds: no editor can type a colleague's name.

`authorName` was already plain text, so this needed no migration. In exchange:

- the database does not refuse a name outside the list, and cannot tell a team from a person;
- a new or renamed team needs a deploy, and a rename does not reach notices already posted;
- team names show in English on the Malay site.

A lookup table is the way out if the shelter starts changing its teams often.
