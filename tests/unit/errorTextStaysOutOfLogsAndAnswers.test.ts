import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchAuditLogsAction } from "@/actions/audit";
import { requestAccessAction } from "@/actions/auth";
import { createBulletinAction } from "@/actions/bulletins";
import {
  createFaqAction,
  deleteFaqAction,
  getFaqsAction,
  reorderFaqAction,
  toggleFaqPublishedAction,
  updateFaqAction,
} from "@/actions/faqs";
import { inviteMember } from "@/actions/members";
import { sendTestEmailAction, updateShelterSettings } from "@/actions/settings";
import { createExpenseItemAction } from "@/actions/transparency";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { dispatchPetPhotoUpdate } from "@/lib/domain/photoUpdateDispatch";
import { sponsorSessionNamesASponsor } from "@/lib/domain/sponsorAccess";
import { sendDonationReceiptEmail, sendVolunteerApplicationAlertEmail } from "@/lib/email";
import { createNotificationToken } from "@/lib/notificationTokens";
import { scheduleAfterResponse } from "@/lib/scheduleAfterResponse";
import { ROLES } from "@/lib/security/permissions";
import { checkSharedRateLimit } from "@/lib/security/sharedRateLimit";
import { setSponsorSessionCookie } from "@/lib/security/sponsorSession";
import { getPublicBulletins } from "@/lib/server/bulletinRepository";
import { findDonationByReceiptNumber, listDonations } from "@/lib/server/donationLedger";
import { partitionByConsent } from "@/lib/server/notificationPreferences";
import {
  archiveServerPet,
  findPetForWriteAsync,
  getServerPets,
  updateServerPet,
} from "@/lib/server/petRepository";
import { listActiveSponsorshipsForPet } from "@/lib/server/sponsorshipLedger";
import {
  readAllocationSummary,
  readHomeImpactStats,
  readTransparencySnapshot,
} from "@/lib/server/transparencyRepository";
import { findMemberRow, signInAs, TEST_ADMIN_ACTOR } from "../setup/authSession";
import { enableSponsorship } from "../support/sponsorshipFlag";

/** Stands for a person's details in the text of a database error. */
const QUOTED = "probe.person@example.com";

const db = vi.hoisted(() => ({ failure: new Error("unset") as Error }));

vi.mock("@/lib/server/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/prisma")>();
  // Prisma's own promises start nothing until awaited, and a batch creates several it never awaits.
  const refuse = () => ({
    then: (ok: never, no: never) => Promise.reject(db.failure).then(ok, no),
    catch: (no: never) => Promise.reject(db.failure).catch(no),
    finally: (done: never) => Promise.reject(db.failure).finally(done),
  });
  const refusingModel = new Proxy({}, { get: () => refuse });
  const user = {
    ...Object.fromEntries(["count", "create", "findMany", "update", "updateMany"].map((m) => [m, refuse])),
    // The lookup every guarded call makes. Any other lookup of a member fails like the rest.
    findUnique: (args?: { where?: { id?: string } }) =>
      args?.where?.id ? Promise.resolve(findMemberRow(args)) : refuse(),
  };
  const prisma = new Proxy(actual.prisma, {
    get: (_target, key) => {
      if (key === "user") return user;
      return String(key).startsWith("$") ? refuse : refusingModel;
    },
  });
  return { ...actual, prisma, default: prisma };
});

vi.mock("@/lib/server/sponsorshipLedger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/sponsorshipLedger")>()),
  listActiveSponsorshipsForPet: vi.fn(),
}));

vi.mock("@/lib/notificationTokens", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notificationTokens")>();
  return { ...actual, createNotificationToken: vi.fn(actual.createNotificationToken) };
});

/** The shape of a refusal from Postgres, with the row in the message and in the driver's account. */
function databaseError(code = "P2010"): Error {
  const text = `Failing row contains (${QUOTED}).`;
  return Object.assign(new Error(text), {
    name: "PrismaClientKnownRequestError",
    code,
    meta: { modelName: "Probe", driverAdapterError: { cause: { originalCode: "23502", originalMessage: text } } },
  });
}

/** Every console line, each printed in full as Node's console would. */
let lines: () => string[];

const withDatabase = () => vi.stubEnv("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none");
const inProduction = () => vi.stubEnv("NODE_ENV", "production");
const pet = () => getServerPets()[0];

beforeEach(async () => {
  vi.restoreAllMocks();
  const spies = (["error", "warn", "log"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => {})
  );
  lines = () =>
    spies.flatMap((spy) =>
      spy.mock.calls.map((call) =>
        call.map((arg: unknown) => (typeof arg === "string" ? arg : inspect(arg, { depth: null }))).join(" ")
      )
    );
  db.failure = databaseError();
  await signInAs(ROLES.ADMIN);
});

