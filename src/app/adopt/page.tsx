import { Metadata } from "next";
import { getPublicPets } from "@/actions/pets";
import { AdoptPageView } from "@/components/features/adoptions/AdoptPageView";

export const metadata: Metadata = {
  title: "Adoption Application | Hope for Strays (Petaling Jaya)",
  description:
    "Apply to adopt a rescue dog or cat from Hope for Strays in Petaling Jaya, Selangor. Four short steps, and you can track your application afterwards.",
};

interface AdoptPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

/**
 * Full-page adoption application.
 *
 * A direct, linkable entry point for the same wizard the pet pages open in a
 * modal — `?petId=` preselects the animal, so a "Adopt me" link from anywhere
 * lands the applicant on the right form. The wizard itself is not reimplemented
 * here; this page supplies the data and the chrome only.
 */
export default async function AdoptPage(props: AdoptPageProps) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const petId = typeof searchParams.petId === "string" ? searchParams.petId : undefined;

  const pets = await getPublicPets();
  const selectedPet = (petId && pets.find((p) => p.id === petId)) || null;

  return <AdoptPageView selectedPet={selectedPet} pets={pets} />;
}
