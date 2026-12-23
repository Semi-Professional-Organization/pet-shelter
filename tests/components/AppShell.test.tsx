import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { translations } from "@/lib/i18n/translations";
import { setMockLocation } from "../setup/nextMocks";
import { AppShell } from "@/components/layout/AppShell";
import { renderWithLanguage, setupUser } from "./support/render";
import { skipTarget } from "./support/skipLink";

describe("AppShell", () => {
  it.each(["/", "/get-involved"])("renders the public navbar, main landmark, and footer on %s", (path) => {
    setMockLocation(path);

    renderWithLanguage(
      <AppShell>
        <p>public content</p>
      </AppShell>
    );

    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("public content");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });

  it.each(["/admin", "/admin/pets", "/admin/login"])("hides the public navbar and footer on %s", (path) => {
    setMockLocation(path);

    renderWithLanguage(
      <AppShell>
        <p>admin content</p>
      </AppShell>
    );

    expect(screen.getByText("admin content")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });

  it.each(["en", "ms"] as const)("offers a skip link first, aimed at the main landmark (%s)", async (language) => {
    setMockLocation("/");
    renderWithLanguage(
      <AppShell>
        <p>public content</p>
      </AppShell>,
      { language }
    );

    await setupUser().tab();

    const link = screen.getByRole("link", { name: translations[language].nav.skipToContent });
    expect(link).toHaveFocus();
    const target = skipTarget(link);
    expect(target).toBe(screen.getByRole("main"));
    // See MAIN_CONTENT_ID: with one, clicking text loses the reader's place.
    expect(target).not.toHaveAttribute("tabindex");
  });

  it("adds no skip link to an admin path, whose own shell has one", () => {
    setMockLocation("/admin/login");
    renderWithLanguage(
      <AppShell>
        <p>admin content</p>
      </AppShell>
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
