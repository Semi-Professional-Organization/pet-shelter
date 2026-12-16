"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Locks a modal form's submit button from the first click until the dialog
 * opens again (a new non-null `openingKey`), preventing duplicate submissions
 * during the dialog's closing animation when react-hook-form's `isSubmitting`
 * has already cleared.
 *
 * The ref guards synchronously so two submits dispatched before a re-render
 * cannot both pass; the state disables the button. Returning `false` from
 * `run` (or throwing) unlocks the same opening so the operator can retry after
 * a validation or server failure. Returning `true` or `void` keeps it locked
 * until the next opening.
 *
 * Mirrors the guard proven in `PetFormDialog`
 * (`tasks/decisions/2026-10-20-the-pet-form-locks-save-until-it-opens-again.md`).
 */
export function useDialogSubmitLock(openingKey: string | null) {
  const lockedRef = useRef(false);
  const openingRef = useRef(0);
  const [isLocked, setIsLocked] = useState(false);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  if (openingKey !== prevKey) {
    setPrevKey(openingKey);
    if (openingKey !== null) {
      setIsLocked(false);
    }
  }

  useLayoutEffect(() => {
    if (openingKey !== null) {
      lockedRef.current = false;
      openingRef.current += 1;
    }
  }, [openingKey]);

  async function runLocked(fn: () => Promise<boolean | void> | boolean | void): Promise<void> {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setIsLocked(true);
    const opening = openingRef.current;

    let result: boolean | void;
    try {
      result = await fn();
    } catch (err) {
      console.error("[useDialogSubmitLock] submit handler threw:", err);
      if (openingRef.current === opening) {
        lockedRef.current = false;
        setIsLocked(false);
      }
      return;
    }

    if (result === false && openingRef.current === opening) {
      lockedRef.current = false;
      setIsLocked(false);
    }
  }

  return { isLocked, runLocked };
}
