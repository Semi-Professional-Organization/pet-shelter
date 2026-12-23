import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { screen, waitFor, within } from "@testing-library/react";
import { LanguageProvider } from "@/components/providers/LanguageProvider";
import type { VolunteerApplicationInput } from "@/lib/validations/volunteer";
import type { Language } from "@/lib/i18n/translations";
import { renderWithLanguage, setupUser } from "./support/render";

const submit = vi.hoisted(() => vi.fn());
vi.mock("@/actions/volunteers", () => ({ submitVolunteerApplicationAction: submit }));

import { VolunteerForm } from "@/components/features/get-involved/VolunteerForm";

/**
 * The volunteer form on /get-involved (#264). The real schema and form library run; only the server
 * action is doubled.
 */
const send = () => screen.getByRole("button", { name: /^(Send|Hantar)$/ });
const box = (name: string | RegExp) => screen.getByRole("checkbox", { name });
const consent = () => box(/The shelter may keep these details/);

function open(language: Language = "en") {
  const view = renderWithLanguage(<VolunteerForm />, { language });
  return { user: setupUser(), form: view.container.querySelector("form")! };
}

async function fillIn(user: ReturnType<typeof setupUser>) {
  await user.type(screen.getByLabelText("Full name"), "Aisyah Rahman");
  await user.type(screen.getByLabelText("Phone number"), "012-345 6789");
  await user.type(screen.getByLabelText("Email"), "aisyah@example.test");
  await user.click(box("Regular sessions"));
  await user.click(box("Saturday"));
  await user.type(screen.getByLabelText("Note (optional)"), "Mornings");
  await user.click(consent());
}

beforeEach(() => {
  submit.mockReset().mockResolvedValue({ success: true });
});

describe("the volunteer form", () => {
  it("starts with nothing ticked and never puts the details in the web address", () => {
    const { form } = open();

    for (const checkbox of screen.getAllByRole("checkbox")) expect(checkbox).not.toBeChecked();
    // A form with no method puts its fields in the address when a browser sends it without the script.
    expect(form).toHaveAttribute("method", "post");
  });

  it("holds Send back until the page's script has loaded", () => {
    const served = document.createElement("div");
    served.innerHTML = renderToString(
      <LanguageProvider>
        <VolunteerForm />
      </LanguageProvider>
    );
    expect(within(served).getByRole("button", { name: "Send" })).toBeDisabled();

    open();
    expect(send()).toBeEnabled();
  });

  it("sends what was typed and says it arrived", async () => {
    const { user } = open();
    await fillIn(user);
    await user.click(send());

    const sent = await screen.findByText(/We have your application/);
    expect(submit).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledWith({
      name: "Aisyah Rahman",
      phone: "012-345 6789",
      email: "aisyah@example.test",
      helpTypes: ["shifts"],
      availableDays: ["sat"],
      notes: "Mornings",
      consent: true,
    } satisfies VolunteerApplicationInput);
    expect(sent).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
  });

  it("gives each empty field its own sentence and moves to the first one", async () => {
    const { user } = open();
    await user.click(send());

    const name = screen.getByLabelText("Full name");
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription("Please enter your full name, up to 100 characters.");
    expect(screen.getByLabelText("Phone number")).toHaveAccessibleDescription(
      "Please enter one phone number, such as 012-345 6789."
    );
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription(
      "Please enter an email address, such as name@example.com."
    );
    expect(screen.getByRole("group", { name: "How would you like to help?" })).toHaveAccessibleDescription(
      /Please choose at least one way to help\./
    );
    expect(consent()).toHaveAccessibleDescription(/Please tick this box/);
    // Days are not needed until regular sessions are chosen.
    expect(screen.queryByText("Please choose at least one day.")).not.toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  it("asks for a day and for consent in one go", async () => {
    const { user } = open();
    await fillIn(user);
    await user.click(box("Saturday"));
    await user.click(consent());
    await user.click(send());

    expect(await screen.findByText("Please choose at least one day.")).toBeInTheDocument();
    expect(screen.getByText(/Please tick this box/)).toBeInTheDocument();

    // Changing to project days alone withdraws the question about days.
    await user.click(box("Regular sessions"));
    await user.click(box(/Occasional project days/));
    await waitFor(() => expect(screen.queryByText("Please choose at least one day.")).not.toBeInTheDocument());
  });

  it("refuses a note that is too long without cutting it", async () => {
    const { user } = open();
    await fillIn(user);
    const note = screen.getByLabelText("Note (optional)");
    await user.clear(note);
    await user.click(note);
    await user.paste("a".repeat(501));
    await user.click(send());

    expect(await screen.findByText("Please keep your note to 500 characters or fewer.")).toBeInTheDocument();
    expect(note).toHaveValue("a".repeat(501));
    expect(submit).not.toHaveBeenCalled();
  });

  it.each([
    ["the server refuses it", () => submit.mockResolvedValue({ success: false, error: "Server words" })],
    ["the connection is lost", () => submit.mockRejectedValue(new Error("fetch failed"))],
  ])("keeps everything typed when %s", async (_label, arrange) => {
    arrange();
    const { user } = open();
    await fillIn(user);
    await user.click(send());

    const failure = await screen.findByText(/We could not confirm that your application was saved/);
    expect(failure).toHaveFocus();
    expect(screen.queryByText("Server words")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toHaveValue("Aisyah Rahman");
    expect(box("Saturday")).toBeChecked();
    expect(consent()).toBeChecked();

    submit.mockResolvedValue({ success: true });
    await user.click(send());
    expect(await screen.findByText(/We have your application/)).toBeInTheDocument();
  });

  it("sends once however often Send is pressed, and says that it is sending", async () => {
    let answer!: (result: { success: true }) => void;
    submit.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { user, form } = open();
    await fillIn(user);
    await user.dblClick(send());
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(screen.getByRole("status")).toHaveTextContent("Submitting...");
    await user.click(within(form).getByRole("button"));

    expect(submit).toHaveBeenCalledOnce();
    answer({ success: true });
    expect(await screen.findByText(/We have your application/)).toBeInTheDocument();
  });

  it("speaks Malay, mistakes included", async () => {
    const { user } = open("ms");
    await user.click(send());

    expect(await screen.findByText("Sila masukkan nama penuh anda, tidak melebihi 100 aksara.")).toBeInTheDocument();
    expect(screen.getByText(/Bawah 18 tahun\?/)).toBeInTheDocument();
    expect(screen.queryByText(/Please/)).not.toBeInTheDocument();
  });
});
