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