const BULLETIN = {
  category: "announcement",
  title: "A probe notice",
  content: "Long enough to be a notice.",
  publishedAt: "2026-12-01",
} as unknown as Parameters<typeof createBulletinAction>[0];

const FAQ = {
  category: "adoption",
  question: "Is this a probe?",
  answer: "Yes, and it is long enough.",
} as unknown as Parameters<typeof createFaqAction>[0];

describe("a failed query is logged by its codes, not its text", () => {
  it.each<[string, string, () => unknown]>([
    [
      "a staff access request",
      "[auth] Access request could not be recorded",
      () => requestAccessAction({ name: "Probe Person", email: QUOTED }),
    ],
    [
      "a change on the members screen, with the operation that failed",
      "[members action] Failed to",
      () => inviteMember(QUOTED, "Probe Person", ROLES.STAFF),
    ],
    [
      "a settings save, in the repository",
      "[Database Store] Prisma shelter settings update failed",
      () => (withDatabase(), saveSettings()),
    ],
    [
      "a settings save, in the action",
      "[settings action] updateShelterSettings failed",
      () => (withDatabase(), saveSettings()),
    ],
    ["a bulletin save", "[bulletins] Failed to publish bulletin", () => createBulletinAction(BULLETIN)],
    [
      "a bulletin save on an old schema",
      "[bulletins] schema is missing a column",
      () => ((db.failure = databaseError("P2022")), createBulletinAction(BULLETIN)),
    ],
    [
      "the public bulletins",
      "[bulletins] public read failed",
      () => (withDatabase(), inProduction(), getPublicBulletins()),
    ],
    [
      "an expense save",
      "[transparency] ",
      () =>
        createExpenseItemAction({
          category: "MEDICAL",
          title: "Probe expense",
          amountSen: 100,
          date: "2026-12-01",
        } as unknown as Parameters<typeof createExpenseItemAction>[0]),
    ],
    ["the ledger", "[transparency] ledger read failed", () => (inProduction(), readTransparencySnapshot())],
    [
      "the allocation summary",
      "[transparency] allocation summary read failed",
      () => (inProduction(), readAllocationSummary()),
    ],
    [
      "the home page figures",
      "[transparency] home impact stats read failed",
      () => (inProduction(), readHomeImpactStats()),
    ],
    [
      "the consent lookup",
      "[Notification Preferences] Consent lookup failed",
      () => (withDatabase(), partitionByConsent([QUOTED], "photoUpdates")),
    ],
    [
      "a pet write",
      "[Database Store] Prisma pet archive failed",
      () => (withDatabase(), archiveServerPet(pet(), true, TEST_ADMIN_ACTOR).catch(() => null)),
    ],
    [
      "a pet read before a write",
      "[Database Store] Pet read failed",
      () => (withDatabase(), findPetForWriteAsync(pet().id).catch(() => null)),
    ],
    [
      "a pet update that matched no row",
      "[Database Store] Pet update matched no row",
      () => (
        withDatabase(),
        (db.failure = databaseError("P2025")),
        updateServerPet(pet().id, pet(), TEST_ADMIN_ACTOR, {}, { baseline: pet() })
      ),
    ],
    ["the receipts", "[Donation Ledger] Receipt listing failed", () => (withDatabase(), listDonations())],
    [
      "one receipt",
      "[Donation Ledger] Receipt lookup failed",
      () => (withDatabase(), findDonationByReceiptNumber("HFS-0001")),
    ],
    [
      "a sponsor's session",
      "[Sponsor Sign-In] Could not check",
      async () => {
        withDatabase();
        await setSponsorSessionCookie({ sponsorId: "spn-probe", email: QUOTED, name: "Probe Person" });
        await sponsorSessionNamesASponsor();
      },
    ],
    [
      "a shared rate limit",
      "[security/rateLimit] Shared rate limit unavailable",
      () => (withDatabase(), checkSharedRateLimit(`probe:${QUOTED}`, 1, 1000)),
    ],
    [
      "work put off until after the response, with the job that failed",
      "[Deferred Work] probe job failed after response",
      () => scheduleAfterResponse(() => Promise.reject(db.failure), "probe job"),
    ],
  ])("%s", async (_what, prefix, run) => {
    await run();

    await vi.waitFor(() => expect(lines().some((line) => line.startsWith(prefix))).toBe(true));
    const line = lines().find((candidate) => candidate.startsWith(prefix));
    expect(line).toContain((db.failure as Error & { code: string }).code);
    expect(lines().join("\n")).not.toContain(QUOTED);
  });
});

function saveSettings() {
  return updateShelterSettings({
    shelterName: "Hope for Strays",
    email: "contact@hopeforstrays.org",
    phone: "03-7876 5432",
    address: "No. 18, Jalan SS 2/72, Petaling Jaya",
    operatingHours: "Tue-Sun 10am-5pm",
    adoptionFeeDog: "Free",
    adoptionFeeCat: "Free",
  } as unknown as Parameters<typeof updateShelterSettings>[0]);
}

