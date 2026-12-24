import { describe, it, expect } from "vitest";
import { cn } from "@/lib/utils";

describe("cn custom Tailwind theme token merging", () => {
  it("deduplicates custom radius tokens against built-in steps", () => {
    expect(cn("rounded-card", "rounded-sm")).toBe("rounded-sm");
    expect(cn("rounded-sm", "rounded-card")).toBe("rounded-card");
    expect(cn("rounded-control", "rounded-md")).toBe("rounded-md");
    expect(cn("rounded-mark", "rounded-dialog")).toBe("rounded-dialog");
    expect(cn("rounded-t-card", "rounded-t-sm")).toBe("rounded-t-sm");
    expect(cn("rounded-tl-card", "rounded-tl-md")).toBe("rounded-tl-md");
  });

  it("deduplicates custom font-size tokens against built-in steps", () => {
    expect(cn("text-2xs", "text-sm")).toBe("text-sm");
    expect(cn("text-sm", "text-3xs")).toBe("text-3xs");
  });

  it("deduplicates custom brand shadow tokens against built-in steps", () => {
    expect(cn("shadow-brand-lg", "shadow-none")).toBe("shadow-none");
    expect(cn("shadow-xs", "shadow-brand-md")).toBe("shadow-brand-md");
  });
});
