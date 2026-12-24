import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";

import { PetFormDialog } from "@/components/admin/PetFormDialog";
import type { Pet } from "@/types/pet";
import { makePet, renderWithLanguage, setupUser } from "./support/render";

/**
 * Whether the pet form offers to email an animal's sponsors about new photos (#274).
 *
 * The action emails only for a member with SEND_SHELTER_EMAIL, so for anyone else a ticked
 * "Notify active sponsors" box would promise an email that is never sent.
 */

const ADDED = "https://example.test/added.jpg";

/** The real uploader compresses in a canvas and posts by XHR; only its result matters here. */
vi.mock("@/components/admin/ImageUpload", () => ({
  ImageUpload: ({
    description,
    onImagesChange,
  }: {
    description: string;
    onImagesChange: (images: Array<{ url: string; name: string; size: number }>) => void;
  }) => (
    <button type="button" onClick={() => onImagesChange([{ url: ADDED, name: "added.jpg", size: 1 }])}>
      {description}
    </button>
  ),
}));

/** Sponsorship on unless a case says otherwise: these cases are about who may send the email. */
function renderEdit(canEmailSponsors: boolean, pet: Partial<Pet> = {}, sponsorshipEnabled = true) {
  const onSave = vi.fn();
  renderWithLanguage(
    <PetFormDialog
      open
      onOpenChange={vi.fn()}
      editingPet={makePet({ birthDate: "2024-06-12", galleryImages: [], ...pet })}
      onSave={onSave}
      canEmailSponsors={canEmailSponsors}
      sponsorshipEnabled={sponsorshipEnabled}
    />
  );
  return { onSave, user: setupUser() };
}

const notifyCheckbox = () => screen.queryByRole("checkbox", { name: /notify active sponsors/i });
/** In a live region, since it appears while focus is still on the uploader. */
const notEmailedNote = () =>
  screen.queryAllByRole("status").find((el) => /sponsors will not be emailed/i.test(el.textContent ?? "")) ?? null;

describe("PetFormDialog and sponsor emails", () => {
  it("offers the email to a member who can send it, and submits the choice", async () => {
    const { onSave, user } = renderEdit(true);
    expect(notifyCheckbox()).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /3 more photos/i }));
    expect(notifyCheckbox()).toBeChecked();
    expect(notEmailedNote()).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /update pet profile/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][1]).toEqual({ notifySponsors: true, caption: undefined });
  });

  it("says no email goes out to a member who cannot send one, and still saves the photo", async () => {
    const { onSave, user } = renderEdit(false);
    expect(notEmailedNote()).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /3 more photos/i }));
    expect(notifyCheckbox()).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/caregiver note/i)).not.toBeInTheDocument();
    expect(notEmailedNote()).toHaveTextContent(/super admin/i);

    await user.click(screen.getByRole("button", { name: /update pet profile/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ galleryImages: [ADDED] });
    expect(onSave.mock.calls[0][1]).toBeUndefined();
  });

  it.each([true, false])(
    "says an archived animal's sponsors are not emailed, whoever saves (can email: %s)",
    async (canEmailSponsors) => {
      const { onSave, user } = renderEdit(canEmailSponsors, { isArchived: true });

      await user.click(screen.getByRole("button", { name: /3 more photos/i }));
      expect(notifyCheckbox()).not.toBeInTheDocument();
      expect(notEmailedNote()).toHaveTextContent(/archived/i);
      expect(notEmailedNote()).not.toHaveTextContent(/super admin/i);

      await user.click(screen.getByRole("button", { name: /update pet profile/i }));
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      expect(onSave.mock.calls[0][1]).toBeUndefined();
    }
  );

  // With sponsorship off there is nobody to tell, so the form offers no email and explains no
  // refusal, whoever saves; the photo is still saved. The dispatcher refuses as well.
  it.each([true, false])(
    "offers no sponsor email and no note with sponsorship off (can email: %s)",
    async (canEmailSponsors) => {
      const { onSave, user } = renderEdit(canEmailSponsors, {}, false);

      await user.click(screen.getByRole("button", { name: /3 more photos/i }));
      expect(notifyCheckbox()).not.toBeInTheDocument();
      expect(notEmailedNote()).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /update pet profile/i }));
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      expect(onSave.mock.calls[0][0]).toMatchObject({ galleryImages: [ADDED] });
      expect(onSave.mock.calls[0][1]).toBeUndefined();
    }
  );
});
