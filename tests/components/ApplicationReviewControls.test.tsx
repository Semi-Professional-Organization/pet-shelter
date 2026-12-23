import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { setupUser } from "./support/render";
import type { AdoptionApplicationRecord } from "@/types/application";

const actions = vi.hoisted(() => ({
  updateApplicationStatus: vi.fn(),
  deleteApplication: vi.fn(),
  scheduleApplicationInterview: vi.fn(),
  recordApplicationHomeVisit: vi.fn(),
}));

vi.mock("@/actions/applications", () => actions);

import { ApplicationDataTable } from "@/components/admin/ApplicationDataTable";

/**
 * The applications board offers each member only the controls their actions accept.
 *
 * Reading applications (VIEW_APPLICATIONS), deciding them (REVIEW_APPLICATIONS) and deleting
 * them (DELETE_APPLICATIONS) are three permissions. STAFF and Animal Managers hold only the
 * first and a Volunteer Coordinator lacks the last, but every control rendered for everyone:
 * the status menu each row had then and "Save Decision" applied on screen and were then rolled back with a
 * refusal, and the delete button removed the row before restoring it. The read-only cases
 * fail against the board before 2026-10-19, which took no such props.
 */
const APPLICATION: AdoptionApplicationRecord = {
  id: "app-test-1",
  petId: "pet-001",
  petName: "Barnaby",
  petBreed: "Kampung Dog",
  applicantName: "Sarah Tan",
  email: "sarah.tan@example.com",
  phone: "012-345 6789",
  address: "No. 14, Jalan SS 2/60, Petaling Jaya",
  housingType: "landed_terrace",
  hasFencedYard: "yes",
  currentPets: "none",
  currentPetDetails: "",
  householdExperience: "experienced",
  applicantNotes: "",
  status: "SUBMITTED",
  adminReviewNotes: "",
  createdAt: "2026-10-01",
  updatedAt: "2026-10-01",
} as AdoptionApplicationRecord;

function board(canReview: boolean, canDelete: boolean) {
  return render(
    <ApplicationDataTable initialApplications={[APPLICATION]} canReview={canReview} canDelete={canDelete} />
  );
}

/** The row of one applicant, also while an open dialog hides the board from the accessibility tree. */
const row = (applicant: string) =>
  screen.getAllByRole("row", { hidden: true }).find((one) => within(one).queryByText(applicant))!;
const reviewButton = (applicant: string) =>
  within(row(applicant)).getByRole("button", { name: `Review application from ${applicant} for Barnaby` });

/** Decides one application the way a reviewer does: open it, pick a status, save. */
async function decide(user: ReturnType<typeof setupUser>, applicant: string, status: string) {
  await user.click(reviewButton(applicant));
  const dialog = screen.getByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: status }));
  await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));
}

const dialogClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

/** Leaves a dialog that stayed open on a warning or a refusal. */
async function leaveDialog(user: ReturnType<typeof setupUser>) {
  await within(screen.getByRole("dialog")).findByRole("alert");
  await user.keyboard("{Escape}");
  await dialogClosed();
}

const deleteButton = () => screen.queryByTitle("Archive / Delete application");

async function openDetail() {
  const user = setupUser();
  await user.click(screen.getByRole("button", { name: /View/i }));
  return screen.getByRole("dialog");
}

describe("applications board controls", () => {
  beforeEach(() => {
    actions.updateApplicationStatus.mockReset().mockResolvedValue({ success: true });
    actions.deleteApplication.mockReset().mockResolvedValue({ success: true });
    actions.scheduleApplicationInterview.mockReset().mockResolvedValue({ success: true });
  });

  it("offers a member who may only read (STAFF, Animal Manager) no decision and no delete", async () => {
    board(false, false);

    expect(screen.getByRole("button", { name: "View application from Sarah Tan for Barnaby" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Review/ })).toBeNull();
    expect(deleteButton()).toBeNull();

    const dialog = await openDetail();
    expect(within(dialog).queryByRole("button", { name: /Save Decision/i })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Schedule Meet & Greet/i })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Home Visit/i })).toBeNull();
    // Names whoever the matrix lets review, rather than roles written into the text.
    expect(within(dialog).getByText(/You can read this application/)).toHaveTextContent(
      "needs the Super Admin or Volunteer Coordinator role"
    );
  });

  it("offers a Volunteer Coordinator decisions but not delete", async () => {
    board(true, false);

    expect(reviewButton("Sarah Tan")).toBeInTheDocument();
    expect(deleteButton()).toBeNull();

    const dialog = await openDetail();
    expect(within(dialog).getByRole("button", { name: /Save Decision/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Home Visit$/i })).toBeInTheDocument();
  });

  it("offers a Super Admin every control", () => {
    board(true, true);

    expect(reviewButton("Sarah Tan")).toBeInTheDocument();
    expect(deleteButton()).toHaveAccessibleName("Delete application from Sarah Tan for Barnaby");
  });

  /** A menu in the row saved, and emailed the applicant, as soon as its value changed. */
  it("offers no way to change a status in the row itself", () => {
    board(true, true);

    expect(within(row("Sarah Tan")).queryByRole("combobox")).toBeNull();
    expect(row("Sarah Tan")).toHaveTextContent("Submitted");
  });

  it("gives the focus back to the row's button when the dialog closes", async () => {
    board(true, false);
    const user = setupUser();
    await user.click(reviewButton("Sarah Tan"));
    await user.keyboard("{Escape}");
    await dialogClosed();

    await waitFor(() => expect(reviewButton("Sarah Tan")).toHaveFocus());
  });

  it("offers nobody a reset of sample data the board does not show", () => {
    // It rewrote the browser's copy, which the board never shows now that the page always
    // passes the server's applications, so it changed nothing anyone could see.
    board(true, true);

    expect(screen.queryByRole("button", { name: /Reset Sample Data/i })).toBeNull();
  });

  it("sends a decision on a real application to the server", async () => {
    // The board checked the browser's sample store first, which holds no real application,
    // answered "Application not found" and never asked the server. Fails against that.
    board(true, false);

    await decide(setupUser(), "Sarah Tan", "Under Review");

    expect(actions.updateApplicationStatus).toHaveBeenCalledWith(
      expect.objectContaining({ id: APPLICATION.id, status: "UNDER_REVIEW" })
    );
    expect(screen.queryByText(/Application not found/)).toBeNull();
  });
});

