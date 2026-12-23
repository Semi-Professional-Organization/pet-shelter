import initialPetsData from "@/data/pets.json";
import { Pet } from "@/types/pet";
import { isKnownPetStatus, validatePetTransition } from "@/lib/domain/stateMachine";
import { recordAuditLog } from "@/lib/domain/auditLog";
import { SessionUser } from "@/lib/security/session";
import { prisma } from "@/lib/server/prisma";
import {
  handlePersistenceError,
  handleReadFailure,
  isDatabasePersistent,
  isRecordNotFound,
  isStrictPersistence,
  type OnOutage,
} from "@/lib/persistenceMode";
import { withDerivedAge } from "@/lib/domain/petAge";
import { withStatus } from "@/lib/domain/petEdit";
import { isRehabilitationStatus } from "@/lib/validations/pet";
import {
  DbPetRecord,
  buildPetCreatePayload,
  buildPetUpdatePayload,
  mapDbPetToPet,
  assertKnownPetStatus,
  toDbPetStatus,
  versionOf,
  type PetHistoryReplacement,
} from "./petMappers";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { registerStateReset } from "@/lib/stateResets";

/**
 * Pet reads and writes over the repository layer.
 *
 * Ordering invariant for every write path: **database first, mirror second.**
 * The in-memory fixture store is a fallback read source, never a source of
 * truth — it is only mutated *after* the database confirms the write (or when
 * no database is configured). A cache entry can therefore never describe a
 * state the database refused.
 *
 * Deterministic storage strategy:
 * - When DATABASE_URL is set / active: pure Prisma persistence with ACID guarantees.
 * - When offline / test mode: isolated in-memory fixture store for fast zero-dependency runs.
 */

const PET_INCLUDE = {
  updates: { orderBy: { date: "asc" as const } },
  medicalTimeline: {
    orderBy: { date: "asc" as const },
    include: { vet: true },
  },
} as const;

function freshPets(): Pet[] {
  // Ages are recomputed on load: the fixture's stored `age` strings are frozen prose and rot
  // against the calendar, so the fallback store would otherwise disagree with the DB path (PS-114).
  return (structuredClone(initialPetsData) as Pet[]).map((pet) => withDerivedAge(pet));
}

let serverPets: Pet[] = freshPets();

/** Test-only. Registered below for the test harness. */
export function resetPets(): void {
  serverPets = freshPets();
}

registerStateReset("pets", resetPets);

export function getServerPets(): Pet[] {
  return serverPets;
}

/**
 * Lists all pets.
 *
 * An empty result is a *valid answer* — a freshly provisioned or fully archived
 * database genuinely has no pets — and is returned as `[]` rather than treated
 * as a failure. Only a thrown query error falls back, via the shared decision
 * point, to the in-memory store, and only for a caller that did not ask to be
 * refused instead ({@link OnOutage}).
 */
export async function getServerPetsAsync({
  onOutage = "mirror",
}: { onOutage?: OnOutage } = {}): Promise<Pet[]> {
  try {
    const dbPets = await prisma.pet.findMany({
      orderBy: { createdAt: "desc" },
      include: PET_INCLUDE,
    });
    const pets = dbPets.map((row) => mapDbPetToPet(row as unknown as DbPetRecord));
    serverPets = pets;
    return pets;
  } catch (err) {
    handleReadFailure("Prisma pet query", err, onOutage);
    return serverPets;
  }
}

/**
 * The database could not be asked about an animal, by a caller that must not be
 * answered from the mirror. Carries the underlying error as `cause`.
 */
export class PetStoreUnavailableError extends Error {
  readonly cause?: unknown;
  constructor(id: string, cause?: unknown) {
    // JSON-quoted: the id is caller-supplied, so a newline in it cannot forge a log line.
    super(`Could not read pet ${JSON.stringify(id)} from the database`);
    this.name = "PetStoreUnavailableError";
    this.cause = cause;
  }
}

/**
 * A pet write the database did not confirm, with a database configured. Nothing was saved, and the
 * mirror and the audit log were left alone. Carries the underlying error as `cause`; the message is
 * what staff see, so it names no host or query.
 */
export class PetWriteFailedError extends Error {
  readonly cause?: unknown;
  constructor(cause?: unknown) {
    super("The database did not confirm this change, so nothing was saved. Try again in a moment.");
    this.name = "PetWriteFailedError";
    this.cause = cause;
  }
}

