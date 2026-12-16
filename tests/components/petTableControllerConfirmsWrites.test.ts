import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { Pet } from "@/types/pet";
import type { PetFormInput } from "@/lib/validations/pet";
import { buildNewPet } from "@/lib/domain/petEdit";

/**
 * What the admin table does around the server's answer. The Server Actions are doubled.
 *
 * - #304: a new row takes the pet `createPet` stored, its id included, so an edit made without a
 *   reload is sent with the id the database holds.
 * - #291: each write carries the status the row showed when the admin acted.
 * - #208: a status change out of rehabilitation clears the row's rehabilitation fields.
 * - #273: a stored photo the edit dropped is deleted only once the server confirms the save.
 */
vi.mock("@/actions/pets", () => ({
  createPet: vi.fn(),
  updatePet: vi.fn(),
  toggleArchivePet: vi.fn(),
  updatePetStatus: vi.fn(),
}));

import * as actions from "@/actions/pets";
import { usePetTableController } from "@/hooks/usePetTableController";

const STORAGE_KEY = "hope_for_strays_pets_v1";
const SERVER_ID = "pet-0b6b6f2e-7c1d-4a8e-9f00-000000000001";

const form = (overrides: Partial<PetFormInput> = {}): PetFormInput => ({
  name: "Row",
  species: "dog",
  breed: "Local Mixed",
  birthDate: "2024-06-12",
  birthDateIsEstimate: true,
  gender: "Female",
  size: "Medium",
  weight: "18 kg",
  status: "Available",
  adoptionFee: "Free",
  description: "Stored description.",
  rescueStory: "Stored rescue story.",
  image: "/uploads/main.webp",
  galleryImages: ["/uploads/g1.webp", "/uploads/g2.webp"],
  tags: ["Calm"],
  intakeDate: "2026-04-01",
  ...overrides,
});

const row = (overrides: Partial<Pet> = {}): Pet & { applicationCount: number } => ({
  ...buildNewPet("db-row", form()),
  applicationCount: 2,
  ...overrides,
});

const fetchSpy = vi.fn();

beforeEach(() => {
  localStorage.clear();
  vi.mocked(actions.createPet).mockReset();
  vi.mocked(actions.updatePet).mockReset().mockResolvedValue({ success: true });
  vi.mocked(actions.updatePetStatus).mockReset().mockResolvedValue({ success: true });
  vi.mocked(actions.toggleArchivePet).mockReset().mockResolvedValue({ success: true });
  fetchSpy.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchSpy);
});

const deletedFiles = () =>
  fetchSpy.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method === "DELETE")
    .map(([url]) => decodeURIComponent(String(url).split("filename=")[1]));

describe("a new pet (#304)", () => {
  it("takes the id the server stored, and an edit without a reload is sent with it", async () => {
    vi.mocked(actions.createPet).mockImplementation(async (data) => ({
      success: true,
      data: buildNewPet(SERVER_ID, data),
    }));
    const { result } = renderHook(() => usePetTableController([row()]));

    act(() => result.current.handlers.handleOpenCreate());
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ name: "Newcomer" }));
    });
    await waitFor(() => expect(result.current.state.pets[0].id).toBe(SERVER_ID));
    expect(result.current.state.pets.filter((p) => p.name === "Newcomer")).toHaveLength(1);

    act(() => result.current.handlers.handleOpenEdit(result.current.state.pets[0]));
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ name: "Newcomer", description: "Edited at once." }));
    });

    expect(actions.updatePet).toHaveBeenCalledWith(
      SERVER_ID,
      expect.objectContaining({ description: "Edited at once." }),
      undefined,
      { status: "Available" }
    );
  });

  it("swaps the browser store's temporary row for the stored one", async () => {
    vi.mocked(actions.createPet).mockImplementation(async (data) => ({
      success: true,
      data: buildNewPet(SERVER_ID, data),
    }));
    const { result } = renderHook(() => usePetTableController([row()]));

    act(() => result.current.handlers.handleOpenCreate());
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ name: "Newcomer" }));
    });

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as Pet[];
      const newcomers = saved.filter((p) => p.name === "Newcomer");
      expect(newcomers.map((p) => p.id)).toEqual([SERVER_ID]);
    });
  });

  it("drops the row when the server refuses it", async () => {
    vi.mocked(actions.createPet).mockResolvedValue({ success: false, error: "refused" });
    const { result } = renderHook(() => usePetTableController([row()]));

    act(() => result.current.handlers.handleOpenCreate());
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ name: "Newcomer" }));
    });

    await waitFor(() => expect(result.current.state.statusError).toBe("refused"));
    expect(result.current.state.pets.map((p) => p.name)).not.toContain("Newcomer");
  });
});