/**
 * The review dialog reports what the server did.
 *
 * Once decisions reached the server, two things the dialog did on its own became visible:
 * it said a decision was saved before the server answered, and it followed every meet and
 * greet with a status save of its own, which replaced the meeting's notes, sent a second
 * email and moved decided applications back to Under Review. Each case fails against the
 * dialog before 2026-10-20.
 */
describe("applications review dialog", () => {
  beforeEach(() => {
    actions.updateApplicationStatus.mockReset().mockResolvedValue({ success: true });
    actions.scheduleApplicationInterview.mockReset();
  });

  it("keeps the dialog open with the server's refusal when a decision is refused", async () => {
    const refusal = "Illegal status transition: Cannot change application from 'SUBMITTED' to 'APPROVED'.";
    actions.updateApplicationStatus.mockResolvedValue({ success: false, error: refusal });
    board(true, false);

    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(await within(dialog).findByText(refusal)).toBeInTheDocument();
    expect(within(dialog).queryByText(/saved successfully/i)).toBeNull();
    // The change shows while its request is in flight and falls away when its transition ends.
    // React schedules that revert outside the click's `act` scope, and `waitFor` does not flush
    // React's act queue, so the test lets it run explicitly; a browser has no such queue.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(row("Sarah Tan")).toHaveTextContent("Submitted");
    // Still there once the row has reverted: the dialog does not reset under the reported error.
    expect(within(dialog).getByText(refusal)).toBeInTheDocument();
  });

  it("says no email went out when the server had nothing to tell the applicant", async () => {
    actions.updateApplicationStatus.mockResolvedValue({ success: true, nothingToEmail: true });
    board(true, false);
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(await within(dialog).findByRole("status")).toHaveTextContent(/saved\. No email was sent/i);
    // Still there after the 600 ms an ordinary save closes on, which is too short to read it.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 700)));
    expect(within(screen.getByRole("dialog")).getByText(/No email was sent/)).toBeInTheDocument();
  });

  it("schedules a meet and greet with one write, keeping a decided application's status", async () => {
    actions.scheduleApplicationInterview.mockResolvedValue({
      success: true,
      status: "APPROVED",
    });
    render(
      <ApplicationDataTable
        initialApplications={[{ ...APPLICATION, status: "APPROVED" }]}
        canReview={true}
        canDelete={false}
      />
    );

    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i }));
    await user.click(within(dialog).getByRole("button", { name: /Confirm Meet & Greet/i }));

    expect(await within(dialog).findByText(/Meet & Greet scheduled/)).toBeInTheDocument();
    expect(actions.scheduleApplicationInterview).toHaveBeenCalledTimes(1);
    expect(actions.updateApplicationStatus).not.toHaveBeenCalled();
    expect(row("Sarah Tan")).toHaveTextContent("Approved");
  });

  it("says no email went out when the invitation box was unticked", async () => {
    actions.scheduleApplicationInterview.mockResolvedValue({
      success: true,
      status: "UNDER_REVIEW",
    });
    board(true, false);

    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i }));
    await user.click(within(dialog).getByLabelText(/Dispatch calendar invitation email/i));
    await user.click(within(dialog).getByRole("button", { name: /Confirm Meet & Greet/i }));

    expect(await within(dialog).findByText("Meet & Greet scheduled. No email was sent.")).toBeInTheDocument();
    expect(actions.scheduleApplicationInterview).toHaveBeenCalledWith(
      expect.objectContaining({ notifyApplicant: false })
    );
  });
});

