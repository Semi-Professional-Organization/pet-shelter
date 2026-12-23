"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { PetStatus } from "@/types/pet";
import { normalizePetStatus } from "@/lib/domain/stateMachine";
import { petFilterSchema } from "@/lib/validations/pet";
import { getPetTrack, isPetTrack, isPlacementType } from "@/lib/presentation/petStatusPresentation";

/**
 * Every filter the gallery offers, keyed by the URL parameter it round-trips through, with the
 * value that means "not filtering".
 *
 * This used to be five parallel copies of the same four-part pattern — a `useState`, a
 * `searchParams.get` fallback, a branch inside `updateUrlParams`, and a `useCallback` setter —
 * one set per filter. Adding gender and track by that method would have made seven, and the
 * fifth copy is already four past the point where AGENTS.md says to abstract. Now a filter is
 * one line here plus, if it is not a plain equality, one line in the controller's `BASE_MATCHERS`.
 */
export const FILTER_DEFAULTS = {
  search: "",
  species: "all",
  gender: "all",
  ageCategory: "all",
  size: "all",
  status: "all",
  track: "all",
  // "Looking to" adopt or foster — set by the Apply to Adopt / Apply to Foster buttons on /adoption.
  type: "all",
} as const;

export type PetFilterKey = keyof typeof FILTER_DEFAULTS;

export type FilterValues = Record<PetFilterKey, string>;

const FILTER_KEYS = Object.keys(FILTER_DEFAULTS) as PetFilterKey[];

/** The URL-carried filters whose accepted values `petFilterSchema` already declares. */
const SCHEMA_KEYS = ["species", "gender", "ageCategory", "size", "status"] as const;

/**
 * Where the gallery's filters are kept: resolved values to read, and one way to change any number
 * of them at once. `useUrlPetFilters` and `useLocalPetFilters` are the two places.
 */
export interface PetFilterState {
  filters: FilterValues;
  updateFilters: (changes: Partial<FilterValues>) => void;
}

/**
 * Whether a value filters nothing.
 *
 * Search is compared trimmed, as the matcher compares it, so an all-whitespace search is no search:
 * it is not written to the URL, and an inbound `?search=%20%20` offers no Reset.
 */
function isNeutral(key: PetFilterKey, value: string): boolean {
  return (key === "search" ? value.trim() : value) === FILTER_DEFAULTS[key];
}

export function hasActiveFilter(filters: FilterValues): boolean {
  return FILTER_KEYS.some((key) => !isNeutral(key, filters[key]));
}

/**
 * The filters as they actually apply, from whatever the URL or local state holds.
 *
 * A filter value arrives as an arbitrary string — a mistyped link, a stale bookmark, an older
 * spelling. Left raw, an unrecognised value did two contradictory things at once: the grid
 * treated it one way while the controls could not show it at all. `?status=available` matched no
 * animal and left the select blank; `?track=Adoptable` matched every animal yet highlighted no
 * tab and offered a Reset that reset nothing; `?status=Rehabilitation` filtered correctly while
 * the select, whose options are canonical, rendered empty.
 *
 * So every value is resolved once, here, and everything downstream — matching, option lists,
 * the highlighted control, `hasActiveFilter`, the next URL written — reads the same resolved value:
 *
 * - an unrecognised value means "not filtering", never "match nothing", so a bad link widens the
 *   grid instead of emptying it behind a control that cannot explain why;
 * - a recognised status is reported in its canonical spelling, so the legacy alias selects the
 *   option that actually exists;
 * - a status is kept only where it lives. "Pending" exists under Adoptable and nowhere else, so
 *   beside Rehabilitation it could only empty the grid, whether a link paired them or the visitor
 *   switched track. It does exist under "All", so widening to every track keeps it.
 *
 * Accepted values come from `petFilterSchema` and `PET_TRACK_SEQUENCE` rather than a list here,
 * so this cannot drift from the schema or the tab strip. The server holds no copy of these rules
 * to disagree with: `getPublicPets` takes no filter
 * (`tasks/decisions/2026-12-23-get-public-pets-takes-no-filter.md`).
 */
function resolveFilters(raw: FilterValues): FilterValues {
  const resolved = { ...raw };
  for (const key of SCHEMA_KEYS) {
    if (!petFilterSchema.shape[key].safeParse(raw[key]).success) resolved[key] = FILTER_DEFAULTS[key];
  }
  if (!isPetTrack(resolved.track)) resolved.track = FILTER_DEFAULTS.track;
  if (!isPlacementType(resolved.type)) resolved.type = FILTER_DEFAULTS.type;
  if (resolved.status !== FILTER_DEFAULTS.status) {
    const status = normalizePetStatus(resolved.status as PetStatus);
    const livesInTrack = resolved.track === FILTER_DEFAULTS.track || getPetTrack(status) === resolved.track;
    resolved.status = livesInTrack ? status : FILTER_DEFAULTS.status;
  }
  return resolved;
}

function readFilters(params: URLSearchParams): FilterValues {
  return resolveFilters(
    Object.fromEntries(
      FILTER_KEYS.map((key) => [key, params.get(key) || FILTER_DEFAULTS[key]])
    ) as FilterValues
  );
}

