import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { ThemeProvider, useTheme } from "@/components/providers/ThemeProvider";
import { DARK_MODE_ENABLED } from "@/lib/presentation/darkMode";
import { renderWithLanguage } from "./support/render";

/**
 * Tier 4: dark mode is switched off for now (`src/lib/presentation/darkMode.ts`).
 * Hiding the buttons alone would strand anyone who saved "dark", or whose
 * system prefers it, in the dark theme with no way out, so the theme is also
 * pinned to light. Flip the flag and these cases say what to change.
 */
describe("while dark mode is switched off", () => {
  it("is switched off", () => {
    expect(DARK_MODE_ENABLED).toBe(false);
  });

  it("shows no theme switch in the header or the footer", () => {
    renderWithLanguage(
      <>
        <Navbar />
        <Footer />
      </>
    );

    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  describe("a forced light theme", () => {
    beforeEach(() => {
      localStorage.setItem("hope_for_strays_theme", "dark");
    });

    function Probe() {
      return <span>{useTheme().resolvedTheme}</span>;
    }

    it("wins over a stored dark choice", () => {
      render(
        <ThemeProvider storageKey="hope_for_strays_theme" forcedTheme="light">
          <Probe />
        </ThemeProvider>
      );

      expect(screen.getByText("light")).toBeInTheDocument();
      expect(document.documentElement).not.toHaveClass("dark");
    });

    it("leaves the stored choice in charge when not forced", () => {
      render(
        <ThemeProvider storageKey="hope_for_strays_theme">
          <Probe />
        </ThemeProvider>
      );

      expect(screen.getByText("dark")).toBeInTheDocument();
    });
  });
});
