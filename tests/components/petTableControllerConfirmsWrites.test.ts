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

describe("the admin's writes and the browser (#307)", () => {
  // The table used to keep a second copy of every animal in this browser, which the public pages
  // then showed instead of the server's.
  it("keep no copy there: not of a new pet, an edit, a status change or an archive", async () => {
    vi.mocked(actions.createPet).mockImplementation(async (data) => ({
      success: true,
      data: buildNewPet(SERVER_ID, data),
    }));
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { result } = renderHook(() => usePetTableController([row()]));

    act(() => result.current.handlers.handleOpenCreate());
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ name: "Newcomer" }));
    });
    act(() => result.current.handlers.handleOpenEdit(row()));
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ description: "Edited." }));
    });
    await act(async () => result.current.handlers.handleStatusChange("db-row", "Pending"));
    act(() => result.current.handlers.setArchiveCandidate({ pet: row(), archive: true }));
    await act(async () => result.current.handlers.handleConfirmArchive());

    // The four writes did happen, so the empty browser below means something.
    for (const action of [actions.createPet, actions.updatePet, actions.updatePetStatus, actions.toggleArchivePet]) {
      expect(action).toHaveBeenCalledTimes(1);
    }
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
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

type WriteResult = Awaited<ReturnType<typeof actions.updatePetStatus>>;

/** A Server Action answer the test releases when it chooses. */
function deferred() {
  let resolve!: (value: WriteResult) => void;
  const promise = new Promise<WriteResult>((r) => (resolve = r));
  return { promise, resolve };
}

describe("writes that overlap on one row", () => {
  const shown = (result: { current: ReturnType<typeof usePetTableController> }) =>
    result.current.state.pets.find((p) => p.id === "db-row")!;

  it("shows the stored status when a write fails and the next is refused as stale", async () => {
    const first = deferred();
    const second = deferred();
    vi.mocked(actions.updatePetStatus)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => usePetTableController([row({ status: "Available" })]));

    act(() => result.current.handlers.handleStatusChange("db-row", "Pending"));
    act(() => result.current.handlers.handleStatusChange("db-row", "Adopted"));
    expect(actions.updatePetStatus).toHaveBeenLastCalledWith("db-row", "Adopted", { status: "Pending" });

    // The database refused the first, so it still holds Available, and the second, sent from a
    // row showing Pending, is refused by the stale-screen check (#291).
    await act(async () => first.resolve({ success: false, error: "The database did not confirm this change." }));
    await act(async () =>
      second.resolve({ success: false, error: "This pet's status changed to Available since your screen loaded it." })
    );

    expect(shown(result).status).toBe("Available");
    expect(result.current.state.statusError).toMatch(/changed to Available/);
  });

  it("keeps a confirmed write when a later one fails", async () => {
    const first = deferred();
    const second = deferred();
    vi.mocked(actions.updatePetStatus)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => usePetTableController([row({ status: "Available" })]));

    act(() => result.current.handlers.handleStatusChange("db-row", "Pending"));
    act(() => result.current.handlers.handleStatusChange("db-row", "Adopted"));
    await act(async () => first.resolve({ success: true }));
    await act(async () => second.resolve({ success: false, error: "The database did not confirm this change." }));

    expect(shown(result).status).toBe("Pending");
  });

  it("keeps a confirmed archive when a status change sent before it fails", async () => {
    const status = deferred();
    const archive = deferred();
    vi.mocked(actions.updatePetStatus).mockReturnValueOnce(status.promise);
    vi.mocked(actions.toggleArchivePet).mockReturnValueOnce(archive.promise);
    const { result } = renderHook(() => usePetTableController([row({ status: "Available" })]));

    act(() => result.current.handlers.handleStatusChange("db-row", "Pending"));
    act(() => result.current.handlers.setArchiveCandidate({ pet: shown(result), archive: true }));
    act(() => result.current.handlers.handleConfirmArchive());
    await act(async () => status.resolve({ success: false, error: "The database did not confirm this change." }));
    await act(async () => archive.resolve({ success: true }));

    expect(shown(result)).toMatchObject({ status: "Available", isArchived: true });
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
