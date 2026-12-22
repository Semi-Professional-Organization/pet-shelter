import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MemberRecord } from "@/lib/domain/member";

vi.mock("@/actions/members", () => ({
  approveAccessRequest: vi.fn(),
  inviteMember: vi.fn(),
  rejectAccessRequest: vi.fn(),
  resendInvitation: vi.fn(),
  toggleMemberStatus: vi.fn(),
  updateMemberRole: vi.fn(),
}));

import { MemberDataTable } from "@/components/admin/MemberDataTable";

/**
 * Paging on the admin tables, which all take their rows from the same table features.
 * Written against TanStack Table 8 and kept through the move to 9, where paging is a
 * feature each table has to register: without it every row renders on one page.
 */
function members(count: number): MemberRecord[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `m${index}`,
    email: `m${index}@hopeforstrays.org`,
    name: `Member ${String(index).padStart(2, "0")}`,
    role: "STAFF" as const,
    status: "ACTIVE" as const,
    lastLoginAt: null,
    invitedBy: null,
    hasPendingInvite: false,
    inviteExpiresAt: null,
    accessRequestExpiresAt: null,
    accessRequestNote: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
  }));
}

function listedNames(): string[] {
  const body = within(screen.getByRole("table")).getAllByRole("rowgroup")[1];
  return within(body)
    .getAllByText(/^Member \d\d$/)
    .map((cell) => cell.textContent ?? "");
}

describe("Staff table paging", () => {
  it("shows eight rows a page and moves between pages", async () => {
    const user = userEvent.setup();
    render(<MemberDataTable members={members(20)} currentUserId="none" now={Date.now()} />);

    expect(listedNames()).toHaveLength(8);
    expect(listedNames()[0]).toBe("Member 00");
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument();
    expect(listedNames()[0]).toBe("Member 08");

    await user.click(screen.getByRole("button", { name: /previous/i }));
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
  });

  it("returns to the first page when a search narrows the rows", async () => {
    const user = userEvent.setup();
    render(<MemberDataTable members={members(20)} currentUserId="none" now={Date.now()} />);

    await user.click(screen.getByRole("button", { name: /next/i }));
    await user.type(screen.getByPlaceholderText(/filter by name/i), "Member 1");

    expect(await screen.findByText(/Page 1 of 2/)).toBeInTheDocument();
    expect(listedNames()[0]).toBe("Member 10");
  });
});
