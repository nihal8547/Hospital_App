/**
 * WhatsApp message texts. Privacy rule (Qatar PDPPL, MOPH): a WhatsApp message
 * may say THAT something is ready and WHEN/WHERE a visit is, never WHAT it is.
 * No test names, results, drug names, doctor specialty or diagnosis. The details
 * open in the app behind login. Only the patient's first name is used so a
 * parent can tell which family member a message is about.
 */

export type Lang = 'en' | 'ar';

export type MessageInput =
  | { kind: 'APPOINTMENT_CONFIRMED' | 'APPOINTMENT_REMINDER' | 'APPOINTMENT_CANCELLED'; firstName: string; startsAt: Date; branch: string; link: string }
  | { kind: 'REPORT_READY' | 'PRESCRIPTION_READY'; firstName: string; link: string };

const QATAR_TZ = 'Asia/Qatar';

export function formatQatarTime(d: Date, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-QA' : 'en-GB', {
    timeZone: QATAR_TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/** First word of a name, trimmed and capped, so no full name goes over WhatsApp. */
export function firstName(full: string | null | undefined): string {
  return (full ?? '').trim().split(/\s+/)[0]?.slice(0, 30) ?? '';
}

const FOOTER = {
  en: 'Reply STOP to turn off WhatsApp updates.',
  ar: 'أرسل STOP لإيقاف رسائل واتساب.',
};

export function renderMessage(m: MessageInput, lang: Lang): string {
  const ar = lang === 'ar';
  let body: string;
  switch (m.kind) {
    case 'APPOINTMENT_CONFIRMED': {
      const when = formatQatarTime(m.startsAt, lang);
      body = ar
        ? `تم تأكيد موعد ${m.firstName} يوم ${when} في ${m.branch}.\nللتفاصيل أو الإلغاء: ${m.link}`
        : `Appointment for ${m.firstName} is confirmed for ${when} at ${m.branch}.\nDetails or cancel: ${m.link}`;
      break;
    }
    case 'APPOINTMENT_REMINDER': {
      const when = formatQatarTime(m.startsAt, lang);
      body = ar
        ? `تذكير: موعد ${m.firstName} يوم ${when} في ${m.branch}. يرجى الحضور قبل 15 دقيقة مع البطاقة الشخصية.\n${m.link}`
        : `Reminder: ${m.firstName} has an appointment ${when} at ${m.branch}. Please arrive 15 minutes early with your QID.\n${m.link}`;
      break;
    }
    case 'APPOINTMENT_CANCELLED': {
      const when = formatQatarTime(m.startsAt, lang);
      body = ar
        ? `تم إلغاء موعد ${m.firstName} يوم ${when}. لحجز موعد جديد: ${m.link}`
        : `The appointment for ${m.firstName} on ${when} has been cancelled. Book again: ${m.link}`;
      break;
    }
    case 'REPORT_READY':
      body = ar
        ? `يوجد تقرير جديد لـ ${m.firstName}. افتحه بأمان في التطبيق: ${m.link}`
        : `A new report for ${m.firstName} is ready. Open it securely in the app: ${m.link}`;
      break;
    case 'PRESCRIPTION_READY':
      body = ar
        ? `توجد وصفة طبية جديدة لـ ${m.firstName} في التطبيق: ${m.link}`
        : `A new prescription for ${m.firstName} is available in the app: ${m.link}`;
      break;
  }
  return `${body}\n\n${FOOTER[lang]}`;
}

/** Qatar quiet hours: non-urgent messages wait until 08:00 if due between 22:00 and 08:00. */
export function nextSendTime(now: Date): Date {
  const qatarHour = (now.getUTCHours() + 3) % 24;
  if (qatarHour >= 8 && qatarHour < 22) return now;
  // 08:00 Qatar = 05:00 UTC on the right day.
  const next = new Date(now);
  next.setUTCHours(5, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/** "+97455123456" -> "97455123456" for Evolution API. */
export function toWhatsappNumber(phone: string): string {
  return phone.replace(/\D/g, '');
}

const STOP_WORDS = ['stop', 'unsubscribe', 'إيقاف', 'ايقاف', 'الغاء', 'إلغاء'];
const START_WORDS = ['start', 'subscribe', 'ابدأ', 'ابدا'];

export function parseKeyword(text: string): 'STOP' | 'START' | null {
  const t = text.trim().toLowerCase();
  if (STOP_WORDS.includes(t)) return 'STOP';
  if (START_WORDS.includes(t)) return 'START';
  return null;
}
