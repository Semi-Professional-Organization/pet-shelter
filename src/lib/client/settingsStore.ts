"use client";

import { SHELTER_PHONE_DISPLAY } from "@/lib/domain/shelterIdentity";
import { useState, useEffect, useCallback } from "react";
import { ShelterSettingsInput } from "@/lib/validations/settings";
import {
  DEFAULT_VOLUNTEER_FORM_RESPONSES_URL,
  DEFAULT_VOLUNTEER_FORM_URL,
} from "@/lib/volunteerFormUrl";

const STORAGE_KEY = "hope_for_strays_settings_v2";

export const DEFAULT_SHELTER_SETTINGS: Readonly<ShelterSettingsInput> = Object.freeze({
  shelterName: "Hope for Strays",
  email: "info@hopeforstrays.org",
  phone: SHELTER_PHONE_DISPLAY,
  address: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor, Malaysia",
  operatingHours: "Tuesday – Sunday: 10:00 AM – 5:00 PM (Closed Mondays)",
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
});

const defaultSettings: ShelterSettingsInput = { ...DEFAULT_SHELTER_SETTINGS };

export function useSettingsStore() {
  const [settings, setSettings] = useState<ShelterSettingsInput>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          return { ...defaultSettings, ...JSON.parse(saved) };
        }
      } catch (e) {
        console.error("Failed to load settings", e);
      }
    }
    return defaultSettings;
  });

  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSettings((prev) => ({ ...prev, ...JSON.parse(saved) }));
      }
    } catch (e) {
      console.error(e);
    }
    setIsLoaded(true);
  }, []);

  const saveSettings = useCallback((newSettings: ShelterSettingsInput) => {
    setSettings(newSettings);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
      } catch (e) {
        console.error("Failed to persist settings", e);
      }
    }
  }, []);

  return {
    settings,
    isLoaded,
    saveSettings,
  };
}
