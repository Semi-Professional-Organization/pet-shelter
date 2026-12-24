import { Children, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MockNavigationError } from "../setup/nextMocks";
import { enableSponsorship, disableSponsorship } from "../support/sponsorshipFlag";
import { isSponsorshipEnabled, SPONSORSHIP_DISABLED_ERROR } from "@/lib/sponsorshipFlag";
import { faqsForSponsorship } from "@/lib/domain/faq";
import { visiblePetTags } from "@/lib/presentation/petLabels";
import { SPONSORSHIP_SWITCHED_OFF_MESSAGE } from "@/lib/domain/contributionFailure";
import type { FaqItem } from "@/types/faq";

/**
 * The `SPONSORSHIP_ENABLED` switch (src/lib/sponsorshipFlag.ts), at the boundaries that must
 * hold even when a stale page or a hand-crafted request reaches them: the pages answer 404, the
 * media route answers 404, the public and sponsor Server Actions refuse, and photo-update mail
 * is skipped. The staff reconcile actions are the deliberate exception and stay callable.
 *
 * Every reader below the boundary is a spy, so "refused" means "refused before touching
 * anything", not merely "returned an error".
 */

const spies = vi.hoisted(() => ({
  requirePermission: vi.fn(async () => {
    throw new Error("reached requirePermission");
  }),
  getCurrentSponsorSession: vi.fn(async () => null),
  clearSponsorSessionCookie: vi.fn(async () => {}),
  findSponsorByEmail: vi.fn(async () => null),
  recordSponsorshipPledge: vi.fn(),
  summarizeSponsorshipsForPet: vi.fn(),
  listActiveSponsorshipsForPet: vi.fn(async () => []),
  getSponsorDashboard: vi.fn(async () => null),
  getSponsorContext: vi.fn(async () => null),
  sponsorSessionNamesASponsor: vi.fn(async () => false),
  getSponsorWall: vi.fn(async () => ({ GOLD: [], SILVER: [], BRONZE: [] })),
  getGatedPetGallery: vi.fn(async () => ({ unlocked: false })),
  getGatedPetVideoDiary: vi.fn(async () => ({ unlocked: false })),
}));

vi.mock("@/lib/security/dal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security/dal")>()),
  requirePermission: spies.requirePermission,
}));
vi.mock("@/lib/security/sponsorSession", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security/sponsorSession")>()),
  getCurrentSponsorSession: spies.getCurrentSponsorSession,
  clearSponsorSessionCookie: spies.clearSponsorSessionCookie,
}));
vi.mock("@/lib/server/sponsorRepository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/sponsorRepository")>()),
  findSponsorByEmail: spies.findSponsorByEmail,
}));
vi.mock("@/lib/server/sponsorshipLedger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/sponsorshipLedger")>()),
  recordSponsorshipPledge: spies.recordSponsorshipPledge,
  summarizeSponsorshipsForPet: spies.summarizeSponsorshipsForPet,
  listActiveSponsorshipsForPet: spies.listActiveSponsorshipsForPet,
}));
vi.mock("@/lib/domain/sponsorAccess", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/domain/sponsorAccess")>()),
  getSponsorDashboard: spies.getSponsorDashboard,
  getSponsorContext: spies.getSponsorContext,
  sponsorSessionNamesASponsor: spies.sponsorSessionNamesASponsor,
  getSponsorWall: spies.getSponsorWall,
  getGatedPetGallery: spies.getGatedPetGallery,
  getGatedPetVideoDiary: spies.getGatedPetVideoDiary,
}));

