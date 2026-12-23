import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma, disconnectPrisma } from "@/lib/server/prisma";
import {
  getServerSettingsWithSource,
  updateServerSettings,
} from "@/lib/server/settingsRepository";
import {
  deleteServerFaq,
  getServerFaqsAsync,
  insertServerFaq,
  listFaqRecords,
  reorderServerFaq,
  setServerFaqPublished,
  updateServerFaq,
} from "@/lib/server/faqRepository";
import {
  deleteServerBulletin,
  getPublicBulletins,
  insertServerBulletin,
  listBulletinRecords,
  setServerBulletinPinned,
  setServerBulletinPublished,
  updateServerBulletin,
} from "@/lib/server/bulletinRepository";
import { ROLES } from "@/lib/security/permissions";
import type { SessionUser } from "@/lib/security/session";
import {
  assertDatabaseReachable,
  isDatabaseReady,
  requireDatabaseUrl,
} from "./support/database";

/**
 * Tier-3b real-PostgreSQL round-trip probes for ShelterSettings, FAQs, and
 * Bulletins — surfaces that previously had no real-DB coverage.
 *
 * Every probe uses a unique marker prefix so cleanup removes only rows created
 * by this suite and never disturbs seed or development data.
 */

const PROBE_MARKER = "__db_probe_settings_content_2999__";

const PROBE_ACTOR: SessionUser = {
  id: "probe-content-editor-2999",
  email: "probe-content-editor@example.test",
  name: "Probe Editor",
  role: ROLES.SUPER_ADMIN,
  expiresAt: Date.now() + 3_600_000,
};

let originalSettingsRow: Awaited<ReturnType<typeof prisma.shelterSettings.findUnique>> = null;
const createdFaqIds: string[] = [];
const createdBulletinIds: string[] = [];

beforeAll(async () => {
  requireDatabaseUrl();
  await assertDatabaseReachable();
  originalSettingsRow = await prisma.shelterSettings.findUnique({
    where: { id: "default-settings" },
  });
});

afterAll(async () => {
  if (isDatabaseReady()) {
    if (createdFaqIds.length > 0) {
      await prisma.faq.deleteMany({ where: { id: { in: createdFaqIds } } });
    }
    if (createdBulletinIds.length > 0) {
      await prisma.bulletin.deleteMany({ where: { id: { in: createdBulletinIds } } });
    }
    await prisma.auditLog.deleteMany({
      where: { actorEmail: PROBE_ACTOR.email },
    });

    if (originalSettingsRow) {
      const { id, updatedAt, ...rest } = originalSettingsRow;
      void id;
      void updatedAt;
      await prisma.shelterSettings.upsert({
        where: { id: "default-settings" },
        update: rest,
        create: { id: "default-settings", ...rest },
      });
    } else {
      await prisma.shelterSettings.deleteMany({ where: { id: "default-settings" } });
    }
  }
  await disconnectPrisma();
});

describe("Tier-3b environment hygiene (#150)", () => {
  it("does not leak unrelated developer environment variables into the DB tier", () => {
    expect(process.env.DATABASE_URL).toBeTruthy();
    expect(process.env.RESEND_API_KEY).toBeUndefined();
    expect(process.env.STORAGE_PROVIDER).toBeUndefined();
    expect(process.env.TRUSTED_PROXY_HEADER).toBeUndefined();
  });
});

describe("ShelterSettings Postgres round-trip", () => {
  it("persists and reloads shelter settings from PostgreSQL with fromDatabase=true", async () => {
    await updateServerSettings({
      shelterName: `Hope for Strays ${PROBE_MARKER}`,
      email: "info@hopeforstrays.org",
      phone: "03-7876 5432",
      address: "No. 18, Jalan SS 2/72, Petaling Jaya",
      operatingHours: "Tuesday – Sunday: 10:00 AM – 5:00 PM",
      announcementBanner: `Banner ${PROBE_MARKER}`,
      adoptionFeeDog: "Free",
      adoptionFeeCat: "Free",
      duitNowQrUrl: "/uploads/probe-duitnow.png",
      tngQrUrl: "/uploads/probe-tng.png",
      bankQrUrl: "",
      paymentPayload: "DUITNOW_PROBE_2999",
      volunteerFormUrl: "https://forms.gle/probe2999",
      volunteerFormResponsesUrl: "https://docs.google.com/spreadsheets/d/probe2999/edit",
    });

    const loaded = await getServerSettingsWithSource();
    expect(loaded.fromDatabase).toBe(true);
    expect(loaded.settings.shelterName).toBe(`Hope for Strays ${PROBE_MARKER}`);
    expect(loaded.settings.duitNowQrUrl).toBe("/uploads/probe-duitnow.png");
    expect(loaded.settings.tngQrUrl).toBe("/uploads/probe-tng.png");
    expect(loaded.settings.paymentPayload).toBe("DUITNOW_PROBE_2999");
    expect(loaded.settings.volunteerFormUrl).toBe("https://forms.gle/probe2999");
  });
});

