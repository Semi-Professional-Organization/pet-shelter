import { test, expect } from "../fixtures/authFixture";
import { AdminApplicationsPage } from "../pages/AdminApplicationsPage";
import { AdoptionPage } from "../pages/AdoptionPage";
import { TrackingPage } from "../pages/TrackingPage";

/**
 * Golden path 7: a coordinator records a home visit and the applicant sees the step light.
 *
 * The dialog, the action and the tracking page are each covered alone elsewhere. This is the one
 * place that joins them, through the reference code the applicant is given.
 */
test("a recorded home visit lights the fourth step of the applicant's tracking page", async ({ adminPage }) => {
  // Unique, so a retry never opens the row an earlier attempt left behind.
  const stamp = Date.now();
  const applicantName = `E2E Home Visit Applicant ${stamp}`;
  const email = `e2e-home-visit-${stamp}@example.test`;

  const adoption = new AdoptionPage(adminPage);
  await adoption.gotoPet("pet-001");
  await adoption.openApplication();
  await adoption.fillApplication({
    applicantName,
    email,
    phone: "012-345 6789",
    address: "No. 24, Jalan SS 2/10, 47300 Petaling Jaya, Selangor",
  });
  await adoption.submitApplication();
  await expect(adoption.confirmation()).toBeVisible();
  const referenceCode = await adminPage.getByText(/^HFS-APP-/).innerText();

  const tracking = new TrackingPage(adminPage);
  await tracking.goto();
  await tracking.lookup(referenceCode, email);
  await expect(tracking.currentStep()).toContainText(/received/i);

  const applications = new AdminApplicationsPage(adminPage);
  await applications.goto();
  await applications.row(applicantName).getByRole("button", { name: /review application/i }).click();
  const dialog = applications.dialog();
  await dialog.getByRole("button", { name: "Home Visit", exact: true }).click();
  // Two days ago: a visit is recorded after it has happened, in every time zone.
  await dialog.getByLabel(/visit date/i).fill(new Date(stamp - 2 * 86_400_000).toISOString().slice(0, 10));
  await dialog.getByRole("button", { name: /record home visit/i }).click();
  await expect(dialog.getByRole("status")).toContainText(/home visit recorded/i);

  await tracking.goto();
  await tracking.lookup(referenceCode, email);
  await expect(tracking.currentStep()).toContainText(/4\. home visit/i);

  await applications.goto();
  await applications.row(applicantName).getByTitle(/archive \/ delete application/i).click();
  await adminPage.getByRole("button", { name: /yes, remove record/i }).click();
  await expect(applications.row(applicantName)).toHaveCount(0);
});