describe("the status the row showed (#291, #208)", () => {
  it("is sent with a status change, and leaving rehabilitation clears the row's fields", async () => {
    const underCare = row({
      status: "In Rehabilitation",
      rehabStage: "Hydrotherapy",
      rehabStageMs: "Hidroterapi",
      rehabProgressPercent: 60,
    });
    const { result } = renderHook(() => usePetTableController([underCare]));

    act(() => result.current.handlers.handleStatusChange("db-row", "Available"));

    expect(actions.updatePetStatus).toHaveBeenCalledWith("db-row", "Available", {
      status: "In Rehabilitation",
    });
    const moved = result.current.state.pets.find((p) => p.id === "db-row")!;
    expect(moved.status).toBe("Available");
    expect(moved.rehabStage).toBeUndefined();
    expect(moved.rehabStageMs).toBeUndefined();
    expect(moved.rehabProgressPercent).toBeUndefined();
  });

  it("is sent with an edit, as the row stood when the form opened", async () => {
    const { result } = renderHook(() => usePetTableController([row({ status: "Pending" })]));

    act(() => result.current.handlers.handleOpenEdit(result.current.state.pets[0]));
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ status: "Available" }));
    });

    expect(actions.updatePet).toHaveBeenCalledWith("db-row", expect.anything(), undefined, {
      status: "Pending",
    });
  });
});

describe("a stored photo the edit dropped (#273)", () => {
  /** Opens the row and saves it without its second gallery photo and with a new primary photo. */
  async function saveWithoutG2(
    result: { current: ReturnType<typeof usePetTableController> }
  ): Promise<void> {
    act(() => result.current.handlers.handleOpenEdit(result.current.state.pets[0]));
    await act(async () => {
      await result.current.handlers.handleFormSubmit(
        form({ image: "/uploads/new-main.webp", galleryImages: ["/uploads/g1.webp"] })
      );
    });
  }

  it("is deleted only after the server confirms the save, and nothing it still holds", async () => {
    let confirm!: (value: { success: boolean }) => void;
    vi.mocked(actions.updatePet).mockReturnValue(new Promise((resolve) => (confirm = resolve)));
    const { result } = renderHook(() => usePetTableController([row()]));

    await saveWithoutG2(result);
    // Saved locally, not yet by the server: the record may still be rolled back to these files.
    expect(deletedFiles()).toEqual([]);

    await act(async () => confirm({ success: true }));

    await waitFor(() => expect(deletedFiles().sort()).toEqual(["g2.webp", "main.webp"]));
  });

  it("is kept when the server refuses the save", async () => {
    vi.mocked(actions.updatePet).mockResolvedValue({ success: false, error: "stale" });
    const { result } = renderHook(() => usePetTableController([row()]));

    await saveWithoutG2(result);

    await waitFor(() => expect(result.current.state.statusError).toBe("stale"));
    expect(deletedFiles()).toEqual([]);
    expect(result.current.state.pets[0].galleryImages).toEqual(["/uploads/g1.webp", "/uploads/g2.webp"]);
  });
});
