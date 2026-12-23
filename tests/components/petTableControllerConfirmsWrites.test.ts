import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { Pet } from "@/types/pet";
import type { PetFormInput } from "@/lib/validations/pet";
import { buildNewPet, mergePetEdit, withStatus } from "@/lib/domain/petEdit";

/**
 * What the admin table does around the server's answer. The Server Actions are doubled.
 *
 * - #304: a new row takes the pet `createPet` stored, its id included, so an edit made without a
 *   reload is sent with the id the database holds.
 * - #291: each write carries the status the row showed when the admin acted.
 * - #208: a status change out of rehabilitation clears the row's rehabilitation fields.
 * - #273: a stored photo the edit dropped is deleted only once the server confirms the save.
 * - #335: an edit waits for the server and names the version its form opened with, and every write's
 *   row becomes the server's copy, so the next edit starts from what is stored.
 */
vi.mock("@/actions/pets", () => ({
  createPet: vi.fn(),
  updatePet: vi.fn(),
  toggleArchivePet: vi.fn(),
  updatePetStatus: vi.fn(),
}));

import * as actions from "@/actions/pets";
import { usePetTableController } from "@/hooks/usePetTableController";
import { PetEditRefusedError } from "@/lib/domain/petEdit";

const SERVER_ID = "pet-0b6b6f2e-7c1d-4a8e-9f00-000000000001";
const OPENED = "2026-12-01T08:00:00.000Z";
const SAVED = "2026-12-01T09:00:00.000Z";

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
  updatedAt: OPENED,
  ...overrides,
});

/** The animal as the server returns it from a write: `row()` without the table's own count. */
const stored = (overrides: Partial<Pet> = {}): Pet => ({
  ...buildNewPet("db-row", form()),
  updatedAt: SAVED,
  ...overrides,
});

const fetchSpy = vi.fn();

beforeEach(() => {
  vi.mocked(actions.createPet).mockReset();
  vi.mocked(actions.updatePet).mockReset().mockImplementation(async (_id, data) => ({
    success: true,
    data: { ...mergePetEdit(stored(), data), updatedAt: SAVED },
  }));
  vi.mocked(actions.updatePetStatus).mockReset().mockImplementation(async (_id, status) => ({
    success: true,
    data: withStatus(stored(), status),
  }));
  vi.mocked(actions.toggleArchivePet).mockReset().mockImplementation(async (_id, isArchived) => ({
    success: true,
    data: stored({ isArchived }),
  }));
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
      data: { ...buildNewPet(SERVER_ID, data), updatedAt: SAVED },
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
      { status: "Available", updatedAt: SAVED }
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
      updatedAt: OPENED,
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
    await act(async () => first.resolve({ success: true, data: stored({ status: "Pending" }) }));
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
    await act(async () => archive.resolve({ success: true, data: stored({ isArchived: true }) }));

    expect(shown(result)).toMatchObject({ status: "Available", isArchived: true });
  });
});

