"use client";

import { useState, useMemo, useRef } from "react";
import { Pet } from "@/types/pet";
import { PetFormInput } from "@/lib/validations/pet";
import type { PetWriteResult, PhotoNotificationOptions } from "@/actions/pets";
import { buildNewPet, PetEditRefusedError, withStatus } from "@/lib/domain/petEdit";
import { deleteStoredUpload, droppedStoredUploads } from "@/lib/client/storedUploads";
import { matchesAdminPetFilters, scopeByArchiveFilter } from "@/lib/presentation/adminPetFilters";
import { buildPetStatusFilterOptions } from "@/lib/presentation/petStatusPresentation";
import { exportPetsToCsv } from "@/lib/presentation/exportCsv";
import {
  createPet as serverCreatePet,
  updatePet as serverUpdatePet,
  toggleArchivePet as serverToggleArchivePet,
  updatePetStatus as serverUpdatePetStatus,
} from "@/actions/pets";
import { SortingState } from "@tanstack/react-table";

/** A row of the table: the animal, with the count only `getAdminPets` knows. */
type TableRow = Pet & { applicationCount?: number };

/** An edit whose answer never arrived: unlike a refusal, the server may have stored it. */
const EDIT_UNANSWERED =
  "No answer came back from the server, so this edit may or may not have been saved. Copy what you need, then reload the page to check.";