/**
 * The catch of every pet write. With a database configured, a failure is refused rather than
 * swallowed: the write is not mirrored and not audited, and the action reports it. Archiving is the
 * shelter's "take this down" action, so an archive lost in an outage used to leave the animal up
 * while staff believed it was down (#204). Strict persistence rethrows the query's own error.
 *
 * With no database configured the mirror is the whole store, and `handlePersistenceError` keeps the
 * offline behaviour: the write lands in memory.
 */
function failWrite(context: string, id: string, err: unknown): void {
  if (!isDatabasePersistent()) {
    handlePersistenceError(context, err, "write");
    return;
  }
  if (isStrictPersistence()) throw err;
  // JSON-quoted: the id is caller-supplied, so a newline in it cannot forge a log line.
  console.error(
    `[Database Store] ${context} failed for ${JSON.stringify(id)}; nothing was saved:`,
    describeFailureWithoutValues(err)
  );
  throw new PetWriteFailedError(err);
}

/**
 * The outage answer for a read that must not come from the mirror: log, and
 * refuse with {@link PetStoreUnavailableError}. Strict
 * persistence rethrows the query's own error, as `handlePersistenceError` does.
 */
function refuseUnreadable(id: string, err: unknown): never {
  if (isStrictPersistence()) throw err;
  console.error(
    `[Database Store] Pet read failed for ${JSON.stringify(id)}:`,
    describeFailureWithoutValues(err)
  );
  throw new PetStoreUnavailableError(id, err);
}

/**
 * Reads one animal with its history, falling back to the mirror when the
 * database cannot answer — unless the caller passes `onOutage: "refuse"`.
 *
 * **"No such row" is an answer, not an outage.** A successful query that found
 * nothing returns `null`; the mirror is reached only when the query *threw*, or
 * when no database is configured at all.
 *
 * That is the same *policy* `getServerPetsAsync` above and `getServerFaqsAsync`
 * follow — an empty result is an answer — but not the same trigger, and the
 * difference is worth knowing before you copy one into the other. Those two
 * always issue their query and reach the fixture only from `catch`. This one is
 * additionally gated on `isDatabasePersistent()`, because a single-row read has
 * a third case they do not: no database configured at all, where there is
 * nothing to ask and the mirror is the whole store.
 *
 * **`onOutage`.** With the default `"mirror"`, a non-strict outage is answered
 * from the mirror, which is seeded from `src/data/pets.json`, so for a fixture
 * id this returns the demo animal, and for a real one often `null`. With
 * `"refuse"` the `catch` logs and throws {@link PetStoreUnavailableError}
 * instead, as {@link findPetForWriteAsync} does. The public profile asks for
 * that because Next.js saves the page
 * (`tasks/decisions/2026-12-23-a-failed-read-is-not-shown-as-records.md`), and the
 * admin edit and status change because a write must not start from the mirror;
 * they need the history this read joins, where the public adoption and
 * sponsorship paths use {@link findPetForWriteAsync}
 * (`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`).
 * Strict persistence rethrows the query's own error under either option.
 *
 * It used to fall through to the mirror on both exits, which published demo
 * data: an id present in `src/data/pets.json` but absent from a populated
 * database was served at its exact URL. Pinned by
 * `tests/integration/petMissingRowIsAnAnswer.test.ts`;
 * `tasks/decisions/2026-09-22-a-pet-the-database-lacks-is-a-missing-pet.md`
 * carries the reasoning.
 */
export async function findServerPetByIdAsync(
  id: string,
  { onOutage = "mirror" }: { onOutage?: OnOutage } = {}
): Promise<Pet | null> {
  const norm = id.trim().toLowerCase();
  if (isDatabasePersistent()) {
    const remember = (row: unknown): Pet | null => {
      if (!row) return null;
      const pet = mapDbPetToPet(row as DbPetRecord);
      serverPets = [pet, ...serverPets.filter((p) => p.id.toLowerCase() !== norm)];
      return pet;
    };
    let row;
    try {
      row = await prisma.pet.findUnique({
        where: { id: id.trim() },
        include: PET_INCLUDE,
      });
      // `"mirror"` maps inside the `try`, as it always has, so a row the mapper cannot read
      // falls back to the mirror like an outage does.
      if (onOutage === "mirror") return remember(row);
    } catch (err) {
      if (onOutage === "refuse") refuseUnreadable(id.trim(), err);
      handlePersistenceError("Prisma pet find by id", err, "read");
      return findServerPetById(id);
    }
    // `"refuse"` maps outside the `try`: only the query is an outage, and a mapping fault
    // surfaces as itself rather than as "could not read".
    return remember(row);
  }
  return findServerPetById(id);
}

