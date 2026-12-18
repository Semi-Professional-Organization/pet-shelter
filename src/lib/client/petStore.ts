"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Pet } from "@/types/pet";
import initialPetsData from "@/data/pets.json";
import { withDerivedAge } from "@/lib/domain/petAge";
import type { PetFormInput } from "@/lib/validations/pet";
import { buildNewPet, mergePetEdit, withStatus } from "@/lib/domain/petEdit";

const STORAGE_KEY = "hope_for_strays_pets_v1";

export function usePetStore() {
  const [pets, setPets] = useState<Pet[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          // A browser's saved copy is older than the fixture and rots the same way (PS-114).
          return (JSON.parse(saved) as Pet[]).map((pet) => withDerivedAge(pet));
        }
      } catch (e) {
        console.error("Failed to load pets from storage", e);
      }
    }
    return (initialPetsData as Pet[]).map((pet) => withDerivedAge(pet));
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // The list as last saved, which every mutator below reads. A mutator called from an earlier
  // render's callback, such as the admin table's server-sync `.then`, would otherwise act on that
  // render's `pets`: a row added since was invisible to it, so swapping a new pet's temporary id
  // for the stored one did nothing, and a rollback wrote back a list missing later changes.
  const petsRef = useRef(pets);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Pet[];
        petsRef.current = parsed;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPets(parsed);
      }
    } catch (e) {
      console.error(e);
    }
    setIsLoaded(true);
  }, []);

  const savePets = useCallback((newPets: Pet[]) => {
    petsRef.current = newPets;
    setPets(newPets);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newPets));
      } catch (e) {
        console.error("Failed to persist pets to storage", e);
      }
    }
  }, []);

  const addPet = useCallback(
    (input: PetFormInput): Pet => {
      // The same builder `createPet` uses, so a new record gets the same defaults and keeps its
      // gallery and QR on both sides (#212).
      // A temporary id: the admin table swaps this row for the one `createPet` stored, with
      // `replacePet(stored, newPet.id)`, once the server confirms.
      const newPet = buildNewPet(`pet-${Date.now()}`, input);
      const updated = [newPet, ...petsRef.current];
      savePets(updated);
      return newPet;
    },
    [savePets]
  );

  const updatePet = useCallback(
    (id: string, input: PetFormInput): Pet | null => {
      const pets = petsRef.current;
      const index = pets.findIndex((p) => p.id === id);
      if (index === -1) return null;

      // The server action's merge, not a copy of it: an absent key keeps the stored value, and a
      // submitted gallery or QR replaces it (#212).
      const updatedPet = mergePetEdit(pets[index], input);

      const updated = [...pets];
      updated[index] = updatedPet;
      savePets(updated);
      return updatedPet;
    },
    [savePets]
  );

  const updatePetStatus = useCallback(
    (id: string, status: Pet["status"]): boolean => {
      const pets = petsRef.current;
      const index = pets.findIndex((p) => p.id === id);
      if (index === -1) return false;

      const updated = [...pets];
      // The server's rule: leaving rehabilitation clears its fields (#208).
      updated[index] = withStatus(updated[index], status);
      savePets(updated);
      return true;
    },
    [savePets]
  );

  const deletePet = useCallback(
    (id: string): boolean => {
      const updated = petsRef.current.filter((p) => p.id !== id);
      savePets(updated);
      return true;
    },
    [savePets]
  );

  const toggleArchivePet = useCallback(
    (id: string, isArchived: boolean): boolean => {
      const pets = petsRef.current;
      const index = pets.findIndex((p) => p.id === id);
      if (index === -1) return false;

      const updated = [...pets];
      updated[index] = {
        ...updated[index],
        isArchived,
        deletedAt: isArchived ? new Date().toISOString() : null,
      };
      savePets(updated);
      return true;
    },
    [savePets]
  );

  /** Puts `pet` in place of the row with `previousId`, which defaults to its own id. */
  const replacePet = useCallback(
    (pet: Pet, previousId: string = pet.id): boolean => {
      const pets = petsRef.current;
      const index = pets.findIndex((p) => p.id === previousId);
      if (index === -1) return false;

      const updated = [...pets];
      updated[index] = pet;
      savePets(updated);
      return true;
    },
    [savePets]
  );

  const resetToDefaultPets = useCallback(() => {
    savePets(initialPetsData as Pet[]);
  }, [savePets]);

  return {
    pets,
    isLoaded,
    addPet,
    updatePet,
    updatePetStatus,
    replacePet,
    deletePet,
    toggleArchivePet,
    resetToDefaultPets,
  };
}
