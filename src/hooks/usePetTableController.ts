"use client";

import { useState, useMemo, useRef } from "react";
import { Pet } from "@/types/pet";
import { PetFormInput } from "@/lib/validations/pet";
import type { PhotoNotificationOptions } from "@/actions/pets";
import { usePetStore } from "@/lib/client/petStore";
import { mergePetEdit, withStatus } from "@/lib/domain/petEdit";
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

export function usePetTableController(initialPets?: (Pet & { applicationCount?: number })[]) {
  const {
    pets: storePets,
    addPet,
    updatePet,
    updatePetStatus,
    replacePet,
    deletePet,
    toggleArchivePet,
    resetToDefaultPets,
  } = usePetStore();

  const [localPets, setLocalPets] = useState<(Pet & { applicationCount?: number })[] | null>(null);
  const pets = localPets || initialPets || storePets;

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

  // Each row with writes in flight: the last copy of it the server confirmed, and the writes not
  // yet answered, in the order they were sent. A failed write leaves the row as that confirmed
  // copy with the others re-applied. Restoring the row its own write was sent from would bring
  // back an earlier write's unconfirmed change: after a failed status change, the next one is
  // refused as stale (#291), and that restore showed a status the database never held.
  // ceiling: a pending write is re-applied to the client's copy, as the optimistic update was, so
  // a write the server merged differently shows the client's version until a reload.
  const inFlightRef = useRef(new Map<string, { confirmed: Pet; pending: ((pet: Pet) => Pet)[] }>());

  /** Records a write to `sentFrom`'s row. Call the result once, with whether the server stored it. */
  const trackWrite = (sentFrom: Pet, apply: (pet: Pet) => Pet) => {
    const rows = inFlightRef.current;
    const entry = rows.get(sentFrom.id) ?? { confirmed: sentFrom, pending: [] };
    rows.set(sentFrom.id, entry);
    entry.pending.push(apply);
    return (stored: boolean): Pet => {
      // Once only: a `.catch` after a success that threw must not drop another write's entry.
      const at = entry.pending.indexOf(apply);
      if (at >= 0) {
        entry.pending.splice(at, 1);
        if (stored) entry.confirmed = apply(entry.confirmed);
      }
      if (entry.pending.length === 0 && rows.get(sentFrom.id) === entry) rows.delete(sentFrom.id);
      return entry.pending.reduce((pet, next) => next(pet), entry.confirmed);
    };
  };

  /** The row as the server holds it under the writes still pending, after one was refused. */
  const showRow = (row: Pet) => {
    replacePet(row);
    setLocalPets((prev) => (prev || pets).map((p) => (p.id === row.id ? row : p)));
  };

  const handleOpenCreate = () => {
    setEditingPet(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (pet: Pet) => {
    setEditingPet(pet);
    setIsFormOpen(true);
  };

  // `PetFormDialog` awaits this and reads a rejection as "nothing was saved", unlocking Save for
  // another try. So once the local store has changed, nothing here may reject, and nothing can:
  // the store persists inside its own try/catch, the server action returns a promise whose
  // failure the rollback handles, and the `setLocalPets` updaters run at render, not here.
  const handleFormSubmit = async (
    data: PetFormInput,
    notification?: PhotoNotificationOptions
  ) => {
    setStatusError(null);
    if (editingPet) {
      const prevPet = pets.find((p) => p.id === editingPet.id);
      // `mergePetEdit`, the rule the store and the server action use, not a spread of the
      // form. A spread put the form's flat `vaccinated`, `goodWithDogs`, ... keys on the row and
      // left its nested `medical` / `compatibility` stale, and the dialog resets from those, so
      // reopening the row and saving again wrote the old flags back (#212). `localPets` shadows
      // the store for the rest of the session, so this row is what the table, its Age column
      // and the CSV export read.
      // `applicationCount` survives: the merge starts from the row it is given.
      const apply = (pet: Pet) => mergePetEdit(pet, data);
      const settle = prevPet ? trackWrite(prevPet, apply) : undefined;
      updatePet(editingPet.id, data);
      setLocalPets((prev) => (prev || pets).map((p) => (p.id === editingPet.id ? apply(p) : p)));

      const rollback = (errorMessage: string) => {
        if (settle) showRow(settle(false));
        setStatusError(errorMessage);
      };

      // The status the form opened with, so a form opened before an approval cannot write over
      // Adopted (#291).
      serverUpdatePet(editingPet.id, data, notification, { status: editingPet.status })
        .then((res) => {
          if (res && !res.success) {
            rollback(res.error || "Failed to update pet.");
            return;
          }
          settle?.(true);
          if (!res?.success) return;
          // Only now, with the save confirmed, are the stored photos it dropped deleted: on
          // "Remove image" they were only taken off the form, so a cancel or a refused save still
          // finds them (#273). The form always submits its whole gallery.
          for (const url of droppedStoredUploads(
            [editingPet.image, ...(editingPet.galleryImages ?? [])],
            [data.image, ...(data.galleryImages ?? editingPet.galleryImages ?? [])]
          )) {
            deleteStoredUpload(url);
          }
        })
        .catch((err) => {
          console.warn("Background server update sync:", err);
          rollback(err instanceof Error ? err.message : "Network error updating pet.");
        });
    } else {
      const created = addPet(data);
      setLocalPets((prev) => [created, ...(prev || pets)]);

      const rollback = (errorMessage: string) => {
        deletePet(created.id);
        setLocalPets((prev) => (prev ? prev.filter((p) => p.id !== created.id) : null));
        setStatusError(errorMessage);
      };

      serverCreatePet(data)
        .then((res) => {
          if (res && !res.success) {
            rollback(res.error || "Failed to create pet.");
            return;
          }
          // The row takes the pet the server stored, its id included: the optimistic row's id was
          // minted here, and an edit or archive sent with it found nothing (#304).
          // ceiling: until this lands, the row carries the temporary id, and an edit or archive
          // made in that window is refused as "Pet not found" and rolled back. Upgrade path: disable
          // the row's actions while it is pending.
          const stored = res?.data;
          if (!stored) return;
          replacePet(stored, created.id);
          setLocalPets((prev) =>
            prev ? prev.map((p) => (p.id === created.id ? { ...stored, applicationCount: 0 } : p)) : prev
          );
        })
        .catch((err) => {
          console.warn("Background server create sync:", err);
          rollback(err instanceof Error ? err.message : "Network error creating pet.");
        });
    }
    setIsFormOpen(false);
    setEditingPet(null);
  };

  const handleConfirmArchive = () => {
    if (archiveCandidate) {
      setStatusError(null);
      const { pet, archive } = archiveCandidate;
      const prevPet = pets.find((p) => p.id === pet.id);
      const deletedAt = archive ? new Date().toISOString() : null;
      const apply = (p: Pet): Pet => ({ ...p, isArchived: archive, deletedAt });
      const settle = prevPet ? trackWrite(prevPet, apply) : undefined;

      toggleArchivePet(pet.id, archive);
      setLocalPets((prev) => (prev || pets).map((p) => (p.id === pet.id ? apply(p) : p)));

      const rollback = (errorMessage: string) => {
        if (settle) showRow(settle(false));
        setStatusError(errorMessage);
      };

      serverToggleArchivePet(pet.id, archive)
        .then((res) => {
          if (res && !res.success) {
            rollback(res.error || "Failed to update archive status.");
            return;
          }
          settle?.(true);
        })
        .catch((err) => {
          console.warn("Background server archive sync:", err);
          rollback(err instanceof Error ? err.message : "Network error updating archive status.");
        });
      setArchiveCandidate(null);
    }
  };

  const handleStatusChange = (id: string, newStatus: Pet["status"]) => {
    setStatusError(null);
    const prevPet = pets.find((p) => p.id === id);
    // The server's rule, so a row moved out of rehabilitation opens in Edit without the fields
    // the form refuses off that status (#208).
    const apply = (pet: Pet) => withStatus(pet, newStatus);
    const settle = prevPet ? trackWrite(prevPet, apply) : undefined;

    updatePetStatus(id, newStatus);
    setLocalPets((prev) => (prev || pets).map((p) => (p.id === id ? apply(p) : p)));

    const rollback = (errorMessage: string) => {
      if (settle) showRow(settle(false));
      setStatusError(errorMessage);
    };

    // The status the row showed, so a table loaded before an approval cannot undo it (#291).
    serverUpdatePetStatus(id, newStatus, prevPet ? { status: prevPet.status } : undefined)
      .then((res) => {
        if (res && !res.success) {
          rollback(res.error || "Failed to update pet status.");
          return;
        }
        settle?.(true);
      })
      .catch((err) => {
        console.warn("Background server status sync:", err);
        rollback(err instanceof Error ? err.message : "Network error updating pet status.");
      });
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
      resetToDefaultPets,
    },
  };
}