export function usePetTableController(initialPets: TableRow[]) {
  const [localPets, setLocalPets] = useState<TableRow[] | null>(null);
  const pets = localPets || initialPets;

  const [globalFilter, setGlobalFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [speciesFilter, setSpeciesFilter] = useState<string>("all");
  const [archiveFilter, setArchiveFilter] = useState<string>("active"); // "all" | "active" | "archived"
  const [sorting, setSorting] = useState<SortingState>([]);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Modals & Selection
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPet, setEditingPet] = useState<Pet | null>(null);
  const [archiveCandidate, setArchiveCandidate] = useState<{ pet: Pet; archive: boolean } | null>(null);

  // Archive scope is resolved once and reused: the visible rows, the status counts and
  // the "All Statuses" total all read from it, and typing in the search box no longer
  // re-runs the archive pass.
  const archiveScopedPets = useMemo(
    () => scopeByArchiveFilter(pets, archiveFilter),
    [pets, archiveFilter]
  );

  // The row predicate lives in `@/lib/adminPetFilters` so it can be exercised in the node
  // test tier; this hook is only its React binding.
  const filteredData = useMemo(
    () =>
      archiveScopedPets.filter((pet) =>
        matchesAdminPetFilters(pet, { globalFilter, statusFilter, speciesFilter })
      ),
    [archiveScopedPets, statusFilter, speciesFilter, globalFilter]
  );

  // Counts over that same scope rather than a hardcoded "active", so every option total
  // and the header total describe one population — the reconciliation staff actually
  // perform against the table.
  const statusFilterOptions = useMemo(
    () => buildPetStatusFilterOptions(archiveScopedPets),
    [archiveScopedPets]
  );

  // The archive select's own three counts, resolved in one pass rather than three inline
  // scans per render in the toolbar.
  const archiveCounts = useMemo(() => {
    const archived = pets.filter((pet) => pet.isArchived).length;
    return { active: pets.length - archived, archived, all: pets.length };
  }, [pets]);

  // Each row with writes in flight: the last copy of it the server gave, and the writes not yet
  // answered, in the order they were sent. Every answer that carries the stored animal replaces
  // that copy whole, version included: the new version beside this table's older text would pass
  // the server's check on the next edit, and put the older text back (#335). The writes still
  // pending are then re-applied over it. An answer without one (a failure) leaves the copy as it
  // was: restoring the row the failed write was sent from would bring back an earlier write's
  // unconfirmed change, a status the database never held (#291).
  //
  // The latest answer is the newest copy, because Next.js sends one client's Server Actions one at
  // a time. `updatedAt` does not decide it: two servers' clocks can differ.
  const inFlightRef = useRef(new Map<string, { confirmed: TableRow; pending: ((pet: TableRow) => TableRow)[] }>());

  // The rows with a write in flight, for the Edit button: such a row is not yet a stored copy, so
  // a form opened from it would be refused.
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(() => new Set());
  const setSaving = (id: string, saving: boolean) => {
    setSavingIds((prev) => {
      const next = new Set(prev);
      if (saving) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  /** Puts `row` in the table in place of the copy it has. */
  const showRow = (row: TableRow) => {
    setLocalPets((prev) => (prev || pets).map((p) => (p.id === row.id ? row : p)));
  };

  /**
   * Records a write to `sentFrom`'s row, which shows `apply` until it is answered. Call the result
   * once, with the stored animal the answer carried, if any: it shows the row as that leaves it.
   */
  const trackWrite = (sentFrom: TableRow, apply: (pet: TableRow) => TableRow) => {
    const rows = inFlightRef.current;
    const entry = rows.get(sentFrom.id) ?? { confirmed: sentFrom, pending: [] };
    rows.set(sentFrom.id, entry);
    entry.pending.push(apply);
    setSaving(sentFrom.id, true);
    setLocalPets((prev) => (prev || pets).map((p) => (p.id === sentFrom.id ? apply(p) : p)));

    return (stored?: Pet) => {
      entry.pending.splice(entry.pending.indexOf(apply), 1);
      if (stored) entry.confirmed = { ...stored, applicationCount: entry.confirmed.applicationCount };
      if (entry.pending.length === 0) {
        rows.delete(sentFrom.id);
        setSaving(sentFrom.id, false);
      }
      showRow(entry.pending.reduce((pet, next) => next(pet), entry.confirmed));
    };
  };

  /** Shows a status change or an archive at once, sends it, and settles the row with the answer. */
  const writeRow = (
    row: TableRow,
    apply: (pet: TableRow) => TableRow,
    send: () => Promise<PetWriteResult>,
    unanswered: string
  ) => {
    setStatusError(null);
    const settle = trackWrite(row, apply);
    send().then(
      (res) => {
        settle(res.success ? res.data : res.current);
        if (!res.success) setStatusError(res.error);
      },
      (err) => {
        console.warn("Background server pet sync:", err);
        settle();
        setStatusError(err instanceof Error ? err.message : unanswered);
      }
    );
  };

  const handleOpenCreate = () => {
    setStatusError(null);
    setEditingPet(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (pet: Pet) => {
    setStatusError(null);
    setEditingPet(pet);
    setIsFormOpen(true);
  };

  // `PetFormDialog` awaits this and reads a rejection as "keep the form and let them try again".
  const handleFormSubmit = (data: PetFormInput, notification?: PhotoNotificationOptions) => {
    setStatusError(null);
    return editingPet ? saveEdit(editingPet, data, notification) : addPet(data);
  };

  /**
   * Saves an edit of the animal the form opened with, and waits for the server: it refuses an edit
   * of a copy that is no longer the stored one, and a form that had already closed would have lost
   * the typed text (#335). The table shows the edit once it is stored, except its status, which it
   * shows at once: a form cancelled while saving leaves the row's status menu usable, and a change
   * made there has to name the status this edit is about to store.
   *
   * It does not close the form. The dialog closes itself, and knows if this is still its opening.
   */
  const saveEdit = async (opened: Pet, data: PetFormInput, notification?: PhotoNotificationOptions) => {
    // Said on the table as well as in the form, which may have been closed while it was saving.
    const refuse = (message: string): never => {
      setStatusError(message);
      throw new PetEditRefusedError(message);
    };
    const settle = trackWrite(pets.find((p) => p.id === opened.id) ?? opened, (pet) =>
      withStatus(pet, data.status)
    );

    let res: PetWriteResult;
    try {
      res = await serverUpdatePet(opened.id, data, notification, {
        status: opened.status,
        updatedAt: opened.updatedAt ?? null,
      });
    } catch (err) {
      console.warn("Server pet edit had no answer:", err);
      settle();
      return refuse(EDIT_UNANSWERED);
    }
    if (!res.success) {
      settle(res.current);
      return refuse(res.error);
    }
    settle(res.data);
    // Only now, with the save confirmed, are the stored photos it dropped deleted: on
    // "Remove image" they were only taken off the form, so a cancel or a refused save still
    // finds them (#273).
    for (const url of droppedStoredUploads(
      [opened.image, ...(opened.galleryImages ?? [])],
      [res.data.image, ...(res.data.galleryImages ?? [])]
    )) {
      deleteStoredUpload(url);
    }
  };

  /**
   * Adds a new animal. Unlike an edit it is shown, and its form closed, before the server answers:
   * sending a new animal again after a lost answer would store it twice. So this must not reject.
   */
  const addPet = async (data: PetFormInput) => {
    // A temporary id, swapped below for the one the server stores.
    const created = buildNewPet(`pet-${Date.now()}`, data);
    setLocalPets((prev) => [created, ...(prev || pets)]);
    setSaving(created.id, true);

    const rollback = (errorMessage: string) => {
      setLocalPets((prev) => (prev ? prev.filter((p) => p.id !== created.id) : null));
      setStatusError(errorMessage);
    };

    serverCreatePet(data)
      .then((res) => {
        if (!res.success) {
          rollback(res.error);
          return;
        }
        // The row takes the pet the server stored, its id included: the optimistic row's id was
        // minted here, and an edit or archive sent with it found nothing (#304).
        // ceiling: until this lands, the row carries the temporary id, and an archive or status
        // change made in that window is refused as "Pet not found" and rolled back. Upgrade path:
        // hold those two controls as well, as Edit is held.
        const stored = res.data;
        setLocalPets((prev) =>
          prev ? prev.map((p) => (p.id === created.id ? { ...stored, applicationCount: 0 } : p)) : prev
        );
      })
      .catch((err) => {
        console.warn("Background server create sync:", err);
        rollback(err instanceof Error ? err.message : "Network error creating pet.");
      })
      .finally(() => setSaving(created.id, false));
    setIsFormOpen(false);
    setEditingPet(null);
  };

  const handleConfirmArchive = () => {
    if (!archiveCandidate) return;
    const { pet, archive } = archiveCandidate;
    const deletedAt = archive ? new Date().toISOString() : null;
    writeRow(
      pets.find((p) => p.id === pet.id) ?? pet,
      (p) => ({ ...p, isArchived: archive, deletedAt }),
      () => serverToggleArchivePet(pet.id, archive),
      "Network error updating archive status."
    );
    setArchiveCandidate(null);
  };

  const handleStatusChange = (id: string, newStatus: Pet["status"]) => {
    const row = pets.find((p) => p.id === id);
    if (!row) return;
    writeRow(
      row,
      // The server's rule, so a row moved out of rehabilitation opens in Edit without the fields
      // the form refuses off that status (#208).
      (pet) => withStatus(pet, newStatus),
      // The status the row showed, so a table loaded before an approval cannot undo it (#291).
      () => serverUpdatePetStatus(id, newStatus, { status: row.status }),
      "Network error updating pet status."
    );
  };

  const handleExportCsv = () => {
    exportPetsToCsv(filteredData);
  };

  return {
    state: {
      pets,
      filteredData,
      globalFilter,
      statusFilter,
      speciesFilter,
      archiveFilter,
      statusFilterOptions,
      statusFilterTotal: archiveScopedPets.length,
      archiveCounts,
      sorting,
      isFormOpen,
      editingPet,
      archiveCandidate,
      statusError,
      savingIds,
    },
    handlers: {
      setGlobalFilter,
      setStatusFilter,
      setSpeciesFilter,
      setArchiveFilter,
      setSorting,
      setIsFormOpen,
      setEditingPet,
      setArchiveCandidate,
      setStatusError,
      handleOpenCreate,
      handleOpenEdit,
      handleFormSubmit,
      handleConfirmArchive,
      handleStatusChange,
      handleExportCsv,
    },
  };
}
