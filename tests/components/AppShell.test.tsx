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
        <button type="button">In the content</button>
      </AppShell>,
      { language }
    );
    const user = setupUser();

    await user.tab();

    const link = screen.getByRole("link", { name: translations[language].nav.skipToContent });
    expect(link).toHaveFocus();
    const target = skipTarget(link);
    expect(target).toBe(screen.getByRole("main"));
    // A lasting one would lose the place of a reader who clicks some text: see skipToContent.
    expect(target).not.toHaveAttribute("tabindex");

    const address = window.location.href;
    await user.keyboard("{Enter}");
    expect(target).toHaveFocus();
    expect(window.location.href).toBe(address);

    await user.tab();
    expect(screen.getByRole("button", { name: "In the content" })).toHaveFocus();
    expect(target).not.toHaveAttribute("tabindex");
  });

  it("lets go of the content when the reader clicks text after skipping", async () => {
    setMockLocation("/");
    renderWithLanguage(
      <AppShell>
        <p>Some text</p>
      </AppShell>
    );
    const user = setupUser();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("main")).toHaveFocus();

    await user.click(screen.getByText("Some text"));

    expect(screen.getByRole("main")).not.toHaveAttribute("tabindex");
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
