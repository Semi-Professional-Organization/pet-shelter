import { describe, it, expect, vi, beforeEach } from "vitest";
import { signInAs } from "../setup/authSession";
import { ROLES } from "@/lib/security/permissions";
import type { AdoptionApplicationRecord, ApplicationStatus } from "@/types/application";

vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: vi.fn(),
}));
vi.mock("@/lib/server/applicationRepository", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/applicationRepository")>();
  return { ...actual, scheduleApplicationMeeting: vi.fn(actual.scheduleApplicationMeeting) };
});
vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendInterviewInvitationEmail: vi.fn(async () => undefined),
}));

import { lookupApplicationStatusAction, scheduleApplicationInterview } from "@/actions/applications";
import {
  findServerApplicationById,
  insertServerApplication,
  scheduleApplicationMeeting,
} from "@/lib/server/applicationRepository";
import { sendInterviewInvitationEmail } from "@/lib/email";

/**
 * Scheduling a meet and greet is one write, and says what it wrote.
 *
 * The review dialog followed every schedule with a status save of its own, so the board
 * would show the change: that replaced the meeting's notes, sent a second email and moved
 * decided applications back to Under Review. The action now answers with the status and
 * notes it wrote, which the board shows instead. It also used to ignore a write the
 * repository refused and send the invitation anyway. Every case fails against the action
 * before 2026-10-20, which answered only `{ success: true }`.
 */
const MEETING = {
  interviewDate: "2026-11-02",
  interviewTime: "14:00",
  meetingType: "in_person" as const,
  location: "Hope for Strays Shelter, Petaling Jaya",
  coordinatorNotes: "Bring the resident dog.",
  notifyApplicant: true,
  seen: { status: "UNDER_REVIEW" as const },
};

function application(id: string, status: ApplicationStatus): AdoptionApplicationRecord {
  return {
    id,
    petId: "pet-001",
    petName: "Barnaby",
    applicantName: "Sarah Tan",
    email: "sarah.tan@example.com",
    phone: "012-345 6789",
    address: "No. 14, Jalan SS 2/60, Petaling Jaya",
    housingType: "landed_terrace",
    hasFencedYard: "yes",
    currentPets: "none",
    householdExperience: "experienced",
    status,
    adminReviewNotes: "Home check passed.",
    createdAt: "2026-10-01",
    updatedAt: "2026-10-01",
  } as AdoptionApplicationRecord;
}