describe("a stored photo the edit dropped (#273)", () => {
  const withoutG2 = () => form({ image: "/uploads/new-main.webp", galleryImages: ["/uploads/g1.webp"] });

  /** Opens the row and saves it without its second gallery photo and with a new primary photo. */
  async function saveWithoutG2(
    result: { current: ReturnType<typeof usePetTableController> }
  ): Promise<void> {
    act(() => result.current.handlers.handleOpenEdit(result.current.state.pets[0]));
    await act(async () => {
      // The form waits for the answer, which the test gives; a refusal rejects.
      void result.current.handlers.handleFormSubmit(withoutG2()).catch(() => {});
    });
  }

  it("is deleted only after the server confirms the save, and nothing it still holds", async () => {
    const answer = deferred();
    vi.mocked(actions.updatePet).mockReturnValue(answer.promise);
    const { result } = renderHook(() => usePetTableController([row()]));

    await saveWithoutG2(result);
    // Not saved by the server yet: a refusal would leave the record with these files.
    expect(deletedFiles()).toEqual([]);

    await act(async () => answer.resolve({ success: true, data: mergePetEdit(stored(), withoutG2()) }));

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

describe("an edit waits for the server, and the row is the server's copy (#335)", () => {
  const CHANGED = "This animal was changed after you opened this form. Nothing was saved.";
  const shown = (result: { current: ReturnType<typeof usePetTableController> }) =>
    result.current.state.pets.find((p) => p.id === "db-row")!;

  /** Opens the row's form and submits it. Resolves to the error the form was given, or null. */
  async function submitEdit(
    result: { current: ReturnType<typeof usePetTableController> },
    data: PetFormInput
  ): Promise<unknown> {
    act(() => result.current.handlers.handleOpenEdit(shown(result)));
    let refusal: unknown = null;
    await act(async () => {
      refusal = await result.current.handlers.handleFormSubmit(data).then(
        () => null,
        (err: unknown) => err
      );
    });
    return refusal;
  }

  it("shows only an edit's status until it is stored, and holds the row's Edit meanwhile", async () => {
    const answer = deferred();
    vi.mocked(actions.updatePet).mockReturnValue(answer.promise);
    const { result } = renderHook(() => usePetTableController([row()]));

    act(() => result.current.handlers.handleOpenEdit(shown(result)));
    let settled = false;
    act(() => {
      void result.current.handlers.handleFormSubmit(form({ description: "Typed by A." })).then(() => (settled = true));
    });

    expect(shown(result).description).toBe("Stored description.");
    expect(result.current.state.savingIds.has("db-row")).toBe(true);
    expect(settled).toBe(false);

    await act(async () => answer.resolve({ success: true, data: stored({ description: "Typed by A." }) }));

    expect(settled).toBe(true);
    expect(shown(result)).toMatchObject({ description: "Typed by A.", updatedAt: SAVED, applicationCount: 2 });
    expect(result.current.state.savingIds.has("db-row")).toBe(false);
  });

  it("leaves a form opened while an edit was saving alone", async () => {
    const answer = deferred();
    vi.mocked(actions.updatePet).mockReturnValue(answer.promise);
    const other = row({ id: "other-row", name: "Other" });
    const { result } = renderHook(() => usePetTableController([row(), other]));

    act(() => result.current.handlers.handleOpenEdit(shown(result)));
    act(() => void result.current.handlers.handleFormSubmit(form()));
    // Cancelled while saving, and another animal opened.
    act(() => result.current.handlers.setIsFormOpen(false));
    act(() => result.current.handlers.handleOpenEdit(other));
    await act(async () => answer.resolve({ success: true, data: stored() }));

    expect(result.current.state.isFormOpen).toBe(true);
    expect(result.current.state.editingPet?.id).toBe("other-row");
  });

  it.each([
    ["a status change", "handleStatusChange"],
    ["an archive", "handleConfirmArchive"],
  ] as const)("starts the next edit from another admin's text, not the old one, after %s", async (_, write) => {
    // Another admin's description was stored after this table loaded; the write's answer carries it.
    const answer = { success: true as const, data: stored({ description: "Typed by B." }) };
    vi.mocked(actions.updatePetStatus).mockResolvedValue(answer);
    vi.mocked(actions.toggleArchivePet).mockResolvedValue(answer);
    const { result } = renderHook(() => usePetTableController([row()]));

    act(() => result.current.handlers.setArchiveCandidate({ pet: shown(result), archive: true }));
    await act(async () => result.current.handlers[write]("db-row", "Pending"));

    // A new version beside the old text would pass the server's check and erase B's.
    expect(shown(result)).toMatchObject({ description: "Typed by B.", updatedAt: SAVED, applicationCount: 2 });
    act(() => result.current.handlers.handleOpenEdit(shown(result)));
    expect(result.current.state.editingPet?.description).toBe("Typed by B.");
  });

  it("hands a refusal to the form, deletes no photo, and takes the stored animal", async () => {
    vi.mocked(actions.updatePet).mockResolvedValue({
      success: false,
      error: CHANGED,
      current: stored({ description: "Typed by B." }),
    });
    const { result } = renderHook(() => usePetTableController([row()]));

    const refusal = await submitEdit(result, form({ description: "Typed by A.", galleryImages: [] }));

    expect(refusal).toBeInstanceOf(PetEditRefusedError);
    expect((refusal as Error).message).toBe(CHANGED);
    // The table says so too, for a form closed while it was saving.
    expect(result.current.state.statusError).toBe(CHANGED);
    expect(result.current.state.isFormOpen).toBe(true);
    expect(deletedFiles()).toEqual([]);
    expect(shown(result)).toMatchObject({ description: "Typed by B.", updatedAt: SAVED, applicationCount: 2 });
    expect(result.current.state.savingIds.size).toBe(0);

    // Save again in the form still open: the row is B's copy now, but the form is not, so it
    // names the version it opened with and is refused again.
    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ description: "Typed by A." })).catch(() => {});
    });
    expect(vi.mocked(actions.updatePet).mock.calls[1][3]).toEqual({ status: "Available", updatedAt: OPENED });

    act(() => result.current.handlers.handleOpenEdit(shown(result)));
    expect(result.current.state.statusError).toBeNull();
  });

  // Cancelled while saving, the form no longer covers the row. The server stores the edit first, so
  // a status change that named the old status would be refused as stale: the admin's own write.
  it("names an unanswered edit's status in a status change sent after it", async () => {
    const answer = deferred();
    vi.mocked(actions.updatePet).mockReturnValue(answer.promise);
    const { result } = renderHook(() => usePetTableController([row()]));
    act(() => result.current.handlers.handleOpenEdit(shown(result)));
    act(() => void result.current.handlers.handleFormSubmit(form({ status: "Pending" })).catch(() => {}));
    act(() => result.current.handlers.setIsFormOpen(false));

    await act(async () => result.current.handlers.handleStatusChange("db-row", "Adopted"));

    expect(actions.updatePetStatus).toHaveBeenCalledWith("db-row", "Adopted", { status: "Pending" });
  });

  it("says an edit with no answer may have been saved, and keeps the row", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(actions.updatePet).mockRejectedValue(new Error("Failed to fetch"));
    const { result } = renderHook(() => usePetTableController([row()]));

    const refusal = await submitEdit(result, form({ description: "Typed by A." }));

    expect((refusal as Error).message).toMatch(/may or may not have been saved/);
    expect(result.current.state.statusError).toMatch(/may or may not have been saved/);
    expect(shown(result)).toMatchObject({ description: "Stored description.", updatedAt: OPENED });
    expect(result.current.state.savingIds.size).toBe(0);
  });

  it("says when the animal it opened had no version", async () => {
    const { result } = renderHook(() => usePetTableController([row({ updatedAt: undefined })]));

    await submitEdit(result, form());

    expect(vi.mocked(actions.updatePet).mock.calls[0][3]).toEqual({ status: "Available", updatedAt: null });
  });

  it("holds a new row's Edit until the server has stored it", async () => {
    const answer = deferred();
    vi.mocked(actions.createPet).mockReturnValue(answer.promise);
    const { result } = renderHook(() => usePetTableController([]));

    await act(async () => {
      await result.current.handlers.handleFormSubmit(form({ name: "Newcomer" }));
    });
    expect(result.current.state.savingIds.has(result.current.state.pets[0].id)).toBe(true);

    await act(async () => answer.resolve({ success: true, data: stored({ id: SERVER_ID }) }));

    expect(result.current.state.pets.map((p) => p.id)).toEqual([SERVER_ID]);
    expect(result.current.state.savingIds.size).toBe(0);
  });
});
