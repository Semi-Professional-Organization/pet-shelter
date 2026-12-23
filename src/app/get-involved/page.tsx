// Read through the repository, not @/actions/settings, to avoid exposing a POST endpoint here.
import { getServerSettingsAsync } from "@/lib/server/settingsRepository";
import { isUsableFormUrl } from "@/lib/volunteerFormUrl";
import { Metadata } from "next";
import { GetInvolvedView } from "@/components/features/get-involved/GetInvolvedView";

export const metadata: Metadata = {
  title: "Get Involved — Volunteer, Corporate CSR & Partnerships | Hope for Strays",
  description:
    "Help the cats and dogs at the Hope for Strays sanctuary: volunteer in the cat or dog area or at an occasional project day, bring your company or club for a CSR day, or partner with us as a clinic or university.",
};

export const dynamic = "force-dynamic";

export default async function GetInvolvedPage() {
  const settings = await getServerSettingsAsync();
  const rawFormUrl = settings.volunteerFormUrl ?? "";
  const volunteerFormUrl = isUsableFormUrl(rawFormUrl) ? rawFormUrl : "";

  return <GetInvolvedView volunteerFormUrl={volunteerFormUrl} />;
}
