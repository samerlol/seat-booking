export type Language = 'en' | 'ar';

// "nu-latn" gives the digits 0-9 in Arabic too, to match the seat ids.
export const LOCALES: Record<Language, string> = { en: 'en-GB', ar: 'ar-JO-u-nu-latn' };

/** For example "Sun 20 June, 21:00 (Asia/Amman 20:00)": the viewer's time, then the time at the event. */
export function eventTime(startsAt: string, eventZone: string, viewerZone: string, language: Language): string {
  const inZone = (timeZone: string) => {
    const parts = new Intl.DateTimeFormat(LOCALES[language], {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(startsAt));
    // Browsers put different words and commas between the parts, so we join them ourselves.
    return Object.fromEntries(parts.map((part) => [part.type, part.value]));
  };
  const viewer = inZone(viewerZone);
  const event = inZone(eventZone);
  const comma = language === 'ar' ? '،' : ',';
  return (
    `${viewer.weekday} ${viewer.day} ${viewer.month}${comma} ${viewer.hour}:${viewer.minute} ` +
    `(${eventZone} ${event.hour}:${event.minute})`
  );
}

/** Rounds up, so that 0:00 means the time is really over. */
export function countdown(msLeft: number): string {
  const seconds = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