/** #387: an approval rejected the animal's other open applications, and no reviewer was told. */
describe("the applicants an approval closes", () => {
  const AHMAD = { ...APPLICATION, id: "app-test-2", applicantName: "Ahmad Razak" };
  const closed = (emailed: boolean) => ({
    success: true,
    closed: { applicants: [{ id: AHMAD.id, applicantName: AHMAD.applicantName }], emailed },
  });

  beforeEach(() => {
    actions.updateApplicationStatus.mockReset().mockResolvedValue({ success: true });
  });

  const twoRows = () =>
    render(<ApplicationDataTable initialApplications={[APPLICATION, AHMAD]} canReview={true} canDelete={false} />);

  it("says before the save that the box covers them too", async () => {
    twoRows();
    const user = setupUser();
    await user.click(screen.getAllByRole("button", { name: /View/i })[0]);
    const dialog = screen.getByRole("dialog");
    const box = within(dialog).getByLabelText(/Dispatch automated status update email/i);
    expect(box).not.toHaveAccessibleDescription(/other open application/i);

    await user.click(within(dialog).getByRole("button", { name: "Approve" }));
    expect(box).toHaveAccessibleDescription(
      /closes every other open application for Barnaby.*box ticked.*without your message/i
    );
  });

  it("names them after the save, until dismissed", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce(closed(true));
    twoRows();
    const user = setupUser();
    await user.click(screen.getAllByRole("button", { name: /View/i })[0]);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    const notice = await screen.findByText(/Approving Sarah Tan closed 1 other application for Barnaby: Ahmad Razak\./);
    // Written while the dialog is open, which hides all but `aria-live` regions from a screen reader.
    expect(notice.closest("[aria-live='polite']")).not.toBeNull();
    expect(notice).toHaveTextContent(/being emailed/);
    expect(notice).not.toHaveTextContent(/own/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Dismiss the notice about closed applications for Barnaby" }));
    expect(screen.queryByText(/closed 1 other application/)).toBeNull();
  });

  it("says when the approved applicant's own second application was closed too", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce({
      success: true,
      closed: { applicants: [], emailed: true, ownDuplicates: [AHMAD.id] },
    });
    twoRows();
    const user = setupUser();
    await decide(user, "Sarah Tan", "Approve");

    const notice = await screen.findByText(/Approving Sarah Tan closed 1 other application for Barnaby\./);
    expect(notice).toHaveTextContent(/It was Sarah Tan's own, closed without an email\.$/);
  });

  it("says how many applications a repeated name stands for", async () => {
    const both = [AHMAD.id, "app-test-3"].map((id) => ({ id, applicantName: AHMAD.applicantName }));
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: true, closed: { applicants: both, emailed: true } });
    twoRows();
    await decide(setupUser(), "Sarah Tan", "Approve");
    expect(await screen.findByText(/closed 2 other applications for Barnaby: Ahmad Razak \(2 applications\)\. /)).toBeInTheDocument();
  });

  it("says when they were not emailed, and lets a save on one send it", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce(closed(false));
    twoRows();
    const user = setupUser();
    await decide(user, "Sarah Tan", "Approve");
    expect(await screen.findByText(/closed 1 other application/)).toHaveTextContent(/not emailed/);
    await dialogClosed();

    await decide(user, "Ahmad Razak", "Reject");
    expect(actions.updateApplicationStatus.mock.calls[1][0]).toMatchObject({ id: AHMAD.id, emailOwed: true });
  });

  it.each([
    ["has emailed them", { success: true }, false],
    ["had nothing to email", { success: true, nothingToEmail: true }, true],
  ] as const)("says the email is owed, and after a save that %s owes it: %3$s", async (_label, answer, stillOwed) => {
    actions.updateApplicationStatus.mockResolvedValueOnce(closed(false)).mockResolvedValueOnce(answer);
    twoRows();
    const user = setupUser();
    await decide(user, "Sarah Tan", "Approve");
    await dialogClosed();

    await user.click(reviewButton("Ahmad Razak"));
    const box = within(screen.getByRole("dialog")).getByLabelText(/Dispatch automated status update email/i);
    expect(box).toHaveAccessibleDescription(/last decision was not emailed.*saving will send it/i);
    await user.click(screen.getByRole("button", { name: /Save Decision/i }));

    await waitFor(() =>
      stillOwed
        ? expect(screen.getByText(/No email was sent/)).toBeInTheDocument()
        : expect(box).toHaveAccessibleDescription(/only when the status changes/i)
    );
    if (stillOwed) expect(box).toHaveAccessibleDescription(/last decision was not emailed/i);
  });

  it("owes nothing to one a later approval emailed", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce(closed(false)).mockResolvedValueOnce(closed(true));
    twoRows();
    const user = setupUser();
    await decide(user, "Sarah Tan", "Approve");
    await dialogClosed();
    await decide(user, "Sarah Tan", "Approve");
    await dialogClosed();

    await decide(user, "Ahmad Razak", "Reject");
    expect(actions.updateApplicationStatus.mock.calls[2][0].emailOwed).toBeFalsy();
  });

});

/**
 * Review notes stay with the reviewers (the owner's decision on PR #334, 2026-12-18).
 *
 * The decision tab's one text box was pre-filled from the stored review notes, and the server
 * emailed whatever it held to the applicant whenever "notify" was ticked. That box is now the
 * reviewers' notes alone; what the applicant reads is a second box, empty, sent as
 * `applicantMessage`. Both cases fail against the dialog before 2026-12-18, which had no such box.
 */
describe("the decision dialog keeps review notes internal", () => {
  const NOTED: AdoptionApplicationRecord = { ...APPLICATION, adminReviewNotes: "Landlord sounded hesitant" };

  beforeEach(() => {
    actions.updateApplicationStatus.mockReset().mockResolvedValue({ success: true });
  });

  it("sends the message typed for the applicant, not the pre-filled notes, as the applicant message", async () => {
    render(<ApplicationDataTable initialApplications={[NOTED]} canReview={true} canDelete={false} />);

    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: "Under Review" }));
    await user.type(within(dialog).getByLabelText(/Message to the applicant/i), "See you on Saturday");
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    await waitFor(() => expect(actions.updateApplicationStatus).toHaveBeenCalledTimes(1));
    expect(actions.updateApplicationStatus).toHaveBeenCalledWith({
      id: NOTED.id,
      status: "UNDER_REVIEW",
      notifyApplicant: true,
      applicantMessage: "See you on Saturday",
      seen: { status: "SUBMITTED", adminReviewNotes: "Landlord sounded hesitant" },
    });
  });

  /** Review pass 1 of #463: from a stale board, the shown copy overwrote a colleague's newer note. */
  it("leaves the stored notes alone when the reviewer did not change them", async () => {
    render(<ApplicationDataTable initialApplications={[NOTED]} canReview={true} canDelete={false} />);

    await decide(setupUser(), "Sarah Tan", "Under Review");

    await waitFor(() => expect(actions.updateApplicationStatus).toHaveBeenCalledTimes(1));
    expect(actions.updateApplicationStatus.mock.calls[0][0].adminReviewNotes).toBeUndefined();
  });

  it("sends an emptied notes box, so the reviewer can clear them", async () => {
    render(<ApplicationDataTable initialApplications={[NOTED]} canReview={true} canDelete={false} />);

    const user = setupUser();
    const dialog = await openDetail();
    await user.clear(within(dialog).getByLabelText(/Internal Review Notes/i));
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(actions.updateApplicationStatus.mock.calls[0][0].adminReviewNotes).toBe("");
  });

  it("offers no message to write when the applicant is not being emailed", async () => {
    render(<ApplicationDataTable initialApplications={[NOTED]} canReview={true} canDelete={false} />);

    const user = setupUser();
    const dialog = await openDetail();
    const message = within(dialog).getByLabelText(/Message to the applicant/i);
    expect(message).toBeEnabled();

    await user.click(within(dialog).getByLabelText(/Dispatch automated status update email/i));

    expect(message).toBeDisabled();
  });
});

