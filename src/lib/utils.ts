import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      rounded: [{ rounded: ["mark", "control", "card", "dialog"] }],
      "font-size": [{ text: ["2xs", "3xs"] }],
      shadow: [{ shadow: ["brand-xs", "brand-sm", "brand-md", "brand-lg", "brand-xl"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
