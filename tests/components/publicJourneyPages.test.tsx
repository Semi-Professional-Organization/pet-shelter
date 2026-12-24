import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";

const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));
vi.mock("@/actions/applications", () => ({
  lookupApplicationStatusAction: lookupMock,
  submitApplication: vi.fn(),
}));

import TrackApplicationPage from "@/app/applications/track/page";
import { AdoptPageView } from "@/components/features/adoptions/AdoptPageView";
import { FinancialReportsTable } from "@/components/features/transparency/FinancialReportsTable";
import { renderWithLanguage, setupUser } from "./support/render";

describe("AdoptPageView", () => {
  it.each([
    ["en", "Adoption Application", "adoption directory", "Track your application"],
    ["ms", "Permohonan Adopsi", "direktori adopsi", "Jejaki permohonan anda"],
  ] as const)("reads in %s, with a way out when no animal is listed", (language, title, directory, track) => {
    renderWithLanguage(<AdoptPageView selectedPet={null} pets={[]} />, { language });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(screen.getByRole("link", { name: directory })).toHaveAttribute("href", "/pets");
    expect(screen.getByRole("link", { name: track })).toHaveAttribute("href", "/applications/track");
  });
});

describe("TrackApplicationPage", () => {
  it("announces a lookup that finds nothing", async () => {
    lookupMock.mockResolvedValue({ success: false, error: "No application matching those details." });
    const user = setupUser();
    renderWithLanguage(<TrackApplicationPage />, { language: "en" });

    await user.type(screen.getByLabelText(/application reference id/i), "HFS-APP-1");
    await user.type(screen.getByLabelText(/applicant email/i), "someone@example.com");
    await user.click(screen.getByRole("button", { name: /check application status/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No application matching those details.");
  });
});

describe("FinancialReportsTable", () => {
  it("contains the hidden download names, which would otherwise widen a phone page", () => {
    renderWithLanguage(
      <FinancialReportsTable
        reports={[
          {
            id: "r1",
            year: 2025,
            month: null,
            title: "Audited Statement 2025",
            summary: null,
            fileUrl: "/reports/2025.pdf",
            publishedAt: "2026-01-10T00:00:00.000Z",
            isPublished: true,
          },
        ]}
      />,
      { language: "en" }
    );

    const table = screen.getByRole("table");
    expect(within(table).getByRole("link", { name: /audited statement 2025/i })).toBeInTheDocument();
    expect(table.parentElement).toHaveClass("relative", "overflow-x-auto");
  });
});
