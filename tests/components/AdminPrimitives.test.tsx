import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  AdminPageHeader,
  AdminPaginationBar,
  AdminToolbar,
} from "@/components/admin/AdminPrimitives";
import { setupUser } from "./support/render";

describe("AdminPrimitives", () => {
  it("renders AdminPageHeader title, description, and optional action", () => {
    render(
      <AdminPageHeader
        title="Staff & Permissions"
        description="Manage accounts."
        action={<button type="button">Invite</button>}
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: "Staff & Permissions" })).toBeInTheDocument();
    expect(screen.getByText("Manage accounts.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invite" })).toBeInTheDocument();
  });

  it("renders AdminToolbar on a flat rounded work panel", () => {
    const { container } = render(
      <AdminToolbar data-testid="toolbar">
        <span>Filter controls</span>
      </AdminToolbar>
    );

    const toolbar = container.querySelector('[data-testid="toolbar"]');
    expect(toolbar?.className).toContain("rounded-card");
    expect(toolbar?.className).toContain("bg-work-panel");
  });

  it("wires AdminPaginationBar counts, page display, disabled states, and callbacks", async () => {
    const user = setupUser();
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    const { rerender } = render(
      <AdminPaginationBar
        shownCount={8}
        totalCount={15}
        itemLabel="staff accounts"
        pageIndex={0}
        pageCount={2}
        canPrevious={false}
        canNext={true}
        onPrevious={onPrevious}
        onNext={onNext}
      />
    );

    expect(screen.getByText(/Showing/)).toHaveTextContent("Showing 8 of 15 staff accounts");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Previous/i })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Next/i }));
    expect(onNext).toHaveBeenCalledTimes(1);

    rerender(
      <AdminPaginationBar
        shownCount={7}
        totalCount={15}
        itemLabel="staff accounts"
        pageIndex={1}
        pageCount={2}
        canPrevious={true}
        canNext={false}
        onPrevious={onPrevious}
        onNext={onNext}
      />
    );

    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Next/i })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Previous/i }));
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });
});
