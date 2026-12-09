/** Calendar dates as YYYY-MM-DD in Qatar time (UTC+3, no daylight saving). */
export function qatarDate(d = new Date()): string {
  return new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export function nextDays(n: number): string[] {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => qatarDate(new Date(now + i * 86_400_000)));
}

/** Noon Qatar time on that date, safe to format as a weekday/day in any zone. */
export function dateAtNoon(date: string): string {
  return `${date}T12:00:00+03:00`;
}

export function isToday(iso: string): boolean {
  return qatarDate(new Date(iso)) === qatarDate();
}
