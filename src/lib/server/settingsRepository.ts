import type { ShelterSettings } from "@prisma/client";
import { SHELTER_PHONE_DISPLAY } from "@/lib/domain/shelterIdentity";
import { prisma } from "@/lib/server/prisma";
import { handlePersistenceError, isDatabasePersistent } from "@/lib/persistenceMode";
import { ShelterSettingsInput, ShelterSettingsOutput } from "@/lib/validations/settings";
import {
  DEFAULT_VOLUNTEER_FORM_URL,
  DEFAULT_VOLUNTEER_FORM_RESPONSES_URL,
} from "@/lib/volunteerFormUrl";
import { describeFailureWithoutValues } from "@/lib/failureForLog";
import { registerStateReset } from "@/lib/stateResets";

/**
 * Shelter Settings persistence over the repository layer.
 *
 * Deterministic storage strategy:
 * - When DATABASE_URL is set / active: pure Prisma persistence with PostgreSQL.
 * - When offline / test mode: isolated in-memory fixture store for fast zero-dependency runs.
 */

const DEFAULT_SETTINGS_ID = "default-settings";

const INITIAL_SETTINGS: ShelterSettingsOutput = {
  shelterName: "Hope for Strays",
  email: "info@hopeforstrays.org",
  phone: SHELTER_PHONE_DISPLAY,
  address: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor, Malaysia",
  operatingHours: "Tuesday – Sunday: 10:00 AM – 5:00 PM",
  announcementBanner: "Weekend Adoption Drive & Free Microchip Clinic this Saturday 9 AM – 1 PM at Petaling Jaya sanctuary!",
  adoptionFeeDog: "Free",
  adoptionFeeCat: "Free",
  duitNowQrUrl: "",
  tngQrUrl: "",
  bankQrUrl: "",
  paymentPayload: "",
  volunteerFormUrl: DEFAULT_VOLUNTEER_FORM_URL,
  volunteerFormResponsesUrl: DEFAULT_VOLUNTEER_FORM_RESPONSES_URL,
  resendApiKey: "",
  emailFrom: "Hope for Strays <onboarding@resend.dev>",
  shelterNotificationEmail: "applications@hopeforstrays.org",
  storageProvider: "local",
  s3Bucket: "",
  s3Region: "ap-southeast-1",
  s3CdnUrl: "",
  cloudinaryCloudName: "",
};

function freshSettings(): ShelterSettingsOutput {
  return structuredClone(INITIAL_SETTINGS);
}

let serverSettings: ShelterSettingsOutput = freshSettings();

/** Test-only. Registered below for the test harness. */
export function resetSettings(): void {
  serverSettings = freshSettings();
}

registerStateReset("settings", resetSettings);

function effectiveNotificationEmail(): string {
  return process.env.SHELTER_NOTIFICATION_EMAIL?.trim() || serverSettings.shelterNotificationEmail;
}

/** Synchronous cached read. */
export function getServerSettings(): ShelterSettingsOutput {
  return {
    ...serverSettings,
    shelterNotificationEmail: effectiveNotificationEmail(),
  };
}

/** The saved row over the in-memory copy, which holds the settings this file does not store (the mail key, storage). */
function settingsFromRow(row: ShelterSettings): ShelterSettingsOutput {
  return {
    ...serverSettings,
    shelterNotificationEmail: effectiveNotificationEmail(),
    shelterName: row.shelterName,
    email: row.email,
    phone: row.phone,
    address: row.address,
    operatingHours: row.operatingHours,
    announcementBanner: row.announcementBanner ?? "",
    adoptionFeeDog: row.adoptionFeeDog,
    adoptionFeeCat: row.adoptionFeeCat,
    duitNowQrUrl: row.duitNowQrUrl ?? "",
    tngQrUrl: row.tngQrUrl ?? "",
    bankQrUrl: row.bankQrUrl ?? "",
    paymentPayload: row.paymentPayload ?? "",
    volunteerFormUrl: row.volunteerFormUrl,
    volunteerFormResponsesUrl: row.volunteerFormResponsesUrl,
  };
}

/**
 * The settings, and where they came from:
 *
 * - `saved`: the stored row.
 * - `unsaved`: nobody has saved settings yet, so these are the starting values. The first
 *   save creates the row, so this must stay different from `unavailable`. Also the answer
 *   with no database configured, where the in-memory copy is the only store.
 * - `unavailable`: the read failed. It carries no settings, because a form filled with the
 *   starting values would write them over the live ones, payment QR codes included.
 */
export type SettingsRead<T = ShelterSettingsOutput> =
  | { source: "saved" | "unsaved"; settings: T }
  | { source: "unavailable" };

