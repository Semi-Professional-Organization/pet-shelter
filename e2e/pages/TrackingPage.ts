import type { Page, Locator } from "@playwright/test";

/** The public application-status lookup at `/applications/track`. */
export class TrackingPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto("/applications/track");
    await this.page.getByRole("heading", { name: /track application status/i }).waitFor();
  }

  async lookup(referenceId: string, email: string): Promise<void> {
    await this.page.getByLabel(/application reference id/i).fill(referenceId);
    await this.page.getByLabel(/applicant email/i).fill(email);
    await this.page.getByRole("button", { name: /check application status/i }).click();
  }

  /** The step the application has reached, once a lookup has found it. */
  currentStep(): Locator {
    return this.page.locator('[aria-current="step"]');
  }

  /**
   * The refusal shown for a wrong reference or email.
   *
   * Deliberately the same message for both, so the form cannot be used to
   * confirm that an application exists for an address the caller does not own.
   */
  notFoundMessage(): Locator {
    return this.page.getByText(/no application matching/i);
  }

  statusPanel(): Locator {
    return this.page.getByText(/submitted|under review|approved|rejected/i).first();
  }
}
