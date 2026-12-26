import { texts } from '../../../shared/texts.ts';
import { countdown, type Language } from '../../../shared/time.ts';
import type { Me } from '../api/booking-api.ts';
import { useNow } from '../hooks/use-now.ts';
import { SeatIds } from './seat-ids.tsx';

interface HoldPanelProps {
  language: Language;
  hold: NonNullable<Me['activeHold']>;
  clockOffset: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function HoldPanel({ language, hold, clockOffset, busy, onConfirm, onCancel }: HoldPanelProps) {
  const t = texts[language];
  const msLeft = Date.parse(hold.expiresAt) - (useNow() + clockOffset);
  return (
    <section className={hold.fromWaitlist ? 'panel offer' : 'panel'} role="status">
      <h2>{hold.fromWaitlist ? t.offerTitle : t.yourHold}</h2>
      <p>
        {t.seats}: <SeatIds ids={hold.seatIds} />
      </p>
      <p>
        {t.timeLeft}: <strong className="countdown">{countdown(msLeft)}</strong>
      </p>
      <button onClick={onConfirm} disabled={busy || msLeft <= 0}>
        {t.confirm}
      </button>{' '}
      <button onClick={onCancel} disabled={busy || msLeft <= 0} className="quiet">
        {t.cancel}
      </button>
    </section>
  );
}
