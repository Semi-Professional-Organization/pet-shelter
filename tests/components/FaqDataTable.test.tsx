import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithLanguage, setupUser } from "./support/render";
import type { FaqRecord } from "@/types/faq";

const actions = vi.hoisted(() => ({
  createFaqAction: vi.fn(),
  deleteFaqAction: vi.fn(),
  reorderFaqAction: vi.fn(),
  toggleFaqPublishedAction: vi.fn(),
  updateFaqAction: vi.fn(),
}));
vi.mock("@/actions/faqs", () => actions);

import { FaqDataTable } from "@/components/admin/FaqDataTable";

const FAQ: FaqRecord = {
  id: "faq-1",
  category: "general",
  question: "When are you open?",
  answer: "Every day.",
  questionMs: null,
  answerMs: null,
  displayOrder: 0,
  isPublished: true,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

/** An error thrown inside a transition reaches the nearest error boundary, which replaces the section. */
describe("a FAQ row action that never gets an answer (#433)", () => {
  beforeEach(() => {
    for (const action of Object.values(actions)) action.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("shows a message and keeps the table", async () => {
    actions.toggleFaqPublishedAction.mockRejectedValue(new Error("network"));
    renderWithLanguage(<FaqDataTable initialFaqs={[FAQ]} />);

    await setupUser().click(screen.getByRole("button", { name: /Live/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      // The change may have been made, and moving an entry twice is not the same as once.
      /could not reach the server\. refresh the page to see whether the change was made/i
    );
    expect(screen.getByText("When are you open?")).toBeInTheDocument();
  });
});
