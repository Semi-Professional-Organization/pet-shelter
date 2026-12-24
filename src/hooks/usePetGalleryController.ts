"use client";

import { useState, useMemo, useCallback } from "react";
import { Pet } from "@/types/pet";
import { usePetStore } from "@/lib/client/petStore";
import { matchesPetSearch } from "@/lib/domain/petSearch";
import {
  FILTER_DEFAULTS,
  hasActiveFilter,
  type PetFilterKey,
  type PetFilterState,
} from "@/hooks/usePetGalleryFilters";
import {
  buildVisibleStatusFilterOptions,
  buildVisibleTrackOptions,
  matchesPlacementFilter,
  matchesStatusFilter,
  matchesTrackFilter,
} from "@/lib/presentation/petStatusPresentation";
import { visiblePetTags } from "@/lib/presentation/petLabels";

/**
 * The filters that narrow the population independently of one another.
 *
 * `track` and `status` are deliberately absent: they are staged rather than parallel — status is
 * scoped *within* the selected track — so they are applied below in that order instead of being
 * folded in here.
 */
const BASE_MATCHERS: Record<
  "search" | "species" | "gender" | "ageCategory" | "size" | "type",
  (pet: Pet, value: string) => boolean
> = {
  search: matchesPetSearch,
  species: (pet, value) => pet.species === value,
  gender: (pet, value) => pet.gender === value,
  ageCategory: (pet, value) => pet.ageCategory === value,
  size: (pet, value) => pet.size === value,
  // Parallel, not staged: it narrows the population before tracks and statuses are counted, so
  // their counts describe the animals a visitor looking to foster can actually apply for.
  type: matchesPlacementFilter,
};

const BASE_MATCHER_KEYS = Object.keys(BASE_MATCHERS) as (keyof typeof BASE_MATCHERS)[];

export interface UsePetGalleryControllerProps {
  initialPets?: Pet[];
  featuredOnly?: boolean;
  /** `useUrlPetFilters()` or `useLocalPetFilters()`; the caller chooses where the filters live. */
  filterState: PetFilterState;
  /** `isSponsorshipEnabled()`, from the page. Off, search ignores the sponsor tag the card hides. */
  sponsorshipEnabled?: boolean;
}

