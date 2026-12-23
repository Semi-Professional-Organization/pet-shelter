import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import petsFixture from "@/data/pets.json";

vi.mock("@/actions/pets", () => ({ getPublicPets: vi.fn() }));

import { getPublicPets } from "@/actions/pets";
import { PetMatchQuiz } from "@/components/features/pets/PetMatchQuiz";
import { Navbar } from "@/components/layout/Navbar";
import { translations } from "@/lib/i18n/translations";
import { makePet, renderWithLanguage, setupUser } from "./support/render";

/**
 * The quiz ranks the animals the shelter publishes (#307). It used to rank the ten in the bundled
 * `src/data/pets.json` for every visitor, two of which the live site does not publish.
 */
const published = [
  makePet({ id: "db-1", name: "Published One" }),
  makePet({ id: "db-2", name: "Published Two" }),
];

const bundledNames = petsFixture.map((pet) => pet.name);

async function finishQuiz(user: ReturnType<typeof setupUser>) {
  for (let step = 1; step < 4; step += 1) {
    await user.click(screen.getByRole("button", { name: /next step/i }));
  }
  await user.click(screen.getByRole("button", { name: /calculate best matches/i }));
}

/** The names on the match cards. */
const ranked = () =>
  within(screen.getByRole("dialog"))
    .queryAllByRole("heading", { level: 4 })
    .map((heading) => heading.textContent)
    .sort();

beforeEach(() => {
  vi.mocked(getPublicPets).mockReset();
});

describe("the animals the match quiz ranks", () => {
  it("are the ones it is given, without asking the server again", async () => {
    const user = setupUser();
    renderWithLanguage(<PetMatchQuiz open onOpenChange={vi.fn()} pets={published} />);

    await finishQuiz(user);

    expect(ranked()).toEqual(["Published One", "Published Two"]);
    expect(getPublicPets).not.toHaveBeenCalled();
  });

  it("leave out adopted ones, which no visitor can apply for, and keep those in rehabilitation", async () => {
    const user = setupUser();
    const pets = [
      ...published,
      makePet({ id: "db-3", name: "Gone Home", status: "Adopted" }),
      makePet({ id: "db-4", name: "On The Mend", status: "In Rehabilitation" }),
    ];
    renderWithLanguage(<PetMatchQuiz open onOpenChange={vi.fn()} pets={pets} />);

    await finishQuiz(user);

    expect(ranked()).toEqual(["On The Mend", "Published One", "Published Two"]);
  });

  it.each([
    ["the shelter publishes none", []],
    ["every published one is adopted", [makePet({ id: "db-3", name: "Gone Home", status: "Adopted" })]],
  ])("are said to be none when %s", async (_, pets) => {
    const user = setupUser();
    renderWithLanguage(<PetMatchQuiz open onOpenChange={vi.fn()} pets={pets} />);

    await finishQuiz(user);

    expect(screen.getByRole("status")).toHaveTextContent(/no animals to match/i);
    expect(ranked()).toEqual([]);
  });

  it("are loaded from the server when the menu opens it, and not before", async () => {
    vi.mocked(getPublicPets).mockResolvedValue(published);
    const user = setupUser();
    renderWithLanguage(<Navbar />);
    expect(getPublicPets).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: translations.en.nav.matchQuiz }));
    await finishQuiz(user);

    expect(getPublicPets).toHaveBeenCalledTimes(1);
    expect(ranked()).toEqual(["Published One", "Published Two"]);
  });

  it("are not replaced by the bundled ones when they cannot be loaded, and the quiz says so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getPublicPets).mockRejectedValue(new Error("offline"));
    const user = setupUser();
    renderWithLanguage(<PetMatchQuiz open onOpenChange={vi.fn()} />);

    await finishQuiz(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load our animals/i);
    expect(ranked()).toEqual([]);
    for (const name of bundledNames) expect(screen.queryByText(name)).not.toBeInTheDocument();
  });

  it("are not an earlier opening's when a later load fails, and a retry does not start as failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getPublicPets)
      .mockResolvedValueOnce(published)
      .mockRejectedValueOnce(new Error("offline"))
      .mockReturnValueOnce(new Promise(() => {}));
    const user = setupUser();
    const quiz = (open: boolean) => <PetMatchQuiz open={open} onOpenChange={vi.fn()} />;
    const view = renderWithLanguage(quiz(true));
    await finishQuiz(user);
    expect(ranked()).toHaveLength(2);

    view.rerender(quiz(false));
    view.rerender(quiz(true));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(ranked()).toEqual([]);

    view.rerender(quiz(false));
    view.rerender(quiz(true));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("are waited for: a visitor quicker than the server is told, then shown the matches", async () => {
    let answer!: (pets: typeof published) => void;
    vi.mocked(getPublicPets).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = setupUser();
    renderWithLanguage(<PetMatchQuiz open onOpenChange={vi.fn()} />);

    await finishQuiz(user);
    expect(screen.getByRole("status")).toHaveTextContent(/loading our animals/i);

    answer(published);
    expect(await screen.findByRole("heading", { level: 4, name: "Published One" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