/**
 * Reads one animal for a path that **writes a record or takes a pledge**.
 *
 * The same row as {@link findServerPetByIdAsync} with `onOutage: "refuse"`, but
 * without the history joins: when a database is configured and the query
 * throws, this throws
 * {@link PetStoreUnavailableError} rather than answering from the mirror, so
 * the caller refuses instead of acknowledging an application or a pledge
 * against a `src/data/pets.json` demo animal. Under strict persistence the
 * query's own error is rethrown verbatim, as `handlePersistenceError` does
 * everywhere else, so a broken query is not mistaken for an outage in tests.
 *
 * **The `pets` row only, and the mirror is left alone.** The callers read the
 * id, name, breed, status and archive flag, so the returned pet carries no
 * `updates` or `medicalTimeline`. Without the joins, a fault in those tables
 * cannot refuse an adoption or a pledge, and an anonymous POST no longer
 * reorders the mirror that `markCachedPetAdopted` searches.
 *
 * With no database configured the mirror is the whole store, the ledgers it
 * would be written to are in memory as well, and it is answered from there.
 */
export async function findPetForWriteAsync(id: string): Promise<Pet | null> {
  if (!isDatabasePersistent()) return findServerPetById(id);
  let row;
  try {
    row = await prisma.pet.findUnique({ where: { id: id.trim() } });
  } catch (err) {
    refuseUnreadable(id.trim(), err);
  }
  return row ? mapDbPetToPet(row as unknown as DbPetRecord) : null;
}

export function findServerPetById(id: string): Pet | null {
  const norm = id.trim().toLowerCase();
  return serverPets.find((p) => p.id.toLowerCase() === norm) || null;
}

/**
 * Marks the cached pet adopted and returns it, or null when no pet matches.
 *
 * **The id is tried against the whole array before the name is tried at all.**
 * It used to be one predicate — `p.id === petId || p.name === petName` — and
 * `find` walks in order, so a *name* match on an earlier entry beat the exact
 * *id* match on a later one. Two shelter animals sharing a name was enough.
 *
 * That mattered because the order is publicly influenceable:
 * `findServerPetByIdAsync` moves every animal it reads to the head of this
 * array, and that read sits behind an anonymous profile GET (and, until
 * 2026-10-27, an unauthenticated adoption POST, which now reads with
 * `findPetForWriteAsync` and leaves the array alone). So a visitor could choose which of two
 * same-named animals `atomicUpdateApplicationStatus` marks on approval — and,
 * with no database, the caller writes the returned id into the
 * `PET_STATUS_TRANSITION_ADOPTED` audit row (with one, the row comes from the
 * transaction's own update), making it a wrong permanent record rather than a
 * stale cache.
 * Pinned by `tests/integration/approvalMarksTheAnimalItAsksFor.test.ts`;
 * settled in `tasks/decisions/2026-09-22-an-approval-marks-the-id-it-asks-for.md`.
 *
 * The name fallback stays, but only for an application that carries **no id at
 * all** — the ones predating the `petId` column, where the name is the only
 * identifier there is. An id that was supplied and did not match resolves to
 * `null` rather than to a name match, because "the id you named does not exist,
 * so here is someone with the same name" is how the attack survives a fix that
 * only reorders the two lookups. PR #93 has since made `submitApplication`
 * refuse an unknown id, so that input no longer reaches here; the rule stays
 * next to the lookup that depends on it. See the body for what that costs.
 *
 * Replace-on-write: the mirror array is never mutated in place, so concurrent
 * readers never observe a partially-updated entry.
 */
