export type BulletinCategory =
  | "announcement"
  | "urgent_need"
  | "event"
  | "happy_tail"
  | "clinic";

export type BulletinTargetPage = "all" | "home" | "pets" | "bulletins";

export type BulletinMediaType = "image" | "video" | "none";

/**
 * One bulletin as the public feed renders it.
 *
 * The public projection, mirroring `FaqItem` against `FaqRecord` next door.
 *
 * `titleMs` and `contentMs` are always filled: `bulletinRepository.toBulletin`
 * puts the English where staff wrote no Malay, one field at a time. A card
 * picks a language and never checks for a missing translation.
 *
 * `publishedAt` is an ISO date string (`YYYY-MM-DD`) rather than a `Date`,
 * because it is a notice date that a card prints verbatim — not an instant. It
 * crosses a server/client boundary as a prop, and a `Date` would be serialised
 * and revived into whatever the viewer's timezone made of it, which is how a
 * clinic "this Saturday" becomes Friday for anyone west of the shelter.
 */
export interface Bulletin {
  id: string;
  title: string;
  titleMs: string;
  content: string;
  contentMs: string;
  category: BulletinCategory;
  targetPage: BulletinTargetPage;
  mediaType: BulletinMediaType;
  /** Absent unless it passed the host allow-list; see `@/lib/domain/bulletinMedia`. */
  mediaUrl?: string;
  /** Absent unless it passed the embed host allow-list. */
  videoEmbedUrl?: string;
  isPinned: boolean;
  publishedAt: string;
  authorName: string;
}

/**
 * One bulletin row exactly as stored, for the admin editor.
 *
 * The editor needs the unresolved Malay values — otherwise saving a notice that
 * has no translation would silently write the English copy into the Malay
 * column and freeze it there, so a later edit to the English would no longer
 * show through. Same reasoning as `FaqRecord`.
 *
 * `mediaUrl` and `videoEmbedUrl` are NOT filtered here. The editor must see the
 * value that is actually stored, including one a fixture or a hand-run
 * migration inserted past the action, or it cannot be corrected.
 */
export interface BulletinRecord {
  id: string;
  title: string;
  content: string;
  titleMs: string | null;
  contentMs: string | null;
  category: BulletinCategory;
  targetPage: BulletinTargetPage;
  mediaType: BulletinMediaType;
  mediaUrl: string | null;
  videoEmbedUrl: string | null;
  isPinned: boolean;
  isPublished: boolean;
  authorName: string;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}