/**
 * The board follows the server's list after a change (#169).
 *
 * Every action revalidates `/admin/applications`, so the server's fresh list arrives as new
 * props once a request settles; here that is a `rerender`. The board kept a copy of its own
 * after the first change and ignored every later list, and a refusal restored the whole list
 * from before its request. Both cases fail against the board before 2026-12-16.
 */
describe("the board after a change", () => {
  const SIBLING: AdoptionApplicationRecord = {
    ...APPLICATION,
    id: "app-test-2",
    applicantName: "Ahmad Razak",
    email: "ahmad@example.com",
  };

  function boardOf(applications: AdoptionApplicationRecord[]) {
    return <ApplicationDataTable initialApplications={applications} canReview={true} canDelete={true} />;
  }

  /** Deletes a row, which leaves the board usable while the server has not answered. */
  async function remove(user: ReturnType<typeof setupUser>, applicant: string) {
    await user.click(screen.getByRole("button", { name: `Delete application from ${applicant} for Barnaby` }));
    await user.click(screen.getByRole("button", { name: /Yes, Remove Record/i }));
    await dialogClosed();
  }

  type Answer = { success: boolean; error?: string };
  /** The next delete, held until the returned function answers it. */
  function holdDelete() {
    let answer: (value: Answer) => void = () => undefined;
    actions.deleteApplication.mockReset().mockReturnValueOnce(new Promise<Answer>((resolve) => (answer = resolve)));
    return (value: Answer) => act(async () => answer(value));
  }

  beforeEach(() => {
    actions.updateApplicationStatus.mockReset().mockResolvedValue({ success: true });
    actions.scheduleApplicationInterview.mockReset();
  });

  it("shows what the server did to the other rows: a sibling it closed reads Rejected", async () => {
    const view = render(
      boardOf([
        { ...APPLICATION, status: "UNDER_REVIEW" },
        { ...SIBLING, status: "UNDER_REVIEW" },
      ])
    );

    await decide(setupUser(), "Sarah Tan", "Approve");
    // The server approved one and closed the other; its next render says so.
    view.rerender(
      boardOf([
        { ...APPLICATION, status: "APPROVED" },
        { ...SIBLING, status: "REJECTED" },
      ])
    );

    await waitFor(() => expect(row("Ahmad Razak")).toHaveTextContent("Rejected"));
    expect(row("Sarah Tan")).toHaveTextContent("Approved");
  });

  it("undoes a refused change on its own row only, keeping a change the server accepted", async () => {
    const answerDelete = holdDelete();
    const view = render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();

    await remove(user, "Sarah Tan");
    await decide(user, "Ahmad Razak", "Under Review");
    await dialogClosed();
    expect(row("Sarah Tan")).toBeUndefined();
    // The second change was accepted; the server's list says so.
    view.rerender(boardOf([APPLICATION, { ...SIBLING, status: "UNDER_REVIEW" }]));
    await answerDelete({ success: false, error: "Refused by the server." });

    expect(await screen.findByText("Refused by the server.")).toBeInTheDocument();
    await waitFor(() => expect(row("Sarah Tan")).toHaveTextContent("Submitted"));
    expect(row("Ahmad Razak")).toHaveTextContent("Under Review");
  });

  it("shows the open application as the server last sent it", async () => {
    const view = render(boardOf([APPLICATION]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /^Home Visit$/i }));

    view.rerender(boardOf([{ ...APPLICATION, homeVisitAt: "2026-12-10T10:00:00.000Z" }]));

    expect(await within(screen.getByRole("dialog")).findByText(/Home visit on record/)).toHaveTextContent(
      "Home visit on record: 2026-12-10 at 10:00"
    );
  });

  /**
   * The open dialog kept the status and notes it opened with, so a save after the server closed
   * the application sent it back to Under Review over the closing note (review round 10 of #334).
   */
  it("saves the open application as the server last had it where the reviewer changed nothing", async () => {
    const view = render(boardOf([{ ...APPLICATION, status: "UNDER_REVIEW" }]));
    const user = setupUser();
    await openDetail();

    view.rerender(boardOf([{ ...APPLICATION, status: "REJECTED", adminReviewNotes: "Automatically closed." }]));
    await user.click(screen.getByRole("button", { name: /Save Decision/i }));

    expect(actions.updateApplicationStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: "REJECTED", adminReviewNotes: undefined })
    );
  });

  /** Review round 11 of #334: one applicant's private link and instructions went to the next. */
  it("opens the next application with nothing entered for the last one", async () => {
    render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();
    const viewButtons = () => screen.getAllByRole("button", { name: /View/i });
    await user.click(viewButtons()[0]);
    await user.click(screen.getByRole("checkbox", { name: /status update email/i }));
    await user.click(screen.getByRole("button", { name: /Schedule Meet & Greet/i }));
    const link = screen.getByLabelText(/Sanctuary Address or Video Link/i);
    const shelter = (link as HTMLInputElement).value;
    await user.clear(link);
    await user.type(link, "https://meet.example.test/sarah");
    await user.type(screen.getByLabelText(/Coordinator Instructions/i), "About the complaint.");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(viewButtons()[1]);
    expect(screen.getByRole("checkbox", { name: /status update email/i })).toBeChecked();
    await user.click(screen.getByRole("button", { name: /Schedule Meet & Greet/i }));
    expect(screen.getByLabelText(/Sanctuary Address or Video Link/i)).toHaveValue(shelter);
    expect(screen.getByLabelText(/Coordinator Instructions/i)).toHaveValue("");
  });

  /**
   * Review rounds 11 and 12 of #334: closed mid-request, the dialog's answer landed in whichever
   * application was opened next, or nowhere, so a refused decision looked saved.
   */
  it("stays open until the server answers, and shows a refusal", async () => {
    let answer: (value: { success: false; error: string }) => void = () => undefined;
    actions.updateApplicationStatus.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(boardOf([APPLICATION]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(within(dialog).getByRole("button", { name: /^Cancel$/i })).toBeDisabled();
    await user.keyboard("{Escape}");
    await act(async () => answer({ success: false, error: "Refused by the server." }));

    expect(within(screen.getByRole("dialog")).getByText("Refused by the server.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  const list = () => screen.getByRole("heading", { name: "Applications list" });

  /** Review pass 1 of #463: the focus landed on the delete button of whoever moved up. */
  it("gives the focus to the board, not to another applicant, when the row is deleted", async () => {
    actions.deleteApplication.mockReset().mockResolvedValue({ success: true });
    const view = render(boardOf([APPLICATION, SIBLING]));
    await remove(setupUser(), "Sarah Tan");
    view.rerender(boardOf([SIBLING]));

    await waitFor(() => expect(list()).toHaveFocus());
  });

  it("gives the focus to the board when a save takes the row off the shown page", async () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      ...APPLICATION,
      id: `app-many-${index}`,
      applicantName: `Person ${index + 1}`,
    }));
    render(boardOf(many));
    const user = setupUser();
    await user.click(screen.getByRole("button", { name: /Next/ }));
    await decide(user, "Person 9", "Under Review");
    await dialogClosed();

    await waitFor(() => expect(list()).toHaveFocus());
  });

  it("does not close a dialog opened after the one that was saved", async () => {
    render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();
    const viewButtons = () => screen.getAllByRole("button", { name: /View/i });
    await user.click(viewButtons()[0]);
    await user.click(screen.getByRole("button", { name: /Save Decision/i }));
    await screen.findByText(/saved successfully/i);
    // Closed by hand before the timer that would close it, and the same one opened again.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(viewButtons()[0]);

    await act(async () => new Promise((resolve) => setTimeout(resolve, 700)));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("stays open after a home visit, keeping what is unsaved on the other tabs", async () => {
    actions.recordApplicationHomeVisit.mockReset().mockResolvedValue({ success: true });
    render(boardOf([APPLICATION]));
    const user = setupUser();
    const dialog = await openDetail();
    const tab = (name: RegExp) => user.click(within(dialog).getByRole("button", { name }));
    await tab(/Schedule Meet & Greet/i);
    await user.type(within(dialog).getByLabelText(/Coordinator Instructions/i), "Bring the dog.");
    await tab(/^Home Visit$/i);
    await tab(/Record Home Visit/i);
    await within(dialog).findByText(/Home visit recorded/);

    // Past the 800 ms after which a scheduled meeting closes the dialog.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await tab(/Schedule Meet & Greet/i);
    expect(within(dialog).getByLabelText(/Coordinator Instructions/i)).toHaveValue("Bring the dog.");
  });

  /** #362: scheduling closes the dialog, and notes typed on the other tab went with it, unsaid. */
  it("warns before a meeting is scheduled that notes typed and not saved will be lost", async () => {
    render(boardOf([{ ...APPLICATION, adminReviewNotes: "Called." }]));
    const user = setupUser();
    const dialog = await openDetail();
    const tab = (name: RegExp) => user.click(within(dialog).getByRole("button", { name }));
    const warning = () => within(dialog).queryByText(/not saved, and scheduling will discard/i);

    await tab(/Schedule Meet & Greet/i);
    expect(warning()).toBeNull();

    await tab(/Review & Decision/i);
    await user.type(within(dialog).getByLabelText(/Internal Review Notes/i), " Landlord agreed.");
    await tab(/Schedule Meet & Greet/i);
    expect(warning()).toBeInTheDocument();
    expect(actions.scheduleApplicationInterview).not.toHaveBeenCalled();

    // Going back to save them, as it says, finds them still there; putting them back clears it.
    await tab(/Review & Decision/i);
    const notes = within(dialog).getByLabelText(/Internal Review Notes/i);
    expect(notes).toHaveValue("Called. Landlord agreed.");
    await user.clear(notes);
    await user.type(notes, "Called.");
    await tab(/Schedule Meet & Greet/i);
    expect(warning()).toBeNull();
  });

  /** Review round 1 of #385: the refreshed row gained the meeting line, so the notes looked unsaved. */
  it("does not warn about unsaved notes once the meeting is scheduled", async () => {
    actions.scheduleApplicationInterview.mockResolvedValue({ success: true, status: "UNDER_REVIEW" });
    const view = render(boardOf([{ ...APPLICATION, adminReviewNotes: "Called." }]));
    const user = setupUser();
    const dialog = await openDetail();
    const notes = within(dialog).getByLabelText(/Internal Review Notes/i);
    await user.clear(notes);
    await user.type(notes, "Called.");
    await user.click(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i }));
    await user.click(within(dialog).getByRole("button", { name: /Confirm Meet & Greet/i }));
    await within(dialog).findByText(/Meet & Greet scheduled/);
    view.rerender(boardOf([{ ...APPLICATION, adminReviewNotes: "Called.\n\n[Meet & Greet Scheduled: ..." }]));

    expect(within(dialog).queryByText(/scheduling will discard/i)).toBeNull();
  });

  /** #388: the same loss, of a status picked or a message typed. */
  it("names each thing entered and not saved, before a meeting is scheduled", async () => {
    render(boardOf([APPLICATION]));
    const user = setupUser();
    const dialog = await openDetail();
    const tab = (name: RegExp) => user.click(within(dialog).getByRole("button", { name }));
    const warning = () => within(dialog).queryByText(/scheduling will discard/i);

    await user.click(within(dialog).getByRole("button", { name: "Reject" }));
    await tab(/Schedule Meet & Greet/i);
    expect(warning()).toHaveTextContent(/discard the status\./);

    await tab(/Review & Decision/i);
    await user.type(within(dialog).getByLabelText(/Message to the applicant/i), "Sorry.");
    await tab(/Schedule Meet & Greet/i);
    expect(warning()).toHaveTextContent(/discard the status and the message to the applicant\./);
    // It warns and does not block.
    expect(within(dialog).getByRole("button", { name: /Confirm Meet & Greet/i })).toBeEnabled();
  });

  it("takes no input or second request from a save until the dialog closes", async () => {
    let answer: (value: { success: true }) => void = () => undefined;
    actions.updateApplicationStatus.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(boardOf([APPLICATION]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    const controls = () => [
      within(dialog).getByLabelText(/Internal Review Notes/i),
      within(dialog).getByRole("button", { name: /^Home Visit$/i }),
    ];
    for (const control of controls()) expect(control).toBeDisabled();
    await act(async () => answer({ success: true }));
    expect(within(dialog).getByText(/saved successfully/i)).toBeInTheDocument();
    for (const control of controls()) expect(control).toBeDisabled();
  });

  /** Review round 15 of #334: a save made meanwhile sent the row's old status, undoing the change. */
  it("takes no decision on an application until its own last change has settled", async () => {
    // React ends the changes in flight together, so the delete keeps the answered save unsettled.
    const answerDelete = holdDelete();
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: false, error: "Refused by the server." });
    const view = render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();
    await remove(user, "Ahmad Razak");
    await decide(user, "Sarah Tan", "Under Review");
    await within(screen.getByRole("dialog")).findByText("Refused by the server.");
    const save = () => within(screen.getByRole("dialog")).getByRole("button", { name: /Save Decision/i });
    expect(save()).toBeDisabled();

    view.rerender(boardOf([{ ...APPLICATION, status: "UNDER_REVIEW" }]));
    await answerDelete({ success: true });

    await waitFor(() => expect(save()).toBeEnabled());
    const pill = within(screen.getByRole("dialog")).getByRole("button", { name: /^Under Review$/i });
    expect(pill).toHaveAttribute("aria-pressed", "true");
  });

  it("does not offer a refused status as the open application's own", async () => {
    // Answered only at the end, which keeps the refused change on the board (React ends both together).
    const answerDelete = holdDelete();
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: false, error: "Refused by the server." });
    render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();
    await remove(user, "Ahmad Razak");
    await decide(user, "Sarah Tan", "Reject");
    await leaveDialog(user);
    expect(row("Sarah Tan")).toHaveTextContent("Rejected");

    await user.click(reviewButton("Sarah Tan"));

    const pill = within(screen.getByRole("dialog")).getByRole("button", { name: /^Submitted$/i });
    expect(pill).toHaveAttribute("aria-pressed", "true");

    // Left unanswered, it would keep every later change in this file from settling.
    await answerDelete({ success: true });
  });

  it("keeps the status and notes the reviewer entered when the server's copy changes", async () => {
    const view = render(boardOf([APPLICATION]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /^Approve/i }));
    await user.type(within(dialog).getByLabelText(/Internal Review Notes/i), "Home check passed.");

    view.rerender(boardOf([{ ...APPLICATION, status: "UNDER_REVIEW", adminReviewNotes: "Called." }]));
    await user.click(screen.getByRole("button", { name: /Save Decision/i }));

    expect(actions.updateApplicationStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: "APPROVED", adminReviewNotes: "Home check passed." })
    );
  });
});

