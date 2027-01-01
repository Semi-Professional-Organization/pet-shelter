import { cache } from "react";
import { SHELTER_DUITNOW_QR_URL } from "@/lib/domain/shelterIdentity";
import { getServerSettingsAsync } from "@/lib/server/settingsRepository";
import type { DonationQrConfig } from "@/components/providers/DonationQrProvider";

/**
 * Reads the shelter QR configuration for the root layout.
 *
 * Never throws. The layout wraps every page, so a database blip must degrade to the
 * decorative placeholder rather than blanking the whole site.
 *
 * When the shelter has configured neither an uploaded QR image nor a payment payload, the
 * official volunteer-account QR shipped with the app ({@link SHELTER_DUITNOW_QR_URL}) is
 * served in their place. Saving a custom image or payload in admin settings overrides it.
 *
 * Wrapped in React's `cache` so the read is deduplicated within a request
 * rather than repeated by every consumer that asks.
 */
export const getDonationQrConfig = cache(async (): Promise<DonationQrConfig> => {
  try {
    const settings = await getServerSettingsAsync();
    const duitNowQrUrl = (settings.duitNowQrUrl ?? "").trim();
    const paymentPayload = (settings.paymentPayload ?? "").trim();
    return {
      duitNowQrUrl: duitNowQrUrl || (paymentPayload ? "" : SHELTER_DUITNOW_QR_URL),
      tngQrUrl: settings.tngQrUrl ?? "",
      bankQrUrl: settings.bankQrUrl ?? "",
      paymentPayload,
      shelterName: settings.shelterName ?? "",
    };
  } catch {
    return {
      duitNowQrUrl: SHELTER_DUITNOW_QR_URL,
      tngQrUrl: "",
      bankQrUrl: "",
      paymentPayload: "",
      shelterName: "",
    };
  }
});
