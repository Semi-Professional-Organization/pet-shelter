import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { AdoptionApplicationRecord } from "@/types/application";

const actions = vi.hoisted(() => ({
  updateApplicationStatus: vi.fn(),
  deleteApplication: vi.fn(),
}));

vi.mock("@/actions/applications", () => actions);

import { useApplicationTableController } from "@/hooks/useApplicationTableController";

/**
 * The board hands its table the same rows on every render while a change is in flight.
 *
 * TanStack Table resets its page index whenever `data` arrives as a new array, and that reset is
 * a state update, so it renders the board again. While a change was pending, `useOptimistic`
 * re-ran the overlay on every render and returned a new array each time: the reset rendered the
 * board, the board handed the table a new array, the table reset again. In the browser those
 * renders run back to back in microtasks, so the page froze the moment a reviewer pressed "Save
 * Decision" or confirmed a delete, and the server's answer could never be shown. Seen in the
 * Playwright golden path for application review (#334); fails against the controller before
 * 2026-12-17.
 */
const APPLICATION = {
  id: "app-stable-1",
  petId: "pet-001",
  petName: "Barnaby",
  applicantName: "Sarah Tan",
  email: "sarah.tan@example.com",
  phone: "012-345 6789",
  address: "Petaling Jaya",
  housingType: "landed_terrace",
  hasFencedYard: "yes",
  currentPets: "none",
  householdExperience: "experienced",
  status: "SUBMITTED",
  adminReviewNotes: "",
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
} as AdoptionApplicationRecord;

describe("the applications board's rows while a change is in flight", () => {
  it("are the same array on every render, so the table does not reset itself in a loop", async () => {
    let settle: (answer: { success: boolean }) => void = () => undefined;
    actions.updateApplicationStatus.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    const serverList = [APPLICATION];
    const { result, rerender } = renderHook(({ list }) => useApplicationTableController(list), {
      initialProps: { list: serverList },
    });

    act(() => void result.current.handlers.handleUpdateStatusWithNotes(APPLICATION.id, {
        status: "UNDER_REVIEW",
        notes: "",
        seen: { status: "SUBMITTED", adminReviewNotes: "" },
        notifyApplicant: true,
      }));
    const shown = result.current.state.filteredData;
    // The guard: the change is on screen, so the overlay is what is being rendered.
    expect(shown[0].status).toBe("UNDER_REVIEW");

    rerender({ list: serverList });
    rerender({ list: serverList });

    expect(result.current.state.filteredData).toBe(shown);

    await act(async () => settle({ success: true }));
  });
});
