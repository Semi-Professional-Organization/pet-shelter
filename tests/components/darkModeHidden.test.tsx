import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";

import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { renderWithLanguage } from "./support/render";

/**
 * Tier 4: dark mode is off for the alpha release — the ThemeToggle uses in
 * Navbar and Footer are commented out. Delete this file when they come back.
 */
describe("for the alpha release", () => {
  it("shows no theme switch in the header or the footer", () => {
    renderWithLanguage(
      <>
        <Navbar />
        <Footer />
      </>
    );

    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});
