"use server";

import { revalidatePath } from "next/cache";
import {
  petEditSchema,
  petFormSchema,
  PetFormInput,
} from "@/lib/validations/pet";
import { Pet } from "@/types/pet";
import { buildNewPet, mergePetEdit, withStatus } from "@/lib/domain/petEdit";
import { normalizePetStatus } from "@/lib/domain/stateMachine";
import { getVerifiedSession } from "@/lib/security/dal";
import { verifyAdminSession } from "@/lib/security/adminSession";
import type { SessionUser } from "@/lib/security/session";
import { assertHasPermission, hasPermission, PERMISSIONS, UnauthorizedError } from "@/lib/security/rbac";
import {
  getServerPetsAsync,
  findServerPetByIdAsync,
  insertServerPet,
  updateServerPet,
  archiveServerPet,
} from "@/lib/server/petRepository";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import {
  diffNewGalleryImages,
  dispatchPetPhotoUpdate,
} from "@/lib/domain/photoUpdateDispatch";
import { photoNotificationSchema, PhotoNotificationInput } from "@/lib/validations/pet";
import { getServerApplicationsAsync } from "@/lib/server/applicationRepository";

/**
 * Public catalog query: every active, non-archived pet.
 *
 * It takes no filter. The gallery filters in the browser, over the whole list its tabs count, and
 * a filter here was a second copy of those rules, on a public endpoint, that no page used
 * (`tasks/decisions/2026-12-23-get-public-pets-takes-no-filter.md`).
 */
export async function getPublicPets(): Promise<Pet[]> {
  const allPets = await getServerPetsAsync();
  return allPets.filter((p) => !p.isArchived);
}

/**
 * Backward-compatible alias for getPublicPets
 */
export async function getPets(): Promise<Pet[]> {
  return getPublicPets();
}

/**
 * Admin catalog query: includes all pets (archived and active) with linked application counts.
 *
 * Guarded because /admin/pets is a Server Component that calls this directly.
 * The admin layout is a client component and hides the table until its session
 * effect resolves, but server-component output is serialised into the RSC
 * flight payload regardless of whether the layout mounts it — so without this
 * check an anonymous request to /admin/pets received the whole inventory,
 * archived animals and application counts included. Authorization belongs as
 * close to the data as possible; the route-level 403 is a separate concern.
 */
export async function getAdminPets(): Promise<(Pet & { applicationCount: number })[]> {
  const session = await getVerifiedSession();
  assertHasPermission(session, PERMISSIONS.MANAGE_PETS);

  const allPets = await getServerPetsAsync();
  const apps = await getServerApplicationsAsync();

  return allPets.map((pet) => {
    const petApps = apps.filter(
      (a) => a.petId === pet.id || a.petName.toLowerCase() === pet.name.toLowerCase()
    );
    return {
      ...pet,
      applicationCount: petApps.length,
    };
  });
}

/**
 * Public profile read: an archived animal is not found.
 *
 * `getPublicPets` has filtered archived rows since it was written, but this — the reader behind
 * `/pets/[id]`, its only production caller — did not, so a soft-deleted animal kept its public
 * page and stayed reachable by direct link and by anything holding the old URL. Archiving is the
 * shelter's "take this down" action, and it was only taking down the grid.
 *
 * The repository stays unfiltered on purpose: its readers are what the update and archive
 * mutations read with, and they must see the row they are about to write.
 */
export async function getPetById(id: string): Promise<Pet | null> {
  // `findServerPetByIdAsync`, not `findServerPetById`. The synchronous reader only searches the
  // in-memory mirror, which a cold process initialises from `src/data/pets.json` — so an archive
  // performed in another instance was invisible here, and the guard below read `isArchived` off
  // a fixture. The same read also 404'd any animal that exists only in the database. The
  // catalogue beside it has always gone through the async path (`getServerPetsAsync`); this is
  // the single-animal read catching up with it.
  //
  // And an exact id match, not just a found one. The database lookup is case-sensitive; the
  // in-memory fallback it drops to when that lookup finds nothing is not. So `/pets/PET-001`
  // missed Postgres, fell through to the mirror, matched fixture `pet-001` — unarchived there —
  // and served an animal the database had archived. Refusing any result whose id is not exactly
  // the one requested makes both readers agree without assuming anything about id casing.
  //
  // The exact-id guard still earns its place, but it is no longer the only thing standing
  // between this page and the fixture. A database that answers "no such row" for an id that
  // *is* in `pets.json` used to fall through and publish the demo animal; the repository now
  // returns null for that, and reaches the mirror only from its `catch` or with no database
  // configured (`tasks/decisions/2026-09-22-a-pet-the-database-lacks-is-a-missing-pet.md`).
  // Two routes to the mirror remain — no database configured, and a non-strict outage, whose
  // `catch` also returns `findServerPetById(id)` — and on both the mirror's lookup lowercases.
  // The guard below is what refuses `/pets/PET-001` there. Be precise about what that buys:
  // it refuses a *case-variant* of a fixture id, and nothing more. `/pets/pet-001`, spelled
  // exactly as `pets.json` spells it, satisfies `pet.id === requested` and is served from the
  // fixture on either route. That residual is deliberate for a page, and only for a page: the
  // public adoption and sponsorship writes read with `findPetForWriteAsync` instead
  // (`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`); the
  // admin edits and the archive further down read with `readPetForEdit`, which refuses an
  // unreadable database, and their writes refuse a failure the database reports (#204). So: do not
  // delete this guard on the grounds that the repository "returns null now" — it does not, on
  // those two paths — and do not read it as closing them.
  const requested = id.trim();
  const pet = await findServerPetByIdAsync(requested);
  if (!pet || pet.id !== requested || pet.isArchived) return null;
  return pet;
}

