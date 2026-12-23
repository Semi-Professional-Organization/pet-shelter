/**
 * The box every field to fill in or choose from shares: `Input`, `Textarea` and the native
 * selects. One border at 3:1 or better on every ground (`--input`), because the border is what
 * says "you can type here"; the focus outline is the one buttons use.
 *
 * 16px below `md`: Safari on a phone zooms into a field with smaller text.
 */
export const fieldClass =
  "min-h-10 w-full min-w-0 rounded-sm border border-input bg-transparent px-3 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm"
