import { useState } from 'react';
import { texts } from '../../../shared/texts.ts';
import { eventTime, type Language } from '../../../shared/time.ts';
import { Waitlist } from '../../waitlist/components/waitlist.tsx';
import { useBookingActions } from '../hooks/use-booking-actions.ts';
import { useBooking } from '../hooks/use-booking.ts';
import { BookingsList } from './bookings-list.tsx';
import { HoldPanel } from './hold-panel.tsx';
import { ProblemMessage } from './problem-message.tsx';
import { SeatMap } from './seat-map.tsx';
import { SelectionPanel } from './selection-panel.tsx';

export function BookingPage({ user, language }: { user: string; language: Language }) {
  const t = texts[language];
  const { booking, problem: connectionProblem, refresh } = useBooking(user);
  const [choice, setChoice] = useState<string[]>([]);
  const actions = useBookingActions(user, booking?.me, refresh);

  if (!booking) {
    return connectionProblem ? (
      <ProblemMessage language={language} problem={connectionProblem} since={0} />
    ) : (
      <p>{t.loading}</p>
    );
  }
  const { event, rules, seats, me, clockOffset } = booking;
  const { busy } = actions;
  const hold = me.activeHold;
  // A chosen seat that someone else took leaves the choice by itself.
  const isFree = new Set(seats.filter((seat) => seat.status === 'free').map((seat) => seat.seatId));
  const selected = hold ? [] : choice.filter((seatId) => isFree.has(seatId));

  async function holdSelected() {
    const answer = await actions.hold(selected);
    if (answer.ok) setChoice([]);
  }

  const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const problem = actions.failure ?? (connectionProblem && { problem: connectionProblem, since: 0 });
  return (
    <>
      <h2>
        <bdi>{event.name}</bdi>
      </h2>
      <p>{eventTime(event.startsAt, event.timezone, viewerZone, language)}</p>

      <div className="now">
        {problem && <ProblemMessage language={language} {...problem} holdMinutes={rules.holdMinutes} />}
        {hold ? (
          <HoldPanel
            language={language}
            hold={hold}
            clockOffset={clockOffset}
            busy={busy}
            onConfirm={() => actions.confirm(hold.holdId)}
            onCancel={() => actions.cancel(hold.holdId)}
          />
        ) : (
          <SelectionPanel
            language={language}
            selected={selected}
            maxSeats={rules.maxSeatsPerHold}
            busy={busy}
            onHold={holdSelected}
          />
        )}
      </div>

      <BookingsList language={language} bookings={me.bookings} />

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
                maxSeats={rules.maxSeatsPerHold}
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
                maxSeats={rules.maxSeatsPerHold}
                busy={busy}
                onJoin={(count) => actions.join(section, count)}
                onLeave={actions.leave}
              />
            </section>
          );
        })}
      </div>
    </>
  );
}
