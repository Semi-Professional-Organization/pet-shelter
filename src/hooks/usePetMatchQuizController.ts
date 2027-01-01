"use client";

import { useState, useMemo, useEffect } from "react";
import { Pet } from "@/types/pet";
import { QuizAnswers, PetMatchResult } from "@/types/match";
import { matchPetsWithQuiz } from "@/lib/domain/matchEngine";
import { normalizePetStatus } from "@/lib/domain/stateMachine";
import { getPublicPets } from "@/actions/pets";

export interface UsePetMatchQuizControllerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The published animals; the adopted ones among them are not ranked. Without them, as from the
   * menu, the quiz asks the server when it opens.
   */
  pets?: Pet[];
  onSelectPet?: (pet: Pet) => void;
  onApplyForPet?: (pet: Pet) => void;
}

export function usePetMatchQuizController({
  open,
  onOpenChange,
  pets: givenPets,
  onSelectPet,
  onApplyForPet,
}: UsePetMatchQuizControllerProps) {
  const [loadedPets, setLoadedPets] = useState<Pet[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const published = givenPets ?? loadedPets;
  // Only the adopted ones go: an animal in rehabilitation or pending can still find a home, and the
  // quiz has its own caution for the first.
  const pets = useMemo(
    () => published && published.filter((pet) => normalizePetStatus(pet.status) !== "Adopted"),
    [published]
  );

  // On every opening, so a visitor who leaves the page open sees the current animals, and one whose
  // load failed can close the quiz and open it again. No `src/data/pets.json` fallback here: it
  // offered animals the shelter does not publish (#307). While the database is down `getPublicPets`
  // may itself answer with them, as the gallery does
  // (`tasks/decisions/2026-10-27-fixture-animals-are-display-only-during-an-outage.md`).
  const mustLoad = open && !givenPets;
  useEffect(() => {
    if (!mustLoad) return;
    let closed = false;
    getPublicPets()
      .then((loaded) => {
        if (closed) return;
        setLoadedPets(loaded);
        setLoadFailed(false);
      })
      .catch((err) => {
        console.error("[Match Quiz] Could not load the animals to rank:", err);
        if (closed) return;
        setLoadedPets(null);
        setLoadFailed(true);
      });
    return () => {
      closed = true;
      setLoadFailed(false);
    };
  }, [mustLoad]);

  const [step, setStep] = useState<number>(1);
  const [answers, setAnswers] = useState<QuizAnswers>({
    housing: "condo_apartment",
    household: "adults_only",
    existingPets: "none",
    dailyActivity: "moderate_30_60m",
    experience: "some_experience",
    preferredSpecies: "any",
  });

  const [isCalculated, setIsCalculated] = useState(false);

  const matchResults: PetMatchResult[] = useMemo(() => {
    if (!isCalculated || !pets) return [];
    return matchPetsWithQuiz(pets, answers);
  }, [pets, answers, isCalculated]);

  const handleNext = () => {
    if (step < 4) {
      setStep((s) => s + 1);
    } else {
      setIsCalculated(true);
    }
  };

  const handlePrev = () => {
    if (isCalculated) {
      setIsCalculated(false);
    } else if (step > 1) {
      setStep((s) => s - 1);
    }
  };

  const handleReset = () => {
    setStep(1);
    setIsCalculated(false);
    setAnswers({
      housing: "condo_apartment",
      household: "adults_only",
      existingPets: "none",
      dailyActivity: "moderate_30_60m",
      experience: "some_experience",
      preferredSpecies: "any",
    });
  };

  const handleSelectPet = (pet: Pet) => {
    onOpenChange(false);
    if (onSelectPet) {
      onSelectPet(pet);
    }
  };

  const handleApplyForPet = (pet: Pet) => {
    onOpenChange(false);
    if (onApplyForPet) {
      onApplyForPet(pet);
    }
  };

  return {
    state: {
      step,
      answers,
      isCalculated,
      matchResults,
      /** Why there are no matches to show: the animals are not here yet, or there are none. */
      petsMissing: pets
        ? pets.length === 0
          ? ("none" as const)
          : null
        : loadFailed
          ? ("failed" as const)
          : ("loading" as const),
    },
    handlers: {
      setStep,
      setAnswers,
      setIsCalculated,
      handleNext,
      handlePrev,
      handleReset,
      handleSelectPet,
      handleApplyForPet,
    },
  };
}
