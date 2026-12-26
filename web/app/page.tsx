'use client';

import { useEffect, useRef, useState } from 'react';
import { call, type Answer } from '../lib/api.ts';
import { Attempts } from '../lib/attempt.ts';
import { texts, type Problem } from '../lib/texts.ts';
import { eventTime, type Language } from '../lib/time.ts';
import { HoldPanel, MAX_SEATS, NameForm, ProblemMessage, SeatIds, SeatMap, Waitlist } from './parts.tsx';
import { EVENT_ID, useBooking } from './use-booking.ts';

/** Reads the name and the language from local storage, which only exists in the browser. */
export default function Page() {
  const [saved, setSaved] = useState<{ name: string; language: Language } | null>(null);
  useEffect(() => {
    const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
    setSaved({ name: localStorage.getItem('name') ?? '', language });
  }, []);
  useEffect(() => {
    if (!saved) return;
    localStorage.setItem('name', saved.name);
    localStorage.setItem('language', saved.language);
    document.documentElement.lang = saved.language;
    document.documentElement.dir = saved.language === 'ar' ? 'rtl' : 'ltr';
    document.title = texts[saved.language].title;
  }, [saved]);
  if (!saved) return null;

  const { name, language } = saved;
  const t = texts[language];
  return (
    <main>
      <header className="line">
        <h1>{t.title}</h1>
        <button className="quiet" onClick={() => setSaved({ name, language: language === 'en' ? 'ar' : 'en' })}>
          {t.otherLanguage}
        </button>
      </header>
      <NameForm language={language} name={name} onSave={(newName) => setSaved({ name: newName, language })} />
      {/* The key starts everything again for another name, so nothing of the last user stays. */}
      {name ? <BookingPage key={name} user={name} language={language} /> : <p>{t.nameFirst}</p>}
    </main>
  );
}

function BookingPage({ user, language }: { user: string; language: Language }) {
  const t = texts[language];
  const { booking, problem: connectionProblem, refresh } = useBooking(user);
  const [choice, setChoice] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ problem: Problem; since: number } | null>(null);
  const attempts = useRef(new Attempts());
  const lastHold = useRef<{ holdId: string; expiresAt: string } | null>(null);
  const endedByUser = useRef('');

  // Tell the user when a hold ran out. Otherwise it would just disappear.
  useEffect(() => {
    if (!booking) return;
    const before = lastHold.current;
    lastHold.current = booking.me.activeHold;
    const isOver = before && Date.parse(before.expiresAt) <= Date.parse(booking.me.serverTime);
    if (isOver && !booking.me.activeHold && before.holdId !== endedByUser.current) {
      setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
    }
  }, [booking]);

  if (!booking) {
    return connectionProblem ? (
      <ProblemMessage language={language} problem={connectionProblem} since={0} />
    ) : (
      <p>{t.loading}</p>
    );
  }
  const { event, seats, me, clockOffset } = booking;
  const hold = me.activeHold;
  // A chosen seat that someone else took leaves the choice by itself.
  const isFree = new Set(seats.filter((seat) => seat.status === 'free').map((seat) => seat.seatId));
  const selected = hold ? [] : choice.filter((seatId) => isFree.has(seatId));

  /** Sends a request, shows what went wrong, and reads the new state at once. */
  async function act(send: () => Promise<Answer<unknown>>): Promise<Answer<unknown>> {
    setBusy(true);
    setFailure(null);
    const answer = await send();
    if (!answer.ok) setFailure({ problem: answer.problem, since: Date.now() });
    await refresh();
    setBusy(false);
    return answer;
  }

  /** For hold and confirm: sends an Idempotency-Key, so pressing again after a lost answer is safe. */
  function actOnce(path: string, body?: { seatIds: string[] }) {
    return act(async () => {
      const key = attempts.current.keyFor(JSON.stringify([path, body]));
      const answer = await call(user, 'POST', path, { body, key });
      attempts.current.finished(answer.status);
      return answer;
    });
  }

  async function holdSeats() {
    const answer = await actOnce(`/events/${EVENT_ID}/holds`, { seatIds: selected });
    if (answer.ok) setChoice([]);
  }
  function confirm(holdId: string) {
    endedByUser.current = holdId;
    return actOnce(`/holds/${holdId}/confirm`);
  }
  function cancel(holdId: string) {
    endedByUser.current = holdId;
    return act(() => call(user, 'DELETE', `/holds/${holdId}`));
  }

  const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const problem = failure ?? (connectionProblem && { problem: connectionProblem, since: 0 });
  return (
    <>
      <h2>
        <bdi>{event.name}</bdi>
      </h2>
      <p>{eventTime(event.startsAt, event.timezone, viewerZone, language)}</p>

      <div className="now">
        {problem && <ProblemMessage language={language} {...problem} />}
        {hold ? (
          <HoldPanel
            language={language}
            hold={hold}
            clockOffset={clockOffset}
            busy={busy}
            onConfirm={() => confirm(hold.holdId)}
            onCancel={() => cancel(hold.holdId)}
          />
        ) : (
          <section className="panel">
            {selected.length === 0 ? (
              t.choose
            ) : (
              <>
                {t.selected} ({selected.length}/{MAX_SEATS}): <SeatIds ids={selected} />
              </>
            )}{' '}
            <button onClick={holdSeats} disabled={busy || selected.length === 0}>
              {t.hold}
            </button>
          </section>
        )}
      </div>

      <section>
        <h2>{t.bookings}</h2>
        {me.bookings.length === 0 && <p>{t.noBookings}</p>}
        <ul>
          {me.bookings.map(({ bookingId, seatIds }) => (
            <li key={bookingId}>
              <SeatIds ids={seatIds} />
            </li>
          ))}
        </ul>
      </section>

      <p className="legend">
        {(['free', 'selected', 'held', 'booked', 'mine'] as const).map((look) => (
          <span key={look}>
            <span className={`seat ${look}`} /> {t[look]}
          </span>
        ))}
      </p>
      <div className="sections">
        {event.sections.map((section) => {
          const inSection = seats.filter((seat) => seat.section === section);
          return (
            <section key={section} className="panel">
              <h2>{t.section(section)}</h2>
              <SeatMap
                language={language}
                seats={inSection}
                selected={selected}
                canSelect={!hold && !busy}
                onToggle={(seatId) =>
                  setChoice(selected.includes(seatId) ? selected.filter((id) => id !== seatId) : [...selected, seatId])
                }
              />
              <h3>{t.waitlist}</h3>
              <Waitlist
                language={language}
                entry={me.waitlist.find((entry) => entry.section === section)}
                freeSeats={inSection.filter((seat) => seat.status === 'free').length}
                busy={busy}
                onJoin={(count) => act(() => call(user, 'POST', `/events/${EVENT_ID}/waitlist`, { body: { section, count } }))}
                onLeave={(entryId) => act(() => call(user, 'DELETE', `/waitlist/${entryId}`))}
              />
            </section>
          );
        })}
      </div>
    </>
  );
}
