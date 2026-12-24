/**
 * The day on this device's calendar, as `YYYY-MM-DD`.
 *
 * `toISOString()` gives the UTC day, which in Malaysia is the day before until 08:00.
 */
export function localDayString(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
