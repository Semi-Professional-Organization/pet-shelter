import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { AdoptionApplicationRecord } from "@/types/application";
import { renderWithLanguage, setupUser } from "./support/render";

vi.mock("@/actions/applications", () => ({
  updateApplicationStatus: vi.fn(),
  deleteApplication: vi.fn(),
  scheduleApplicationInterview: vi.fn(),
  recordApplicationHomeVisit: vi.fn(),
}));

import { ApplicationDataTable } from "@/components/admin/ApplicationDataTable";
import { PetFormDialog } from "@/components/admin/PetFormDialog";

const APPLICATION: AdoptionApplicationRecord = {
  id: "app-test-1",
  petId: "pet-001",
  petName: "Barnaby",
  petBreed: "Kampung Dog",
  applicantName: "Sarah Tan",
  email: "sarah.tan@example.com",
  phone: "012-345 6789",
  address: "No. 14, Jalan SS 2/60, Petaling Jaya",
  housingType: "landed_terrace",
  hasFencedYard: "yes",
  currentPets: "none",
  currentPetDetails: "",
  householdExperience: "experienced",
  applicantNotes: "",
  status: "SUBMITTED",
  adminReviewNotes: "",
  createdAt: "2026-10-01",
  updatedAt: "2026-10-01",
} as AdoptionApplicationRecord;

describe("admin date defaults before 08:00 in Malaysia, while UTC is on the day before", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T01:00:00+08:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves an animal born today with today as its birthday and its intake date (#146, #111)", async () => {
    const onSave = vi.fn();
    const user = setupUser();
    const dialog = (open: boolean) => (
      <PetFormDialog open={open} onOpenChange={vi.fn()} editingPet={null} onSave={onSave} canEmailSponsors />
    );
    renderWithLanguage(dialog(true));

    await user.type(screen.getByLabelText(/pet name/i), "Barnaby");
    await user.type(screen.getByLabelText(/^breed/i), "Mixed");
    await user.type(screen.getByLabelText(/short card summary/i), "Calm leashed dog");
    await user.type(screen.getByLabelText(/full rescue background story/i), "Born in PJ.");
    fireEvent.change(screen.getByLabelText(/^birth date/i), { target: { value: "2026-12-23" } });
    await user.click(screen.getByRole("button", { name: /create pet record/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      birthDate: "2026-12-23",
      intakeDate: "2026-12-23",
    });
  });

  it("limits the intake date to today here, not in UTC (#547)", () => {
    renderWithLanguage(
      <PetFormDialog open onOpenChange={vi.fn()} editingPet={null} onSave={vi.fn()} canEmailSponsors />
    );

    expect(screen.getByLabelText(/^intake date/i)).toHaveAttribute("max", "2026-12-23");
  });

  it("accepts an animal born after midnight on a form opened before it (#547)", async () => {
    vi.setSystemTime(new Date("2026-12-22T23:50:00+08:00"));
    const onSave = vi.fn();
    const user = setupUser();
    renderWithLanguage(
      <PetFormDialog open onOpenChange={vi.fn()} editingPet={null} onSave={onSave} canEmailSponsors />
    );
    expect(screen.getByLabelText(/^intake date/i)).toHaveValue("2026-12-22");

    vi.setSystemTime(new Date("2026-12-23T00:10:00+08:00"));
    await user.type(screen.getByLabelText(/pet name/i), "Barnaby");
    await user.type(screen.getByLabelText(/^breed/i), "Mixed");
    await user.type(screen.getByLabelText(/short card summary/i), "Calm leashed dog");
    await user.type(screen.getByLabelText(/full rescue background story/i), "Born in PJ.");
    fireEvent.change(screen.getByLabelText(/^intake date/i), { target: { value: "2026-12-23" } });
    fireEvent.change(screen.getByLabelText(/^birth date/i), { target: { value: "2026-12-23" } });
    await user.click(screen.getByRole("button", { name: /create pet record/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      birthDate: "2026-12-23",
      intakeDate: "2026-12-23",
    });
  });

  it("offers tomorrow, not today, as the meeting date (#146)", async () => {
    const user = setupUser();
    render(<ApplicationDataTable initialApplications={[APPLICATION]} canReview canDelete />);

    await user.click(screen.getByRole("button", { name: /View/i }));
    const dialog = within(screen.getByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: /meet|interview|schedule/i }));

    expect(dialog.getByLabelText(/appointment date/i)).toHaveValue("2026-12-24");
  });
});