export function usePetGalleryController({
  initialPets,
  featuredOnly = false,
  filterState: { filters, updateFilters },
  sponsorshipEnabled = false,
}: UsePetGalleryControllerProps) {
  const { pets: storePets } = usePetStore();
  const pets = initialPets || storePets;

  const setFilter = useCallback(
    (key: PetFilterKey, value: string) => updateFilters({ [key]: value }),
    [updateFilters]
  );

  // Named setters kept so the component reads as prose. They are aliases over `setFilter`, not
  // seven more copies of it.
  const setSearchQuery = useCallback((value: string) => setFilter("search", value), [setFilter]);
  const setSelectedSpecies = useCallback((value: string) => setFilter("species", value), [setFilter]);
  const setSelectedGender = useCallback((value: string) => setFilter("gender", value), [setFilter]);
  const setSelectedAge = useCallback((value: string) => setFilter("ageCategory", value), [setFilter]);
  const setSelectedSize = useCallback((value: string) => setFilter("size", value), [setFilter]);
  const setSelectedStatus = useCallback((value: string) => setFilter("status", value), [setFilter]);
  const setSelectedPlacement = useCallback((value: string) => setFilter("type", value), [setFilter]);

  /** Clears a status the new track does not hold, as one change: see `resolveFilters`. */
  const setSelectedTrack = useCallback((value: string) => setFilter("track", value), [setFilter]);

  // Modal Dialog States
  const [activePetForDetail, setActivePetForDetail] = useState<Pet | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const [activePetForAdoption, setActivePetForAdoption] = useState<Pet | null>(null);
  const [isAdoptionOpen, setIsAdoptionOpen] = useState(false);

  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [isSponsorshipOpen, setIsSponsorshipOpen] = useState(false);
  const [activePetForSponsorship, setActivePetForSponsorship] = useState<Pet | null>(null);

  /**
   * Everything the independent filters accept. Track and status are applied after this, so the
   * tab strip built from it counts animals under the *other* active filters — searching "Luna"
   * shows which tracks Luna is in, rather than which tracks the shelter has.
   */
  const baseFilteredPets = useMemo(() => {
    return pets.filter((pet) => {
      // Archived animals are staff-only. The server actions filter them too; this is the client
      // store's copy of that rule, not a substitute for it.
      if (pet.isArchived) return false;
      if (featuredOnly && !pet.featured) return false;

      return BASE_MATCHER_KEYS.every((key) => {
        const value = filters[key];
        if (value === FILTER_DEFAULTS[key]) return true;
        // Search reads the tags the card shows, so no animal is listed for a tag it hides.
        const subject =
          key === "search" ? { ...pet, tags: visiblePetTags(pet.tags, sponsorshipEnabled) } : pet;
        return BASE_MATCHERS[key](subject, value);
      });
    });
  }, [pets, featuredOnly, filters, sponsorshipEnabled]);

  const trackOptions = useMemo(
    () => buildVisibleTrackOptions(baseFilteredPets, filters.track),
    [baseFilteredPets, filters.track]
  );

  const trackScopedPets = useMemo(
    () => baseFilteredPets.filter((pet) => matchesTrackFilter(pet.status, filters.track)),
    [baseFilteredPets, filters.track]
  );

  const statusOptions = useMemo(
    () => buildVisibleStatusFilterOptions(trackScopedPets, filters.status),
    [trackScopedPets, filters.status]
  );

  const filteredPets = useMemo(
    // Canonical comparison, or filtering for one spelling of "In Rehabilitation" silently drops
    // animals filed under the legacy alias.
    () => trackScopedPets.filter((pet) => matchesStatusFilter(pet.status, filters.status)),
    [trackScopedPets, filters.status]
  );

  const hasActiveFilters = hasActiveFilter(filters);

  /**
   * Reset is just "every filter back to its neutral value", which `updateFilters` already
   * knows how to express: a value equal to its default is deleted from the query string.
   *
   * Writing it that way rather than as a bare pathname keeps query parameters the gallery does
   * not own. The bare pathname this replaced dropped `utm_source` and anything else riding along,
   * so clicking Reset silently detached the visit from whatever campaign brought it — while
   * every other filter interaction preserved them. It also leaves the URL/local split to
   * `filterState` instead of branching on it again.
   */
  const handleResetFilters = useCallback(
    () => updateFilters({ ...FILTER_DEFAULTS }),
    [updateFilters]
  );

  const handleOpenDetail = (pet: Pet) => {
    setActivePetForDetail(pet);
    setIsDetailOpen(true);
  };

  const handleOpenAdoption = (pet: Pet) => {
    setActivePetForAdoption(pet);
    setIsAdoptionOpen(true);
  };

  const handleOpenSponsor = (pet?: Pet | null) => {
    setActivePetForSponsorship(pet || null);
    setIsSponsorshipOpen(true);
  };

  return {
    state: {
      pets,
      filteredPets,
      hasActiveFilters,
      /** Track tabs and status options, both derived from the population actually on screen. */
      trackOptions,
      statusOptions,
      searchQuery: filters.search,
      selectedSpecies: filters.species,
      selectedGender: filters.gender,
      selectedAge: filters.ageCategory,
      selectedSize: filters.size,
      selectedStatus: filters.status,
      selectedTrack: filters.track,
      selectedPlacement: filters.type,
      activePetForDetail,
      isDetailOpen,
      activePetForAdoption,
      isAdoptionOpen,
      isQuizOpen,
      isSponsorshipOpen,
      activePetForSponsorship,
    },
    handlers: {
      setSearchQuery,
      setSelectedSpecies,
      setSelectedGender,
      setSelectedAge,
      setSelectedSize,
      setSelectedStatus,
      setSelectedTrack,
      setSelectedPlacement,
      handleResetFilters,
      handleOpenDetail,
      handleOpenAdoption,
      handleOpenSponsor,
      setIsDetailOpen,
      setIsAdoptionOpen,
      setIsQuizOpen,
      setIsSponsorshipOpen,
      setActivePetForDetail,
      setActivePetForAdoption,
      setActivePetForSponsorship,
    },
  };
}
