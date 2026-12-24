import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { setMockLocation } from "../setup/nextMocks";
import { AppShell } from "@/components/layout/AppShell";
import { renderWithLanguage } from "./support/render";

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

  // The root layout reads the flag and AppShell is the only way it reaches the navbar and footer,
  // which default it to off. Dropping it here would hide sponsorship with the flag on.
  it.each([
    [true, 1],
    [false, 0],
  ] as const)("hands sponsorshipEnabled=%s to the footer's sponsor links", (sponsorshipEnabled, count) => {
    setMockLocation("/");

    renderWithLanguage(
      <AppShell sponsorshipEnabled={sponsorshipEnabled}>
        <p>public content</p>
      </AppShell>
    );

    const footer = screen.getByRole("contentinfo");
    expect(footer.querySelectorAll('a[href="/sponsor/dashboard"]')).toHaveLength(count);
    expect(document.querySelectorAll('a[href="/sponsors"]').length > 0).toBe(sponsorshipEnabled);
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
});
