/** Qatar is UTC+3 all year (no daylight saving). */
export const QATAR_OFFSET = '+03:00';

/** Start and end (exclusive) of a calendar day in Qatar, as UTC instants. */
export function qatarDayRange(date: string): { from: Date; to: Date } {
  const from = new Date(`${date}T00:00:00${QATAR_OFFSET}`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  return { from, to };
}
