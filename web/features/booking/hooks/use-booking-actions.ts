import { useEffect, useRef, useState } from 'react';
import type { Answer } from '../../../shared/api-client.ts';
import type { Problem } from '../../../shared/problems.ts';
import { cancelHold, confirmHold, holdSeats, joinWaitlist, leaveWaitlist, type Me } from '../api/booking-api.ts';
import { Attempts } from '../model/attempt.ts';
import { ranOut } from '../model/ran-out.ts';

/** Everything the user can do, one action at a time. `failure` says what went wrong last, or that a hold ran out. */
export function useBookingActions(user: string, me: Me | undefined, refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ problem: Problem; since: number } | null>(null);
  const attempts = useRef(new Attempts());
  const lastHold = useRef<Me['activeHold']>(null);

  // Tell the user when a hold ran out. Otherwise it would just disappear.
  useEffect(() => {
    if (!me) return;
    const before = lastHold.current;
    lastHold.current = me.activeHold;
    if (ranOut(before, me)) setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
  }, [me]);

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
  function actOnce(request: unknown[], send: (key: string) => Promise<Answer<unknown>>) {
    return act(async () => {
      const answer = await send(attempts.current.keyFor(JSON.stringify(request)));
      attempts.current.finished(answer.status);
      return answer;
    });
  }

  return {
    busy,
    failure,
    hold: (seatIds: string[]) => actOnce(['hold', seatIds], (key) => holdSeats(user, seatIds, key)),
    confirm: (holdId: string) => actOnce(['confirm', holdId], (key) => confirmHold(user, holdId, key)),
    cancel: (holdId: string) =>
      act(async () => {
        const answer = await cancelHold(user, holdId);
        if (answer.ok) lastHold.current = null; // it did not run out, even if its time ends right now
        return answer;
      }),
    join: (section: string, count: number) => act(() => joinWaitlist(user, section, count)),
    leave: (entryId: string) => act(() => leaveWaitlist(user, entryId)),
  };
}
