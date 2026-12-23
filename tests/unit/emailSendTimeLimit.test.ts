import { afterEach, describe, expect, it, vi } from "vitest";

import { getAuditLogs } from "@/lib/domain/auditLog";
import { EMAIL_SEND_TIMEOUT_MS, sendApplicationStatusUpdateEmail } from "@/lib/email";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const APPLICATION = {
  id: "app-time-limit",
  petName: "Kopi",
  applicantName: "Tan Ah Kow",
  email: "tan@example.com",
  phone: "012-3456789",
};

/**
 * A provider that takes the request and never answers. It settles only when the caller's own
 * signal aborts, as `fetch` does; with no signal it hangs for good, which is #381.
 */
function stubProviderNeverAnswers() {
  vi.stubEnv("RESEND_API_KEY", "test_key");
  return vi.spyOn(globalThis, "fetch").mockImplementation(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })
  );
}

describe("an email send's own time limit", () => {
  it("gives up on a provider that never answers, and records the failure", async () => {
    vi.useFakeTimers();
    stubProviderNeverAnswers();

    let settled: Awaited<ReturnType<typeof sendApplicationStatusUpdateEmail>> | undefined;
    void sendApplicationStatusUpdateEmail(APPLICATION, "APPROVED").then((result) => {
      settled = result;
    });

    await vi.advanceTimersByTimeAsync(EMAIL_SEND_TIMEOUT_MS - 1);
    expect(settled).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toMatchObject({ success: false });
    expect(settled?.error).toMatch(/no answer/i);

    const failed = getAuditLogs(10).find(
      (entry) => entry.action === "EMAIL_FAILED" && entry.entityId === APPLICATION.id
    );
    expect(failed?.details?.error).toMatch(/no answer/i);
  });

  // The photo update's cut-off and the access-request alert are both sized around it.
  it("is no more than eight seconds", () => {
    expect(EMAIL_SEND_TIMEOUT_MS).toBeLessThanOrEqual(8_000);
  });

  it("leaves no timer running after a send that was answered", async () => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_API_KEY", "test_key");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ id: "resend-msg-test" }),
    } as unknown as Response);

    const result = await sendApplicationStatusUpdateEmail(APPLICATION, "APPROVED");

    expect(result.success).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

/** A provider that sends its status line at once, and whose body then behaves as `body` says. */
function stubProviderAnswer(status: number, body: (signal: AbortSignal | null | undefined) => ReadableStream | string) {
  vi.stubEnv("RESEND_API_KEY", "test_key");
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (_input, init) => new Response(body(init?.signal), { status })
  );
}

/** A body that never ends, until the caller's signal aborts it, as `fetch` does. */
const stalledBody = (signal: AbortSignal | null | undefined) =>
  new ReadableStream({
    start(controller) {
      signal?.addEventListener("abort", () => controller.error(signal.reason));
    },
  });

/** Sends one email, lets its time limit pass, and returns the answer with its audit entry. */
async function sendPastTheLimit() {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const sending = sendApplicationStatusUpdateEmail(APPLICATION, "APPROVED");
  await vi.advanceTimersByTimeAsync(EMAIL_SEND_TIMEOUT_MS);
  const result = await sending;
  const entries = getAuditLogs(10).filter((entry) => entry.entityId === APPLICATION.id);
  expect(entries).toHaveLength(1);
  return { result, entry: entries[0] };
}

describe("a provider that answered, whose answer could not be read", () => {
  it.each([
    ["stalls", stalledBody],
    ["is not JSON", () => "<html>OK</html>"],
    ["is empty", () => ""],
    ["is null", () => "null"],
    ["has no id", () => "{}"],
  ])("counts the email as sent when the answer to an accepted one %s", async (_label, body) => {
    stubProviderAnswer(200, body);

    const { result, entry } = await sendPastTheLimit();

    expect(result).toEqual({ success: true });
    expect(entry.action).toBe("EMAIL_SENT");
    expect(entry.details?.note).toMatch(/accepted.*id/i);
    expect(entry.details).not.toHaveProperty("error");
  });

  it("adds no note when the id was read", async () => {
    stubProviderAnswer(200, () => JSON.stringify({ id: "resend-msg-test" }));

    const { result, entry } = await sendPastTheLimit();

    expect(result).toEqual({ success: true, messageId: "resend-msg-test" });
    expect(entry.details).toMatchObject({ messageId: "resend-msg-test" });
    expect(entry.details).not.toHaveProperty("note");
  });

  it("keeps the status code of a refusal whose text stalls", async () => {
    stubProviderAnswer(422, stalledBody);

    const { result, entry } = await sendPastTheLimit();

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/^HTTP 422: /);
    expect(entry.action).toBe("EMAIL_FAILED");
    expect(entry.details?.error).toMatch(/^HTTP 422: /);
    expect(entry.details?.error).not.toMatch(/no answer/i);
  });
});

describe("the plain-text half of a decision email", () => {
  async function plainText(status: Parameters<typeof sendApplicationStatusUpdateEmail>[1], notes?: string) {
    vi.stubEnv("RESEND_API_KEY", "test_key");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockClear().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "resend-msg-test" }),
    } as unknown as Response);

    await sendApplicationStatusUpdateEmail(APPLICATION, status, notes);

    return (JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)) as { text: string }).text;
  }

  it("thanks a declined applicant and explains, as the HTML does", async () => {
    const text = await plainText("REJECTED");

    expect(text).toContain("Thank you so much for your interest in adopting Kopi");
    expect(text).toContain("we are unable to proceed with this adoption match at this time");
    expect(text).toContain("We warmly encourage you to check back");
    expect(text).not.toContain("Status: REJECTED");
  });

  it("congratulates an approved applicant and lists the next steps", async () => {
    const text = await plainText("APPROVED");

    expect(text).toContain("Congratulations Tan Ah Kow!");
    expect(text).toContain("1. Adoption Appointment:");
    expect(text).toContain("2. Medical Dossier:");
    expect(text).toContain("3. Starter Essentials:");
    expect(text).not.toContain("Status: APPROVED");
  });

  it("tells an applicant under review what is happening", async () => {
    const text = await plainText("UNDER_REVIEW");

    expect(text).toContain("currently reviewing your application details");
    expect(text).toContain("012-3456789");
    expect(text).toContain("Thank you for your patience");
  });

  it("carries no markup and no HTML entity", async () => {
    for (const status of ["APPROVED", "UNDER_REVIEW", "REJECTED", "SUBMITTED"] as const) {
      const text = await plainText(status, "Bring <the lease> & your IC");

      expect(text).not.toMatch(/<\/?(p|div|strong|ol|li|a|em|h3|br)\b/);
      expect(text).not.toMatch(/&(amp|lt|gt|rarr|quot|#\d+);/);
      expect(text).toContain("Bring <the lease> & your IC");
    }
  });

  it.each([
    ["APPROVED", "Coordinator Remarks:"],
    ["UNDER_REVIEW", "Coordinator Notes:"],
    ["REJECTED", "Shelter Feedback:"],
  ] as const)("heads the coordinator's message in a %s email as the HTML does", async (status, heading) => {
    expect(await plainText(status, "See you Saturday")).toContain(`${heading}\nSee you Saturday`);
  });

  it("keeps the tracking link and the shelter's contact details", async () => {
    for (const status of ["APPROVED", "UNDER_REVIEW", "SUBMITTED"] as const) {
      const text = await plainText(status);

      expect(text).toContain("/applications/track?ref=app-time-limit");
      expect(text).toContain("Hope for Strays Animal Shelter");
    }
  });
});