// The gate has its own suite (adminSectionPages.test.ts); here it admits, so the page renders.
vi.mock("@/lib/security/adminSectionGate", () => ({
  requireAdminSection: vi.fn(async () => {}),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("isSponsorshipEnabled", () => {
  it("is off when the variable is unset", () => {
    expect(isSponsorshipEnabled()).toBe(false);
  });

  it.each(["false", "1", "TRUE", "True", " true", "yes", ""])("is off for %j", (value) => {
    vi.stubEnv("SPONSORSHIP_ENABLED", value);
    expect(isSponsorshipEnabled()).toBe(false);
  });

  it('is on only for the exact string "true"', () => {
    vi.stubEnv("SPONSORSHIP_ENABLED", "true");
    expect(isSponsorshipEnabled()).toBe(true);
  });

  it("follows a change made after the module was imported", () => {
    enableSponsorship();
    expect(isSponsorshipEnabled()).toBe(true);
    disableSponsorship();
    expect(isSponsorshipEnabled()).toBe(false);
  });
});

describe("sponsor pages with sponsorship off", () => {
  const pages = {
    "/sponsors": () => import("@/app/sponsors/page"),
    "/sponsor/login": () => import("@/app/sponsor/login/page"),
    "/sponsor/dashboard": () => import("@/app/sponsor/dashboard/page"),
    "/sponsor/certificate": () => import("@/app/sponsor/certificate/page"),
  };

  for (const [path, load] of Object.entries(pages)) {
    it(`${path} answers 404 before reading the session or the wall`, async () => {
      const page = await load();
      await expect(page.default()).rejects.toMatchObject({ digest: "NEXT_NOT_FOUND" });
      expect(spies.getSponsorDashboard).not.toHaveBeenCalled();
      expect(spies.getSponsorContext).not.toHaveBeenCalled();
      expect(spies.sponsorSessionNamesASponsor).not.toHaveBeenCalled();
      expect(spies.getSponsorWall).not.toHaveBeenCalled();
    });

    it(`${path} puts no sponsor title in the 404 page's head`, async () => {
      const page = await load();
      expect(page.generateMetadata()).toEqual({});
    });

    it(`${path} renders past the guard with sponsorship on`, async () => {
      enableSponsorship();
      const page = await load();
      // Past the guard the page reads on: it renders, or redirects a signed-out visitor.
      // Either way it is not the 404.
      try {
        await page.default();
      } catch (err) {
        expect(err).toBeInstanceOf(MockNavigationError);
        expect((err as MockNavigationError).digest).not.toBe("NEXT_NOT_FOUND");
      }
      expect(page.generateMetadata()).toHaveProperty("title");
    });
  }
});

describe("GET /api/sponsor/pet-media/[petId]", () => {
  const call = async () => {
    const { GET } = await import("@/app/api/sponsor/pet-media/[petId]/route");
    return GET(new Request("http://localhost/api/sponsor/pet-media/pet-001"), {
      params: Promise.resolve({ petId: "pet-001" }),
    });
  };

  it("answers 404 as a problem document with sponsorship off, reading no media", async () => {
    const response = await call();
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toMatchObject({ status: 404, code: "not_found" });
    expect(spies.getGatedPetGallery).not.toHaveBeenCalled();
    expect(spies.getGatedPetVideoDiary).not.toHaveBeenCalled();
  });

  it("serves the gated media with sponsorship on", async () => {
    enableSponsorship();
    const response = await call();
    expect(response.status).toBe(200);
    expect(spies.getGatedPetGallery).toHaveBeenCalledWith("pet-001");
  });
});

describe("guarded Server Actions with sponsorship off", () => {
  it("refuses sponsor registration before validating or looking anyone up", async () => {
    const { registerSponsorAction } = await import("@/actions/sponsors");
    const result = await registerSponsorAction({
      name: "A Sponsor",
      email: "sponsor@example.com",
      password: "a-long-enough-password",
      receiptNumber: "HFS-2026-000001",
    } as never);
    expect(result).toEqual({ success: false, error: SPONSORSHIP_DISABLED_ERROR });
    expect(spies.findSponsorByEmail).not.toHaveBeenCalled();
  });

  it("refuses sponsor sign-in", async () => {
    const { sponsorLoginAction } = await import("@/actions/sponsors");
    const result = await sponsorLoginAction({ email: "sponsor@example.com", password: "x" });
    expect(result).toEqual({ success: false, error: SPONSORSHIP_DISABLED_ERROR });
    expect(spies.findSponsorByEmail).not.toHaveBeenCalled();
  });

  it("still lets a sponsor sign out, so no session cookie outlives the switch-off", async () => {
    const { sponsorLogoutAction } = await import("@/actions/sponsors");
    expect(await sponsorLogoutAction()).toEqual({ success: true });
    expect(spies.clearSponsorSessionCookie).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["updateWallPreferenceAction", (m: typeof import("@/actions/sponsors")) => m.updateWallPreferenceAction(true)],
    ["cancelRecurringPledgeAction", (m: typeof import("@/actions/sponsors")) => m.cancelRecurringPledgeAction("HFS-SPN-0001")],
    ["submitCaretakerQuestionAction", (m: typeof import("@/actions/sponsors")) => m.submitCaretakerQuestionAction("How is Bella?")],
  ])("refuses %s before reading the session", async (_name, invoke) => {
    const result = await invoke(await import("@/actions/sponsors"));
    expect(result).toEqual({ success: false, error: SPONSORSHIP_DISABLED_ERROR });
    expect(spies.getCurrentSponsorSession).not.toHaveBeenCalled();
  });

  it("returns no dashboard", async () => {
    const { getSponsorDashboardAction } = await import("@/actions/sponsors");
    expect(await getSponsorDashboardAction()).toBeNull();
    expect(spies.getSponsorDashboard).not.toHaveBeenCalled();
  });

  // A supporter with the modal open when the flag goes off may already have paid from its QR.
  it("refuses a pet sponsorship checkout, records no pledge, and says what to do if paid", async () => {
    const { createPetSponsorshipAction } = await import("@/actions/sponsorships");
    const result = await createPetSponsorshipAction({} as never);
    expect(result).toEqual({ success: false, error: SPONSORSHIP_SWITCHED_OFF_MESSAGE });
    expect(SPONSORSHIP_SWITCHED_OFF_MESSAGE).toMatch(/no pledge was recorded/);
    expect(SPONSORSHIP_SWITCHED_OFF_MESSAGE).toMatch(/bank reference/);
    expect(spies.recordSponsorshipPledge).not.toHaveBeenCalled();
  });

  // Anonymous, like /faq, so it must not hand out the entries /faq hides.
  it("leaves out of the public FAQ action the entries /faq hides", async () => {
    const { getFaqsAction } = await import("@/actions/faqs");
    enableSponsorship();
    const all = (await getFaqsAction()).data ?? [];
    disableSponsorship();
    const off = await getFaqsAction();

    expect(off.success).toBe(true);
    expect(off.data).toEqual(faqsForSponsorship(all, [], false).items);
    // The committed FAQ has sponsorship entries, so this case can fail.
    expect(off.data?.length).toBeLessThan(all.length);
  });

  it("returns an empty summary without reading the ledger", async () => {
    const { getPetSponsorshipSummaryAction } = await import("@/actions/sponsorships");
    const { emptySponsorshipSummary } = await import("@/lib/domain/petSponsorship");
    expect(await getPetSponsorshipSummaryAction("pet-001")).toEqual(
      emptySponsorshipSummary("pet-001")
    );
    expect(spies.summarizeSponsorshipsForPet).not.toHaveBeenCalled();
  });
});

describe("staff reconcile actions with sponsorship off", () => {
  // Pledges already in the system must still be settled, so these are not behind the flag.
  // Reaching the permission check proves the action ran past where a flag guard would sit.
  it.each([
    ["listPendingSponsorshipsAction", (m: typeof import("@/actions/sponsorships")) => m.listPendingSponsorshipsAction()],
    ["reconcilePetSponsorshipAction", (m: typeof import("@/actions/sponsorships")) => m.reconcilePetSponsorshipAction("HFS-SPN-0001")],
    ["rejectPetSponsorshipAction", (m: typeof import("@/actions/sponsorships")) => m.rejectPetSponsorshipAction("HFS-SPN-0001", "no transfer")],
  ])("%s still runs its permission check", async (_name, invoke) => {
    // The spy throws a plain error, which two of the three rethrow; reaching it is the point.
    const result = await invoke(await import("@/actions/sponsorships")).catch(() => undefined);
    expect(spies.requirePermission).toHaveBeenCalledTimes(1);
    expect(result).not.toEqual({ success: false, error: SPONSORSHIP_DISABLED_ERROR });
  });
});

describe("the admin donations page", () => {
  // Owner's decision on #354, 2026-12-22: staff keep the screen that settles pending pledges.
  it.each([
    ["off", disableSponsorship],
    ["on", enableSponsorship],
  ])("shows the sponsorship pledge queue beside the gift queue with sponsorship %s", async (_state, setFlag) => {
    setFlag();
    const { default: AdminDonationsPage } = await import("@/app/admin/donations/page");
    const { DonationPledgeReconciliation } = await import("@/components/admin/DonationPledgeReconciliation");
    const { SponsorshipReconciliation } = await import("@/components/admin/SponsorshipReconciliation");

    const page = (await AdminDonationsPage()) as ReactElement<{ children: ReactNode }>;
    const queues = Children.toArray(page.props.children).map((child) => (child as ReactElement).type);

    expect(queues).toEqual([DonationPledgeReconciliation, SponsorshipReconciliation]);
  });
});

describe("photo-update dispatch", () => {
  const input = {
    petId: "pet-001",
    petName: "Bella",
    newImageUrls: ["https://res.cloudinary.com/demo/image/upload/bella.jpg"],
    notifySponsors: true,
  };

  it("sends nothing while sponsorship is off, even when the admin asked to notify", async () => {
    const { dispatchPetPhotoUpdate } = await import("@/lib/domain/photoUpdateDispatch");
    const result = await dispatchPetPhotoUpdate(input);
    expect(result.skippedReason).toBe("sponsorship_disabled");
    expect(result.dispatched).toBe(0);
    expect(spies.listActiveSponsorshipsForPet).not.toHaveBeenCalled();
  });

  it("reads the supporter list with sponsorship on", async () => {
    enableSponsorship();
    const { dispatchPetPhotoUpdate } = await import("@/lib/domain/photoUpdateDispatch");
    const result = await dispatchPetPhotoUpdate({ ...input, petId: "pet-002" });
    expect(result.skippedReason).not.toBe("sponsorship_disabled");
    expect(spies.listActiveSponsorshipsForPet).toHaveBeenCalledWith("pet-002");
  });
});

describe("faqsForSponsorship", () => {
  const faq = (id: string, category: FaqItem["category"], question: string, answer = "An answer."): FaqItem => ({
    id,
    category,
    question,
    questionMs: question,
    answer,
    answerMs: answer,
  });
  const items = [
    faq("s1", "sponsorship", "How does personal animal sponsorship work?"),
    faq("s2", "sponsorship", "Is my donation tax deductible?"),
    faq("s3", "sponsorship", "Bolehkah saya menaja?", "Tajaan bulanan RM30."),
    faq("v1", "visiting", "When can I visit?", "Book sponsored animal bonding sessions ahead."),
  ];
  const categories = [
    { category: "sponsorship", labelEn: "Sponsorship & Donations", labelMs: "Penajaan & Sumbangan" },
    { category: "visiting", labelEn: "Visiting", labelMs: "Lawatan" },
  ];

  it("passes everything through with sponsorship on", () => {
    expect(faqsForSponsorship(items, categories, true)).toEqual({ items, categories });
  });

  it("drops sponsorship entries, in either language, but keeps the donation entries filed beside them", () => {
    const { items: kept } = faqsForSponsorship(items, categories, false);
    expect(kept.map((i) => i.id)).toEqual(["s2", "v1"]);
  });

  // "menaja", the verb, contains neither "taja" nor "penaja". This answer has no other match.
  it("drops an entry whose only sponsorship word is the Malay verb menaja", () => {
    const verbOnly = faq("s4", "sponsorship", "Bolehkah saya menaja seekor kucing?", "Ya, setiap bulan.");
    const { items: kept } = faqsForSponsorship([verbOnly, items[1]], categories, false);
    expect(kept.map((i) => i.id)).toEqual(["s2"]);
  });

  it("never drops an entry from another category, even one that mentions sponsorship", () => {
    const { items: kept } = faqsForSponsorship(items, categories, false);
    expect(kept.some((i) => i.id === "v1")).toBe(true);
  });

  it("relabels the category as donations", () => {
    const { categories: shown } = faqsForSponsorship(items, categories, false);
    expect(shown[0]).toEqual({ category: "sponsorship", labelEn: "Donations", labelMs: "Sumbangan" });
  });

  it("drops the category tab once nothing is left in it", () => {
    const { categories: shown } = faqsForSponsorship([items[0], items[3]], categories, false);
    expect(shown.map((c) => c.category)).toEqual(["visiting"]);
  });
});

describe("visiblePetTags", () => {
  const tags = ["Playful", " Sponsor Needed ", "sponsor needed", "Vaccinated"];

  it("keeps every tag with sponsorship on", () => {
    expect(visiblePetTags(tags, true)).toEqual(tags);
  });

  it("drops the sponsor-needed tag, whatever its case or spacing, with sponsorship off", () => {
    expect(visiblePetTags(tags, false)).toEqual(["Playful", "Vaccinated"]);
  });

  // Read as every other tag reader reads them (`petTagKey`, `petTagParts`), so the card, which
  // draws the sponsor icon for these spellings, never shows an ask the flag has switched off.
  it("drops every spelling petTagKey folds, such as sponsor-needed", () => {
    expect(visiblePetTags(["sponsor-needed", "SPONSOR_NEEDED", "Calm"], false)).toEqual(["Calm"]);
  });

  it("drops only the sponsor part of a combined tag", () => {
    expect(visiblePetTags(["Playful, Sponsor Needed", "Sponsor Needed; Vaccinated"], false)).toEqual([
      "Playful",
      "Vaccinated",
    ]);
  });

  it("leaves a NULL tag for the reader to skip instead of throwing", () => {
    // The browser store can hold one; `PetCard` skips it.
    const stored = ["Calm", null] as unknown as string[];
    expect(visiblePetTags(stored, false)).toEqual(["Calm", null]);
  });
});