describe("scheduleApplicationInterview", () => {
  beforeEach(async () => {
    await signInAs(ROLES.VOLUNTEER_COORDINATOR);
    const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
    vi.mocked(findMemberAuthStateById).mockResolvedValue({
      role: ROLES.VOLUNTEER_COORDINATOR,
      status: "ACTIVE",
      name: "Test Member",
      email: "member@hopeforstrays.org",
    });
    vi.mocked(sendInterviewInvitationEmail).mockClear();
  });

  it("moves a submitted application to Under Review and answers with the status it wrote", async () => {
    await insertServerApplication(application("app-meet-1", "SUBMITTED"));

    const result = await scheduleApplicationInterview({
      applicationId: "app-meet-1",
      ...MEETING,
      seen: { status: "SUBMITTED" },
    });

    const stored = findServerApplicationById("app-meet-1");
    expect(stored?.status).toBe("UNDER_REVIEW");
    expect(result).toEqual({ success: true, status: "UNDER_REVIEW" });
    expect(stored).toMatchObject({
      adminReviewNotes: expect.stringContaining("Location: Hope for Strays Shelter, Petaling Jaya"),
      interviewAt: "2026-11-02T14:00:00.000Z",
      interviewLocation: MEETING.location,
      interviewMeetingType: "in_person",
    });
  });

  it("appends the meeting after the review notes already written, which it used to replace", async () => {
    // #169 section 3. Fails against the action before 2026-12-16, which wrote the meeting as
    // the whole of the notes.
    await insertServerApplication(application("app-meet-4", "UNDER_REVIEW"));

    await scheduleApplicationInterview({ applicationId: "app-meet-4", ...MEETING });

    expect(findServerApplicationById("app-meet-4")?.adminReviewNotes).toBe(
      "Home check passed.\n\n" +
        "[Meet & Greet Scheduled: 2026-11-02 at 14:00 (In-Person Visit) - Location: Hope for Strays Shelter, Petaling Jaya] Bring the resident dog."
    );
  });

  it("tells the applicant the latest meeting when a reschedule left the earlier one in the notes", async () => {
    // Appending keeps every meeting line, oldest first. An interview with no milestone columns
    // (one from before them, or a reschedule whose columns were not written) is read back from
    // the notes, and the first line there is the meeting that was moved. Replacing the notes
    // used to leave only the latest. Fails against the reader before 2026-12-17.
    await insertServerApplication({
      ...application("app-meet-6", "UNDER_REVIEW"),
      adminReviewNotes:
        "Home check passed.\n\n" +
        "[Meet & Greet Scheduled: 2026-11-02 at 14:00 (In-Person Visit) - Location: Shelter] First slot.\n\n" +
        "[Meet & Greet Scheduled: 2026-11-05 at 10:00 (Virtual Video Call) - Location: https://meet.example.test/x] Moved.",
    });

    const lookup = await lookupApplicationStatusAction({
      referenceId: "app-meet-6",
      email: "sarah.tan@example.com",
    });

    expect(lookup.data?.interviewDetails).toEqual({
      interviewDate: "2026-11-05",
      interviewTime: "10:00",
      meetingType: "video_call",
      location: "https://meet.example.test/x",
    });
  });

  it("shows no meeting when the latest meeting line cannot be read, rather than the one it replaced", async () => {
    // A time the columns could not take ("2pm") cannot be read back from the notes either. The
    // replaced notes then showed no meeting; the kept notes must not show the earlier one.
    await insertServerApplication({
      ...application("app-meet-7", "UNDER_REVIEW"),
      adminReviewNotes:
        "[Meet & Greet Scheduled: 2026-11-02 at 14:00 (In-Person Visit) - Location: Shelter] First slot.\n\n" +
        "[Meet & Greet Scheduled: 2026-11-05 at 2pm (In-Person Visit) - Location: Shelter] Moved.",
    });

    const lookup = await lookupApplicationStatusAction({
      referenceId: "app-meet-7",
      email: "sarah.tan@example.com",
    });

    expect(lookup.success).toBe(true);
    expect(lookup.data?.interviewDetails).toBeUndefined();
  });

  it("hands the applicant no review notes once a meeting is appended to them", async () => {
    // The kept notes no longer start with the meeting; the applicant must still receive none of
    // them. The lookup carries no review notes at all since 2026-12-18 (owner's decision on
    // PR #334), so the whole answer is searched rather than one field.
    await insertServerApplication(application("app-meet-5", "SUBMITTED"));
    await scheduleApplicationInterview({ applicationId: "app-meet-5", ...MEETING, seen: { status: "SUBMITTED" } });

    const lookup = await lookupApplicationStatusAction({
      referenceId: "app-meet-5",
      email: "sarah.tan@example.com",
    });

    expect(lookup.success).toBe(true);
    expect(JSON.stringify(lookup)).not.toContain("Home check passed.");
    expect(lookup.data?.interviewDetails).toMatchObject({ interviewDate: "2026-11-02", interviewTime: "14:00" });
  });

  it("keeps a decided application's status", async () => {
    await insertServerApplication(application("app-meet-2", "APPROVED"));

    const result = await scheduleApplicationInterview({
      applicationId: "app-meet-2",
      ...MEETING,
      seen: { status: "APPROVED" },
    });

    expect(result).toMatchObject({ success: true, status: "APPROVED" });
    expect(findServerApplicationById("app-meet-2")?.status).toBe("APPROVED");
  });

  it.each([
    ["a time", { interviewTime: "2pm" }],
    ["a date", { interviewDate: "02/11/2026" }],
  ])("refuses %s it cannot read, and writes and sends nothing", async (_label, unreadable) => {
    await insertServerApplication(application("app-meet-8", "SUBMITTED"));

    const result = await scheduleApplicationInterview({ applicationId: "app-meet-8", ...MEETING, ...unreadable });

    expect(result).toEqual({ success: false, error: "Meeting date and time could not be understood." });
    expect(findServerApplicationById("app-meet-8")).toEqual(application("app-meet-8", "SUBMITTED"));
    expect(sendInterviewInvitationEmail).not.toHaveBeenCalled();
  });

  it("answers for an application that does not exist", async () => {
    const result = await scheduleApplicationInterview({ applicationId: "app-meet-none", ...MEETING });

    expect(result).toEqual({ success: false, error: "Application not found", gone: true });
    expect(sendInterviewInvitationEmail).not.toHaveBeenCalled();
  });

  it("stops at a write the repository refused, before the invitation goes out", async () => {
    await insertServerApplication(application("app-meet-3", "SUBMITTED"));
    const refusal = "Someone else changed this application.";
    vi.mocked(scheduleApplicationMeeting).mockResolvedValueOnce({ success: false, error: refusal });

    const result = await scheduleApplicationInterview({ applicationId: "app-meet-3", ...MEETING });

    expect(result).toEqual({ success: false, error: refusal });
    expect(sendInterviewInvitationEmail).not.toHaveBeenCalled();
  });
});