/**
 * A save carries what the reviewer saw when they began (#364). The list moves under an open dialog,
 * after this browser's own actions too, and a save that carried the newest list would replace a
 * colleague's note the reviewer never read.
 */
describe("a save from a dialog the list has moved under", () => {
  const SEEN = { ...APPLICATION, status: "UNDER_REVIEW" as const, adminReviewNotes: "First note." };
  const NEWER = { ...SEEN, adminReviewNotes: "First note. Colleague's note." };
  const boardOf = (applications: AdoptionApplicationRecord[]) => (
    <ApplicationDataTable initialApplications={applications} canReview={true} canDelete={true} />
  );
  const REFUSAL = "Someone else changed this application.";
  const refused = {
    success: false,
    error: REFUSAL,
    stored: { status: "REJECTED", adminReviewNotes: "Closed by a colleague." },
  };
  const saveButton = () => screen.getByRole("button", { name: /Save Decision/i });
  const notesBox = () => screen.getByLabelText(/Internal Review Notes/i);
  const sent = (call = 0) => actions.updateApplicationStatus.mock.calls[call][0];

  beforeEach(() => {
    actions.updateApplicationStatus.mockReset().mockResolvedValue({ success: true });
    actions.scheduleApplicationInterview.mockReset().mockResolvedValue({ success: true, status: "UNDER_REVIEW" });
    actions.recordApplicationHomeVisit.mockReset().mockResolvedValue({ success: true });
    actions.deleteApplication.mockReset();
  });

  it("sends the notes seen when typing began, though recording a visit refreshed the list", async () => {
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.type(notesBox(), " Landlord agreed.");
    await user.click(within(dialog).getByRole("button", { name: /^Home Visit$/i }));
    await user.click(within(dialog).getByRole("button", { name: /Record Home Visit/i }));
    await within(dialog).findByText("Home visit recorded.");
    view.rerender(boardOf([NEWER]));

    await user.click(within(dialog).getByRole("button", { name: /Review & Decision/i }));
    expect(notesBox()).toHaveValue("First note. Landlord agreed.");
    await user.click(saveButton());

    expect(sent()).toMatchObject({
      adminReviewNotes: "First note. Landlord agreed.",
      seen: { status: "UNDER_REVIEW", adminReviewNotes: "First note." },
    });
  });

  it.each([
    ["a status", (user: ReturnType<typeof setupUser>) => user.click(screen.getByRole("button", { name: "Reject" }))],
    ["a message", (user: ReturnType<typeof setupUser>) => user.type(screen.getByLabelText(/Message to the applicant/i), "Hello")],
  ] as const)("holds what was seen from the first entry of %s", async (_label, enter) => {
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    await openDetail();
    await enter(user);
    view.rerender(boardOf([NEWER]));
    await user.click(saveButton());

    expect(sent().seen).toEqual({ status: "UNDER_REVIEW", adminReviewNotes: "First note." });
  });

  it("follows the list until something is entered", async () => {
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    await openDetail();
    view.rerender(boardOf([NEWER]));
    await user.click(saveButton());

    expect(sent().seen).toEqual({ status: "UNDER_REVIEW", adminReviewNotes: NEWER.adminReviewNotes });
  });

  /** Review pass 3 of #463: text typed and undone counted as a change once the list had moved. */
  it("sends no notes when they were typed and put back", async () => {
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    await openDetail();
    await user.type(notesBox(), "!{Backspace}");
    view.rerender(boardOf([NEWER]));
    await user.click(saveButton());

    expect(sent().adminReviewNotes).toBeUndefined();
  });

  it("keeps what was typed after a refusal, shows what is stored, and saves again over that", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce(refused);
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.type(notesBox(), " Landlord agreed.");
    await user.type(screen.getByLabelText(/Message to the applicant/i), "See you soon.");
    await user.click(saveButton());

    expect(await within(dialog).findByText(REFUSAL)).toBeInTheDocument();
    view.rerender(boardOf([{ ...SEEN, ...refused.stored } as AdoptionApplicationRecord]));
    const stored = within(dialog).getByRole("region", { name: /What is stored now/i });
    expect(stored).toHaveTextContent("Rejected");
    expect(stored).toHaveTextContent("Closed by a colleague.");
    expect(notesBox()).toHaveValue("First note. Landlord agreed.");
    expect(screen.getByLabelText(/Message to the applicant/i)).toHaveValue("See you soon.");
    // The reviewer chose no status, so the one shown is the stored one, not one that would undo it.
    expect(within(dialog).getByRole("button", { name: /^Rejected$|^Reject$/ })).toHaveAttribute("aria-pressed", "true");

    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    expect(sent(1)).toMatchObject({
      status: "REJECTED",
      adminReviewNotes: "First note. Landlord agreed.",
      seen: refused.stored,
    });
  });

  /** Review pass 1 of #517: put back, they became a change once the refusal moved what was seen. */
  it("follows the stored values after a refusal where an entry was put back", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce(refused);
    render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.type(notesBox(), "!{Backspace}");
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));
    await user.click(within(dialog).getByRole("button", { name: "Under Review" }));
    await user.type(screen.getByLabelText(/Message to the applicant/i), "Hello");
    await user.click(saveButton());
    await within(dialog).findByText(REFUSAL);

    expect(notesBox()).toHaveValue(refused.stored.adminReviewNotes);
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    expect(sent(1)).toMatchObject({ status: "REJECTED", seen: refused.stored });
    expect(sent(1).adminReviewNotes).toBeUndefined();
  });

  it("begins again from the list when the dialog is reopened", async () => {
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    await openDetail();
    await user.type(notesBox(), " Landlord agreed.");
    await user.keyboard("{Escape}");
    await dialogClosed();
    view.rerender(boardOf([NEWER]));
    await openDetail();
    await user.click(saveButton());

    expect(sent().seen).toEqual({ status: "UNDER_REVIEW", adminReviewNotes: NEWER.adminReviewNotes });
  });

  it("closes when the row is gone, though the list still shows it", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: false, error: "Application not found", gone: true });
    render(boardOf([SEEN]));
    const user = setupUser();
    await openDetail();
    await user.click(saveButton());

    expect(await screen.findByText(/someone else has deleted it/i)).toBeInTheDocument();
    await dialogClosed();
  });

  it("schedules with the status that was seen, and shows a refusal the same way", async () => {
    actions.scheduleApplicationInterview.mockResolvedValueOnce(refused);
    render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i }));
    await user.type(within(dialog).getByLabelText(/Coordinator Instructions/i), "Bring the dog.");
    await user.click(within(dialog).getByRole("button", { name: /Confirm Meet & Greet/i }));

    expect(await within(dialog).findByRole("region", { name: /What is stored now/i })).toHaveTextContent("Rejected");
    expect(actions.scheduleApplicationInterview.mock.calls[0][0].seen).toEqual({ status: "UNDER_REVIEW" });
    expect(within(dialog).getByLabelText(/Coordinator Instructions/i)).toHaveValue("Bring the dog.");
  });

  /** Review pass 2 of #517: that tab shows no status, so a colleague's rejection passed as seen. */
  it("holds the status from when the Schedule tab was opened, though nothing is typed there", async () => {
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i }));
    view.rerender(boardOf([{ ...SEEN, status: "REJECTED" }]));
    await user.click(within(dialog).getByRole("button", { name: /Confirm Meet & Greet/i }));

    expect(actions.scheduleApplicationInterview.mock.calls[0][0].seen).toEqual({ status: "UNDER_REVIEW" });
  });

  const GONE = { success: false, error: "Application not found", gone: true };

  it.each([
    ["saved", actions.updateApplicationStatus, /Review & Decision/i, /Save Decision/i],
    ["scheduled", actions.scheduleApplicationInterview, /Schedule Meet & Greet/i, /Confirm Meet & Greet/i],
    ["visited", actions.recordApplicationHomeVisit, /^Home Visit$/i, /Record Home Visit/i],
  ] as const)("tells the board when the row was deleted while it was being %s", async (_label, action, tab, submit) => {
    let answer: (value: typeof GONE) => void = () => undefined;
    action.mockReset().mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const view = render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: tab }));
    await user.click(within(dialog).getByRole("button", { name: submit }));
    // The refusal brings the list with it, and the row is no longer in it.
    view.rerender(boardOf([]));
    await act(async () => answer(GONE));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Sarah Tan.*Barnaby.*deleted.*nothing was saved/i);
    await dialogClosed();
  });

  /** #445: the browser's own "Failed to fetch" said nothing of a change that may have been saved. */
  it.each([
    ["a decision", actions.updateApplicationStatus, /Review & Decision/i, /Save Decision/i, /status and review notes/],
    ["a meeting", actions.scheduleApplicationInterview, /Schedule Meet & Greet/i, /Confirm Meet & Greet/i, /status and review notes/],
    ["a home visit", actions.recordApplicationHomeVisit, /^Home Visit$/i, /Record Home Visit/i, /Home Visit tab/],
  ] as const)("says %s may have been saved when its answer is lost", async (_label, action, tab, submit, check) => {
    const silenced = vi.spyOn(console, "warn").mockImplementation(() => {});
    action.mockReset().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(boardOf([SEEN]));
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: tab }));
    await user.click(within(dialog).getByRole("button", { name: submit }));

    const alert = await within(dialog).findByRole("alert");
    silenced.mockRestore();
    expect(alert).toHaveTextContent(/connection was lost before the server answered.*may have been (saved|recorded)/i);
    expect(alert).toHaveTextContent(check);
    expect(alert).not.toHaveTextContent(/Failed to fetch/);
  });

  it("says a deletion may have happened when its answer is lost", async () => {
    actions.deleteApplication.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(boardOf([SEEN]));
    const user = setupUser();
    await user.click(deleteButton()!);
    await user.click(screen.getByRole("button", { name: /Yes, Remove Record/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/connection was lost.*may have been deleted/i);
  });
});