/**
 * The actor to attribute a privileged pet mutation to.
 *
 * `verifyAdminSession()` returns the member it authorized, so the audit row
 * names the same person the permission check passed.
 *
 * Asks for MANAGE_PETS specifically rather than "is an operator", so a
 * CONTENT_EDITOR cannot reach the pet mutations.
 */
async function getAdminActorOrThrow(): Promise<SessionUser> {
  const principal = await verifyAdminSession(PERMISSIONS.MANAGE_PETS);
  if (principal) return principal;

  // Nothing authorized this, in any environment. There was a
  // `NODE_ENV === "production"` guard around this throw, which meant every
  // other build -- `next dev` on a LAN, a preview deployment, a container
  // that leaves NODE_ENV unset, CI -- handed an unauthenticated caller an
  // ADMIN principal and let all five mutations below proceed. The typed
  // error is what the rest of the RBAC layer raises; the message is kept
  // verbatim because it reaches the admin UI through each action's catch.
  // See docs/archives/tasks/URGENT_NONPRODUCTION_ADMIN_BYPASS.md.
  throw new UnauthorizedError("Unauthorized: Admin authorization required");
}

/** A status write that matched no row: see `updateServerPet`. */
const PET_CHANGED_WHILE_SAVING = "This pet was changed or removed while saving. Reload and try again.";

/**
 * The starting copy for an admin edit or status change, read from the database.
 *
 * Not `findServerPetById`: that is this instance's mirror, which on a cold instance is
 * `src/data/pets.json` and on any instance can be older than another instance's write, and every
 * column the edit did not touch used to be written back from it. When the database cannot be
 * read this throws `PetStoreUnavailableError` (caught by the action, which reports a failure)
 * rather than answering from the mirror. With no database configured the mirror is the whole
 * store, as everywhere else.
 *
 * The id must be the stored id verbatim. The database lookup trims, and the mirror's lowercases
 * as well, so `" pet-009"` or `"PET-009"` used to resolve to `pet-009` while the write beside it
 * matched nothing and the action still reported success.
 */
async function readPetForEdit(id: string): Promise<Pet | null> {
  const pet = await findServerPetByIdAsync(id, { onOutage: "refuse" });
  return pet && pet.id === id ? pet : null;
}

/**
 * What the admin's table or form showed when the change was made, sent back so the server can tell
 * a stale screen from a current one. Optional for other callers; the admin table always sends it.
 *
 * `status` is compared by every write that takes this (#291). `updatedAt` is the version an edit
 * form opened with, compared by `updatePet` only (#335). `null` says the animal had none, as the
 * bundled animals an outage shows; leaving the key out, as a page loaded before this check
 * existed does, skips the version check.
 */
export type ExpectedPetState = { status: Pet["status"]; updatedAt?: string | null };

/**
 * An admin write's answer. `data` is the animal as stored after the write, version included, and
 * `current` the animal as stored now, sent with a refusal because the screen was stale: the table's
 * row takes either whole, or the admin's next edit would start from an old copy.
 */
export type PetWriteResult =
  | { success: true; data: Pet; error?: undefined; current?: undefined }
  | { success: false; error: string; data?: undefined; current?: Pet };

/** A refused edit: somebody saved the animal after this form opened (#335). */
const PET_CHANGED_SINCE_OPENED =
  "This animal was changed after you opened this form. Nothing was saved. Copy what you need, then close the form and open it again.";

/** Whether an edit form opened from an older copy of the animal than the one stored now. */
function openedFromOldCopy(existing: Pet, expected: ExpectedPetState | undefined): boolean {
  if (!expected || expected.updatedAt === undefined || !existing.updatedAt) return false;
  return expected.updatedAt !== existing.updatedAt;
}

