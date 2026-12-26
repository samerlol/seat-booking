import { LOCALES, type Language } from './time.ts';

/** Why a request failed. */
export interface Problem {
  code: string;
  unavailable?: string[];
  /** Only after a 429: how long until the user may try again. */
  waitSeconds?: number;
}

/** Keeps a seat id left to right inside an Arabic sentence. */
const leftToRight = (text: string) => `\u2066${text}\u2069`;
const seatList = (problem: Problem) => (problem.unavailable ?? []).map(leftToRight).join(' ');

/** "57 seconds", with the right word for the number in both languages. */
function wait(language: Language, time = 60, unit: 'second' | 'minute' = 'second'): string {
  return new Intl.NumberFormat(LOCALES[language], { style: 'unit', unit, unitDisplay: 'long' }).format(time);
}

const problems: Record<Language, Record<string, string | ((problem: Problem, holdMinutes?: number) => string)>> = {
  en: {
    INVALID_REQUEST: 'This request is not valid. Check your name and your choice, then try again.',
    SEAT_UNAVAILABLE: (problem) => `Someone was faster. Not free any more: ${seatList(problem)}. Nothing was held, so choose again.`,
    ACTIVE_HOLD_EXISTS: 'You already have a hold. Confirm or cancel it first.',
    IDEMPOTENCY_KEY_REUSED: 'This does not match the request sent before. Please try again.',
    RATE_LIMITED: (problem) => `Too many tries. You can try again in ${wait('en', problem.waitSeconds)}.`,
    HOLD_NOT_FOUND: 'This hold does not exist, or it belongs to someone else.',
    HOLD_EXPIRED: (_, holdMinutes) =>
      `The time is over. Your hold expired and the seats were released.${holdMinutes ? ` A hold lasts ${wait('en', holdMinutes, 'minute')}.` : ''}`,
    HOLD_NOT_ACTIVE: 'This hold was already confirmed or cancelled, or its time is over.',
    ALREADY_ON_WAITLIST: 'You are already on the waitlist for this section.',
    EVENT_NOT_FOUND: 'This event does not exist.',
    ENTRY_NOT_FOUND: 'This place on the waitlist does not exist.',
    ENTRY_NOT_WAITING: 'You already got an offer for this place on the waitlist.',
    SERVER_BUSY: 'The server is very busy right now. Nothing was changed. Please try again in a moment.',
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
    HOLD_EXPIRED: (_, holdMinutes) =>
      `انتهى الوقت. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.${holdMinutes ? ` مدة الحجز المؤقت ${wait('ar', holdMinutes, 'minute')}.` : ''}`,
    HOLD_NOT_ACTIVE: 'هذا الحجز المؤقت مؤكد أو ملغى بالفعل، أو انتهت مدته.',
    ALREADY_ON_WAITLIST: 'أنت بالفعل في قائمة الانتظار لهذا القسم.',
    EVENT_NOT_FOUND: 'هذه الفعالية غير موجودة.',
    ENTRY_NOT_FOUND: 'هذا الدور في قائمة الانتظار غير موجود.',
    ENTRY_NOT_WAITING: 'حصلت بالفعل على عرض مقابل هذا الدور في قائمة الانتظار.',
    SERVER_BUSY: 'الخادم مشغول جدًا الآن. لم يتغير شيء. حاول مرة أخرى بعد قليل.',
    INTERNAL_ERROR: 'حدث خطأ من جهتنا. حاول مرة أخرى.',
    NO_ANSWER: 'لا يوجد رد من الخادم. تحقق من اتصالك ثم حاول مرة أخرى.',
  },
};

/** A clear message for an error code. An unknown code gets the general message. `holdMinutes` comes from GET /rules. */
export function explain(language: Language, problem: Problem, holdMinutes?: number): string {
  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR;
  return typeof message === 'function' ? message(problem, holdMinutes) : message;
}