export async function getServerSettingsWithSource(): Promise<SettingsRead> {
  if (!isDatabasePersistent()) return { source: "unsaved", settings: getServerSettings() };

  try {
    const row = await prisma.shelterSettings.findUnique({
      where: { id: DEFAULT_SETTINGS_ID },
    });
    return row
      ? { source: "saved", settings: settingsFromRow(row) }
      : { source: "unsaved", settings: getServerSettings() };
  } catch (err) {
    handlePersistenceError("Prisma shelter settings query", err, "read");
    return { source: "unavailable" };
  }
}

/**
 * Reads the shelter settings, falling back to the in-memory copy.
 *
 * **A missing settings row is answered from the in-memory copy, on purpose.**
 * That copy starts as the shipped defaults. This is the opposite of the pet and
 * application readers, and the reason is what an empty result means here: the
 * row is created by the first save in admin settings, so "no row" is a shelter
 * that has not saved settings yet, and the defaults are what it should see. A
 * thrown query is answered the same way; a caller that must tell the two apart
 * uses `getServerSettingsWithSource`.
 * Pinned by `tests/integration/emptyReadersAreAnswers.test.ts` (#65).
 */
export async function getServerSettingsAsync(): Promise<ShelterSettingsOutput> {
  const read = await getServerSettingsWithSource();
  return read.source === "unavailable" ? getServerSettings() : read.settings;
}

/**
 * Updates settings in the database or the in-memory test store.
 */
export async function updateServerSettings(data: ShelterSettingsInput): Promise<ShelterSettingsOutput> {
  if (isDatabasePersistent()) {
    try {
      const updated = await prisma.shelterSettings.upsert({
        where: { id: DEFAULT_SETTINGS_ID },
        update: {
          shelterName: data.shelterName,
          email: data.email,
          phone: data.phone,
          address: data.address,
          operatingHours: data.operatingHours,
          announcementBanner: data.announcementBanner || null,
          adoptionFeeDog: data.adoptionFeeDog,
          adoptionFeeCat: data.adoptionFeeCat,
          duitNowQrUrl: data.duitNowQrUrl?.trim() || null,
          tngQrUrl: data.tngQrUrl?.trim() || null,
          bankQrUrl: data.bankQrUrl?.trim() || null,
          paymentPayload: data.paymentPayload?.trim() || null,
          volunteerFormUrl: data.volunteerFormUrl ?? DEFAULT_VOLUNTEER_FORM_URL,
          volunteerFormResponsesUrl:
            data.volunteerFormResponsesUrl ?? DEFAULT_VOLUNTEER_FORM_RESPONSES_URL,
        },
        create: {
          id: DEFAULT_SETTINGS_ID,
          shelterName: data.shelterName,
          email: data.email,
          phone: data.phone,
          address: data.address,
          operatingHours: data.operatingHours,
          announcementBanner: data.announcementBanner || null,
          adoptionFeeDog: data.adoptionFeeDog,
          adoptionFeeCat: data.adoptionFeeCat,
          duitNowQrUrl: data.duitNowQrUrl?.trim() || null,
          tngQrUrl: data.tngQrUrl?.trim() || null,
          bankQrUrl: data.bankQrUrl?.trim() || null,
          paymentPayload: data.paymentPayload?.trim() || null,
          volunteerFormUrl: data.volunteerFormUrl ?? DEFAULT_VOLUNTEER_FORM_URL,
          volunteerFormResponsesUrl:
            data.volunteerFormResponsesUrl ?? DEFAULT_VOLUNTEER_FORM_RESPONSES_URL,
        },
      });

      serverSettings = {
        ...serverSettings,
        ...data,
        shelterName: updated.shelterName,
        email: updated.email,
        phone: updated.phone,
        address: updated.address,
        operatingHours: updated.operatingHours,
        announcementBanner: updated.announcementBanner ?? "",
        adoptionFeeDog: updated.adoptionFeeDog,
        adoptionFeeCat: updated.adoptionFeeCat,
        duitNowQrUrl: updated.duitNowQrUrl ?? "",
        tngQrUrl: updated.tngQrUrl ?? "",
        bankQrUrl: updated.bankQrUrl ?? "",
        paymentPayload: updated.paymentPayload ?? "",
      };
      return serverSettings;
    } catch (err) {
      // Never swallow a failed database write or copy unsaved settings into
      // memory: `getServerSettingsAsync` reads `serverSettings` when the row is
      // missing or a read fails, so mutating it here would serve unsaved values
      // (including payment QR codes) to the public site until process restart.
      console.error(
        "[Database Store] Prisma shelter settings update failed:",
        describeFailureWithoutValues(err)
      );
      throw err;
    }
  }

  serverSettings = {
    ...serverSettings,
    ...data,
  };
  return serverSettings;
}
