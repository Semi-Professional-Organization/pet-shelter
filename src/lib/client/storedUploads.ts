/**
 * The admin's uploaded photos, as the pet form and the admin table remove them.
 *
 * Only `/uploads/` files are this app's to delete: the local storage provider serves them from
 * `public/uploads/`, and `DELETE /api/upload` takes their file name. Any other URL (a remote
 * placeholder, say) is left alone, as it always was.
 *
 * When a file may be deleted is the point of this module (#273). A file uploaded during the current
 * opening of the form and removed before the form is sent was never saved anywhere, so it goes at
 * once. A file the
 * stored record holds goes only after the server has confirmed a save that dropped it: deleting it
 * on "Remove image" left a cancelled form, or a save the server refused, pointing at a missing file.
 */

const UPLOAD_PREFIX = "/uploads/";

/** True for a file this app stores and may delete. */
export function isStoredUpload(url: string | null | undefined): url is string {
  return typeof url === "string" && url.startsWith(UPLOAD_PREFIX) && url.length > UPLOAD_PREFIX.length;
}

/**
 * Asks the server to delete one stored upload. Fire and forget: a failure leaves an orphaned file,
 * never a record pointing at a missing one.
 */
export function deleteStoredUpload(url: string): void {
  if (!isStoredUpload(url)) return;
  const filename = url.slice(UPLOAD_PREFIX.length);
  fetch(`/api/upload?filename=${encodeURIComponent(filename)}`, { method: "DELETE" }).catch(() => {});
}

/**
 * The stored uploads a saved edit dropped: in `before` (the record as the form opened it) and not
 * in `after` (what the save submitted). A file still referenced anywhere in `after`, as the primary
 * photo or in the gallery, is kept.
 */
export function droppedStoredUploads(
  before: readonly (string | null | undefined)[],
  after: readonly (string | null | undefined)[]
): string[] {
  const kept = new Set(after.filter(isStoredUpload));
  return [...new Set(before.filter(isStoredUpload))].filter((url) => !kept.has(url));
}
