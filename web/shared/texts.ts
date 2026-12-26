import type { Language } from './time.ts';

const en = {
  title: 'Seat booking',
  otherLanguage: 'العربية',
  name: 'Your name',
  saveName: 'Use this name',
  nameFirst: 'Enter your name to see the seats.',
  loading: 'Loading…',
  free: 'Free',
  held: 'Held',
  booked: 'Booked',
  mine: 'Mine',
  selected: 'Selected',
  section: (section: string) => `Section ${section}`,
  row: 'Row',
  seats: 'Seats',
  choose: (maxSeats: number) => (maxSeats === 1 ? 'Choose one free seat.' : `Choose up to ${maxSeats} free seats.`),
  hold: 'Hold',
  yourHold: 'Your hold',
  offerTitle: 'Good news: there are seats for you from the waitlist!',
  timeLeft: 'Time left to confirm',
  confirm: 'Confirm',
  cancel: 'Cancel',
  bookings: 'Your bookings',
  noBookings: 'No bookings yet.',
  waitlist: 'Waitlist',
  seatCount: 'Number of seats',
  join: 'Join waitlist',
  leave: 'Leave waitlist',
  position: 'Your place in line',
  freeNow: 'There are free seats here now. You can hold them yourself.',
  offerOpen: 'You have an offer for this section. Confirm it before the time is over.',
  offerExpired: 'Your offer for this section expired. You can join again, at the end of the line.',
};

type Texts = typeof en; // a text that is missing in Arabic is a type error

/** Arabic has different words for 1, 2, 3 to 10, and 11 to 99 seats. */
function chooseInArabic(maxSeats: number): string {
  switch (new Intl.PluralRules('ar').select(maxSeats)) {
    case 'one':
      return 'اختر مقعدًا واحدًا متاحًا.';
    case 'two':
      return 'اختر حتى مقعدين متاحين.';
    case 'few':
      return `اختر حتى ${maxSeats} مقاعد متاحة.`;
    case 'many':
      return `اختر حتى ${maxSeats} مقعدًا متاحًا.`;
    default:
      return `اختر حتى ${maxSeats} مقعد متاح.`;
  }
}

const ar: Texts = {
  title: 'حجز المقاعد',
  otherLanguage: 'English',
  name: 'اسمك',
  saveName: 'استخدم هذا الاسم',
  nameFirst: 'اكتب اسمك لترى المقاعد.',
  loading: 'جارٍ التحميل…',
  free: 'متاح',
  held: 'محجوز مؤقتًا',
  booked: 'محجوز',
  mine: 'لي',
  selected: 'مختار',
  section: (section) => `القسم ${section}`,
  row: 'الصف',
  seats: 'المقاعد',
  choose: chooseInArabic,
  hold: 'احجز مؤقتًا',
  yourHold: 'حجزك المؤقت',
  offerTitle: 'خبر سار: توجد مقاعد لك من قائمة الانتظار!',
  timeLeft: 'الوقت المتبقي للتأكيد',
  confirm: 'تأكيد الحجز',
  cancel: 'إلغاء',
  bookings: 'حجوزاتك',
  noBookings: 'لا توجد حجوزات بعد.',
  waitlist: 'قائمة الانتظار',
  seatCount: 'عدد المقاعد',
  join: 'انضم إلى قائمة الانتظار',
  leave: 'غادر قائمة الانتظار',
  position: 'ترتيبك في القائمة',
  freeNow: 'توجد مقاعد متاحة هنا الآن. يمكنك حجزها بنفسك.',
  offerOpen: 'لديك عرض في هذا القسم. أكّده قبل انتهاء الوقت.',
  offerExpired: 'انتهت مدة عرضك في هذا القسم. يمكنك الانضمام مجددًا في آخر القائمة.',
};

export const texts: Record<Language, Texts> = { en, ar };