export function markCachedPetAdopted(petId: string, petName: string): Pet | null {
  // An id that was given and does not match resolves to nothing, rather than falling through to
  // the name. This is **defence in depth, and was not when it was written**: at that point
  // `submitApplication` accepted any non-empty `petId` — `applicationFormSchema` asks only for
  // `z.string().min(1)` and the check read `pet && pet.isArchived`, which skipped entirely when
  // nothing matched — so a submission naming a pet that does not exist was resolved by name
  // against whatever the caller had floated to the head of the mirror, while the transaction's
  // `updateMany` matched 0 rows. PR #93 closed that caller: it trims, refuses `!pet || pet.id
  // !== requestedPetId`, and stores `petId: pet.id` from the verified row. So the hostile input
  // no longer arrives here — and this stays, because the guarantee belongs next to the lookup
  // that depends on it rather than one caller away.
  //
  // `findServerPetById` rather than a `===` comparison, for consistency: it is the lookup this
  // file already uses for an id, and re-implementing it with different matching is how two
  // readers of the same identifier drift. Note the asymmetry it leaves — it normalises
  // (`trim().toLowerCase()`) while the database update beside it is a Postgres `=` on the raw
  // value, so a padded or miscased id would mark the mirror while updating no rows. Not
  // reachable today: `AdoptionApplication.petId` carries an FK to `Pet.id`, so a stored id is an
  // exact one.
  const requestedId = petId.trim();
  const target = requestedId
    ? findServerPetById(requestedId)
    : // No id at all: applications predating the `petId` column, where the name is the only
      // identifier there is. Name comparison left exactly as it was — `toLowerCase`, no trim.
      serverPets.find((p) => p.name.toLowerCase() === petName.toLowerCase());
  if (!target) return null;
  const adopted = { ...target, status: "Adopted" as const };
  serverPets = serverPets.map((p) => (p.id === target.id ? adopted : p));
  return adopted;
}

/** Stores a new animal and returns it with the version the database gave it. */
export async function insertServerPet(newPet: Pet, actor: SessionUser): Promise<Pet> {
  // Before the `try`: `handlePersistenceError` would swallow the refusal outside strict mode and
  // the mirror would take the pet anyway.
  assertKnownPetStatus(newPet.status);
  // DB first: a refused write must not leave the mirror ahead of the database.
  let updatedAt: string | undefined;
  try {
    const row = await prisma.pet.create({
      data: buildPetCreatePayload(newPet),
    });
    updatedAt = versionOf(row);
  } catch (err) {
    // Refused with a database configured, so the admin table never adopts an id the database did
    // not store. A unique violation rethrows in every mode (see persistenceMode).
    failWrite("Prisma pet creation", newPet.id, err);
  }

  const stored: Pet = { ...newPet, updatedAt };
  serverPets = [stored, ...serverPets.filter((p) => p.id !== newPet.id)];

  recordAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "PET_CREATED",
    entity: "Pet",
    entityId: newPet.id,
    details: { name: newPet.name, species: newPet.species, status: newPet.status },
  });

  return stored;
}

/**
 * Writes an edit and returns the pet as stored, or `null` when nothing was written.
 *
 * `baseline` is the copy the caller read and edited: the admin actions pass the database copy
 * `findServerPetByIdAsync` gave them. The transition check, the audit row's `before`, the status
 * condition and the stored id all come from it, never from this instance's mirror. `id` must be
 * that stored id verbatim.
 *
 * Both writes match only while the row still holds `baseline`'s status, and a full edit only while
 * it also holds `baseline`'s version (#335). That guards the window between the caller's read and
 * this write: a row changed in between matches nothing, and is reported as `null`. What an older
 * admin screen showed is checked by the actions, which refuse before calling this.
 *
 * The pet returned carries the version the write left, so the caller's next edit can name it. A
 * status write is not version-checked, so it returns the row it landed on, another admin's newer
 * text included: a new version beside an older text would let the next edit put that text back.
 *
 * `columns: "status"` writes the status column, and clears the rehabilitation columns when the new
 * status is not rehabilitation (`withStatus`, #208). A full edit writes every column but the archive
 * pair (`buildPetUpdatePayload`). Any failure other than "no row matched" throws
 * {@link PetWriteFailedError} with a database configured (`failWrite`).
 */
