import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import type { Me } from '../api/booking-api.ts';
import { SeatIds } from './seat-ids.tsx';

export function BookingsList({ language, bookings }: { language: Language; bookings: Me['bookings'] }) {
  const t = texts[language];
  return (
    <section>
      <h2>{t.bookings}</h2>
      {bookings.length === 0 && <p>{t.noBookings}</p>}
      <ul>
        {bookings.map(({ bookingId, seatIds }) => (
          <li key={bookingId}>
            <SeatIds ids={seatIds} />
          </li>
        ))}
      </ul>
    </section>
  );
}
