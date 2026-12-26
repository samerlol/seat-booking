import { Fragment, useEffect, useState, type FormEvent } from 'react';
import type { Me, Seat, WaitlistEntry } from '../lib/api.ts';
import { explain, texts, type Problem } from '../lib/texts.ts';
import { countdown, type Language } from '../lib/time.ts';

export const MAX_SEATS = 6;

/** Seat ids stay left to right in Arabic too. */
export function SeatIds({ ids }: { ids: string[] }) {
  return ids.map((id) => (
    <Fragment key={id}>
      <bdi dir="ltr" className="seat-id">
        {id}
      </bdi>{' '}
    </Fragment>
  ));
}

/** Draws again four times a second, so a countdown is never more than a moment behind. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** An error message. After a 429 it counts down and disappears when the user may try again. */
export function ProblemMessage({ language, problem, since }: { language: Language; problem: Problem; since: number }) {
  const now = useNow();
  let shown = problem;
  if (problem.waitSeconds) {
    const waitSeconds = Math.ceil(problem.waitSeconds - (now - since) / 1000);
    if (waitSeconds <= 0) return null;
    shown = { ...problem, waitSeconds };
  }
  return (
    <p role="alert" className="problem">
      {explain(language, shown)}
    </p>
  );
}

export function NameForm({ language, name, onSave }: { language: Language; name: string; onSave: (name: string) => void }) {
  const t = texts[language];
  const [draft, setDraft] = useState(name);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim()) onSave(draft.trim());
  }
  return (
    <form onSubmit={submit} className="line">
      <label>
        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={50} dir="auto" required />
      </label>
      <button disabled={!draft.trim() || draft.trim() === name}>{t.saveName}</button>
    </form>
  );
}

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

interface SeatMapProps {
  language: Language;
  seats: Seat[];
  selected: string[];
  /** False while the user has a hold, because a user can only have one (R2). */
  canSelect: boolean;
  onToggle: (seatId: string) => void;
}

/** The seats of one section: 10 rows of 10. */
export function SeatMap({ language, seats, selected, canSelect, onToggle }: SeatMapProps) {
  const t = texts[language];
  const rows = Map.groupBy(seats, (seat) => seat.row);
  return [...rows].map(([row, rowSeats]) => (
    <div key={row} className="row">
      <span className="row-name">
        {t.row} {row}
      </span>
      {rowSeats.map(({ seatId, number, status }) => {
        const isSelected = selected.includes(seatId);
        const look = isSelected ? 'selected' : status;
        return (
          <button
            key={seatId}
            className={`seat ${look}`}
            aria-pressed={isSelected}
            aria-label={`${seatId} ${t[look]}`}
            title={seatId}
            disabled={!canSelect || status !== 'free' || (!isSelected && selected.length >= MAX_SEATS)}
            onClick={() => onToggle(seatId)}
          >
            {number}
          </button>
        );
      })}
    </div>
  ));
}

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