export async function updateServerPet(
  id: string,
  updated: Pet,
  actor: SessionUser,
  replaceHistory: PetHistoryReplacement,
  { baseline: previous, columns = "all" }: { baseline: Pet; columns?: "all" | "status" }
): Promise<Pet | null> {
  if (columns === "status" && (replaceHistory.updates || replaceHistory.medicalTimeline)) {
    throw new Error("updateServerPet: a status-only write cannot replace history");
  }
  // Every write below uses the id as stored. A lookup that trims or lowercases used to resolve a
  // padded or miscased id, update nothing, and report success.
  const storedId = previous.id;
  if (id !== storedId) {
    throw new Error(`updateServerPet: ${JSON.stringify(id)} is not the stored id ${JSON.stringify(storedId)}`);
  }

  if (previous.status !== updated.status) {
    validatePetTransition(previous.status, updated.status);
  }

  assertKnownPetStatus(updated.status); // before the `try`, as in `insertServerPet`
  // Before the `try` as well, so a throw here is never swallowed as an outage. A stored status
  // the enum does not know (`fromDbPetStatus` passes it through, and staff may move it to a
  // canonical one) has no enum value to match on.
  // ceiling: such a write matches on the id alone, so it is unguarded against a concurrent
  // change. Only the mirror can hold one: the column is the `PetStatus` enum, which refuses a
  // drifted value (`tests/integration/db/pets.postgres.test.ts`).
  const expectedStatus = isKnownPetStatus(previous.status) ? toDbPetStatus(previous.status) : undefined;
  // Both writes match only while the row still holds the status the transition was checked
  // against, so an approval landing between the caller's read and this write is not overwritten.
  const where = { id: storedId, ...(expectedStatus ? { status: expectedStatus } : {}) };
  // An edit writes every column, so it also matches on the version. A status write does not: it
  // writes only its own columns, and is not refused for somebody else's edit.
  // ceiling: the version is a clock to the millisecond, so two saves in the same one look alike.
  // With no database a row has no version and nothing is checked. Upgrade path: a counter column.
  const editWhere = previous.updatedAt ? { ...where, updatedAt: new Date(previous.updatedAt) } : where;

  // A status write's result: the baseline with the new status, rehabilitation fields cleared off a
  // rehabilitation status. Not the caller's whole object, and not the mirror (see `written` below).
  const statusWritten = withStatus(previous, updated.status);
  const clearsRehabilitation = !isRehabilitationStatus(updated.status);

  let statusRow: DbPetRecord | undefined;
  let editedVersion: string | undefined;
  try {
    if (columns === "status") {
      // A miss is an empty list rather than an error. The row may well still exist with a newer
      // status, so the mirror is left alone.
      const rows = await prisma.pet.updateManyAndReturn({
        where,
        data: {
          status: toDbPetStatus(updated.status),
          // Only ever cleared here, never written from the baseline: a move into rehabilitation
          // leaves whatever the row holds.
          ...(clearsRehabilitation
            ? { rehabStage: null, rehabStageMs: null, rehabProgressPercent: null }
            : {}),
        },
      });
      if (rows.length === 0) {
        console.warn(
          `[Database Store] Pet status write matched no row for ${JSON.stringify(storedId)}: deleted or changed since it was read`
        );
        return null;
      }
      statusRow = rows[0] as unknown as DbPetRecord;
    } else {
      // A collection is cleared and rewritten only when the caller says it is replacing it. The
      // rows carry columns the domain model does not (`createdAt`, `updatedAt`), so a rewrite is
      // never a no-op. `update` with a non-unique filter raises P2025 when nothing matches, and
      // the batch rolls back, so the history deletes do not commit without the row write.
      const results = await prisma.$transaction([
        ...(replaceHistory.updates
          ? [prisma.petUpdate.deleteMany({ where: { petId: storedId } })]
          : []),
        ...(replaceHistory.medicalTimeline
          ? [prisma.medicalTimelineEvent.deleteMany({ where: { petId: storedId } })]
          : []),
        prisma.pet.update({ where: editWhere, data: buildPetUpdatePayload(updated, replaceHistory) }),
      ]);
      editedVersion = versionOf(results.at(-1) as { updatedAt?: Date });
    }
  } catch (err) {
    // No row matched: deleted, or changed, since it was read. Nothing was written, and
    // the caller is told so rather than handed a pet as if it had been. The mirror is left alone,
    // since the row may well still exist. Any other failure is refused with a database configured.
    if (isRecordNotFound(err)) {
      if (isStrictPersistence()) throw err;
      console.warn(
        `[Database Store] Pet update matched no row for ${JSON.stringify(storedId)}:`,
        describeFailureWithoutValues(err)
      );
      return null;
    }
    failWrite("Prisma pet update", storedId, err);
  }

  // The server-side home of the keep-when-not-replaced rule; callers pass whatever they hold and
  // get back the pet as stored. A collection this write did not replace keeps the copy the mirror
  // holds *now*: not the caller's copy, and not `previous`, which was read before the await above
  // and may predate a concurrent write on this instance. `findServerPetByIdAsync` put the
  // baseline in the mirror, so in database mode this is the stored history unless such a write
  // has replaced it since.
  const keptFrom = serverPets.find((p) => p.id === storedId) ?? previous;
  const history = {
    updates: replaceHistory.updates ? updated.updates : keptFrom.updates,
    medicalTimeline: replaceHistory.medicalTimeline
      ? updated.medicalTimeline
      : keptFrom.medicalTimeline,
  };
  // What this write changed, which the permanent audit row reports. Reached only
  // when the write landed, or with no database configured. A status write changed the status (and
  // cleared rehabilitation) on the row it was conditional on, so that is `statusWritten`: not the
  // caller's whole object, and not the mirror, which may hold an older or a newer snapshot than the
  // baseline. A full edit leaves the stored archive pair, which `updated` carries from the baseline.
  const written: Pet =
    columns === "status"
      ? statusWritten
      : { ...updated, isArchived: previous.isArchived, deletedAt: previous.deletedAt };
  const audited: Pet = { ...written, id: storedId, ...history };
  // What the caller gets: the row as the write left it, with its version.
  const stored: Pet = statusRow
    ? { ...mapDbPetToPet(statusRow), ...history }
    : { ...audited, updatedAt: editedVersion };
  // The mirror, though, keeps its own current copy under a status write, so a newer write this
  // instance made since the read is not reverted there. It keeps that copy's version with it.
  // `keptFrom` already carries the stored id and, since a status write replaces no history, its
  // own history.
  const mirrored: Pet = columns === "status" ? withStatus(keptFrom, updated.status) : stored;
  serverPets = serverPets.map((p) => (p.id === storedId ? mirrored : p));

  const auditedHistory = (pet: Pet): Partial<Pet> => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a version says nothing about what changed
    const { updates, medicalTimeline, updatedAt, ...rest } = pet;
    return {
      ...rest,
      ...(replaceHistory.updates ? { updates } : {}),
      ...(replaceHistory.medicalTimeline ? { medicalTimeline } : {}),
    };
  };

  recordAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "PET_UPDATED",
    entity: "Pet",
    entityId: storedId,
    // History appears only when this write replaced it. A collection it did not touch is whatever
    // the mirror held, which can be older than the database, and the audit row is permanent.
    details: { before: auditedHistory(previous), after: auditedHistory(audited) },
  });

  return stored;
}

