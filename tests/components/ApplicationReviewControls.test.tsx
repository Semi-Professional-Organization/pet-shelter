import { describe, it, expect, vi, beforeEach } from "vitest";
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
 * the status select and "Save Decision" applied on screen and were then rolled back with a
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

const statusSelect = () => screen.queryByRole("combobox", { name: /Change status for application/i });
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

    expect(statusSelect()).toBeNull();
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

    expect(statusSelect()).not.toBeNull();
    expect(deleteButton()).toBeNull();

    const dialog = await openDetail();
    expect(within(dialog).getByRole("button", { name: /Save Decision/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Schedule Meet & Greet/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Home Visit$/i })).toBeInTheDocument();
  });

  it("offers a Super Admin every control", () => {
    board(true, true);

    expect(statusSelect()).not.toBeNull();
    expect(deleteButton()).not.toBeNull();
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

    await setupUser().selectOptions(statusSelect()!, "UNDER_REVIEW");

    expect(actions.updateApplicationStatus).toHaveBeenCalledWith({ id: APPLICATION.id, status: "UNDER_REVIEW" });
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

  // The board behind an open dialog is hidden from the accessibility tree.
  const rowStatus = () =>
    screen.getByRole("combobox", { name: /Change status for application/i, hidden: true });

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
    expect(rowStatus()).toHaveValue("SUBMITTED");
    // Still there once the row has reverted: the dialog does not reset under the reported error.
    expect(within(dialog).getByText(refusal)).toBeInTheDocument();
  });

  /** #369: the decision was saved and the dialog closed on it, though no email could be sent. */
  const NOT_EMAILED = "The decision was saved, but the applicant was not emailed.";

  it("stays open and says so when a decision was saved but its email was skipped", async () => {
    actions.updateApplicationStatus.mockResolvedValue({ success: true, warning: NOT_EMAILED });
    board(true, false);

    const user = setupUser();
    const dialog = await openDetail();
    await user.type(within(dialog).getByLabelText(/Message to the applicant/i), "See you on Saturday");
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(NOT_EMAILED);
    expect(within(dialog).queryByText(/saved successfully/i)).toBeNull();
    // Past the 600 ms after which a saved decision closes the dialog.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 700)));
    expect(within(screen.getByRole("dialog")).getByText(NOT_EMAILED)).toBeInTheDocument();
    // Ready to be saved again, which sends the email, with the message still there to go in it.
    expect(within(dialog).getByRole("button", { name: /Save Decision/i })).toBeEnabled();
    expect(within(dialog).getByLabelText(/Message to the applicant/i)).toHaveValue("See you on Saturday");
  });

  /** Review round 2 of #376: a save that emails nobody took the warning down. */
  it("keeps the board's warning through a save that asked for no email", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: true, warning: NOT_EMAILED });
    board(true, false);
    const user = setupUser();
    await user.selectOptions(statusSelect()!, "UNDER_REVIEW");
    expect(await screen.findByRole("alert")).toHaveTextContent(`Sarah Tan: ${NOT_EMAILED}`);

    const dialog = await openDetail();
    await user.click(within(dialog).getByLabelText(/Dispatch automated status update email/i));
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(await within(dialog).findByText(/saved successfully/i)).toBeInTheDocument();
    expect(screen.getByText(`Sarah Tan: ${NOT_EMAILED}`)).toBeInTheDocument();
  });

  /** #361: the status is already stored by then, so only the board knows the email is still owed. */
  it("asks for the skipped email when the decision is saved again, and once sent stops asking", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: true, warning: NOT_EMAILED });
    board(true, false);
    const user = setupUser();
    const dialog = await openDetail();
    const save = () => user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));
    await save();
    await within(dialog).findByText(NOT_EMAILED);
    expect(actions.updateApplicationStatus.mock.calls[0][0].emailOwed).toBeFalsy();

    // Disabled until the first save's change has settled.
    await waitFor(() => expect(within(dialog).getByRole("button", { name: /Save Decision/i })).toBeEnabled());
    await save();
    expect(actions.updateApplicationStatus.mock.calls[1][0]).toMatchObject({ emailOwed: true });
    await waitFor(() => expect(screen.queryByText(`Sarah Tan: ${NOT_EMAILED}`)).toBeNull());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const reopened = await openDetail();
    await user.click(within(reopened).getByRole("button", { name: /Save Decision/i }));
    expect(actions.updateApplicationStatus.mock.calls[2][0].emailOwed).toBeFalsy();
  });

  /** Review round 1 of #385: dismissing the banner cancelled the retry it had just asked for. */
  it("still asks for the skipped email after its warning is dismissed, and says a save will send it", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: true, warning: NOT_EMAILED });
    board(true, false);
    const user = setupUser();
    await user.selectOptions(statusSelect()!, "UNDER_REVIEW");
    await user.click(await screen.findByRole("button", { name: "Dismiss the warning for Sarah Tan" }));

    const dialog = await openDetail();
    const box = within(dialog).getByLabelText(/Dispatch automated status update email/i);
    expect(box).toHaveAccessibleDescription(/last decision was not emailed.*saving will send it/i);
    await user.click(within(dialog).getByRole("button", { name: /Save Decision/i }));

    expect(actions.updateApplicationStatus.mock.calls[1][0]).toMatchObject({ emailOwed: true });
    await waitFor(() => expect(box).toHaveAccessibleDescription(/only when the status changes/i));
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

  it("keeps the board's warning, and explains itself, when a quick change emails nobody", async () => {
    actions.updateApplicationStatus
      .mockResolvedValueOnce({ success: true, warning: NOT_EMAILED })
      .mockResolvedValueOnce({ success: true, nothingToEmail: true });
    board(true, false);
    const user = setupUser();
    await user.selectOptions(statusSelect()!, "UNDER_REVIEW");
    await screen.findByText(`Sarah Tan: ${NOT_EMAILED}`);
    await user.selectOptions(statusSelect()!, "UNDER_REVIEW");

    expect(await screen.findByText(/already had that status, so no email was sent/)).toBeInTheDocument();
    expect(screen.getByText(`Sarah Tan: ${NOT_EMAILED}`)).toBeInTheDocument();
  });

  /** Review round 1 of #376: one unnamed warning, which the next change on any row erased. */
  it("names each applicant whose quick change was not emailed, until a later save reaches them", async () => {
    actions.updateApplicationStatus.mockResolvedValue({ success: true, warning: NOT_EMAILED });
    render(
      <ApplicationDataTable
        initialApplications={[APPLICATION, { ...APPLICATION, id: "app-test-2", applicantName: "Ahmad Razak" }]}
        canReview={true}
        canDelete={false}
      />
    );
    const user = setupUser();
    const change = (applicant: string) =>
      user.selectOptions(
        screen.getByRole("combobox", { name: `Change status for application from ${applicant}` }),
        "UNDER_REVIEW"
      );

    await change("Sarah Tan");
    expect(await screen.findByText(`Sarah Tan: ${NOT_EMAILED}`)).toBeInTheDocument();
    await change("Ahmad Razak");
    expect(await screen.findByText(`Ahmad Razak: ${NOT_EMAILED}`)).toBeInTheDocument();
    expect(screen.getByText(`Sarah Tan: ${NOT_EMAILED}`)).toBeInTheDocument();

    actions.updateApplicationStatus.mockResolvedValue({ success: true });
    await change("Sarah Tan");
    await waitFor(() => expect(screen.queryByText(`Sarah Tan: ${NOT_EMAILED}`)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Dismiss the warning for Ahmad Razak" }));
    expect(screen.queryByText(`Ahmad Razak: ${NOT_EMAILED}`)).toBeNull();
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
    expect(rowStatus()).toHaveValue("APPROVED");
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
  const change = (user: ReturnType<typeof setupUser>, applicant: string, status: string) =>
    user.selectOptions(
      screen.getByRole("combobox", { name: `Change status for application from ${applicant}` }),
      status
    );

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
    expect(notice).toHaveTextContent(/being emailed/);
    expect(notice).not.toHaveTextContent(/own/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Dismiss the notice about closed applications for Barnaby" }));
    expect(screen.queryByText(/closed 1 other application/)).toBeNull();
  });

  it("says when the approved applicant's own second application was closed too", async () => {
    // An email it was owed from before would now contradict the approval.
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: true, warning: "Not emailed." });
    actions.updateApplicationStatus.mockResolvedValueOnce({
      success: true,
      closed: { applicants: [], emailed: true, ownDuplicates: [AHMAD.id] },
    });
    twoRows();
    const user = setupUser();
    await change(user, "Ahmad Razak", "UNDER_REVIEW");
    await screen.findByText("Ahmad Razak: Not emailed.");
    await change(user, "Sarah Tan", "APPROVED");

    const notice = await screen.findByText(/Approving Sarah Tan closed 1 other application for Barnaby\./);
    expect(screen.queryByText("Ahmad Razak: Not emailed.")).toBeNull();
    expect(notice).toHaveTextContent(/It was Sarah Tan's own, closed without an email\.$/);
  });

  it("says how many applications a repeated name stands for", async () => {
    const both = [AHMAD.id, "app-test-3"].map((id) => ({ id, applicantName: AHMAD.applicantName }));
    actions.updateApplicationStatus.mockResolvedValueOnce({ success: true, closed: { applicants: both, emailed: true } });
    twoRows();
    await change(setupUser(), "Sarah Tan", "APPROVED");
    expect(await screen.findByText(/closed 2 other applications for Barnaby: Ahmad Razak \(2 applications\)\. /)).toBeInTheDocument();
  });

  it("says when they were not emailed, and lets a save on one send it", async () => {
    actions.updateApplicationStatus.mockResolvedValueOnce(closed(false));
    twoRows();
    const user = setupUser();
    await change(user, "Sarah Tan", "APPROVED");
    expect(await screen.findByText(/closed 1 other application/)).toHaveTextContent(/not emailed/);

    await change(user, "Ahmad Razak", "REJECTED");
    expect(actions.updateApplicationStatus.mock.calls[1][0]).toMatchObject({ id: AHMAD.id, emailOwed: true });
  });

  it("takes down an earlier warning for one it has now emailed", async () => {
    actions.updateApplicationStatus
      .mockResolvedValueOnce({ success: true, warning: "Not emailed." })
      .mockResolvedValueOnce(closed(true));
    twoRows();
    const user = setupUser();
    await change(user, "Ahmad Razak", "UNDER_REVIEW");
    await screen.findByText("Ahmad Razak: Not emailed.");
    await change(user, "Sarah Tan", "APPROVED");
    await waitFor(() => expect(screen.queryByText("Ahmad Razak: Not emailed.")).toBeNull());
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
      adminReviewNotes: "Landlord sounded hesitant",
      notifyApplicant: true,
      applicantMessage: "See you on Saturday",
    });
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

  const rowStatusFor = (applicant: string) =>
    screen.getByRole("combobox", { name: `Change status for application from ${applicant}` });

  function boardOf(applications: AdoptionApplicationRecord[]) {
    return <ApplicationDataTable initialApplications={applications} canReview={true} canDelete={false} />;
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

    await setupUser().selectOptions(rowStatusFor("Sarah Tan"), "APPROVED");
    // The server approved one and closed the other; its next render says so.
    view.rerender(
      boardOf([
        { ...APPLICATION, status: "APPROVED" },
        { ...SIBLING, status: "REJECTED" },
      ])
    );

    await waitFor(() => expect(rowStatusFor("Ahmad Razak")).toHaveValue("REJECTED"));
    expect(rowStatusFor("Sarah Tan")).toHaveValue("APPROVED");
  });

  it("undoes a refused change on its own row only, keeping a change the server accepted", async () => {
    let refuseFirst: (value: { success: false; error: string }) => void = () => undefined;
    actions.updateApplicationStatus
      .mockReturnValueOnce(new Promise((resolve) => (refuseFirst = resolve)))
      .mockResolvedValueOnce({ success: true });
    const view = render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();

    await user.selectOptions(rowStatusFor("Sarah Tan"), "UNDER_REVIEW");
    await user.selectOptions(rowStatusFor("Ahmad Razak"), "UNDER_REVIEW");
    // The second change was accepted; the server's list says so.
    view.rerender(boardOf([APPLICATION, { ...SIBLING, status: "UNDER_REVIEW" }]));
    await act(async () => refuseFirst({ success: false, error: "Refused by the server." }));

    expect(await screen.findByText("Refused by the server.")).toBeInTheDocument();
    await waitFor(() => expect(rowStatusFor("Sarah Tan")).toHaveValue("SUBMITTED"));
    expect(rowStatusFor("Ahmad Razak")).toHaveValue("UNDER_REVIEW");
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
      expect.objectContaining({ status: "REJECTED", adminReviewNotes: "Automatically closed." })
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
    const warning = () => within(dialog).queryByText(/review notes you typed are not saved/i);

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

    expect(within(dialog).queryByText(/review notes you typed are not saved/i)).toBeNull();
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
  it("takes no decision on an application while its own quick change is in flight", async () => {
    let answer: (value: { success: true }) => void = () => undefined;
    actions.updateApplicationStatus.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const view = render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();
    await user.selectOptions(rowStatusFor("Sarah Tan"), "UNDER_REVIEW");
    await user.click(screen.getAllByRole("button", { name: /View/i })[0]);
    const save = () => within(screen.getByRole("dialog")).getByRole("button", { name: /Save Decision/i });
    expect(save()).toBeDisabled();

    view.rerender(boardOf([{ ...APPLICATION, status: "UNDER_REVIEW" }, SIBLING]));
    await act(async () => answer({ success: true }));

    await waitFor(() => expect(save()).toBeEnabled());
    const pill = within(screen.getByRole("dialog")).getByRole("button", { name: /^Under Review$/i });
    expect(pill).toHaveAttribute("aria-pressed", "true");
  });

  it("does not offer a refused status as the open application's own", async () => {
    let refuseFirst: (value: { success: false; error: string }) => void = () => undefined;
    actions.updateApplicationStatus
      .mockReturnValueOnce(new Promise((resolve) => (refuseFirst = resolve)))
      .mockReturnValueOnce(new Promise(() => undefined));
    render(boardOf([APPLICATION, SIBLING]));
    const user = setupUser();
    await user.selectOptions(rowStatusFor("Sarah Tan"), "REJECTED");
    // Still pending, which keeps the refused change on the board (React ends both together).
    await user.selectOptions(rowStatusFor("Ahmad Razak"), "UNDER_REVIEW");
    await act(async () => refuseFirst({ success: false, error: "Refused by the server." }));

    await user.click(screen.getAllByRole("button", { name: /View/i })[0]);

    const pill = within(screen.getByRole("dialog")).getByRole("button", { name: /^Submitted$/i });
    expect(pill).toHaveAttribute("aria-pressed", "true");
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
 * A coordinator records the home visit from the dialog (#58). The action that writes it,
 * `recordApplicationHomeVisit`, had no caller, so the tracking portal's fourth step could not
 * light for a real application.
 */
describe("recording a home visit", () => {
  beforeEach(() => {
    actions.recordApplicationHomeVisit.mockReset();
    actions.updateApplicationStatus.mockReset();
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
