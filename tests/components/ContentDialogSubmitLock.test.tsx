import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";

import { FaqFormDialog } from "@/components/admin/FaqFormDialog";
import { BulletinFormDialog } from "@/components/admin/BulletinFormDialog";
import { renderWithLanguage, setupUser } from "./support/render";

/**
 * Regression guards for #149: FaqFormDialog and BulletinFormDialog must lock
 * Save from the first successful submit until reopened (so a click during the
 * dialog's closing animation cannot create a duplicate entry), while unlocking
 * for retry if `onSave` reports failure (`false`).
 */

describe("FaqFormDialog submit lock (#149)", () => {
  it("calls onSave once when Save is clicked again after settling while still mounted, and unlocks on reopen", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    const user = setupUser();

    const { rerender } = renderWithLanguage(
      <FaqFormDialog open onOpenChange={onOpenChange} onSave={onSave} />
    );

    await user.type(
      screen.getByLabelText(/Question \(English\)/i),
      "How long does adoption take?"
    );
    await user.type(
      screen.getByLabelText(/Answer \(English\)/i),
      "Usually between three and seven days after the meet and greet."
    );

    const saveButton = screen.getByRole("button", { name: /Create FAQ/i });
    await user.click(saveButton);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    // Still mounted (e.g. closing animation): Save stays disabled so a second click does nothing.
    expect(saveButton).toBeDisabled();
    await user.click(saveButton);
    expect(onSave).toHaveBeenCalledTimes(1);

    // Closing and opening again unlocks Save for the next entry.
    rerender(<FaqFormDialog open={false} onOpenChange={onOpenChange} onSave={onSave} />);
    rerender(<FaqFormDialog open onOpenChange={onOpenChange} onSave={onSave} />);

    expect(screen.getByRole("button", { name: /Create FAQ/i })).not.toBeDisabled();
  });

  it("unlocks Save for retry when onSave returns false (server error keeping dialog open)", async () => {
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const user = setupUser();

    renderWithLanguage(<FaqFormDialog open onOpenChange={vi.fn()} onSave={onSave} />);

    await user.type(
      screen.getByLabelText(/Question \(English\)/i),
      "What vaccinations do rescued pets receive?"
    );
    await user.type(
      screen.getByLabelText(/Answer \(English\)/i),
      "All dogs and cats receive core vaccinations before adoption."
    );

    const saveButton = screen.getByRole("button", { name: /Create FAQ/i });
    await user.click(saveButton);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(saveButton).not.toBeDisabled());

    await user.click(saveButton);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(saveButton).toBeDisabled();
  });

  it("unlocks Save for retry without unhandled rejection when onSave throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(new Error("network blip"))
      .mockResolvedValueOnce(true);
    const user = setupUser();

    try {
      renderWithLanguage(<FaqFormDialog open onOpenChange={vi.fn()} onSave={onSave} />);

      await user.type(
        screen.getByLabelText(/Question \(English\)/i),
        "Can I foster before adopting?"
      );
      await user.type(
        screen.getByLabelText(/Answer \(English\)/i),
        "Yes, foster-to-adopt arrangements can be discussed with our coordinators."
      );

      const saveButton = screen.getByRole("button", { name: /Create FAQ/i });
      await user.click(saveButton);

      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(saveButton).not.toBeDisabled());

      await user.click(saveButton);
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
      expect(saveButton).toBeDisabled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("BulletinFormDialog submit lock (#149)", () => {
  it("calls onSave once when Save is clicked again after settling while still mounted, and unlocks on reopen", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    const user = setupUser();

    const { rerender } = renderWithLanguage(
      <BulletinFormDialog open onOpenChange={onOpenChange} onSave={onSave} />
    );

    await user.type(
      screen.getByLabelText(/Title \(English\)/i),
      "Weekend vaccination clinic"
    );
    await user.type(
      screen.getByLabelText(/Content \(English\)/i),
      "Bring your adopted pets for a free health check this Saturday morning."
    );

    const saveButton = screen.getByRole("button", { name: /Publish Bulletin/i });
    await user.click(saveButton);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(saveButton).toBeDisabled();
    await user.click(saveButton);
    expect(onSave).toHaveBeenCalledTimes(1);

    rerender(<BulletinFormDialog open={false} onOpenChange={onOpenChange} onSave={onSave} />);
    rerender(<BulletinFormDialog open onOpenChange={onOpenChange} onSave={onSave} />);

    expect(screen.getByRole("button", { name: /Publish Bulletin/i })).not.toBeDisabled();
  });

  it("unlocks Save for retry when onSave returns false", async () => {
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const user = setupUser();

    renderWithLanguage(<BulletinFormDialog open onOpenChange={vi.fn()} onSave={onSave} />);

    await user.type(
      screen.getByLabelText(/Title \(English\)/i),
      "Urgent foster appeal"
    );
    await user.type(
      screen.getByLabelText(/Content \(English\)/i),
      "Three young puppies need short-term foster homes for two weeks."
    );

    const saveButton = screen.getByRole("button", { name: /Publish Bulletin/i });
    await user.click(saveButton);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(saveButton).not.toBeDisabled());

    await user.click(saveButton);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(saveButton).toBeDisabled();
  });

  it("unlocks Save for retry without unhandled rejection when onSave throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(new Error("network blip"))
      .mockResolvedValueOnce(true);
    const user = setupUser();

    try {
      renderWithLanguage(<BulletinFormDialog open onOpenChange={vi.fn()} onSave={onSave} />);

      await user.type(screen.getByLabelText(/Title \(English\)/i), "Clinic reschedule");
      await user.type(
        screen.getByLabelText(/Content \(English\)/i),
        "Clinic moved to Sunday morning at 10am."
      );

      const saveButton = screen.getByRole("button", { name: /Publish Bulletin/i });
      await user.click(saveButton);

      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(saveButton).not.toBeDisabled());

      await user.click(saveButton);
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
      expect(saveButton).toBeDisabled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
