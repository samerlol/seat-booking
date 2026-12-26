import type { Pool } from 'pg';
import { API_1, API_2 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { hold } from './support/holds';

describe('T4: one user sends 15 hold requests at once, spread over both APIs', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('exactly 10 are accepted and the other 5 get 429', async () => {
    const eventId = await newEvent(db);
    const sara = uniqueId('sara');
    // 8 go to one API and 7 to the other. Each API alone sees fewer than 10, so only a shared count can work.
    const replies = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        hold(eventId, sara, [`A-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`], i % 2 === 0 ? API_1 : API_2),
      ),
    );

    // "Accepted" means not refused by the limit. A user can only have one active hold (R2, decision 5).
    const outcomes: Record<string, number> = {};
    for (const reply of replies) {
      const outcome = `${reply.status} ${reply.body.error?.code ?? 'held'}`;
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    }
    expect(outcomes).toEqual({ '201 held': 1, '409 ACTIVE_HOLD_EXISTS': 9, '429 RATE_LIMITED': 5 });

    for (const reply of replies.filter(({ status }) => status === 429)) {
      expect(reply.headers.get('Retry-After')).toMatch(/^([1-9]|[1-5]\d|60)$/); // whole seconds, 1 to 60
    }
    expect(await findProblems(db, eventId)).toEqual([]);
  });
});