/**
 * Why a write from a stale screen is refused, or `null` when the screen was current.
 *
 * The server reads the animal at the start of each request, and its write matches only the status
 * it read, so a change *between that read and the write* was already refused. A change made
 * *before the click* was not: an approval set Adopted, an admin whose table still said Available
 * picked Available, and Adopted → Available being a legal move, the approval was undone. Compared
 * through `normalizePetStatus`, so the legacy "Rehabilitation" spelling matches its canonical one.
 */
function staleScreenError(existing: Pet, expected: ExpectedPetState | undefined): string | null {
  if (!expected) return null;
  if (normalizePetStatus(expected.status) === normalizePetStatus(existing.status)) return null;
  return `This pet's status changed to ${existing.status} since your screen loaded it. Reload and try again.`;
}

export async function createPet(
  data: PetFormInput
): Promise<PetWriteResult> {
  try {
    const actor = await getAdminActorOrThrow();
    const validated = petFormSchema.parse(data);

    // `buildNewPet`, shared with the admin table's row: it states a new record's defaults, derives
    // `age` and `ageCategory` from the birthday, and stores an empty QR as null.
    // The id is minted here and nowhere else: the admin table swaps its optimistic row for the
    // returned pet, so it edits by the id the database stored (#304). A UUID, not `Date.now()`,
    // which two creates in one millisecond shared, and the insert then refused (#297).
    const newPet = buildNewPet(`pet-${crypto.randomUUID()}`, validated);

    const stored = await insertServerPet(newPet, actor);

    revalidatePath("/pets");
    revalidatePath("/admin/pets");
    revalidatePath("/");

    return { success: true, data: stored };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create pet record";
    return { success: false, error: msg };
  }
}

/**
 * Whether to notify this animal's supporters about photos added by this save,
 * plus an optional caregiver note quoted in the email.
 *
 * Explicit opt-in at the API level: the admin form defaults the checkbox to
 * checked, but no other caller of `updatePet` can mail supporters by accident.
 * Honoured only for a member who also holds SEND_SHELTER_EMAIL (#274).
 * Validated with `photoNotificationSchema` — Server Action arguments are
 * untrusted input, and this one reaches both the email body and the audit
 * metadata column.
 */
export type PhotoNotificationOptions = PhotoNotificationInput;

