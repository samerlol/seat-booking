import { useCallback, useEffect, useRef, useState } from 'react';
import type { Problem } from '../../../shared/problems.ts';
import { getEvent, getMe, getRules, getSeats, type EventInfo, type Me, type Rules, type Seat } from '../api/booking-api.ts';

const PAUSE_MS = 1_000;

export interface Booking {
  event: EventInfo;
  rules: Rules;
  seats: Seat[];
  me: Me;
  /** Add this to Date.now() to get the server's time. */
  clockOffset: number;
}

/** Reads the seat map and /me every second, the event and the rules once. Also gives a function to read right now. */
export function useBooking(user: string) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const event = useRef<EventInfo | null>(null);
  const rules = useRef<Rules | null>(null);
  const lastSent = useRef(0);

  const refresh = useCallback(async () => {
    const number = ++lastSent.current;
    const [info, numbers, seats, me] = await Promise.all([
      event.current ?? getEvent(user),
      rules.current ?? getRules(user),
      getSeats(user),
      getMe(user),
    ]);
    // A newer request was sent, for example after pressing Hold. This answer could be older than that.
    if (number !== lastSent.current) return;

    if ('ok' in info && info.ok) event.current = info.data;
    if ('ok' in numbers && numbers.ok) rules.current = numbers.data;
    const failed = [info, numbers, seats, me].find((answer) => 'ok' in answer && !answer.ok);
    setProblem(failed && 'problem' in failed ? failed.problem : null);
    if (event.current && rules.current && seats.ok && me.ok) {
      const clockOffset = Date.parse(me.data.serverTime) - Date.now();
      setBooking({ event: event.current, rules: rules.current, seats: seats.data, me: me.data, clockOffset });
    }
  }, [user]);

  useEffect(() => {
    let stopped = false;
    async function loop() {
      while (!stopped) {
        await refresh();
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
    }
    void loop();
    // Browsers slow down timers in hidden tabs, so catch up as soon as the tab is visible again.
    const onVisible = () => void (document.visibilityState === 'visible' && refresh());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      // The rule is about refs to elements. Here the newest number is the right one.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      lastSent.current++; // an answer for the old name must not arrive after the name changed
      document.removeEventListener('visibilitychange', onVisible);
      setBooking(null);
    };
  }, [refresh]);

  return { booking, problem, refresh };
}