/** The address bar's query, spelled as `URLSearchParams` spells it so two readings compare equal. */
function addressBarQuery(): string {
  return new URLSearchParams(window.location.search).toString();
}

const WRITE_INTERVAL_MS = 250;

/**
 * Writes a query to the address bar at once, then at most once per interval, and always lands the
 * last one. WebKit refuses more than 100 history calls in ten seconds, which replaces the page with
 * an error, and Next makes a second call for each of these.
 *
 * A waiting query is dropped when the address has changed under it.
 */
function createQueryWriter() {
  let waiting: { query: string; over: string } | null = null;
  let timer: number | undefined;
  const address = () => window.location.pathname + window.location.search;
  const isWaiting = () => waiting !== null && waiting.over === address();

  function flush() {
    const query = waiting && isWaiting() ? waiting.query : null;
    waiting = null;
    if (query === null) return;

    const { pathname } = window.location;
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = undefined;
      flush();
    }, WRITE_INTERVAL_MS);
  }

  return {
    /** The query the visitor last asked for: the waiting one, or the address bar's. */
    current: () => (waiting && isWaiting() ? waiting.query : addressBarQuery()),
    /** Whether `query` is the address bar's, with nothing left to write over it. */
    hasLanded: (query: string) => !isWaiting() && query === addressBarQuery(),
    write(query: string) {
      waiting = { query, over: address() };
      if (timer === undefined) flush();
    },
    flush,
    stop() {
      window.clearTimeout(timer);
      timer = undefined;
      waiting = null;
    },
  };
}

/**
 * The filters kept in the query string: `/pets`, where a filtered view is a link to share.
 *
 * Changes go through `window.history.replaceState`, which Next feeds back into `useSearchParams`
 * without asking the server for anything ("Native History API" in the Next docs,
 * `linking-and-navigating.md`). They used to go through `router.replace`: on a `force-dynamic`
 * route that rendered the page again for every keystroke, for a payload that does not depend on
 * the query.
 *
 * Next delivers the new query in a React transition, so for a moment `useSearchParams` is behind
 * the address bar. Reading the search box back from it alone loses characters: React puts a
 * controlled input back to its old value when the event ends, and the next key is added to that.
 * `written` covers the moment, and the wait of `createQueryWriter`. It holds the last query asked for,
 * is shown at once, and is dropped when the hook has caught up with it, so a later navigation is
 * never hidden by it.
 */
export function useUrlPetFilters(): PetFilterState {
  const urlQuery = useSearchParams().toString();
  const [written, setWritten] = useState<string | null>(null);
  const [writer] = useState(createQueryWriter);

  useEffect(() => {
    // Asked of the writer rather than compared with `written`: while typing, the hook also passes
    // through queries that have already been replaced, and those must not end the wait.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (written !== null && writer.hasLanded(urlQuery)) setWritten(null);
  }, [written, urlQuery, writer]);

  useEffect(() => {
    // Before the link's own handler: a write after it would cancel the navigation, and the entry
    // being left would lack the last filter.
    // ceiling: only links. A `router.push` started within the interval of a change would be lost.
    const flushBeforeLink = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) writer.flush();
    };
    window.addEventListener("click", flushBeforeLink, true);
    return () => {
      window.removeEventListener("click", flushBeforeLink, true);
      writer.stop();
    };
  }, [writer]);

  const query = written ?? urlQuery;
  const filters = useMemo(() => readFilters(new URLSearchParams(query)), [query]);

  const updateFilters = useCallback((changes: Partial<FilterValues>) => {
    // From the writer, not this render's query, so two changes in one tick both land.
    const params = new URLSearchParams(writer.current());
    // Every parameter the gallery owns is written back resolved, so a value it could not read is
    // not carried into the next link shared. Parameters it does not own, such as `utm_source`, stay.
    const next = resolveFilters({ ...readFilters(params), ...changes });
    for (const key of FILTER_KEYS) {
      // Search is written as typed. Trimmed here, a space just typed would vanish from the box.
      if (isNeutral(key, next[key])) params.delete(key);
      else params.set(key, next[key]);
    }

    const query = params.toString();
    writer.write(query);
    setWritten(query);
  }, [writer]);

  return { filters, updateFilters };
}

/**
 * The filters kept in component state, with the URL playing no part in either direction.
 *
 * For the home page's featured strip, which renders no filter controls: reading the URL there let
 * `/?track=alumni` narrow the strip with nothing on screen able to show or undo it. It is also a
 * separate hook because `useSearchParams` cannot be called conditionally, and calling it at all
 * makes a prerendered page ship its Suspense fallback instead of the animals.
 */
export function useLocalPetFilters(): PetFilterState {
  const [filters, setFilters] = useState<FilterValues>(FILTER_DEFAULTS);

  const updateFilters = useCallback(
    (changes: Partial<FilterValues>) =>
      setFilters((current) => resolveFilters({ ...current, ...changes })),
    []
  );

  return { filters, updateFilters };
}
