import { useState } from 'react';
import { MAX_SEATS } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import type { WaitlistEntry } from '../../booking/api/booking-api.ts';

interface WaitlistProps {
  language: Language;
  entry: WaitlistEntry | undefined;
  freeSeats: number;
  busy: boolean;
  onJoin: (count: number) => void;
  onLeave: (entryId: string) => void;
}

/** The waitlist of one section: join it, see your place, or read what happened to your offer. */
export function Waitlist({ language, entry, freeSeats, busy, onJoin, onLeave }: WaitlistProps) {
  const t = texts[language];
  const [count, setCount] = useState(1);

  if (entry?.status === 'waiting') {
    return (
      <div className="waitlist">
        {t.position}: <strong>{entry.position}</strong> ({t.seatCount}: {entry.count}){' '}
        <button className="quiet" disabled={busy} onClick={() => onLeave(entry.entryId)}>
          {t.leave}
        </button>
        {freeSeats >= entry.count && <p>{t.freeNow}</p>}
      </div>
    );
  }
  if (entry?.offer?.status === 'active') return <p className="waitlist">{t.offerOpen}</p>;
  return (
    <div className="waitlist">
      {entry && <p>{t.offerExpired}</p>}
      <label>
        {t.seatCount}{' '}
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: MAX_SEATS }, (_, i) => (
            <option key={i + 1}>{i + 1}</option>
          ))}
        </select>
      </label>{' '}
      <button className="quiet" disabled={busy} onClick={() => onJoin(count)}>
        {t.join}
      </button>
    </div>
  );
}
