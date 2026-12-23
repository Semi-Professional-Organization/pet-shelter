import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { makePet, renderWithLanguage, setupUser } from "./support/render";

/**
 * A photo uploaded in the open form is deleted when it is removed again, because no record holds
 * it (#273). Once the form was sent that is no longer known: it now stays open while an edit is
 * saved, and after an edit whose answer never came (#335).
 */
vi.mock("@/lib/client/imageOptimization", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  optimizeImageForUpload: async (file: File) => ({ file, originalSize: 1, optimizedSize: 1, compressionRatio: 0 }),
}));

import { PetFormDialog } from "@/components/admin/PetFormDialog";

/** The one upload these tests make, answered at once. */
class AnsweredUpload extends EventTarget {
  upload = new EventTarget();
  status = 200;
  responseText = JSON.stringify({ success: true, url: "/uploads/new.webp", filename: "new.webp", size: 1 });
  open() {}
  send() {
    this.dispatchEvent(new Event("load"));
  }
}

const fetchSpy = vi.fn();
const deletes = () => fetchSpy.mock.calls.filter(([, init]) => init?.method === "DELETE").length;

beforeEach(() => {
  vi.stubGlobal("XMLHttpRequest", AnsweredUpload);
  fetchSpy.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchSpy);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** The uploaded photo's preview. */
const newPhoto = () => {
  const found = screen.getAllByAltText(/^upload 1$/i).find((img) => decodeURIComponent(img.getAttribute("src")!).includes("/uploads/new.webp"));
  if (!found) throw new Error("the uploaded photo is not shown");
  return found;
};

async function openWithNewPhoto(onSave: () => Promise<void>) {
  const user = setupUser();
  renderWithLanguage(
    <PetFormDialog
      open
      onOpenChange={vi.fn()}
      editingPet={makePet({ birthDate: "2024-06-12", rescueStory: "A rescue story long enough to save." })}
      onSave={onSave}
      canEmailSponsors={false}
    />
  );
  // The gallery's uploader: the main photo's has no free slot, so it offers no file input.
  const [input] = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
  await user.upload(input, new File(["x"], "new.png", { type: "image/png" }));
  const photo = await waitFor(newPhoto);
  const remove = within(photo.closest("div")!).getByRole("button", { name: /remove image/i });
  return { user, remove };
}

it("deletes a photo removed before the form was sent", async () => {
  const { user, remove } = await openWithNewPhoto(async () => {});

  await user.click(remove);

  expect(deletes()).toBe(1);
});

it.each([
  ["while it is being saved", () => new Promise<void>(() => {})],
  ["after a save that failed", () => Promise.reject(new Error("no answer"))],
])("keeps the file of a photo removed %s", async (_, answer) => {
  const onSave = vi.fn(answer);
  const { user, remove } = await openWithNewPhoto(onSave);
  await user.click(screen.getByRole("button", { name: /update pet profile/i }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

  await user.click(remove);

  expect(newPhoto).toThrow();
  expect(deletes()).toBe(0);
});