describe("FAQ Postgres CRUD & reorder round-trip", () => {
  it("creates, reads, updates, toggles published, reorders, and deletes FAQs in PostgreSQL", async () => {
    const first = await insertServerFaq(
      {
        category: "medical",
        question: `First FAQ ${PROBE_MARKER}`,
        answer: "First answer body for PostgreSQL verification.",
        questionMs: "",
        answerMs: "",
        displayOrder: 9001,
        isPublished: true,
      },
      PROBE_ACTOR
    );
    createdFaqIds.push(first.id);

    const second = await insertServerFaq(
      {
        category: "medical",
        question: `Second FAQ ${PROBE_MARKER}`,
        answer: "Second answer body for PostgreSQL verification.",
        questionMs: "Soalan kedua",
        answerMs: "Jawapan kedua",
        displayOrder: 9002,
        isPublished: true,
      },
      PROBE_ACTOR
    );
    createdFaqIds.push(second.id);

    const allAdmin = await listFaqRecords();
    expect(allAdmin.some((f) => f.id === first.id)).toBe(true);
    expect(allAdmin.some((f) => f.id === second.id)).toBe(true);

    const publicMedical = await getServerFaqsAsync({ category: "medical" });
    expect(publicMedical.some((f) => f.id === first.id)).toBe(true);

    const updated = await updateServerFaq(
      first.id,
      {
        category: "medical",
        question: `Updated FAQ ${PROBE_MARKER}`,
        answer: "Updated answer body for PostgreSQL verification.",
        questionMs: "",
        answerMs: "",
        displayOrder: 9001,
        isPublished: true,
      },
      PROBE_ACTOR
    );
    expect(updated?.question).toBe(`Updated FAQ ${PROBE_MARKER}`);

    const reorderOutcome = await reorderServerFaq(second.id, "up", PROBE_ACTOR);
    expect(reorderOutcome).toBe("moved");

    const unpublished = await setServerFaqPublished(first.id, false, PROBE_ACTOR);
    expect(unpublished?.isPublished).toBe(false);

    const publicAfterUnpublish = await getServerFaqsAsync({ category: "medical" });
    expect(publicAfterUnpublish.some((f) => f.id === first.id)).toBe(false);

    expect(await deleteServerFaq(first.id, PROBE_ACTOR)).toBe(true);
    expect(await deleteServerFaq(second.id, PROBE_ACTOR)).toBe(true);
    expect(await deleteServerFaq(first.id, PROBE_ACTOR)).toBe(false);
  });
});

describe("Bulletin Postgres CRUD round-trip", () => {
  it("creates, queries public feed, updates, pins, unpublishes, and deletes bulletins in PostgreSQL", async () => {
    const created = await insertServerBulletin(
      {
        category: "announcement",
        targetPage: "home",
        title: `Bulletin ${PROBE_MARKER}`,
        content: "Body for PostgreSQL bulletin round-trip test.",
        byline: "self",
        titleMs: "",
        contentMs: "",
        mediaType: "none",
        mediaUrl: "",
        videoEmbedUrl: "",
        isPinned: false,
        isPublished: true,
        publishedAt: "2026-01-15",
      },
      PROBE_ACTOR
    );
    createdBulletinIds.push(created.id);

    expect(created.authorName).toBe(PROBE_ACTOR.name);

    // Saved with no Malay, so the public feed serves the English in its place.
    const untranslated = (await getPublicBulletins("home")).find((b) => b.id === created.id);
    expect(untranslated?.titleMs).toBe(`Bulletin ${PROBE_MARKER}`);

    const adminList = await listBulletinRecords();
    expect(adminList.some((b) => b.id === created.id)).toBe(true);

    const homeFeed = await getPublicBulletins("home");
    expect(homeFeed.some((b) => b.id === created.id)).toBe(true);

    const petsFeed = await getPublicBulletins("pets");
    expect(petsFeed.some((b) => b.id === created.id)).toBe(false);

    const updated = await updateServerBulletin(
      created.id,
      {
        category: "announcement",
        targetPage: "all",
        title: `Updated Bulletin ${PROBE_MARKER}`,
        content: "Updated body for PostgreSQL bulletin round-trip test.",
        titleMs: `Buletin ${PROBE_MARKER}`,
        contentMs: "Isi notis untuk ujian PostgreSQL.",
        // No choice, so the edit leaves the byline the notice was posted with.
        byline: undefined,
        mediaType: "none",
        mediaUrl: "",
        videoEmbedUrl: "",
        isPinned: false,
        isPublished: true,
        publishedAt: "2026-01-15",
      },
      PROBE_ACTOR
    );
    expect(updated?.title).toBe(`Updated Bulletin ${PROBE_MARKER}`);
    expect(updated?.authorName).toBe(PROBE_ACTOR.name);

    const translated = (await getPublicBulletins("home")).find((b) => b.id === created.id);
    expect(translated?.title).toBe(`Updated Bulletin ${PROBE_MARKER}`);
    expect(translated?.titleMs).toBe(`Buletin ${PROBE_MARKER}`);
    expect(translated?.contentMs).toBe("Isi notis untuk ujian PostgreSQL.");

    const pinned = await setServerBulletinPinned(created.id, true, PROBE_ACTOR);
    expect(pinned?.isPinned).toBe(true);

    const unpublished = await setServerBulletinPublished(created.id, false, PROBE_ACTOR);
    expect(unpublished?.isPublished).toBe(false);

    const homeFeedAfterUnpublish = await getPublicBulletins("home");
    expect(homeFeedAfterUnpublish.some((b) => b.id === created.id)).toBe(false);

    expect(await deleteServerBulletin(created.id, PROBE_ACTOR)).toBe(true);
    expect(await deleteServerBulletin(created.id, PROBE_ACTOR)).toBe(false);
  });
});
