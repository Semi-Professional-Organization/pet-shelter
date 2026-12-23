import { describe, expect, it, vi } from "vitest";
import { Children, isValidElement, type ReactNode } from "react";

import PetProfilePage from "@/app/pets/[id]/page";
import { parseAdoptionFee } from "@/lib/domain/adoptionFee";

const { getPetById } = vi.hoisted(() => ({ getPetById: vi.fn() }));
vi.mock("@/actions/pets", () => ({ getPetById, getPets: vi.fn() }));
vi.mock("@/components/features/pets/PetDetailView", () => ({ PetDetailView: () => null }));
vi.mock("@/components/features/sponsors", () => ({ PetExclusiveMediaPanel: () => null }));

describe("parseAdoptionFee (#64)", () => {
  it.each<[string, string | null]>([
    ["RM 150.00", "150.00"],
    ["RM 150 (2 cats)", "150"],
    ["RM 80–120", "80"],
    ["RM 1,500.00", "1500.00"],
    // A comma before two digits is not a thousands separator, so this must not read as 15050.
    ["RM 150,50", "150"],
    ["RM 1.5k", "1.5"],
    ["RM 2k", "2"],
    ["Percuma", null],
    ["Free", "0"],
    ["free adoption", "0"],
    ["", null],
    ["Contact us", null],
  ])("reads %j as %j", (fee, amount) => {
    expect(parseAdoptionFee(fee)).toBe(amount);
  });
});

/** The structured data in the script element the profile page returned. */
async function profileJsonLd(adoptionFee: string) {
  getPetById.mockResolvedValue({ id: "pet-1", name: "Aaa", status: "Available", adoptionFee });
  const page = await PetProfilePage({ params: Promise.resolve({ id: "pet-1" }) });
  const script = Children.toArray((page.props as { children: ReactNode }).children)
    .filter(isValidElement<{ dangerouslySetInnerHTML?: { __html: string } }>)
    .find((child) => child.type === "script");
  return JSON.parse(script!.props.dangerouslySetInnerHTML!.__html);
}

describe("the pet profile's structured-data offer (#64)", () => {
  it("advertises the parsed amount", async () => {
    expect((await profileJsonLd("RM 150.00")).offers).toMatchObject({
      price: "150.00",
      priceCurrency: "MYR",
      availability: "https://schema.org/InStock",
    });
  });

  it("leaves the offer out when the fee text has no amount", async () => {
    const jsonLd = await profileJsonLd("Contact us");
    expect(jsonLd.name).toBe("Aaa");
    expect(jsonLd).not.toHaveProperty("offers");
  });
});
