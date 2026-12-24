import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { Pet } from "@/types/pet";
import petsFixture from "@/data/pets.json";

/**
 * A refused write is undone in the browser's pet store too, not only on the table (#147).
 *
 * The table writes each change to the store at once and rolls it back with `replacePet` when the
 * server refuses. The controller suites read the table's rows, and their row is not one the store
 * holds, so that rollback had no test: without it the public pages of the same browser kept
 * showing the refused status. These rows are the fixture's, which the store does hold.
 */
vi.mock("@/actions/pets", () => ({
  createPet: vi.fn(),
  updatePet: vi.fn(),
  toggleArchivePet: vi.fn(),
  updatePetStatus: vi.fn(),
}));

import * as actions from "@/actions/pets";
import { usePetTableController } from "@/hooks/usePetTableController";
import { usePetStore } from "@/lib/client/petStore";

const STORAGE_KEY = "hope_for_strays_pets_v1";
const stored = petsFixture[0] as Pet;
const row = { ...stored, applicationCount: 0 };

const savedPets = (): Pet[] => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as Pet[];
const savedStatus = () => savedPets().find((pet) => pet.id === stored.id)?.status;

beforeEach(() => {
  localStorage.clear();
  vi.mocked(actions.updatePetStatus).mockReset();
});

describe("a status change the server refuses", () => {
  it("is taken back out of the browser store", async () => {
    let refuse!: (answer: { success: false; error: string }) => void;
    vi.mocked(actions.updatePetStatus).mockReturnValue(new Promise((resolve) => (refuse = resolve)));
    expect(stored.status).toBe("Available");
    const { result } = renderHook(() => usePetTableController([row]));

    act(() => result.current.handlers.handleStatusChange(stored.id, "Pending"));
    // Written at once, so the refusal below has something to undo.
    expect(savedStatus()).toBe("Pending");

    await act(async () => refuse({ success: false, error: "The database did not confirm this change." }));

    await waitFor(() => expect(result.current.state.statusError).toMatch(/did not confirm/));
    expect(savedStatus()).toBe("Available");
    expect(savedPets()).toHaveLength(petsFixture.length);
  });

  it("stays in the browser store when the server confirms it", async () => {
    // The positive control: a table that always restored the old row would pass the case above.
    vi.mocked(actions.updatePetStatus).mockResolvedValue({ success: true });
    const { result } = renderHook(() => usePetTableController([row]));

    await act(async () => result.current.handlers.handleStatusChange(stored.id, "Pending"));

    expect(savedStatus()).toBe("Pending");
  });
});

describe("usePetStore.replacePet", () => {
  it("puts the pet in the place of the row with its id, and moves no other row", () => {
    const { result } = renderHook(() => usePetStore());
    const second = result.current.pets[1];

    let replaced = false;
    act(() => {
      replaced = result.current.replacePet({ ...second, name: "Renamed" });
    });

    expect(replaced).toBe(true);
    expect(savedPets().map((pet) => pet.id)).toEqual(petsFixture.map((pet) => pet.id));
    expect(savedPets()[1].name).toBe("Renamed");
  });

  it("writes nothing for an id the store does not hold", () => {
    const { result } = renderHook(() => usePetStore());

    let replaced = true;
    act(() => {
      replaced = result.current.replacePet({ ...stored, id: "pet-nobody-holds" });
    });

    expect(replaced).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(result.current.pets.map((pet) => pet.id)).toEqual(petsFixture.map((pet) => pet.id));
  });
});
