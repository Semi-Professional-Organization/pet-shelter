import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { getPrismaDouble, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { signInAsAdmin } from "../setup/authSession";

/**
 * The settings form fills itself from `loadShelterSettings` and sends every field back on save.
 * A column that Save writes and the load leaves out is therefore overwritten with whatever the
 * browser held: the two volunteer links were, by the placeholder (#433).
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

const STORED = {
  id: "default-settings",
  shelterName: "Stored Shelter",
  email: "stored@example.test",
  phone: "03-0000000",
  address: "Stored address",
  operatingHours: "Always open",
  announcementBanner: "Stored banner",
  adoptionFeeDog: "RM100",
  adoptionFeeCat: "RM50",
  duitNowQrUrl: "/uploads/duitnow.png",
  tngQrUrl: "/uploads/tng.png",
  bankQrUrl: "/uploads/bank.png",
  paymentPayload: "PAYLOAD",
  volunteerFormUrl: "https://example.test/form",
  volunteerFormResponsesUrl: "https://example.test/responses",
};

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(() => {
  resetPrismaDouble(double);
});

describe("the settings load and the settings save", () => {
  it("writes back the stored row unchanged when a loaded form is saved untouched", async () => {
    await signInAsAdmin();
    double.shelterSettings.findUnique.mockResolvedValue(STORED);
    double.shelterSettings.upsert.mockResolvedValue(STORED);
    const { loadShelterSettings, updateShelterSettings } = await import("@/actions/settings");

    const loaded = await loadShelterSettings();
    if (loaded.source !== "saved") throw new Error(`the load answered ${loaded.source}`);
    const saved = await updateShelterSettings(loaded.settings as Parameters<typeof updateShelterSettings>[0]);

    expect(saved.success).toBe(true);
    const { id, ...columns } = STORED;
    expect(double.shelterSettings.upsert.mock.calls[0][0].update).toStrictEqual(columns);
    expect(double.shelterSettings.upsert.mock.calls[0][0].create).toStrictEqual({ id, ...columns });
  });

  it("sends no settings at all when the database could not be read", async () => {
    // Before the stub: which session store is used is settled when the auth module first loads.
    await signInAsAdmin();
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");
    double.shelterSettings.findUnique.mockRejectedValue(new Error("connection refused"));
    const { loadShelterSettings } = await import("@/actions/settings");

    expect(await loadShelterSettings()).toEqual({ source: "unavailable" });
  });
});
