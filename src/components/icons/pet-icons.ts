import { createLucideIcon, Footprints, type LucideIcon } from "lucide-react";

import type { TrainingKind } from "@/lib/domain/petTraining";

/**
 * Shelter icons that no open icon set provides, drawn to Lucide's icon specification
 * (24px grid, 2px stroke, at least 1px canvas padding and 2px between parts) so they sit
 * beside the built-in icons unnoticed. `createLucideIcon` gives them the same props and
 * the same `lucide` class as every other Lucide icon.
 */

/**
 * Litter box trained: a scoop standing in a litter tray. No animal is drawn, because this training
 * counts for dogs and cats alike.
 */
export const LitterBox = createLucideIcon("litter-box", [
  ["path", { d: "m10 14 6-9.5", key: "scoop-shaft" }],
  ["path", { d: "m13.8 3.1 4.4 2.8", key: "scoop-grip" }],
  ["path", { d: "M2 14h20", key: "rim" }],
  ["path", { d: "M3 14l1 6q.2 2 2 2h12q1.8 0 2-2l1-6", key: "tray" }],
  ["path", { d: "M8 18h.01", key: "litter-l" }],
  ["path", { d: "M12 18h.01", key: "litter-c" }],
  ["path", { d: "M16 18h.01", key: "litter-r" }],
]);

/**
 * House trained: Lucide's `house` outline, check placed where `house-heart` puts its heart.
 * Not for the adoption home check / home visit step, which needs an icon of its own.
 */
export const HouseCheck = createLucideIcon("house-check", [
  ["path", { d: "M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", key: "house" }],
  ["path", { d: "m9 14 2 2 4-4", key: "check" }],
]);

/**
 * The icon for each training kind, shared by the Training row and gallery cards so both draw a
 * kind the same way. In this plain module, not a "use client" component file, so any module can
 * read it. The exhaustive `Record` means a new kind fails the typecheck here until it has an icon.
 */
export const ICON_BY_TRAINING: Record<TrainingKind, LucideIcon> = {
  houseTrained: HouseCheck,
  litterBoxTrained: LitterBox,
  leashTrained: Footprints,
};
