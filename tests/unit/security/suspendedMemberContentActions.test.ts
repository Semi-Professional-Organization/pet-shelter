import { describe, it, expect, beforeEach, vi } from "vitest";
import { UnauthorizedError } from "@/lib/security/rbac";
import { signInAs } from "../../setup/authSession";

/**
 * A suspended or deleted member's still-valid session authorizes no content action.
 *
 * A session lives for 24 hours and says only who signed in. The DAL (`getVerifiedSession`)
 * re-reads status on every request so a suspension takes effect at once — but the
 * transparency actions and FAQ editing asked `getCurrentSession()` instead, which does not.
 * So after the production lockdown suspended the seeded accounts, a Super Admin cookie issued
 * before it could still write the public expense ledger and edit FAQs. See
 * `tasks/decisions/2026-09-18-content-actions-honour-suspension.md`.
 *
 * Suspending a member in the console now deletes their sessions too. The session is left in
 * place here, as a suspension by hand in SQL leaves it, so what refuses is the DAL.
 *
 * A PENDING or REJECTED row is an access request, not a member (#322), so a session naming one
 * is refused the same way: the DAL admits ACTIVE only, and these cases keep it an allow-list.
 */

vi.mock("@/lib/server/memberStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/memberStore")>()),
  findMemberAuthStateById: vi.fn(),
}));

vi.mock("next/server", () => ({ after: vi.fn() }));

const MEMBER = {
  id: "usr-director-01",
  email: "director@hopeforstrays.org",
  name: "Shelter Director",
  role: "SUPER_ADMIN" as const,
};

const REFUSED = new UnauthorizedError().message;

async function memberRowIs(state: "SUSPENDED" | "DELETED" | "PENDING" | "REJECTED" | "ACTIVE") {
  const { findMemberAuthStateById } = await import("@/lib/server/memberStore");
  vi.mocked(findMemberAuthStateById).mockResolvedValue(
    state === "DELETED" ? null : { role: MEMBER.role, status: state, name: MEMBER.name, email: MEMBER.email }
  );
}

describe("content actions refuse a member the database no longer vouches for", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // A real session, still inside its 24 hours.
    await signInAs(MEMBER);
  });

  for (const state of ["SUSPENDED", "DELETED", "PENDING", "REJECTED"] as const) {
    describe(`when the member is ${state.toLowerCase()}`, () => {
      beforeEach(() => memberRowIs(state));

      it("refuses the transparency snapshot, which includes unpublished drafts", async () => {
        const { getAdminTransparencySnapshotAction } = await import("@/actions/transparency");

        const res = await getAdminTransparencySnapshotAction();

        expect(res).toEqual({ success: false, error: REFUSED });
      });

      it("refuses a new expense entry in the public ledger", async () => {
        const { createExpenseItemAction } = await import("@/actions/transparency");

        const res = await createExpenseItemAction({
          category: "MEDICAL",
          title: "Vaccination batch",
          amountSen: 12_000,
          date: "2026-09-18",
        });

        expect(res).toEqual({ success: false, error: REFUSED });
      });

      it("refuses a new financial report", async () => {
        const { createFinancialReportAction } = await import("@/actions/transparency");

        const res = await createFinancialReportAction({} as never);

        expect(res).toEqual({ success: false, error: REFUSED });
      });

      it("refuses a new FAQ entry", async () => {
        const { createFaqAction } = await import("@/actions/faqs");

        const res = await createFaqAction({} as never);

        expect(res).toEqual({ success: false, error: REFUSED });
      });
    });
  }

  it("still serves an active member", async () => {
    await memberRowIs("ACTIVE");
    const { getAdminTransparencySnapshotAction } = await import("@/actions/transparency");

    const res = await getAdminTransparencySnapshotAction();

    expect(res.success).toBe(true);
  });
});
