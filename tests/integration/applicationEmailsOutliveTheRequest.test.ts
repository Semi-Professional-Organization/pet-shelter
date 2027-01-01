import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import {
  getPrismaDouble,
  makeDbApplication,
  makeDbPet,
  resetPrismaDouble,
  type PrismaDouble,
} from "./support/prismaDouble";
import { signInAs } from "../setup/authSession";

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

vi.mock("@/lib/email", () => ({
  sendApplicationConfirmationEmail: vi.fn().mockResolvedValue({ success: true }),
  sendStaffApplicationAlert: vi.fn().mockResolvedValue({ success: true }),
  sendApplicationStatusUpdateEmail: vi.fn().mockResolvedValue({ success: true }),
  sendInterviewInvitationEmail: vi.fn().mockResolvedValue({ success: true }),
}));

// Holds the work instead of running it, so a send started any other way is seen.
const scheduled = vi.hoisted(() => [] as Array<() => Promise<unknown>>);
vi.mock("@/lib/scheduleAfterResponse", () => ({
  scheduleAfterResponse: (work: () => Promise<unknown>) => void scheduled.push(work),
}));

import {
  scheduleApplicationInterview,
  submitApplication,
  updateApplicationStatus,
} from "@/actions/applications";
import {
  sendApplicationConfirmationEmail,
  sendApplicationStatusUpdateEmail,
  sendInterviewInvitationEmail,
  sendStaffApplicationAlert,
} from "@/lib/email";

/**
 * Tier 3a: every application email is handed to `scheduleAfterResponse` (#369).
 *
 * They were promises nothing held, and a serverless host may freeze the function once the response
 * is sent. An email still in flight was lost with neither an EMAIL_SENT nor an EMAIL_FAILED entry.
 */
const SENDS = [
  sendApplicationConfirmationEmail,
  sendStaffApplicationAlert,
  sendApplicationStatusUpdateEmail,
  sendInterviewInvitationEmail,
];

const ROW = makeDbApplication({ id: "itest-app-emails", status: "SUBMITTED", petId: null });

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  scheduled.length = 0;
  for (const send of SENDS) vi.mocked(send).mockClear();
  double.adoptionApplication.findUnique.mockResolvedValue(ROW);
  double.adoptionApplication.updateMany.mockResolvedValue({ count: 1 });
  await signInAs("COORDINATOR");
});

/** Nothing was sent by the action itself; then runs what it scheduled. */
async function respondThenRunScheduled() {
  for (const send of SENDS) expect(send).not.toHaveBeenCalled();
  await Promise.all(scheduled.map((work) => work()));
}

describe("application emails are sent by work the platform waits for", () => {
  it("the applicant's confirmation and the staff alert", async () => {
    double.pet.findUnique.mockResolvedValue(makeDbPet({ id: "pet-001", name: "Bella", status: "Available" }));

    const result = await submitApplication({
      petId: "pet-001",
      petName: "Bella",
      applicantName: "Aisha Rahman",
      email: "aisha@example.test",
      phone: "0123456789",
      address: "12 Jalan Test, 50000 Kuala Lumpur",
      identification: "880101-14-5678",
      housingType: "landed_terrace",
      hasFencedYard: "yes",
      currentPets: "none",
      landlordApproval: "owner_occupied",
      householdExperience: "experienced",
      vetClinic: "Klinik Haiwan SS2",
      dailyAloneHours: "4_to_8",
    });

    expect(result).toMatchObject({ success: true });
    await respondThenRunScheduled();
    expect(sendApplicationConfirmationEmail).toHaveBeenCalledExactlyOnceWith(result.data);
    expect(sendStaffApplicationAlert).toHaveBeenCalledExactlyOnceWith(result.data);
  });

  it("the decision", async () => {
    const result = await updateApplicationStatus({
      id: ROW.id,
      status: "UNDER_REVIEW",
      applicantMessage: "See you on Saturday",
      seen: { status: ROW.status, adminReviewNotes: ROW.adminReviewNotes ?? "" },
    });

    expect(result).toEqual({ success: true });
    await respondThenRunScheduled();
    expect(sendApplicationStatusUpdateEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ROW.id, email: ROW.email }),
      "UNDER_REVIEW",
      "See you on Saturday"
    );
  });

  it("the interview invitation", async () => {
    const result = await scheduleApplicationInterview({
      applicationId: ROW.id,
      interviewDate: "2027-01-09",
      interviewTime: "14:00",
      meetingType: "in_person",
      location: "Shelter",
      notifyApplicant: true,
      seen: { status: ROW.status },
    });

    expect(result).toMatchObject({ success: true });
    await respondThenRunScheduled();
    expect(sendInterviewInvitationEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: ROW.id }),
      expect.objectContaining({ interviewDate: "2027-01-09", location: "Shelter" })
    );
  });
});
