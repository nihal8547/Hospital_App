import { getLocales } from 'expo-localization';

const en = {
  appName: 'Hospital App',
  phoneLabel: 'Mobile number',
  phoneHint: '8 digits, Qatar number',
  sendCode: 'Send code',
  codeLabel: 'Verification code',
  verify: 'Verify',
  changeNumber: 'Change number',
  unlock: 'Unlock',
  locked: 'Your health records are locked.',
  home: 'Home',
  book: 'Book',
  results: 'Results',
  medicines: 'Medicines',
  upcoming: 'Upcoming appointments',
  noUpcoming: 'No upcoming appointments.',
  bookVisit: 'Book a visit',
  createProfile: 'Create your profile',
  fullName: 'Full name (English)',
  fullNameAr: 'Full name (Arabic, optional)',
  dob: 'Date of birth (YYYY-MM-DD)',
  qid: 'Qatar ID (optional)',
  male: 'Male',
  female: 'Female',
  save: 'Save',
  findDoctor: 'Find a doctor',
  allSpecialties: 'All',
  pickTime: 'Pick a time',
  noSlots: 'No free times on this day.',
  confirmBooking: 'Confirm booking',
  heldFor: 'We are holding this time for you for 5 minutes.',
  reason: 'Reason for visit (optional)',
  payAtClinic: 'Pay at clinic',
  insurance: 'Insurance',
  booked: 'Booked',
  cancel: 'Cancel',
  cancelled: 'Cancelled',
  noResults: 'No results yet.',
  normalRange: 'Normal range',
  history: 'History',
  noMedicines: 'No prescriptions.',
  active: 'Active',
  past: 'Past',
  logout: 'Log out',
  error: 'Something went wrong. Please try again.',
  patient: 'Patient',
};

type Strings = typeof en;

const ar: Strings = {
  appName: 'تطبيق المستشفى',
  phoneLabel: 'رقم الجوال',
  phoneHint: '8 أرقام، رقم قطري',
  sendCode: 'إرسال الرمز',
  codeLabel: 'رمز التحقق',
  verify: 'تحقق',
  changeNumber: 'تغيير الرقم',
  unlock: 'فتح',
  locked: 'سجلاتك الصحية مقفلة.',
  home: 'الرئيسية',
  book: 'حجز',
  results: 'النتائج',
  medicines: 'الأدوية',
  upcoming: 'المواعيد القادمة',
  noUpcoming: 'لا توجد مواعيد قادمة.',
  bookVisit: 'احجز موعدًا',
  createProfile: 'أنشئ ملفك',
  fullName: 'الاسم الكامل (بالإنجليزية)',
  fullNameAr: 'الاسم الكامل (بالعربية، اختياري)',
  dob: 'تاريخ الميلاد (YYYY-MM-DD)',
  qid: 'رقم البطاقة الشخصية (اختياري)',
  male: 'ذكر',
  female: 'أنثى',
  save: 'حفظ',
  findDoctor: 'ابحث عن طبيب',
  allSpecialties: 'الكل',
  pickTime: 'اختر الوقت',
  noSlots: 'لا توجد أوقات متاحة في هذا اليوم.',
  confirmBooking: 'تأكيد الحجز',
  heldFor: 'نحجز لك هذا الوقت لمدة 5 دقائق.',
  reason: 'سبب الزيارة (اختياري)',
  payAtClinic: 'الدفع في العيادة',
  insurance: 'التأمين',
  booked: 'محجوز',
  cancel: 'إلغاء',
  cancelled: 'ملغى',
  noResults: 'لا توجد نتائج بعد.',
  normalRange: 'المعدل الطبيعي',
  history: 'السجل',
  noMedicines: 'لا توجد وصفات.',
  active: 'نشط',
  past: 'سابق',
  logout: 'تسجيل الخروج',
  error: 'حدث خطأ. حاول مرة أخرى.',
  patient: 'المريض',
};

export const language: 'ar' | 'en' = getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
export const t: Strings = language === 'ar' ? ar : en;

/** Dates and times are always shown in Qatar time. */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-QA' : 'en-QA', {
    timeZone: 'Asia/Qatar',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-QA' : 'en-QA', {
    timeZone: 'Asia/Qatar',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-QA' : 'en-QA', {
    timeZone: 'Asia/Qatar',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}
