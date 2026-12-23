import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminSectionError from "@/app/admin/error";

describe("a section of the console that cannot be shown", () => {
  it("offers to try again and never prints the error's own text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const retry = vi.fn();
    const error = Object.assign(new Error("connect postgres://user:pass@host/db"), { digest: "123456" });

    render(<AdminSectionError error={error} retry={retry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("This section could not be loaded");
    expect(screen.getByRole("alert")).toHaveTextContent("Reference: 123456");
    expect(document.body.textContent).not.toContain("postgres://");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("postgres://");

    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