export async function updatePet(
  id: string,
  data: PetFormInput,
  notification?: PhotoNotificationOptions,
  expected?: ExpectedPetState
): Promise<PetWriteResult> {
  try {
    const actor = await getAdminActorOrThrow();
    // `petEditSchema`, not `petFormSchema`: the same rules with no defaults, so a key the caller
    // left out stays absent and `mergePetEdit` keeps the stored value for it. With the defaults,
    // an omitted gallery, QR or `featured` was written as a reset (#212). Neither schema carries
    // the archive pair, which only `toggleArchivePet` sets.
    const validated = petEditSchema.parse(data);
    const existing = await readPetForEdit(id);

    if (!existing) {
      return { success: false, error: "Pet not found" };
    }

    // The form submits every field, so saving it over a newer copy would put old values back
    // (#335). Checked first: an approval also moves the version, and this message fits a form.
    if (openedFromOldCopy(existing, expected)) {
      return { success: false, error: PET_CHANGED_SINCE_OPENED, current: existing };
    }
    // A form opened before an approval must not write its old status over Adopted (#291).
    const stale = staleScreenError(existing, expected);
    if (stale) return { success: false, error: stale, current: existing };

    // Saving needs only MANAGE_PETS; mailing supporters needs SEND_SHELTER_EMAIL as well (#274).
    // Without it the option is ignored whole, not refused, so the save still goes through.
    const parsedNotification = notification && hasPermission(actor, PERMISSIONS.SEND_SHELTER_EMAIL)
      ? photoNotificationSchema.safeParse(notification)
      : null;

    if (parsedNotification && !parsedNotification.success) {
      // Surfaced rather than silently dropped: the admin wrote a note that will
      // not be sent, and needs to know before walking away.
      return {
        success: false,
        error:
          parsedNotification.error.issues[0]?.message ||
          "Invalid sponsor notification options",
      };
    }

    const notify = parsedNotification?.data;
    const wantsNotification = notify?.notifySponsors === true;

    // Captured before the write: the dispatcher compares against the gallery as
    // it stood, not as it is about to stand. `existing` is the database's copy
    // (see `readPetForEdit`), not the in-memory mirror, which reflects only this
    // instance's own writes and would make another instance's photos look new again.
    const previousGallery = [...(existing.galleryImages || [])];

    // Nested history is replaced only when the payload carries it: an absent key means "not
    // touched", and only a submitted list (an explicit `[]` included) replaces the stored rows. The
    // admin edit dialog manages neither collection and sends neither key, so treating omission as
    // "clear" deleted every clinical event and progress update on any ordinary edit (issue #107).
    const replaceHistory = {
      updates: validated.updates !== undefined,
      medicalTimeline: validated.medicalTimeline !== undefined,
    };

    // The one merge rule, shared with the admin table's row (`src/lib/domain/petEdit.ts`): an absent
    // key keeps the stored value, rehabilitation fields follow the form, and age is re-derived.
    // It carries the stored history for a collection the edit omits; `updateServerPet` rewrites
    // only the collections `replaceHistory` names and fills the rest from its mirror, as before.
    const updated = mergePetEdit(existing, validated);

    const stored = await updateServerPet(id, updated, actor, replaceHistory, {
      baseline: existing,
    });
    if (!stored) {
      // Deleted, or changed in any way, between the read and the write. Answered as the check above
      // answers, so the text is kept and the form opened next starts from the animal as it stands.
      const current = await readPetForEdit(id);
      return current
        ? { success: false, error: PET_CHANGED_SINCE_OPENED, current }
        : { success: false, error: "Pet not found" };
    }

    // Only *newly added* gallery photos trigger supporter mail. Saving the form
    // after editing a description, or reordering the existing gallery, notifies
    // nobody.
    const newPhotos = diffNewGalleryImages(previousGallery, updated.galleryImages);

    if (wantsNotification && newPhotos.length > 0) {
      // Deferred with `after()` so the admin save returns immediately while the
      // fan-out runs on an invocation the platform keeps alive.
      scheduleAfterResponse(() =>
        dispatchPetPhotoUpdate({
          petId: id,
          petName: updated.name,
          newImageUrls: newPhotos,
          caption: notify?.caption,
          notifySponsors: true,
          petIsArchived: updated.isArchived,
          actorEmail: actor.email,
        })
      );
    }

    revalidatePath("/pets");
    revalidatePath(`/pets/${id}`);
    revalidatePath("/admin/pets");
    revalidatePath("/");

    return { success: true, data: stored };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update pet record";
    return { success: false, error: msg };
  }
}

/**
 * Soft delete or restore an animal record
 */
export async function toggleArchivePet(
  id: string,
  archive: boolean
): Promise<PetWriteResult> {
  try {
    const actor = await getAdminActorOrThrow();
    // Read as the edits read: from the database, refused in an outage, and by the stored id
    // verbatim, so a padded or miscased id is "not found" rather than archived by another (#292).
    const existing = await readPetForEdit(id);
    const stored = existing ? await archiveServerPet(existing, archive, actor) : null;
    if (!stored) {
      return { success: false, error: "Pet not found" };
    }

    revalidatePath("/pets");
    revalidatePath(`/pets/${id}`);
    revalidatePath("/admin/pets");
    revalidatePath("/");

    return { success: true, data: stored };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to archive pet";
    return { success: false, error: msg };
  }
}

/**
 * Soft delete (archive) pet
 */
export async function deletePet(id: string): Promise<PetWriteResult> {
  return toggleArchivePet(id, true);
}

export async function updatePetStatus(
  id: string,
  status: Pet["status"],
  expected?: ExpectedPetState
): Promise<PetWriteResult> {
  try {
    const actor = await getAdminActorOrThrow();
    const existing = await readPetForEdit(id);
    if (!existing) {
      return { success: false, error: "Pet not found" };
    }

    // A table that showed Available when an approval had already set Adopted (#291).
    const stale = staleScreenError(existing, expected);
    if (stale) return { success: false, error: stale, current: existing };

    // A status change replaces no history. It writes the status column, and clears the
    // rehabilitation fields when the new status is not rehabilitation (#208).
    const stored = await updateServerPet(id, withStatus(existing, status), actor, {}, {
      columns: "status",
      baseline: existing,
    });
    if (!stored) {
      // The write is conditional on the status read above, so this is a row deleted or a status
      // changed (an approval, another admin) between that read and the write. One message covers
      // both. A table already stale when the admin clicked is refused above instead.
      const current = (await readPetForEdit(id)) ?? undefined;
      return { success: false, error: PET_CHANGED_WHILE_SAVING, current };
    }

    revalidatePath("/pets");
    revalidatePath(`/pets/${id}`);
    revalidatePath("/admin/pets");
    revalidatePath("/");

    return { success: true, data: stored };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update pet status";
    return { success: false, error: msg };
  }
}
