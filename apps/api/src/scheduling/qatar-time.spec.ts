import { qatarDayRange } from './qatar-time.js';

describe('qatarDayRange', () => {
  it('starts at midnight Doha time, which is 21:00 UTC the day before', () => {
    const { from, to } = qatarDayRange('2026-12-10');
    expect(from.toISOString()).toBe('2026-12-09T21:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-10T21:00:00.000Z');
  });
});
