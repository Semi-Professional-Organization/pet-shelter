import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { getPrismaDouble, resetPrismaDouble, type PrismaDouble } from "./support/prismaDouble";
import { signInAsAdmin } from "../setup/authSession";
import { ROLES } from "@/lib/security/permissions";

/**
 * Regression guard for #202: a failed settings write must never overwrite the
 * in-memory copy or report success, even outside STRICT_PERSISTENCE.
 *
 * `getServerSettingsAsync` falls back to `serverSettings` when a row is missing
 * or a read fails. Previously `updateServerSettings` swallowed failed upserts
 * outside strict mode and mutated `serverSettings`, so unsaved QR codes and
 * payment payloads were served to the public site until process restart.
 */

vi.mock("@/lib/server/prisma", async () => {
  const { createPrismaDouble } = await import("./support/prismaDouble");
  const double = createPrismaDouble();
  return { prisma: double, default: double, disconnectPrisma: vi.fn().mockResolvedValue(undefined) };
});

vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: vi.fn(),
}));

let double: PrismaDouble;

beforeAll(async () => {
  double = await getPrismaDouble();
});

beforeEach(async () => {
  resetPrismaDouble(double);
  vi.unstubAllEnvs();
  const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
  vi.mocked(findMemberAuthStateById).mockResolvedValue({
    role: ROLES.SUPER_ADMIN,
    status: "ACTIVE",
    name: "Test Super Admin",
    email: "admin@hopeforstrays.org",
  });
});

describe("failed settings persistence (#202)", () => {
  it("refuses a failed upsert in non-strict mode and leaves public settings unchanged", async () => {
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");

    const { getServerSettingsAsync, updateServerSettings } = await import(
      "@/lib/server/settingsRepository"
    );

    const before = await getServerSettingsAsync();

    double.shelterSettings.upsert.mockRejectedValue(new Error("connection refused"));
    double.shelterSettings.findUnique.mockResolvedValue(null);

    await expect(
      updateServerSettings({
        ...before,
        shelterName: "Unsaved Shelter Name",
        duitNowQrUrl: "https://attacker.example/unsaved-qr.png",
        paymentPayload: "UNSAVED_DUITNOW_PAYLOAD",
      })
    ).rejects.toThrow("connection refused");

    // Public reader must still see the untouched defaults, never the failed write.
    const after = await getServerSettingsAsync();
    expect(after.shelterName).toBe(before.shelterName);
    expect(after.duitNowQrUrl).toBe("");
    expect(after.paymentPayload).toBe("");
  });

  it("surfaces failure from updateShelterSettings when the database write fails", async () => {
    // Before the stub: which session store is used is settled when the auth module first loads.
    await signInAsAdmin();
    vi.stubEnv("STRICT_PERSISTENCE", "false");
    vi.stubEnv("DATABASE_URL", "postgresql://itest/unreachable");

    double.shelterSettings.findUnique.mockResolvedValue(null);
    double.shelterSettings.upsert.mockRejectedValue(
      new Error("connection refused: postgres://secret-host:5432/prod")
    );

    const { updateShelterSettings } = await import("@/actions/settings");
    const { getServerSettingsAsync } = await import("@/lib/server/settingsRepository");

    const res = await updateShelterSettings({
      shelterName: "Ghost Shelter",
      email: "info@hopeforstrays.org",
      phone: "03-7876 5432",
      address: "No. 18, Jalan SS 2/72, Petaling Jaya",
      operatingHours: "Tue-Sun 10am-5pm",
      adoptionFeeDog: "Free",
      adoptionFeeCat: "Free",
      duitNowQrUrl: "/uploads/ghost-qr.png",
    });

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Could not save shelter settings/i);
    expect(res.error).not.toMatch(/postgres|secret-host|connection refused/i);

    const served = await getServerSettingsAsync();
    expect(served.shelterName).not.toBe("Ghost Shelter");
    expect(served.duitNowQrUrl).toBe("");
  });
});
