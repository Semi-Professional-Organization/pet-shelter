/**
 * Who a public notice may be signed by.
 *
 * A closed list, so an editor can sign as a team without being able to type a
 * colleague's name. The form sends a key from here, never a name, and the server
 * turns the key into the text stored in `authorName`.
 *
 * ceiling: a new team needs a code change and a deploy, and the database cannot
 * tell a team's name from a person's. Move the list to a table if the shelter
 * changes its teams often.
 */
export const BULLETIN_TEAM_BYLINES = {
  shelter: "Shelter Team",
  veterinary: "Veterinary Team",
  foster: "Foster Coordinator",
  adoption: "Adoption Coordinator",
} as const;

export type BulletinTeam = keyof typeof BULLETIN_TEAM_BYLINES;

/** A team, or the posting editor's own display name. */
export type BulletinByline = BulletinTeam | "self";

export const BULLETIN_TEAMS = Object.keys(BULLETIN_TEAM_BYLINES) as [BulletinTeam, ...BulletinTeam[]];

/**
 * The name to store on a new notice.
 *
 * No choice means the shelter: a personal name goes on a public page only when
 * its owner asks for that. A member with no display name is signed the same way,
 * and so is one whose name is an email address, which the page would publish. The
 * access-request and invite forms take any text as a name.
 *
 * ceiling: "contains an @" stands in for "is an email address". Refuse addresses
 * where names are entered if one ever needs an @.
 */
export function bylineForNewNotice(
  byline: BulletinByline | undefined,
  actorName: string | null | undefined
): string {
  if (byline === "self") {
    const name = actorName?.trim();
    return name && !name.includes("@") ? name : BULLETIN_TEAM_BYLINES.shelter;
  }
  return BULLETIN_TEAM_BYLINES[byline ?? "shelter"];
}

/**
 * The name an edit stores, or `undefined` to leave the notice's own byline.
 *
 * An edit may move a notice to a team, which is how a personal name comes off a
 * public page. It never signs with the editor's name: correcting a colleague's
 * notice must not make it yours. The form does not offer that choice on an edit,
 * so `"self"` arrives here only from a hand-made request.
 */
export function bylineForEdit(byline: BulletinByline | undefined): string | undefined {
  if (byline === undefined || byline === "self") return undefined;
  return BULLETIN_TEAM_BYLINES[byline];
}
