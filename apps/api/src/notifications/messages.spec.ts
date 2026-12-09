import { firstName, nextSendTime, parseKeyword, renderMessage, toWhatsappNumber } from './messages.js';
import { canMessage } from './notifications.service.js';

describe('WhatsApp messages', () => {
  const startsAt = new Date('2026-12-14T07:30:00Z'); // 10:30 Qatar

  it('shows the visit time in Qatar time and only the first name', () => {
    const text = renderMessage(
      { kind: 'APPOINTMENT_CONFIRMED', firstName: firstName('Aisha Mohammed Al-Thani'), startsAt, branch: 'West Bay', link: 'https://x/a/1' },
      'en',
    );
    expect(text).toContain('Aisha');
    expect(text).not.toContain('Al-Thani');
    expect(text).toMatch(/10:30\s*am/i);
    expect(text).toContain('Reply STOP');
  });

  it('never puts clinical detail in report or prescription messages', () => {
    for (const kind of ['REPORT_READY', 'PRESCRIPTION_READY'] as const) {
      for (const lang of ['en', 'ar'] as const) {
        const text = renderMessage({ kind, firstName: 'Omar', link: 'https://x/r' }, lang);
        expect(text).toContain('https://x/r');
        expect(text).not.toMatch(/hba1c|glucose|mg|tablet|result value/i);
      }
    }
  });

  it('writes Arabic messages for Arabic accounts', () => {
    const text = renderMessage({ kind: 'REPORT_READY', firstName: 'عمر', link: 'https://x/r' }, 'ar');
    expect(text).toContain('تقرير');
  });

  it('holds non-urgent messages during Qatar quiet hours', () => {
    const night = new Date('2026-12-14T20:00:00Z'); // 23:00 Qatar
    expect(nextSendTime(night).toISOString()).toBe('2026-12-15T05:00:00.000Z');
    const early = new Date('2026-12-14T02:00:00Z'); // 05:00 Qatar
    expect(nextSendTime(early).toISOString()).toBe('2026-12-14T05:00:00.000Z');
    const day = new Date('2026-12-14T09:00:00Z'); // 12:00 Qatar
    expect(nextSendTime(day)).toBe(day);
  });

  it('reads STOP and START in English and Arabic', () => {
    expect(parseKeyword(' Stop ')).toBe('STOP');
    expect(parseKeyword('إيقاف')).toBe('STOP');
    expect(parseKeyword('START')).toBe('START');
    expect(parseKeyword('stop sending me the bill')).toBeNull();
  });

  it('formats numbers for Evolution API', () => {
    expect(toWhatsappNumber('+97455123456')).toBe('97455123456');
  });

  it('only messages accounts that opted in before the event and have not opted out', () => {
    const t = (h: number) => new Date(Date.UTC(2026, 11, 14, h));
    const base = { id: 'a', language: 'en' };
    expect(canMessage({ ...base, whatsappOptInAt: null, whatsappOptOutAt: null }, t(10))).toBe(false);
    expect(canMessage({ ...base, whatsappOptInAt: t(9), whatsappOptOutAt: null }, t(10))).toBe(true);
    expect(canMessage({ ...base, whatsappOptInAt: t(11), whatsappOptOutAt: null }, t(10))).toBe(false);
    expect(canMessage({ ...base, whatsappOptInAt: t(8), whatsappOptOutAt: t(9) }, t(10))).toBe(false);
    expect(canMessage({ ...base, whatsappOptInAt: t(9), whatsappOptOutAt: t(8) }, t(10))).toBe(true);
  });
});
