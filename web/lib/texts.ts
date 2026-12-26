import { LOCALES, type Language } from './time.ts';

/** Why a request failed. */
export interface Problem {
  code: string;
  unavailable?: string[];
  waitSeconds?: number;
}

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
  choose: 'Choose up to 6 free seats.',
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
  choose: 'اختر حتى 6 مقاعد متاحة.',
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

/** Keeps a seat id left to right inside an Arabic sentence. */
const leftToRight = (text: string) => `\u2066${text}\u2069`;
const seatList = (problem: Problem) => (problem.unavailable ?? []).map(leftToRight).join(' ');

/** "57 seconds", with the right word for the number in both languages. */
function wait(language: Language, seconds = 60): string {
  return new Intl.NumberFormat(LOCALES[language], { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(seconds);
}

const problems: Record<Language, Record<string, string | ((problem: Problem) => string)>> = {
  en: {
    INVALID_REQUEST: 'This request is not valid. Check your name and your choice, then try again.',
    SEAT_UNAVAILABLE: (problem) => `Someone was faster. Not free any more: ${seatList(problem)}. Nothing was held, so choose again.`,
    ACTIVE_HOLD_EXISTS: 'You already have a hold. Confirm or cancel it first.',
    IDEMPOTENCY_KEY_REUSED: 'This does not match the request sent before. Please try again.',
    RATE_LIMITED: (problem) => `Too many tries. You can try again in ${wait('en', problem.waitSeconds)}.`,
    HOLD_NOT_FOUND: 'This hold does not exist, or it belongs to someone else.',
    HOLD_EXPIRED: 'The 10 minutes are over. Your hold expired and the seats were released.',
    HOLD_NOT_ACTIVE: 'This hold was already confirmed or cancelled, or its time is over.',
    ALREADY_ON_WAITLIST: 'You are already on the waitlist for this section.',
    EVENT_NOT_FOUND: 'This event does not exist.',
    ENTRY_NOT_FOUND: 'This place on the waitlist does not exist.',
    ENTRY_NOT_WAITING: 'You already got an offer for this place on the waitlist.',
    INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
    NO_ANSWER: 'No answer from the server. Check your connection and try again.',
  },
  ar: {
    INVALID_REQUEST: 'هذا الطلب غير صالح. تحقق من اسمك واختيارك ثم حاول مرة أخرى.',
    SEAT_UNAVAILABLE: (problem) => `سبقك شخص آخر. لم تعد متاحة: ${seatList(problem)}. لم يُحجز أي مقعد، فاختر من جديد.`,
    ACTIVE_HOLD_EXISTS: 'لديك حجز مؤقت بالفعل. أكّده أو ألغه أولًا.',
    IDEMPOTENCY_KEY_REUSED: 'هذا الطلب لا يطابق الطلب السابق. حاول مرة أخرى.',
    RATE_LIMITED: (problem) => `محاولات كثيرة. يمكنك المحاولة مرة أخرى بعد ${wait('ar', problem.waitSeconds)}.`,
    HOLD_NOT_FOUND: 'هذا الحجز المؤقت غير موجود، أو يخص شخصًا آخر.',
    HOLD_EXPIRED: 'انتهت الدقائق العشر. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.',
    HOLD_NOT_ACTIVE: 'هذا الحجز المؤقت مؤكد أو ملغى بالفعل، أو انتهت مدته.',
    ALREADY_ON_WAITLIST: 'أنت بالفعل في قائمة الانتظار لهذا القسم.',
    EVENT_NOT_FOUND: 'هذه الفعالية غير موجودة.',
    ENTRY_NOT_FOUND: 'هذا الدور في قائمة الانتظار غير موجود.',
    ENTRY_NOT_WAITING: 'حصلت بالفعل على عرض مقابل هذا الدور في قائمة الانتظار.',
    INTERNAL_ERROR: 'حدث خطأ من جهتنا. حاول مرة أخرى.',
    NO_ANSWER: 'لا يوجد رد من الخادم. تحقق من اتصالك ثم حاول مرة أخرى.',
  },
};

/** A clear message for an error code. An unknown code gets the general message. */
export function explain(language: Language, problem: Problem): string {
  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR!;
  return typeof message === 'function' ? message(problem) : message;
}
