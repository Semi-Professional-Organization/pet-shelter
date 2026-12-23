import { Metadata } from "next";
import { GetInvolvedView } from "@/components/features/get-involved/GetInvolvedView";

export const metadata: Metadata = {
  title: "Get Involved — Volunteer, Corporate CSR & Partnerships | Hope for Strays",
  description:
    "Help the cats and dogs at the Hope for Strays sanctuary: volunteer in the cat or dog area or at an occasional project day, bring your company or club for a CSR day, or partner with us as a clinic or university.",
};

/**
 * Time-based backstop, as on /transparency. The root layout reads the donation QR settings, and a build
 * that could not reach the database leaves them blank.
 */
export const revalidate = 300;

export default function GetInvolvedPage() {
  return <GetInvolvedView />;
}
