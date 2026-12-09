/** Qatar is UTC+3 all year (no daylight saving). */
export const QATAR_OFFSET = '+03:00';
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** Start and end (exclusive) of a calendar day in Qatar, as UTC instants. */
export function qatarDayRange(date: string): { from: Date; to: Date } {
  const from = new Date(`${date}T00:00:00${QATAR_OFFSET}`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  return { from, to };
}

/** The Qatar calendar date (YYYY-MM-DD) of an instant. */
export function qatarDate(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant of a Qatar local date and time ("08:00"). */
export function qatarInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00${QATAR_OFFSET}`);
}

/** Day of week in Qatar, 0 = Sunday. */
export function qatarWeekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}
