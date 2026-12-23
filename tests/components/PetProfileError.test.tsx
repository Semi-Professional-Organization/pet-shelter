import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import PetProfileError from "@/app/pets/[id]/error";
import { renderWithLanguage, setupUser } from "./support/render";

describe("a pet profile that cannot be shown", () => {
  it.each([
    ["en", "We can't show this animal right now", "Try again"],
    ["ms", "Kami tidak dapat memaparkan haiwan ini buat masa ini", "Cuba lagi"],
  ] as const)("says so in %s, offers to try again and never prints the error's text", async (language, title, action) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const retry = vi.fn();
    const error = Object.assign(new Error("connect postgres://user:pass@host/db"), { digest: "123456" });

    renderWithLanguage(<PetProfileError error={error} retry={retry} />, { language });

    expect(screen.getByRole("alert")).toHaveTextContent(title);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    // The page's own metadata failed with it, so without this the browser tab has no name.
    expect(document.title).toContain(title);
    expect(document.body.textContent).not.toContain("postgres://");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("postgres://");

    await setupUser().click(screen.getByRole("button", { name: action }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
