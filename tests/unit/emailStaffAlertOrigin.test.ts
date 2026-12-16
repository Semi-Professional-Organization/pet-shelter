import { describe, it, expect, vi, afterEach } from "vitest";
import type { AdoptionApplicationRecord } from "@/types/application";

/**
 * Regression guard for #266: staff new-application alert emails must link to
 * `APP_BASE_URL` rather than a hard-coded production origin.
 */

const SAMPLE_APPLICATION: AdoptionApplicationRecord = {
  id: "app-origin-probe-1",
  petId: "pet-001",
  petName: "Tuah",
  applicantName: "Aina Razak",
  email: "aina@example.test",
  phone: "012-3456789",
  address: "12 Jalan Test, Petaling Jaya",
  housingType: "landed",
  hasFencedYard: "yes",
  currentPets: "none",
  householdExperience: "first-time",
  applicantNotes: "Looking forward to meeting Tuah.",
  status: "SUBMITTED",
  createdAt: "2026-12-16T00:00:00.000Z",
  updatedAt: "2026-12-16T00:00:00.000Z",
};

describe("sendStaffApplicationAlert origin (#266)", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("uses NEXT_PUBLIC_APP_URL in both text and HTML admin links", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://staging.shelter.example/");
    vi.stubEnv("RESEND_API_KEY", "re_test_origin_key");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "msg-origin-1" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { sendStaffApplicationAlert } = await import("@/lib/email");
    const result = await sendStaffApplicationAlert(SAMPLE_APPLICATION);

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    const payload = JSON.parse(init.body) as { text: string; html: string };

    expect(payload.text).toContain("https://staging.shelter.example/admin/applications");
    expect(payload.html).toContain('href="https://staging.shelter.example/admin/applications"');
    expect(payload.text).not.toContain("https://hopeforstrays.org/admin/applications");
    expect(payload.html).not.toContain("https://hopeforstrays.org/admin/applications");
  });
});