/**
 * A coordinator records the home visit from the dialog (#58). The action that writes it,
 * `recordApplicationHomeVisit`, had no caller, so the tracking portal's fourth step could not
 * light for a real application.
 */
describe("recording a home visit", () => {
  beforeEach(() => {
    actions.recordApplicationHomeVisit.mockReset();
    actions.updateApplicationStatus.mockReset();
  });

  /** Only the clock is faked: the form's own timers and promises run as they are. */
  const itIs = (iso: string) => vi.useFakeTimers({ now: new Date(iso), toFake: ["Date"] });
  afterEach(() => void vi.useRealTimers());

  const visitForm = async (application = APPLICATION) => {
    render(<ApplicationDataTable initialApplications={[application]} canReview={true} canDelete={false} />);
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /^Home Visit$/i }));
    return {
      dialog,
      user,
      date: within(dialog).getByLabelText(/Visit Date/i),
      time: within(dialog).getByLabelText(/Visit Time/i),
      submit: () => user.click(within(dialog).getByRole("button", { name: /Record Home Visit/i })),
    };
  };

  it.each([
    ["at ten once ten has passed", "2026-12-24T06:00:00.000Z", "2026-12-24", "10:00"],
    // 07:30 on the 25th in Malaysia, the 24th in UTC. Ten was still to come, and the form offered it.
    ["now, before ten", "2026-12-24T23:30:00.000Z", "2026-12-25", "07:30"],
  ])("offers today %s", async (_label, now, day, clock) => {
    itIs(now);
    const { date, time } = await visitForm();
    expect(date).toHaveValue(day);
    expect(time).toHaveValue(clock);
  });

  it("does not offer a visit on record that is still to come", async () => {
    itIs("2026-12-24T06:00:00.000Z");
    const { date } = await visitForm({ ...APPLICATION, homeVisitAt: "2999-02-08T10:30:00.000Z" });
    expect(date).toHaveValue("2026-12-24");
  });

  it("refuses a visit that has not happened, without asking the server", async () => {
    itIs("2026-12-24T06:00:00.000Z");
    const { dialog, user, date, submit } = await visitForm();
    await user.clear(date);
    await user.type(date, "2026-12-25");
    await submit();

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/once it has taken place/i);
    expect(actions.recordApplicationHomeVisit).not.toHaveBeenCalled();
  });

  async function recordVisit() {
    board(true, false);
    const user = setupUser();
    const dialog = await openDetail();
    await user.click(within(dialog).getByRole("button", { name: /^Home Visit$/i }));
    const date = within(dialog).getByLabelText(/Visit Date/i);
    await user.clear(date);
    await user.type(date, "2026-12-14");
    const time = within(dialog).getByLabelText(/Visit Time/i);
    await user.clear(time);
    await user.type(time, "15:30");
    await user.click(within(dialog).getByRole("button", { name: /Record Home Visit/i }));
    return dialog;
  }

  it("sends the date and time to the action and says it is recorded", async () => {
    actions.recordApplicationHomeVisit.mockResolvedValue({ success: true });

    const dialog = await recordVisit();

    // No claim about the applicant's page: a rejected application's shows no home visit.
    expect(await within(dialog).findByText("Home visit recorded.")).toBeInTheDocument();
    expect(actions.recordApplicationHomeVisit).toHaveBeenCalledWith({
      applicationId: APPLICATION.id,
      homeVisitDate: "2026-12-14",
      homeVisitTime: "15:30",
    });
    expect(actions.updateApplicationStatus).not.toHaveBeenCalled();
  });

  it("keeps the dialog open with the server's error when the visit is refused", async () => {
    actions.recordApplicationHomeVisit.mockResolvedValue({ success: false, error: "Failed to record the home visit." });

    const dialog = await recordVisit();

    expect(await within(dialog).findByText("Failed to record the home visit.")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Home visit recorded/)).toBeNull();
  });
});
