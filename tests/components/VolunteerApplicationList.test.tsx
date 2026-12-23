import { startTransition, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import type { VolunteerApplicationRecord } from "@/lib/validations/volunteer";
import { setupUser } from "./support/render";

const remove = vi.hoisted(() => vi.fn());
vi.mock("@/actions/volunteers", () => ({ deleteVolunteerApplicationAction: remove }));

import { VolunteerApplicationList } from "@/components/admin/VolunteerApplicationList";

/** The coordinator's list of volunteer applications (#264). Only the server action is doubled. */
const AISYAH: VolunteerApplicationRecord = {
  id: "vol-1",
  name: "Aisyah Rahman",
  phone: "(+60) 12-345 6789",
  email: "aisyah@example.test",
  helpTypes: ["shifts", "projects"],
  availableDays: ["sat", "sun"],
  notes: "under 18",
  // 20:00 UTC is already the next morning in Malaysia.
  createdAt: new Date("2026-12-01T20:00:00Z"),
  expiresAt: new Date("2027-01-01T20:00:00Z"),
};
const BEN: VolunteerApplicationRecord = {
  ...AISYAH,
  id: "vol-2",
  name: "Ben Tan",
  helpTypes: ["projects"],
  availableDays: [],
  notes: null,
};

const card = (name: string) => screen.getByRole("heading", { level: 3, name }).closest("li")!;

async function openDelete(name: string) {
  const user = setupUser();
  await user.click(within(card(name)).getByRole("button", { name: `Delete ${name}'s application` }));
  return { user, dialog: await screen.findByRole("dialog") };
}

beforeEach(() => {
  remove.mockReset().mockResolvedValue({ success: true });
});

describe("the volunteer application list", () => {
  it("shows what the applicant sent, in shelter time, with a number that can be called", () => {
    render(<VolunteerApplicationList applications={[AISYAH, BEN]} />);

    expect(screen.getByRole("heading", { level: 2, name: "2 applications" })).toBeInTheDocument();
    const aisyah = within(card("Aisyah Rahman"));
    expect(aisyah.getByRole("link", { name: "(+60) 12-345 6789" })).toHaveAttribute("href", "tel:+60123456789");
    expect(aisyah.getByRole("link", { name: "aisyah@example.test" })).toHaveAttribute(
      "href",
      "mailto:aisyah@example.test"
    );
    expect(aisyah.getByText("Regular sessions, Project days")).toBeInTheDocument();
    expect(aisyah.getByText("Sat, Sun")).toBeInTheDocument();
    expect(aisyah.getByText("under 18")).toBeInTheDocument();
    expect(aisyah.getByText(/Received 2 Dec 2026/)).toBeInTheDocument();
    expect(aisyah.getByText(/Deleted on or after 2 Jan 2027/)).toBeInTheDocument();
  });

  it.each(["03-7876 5432 ext 12", "03-7876 5432/33", "*21*0123456789#"])("shows %s without a link that would dial something else", (phone) => {
    render(<VolunteerApplicationList applications={[{ ...AISYAH, phone }]} />);

    expect(screen.getByText(phone)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: phone })).not.toBeInTheDocument();
  });

  it("says so when nobody is waiting", () => {
    render(<VolunteerApplicationList applications={[]} />);

    expect(screen.getByRole("heading", { level: 2, name: "No applications right now." })).toBeInTheDocument();
  });

  it("deletes one application after the coordinator confirms, then returns to the new count", async () => {
    let redraw!: (applications: VolunteerApplicationRecord[]) => void;
    function Page() {
      const [applications, setApplications] = useState([AISYAH, BEN]);
      redraw = setApplications;
      return <VolunteerApplicationList applications={applications} />;
    }
    render(<Page />);
    const heading = screen.getByRole("heading", { level: 2, name: "2 applications" });
    const read: (string | null)[] = [];
    heading.addEventListener("focus", () => read.push(heading.textContent));
    const { user, dialog } = await openDelete("Aisyah Rahman");
    expect(within(dialog).getByText(/\(\+60\) 12-345 6789/)).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();

    // As Next.js does it: the new list comes in a transition that ends after the action has answered.
    remove.mockImplementation(async () => {
      startTransition(async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        startTransition(() => redraw([BEN]));
      });
      return { success: true };
    });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(remove).toHaveBeenCalledExactlyOnceWith("vol-1");
    await waitFor(() => expect(heading).toHaveFocus());
    expect(read).toEqual(["1 application"]);
  });

  it("deletes nothing when the coordinator cancels", async () => {
    render(<VolunteerApplicationList applications={[AISYAH]} />);
    const { user, dialog } = await openDelete("Aisyah Rahman");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(remove).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete Aisyah Rahman's application" })).toHaveFocus()
    );
  });

  it.each([
    ["the server's reason", () => remove.mockResolvedValue({ success: false, error: "Not today" }), "Not today"],
    ["its own words when the connection is lost", () => remove.mockRejectedValue(new Error("x")), /could not confirm/],
  ])("keeps the question open and shows %s", async (_label, arrange, message) => {
    arrange();
    render(<VolunteerApplicationList applications={[AISYAH]} />);
    const { user, dialog } = await openDelete("Aisyah Rahman");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
  });
});