describe("an action answers a failed query with its own words", () => {
  it.each<[string, string, () => Promise<{ success: boolean; error?: string }>]>([
    ["reading FAQs", "Failed to fetch FAQs", () => getFaqsAction()],
    ["creating an FAQ", "Failed to create FAQ entry", () => createFaqAction(FAQ)],
    ["updating an FAQ", "Failed to update FAQ entry", () => updateFaqAction("faq-1", FAQ)],
    ["publishing an FAQ", "Failed to change FAQ visibility", () => toggleFaqPublishedAction("faq-1", true)],
    ["reordering an FAQ", "Failed to reorder FAQ entry", () => reorderFaqAction("faq-1", "up")],
    ["deleting an FAQ", "Failed to delete FAQ entry", () => deleteFaqAction("faq-1")],
    ["reading the audit log", "Failed to fetch audit logs", () => fetchAuditLogsAction()],
    [
      "sending a test email",
      "Could not send the test email. Check the mail key and the sender address.",
      () => sendTestEmailAction({ recipientEmail: "staff@example.com" }),
    ],
  ])("%s", async (_what, answer, run) => {
    // Where the repositories rethrow. FAQ edits are not caught before the action in any mode.
    vi.stubEnv("STRICT_PERSISTENCE", "true");
    vi.stubEnv("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none");

    expect(await run()).toEqual({ success: false, error: answer });

    expect(lines().some((line) => line.includes(answer) && line.includes("P2010"))).toBe(true);
    expect(lines().join("\n")).not.toContain(QUOTED);
  });

  it("answers a rejected input with its first problem in words", async () => {
    expect(await createFaqAction({ ...FAQ, question: "Short" })).toEqual({
      success: false,
      error: "Question must be at least 8 characters",
    });
    expect(lines()).toEqual([]);
  });
});

describe("a person's address in the email log lines", () => {
  // The photo-update cases dispatch to sponsors, which happens only with sponsorship on.
  beforeEach(enableSponsorship);

  const refuseEmail = () => {
    vi.stubEnv("RESEND_API_KEY", "re_probe");
    vi.stubGlobal("fetch", async () => new Response(`Cannot send to ${QUOTED}`, { status: 403 }));
  };

  it("logs the status of a refused email, and keeps the provider's answer in the audit log", async () => {
    refuseEmail();

    await sendVolunteerApplicationAlertEmail("probe-application");

    expect(lines().find((line) => line.startsWith("[Email Dispatch Error]"))).toContain("403");
    expect(lines().join("\n")).not.toContain(QUOTED);
    const failed = getAuditLogs().find((entry) => entry.action === "EMAIL_FAILED");
    expect(failed?.details?.error).toContain(QUOTED);
  });

  it.each<[string, () => void]>([
    ["the provider refuses it", refuseEmail],
    ["the email cannot be written", () => vi.mocked(createNotificationToken).mockImplementationOnce(() => {
      throw new Error(`Cannot sign for ${QUOTED}`);
    })],
  ])("names the animal and the sponsorship, not the sponsor, when %s", async (_why, arrange) => {
    arrange();
    vi.mocked(listActiveSponsorshipsForPet).mockResolvedValue([
      { id: "sponsorship-7", sponsorEmail: QUOTED, sponsorName: "Probe Person", tierId: "kibble", frequency: "monthly", status: "ACTIVE" },
    ] as never);

    const result = await dispatchPetPhotoUpdate({
      petId: "pet-001",
      petName: "Milo",
      newImageUrls: ["https://example.com/a.jpg"],
      notifySponsors: true,
      petIsArchived: false,
      actorEmail: "staff@example.com",
    });

    expect(result.failed).toBe(1);
    const line = lines().find((candidate) => candidate.startsWith("[Photo Update] Delivery failed"));
    expect(line).toContain("pet-001");
    expect(line).toContain("sponsorship-7");
    expect(lines().join("\n")).not.toContain(QUOTED);
  });

  it.each([
    ["production", false],
    ["development", true],
  ])("with no mail key in %s, prints the recipient: %s", async (mode, printed) => {
    vi.stubEnv("NODE_ENV", mode as "production");
    await sendDonationReceiptEmail(
      {
        receiptNumber: "HFS-0001",
        date: "2026-12-01T00:00:00Z",
        donorName: "Probe Person",
        donorEmail: QUOTED,
        tierId: "custom",
        tierName: "Probe tier",
        amountMYR: 10,
        frequency: "one_time",
        paymentMethod: "duitnow_qr",
      },
      "general_gift"
    );

    const line = lines().find((candidate) => candidate.startsWith("[Email Simulation]"));
    expect(line).toBeDefined();
    expect(line?.includes(QUOTED)).toBe(printed);
  });
});
