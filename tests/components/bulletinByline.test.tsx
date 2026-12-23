import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

import { BulletinFormDialog } from "@/components/admin/BulletinFormDialog";
import type { BulletinRecord } from "@/types/bulletin";
import { renderWithLanguage, setupUser } from "./support/render";

const STORED: BulletinRecord = {
  id: "bulletin-1",
  title: "Clinic moves to Sunday",
  content: "Bring your cat in a carrier this week.",
  titleMs: null,
  contentMs: null,
  category: "clinic",
  targetPage: "all",
  mediaType: "none",
  mediaUrl: null,
  videoEmbedUrl: null,
  isPinned: false,
  isPublished: true,
  authorName: "A Colleague",
  publishedAt: "2026-09-01",
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const TEAMS = ["Shelter Team", "Veterinary Team", "Foster Coordinator", "Adoption Coordinator"];

function optionNames(): (string | null)[] {
  return within(screen.getByLabelText("Posted by"))
    .getAllByRole("option")
    .map((option) => option.textContent);
}

describe("the bulletin form's byline", () => {
  it("starts a new notice as the shelter, and offers the editor's own name last", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const user = setupUser();
    renderWithLanguage(<BulletinFormDialog open onOpenChange={vi.fn()} onSave={onSave} />);

    expect(screen.getByLabelText("Posted by")).toHaveDisplayValue("Shelter Team");
    expect(optionNames()).toEqual([...TEAMS, "My name"]);

    await user.type(screen.getByLabelText(/Title \(English\)/i), STORED.title);
    await user.type(screen.getByLabelText(/Content \(English\)/i), STORED.content);
    await user.selectOptions(screen.getByLabelText("Posted by"), "My name");
    await user.click(screen.getByRole("button", { name: /Publish Bulletin/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].byline).toBe("self");
  });

  it("keeps the stored byline on an edit, and never offers the editor's own name", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const user = setupUser();
    renderWithLanguage(
      <BulletinFormDialog open onOpenChange={vi.fn()} onSave={onSave} editingBulletin={STORED} />
    );

    expect(screen.getByLabelText("Posted by")).toHaveDisplayValue("Keep “A Colleague”");
    expect(optionNames()).toEqual(["Keep “A Colleague”", ...TEAMS]);

    await user.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].byline).toBeUndefined();
  });

  it("sends the team an edit moves the notice to", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const user = setupUser();
    renderWithLanguage(
      <BulletinFormDialog open onOpenChange={vi.fn()} onSave={onSave} editingBulletin={STORED} />
    );

    await user.selectOptions(screen.getByLabelText("Posted by"), "Veterinary Team");
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].byline).toBe("veterinary");
  });

  it("goes back to the shelter when a new notice follows one signed by name", async () => {
    const user = setupUser();
    const props = { onOpenChange: vi.fn(), onSave: vi.fn() };
    const { rerender } = renderWithLanguage(<BulletinFormDialog open {...props} />);
    await user.selectOptions(screen.getByLabelText("Posted by"), "My name");

    rerender(<BulletinFormDialog open={false} {...props} />);
    rerender(<BulletinFormDialog open {...props} />);

    expect(screen.getByLabelText("Posted by")).toHaveDisplayValue("Shelter Team");
  });
});