/**
 * Archives or restores the animal the caller read, and returns it as stored, or `null` when the
 * database wrote nothing.
 *
 * `baseline` is the caller's copy, as for {@link updateServerPet}: the action reads it with
 * `readPetForEdit`, from the database and by the stored id verbatim. This used to look in the
 * mirror first, fall back to a lookup that trims, and write with the caller's raw id, so
 * `" pet-009"` was found, the write raised P2025, the miss was swallowed, and the action reported
 * the animal archived (#292). It now writes the stored id, and a row gone since the read is
 * `null`. Any other failure throws {@link PetWriteFailedError} with a database configured (#204).
 */
export async function archiveServerPet(baseline: Pet, archive: boolean, actor: SessionUser): Promise<Pet | null> {
  const storedId = baseline.id;

  // One timestamp for all three representations (column, mirror, audit log) —
  // calling `new Date()` per site can straddle a boundary and disagree.
  const deletedAt = archive ? new Date() : null;

  let row: DbPetRecord | undefined;
  try {
    // The whole row back: like a status write, this one is not version-checked.
    row = (await prisma.pet.update({
      where: { id: storedId },
      data: { isArchived: archive, deletedAt },
      include: PET_INCLUDE,
    })) as unknown as DbPetRecord;
  } catch (err) {
    if (isRecordNotFound(err)) {
      if (isStrictPersistence()) throw err;
      console.warn(`[Database Store] Pet archive matched no row for ${JSON.stringify(storedId)}`);
      return null;
    }
    failWrite("Prisma pet archive", storedId, err);
  }

  const archivePair = { isArchived: archive, deletedAt: deletedAt?.toISOString() ?? null };
  serverPets = serverPets.map((p) => (p.id === storedId ? { ...p, ...archivePair } : p));

  recordAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: archive ? "PET_ARCHIVED" : "PET_RESTORED",
    entity: "Pet",
    entityId: storedId,
    details: { petName: baseline.name, ...archivePair },
  });

  return row ? mapDbPetToPet(row) : { ...baseline, ...archivePair };
}
