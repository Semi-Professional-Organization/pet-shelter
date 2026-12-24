/**
 * The one amount an adoption fee's free text advertises, or null when it names none.
 *
 * For machine readers that need a number (the profile's structured data). People are shown the
 * text itself. "free" anywhere gives "0"; a comma before exactly three digits separates thousands.
 *
 * ceiling: the first number wins, so "RM 80–120" reads as 80 and "2 cats for RM 150" as 2, and a
 * priced fee that mentions "free" ("RM 50, free vaccination") reads as 0. A multiplier is dropped
 * ("RM 1.5k" is 1.5) and only the English word is free ("Percuma" is null). The upgrade path is a
 * structured fee field on the pet form, not more patterns here.
 */
export function parseAdoptionFee(fee: string): string | null {
  if (/free/i.test(fee)) return "0";
  const amount = fee.match(/\d+(?:,\d{3}(?!\d))*(?:\.\d+)?/);
  return amount ? amount[0].replace(/,/g, "") : null;
}
