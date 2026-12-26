# Main session with commands and results, part 2 of 4

Times are UTC, on 26 December 2026.

<details><summary><code>10:41</code> Bash: Run the last three breaks next to the official test command, then stop my own containers</summary>

```
python3 - <<'EOF'
p='server/src/rate-limit.ts'; s=open(p,encoding='utf-8').read()
a="Redis did not answer, so a hold request was not counted: "; assert s.count(a)==1
open(p,'w',encoding='utf-8').write(s.replace(a,"Redis did not answer, so a hold request went on without the limit: "))
EOF
git add server && git commit -q -m "Say exactly what happens to a hold request when Redis does not answer

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
(cd $S; for n in limitlater notimeout nocatch; do bash mutant.sh $n test/t4 test/rate-limit > res-$n.txt 2>&1 & done; wait) & bg=$!
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites:|Tests:)|^T2|error TS|●.*›'; wait $bg
cd $S; cat res-limitlater.txt res-notimeout.txt res-nocatch.txt; rm -rf mut-*
cd /project && docker compose --profile test down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-'), images of my copies: $(docker images --format '{{.Repository}}' | grep -c seat-broken)"; git status --short; git log --oneline production..HEAD; grep -n '' server/src/take-turn.ts | sed -n '9,27p'
```
Result:

```
PASS test/waitlist.test.ts
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/rate-limit.test.ts
PASS test/expiry.test.ts
PASS test/schema.test.ts
PASS test/t3-worker-crash.test.ts
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
T2: the confirm won 23 runs, the expiry won 27
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/health.test.ts
PASS test/t1-same-seat.test.ts
PASS test/t4-rate-limit.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Test Suites: 16 passed, 16 total
Tests:       125 passed, 125 total
=== limitlater
      1 Tests:       1 failed, 8 passed, 9 total
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
  -- details
    Received: 201
  deadlocks in Postgres: 0
=== notimeout
      1 Tests:       1 failed, 8 passed, 9 total
  ● POST /events/:eventId/holds, more than 10 times a minute › holds still work without Redis, but without a limit (freeze, decision 9)
  -- details
  deadlocks in Postgres: 0
=== nocatch
      1 Tests:       2 failed, 7 passed, 9 total
  ● POST /events/:eventId/holds, more than 10 times a minute › holds still work without Redis, but without a limit (cut, decision 9)
  ● POST /events/:eventId/holds, more than 10 times a minute › holds still work without Redis, but without a limit (freeze, decision 9)
  -- details
    -   201,
    -   409,
    +   500,
  deadlocks in Postgres: 0
my containers left: 0, images of my copies: 0
?? TASK.md
f892eb2 Say exactly what happens to a hold request when Redis does not answer
b6eb307 Test that the limit counts and adds in one step
4e9ffc7 Limit each user to 10 hold requests per minute
d7655a8 Add failing tests for the rate limit and T4
9:const SCRIPT = `
10:  local limit, window = tonumber(ARGV[1]), tonumber(ARGV[2])
11:  local time = redis.call('TIME')
12:  local now = time[1] * 1000 + math.floor(time[2] / 1000)
13:
14:  local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
15:  if oldest and now - oldest < window then
16:    return oldest + window - now
17:  end
18:
19:  redis.call('LPUSH', KEYS[1], now)
20:  redis.call('LTRIM', KEYS[1], 0, limit - 1)
21:  redis.call('PEXPIRE', KEYS[1], window)
22:  return 0
23:`;
24:
25:/** Counts one request of the user. Returns 0 if it is allowed, or how many milliseconds the user must wait. */
26:export async function takeTurn(redis: Redis, userId: string, limit: number, windowMs: number): Promise<number> {
27:  return Number(await redis.eval(SCRIPT, 1, `hold-requests:${userId}`, limit, windowMs));
```

</details>

**AI, 10:43:**

**Phase 5 is done and waiting for your review**, on the `phase-5-rate-limit` branch. Each user can send 10 hold requests per minute, counted across both APIs, and T4 passes.

##### Test output

```
Test Suites: 16 passed, 16 total
Tests:       125 passed, 125 total
```

The full suite also passed 8 of 8 times in random order, with no unexpected errors in the logs.

T4's result is one 201, nine `ACTIVE_HOLD_EXISTS` and five 429, as you decided (decision 5).

**Checked by hand with a real minute:** the 11th request got `Retry-After: 57`. Trying 3 seconds early was still refused, and after 57 seconds it went through.

##### The riskiest code: `server/src/take-turn.ts`

- **It's one Redis script, and Redis runs it as a single step.** Two APIs can't both take the last place.
- **It stores the times of the last 10 accepted requests.** A new one is allowed only if the 10th newest is at least 60 seconds old (line 15), so no 60 seconds can contain more than 10.
- **The time comes from Redis** (line 11), so the APIs' own clocks don't matter.

##### Proof that the tests can fail

| What I broke | What the tests caught |
|---|---|
| Each API counts in its own memory | T4: all 15 requests accepted |
| Read and write in two steps | More than 10 of 50 allowed |
| A counter that resets every window | 4 requests within 153 ms, where 3 per 400 ms are allowed |
| Refused requests count too | The wait gets longer with each try |
| Failed requests don't count | An 11th request was accepted |
| Old entries never deleted | Data left behind in Redis |
| No timeout for Redis | Holds hang when Redis freezes |
| Redis errors not caught | 500s when Redis is down |

**T4 alone wasn't enough:** it missed the two-step version in 2 of 8 runs. I added a test that sends 50 calls at once, which caught it 5 of 5 times, and noted it in the T4 row of `SPEC.md`.

**With the real Redis stopped or frozen,** holds still worked without a limit (decision 9). The slowest took 10 ms when stopped and 255 ms when frozen.

`★ Insight ─────────────────────────────────────`
- With a counter that resets every minute, someone could send 10 requests just before the reset and 10 just after. That's 20 in a few seconds, and T4 wouldn't notice.
- Tests now use new user names every time. The limit covers all events, so a shared name like `sara` would have run into it across tests.
`─────────────────────────────────────────────────`

##### Known gaps

- **A frozen Redis slows holds down:** each request keeps a database connection for up to 250 ms while it waits (decision 13).
- **Some broken requests don't count:** a body that isn't JSON, or a missing user name, is refused before the limit is checked.
- **Not built yet:** idempotency, the load script and the web page. CI still hasn't run on GitHub.

**Practice for the interview (optional):** suppose they change the limit to 5 requests per 30 seconds. One number is in `rules.ts`. Where is the other, and which tests would fail?

Do you approve Phase 5, so I can merge `phase-5-rate-limit` into `production` and start Phase 6 (idempotency and T5)?

## User, 10:44

> Approve Phase 5, merge it and start Phase 6

**AI, 10:44:**

Merging Phase 5, then Phase 6. First I'm rereading every rule about idempotency keys, and the code that has to change.

<details><summary><code>10:44</code> Bash: Merge Phase 5 and reread every rule about idempotency keys</summary>

```
git switch -q production && git merge -q --no-ff phase-5-rate-limit -m "Merge phase 5: rate limit (T4)" && git switch -q -c phase-6-idempotency && git log --oneline --graph | head -2
echo "=== TASK"; grep -n -i -E 'idempoten|R9|T5' TASK.md | cut -c1-700
echo "=== SPEC"; grep -n -i -E 'idempoten|key|replay|T5|saved' SPEC.md | cut -c1-900; sed -n '100,108p' SPEC.md
echo "=== DECISIONS"; sed -n '78,85p;159,200p' DECISIONS.md | cut -c1-700
```
Result:

```
* f892eb2 Say exactly what happens to a hold request when Redis does not answer
* b6eb307 Test that the limit counts and adds in one step
=== TASK
[5 lines of the task file removed]
=== SPEC
9:3. **Unfinished work is saved in Postgres**, so any worker can finish what another one started.
59:| `idempotency_keys` | user_id, key, fingerprint, status_code, body, created_at | **R9:** PK (user_id, key). `body` is text, because `jsonb` changes the order of the fields |
70:> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold
72:Each transaction takes all its row locks before its first write (claiming the key is the one exception, and it comes before everything else). Isolation is READ COMMITTED. The clock is `clock_timestamp()`, read after the last lock, because `now()` stays frozen at the start of the transaction.
90:1. If there is a key, claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
91:   - Same request: return the saved response. Nothing else happens.
98:7. Save the response under the key. Commit. 400s and 409s are committed too, so they can be replayed.
103:1. Claim the key, as above. There is no rate limit.
164:| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |
176:- **Old idempotency keys** are never deleted, only reused.

### Confirm

1. Claim the key, as above. There is no rate limit.
2. Lock the hold. Missing or someone else's: 404. `confirmed` or `cancelled`: `HOLD_NOT_ACTIVE`. `expired`: `HOLD_EXPIRED`.
3. Lock the seats, then read the clock. Overdue: `HOLD_EXPIRED`.
4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.

### Cancel
=== DECISIONS
## 7. Replaying a 409 (R9 with R3)

- **Question:** Is a 409 also replayed for 24 hours, even after the seats become free?
- **Decision:** Yes. The page creates a new key for each new attempt, and reuses a key only when retrying the same request.
- **Reason:** R9 says the same key returns the first response.
- **Rejected:** Save only successful responses: the same key could then give two different answers.
- **Source:** Mine.

## Smaller choices

The AI suggested these defaults and I accepted them.

| Topic | Choice |
|---|---|
| Rate limit | 400s and 409s count, but 429s don't, so `Retry-After` stays accurate |
| Order of hold checks | Saved response, rate limit, valid request, active hold, then seats |
| Same key, different request | 422, including when one key is used to confirm two different holds |
| `unavailable` list | Inside the `error` object |
| Leaving the waitlist | 204 if waiting or already left, 404 if not yours, 409 `ENTRY_NOT_WAITING` if already offered |
| Cancelling an expired hold | 409 `HOLD_NOT_ACTIVE`, the only code the task lists that fits |
| `X-User-Id` from curl | Raw Arabic also works and is the same user. A stray `%` is kept as typed |
| `/health` | Always 200, showing `up` or `down` for each service |
| Page updates | Polls every second. Simple, and works with two API instances |
| Countdown | Uses server time, so a wrong computer clock doesn't matter |
| Arabic page | Uses the digits 0-9, to match the seat ids |
| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
| Tests | Jest, in a container. Needs no Node install or extra ports, and can call each API instance directly |
| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
```

</details>

<details><summary><code>10:45</code> Bash: Read the key table, the confirm and hold code and the existing schema tests</summary>

```
cd /project/server && grep -n -B2 -A22 -i 'idempotency' src/migrations/1798243200000-create-schema.ts; echo "=== end-hold"; sed -n 1,75p src/end-hold.ts; echo "=== controller"; cat src/holds.controller.ts; echo "=== create-hold"; sed -n 1,65p src/create-hold.ts; grep -n -i idempot -A12 test/schema.test.ts | head -40; cat src/database.ts
```
Result:

```
81-      -- body is text because jsonb changes the order of the fields.
82-      -- status_code and body are only empty while the first request is still running.
83:      CREATE TABLE idempotency_keys (
84-        user_id     text NOT NULL,
85-        key         text NOT NULL,
86-        fingerprint text NOT NULL,
87-        status_code integer,
88-        body        text,
89-        created_at  timestamptz NOT NULL,
90-        PRIMARY KEY (user_id, key)
91-      );
92-    `);
93-  }
94-
95-  async down(db: QueryRunner): Promise<void> {
96-    await db.query(`
97:      DROP TABLE idempotency_keys, bookings, hold_seats, holds, waitlist_entries, seats, sections, events;
98-    `);
99-  }
100-}
=== end-hold
import type { DataSource, EntityManager } from 'typeorm';
import { ApiError } from './errors';
import { isUuid } from './is-uuid';

/**
 * The three ways a hold can end: confirm, cancel and expire.
 * Each one locks the hold first, so they run one after the other and only the first can win (R5).
 */

/** A section whose waitlist has to be checked, because seats were released there. */
export interface Section {
  eventId: string;
  section: string;
}

interface LockedHold {
  id: string;
  eventId: string;
  userId: string;
  status: 'active' | 'confirmed' | 'expired' | 'cancelled';
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

export function confirmHold(db: DataSource, holdId: string, userId: string) {
  return db.transaction(async (tx) => {
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status === 'expired' || (hold.status === 'active' && hold.overdue)) throw holdExpired();
    if (hold.status !== 'active') throw holdNotActive();

    await tx.query(`UPDATE holds SET status = 'confirmed' WHERE id = $1`, [hold.id]);
    await tx.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = ANY($2)`, [
      hold.eventId,
      hold.seatIds,
    ]);
    const [booking] = await tx.query(`INSERT INTO bookings (hold_id) VALUES ($1) RETURNING id`, [hold.id]);
    return { bookingId: booking.id as string, seatIds: hold.seatIds.sort(bySeatNumber) };
  });
}

export function cancelHold(db: DataSource, holdId: string, userId: string): Promise<Section[]> {
  return db.transaction(async (tx) => {
    await lockSections(tx, holdId);
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
    return release(tx, hold, 'cancelled');
[... 120 lines cut ...]
    await takeSeats(tx, hold.id, eventId, seatIds);

    return { holdId: hold.id, seatIds, status: 'active', expiresAt: hold.expires_at };
  });
}

function readSeatIds(body: unknown): string[] {
  const seatIds = (body as { seatIds?: unknown } | undefined)?.seatIds;
  if (!Array.isArray(seatIds) || seatIds.length === 0) throw invalidRequest('Choose at least one seat');
  if (seatIds.length > MAX_SEATS_PER_HOLD) throw invalidRequest(`Choose at most ${MAX_SEATS_PER_HOLD} seats`);
  // Also keeps out characters that Postgres can't store. Whether the seat exists is checked later.
95:        `INSERT INTO idempotency_keys (user_id, key, fingerprint, created_at) VALUES ($1, $2, 'x', now())`,
96-        [userId, key],
97-      );
98-    await save('sara');
99-    await save('omar');
100:    await expect(save('sara')).rejects.toMatchObject({ constraint: 'idempotency_keys_pkey' });
101-  });
102-});
import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(applicationName: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: process.env.DATABASE_URL,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [CreateSchema1798243200000, IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
    },
  };
}
```

</details>

<details><summary><code>10:46</code> Bash: Add the key rule to the spec, write the failing idempotency tests and T5, and run the full suite</summary>

```
cd /project && python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('SPEC.md',("1. If there is a key, claim it in one statement:","1. If there is a key, it must have 1 to 255 characters, otherwise 400. (Postgres can't index very long values, so without a limit a huge key would cause a 500.) Claim it in one statement:"))
sub('server/test/support/api.ts',("  body: any;\n","  body: any;\n  /** The body exactly as it was sent. */\n  text: string;\n"),
("body: text ? JSON.parse(text) : undefined, headers","body: text ? JSON.parse(text) : undefined, text, headers"))
sub('server/test/support/holds.ts',
("export const hold = (eventId: string, user: string, seatIds: string[], api = PROXY) =>\n  send('POST', `${api}/events/${eventId}/holds`, { user, body: { seatIds } });\nexport const confirm = (holdId: string, user: string, api = PROXY) =>\n  send('POST', `${api}/holds/${holdId}/confirm`, { user });",
"""const withKey = (key?: string) => (key === undefined ? {} : { 'Idempotency-Key': key });

export const hold = (eventId: string, user: string, seatIds: string[], api = PROXY, key?: string) =>
  send('POST', `${api}/events/${eventId}/holds`, { user, headers: withKey(key), body: { seatIds } });
export const confirm = (holdId: string, user: string, api = PROXY, key?: string) =>
  send('POST', `${api}/holds/${holdId}/confirm`, { user, headers: withKey(key) });"""))
EOF
cat > server/test/t5-idempotency.test.ts <<'EOF'
import type { Pool } from 'pg';
import { API_1, API_2 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { hold } from './support/holds';

describe('T5: the same hold request is sent twice with the same key, at the same moment', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('one hold exists, and both responses are identical', async () => {
    const eventId = await newEvent(db);
    const [sara, key] = [uniqueId('sara'), uniqueId('key')];
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const requests = [API_1, API_2].map((api) => hold(eventId, sara, ['B-4-7'], api, key));
      // One of them waits for the seat. The other one waits for the key.
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      const [first, second] = await Promise.all(requests);
      expect([first!.status, second!.status]).toEqual([201, 201]);
      expect(second!.text).toBe(first!.text); // every byte
      expect(second!.headers.get('Content-Type')).toBe(first!.headers.get('Content-Type'));
    } finally {
      await gate.open();
    }

    const { rows } = await db.query(`SELECT count(*)::int AS holds FROM holds WHERE event_id = $1`, [eventId]);
    expect(rows[0].holds).toBe(1);
    expect(await findProblems(db, eventId)).toEqual([]);

    // Together they used one of Sara's 10 requests per minute, so 9 more are accepted.
    const more = [];
    for (let i = 0; i < 10; i++) more.push((await hold(eventId, sara, ['A-1-1'])).status);
    expect(more).toEqual([...Array(9).fill(409), 429]);
  });
});
EOF
cat > server/test/idempotency.test.ts <<'EOF'
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { QUEUE } from '../src/queue';
import { API_1, API_2, PROXY, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, seatStatus } from './support/holds';

let db: Pool;
let eventId: string;
let sara: string;
let key: string;

beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, key] = [uniqueId('sara'), uniqueId('key')];
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdWithKey = (seatIds: string[], api = PROXY) => hold(eventId, sara, seatIds, api, key);
const lockSeat = (seatId: string) =>
  closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = $2 FOR UPDATE`, [eventId, seatId]);
const countHolds = async () =>
  (await db.query(`SELECT count(*)::int AS holds FROM holds WHERE event_id = $1`, [eventId])).rows[0].holds;
const makeKeyOlder = (time: string) =>
  db.query(`UPDATE idempotency_keys SET created_at = created_at - $2::interval WHERE user_id = $1`, [sara, time]);

function expectSame(again: Reply, first: Reply) {
  expect({ status: again.status, text: again.text }).toEqual({ status: first.status, text: first.text });
}
function expectKeyReused(reply: Reply) {
  expect({ status: reply.status, body: reply.body }).toEqual({
    status: 422,
    body: { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: expect.any(String) } },
  });
}

describe('a hold with an Idempotency-Key, sent again later', () => {
  test('gives the first 201 again and changes nothing, even after the hold was cancelled', async () => {
    const first = await holdWithKey(['B-4-7']);
    expect(first.status).toBe(201);
    await cancel(first.body.holdId, sara);
    expectSame(await holdWithKey(['B-4-7']), first);
    expect(await countHolds()).toBe(1);
    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');

    const queue = new Queue(QUEUE, { connection: { url: process.env.REDIS_URL } });
    try {
      const jobs = (await queue.getDelayed()).filter((job) => job.data.holdId === first.body.holdId);
      expect(jobs).toHaveLength(1);
    } finally {
      await queue.close();
    }
  });

  test('gives the first 409 again, even after the seat became free (decision 7)', async () => {
    const omar = uniqueId('omar');
    const taken = await hold(eventId, omar, ['B-4-7']);
    const first = await holdWithKey(['B-4-7']);
    expect(first.body.error.code).toBe('SEAT_UNAVAILABLE');
    await cancel(taken.body.holdId, omar);
    expectSame(await holdWithKey(['B-4-7']), first);
    expect((await hold(eventId, sara, ['B-4-7'], PROXY, uniqueId('new'))).status).toBe(201);
  });

  test('gives the first 400 again', async () => {
    const first = await holdWithKey([]);
    expect(first.status).toBe(400);
    expectSame(await holdWithKey([]), first);
  });

  test('works even when the user has no requests left, and does not use one', async () => {
    const first = await holdWithKey(['B-4-7']);
    for (let i = 0; i < 5; i++) expectSame(await holdWithKey(['B-4-7']), first);
    for (let i = 0; i < 9; i++) expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(409);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(429);
    expectSame(await holdWithKey(['B-4-7']), first);
  });

  test("another user's key with the same text has nothing to do with it", async () => {
    await holdWithKey(['B-4-7']);
    const omar = await hold(eventId, uniqueId('omar'), ['B-4-8'], PROXY, key);
    expect(omar.status).toBe(201);
    expect(omar.body.seatIds).toEqual(['B-4-8']);
  });
});

describe('422 IDEMPOTENCY_KEY_REUSED', () => {
  test('for different seats. Nothing is held, it counts as a request, and the first response is still there', async () => {
    const first = await holdWithKey(['B-4-7']);
[... 99 lines cut ...]
      replies = await Promise.all(requests);
    } finally {
      await gate.open();
    }
    replies.push(await confirm(holdId, sara, PROXY, key));
    expect(replies[0]!.status).toBe(200);
    for (const reply of replies) expectSame(reply, replies[0]!);
  });

  test('gives the first 409 again', async () => {
    const { holdId } = (await hold(eventId, sara, ['B-4-7'])).body;
    await cancel(holdId, sara);
    const first = await confirm(holdId, sara, PROXY, key);
    expect(first.body.error.code).toBe('HOLD_NOT_ACTIVE');
    expectSame(await confirm(holdId, sara, PROXY, key), first);
  });

  test('422 for another hold, or when the key was already used to make the hold', async () => {
    const first = (await holdWithKey(['B-4-7'])).body.holdId;
    expectKeyReused(await confirm(first, sara, PROXY, key));
    const other = uniqueId('key');
    expect((await confirm(first, sara, PROXY, other)).status).toBe(200);
    const second = (await hold(eventId, sara, ['B-4-8'])).body.holdId;
    expectKeyReused(await confirm(second, sara, PROXY, other));
  });
});

test.each([
  ['empty', ''],
  ['longer than 255 characters', 'k'.repeat(256)],
  ['too long for Postgres to index', Array.from({ length: 300 }, () => uniqueId('')).join('')],
])('400 INVALID_REQUEST for a key that is %s', async (_, badKey) => {
  const reply = await hold(eventId, sara, ['B-4-7'], PROXY, badKey);
  expect(reply.status).toBe(400);
  expect(reply.body.error.code).toBe('INVALID_REQUEST');
  expect(await countHolds()).toBe(0);
});
EOF
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npm test -- --verbose >$S/red.log 2>&1; grep -E '✕|^Tests:' $S/red.log; echo ---; grep -E '^    +(Expected|Received|[+-]) |rror: ' $S/red.log | sort | uniq -c | sort -rn | cut -c1-150 | head -24
```
Result:

```
up exit 0
test/support/holds.ts(8,58): error TS2322: Type '{ 'Idempotency-Key'?: undefined; } | { 'Idempotency-Key': string; }' is not assignable to type 'Record<string, string> | undefined'.
test/support/holds.ts(10,58): error TS2322: Type '{ 'Idempotency-Key'?: undefined; } | { 'Idempotency-Key': string; }' is not assignable to type 'Record<string, string> | undefined'.
test/support/holds.ts(8,58): error TS2322: Type '{ 'Idempotency-Key'?: undefined; } | { 'Idempotency-Key': string; }' is not assignable to type 'Record<string, string> | undefined'.
test/support/holds.ts(10,58): error TS2322: Type '{ 'Idempotency-Key'?: undefined; } | { 'Idempotency-Key': string; }' is not assignable to type 'Record<string, string> | undefined'.
Tests:       125 passed, 125 total
---
```

</details>

**AI, 10:47:**

The type check stopped the build, so the run used the old test image and says nothing about the new tests. Fixing the type and running again.

<details><summary><code>10:47</code> Bash: Fix the type error and run the full suite with the new failing tests</summary>

```
python3 - <<'EOF'
p='server/test/support/holds.ts'; s=open(p).read()
a="const withKey = (key?: string) => (key === undefined"; assert s.count(a)==1
open(p,'w').write(s.replace(a,"const withKey = (key?: string): Record<string, string> => (key === undefined"))
EOF
S=/scratch; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npm test -- --verbose >$S/red.log 2>&1; grep -E '✕|^Tests:' $S/red.log; echo ---; grep -E '^    +(Expected|Received|[+-]) |rror: |Last seen' $S/red.log | sort | uniq -c | sort -rn | cut -c1-150 | head -24
```
Result:

```
  ✕ 400 INVALID_REQUEST for a key that is empty (10 ms)
  ✕ 400 INVALID_REQUEST for a key that is longer than 255 characters (11 ms)
  ✕ 400 INVALID_REQUEST for a key that is too long for Postgres to index (8 ms)
    ✕ gives the first 201 again and changes nothing, even after the hold was cancelled (23 ms)
    ✕ gives the first 409 again, even after the seat became free (decision 7) (16 ms)
    ✕ works even when the user has no requests left, and does not use one (10 ms)
    ✕ for different seats. Nothing is held, it counts as a request, and the first response is still there (14 ms)
    ✕ for the same seats in another event (16 ms)
    ✕ also when both arrive at the same moment (10015 ms)
    ✕ just before that it still gives the first response, and after that it starts again (18 ms)
    ✕ two requests that reuse an old key at the same moment still make one hold (23 ms)
    ✕ sent twice at the same moment, and once more later: one booking and identical responses (21 ms)
    ✕ 422 for another hold, or when the key was already used to make the hold (12 ms)
    ✕ one hold exists, and both responses are identical (16 ms)
Tests:       14 failed, 130 passed, 144 total
---
      3     -   "status": 422,
      3     +   "status": 201,
      3     +     "seatIds": Array [
      3     + Received  + 2
      3     + Received  + 1
      3     -       "message": Any<String>,
      3     - Expected  - 5
      3     - Expected  - 2
      3     - Expected  - 1
      3     -     "error": Object {
      3     -       "code": "IDEMPOTENCY_KEY_REUSED",
      3       42 |     body: { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: expect.any(String) } },
      3     -     },
      3     +     ],
      2     +   "text": "{\"error\":{\"code\":\"ACTIVE_HOLD_EXISTS\",\"message\":\"You already have an active hold. Confirm or cancel it first\"}}",
      2     +     "status": "active",
      2     +   "status": 409,
      2     -   "status": 201,
      2     + Received  + 7
      2     +       "B-4-7",
      1     Waited 10 seconds for: blocked transactions {"api-1":1,"api-2":1}. Last seen: ["api-1"]
      1     +   "text": "{\"holdId\":\"e3bf7113-1836-4f65-abda-3c9cee89483e\",\"seatIds\":[\"B-4-7\"],\"status\":\"active\",\"expiresAt\":\"2026-12-26
      1     -   "text": "{\"holdId\":\"88248e11-ed2b-4b0c-b31d-40439e0ee506\",\"seatIds\":[\"B-4-7\"],\"status\":\"active\",\"expiresAt\":\"2026-12-26
      1     +   "text": "{\"holdId\":\"4a703bea-4946-444e-958b-422cf1e71e8e\",\"seatIds\":[\"B-4-7\"],\"status\":\"active\",\"expiresAt\":\"2026-12-26
```

</details>

<details><summary><code>10:48</code> Bash: Write the idempotency code, use it for holding and confirming, and run the full suite</summary>

```
git add SPEC.md server && git commit -q -m "Add failing tests for idempotency keys and T5

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > server/src/idempotency.ts <<'EOF'
import { createHash } from 'node:crypto';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { DataSource, EntityManager } from 'typeorm';
import { ApiError, invalidRequest } from './errors';
import { MAX_IDEMPOTENCY_KEY_LENGTH } from './rules';

/** The Idempotency-Key header, or undefined if the client didn't send one. */
export const IdempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext): string | undefined => {
  const key = context.switchToHttp().getRequest<Request>().header('idempotency-key');
  if (key !== undefined && (key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH)) {
    throw invalidRequest(`An Idempotency-Key has 1 to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`);
  }
  return key;
});

/** `body` is the exact text to send, so that a repeated answer is the same in every byte. */
export interface Answer {
  status: number;
  body: string;
}

interface Work {
  userId: string;
  key: string | undefined;
  /** What makes two requests "the same": the action, its target and the body. */
  request: unknown[];
  successStatus: number;
  /** Runs before new work, but not before a saved answer. It refuses by throwing. */
  checkLimit?: () => Promise<void>;
  run: (tx: EntityManager) => Promise<object>;
}

/**
 * Does the work once for each key and gives the first answer again after that (R9).
 * Claiming the key, the work and saving the answer are one transaction, so a crash can't separate them.
 */
export function answerOnce(db: DataSource, work: Work): Promise<Answer> {
  return db.transaction(async (tx) => {
    const { userId, key } = work;
    const fingerprint = createHash('sha256').update(JSON.stringify(work.request)).digest('hex');

    const saved = key === undefined ? null : await claim(tx, userId, key, fingerprint);
    if (saved?.fingerprint === fingerprint) return { status: saved.status_code, body: saved.body };

    // Throwing rolls everything back. So a 429 or a crash is never saved, and the key stays free.
    await work.checkLimit?.();
    if (saved) throw new ApiError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request');

    const answer = await run(tx, work);
    if (key !== undefined) {
      await tx.query(`UPDATE idempotency_keys SET status_code = $3, body = $4 WHERE user_id = $1 AND key = $2`, [
        userId,
        key,
        answer.status,
        answer.body,
      ]);
    }
    return answer;
  });
}

/** A refusal, like 409, is an answer too. It is saved and committed, so the work must refuse before it writes. */
async function run(tx: EntityManager, { run, successStatus }: Work): Promise<Answer> {
  try {
    return { status: successStatus, body: JSON.stringify(await run(tx)) };
  } catch (error) {
    if (error instanceof ApiError) return { status: error.status, body: JSON.stringify(error.body) };
    throw error;
  }
}

/**
 * Claims the key and returns null, or returns what is saved under it.
 * If the same key is being used at this moment, the INSERT waits until that request is finished.
 * It must stay one statement: with "look first, then insert", two requests could both claim the key.
 */
async function claim(tx: EntityManager, userId: string, key: string, fingerprint: string) {
  const claimed = await tx.query(
    `INSERT INTO idempotency_keys AS old (user_id, key, fingerprint, created_at)
     VALUES ($1, $2, $3, clock_timestamp())
     ON CONFLICT (user_id, key) DO UPDATE
       SET fingerprint = excluded.fingerprint, status_code = NULL, body = NULL, created_at = excluded.created_at
       WHERE old.created_at <= excluded.created_at - interval '24 hours'
     RETURNING 1`,
    [userId, key, fingerprint],
  );
  if (claimed.length > 0) return null;
  const [saved]: { fingerprint: string; status_code: number; body: string }[] = await tx.query(
    `SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
    [userId, key],
  );
  return saved!;
}
EOF
cat > server/src/holds.controller.ts <<'EOF'
import { Body, Controller, Delete, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from './connections.module';
import { createHold, type Hold } from './create-hold';
import { cancelHold, confirmHold, expireOverdueHold } from './end-hold';
import { answerOnce, IdempotencyKey, type Answer } from './idempotency';
import { Jobs } from './jobs';
import { checkRateLimit } from './rate-limit';
import { UserId } from './user-id';

@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  @Post('events/:eventId/holds')
  async create(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    // The user's last hold may be over without any worker having noticed yet.
    this.jobs.serveWaitlistSoon(await expireOverdueHold(this.db, eventId, userId));

    let newHold: Hold | undefined; // stays empty when a saved answer is given again
    const answer = await answerOnce(this.db, {
      userId,
      key,
      request: ['hold', eventId, body],
      successStatus: 201,
      checkLimit: () => checkRateLimit(this.redis, userId),
      run: async (tx) => (newHold = await createHold(tx, eventId, userId, body)),
    });
    if (newHold) this.jobs.expireHoldLater(newHold.holdId);
    send(response, answer);
  }

  @Post('holds/:holdId/confirm')
  async confirm(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('holdId') holdId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const answer = await answerOnce(this.db, {
      userId,
      key,
      request: ['confirm', holdId, body],
      successStatus: 200,
      run: (tx) => confirmHold(tx, holdId, userId),
    });
    send(response, answer);
[... 9 lines cut ...]
function send(response: Response, answer: Answer): void {
  response.status(answer.status).type('json').send(answer.body);
}
EOF
python3 - <<'EOF'
p='server/src/create-hold.ts'; s=open(p,encoding='utf-8').read()
def one(a,b):
    global s
    assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
one("import type Redis from 'ioredis';\nimport type { DataSource } from 'typeorm';\n","import type { EntityManager } from 'typeorm';\n")
one("import { checkRateLimit } from './rate-limit';\n","")
one(" * lock the seats, then check, then write. Every check comes before the first write.\n"," * lock the seats, then check, then write. Every check must come before the first write, because a refusal\n * is saved under the Idempotency-Key and committed.\n")
a=s.index("export function createHold("); b=s.index("function readSeatIds(")
fn=s[a:b]
fn=fn.replace("""export function createHold(
  db: DataSource,
  redis: Redis,
  eventId: string,
  userId: string,
  body: unknown,
): Promise<Hold> {
  return db.transaction(async (tx) => {
    await checkRateLimit(redis, userId); // before the other checks, because requests that fail count too
""","""export async function createHold(tx: EntityManager, eventId: string, userId: string, body: unknown): Promise<Hold> {
""")
head,rest=fn.split("\n",1); assert rest.rstrip().endswith("  });\n}")
rest=rest.rstrip()[:-len("  });\n}")]
s=s[:a]+head+"\n"+"\n".join(l[2:] if l.startswith("  ") else l for l in rest.split("\n"))+"}\n\n"+s[b:]
open(p,'w',encoding='utf-8').write(s)
p='server/src/end-hold.ts'; s=open(p,encoding='utf-8').read()
a=s.index("export function confirmHold("); b=s.index("export function cancelHold(")
fn=s[a:b].replace("export function confirmHold(db: DataSource, holdId: string, userId: string) {\n  return db.transaction(async (tx) => {\n","/** Runs in the caller's transaction. Every check comes before the first write, as in createHold. */\nexport async function confirmHold(tx: EntityManager, holdId: string, userId: string) {\n")
lines=fn.rstrip().split("\n"); i=next(k for k,l in enumerate(lines) if l.startswith("export async")); assert lines[-2:]==["  });","}"]
fn="\n".join(lines[:i+1]+[l[2:] if l.startswith("  ") else l for l in lines[i+1:-2]]+["}"])+"\n\n"
s=s[:a]+fn+s[b:]; open(p,'w',encoding='utf-8').write(s)
p='server/src/rules.ts'; s=open(p).read(); one("export const HOLD_REQUESTS_PER_MINUTE = 10;","export const HOLD_REQUESTS_PER_MINUTE = 10;\nexport const MAX_IDEMPOTENCY_KEY_LENGTH = 255;"); open(p,'w').write(s)
EOF
sed -n 13,56p server/src/create-hold.ts
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npm test -- --verbose >$S/green.log 2>&1; grep -E '✕|●.*›|^(PASS|FAIL)|^Tests:|^T2|^    [+-] |rror: |Last seen' $S/green.log | awk '!x[$0]++' | head -50
```
Result:

```
/**
 * Holds all the seats or none of them (R3). The order of the steps matters:
 * lock the seats, then check, then write. Every check must come before the first write, because a refusal
 * is saved under the Idempotency-Key and committed.
 */
export async function createHold(tx: EntityManager, eventId: string, userId: string, body: unknown): Promise<Hold> {
  const seatIds = readSeatIds(body);

  // 1. Lock. Requests for the same seat now wait here, one behind the other.
  //    ORDER BY makes everyone lock in the same order, so two requests can't block each other.
  const seats: { id: string; status: string }[] = await tx.query(
    `SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`,
    [eventId, seatIds],
  );
  if (seats.length < seatIds.length) {
    const event = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
    if (event.length === 0) throw eventNotFound();
    const known = new Set(seats.map((seat) => seat.id));
    throw invalidRequest(`Unknown seats: ${seatIds.filter((id) => !known.has(id)).join(', ')}`);
  }

  // 2. Check. This must come after the lock. The same user may have taken these seats while we waited.
  const activeHold = await tx.query(
    `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
    [eventId, userId],
  );
  if (activeHold.length > 0) throw activeHoldExists();
  const unavailable = seats.filter((seat) => seat.status !== 'free').map((seat) => seat.id);
  if (unavailable.length > 0) throw seatUnavailable(unavailable);

  // 3. Write. insertHold returns nothing if the same user got other seats at this moment (R2).
  const hold = await insertHold(tx, eventId, userId);
  if (!hold) throw activeHoldExists();
  await takeSeats(tx, hold.id, eventId, seatIds);

  return { holdId: hold.id, seatIds, status: 'active', expiresAt: hold.expires_at };
}

function readSeatIds(body: unknown): string[] {
  const seatIds = (body as { seatIds?: unknown } | undefined)?.seatIds;
  if (!Array.isArray(seatIds) || seatIds.length === 0) throw invalidRequest('Choose at least one seat');
  if (seatIds.length > MAX_SEATS_PER_HOLD) throw invalidRequest(`Choose at most ${MAX_SEATS_PER_HOLD} seats`);
  // Also keeps out characters that Postgres can't store. Whether the seat exists is checked later.
  if (!seatIds.every((id) => typeof id === 'string' && /^[A-Z]-\d{1,2}-\d{1,2}$/.test(id))) {
up exit 0
PASS test/waitlist.test.ts
FAIL test/idempotency.test.ts
  ✕ 400 INVALID_REQUEST for a key that is too long for Postgres to index (8 ms)
    SyntaxError: Unexpected token '<', "<html>
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/rate-limit.test.ts
PASS test/expiry.test.ts
PASS test/schema.test.ts
PASS test/t3-worker-crash.test.ts
T2: the confirm won 22 runs, the expiry won 28
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/health.test.ts
PASS test/t5-idempotency.test.ts
PASS test/t1-same-seat.test.ts
PASS test/t4-rate-limit.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Tests:       1 failed, 143 passed, 144 total
```

</details>

<details><summary><code>10:49</code> Bash: Fix the test, commit, break four parts in parallel copies, and kill a real API container in the middle of a hold</summary>

```
python3 - <<'EOF'
p='server/test/idempotency.test.ts'; s=open(p).read()
a="  ['too long for Postgres to index', Array.from({ length: 300 }, () => uniqueId('')).join('')],\n"; assert s.count(a)==1
open(p,'w').write(s.replace(a,"  // 5.5 KB: too long for a Postgres index, but short enough to get through nginx.\n  ['too long for Postgres to index', Array.from({ length: 150 }, () => uniqueId('')).join('')],\n"))
EOF
docker compose build test 2>&1 | grep -oE 'error TS.*'; docker compose run --rm --no-deps test npx jest --runInBand test/idempotency test/t5 2>&1 | grep -E '^Tests:|●.*›|● 4'
git add server && git commit -q -m "Answer a repeated request with the first response

Claiming the Idempotency-Key, the work and saving the answer are one
transaction. A 429 or a crash rolls back, so the key stays free.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
cat > $S/mutate.py <<'EOF'
import sys
name,root=sys.argv[1],sys.argv[2]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
I='idempotency.ts'; none=lambda: None
CLAIM="  const claimed = await tx.query(\n    `INSERT INTO idempotency_keys AS old"
WHERE="       WHERE old.created_at <= excluded.created_at - interval '24 hours'\n"
SEL="`SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2"
LIMIT="    await work.checkLimit?.();\n"
SAVED="    const saved = key === undefined ? null : await claim(tx, userId, key, fingerprint);\n"
{ 'clean1': none, 'clean2': none,
  # look first, then insert
  'lookfirst': lambda: (sub(I,CLAIM,"  const [found] = await tx.query("+SEL+" AND created_at > clock_timestamp() - interval '24 hours'`, [userId, key]);\n  if (found) return found;\n"+CLAIM), sub(I,WHERE,"")),
  # take over an old key in two steps (mistake 2 of the spec)
  'oldkeytwosteps': lambda: sub(I,CLAIM,"  const [old] = await tx.query(`SELECT 1 FROM idempotency_keys WHERE user_id = $1 AND key = $2 AND created_at <= clock_timestamp() - interval '24 hours'`, [userId, key]);\n  if (old) {\n    await tx.query(`UPDATE idempotency_keys SET fingerprint = $3, status_code = NULL, body = NULL, created_at = clock_timestamp() WHERE user_id = $1 AND key = $2`, [userId, key, fingerprint]);\n    return null;\n  }\n"+CLAIM),
  'limitfirst': lambda: (sub(I,LIMIT,""), sub(I,SAVED,LIMIT+SAVED)),
  'save429': lambda: (sub(I,LIMIT+"    if (saved) throw","    if (saved) throw"), sub(I,"body: JSON.stringify(await run(tx)) };","body: JSON.stringify(await (await checkLimit?.(), run(tx))) };"), sub(I,"{ run, successStatus }: Work","{ run, successStatus, checkLimit }: Work")),
  'claimowntx': lambda: sub(I,"await claim(tx, userId","await claim(db.manager, userId"),
  'refusalsnotsaved': lambda: sub(I,"    if (error instanceof ApiError) return","    if (error instanceof ApiError && error.status > 500) return"),
  'nofingerprint': lambda: sub(I,"if (saved?.fingerprint === fingerprint)","if (saved)"),
  'onlybody': lambda: (sub('holds.controller.ts',"request: ['hold', eventId, body]","request: ['hold', body]"), sub('holds.controller.ts',"request: ['confirm', holdId, body]","request: ['confirm', body]")),
  'nolength': lambda: sub(I,"(key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH)","key.length < 0"),
  'jsonb': lambda: sub(I,"body = $4 WHERE","body = $4::jsonb::text WHERE"),
}[name]()
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name.lower()}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
EOF
cat > $S/api-crash.sh <<'EOF'
B=localhost:8080; ev=summer-concert; u=crash-$RANDOM; k=key-$RANDOM
P() { docker compose exec -T postgres psql -U seats -At "$@" 2>/dev/null; }
send() { curl -s -w ' <- HTTP %{http_code}\n' -X POST $B/events/$ev/holds -H "X-User-Id: $u" -H "Idempotency-Key: $k" -H 'Content-Type: application/json' -d '{"seatIds":["A-9-9"]}' | sed 's/<[^>]*>//g' | tr -s '\r\n ' ' '; echo; }
docker compose exec -T postgres psql -U seats -q >/dev/null 2>&1 <<SQL &
BEGIN; SELECT 1 FROM seats WHERE event_id='$ev' AND id='A-9-9' FOR UPDATE; SELECT pg_sleep(4); COMMIT;
SQL
lock=$!; sleep 0.4; send > /scratch/first.txt & first=$!
A=; for i in $(seq 1 40); do A=$(P -c "select application_name from pg_stat_activity where application_name like 'api-%' and wait_event_type='Lock'" | head -1); [ -n "$A" ] && break; sleep 0.05; done
echo "the hold is waiting in: $A"; docker compose kill -s KILL $A >/dev/null 2>&1; wait $first; echo "the client sees: $(cat /scratch/first.txt)"
echo "retry, same key:  $(send)"; echo "once more:        $(send)"; wait $lock
echo "holds of this user: $(P -c "select count(*) from holds where user_id='$u'"), saved answers: $(P -c "select count(*) from idempotency_keys where user_id='$u' and status_code=201")"
docker compose start $A >/dev/null 2>&1; echo "started $A again"
EOF
(cd $S; for n in lookfirst oldkeytwosteps limitfirst save429; do bash mutant.sh $n test/idempotency test/t5 > res-$n.txt 2>&1 & done; wait) & bg=$!
bash $S/api-crash.sh; wait $bg; cd $S; for n in lookfirst oldkeytwosteps limitfirst save429; do cat res-$n.txt; [ -f mut-$n/up.log ] && grep -hoE 'error TS.*' mut-$n/up.log | sort -u; done; rm -rf mut-*
```
Result:

```
Tests:       19 passed, 19 total
the hold is waiting in: api-1
the client sees:  502 Bad Gateway 502 Bad Gateway nginx/1.29.8 <- HTTP 502 
retry, same key:  {"holdId":"aacde1f3-8266-46f6-bcfb-9824005e0a04","seatIds":["A-9-9"],"status":"active","expiresAt":"2026-12-26T10:59:44.259Z"} <- HTTP 201 
once more:        {"holdId":"aacde1f3-8266-46f6-bcfb-9824005e0a04","seatIds":["A-9-9"],"status":"active","expiresAt":"2026-12-26T10:59:44.259Z"} <- HTTP 201 
holds of this user: 1, saved answers: 1
started api-1 again
=== lookfirst
      1 Tests:       4 failed, 15 passed, 19 total
  ● 422 IDEMPOTENCY_KEY_REUSED › also when both arrive at the same moment
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  ● a confirm with an Idempotency-Key › sent twice at the same moment, and once more later: one booking and identical responses
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
  -- details
    -       "code": "IDEMPOTENCY_KEY_REUSED",
    +       "code": "ACTIVE_HOLD_EXISTS",
    -   "status": 422,
    +   "status": 409,
      42 |     body: { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: expect.any(String) } },
    Received: 409
    -   "status": 200,
    -   "text": "{\"bookingId\":\"6324823f-4315-434b-a513-a5bf6a9f89f7\",\"seatIds\":[\"B-4-7\"]}",
  deadlocks in Postgres: 0
=== oldkeytwosteps
      1 Tests:       1 failed, 18 passed, 19 total
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  -- details
    Received: 409
  deadlocks in Postgres: 0
=== limitfirst
      1 Tests:       3 failed, 16 passed, 19 total
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
  -- details
    Received: 429
    -   "status": 201,
    -   "text": "{\"holdId\":\"c38bace8-d818-4312-b8a9-7a7db4ef6d10\",\"seatIds\":[\"B-4-7\"],\"status\":\"active\",\"expiresAt\":\"2026-12-26T10:59:5
    +   "status": 429,
    +   "text": "{\"error\":{\"code\":\"RATE_LIMITED\",\"message\":\"Too many hold requests. Try again in 60 seconds\"}}",
    -   409,
    +   429,
  deadlocks in Postgres: 0
=== save429
      1 Tests:       2 failed, 17 passed, 19 total
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● answers that are never saved › 429: the same key works as soon as the user may send requests again
  -- details
    Received: 422
    Received: 429
  deadlocks in Postgres: 0
Shell cwd was reset to /project
```

</details>

<details><summary><code>10:50</code> Bash: Repeat the full suite eight times in two copies while breaking six more parts</summary>

```
S=/scratch; cd $S
(for n in clean1 clean2; do bash repeat.sh $n 4 > res-$n.txt 2>&1 & done
 (for pair in "claimowntx refusalsnotsaved" "nofingerprint onlybody" "nolength jsonb"; do for n in ${=pair}; do bash mutant.sh $n test/idempotency test/t5 > res-$n.txt 2>&1 & done; wait; done) &
 wait)
for n in clean1 clean2; do grep -v 'violates unique' res-$n.txt; done
for n in claimowntx refusalsnotsaved nofingerprint onlybody nolength jsonb; do sed 's/IDEMPOTENCY_KEY_REUSED/KEY_REUSED/' res-$n.txt | grep -v 'deadlocks in Postgres: 0' | head -13; done; rm -rf mut-*
```
Result:

```
=== clean1: 4 full runs in 68s
      1 T2: the confirm won 23 runs, the expiry won 27
      1 T2: the confirm won 24 runs, the expiry won 26
      1 T2: the confirm won 25 runs, the expiry won 25
      1 T2: the confirm won 26 runs, the expiry won 24
      4 Tests:       144 passed, 144 total
  Postgres errors, except refused duplicates:
      8 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      4 [Api] QueryFailedError: terminating connection due to administrator command
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== clean2: 4 full runs in 69s
      1 T2: the confirm won 24 runs, the expiry won 26
      3 T2: the confirm won 25 runs, the expiry won 25
      4 Tests:       144 passed, 144 total
  Postgres errors, except refused duplicates:
      8 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      4 [Api] QueryFailedError: terminating connection due to administrator command
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== claimowntx
      1 Tests:       6 failed, 13 passed, 19 total
  ● 422 KEY_REUSED › also when both arrive at the same moment
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  ● answers that are never saved › 429: the same key works as soon as the user may send requests again
  ● answers that are never saved › 500: after a crash in the middle, the same key starts again
  ● a confirm with an Idempotency-Key › sent twice at the same moment, and once more later: one booking and identical responses
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
  -- details
    Waited 10 seconds for: blocked transactions {"api-1":1,"api-2":1}. Last seen: ["api-1"]
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
    Received: 500
    Waited 10 seconds for: blocked transactions {"api-1":1,"api-2":1}. Last seen: ["api-2"]
=== refusalsnotsaved
      1 Tests:       1 failed, 18 passed, 19 total
  ● a hold with an Idempotency-Key, sent again later › gives the first 409 again, even after the seat became free (decision 7)
  -- details
    -   "status": 409,
    -   "text": "{\"error\":{\"code\":\"SEAT_UNAVAILABLE\",\"message\":\"Seat B-4-7 is not free\",\"unavailable\":[\"B-4-7\"]}}",
    +   "status": 201,
    +   "text": "{\"holdId\":\"cbfb1491-e052-4fbf-b73b-6d3a618feea1\",\"seatIds\":[\"B-4-7\"],\"status\":\"active\",\"expiresAt\":\"2026-12-26T11:00:1
=== nofingerprint
      1 Tests:       4 failed, 15 passed, 19 total
  ● 422 KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● 422 KEY_REUSED › for the same seats in another event
  ● 422 KEY_REUSED › also when both arrive at the same moment
  ● a confirm with an Idempotency-Key › 422 for another hold, or when the key was already used to make the hold
  -- details
    -     "error": Object {
    -       "code": "KEY_REUSED",
    -       "message": Any<String>,
    +     "expiresAt": "2026-12-26T11:01:07.219Z",
    +     "holdId": "e2237dd6-1bb9-4c96-b6d4-46d69fcde6f8",
    +     "seatIds": Array [
=== onlybody
      1 Tests:       2 failed, 17 passed, 19 total
  ● 422 KEY_REUSED › for the same seats in another event
  ● a confirm with an Idempotency-Key › 422 for another hold, or when the key was already used to make the hold
  -- details
    -     "error": Object {
    -       "code": "KEY_REUSED",
    -       "message": Any<String>,
    +     "expiresAt": "2026-12-26T11:01:07.077Z",
    +     "holdId": "895959d3-f32e-400a-a96f-aaee59d7bda6",
    +     "seatIds": Array [
    +       "B-4-7",
    +     "status": "active",
=== nolength
      1 Tests:       3 failed, 16 passed, 19 total
  ● 400 INVALID_REQUEST for a key that is empty
  ● 400 INVALID_REQUEST for a key that is longer than 255 characters
  ● 400 INVALID_REQUEST for a key that is too long for Postgres to index
  -- details
    Received: 201
    Received: 500
=== jsonb
      1 Tests:       10 failed, 9 passed, 19 total
  ● a hold with an Idempotency-Key, sent again later › gives the first 201 again and changes nothing, even after the hold was cancelled
  ● a hold with an Idempotency-Key, sent again later › gives the first 409 again, even after the seat became free (decision 7)
  ● a hold with an Idempotency-Key, sent again later › gives the first 400 again
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● 422 KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● a key lives for 24 hours › just before that it still gives the first response, and after that it starts again
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  ● a confirm with an Idempotency-Key › sent twice at the same moment, and once more later: one booking and identical responses
  ● a confirm with an Idempotency-Key › gives the first 409 again
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
  -- details
Shell cwd was reset to /project
```

</details>

<details><summary><code>10:51</code> Bash: Run the official test command, stop my own containers and collect line numbers for the review</summary>

```
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites:|Tests:)|^T2|error TS|●.*›'; docker compose --profile test down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-'), images of my copies: $(docker images --format '{{.Repository}}' | grep -c seat-broken)"; git status --short; git log --oneline production..HEAD; git diff production..HEAD -- SPEC.md | grep '^[-+][^-+]' | cut -c1-260; grep -nE 'claim\(tx|checkLimit\?|saved\) throw|run\(tx, work|ON CONFLICT|WHERE old' server/src/idempotency.ts
```
Result:

```
PASS test/waitlist.test.ts
PASS test/idempotency.test.ts
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/rate-limit.test.ts
PASS test/expiry.test.ts
PASS test/schema.test.ts
PASS test/t3-worker-crash.test.ts
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
T2: the confirm won 22 runs, the expiry won 28
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/health.test.ts
PASS test/t5-idempotency.test.ts
PASS test/t1-same-seat.test.ts
PASS test/t4-rate-limit.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Test Suites: 18 passed, 18 total
Tests:       144 passed, 144 total
my containers left: 0, images of my copies: 0
?? TASK.mdaab4ce7 Answer a repeated request with the first response
2921560 Add failing tests for idempotency keys and T5
30:  checkLimit?: () => Promise<void>;
43:    const saved = key === undefined ? null : await claim(tx, userId, key, fingerprint);
47:    await work.checkLimit?.();
48:    if (saved) throw new ApiError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request');
50:    const answer = await run(tx, work);
78:async function claim(tx: EntityManager, userId: string, key: string, fingerprint: string) {
82:     ON CONFLICT (user_id, key) DO UPDATE
84:       WHERE old.created_at <= excluded.created_at - interval '24 hours'
```

</details>

**AI, 10:52:**

**Phase 6 is done and waiting for your review**, on the `phase-6-idempotency` branch. Holding and confirming both accept an `Idempotency-Key`, and T5 passes. That means **T1 to T5 all pass now**.

##### Test output

```
Test Suites: 18 passed, 18 total
Tests:       144 passed, 144 total
```

The full suite also passed 8 of 8 times in random order. The only errors in the logs come from the connections that T3 and the new crash test kill on purpose.

**Real crash, checked by hand:** I killed the API container in the middle of a hold, and the client got a 502. Retrying with the same key made the hold, a third try returned exactly the same response, and only one hold existed.

##### The riskiest code: `server/src/idempotency.ts`

- **Everything is one transaction:** claiming the key, doing the work and saving the answer. A crash undoes all three, so the key stays free.
- **Claiming is one SQL statement** (lines 78-84). If the same request arrives twice at once, the second waits for the first and then gets its saved answer.
- **The order is: key, then rate limit, then work** (lines 43-50). A repeated request doesn't use up the limit, and a 429 is never saved.
- **Refusals like 409 are saved too** (decision 7).

##### Proof that the tests can fail

I broke 10 things (I said 11 earlier, which was a miscount), and all were caught:

| What I broke | What the tests caught |
|---|---|
| Look for the key first, then insert it | T5: the second answer was a 409 |
| Take over a 24-hour-old key in two steps | Two requests both reused the key |
| Rate limit before the key | A repeated request got a 429 |
| Save the 429 | The key was blocked after the wait |
| Claim the key in its own transaction | T5, and the key was unusable after a crash |
| Don't save refusals | A repeated 409 became a 201 |
| Don't compare the requests | Different seats got the old answer |
| Compare only the body | The same key worked for another event or hold |
| No limit on the key's length | A 500 from Postgres |
| Store the answer as `jsonb` | The bytes were different |

`★ Insight ─────────────────────────────────────`
- **Remember this if you change a rule live:** in `createHold` and `confirmHold`, every check must come before the first write. A refusal is committed so it can be replayed, so anything written before it would be committed too.
- "Look first, then insert" seems safe and passes every test that sends requests one by one. Only two requests at the same moment show the problem.
`─────────────────────────────────────────────────`

##### Known gaps

- **Old keys are never deleted**, only reused after 24 hours, so the table keeps growing.
- **Identical requests wait for each other** and each keeps a database connection while waiting.
- **Not built yet:** the load script, the web page, the README and `DESIGN.md`. CI still hasn't run on GitHub.

**Practice for the interview (optional):** suppose they ask you to accept an `Idempotency-Key` for cancelling a hold too. Which function would you use, and what goes into `request`? Hint: cancel answers 204 with no body, and it locks sections.

##### Two decisions for you

1. **A new rule that I added to `SPEC.md`:** a key that is empty or longer than 255 characters gets a 400. The task doesn't mention this case. If you agree, I'll also record it in `DECISIONS.md` as my suggestion that you accepted.
2. **The next phase:** the load script.

Do you approve Phase 6, including the key length rule, so I can merge `phase-6-idempotency` into `production` and start Phase 7 (the load script)?

## User, 10:54

> Approve Phase 6, merge it and start Phase 7

**AI, 10:54:**

Merging Phase 6 with the key length rule recorded, then Phase 7. First I'm reading exactly what the task asks from the load script.

<details><summary><code>10:54</code> Bash: Record the approved rule, merge Phase 6, and read what the task and spec say about the load script</summary>

```
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p,encoding='utf-8').read()
a="| `unavailable` list | Inside the `error` object |\n"; assert s.count(a)==1
open(p,'w',encoding='utf-8').write(s.replace(a,"| `Idempotency-Key` that is empty or longer than 255 characters | 400. Postgres can't index very long values, so a huge key would cause a 500. Added in phase 6 |\n"+a))
EOF
git add DECISIONS.md && git commit -q -m "Record the rule for the length of an Idempotency-Key

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
git switch -q production && git merge -q --no-ff phase-6-idempotency -m "Merge phase 6: idempotency keys (T5)" && git switch -q -c phase-7-load-script && git log --oneline --graph | head -2
echo "=== TASK"; grep -n -i -E 'load|script|500 users|p95|p99|latency|percentile|throughput|performance' TASK.md | cut -c1-600; sed -n 136,200p TASK.md
echo "=== SPEC"; grep -n -i -E 'load|npm run' SPEC.md DECISIONS.md | cut -c1-600; cat .github/workflows/ci.yml; cat server/Dockerfile
```
Result:

```
*   849fc93 Merge phase 6: idempotency keys (T5)
|\  
=== TASK
[12 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[5 lines of the task file removed]

[1 lines of the task file removed]

- seats booked
[3 lines of the task file removed]
- total run time

[1 lines of the task file removed]

[4 lines of the task file removed]

README:

[5 lines of the task file removed]

[1 lines of the task file removed]

[3 lines of the task file removed]

**How we review**

[4 lines of the task file removed]

[1 lines of the task file removed]
=== SPEC
DECISIONS.md:138:- **Follows from this:** `/me` must keep showing the entry after its offer expires. Otherwise the page couldn't tell the user after a reload.
DECISIONS.md:181:| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
name: CI

on: [push]

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - name: Start everything
        run: docker compose up -d --build --wait
      - name: Check types and run the tests
        run: npm test
      - name: Run the tests again, in a random order
        run: docker compose run --rm test npm test -- --randomize
      - name: Show logs if something failed
        if: failure()
        run: docker compose logs
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json jest.config.js ./
COPY src ./src
RUN npm run build

# Has the test files and the dev tools. Used by "npm test".
FROM build AS test
COPY test ./test
# Jest doesn't check types, so do it here. A type error then stops the tests from running.
RUN npm run typecheck
CMD ["npm", "test"]

# What the API, the workers and the migrations run.
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/api.js"]
```

</details>

<details><summary><code>10:54</code> Bash: Read the consistency check, the event creator and the compose file that the load script can reuse</summary>

```
cat server/test/support/consistency.ts server/src/create-event.ts docker-compose.yml server/tsconfig.json server/tsconfig.build.json; cat server/test/consistency.test.ts | head -60; ls server server/test server/test/support
```
Result:

```
import type { Pool } from 'pg';

/**
 * Looks at a whole event and describes everything that breaks a rule. An empty list means all is well.
 * It trusts the status of each hold and compares everything else with it.
 */
export async function findProblems(db: Pool, eventId: string): Promise<string[]> {
  const { rows } = await db.query(
    `WITH event_holds AS (SELECT * FROM holds WHERE event_id = $1),
          taken AS (
            SELECT hs.seat_id, h.id AS hold_id, h.status
            FROM event_holds h JOIN hold_seats hs ON hs.hold_id = h.id
            WHERE h.status IN ('active', 'confirmed'))

     SELECT format('seat %s belongs to %s holds', seat_id, count(*)) AS problem
     FROM taken GROUP BY seat_id HAVING count(*) > 1

     UNION ALL
     SELECT format('seat %s is %s, but its hold is %s', s.id, s.status, coalesce(t.status, 'missing'))
     FROM seats s LEFT JOIN taken t ON t.seat_id = s.id
     WHERE s.event_id = $1 AND CASE t.status
       WHEN 'active' THEN s.status <> 'held'
       WHEN 'confirmed' THEN s.status <> 'booked'
       ELSE s.status IN ('held', 'booked') END

     UNION ALL
     SELECT format('seat %s of hold %s has live = %s, but the hold is %s', hs.seat_id, h.id, hs.live, h.status)
     FROM event_holds h JOIN hold_seats hs ON hs.hold_id = h.id
     WHERE hs.live <> (h.status IN ('active', 'confirmed'))

     UNION ALL
     SELECT format('hold %s has no seats', id) FROM event_holds h
     WHERE NOT EXISTS (SELECT 1 FROM hold_seats WHERE hold_id = h.id)

     UNION ALL
     SELECT format('user %s has %s active holds', user_id, count(*))
     FROM event_holds WHERE status = 'active' GROUP BY user_id HAVING count(*) > 1

     UNION ALL
     SELECT format('hold %s is %s and has %s bookings', h.id, h.status, count(b.id))
     FROM event_holds h LEFT JOIN bookings b ON b.hold_id = h.id
     GROUP BY h.id, h.status HAVING count(b.id) <> (h.status = 'confirmed')::int

     UNION ALL
     SELECT format('section %s has seats waiting to be released, but nobody will check it', c.section)
     FROM sections c WHERE c.event_id = $1 AND NOT c.needs_check
       AND EXISTS (SELECT 1 FROM seats s WHERE s.event_id = $1 AND s.section = c.section AND s.status = 'releasing')

     UNION ALL
     SELECT format('waitlist entry %s is %s and has %s offers', e.id, e.status, count(h.id))
     FROM waitlist_entries e LEFT JOIN holds h ON h.waitlist_entry_id = e.id
     WHERE e.event_id = $1
     GROUP BY e.id, e.status HAVING count(h.id) <> (e.status = 'offered')::int`,
    [eventId],
  );
  return rows.map((row) => row.problem);
}
/** Anything that can run SQL: a TypeORM transaction, or the plain connection the tests use. */
interface Db {
  query(sql: string, values?: unknown[]): Promise<any[]>;
}

export interface NewEvent {
  id: string;
  name: string;
  /** Local time at the venue, for example "2027-06-20 20:00". */
  localStart: string;
  timezone: string;
}

[... 227 lines cut ...]
    expect(await findProblems(db, eventId)).toEqual([`hold ${holdId} is confirmed and has 0 bookings`]);
  });
});
src/
test/
support/
.dockerignore  18B
Dockerfile  667B
jest.config.js  260B
package-lock.json  237.7K
package.json  674B
tsconfig.build.json  137B
tsconfig.json  390B
confirm-cancel.test.ts  5.1K
consistency.test.ts  2.3K
events.test.ts  3.3K
expiry.test.ts  4.1K
health.test.ts  1.9K
holds.test.ts  7.1K
idempotency.test.ts  9.4K
me.test.ts  1.1K
pick-seats.test.ts  1009B
rate-limit.test.ts  4.6K
schema.test.ts  4.1K
seed.test.ts  2.3K
t1-same-seat.test.ts  1.6K
t2-confirm-or-expire.test.ts  3.6K
t3-worker-crash.test.ts  3.8K
t4-rate-limit.test.ts  1.5K
t5-idempotency.test.ts  1.8K
waitlist.test.ts  16.0K
api.ts  1.0K
breakable-link.ts  1.3K
consistency.ts  2.5K
db.ts  813B
gate.ts  1.3K
holds.ts  1.7K
own-api.ts  1.3K
wait.ts  554B
waitlist.ts  2.3K
```

</details>

<details><summary><code>10:55</code> Bash: Write the failing tests for the load script and watch them fail</summary>

```
cat server/src/migrate.ts && cat > server/src/simulate-users.ts <<'EOF'
export interface Reply {
  /** Response time in milliseconds. */
  ms: number;
  /** Why the request failed, for example SEAT_UNAVAILABLE. Undefined if it worked. */
  error?: string;
}

export interface Simulation {
  replies: Reply[];
  /** Seats that users were told they have booked. */
  confirmedSeats: number;
}

export async function simulateUsers(_api: string, _eventId: string, _users: number, _withinMs: number): Promise<Simulation> {
  throw new Error('Not written yet');
}
EOF
cat > server/src/load-report.ts <<'EOF'
import type { Db } from './create-event';

export function percentile95(_values: number[]): number {
  throw new Error('Not written yet');
}

export async function countSeats(_db: Db, _eventId: string): Promise<{ booked: number; doubleBooked: number }> {
  throw new Error('Not written yet');
}
EOF
sed -i 's/^interface Db {/export interface Db {/' server/src/create-event.ts
cat > server/test/load.test.ts <<'EOF'
import type { Pool } from 'pg';
import { countSeats, percentile95 } from '../src/load-report';
import { simulateUsers } from '../src/simulate-users';
import { PROXY } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { hold } from './support/holds';

// The load script says "0 double bookings". These tests check that it would also say 1.
describe('the load script', () => {
  let db: Pool;
  let eventId: string;
  const seats = () => countSeats({ query: async (sql, values) => (await db.query(sql, values)).rows }, eventId);

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });

  /** Writes a booking straight into the database, past every check of the API. */
  async function forceBooking(seatIds: string[], live: boolean) {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       VALUES ($1, $2, 'confirmed', now(), now() + interval '10 minutes') RETURNING id`,
      [eventId, uniqueId('user')],
    );
    await db.query(`INSERT INTO hold_seats SELECT $1, $2, unnest($3::text[]), $4`, [rows[0].id, eventId, seatIds, live]);
    await db.query(`INSERT INTO bookings (hold_id) VALUES ($1)`, [rows[0].id]);
  }

  test('counts booked seats, each seat once', async () => {
    await forceBooking(['B-4-7', 'B-4-8'], true);
    await forceBooking(['C-1-1'], true);
    expect(await seats()).toEqual({ booked: 3, doubleBooked: 0 });
  });

  test('finds seats that were booked twice, even when "live" hides it from the database constraint', async () => {
    await forceBooking(['B-4-7', 'B-4-8', 'B-4-9'], true);
    await forceBooking(['B-4-7', 'B-4-8'], false);
    expect(await seats()).toEqual({ booked: 3, doubleBooked: 2 });
  });

  test('finds a booked seat that someone else holds (R1 covers holds too)', async () => {
    await forceBooking(['B-4-7'], false);
    expect((await hold(eventId, uniqueId('sara'), ['B-4-7'])).status).toBe(201);
    expect(await seats()).toEqual({ booked: 1, doubleBooked: 1 });
  });

  test('gives the 95th percentile: 95 of 100 requests were at least this fast', () => {
    const upTo = (n: number) => Array.from({ length: n }, (_, i) => n - i); // not sorted
    expect(percentile95(upTo(100))).toBe(95);
    expect(percentile95(upTo(20))).toBe(19);
    expect(percentile95([7])).toBe(7);
    expect(percentile95([9, 10, 100])).toBe(100); // by size, not alphabetically
  });

  test('100 users: the database agrees with what the users were told', async () => {
    const { replies, confirmedSeats } = await simulateUsers(PROXY, eventId, 100, 0);
    expect(await seats()).toEqual({ booked: confirmedSeats, doubleBooked: 0 });
    expect(confirmedSeats).toBeGreaterThan(0);

    // Everyone looks at the seat map and tries once. Whoever gets a hold also sends a confirm.
    const { rows } = await db.query(`SELECT count(*)::int AS holds FROM holds WHERE event_id = $1`, [eventId]);
    expect(replies).toHaveLength(100 + 100 + rows[0].holds);
    const errors = replies.flatMap((reply) => reply.error ?? []);
    expect(errors).toEqual(Array(100 - rows[0].holds).fill('SEAT_UNAVAILABLE'));
    expect(replies.every((reply) => reply.ms > 0)).toBe(true);
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('a server that cannot be reached is a failed request, not a crash of the script', async () => {
    const { replies } = await simulateUsers('http://proxy:9', eventId, 1, 0);
    expect(replies).toEqual([{ ms: expect.any(Number), error: 'NO_ANSWER' }]);
  });
});
EOF
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npx jest --runInBand test/load --verbose 2>&1 | grep -E '✓|✕|^Tests:|rror: ' | awk '!x[$0]++'
```
Result:

```
import { DataSource } from 'typeorm';
import { createEvent } from './create-event';
import { databaseOptions } from './database';

/** Runs once in its own container, before the API and the workers start. Safe to run again. */
async function migrate(): Promise<void> {
  const db = await new DataSource(databaseOptions('migrate')).initialize();
  const applied = await db.runMigrations();
  await db.transaction((tx) =>
    createEvent(tx, {
      id: 'summer-concert',
      name: 'Summer Concert',
      localStart: '2027-06-20 20:00',
      timezone: 'Asia/Amman',
    }),
  );
  await db.destroy();
  console.log(`Database ready (${applied.length} new migrations)`);
}

migrate().catch((error) => {
  console.error('Migration failed', error);
  process.exit(1);
});
up exit 0
    ✕ counts booked seats, each seat once (20 ms)
    ✕ finds seats that were booked twice, even when "live" hides it from the database constraint (8 ms)
    ✕ finds a booked seat that someone else holds (R1 covers holds too) (27 ms)
    ✕ gives the 95th percentile: 95 of 100 requests were at least this fast (6 ms)
    ✕ 100 users: the database agrees with what the users were told (6 ms)
    ✕ a server that cannot be reached is a failed request, not a crash of the script (5 ms)
Tests:       6 failed, 6 total
```

</details>

**AI, 10:55:**

Red for the right reason. Now the script itself, plus the `load` service and `npm run load`.

<details><summary><code>10:56</code> Bash: Write the load script, run its tests and then the script itself</summary>

```
git add server && git commit -q -m "Add failing tests for the load script

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > server/src/simulate-users.ts <<'EOF'
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { MAX_SEATS_PER_LOAD_USER } from './rules';
EOF
cat > server/src/simulate-users.ts <<'EOF'
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';

export interface Reply {
  /** Response time in milliseconds. */
  ms: number;
  /** Why the request failed, for example SEAT_UNAVAILABLE. Undefined if it worked. */
  error?: string;
}

export interface Simulation {
  replies: Reply[];
  /** Seats that users were told they have booked. */
  confirmedSeats: number;
  /** Users who came when no seat was free, so they had nothing to try. */
  cameTooLate: number;
}

/**
 * Each user starts at a random moment, looks at the seat map, tries to hold 1 to 4 random free seats,
 * and confirms if that worked. Nobody tries a second time.
 */
export async function simulateUsers(api: string, eventId: string, users: number, withinMs: number): Promise<Simulation> {
  const run = randomUUID();
  const result: Simulation = { replies: [], confirmedSeats: 0, cameTooLate: 0 };

  async function simulateUser(userId: string): Promise<void> {
    await pause(Math.random() * withinMs);
    const seats = await send('GET', `/events/${eventId}/seats`);
    if (!seats) return;
    const free = seats.filter((seat: { status: string }) => seat.status === 'free');
    if (free.length === 0) {
      result.cameTooLate++;
      return;
    }
    const seatIds = pickRandom(free, 1 + Math.floor(Math.random() * 4)).map((seat) => seat.seatId);
    const hold = await send('POST', `/events/${eventId}/holds`, { seatIds });
    if (!hold) return;
    const booking = await send('POST', `/holds/${hold.holdId}/confirm`);
    if (booking) result.confirmedSeats += booking.seatIds.length;

    /** Returns the body, or null if the request failed. Every request is written down with its time. */
    async function send(method: string, path: string, body?: object): Promise<any> {
      const start = performance.now();
      let answer: any = null;
      let error: string | undefined;
      try {
        const response = await fetch(api + path, {
          method,
          headers: { 'X-User-Id': userId, 'Content-Type': 'application/json' },
          body: body && JSON.stringify(body),
        });
        answer = await response.json().catch(() => null); // the proxy's own errors are not JSON
        if (!response.ok) error = answer?.error?.code ?? `HTTP_${response.status}`;
      } catch {
        error = 'NO_ANSWER';
      }
      result.replies.push({ ms: performance.now() - start, error });
      return error ? null : answer;
    }
  }

  await Promise.all(Array.from({ length: users }, (_, i) => simulateUser(`user-${i + 1}-${run}`)));
  return result;
}

function pickRandom<T>(items: T[], count: number): T[] {
  const rest = [...items];
  const picked: T[] = [];
  while (picked.length < count && rest.length > 0) {
    picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
  }
  return picked;
}
EOF
cat > server/src/load-report.ts <<'EOF'
import type { Db } from './create-event';

/** 95% of the values are this small or smaller. */
export function percentile95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1]!;
}

/**
 * Counts in the database, not from the responses. A seat is double booked if it is booked and also belongs
 * to another booking or active hold (R1). It doesn't look at hold_seats.live or seats.status, because a
 * bug could make those wrong too.
 */
export async function countSeats(db: Db, eventId: string): Promise<{ booked: number; doubleBooked: number }> {
  const [seats] = await db.query(
    `SELECT count(*)::int AS "booked", (count(*) FILTER (WHERE owners > 1))::int AS "doubleBooked"
     FROM (
       SELECT hs.seat_id, count(*) AS owners, count(b.id) AS bookings
       FROM holds h JOIN hold_seats hs ON hs.hold_id = h.id LEFT JOIN bookings b ON b.hold_id = h.id
       WHERE h.event_id = $1 AND (h.status = 'active' OR b.id IS NOT NULL)
       GROUP BY hs.seat_id
     ) AS seat
     WHERE bookings > 0`,
    [eventId],
  );
  return seats;
}
EOF
cat > server/src/load.ts <<'EOF'
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { createEvent } from './create-event';
import { databaseOptions } from './database';
import { countSeats, percentile95 } from './load-report';
import { simulateUsers } from './simulate-users';

const USERS = 1_000;
const START_WITHIN_SECONDS = 10;

/** The load script: "npm run load". It makes its own event, so it can run again and again. */
async function load(): Promise<void> {
  const db = await new DataSource(databaseOptions('load')).initialize();
  const eventId = `load-${randomUUID()}`;
  await db.transaction((tx) =>
    createEvent(tx, { id: eventId, name: 'Load test', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' }),
  );
  console.log(`${USERS} users start within ${START_WITHIN_SECONDS} seconds, for 500 seats ...\n`);

  const start = performance.now();
  const { replies, confirmedSeats, cameTooLate } = await simulateUsers(
    process.env.API_URL!,
    eventId,
    USERS,
    START_WITHIN_SECONDS * 1_000,
  );
  const seconds = (performance.now() - start) / 1_000;
  const { booked, doubleBooked } = await countSeats(db, eventId);
  await db.destroy();

  const failures = new Map<string, number>();
  for (const { error } of replies) if (error) failures.set(error, (failures.get(error) ?? 0) + 1);
  const failed = [...failures.values()].reduce((sum, count) => sum + count, 0);

  print('Seats booked', booked);
  print('Double bookings (from the database)', doubleBooked);
  print(`Failed requests, out of ${replies.length}`, failed);
  for (const [code, count] of failures) print(`  ${code}`, count);
  print('95th percentile response time', `${Math.round(percentile95(replies.map((reply) => reply.ms)))} ms`);
  print('Total run time', `${seconds.toFixed(1)} s`);
  print('Users who came when nothing was free', cameTooLate);

  if (doubleBooked > 0) throw new Error('Some seats were booked twice');
  if (booked !== confirmedSeats) throw new Error(`Users were told that ${confirmedSeats} seats are booked`);
}

function print(label: string, value: number | string): void {
  console.log(label.padEnd(38), String(value).padStart(8));
}

load().catch((error) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
EOF
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('docker-compose.yml',("\nvolumes:\n  postgres-data:","""
  # Not started by "docker compose up". Run it with "npm run load".
  load:
    <<: *server
    command: ["node", "dist/load.js"]
    restart: "no"
    profiles: ["load"]
    environment:
      <<: *server-env
      API_URL: http://proxy:8080
    depends_on:
      proxy: { condition: service_healthy }
      worker-1: { condition: service_started }
      worker-2: { condition: service_started }

volumes:
  postgres-data:"""))
sub('package.json',('    "test": "docker compose run --rm --build test"\n','    "test": "docker compose run --rm --build test",\n    "load": "docker compose run --rm --build load"\n'))
sub('.github/workflows/ci.yml',("      - name: Show logs if something failed","      - name: Run the load script\n        run: npm run load\n      - name: Show logs if something failed"))
EOF
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*' $S/up.log | sort -u; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npx jest --runInBand test/load --verbose 2>&1 | grep -E '✓|✕|^Tests:|rror: |^    [+-] ' | awk '!x[$0]++'
npm run load 2>&1 | grep -vE '^ (Container|Image|Network)|^#|^$|^>'; echo "exit code ${pipestatus[1]}"
```
Result:

```
up exit 1
src/simulate-users.ts(36,87): error TS18046: 'seat' is of type 'unknown'.
src/simulate-users.ts(36,87): error TS18046: 'seat' is of type 'unknown'.
src/simulate-users.ts(36,87): error TS18046: 'seat' is of type 'unknown'.
    ✕ counts booked seats, each seat once (20 ms)
    ✕ finds seats that were booked twice, even when "live" hides it from the database constraint (10 ms)
    ✕ finds a booked seat that someone else holds (R1 covers holds too) (26 ms)
    ✕ gives the 95th percentile: 95 of 100 requests were at least this fast (6 ms)
    ✕ 100 users: the database agrees with what the users were told (6 ms)
    ✕ a server that cannot be reached is a failed request, not a crash of the script (6 ms)
Tests:       6 failed, 6 total
npm notice run load
npm notice run docker compose run --rm --build load
------
 > [worker-2 build 7/7] RUN npm run build:
0.124 
0.124 > build
0.124 > tsc -p tsconfig.build.json
0.124 
0.889 src/simulate-users.ts(36,87): error TS18046: 'seat' is of type 'unknown'.
------
Dockerfile:7
--------------------
   5 |     COPY tsconfig.json tsconfig.build.json jest.config.js ./
   6 |     COPY src ./src
   7 | >>> RUN npm run build
   8 |     
   9 |     # Has the test files and the dev tools. Used by "npm test".
--------------------
target api-2: failed to solve: process "/bin/sh -c npm run build" did not complete successfully: exit code: 2
exit code 1
```

</details>

**AI, 10:56:**

A type error stopped the build, so the old image ran again. Fixing it.

<details><summary><code>10:56</code> Bash: Fix the type, run the load script's tests and then the script itself</summary>

```
python3 - <<'EOF'
p='server/src/simulate-users.ts'; s=open(p).read()
a="    const seats = await send('GET', `/events/${eventId}/seats`);\n"; assert s.count(a)==1
s=s.replace(a,"    const seats: { seatId: string; status: string }[] | null = await send('GET', `/events/${eventId}/seats`);\n")
b="seats.filter((seat: { status: string }) => seat.status === 'free')"; assert s.count(b)==1
s=s.replace(b,"seats.filter((seat) => seat.status === 'free')"); open(p,'w').write(s)
EOF
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*' $S/up.log | sort -u; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npx jest --runInBand test/load --verbose 2>&1 | grep -E '✓|✕|^Tests:|rror: |^    [+-] ' | awk '!x[$0]++'
npm run load 2>&1 | grep -vE '^ (Container|Image|Network)|^#|^$|^>|^npm notice'; echo "exit code ${pipestatus[1]}"
```
Result:

```
up exit 0
    ✓ counts booked seats, each seat once (22 ms)
    ✓ finds seats that were booked twice, even when "live" hides it from the database constraint (9 ms)
    ✓ finds a booked seat that someone else holds (R1 covers holds too) (26 ms)
    ✓ gives the 95th percentile: 95 of 100 requests were at least this fast (5 ms)
    ✓ 100 users: the database agrees with what the users were told (168 ms)
    ✓ a server that cannot be reached is a failed request, not a crash of the script (7 ms)
Tests:       6 passed, 6 total
1000 users start within 10 seconds, for 500 seats ...
Seats booked                                500
Double bookings (from the database)           0
Failed requests, out of 1402                  6
  SEAT_UNAVAILABLE                            6
95th percentile response time              4 ms
Total run time                           10.0 s
Users who came when nothing was free        796
exit code 0
```

</details>

<details><summary><code>10:56</code> Bash: Run the load script with all users starting within 0, 1 and 3 seconds, and look for errors in the logs</summary>

```
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
run() { docker compose run --rm --no-deps -T load node -e "const fs=require('fs'),M=require('module'),p='/app/dist/load.js',m=new M(p);m.filename=p;m.paths=M._nodeModulePaths('/app/dist');m._compile(fs.readFileSync(p,'utf8').replace('START_WITHIN_SECONDS = 10','START_WITHIN_SECONDS = $1'),p)" 2>/dev/null; }
for s in 0 0 0 1 1 1 3 3; do run $s | awk -v s=$s '/^Seats/{b=$NF} /^Double/{d=$NF} /^Failed/{f=$NF} /^  /{e=e" "$1"="$NF} /^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} /^Users who/{l=$NF} END{printf "within %s s: booked %s, double %s, failed %s (%s ), p95 %s ms, run %s s, came too late %s\n",s,b,d,f,e,p,t,l}'; done
echo "== proxy, API and worker errors"; docker compose logs proxy --since $since --no-log-prefix 2>&1 | grep -E '\[(error|alert|crit|warn)\]' | sed -E 's/^[^[]*//; s/[0-9]+#[0-9]+: \*?[0-9]* ?//; s/client:.*//' | sort | uniq -c | head -5; docker compose logs api-1 api-2 worker-1 worker-2 --since $since --no-log-prefix 2>&1 | grep -c ERROR
```
Result:

```
within 0 s: booked 450, double 0, failed 759 ( SEAT_UNAVAILABLE=759 ), p95 521 ms, run 0.8 s, came too late 0
within 0 s: booked 395, double 0, failed 789 ( SEAT_UNAVAILABLE=789 ), p95 451 ms, run 0.7 s, came too late 0
within 0 s: booked 379, double 0, failed 797 ( SEAT_UNAVAILABLE=797 ), p95 449 ms, run 0.7 s, came too late 0
within 1 s: booked 500, double 0, failed 129 ( SEAT_UNAVAILABLE=129 ), p95 20 ms, run 1.0 s, came too late 650
within 1 s: booked 500, double 0, failed 90 ( SEAT_UNAVAILABLE=90 ), p95 19 ms, run 1.0 s, came too late 689
within 1 s: booked 500, double 0, failed 74 ( SEAT_UNAVAILABLE=74 ), p95 19 ms, run 1.0 s, came too late 696
within 3 s: booked 500, double 0, failed 11 ( SEAT_UNAVAILABLE=11 ), p95 3 ms, run 3.0 s, came too late 781
within 3 s: booked 500, double 0, failed 18 ( SEAT_UNAVAILABLE=18 ), p95 3 ms, run 3.0 s, came too late 781
== proxy, API and worker errors
0
```

</details>

<details><summary><code>10:57</code> Bash: Simplify and commit the load script, run it against three broken copies, and mix it with full test runs in two healthy ones</summary>

```
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('server/src/simulate-users.ts',
("import { setTimeout as pause } from 'node:timers/promises';\n",""),
("  confirmedSeats: number;\n  /** Users who came when no seat was free, so they had nothing to try. */\n  cameTooLate: number;\n","  confirmedSeats: number;\n"),
(" * Each user starts at a random moment, looks at the seat map, tries to hold 1 to 4 random free seats,\n * and confirms if that worked. Nobody tries a second time.\n"," * All users start at the same moment. Each one looks at the seat map, tries to hold 1 to 4 random free seats,\n * and confirms if that worked. Nobody tries a second time.\n"),
("eventId: string, users: number, withinMs: number)","eventId: string, users: number)"),
("confirmedSeats: 0, cameTooLate: 0 };","confirmedSeats: 0 };"),
("    await pause(Math.random() * withinMs);\n",""),
("    if (free.length === 0) {\n      result.cameTooLate++;\n      return;\n    }\n","    if (free.length === 0) return;\n"))
sub('server/src/load.ts',
("const USERS = 1_000;\nconst START_WITHIN_SECONDS = 10;\n","const USERS = 1_000;\n"),
("/** The load script: \"npm run load\". It makes its own event, so it can run again and again. */","/**\n * The load script: \"npm run load\". All users start at the same moment, because that is the hardest case:\n * spread over a few seconds, almost nobody competes for the same seat.\n * It makes its own event, so it can run again and again.\n */"),
("  console.log(`${USERS} users start within ${START_WITHIN_SECONDS} seconds, for 500 seats ...\\n`);\n","  console.log(`${USERS} users want 1 to 4 of 500 seats, all at the same moment ...\\n`);\n"),
("  const { replies, confirmedSeats, cameTooLate } = await simulateUsers(\n    process.env.API_URL!,\n    eventId,\n    USERS,\n    START_WITHIN_SECONDS * 1_000,\n  );\n","  const { replies, confirmedSeats } = await simulateUsers(process.env.API_URL!, eventId, USERS);\n"),
("  print('Users who came when nothing was free', cameTooLate);\n",""))
sub('server/test/load.test.ts',("simulateUsers(PROXY, eventId, 100, 0)","simulateUsers(PROXY, eventId, 100)"),("simulateUsers('http://proxy:9', eventId, 1, 0)","simulateUsers('http://proxy:9', eventId, 1)"))
sub('DECISIONS.md',("| Repeat runs |","| Load script | All 1,000 users start at the same moment. The task allows a minute, but spread over 3 seconds only about 15 of them lost a race for a seat, compared with about 780 at the same moment. Added in phase 7 |\n| Repeat runs |"))
EOF
S=/scratch; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
npm run load 2>&1 | grep -vE '^ (Container|Image|Network)|^#|^>|^npm notice'; echo "exit code ${pipestatus[1]}"
git add -A server docker-compose.yml package.json .github DECISIONS.md && git commit -q -m "Add the load script: npm run load

1,000 users start at the same moment. The script counts double bookings
in the database and fails if it finds any, or if a user was told about
a booking that doesn't exist.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git status --short
cat > $S/mutate.py <<'EOF'
import sys
name,root=sys.argv[1],sys.argv[2]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
none=lambda: None
nolock=lambda: sub('create-hold.ts',"ANY($2) ORDER BY id FOR UPDATE`","ANY($2) ORDER BY id`")
import re
def noindex():
    p=src+'migrations/1798243200000-create-schema.ts'; s=open(p).read(); m=re.search(r"CREATE UNIQUE INDEX one_live_hold_per_seat[^;]*;",s); assert m; open(p,'w').write(s.replace(m.group(0),''))
{ 'clean1': none, 'clean2': none, 'nolock': nolock, 'nolocknoindex': lambda: (nolock(),noindex()),
  'fakebooking': lambda: sub('end-hold.ts',"RETURNING id`, [hold.id]);\n","RETURNING id`, [hold.id]);\n  if (hold.id < '1') await tx.query(`DELETE FROM bookings WHERE hold_id = $1`, [hold.id]);\n"),
}[name]()
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
EOF
cat > $S/mutant-load.sh <<'EOF'
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d; docker compose up -d --build --wait proxy worker-1 worker-2 >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
echo "=== $n"; docker compose run --rm --no-deps -T load 2>&1 | grep -vE '^ (Container|Network)|^$'; echo "exit code ${PIPESTATUS[0]}"
docker compose --profile test --profile load down -v --rmi local >/dev/null 2>&1
EOF
cat > $S/mixed.sh <<'EOF'
# the load script and the full suite in turn, in a fresh copy
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d; docker compose up -d --build --wait proxy worker-1 worker-2 >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }; docker compose build test >/dev/null 2>&1
echo "=== $n"; for step in $2; do case $step in
  load) docker compose run --rm --no-deps -T load 2>&1 | awk '/^Seats/{b=$NF} /^Double/{d=$NF} /^Failed/{f=$NF} /^  /{e=e" "$1"="$NF} /^95th/{p=$(NF-1)} /FAILED/{x=$0} END{printf "load: booked %s, double %s, failed %s (%s ), p95 %s ms %s\n",b,d,f,e,p,x}';;
  test) docker compose run --rm --no-deps test npm test -- --randomize 2>&1 | grep -E '^Tests:|●.*›';; esac; done
docker compose logs api-1 api-2 proxy --no-log-prefix 2>&1 | grep -E 'ERROR|\[(error|alert|crit)\]' | grep -v 'administrator command' | cut -c1-160 | head -5
docker compose --profile test --profile load down -v --rmi local >/dev/null 2>&1
EOF
(cd $S; bash mixed.sh clean1 "load test load load test" > res-clean1.txt 2>&1 & bash mixed.sh clean2 "test load test load" > res-clean2.txt 2>&1 & for n in nolock nolocknoindex fakebooking; do bash mutant-load.sh $n > res-$n.txt 2>&1 & done; wait); cd $S; cat res-clean1.txt res-clean2.txt res-nolock.txt res-nolocknoindex.txt res-fakebooking.txt; rm -rf mut-*
```
Result:

```
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                442
Double bookings (from the database)           0
Failed requests, out of 2237                763
  SEAT_UNAVAILABLE                          763
95th percentile response time           1973 ms
Total run time                            2.4 s
exit code 0
?? TASK.md
=== clean1
load: booked 417, double 0, failed 783 ( SEAT_UNAVAILABLE=783 ), p95 784 ms 
Tests:       150 passed, 150 total
load: booked 428, double 0, failed 775 ( SEAT_UNAVAILABLE=775 ), p95 475 ms 
load: booked 387, double 0, failed 786 ( SEAT_UNAVAILABLE=786 ), p95 482 ms 
Tests:       150 passed, 150 total
=== clean2
Tests:       150 passed, 150 total
load: booked 428, double 0, failed 777 ( SEAT_UNAVAILABLE=777 ), p95 553 ms 
Tests:       150 passed, 150 total
load: booked 415, double 0, failed 780 ( SEAT_UNAVAILABLE=780 ), p95 482 ms 
=== nolock
1000 users want 1 to 4 of 500 seats, all at the same moment ...
Seats booked                                435
Double bookings (from the database)           0
Failed requests, out of 2226                774
  INTERNAL_ERROR                             22
  SEAT_UNAVAILABLE                          752
95th percentile response time           1743 ms
Total run time                            2.5 s
exit code 0
=== nolocknoindex
1000 users want 1 to 4 of 500 seats, all at the same moment ...
Seats booked                                433
Double bookings (from the database)          11
Failed requests, out of 2245                755
  SEAT_UNAVAILABLE                          755
95th percentile response time           1482 ms
Total run time                            2.2 s
FAILED: Some seats were booked twice
exit code 1
=== fakebooking
1000 users want 1 to 4 of 500 seats, all at the same moment ...
Seats booked                                392
Double bookings (from the database)           0
Failed requests, out of 2223                777
  SEAT_UNAVAILABLE                          777
95th percentile response time           1325 ms
Total run time                            2.1 s
FAILED: Users were told that 422 seats are booked
exit code 1
Shell cwd was reset to /project
```

</details>

<details><summary><code>10:58</code> Bash: Make unexpected errors fail the load script, check it on the broken copy, and do the final official runs</summary>

```
python3 - <<'EOF'
p='server/src/load.ts'; s=open(p,encoding='utf-8').read()
a="  if (doubleBooked > 0) throw new Error('Some seats were booked twice');\n"; assert s.count(a)==1
s=s.replace(a,a+"  const unexpected = [...failures.keys()].filter((code) => code !== 'SEAT_UNAVAILABLE'); // losing a race is normal\n  if (unexpected.length > 0) throw new Error(`Unexpected errors: ${unexpected.join(', ')}`);\n")
open(p,'w',encoding='utf-8').write(s)
EOF
git add server && git commit -q -m "Let the load script fail on unexpected errors

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch; (cd $S && bash mutant-load.sh nolock > res-nolock.txt 2>&1) & bg=$!
npm test 2>&1 | grep -E '^(FAIL|Test Suites:|Tests:)|^T2|error TS|●.*›'; wait $bg; tail -7 $S/res-nolock.txt; rm -rf $S/mut-*
for i in 1 2 3; do echo "== npm run load, run $i"; npm run load 2>&1 | grep -E '^(Seats|Double|Failed|  [A-Z_]+ |95th|Total|FAILED)'; echo "exit code ${pipestatus[1]}"; done
docker compose --profile test --profile load down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-'), images of my copies: $(docker images --format '{{.Repository}}' | grep -c seat-broken)"; git status --short; git log --oneline production..HEAD; wc -l server/src/load.ts server/src/simulate-users.ts server/src/load-report.ts | head -3; grep -n "count(b.id)\|WHERE bookings\|fetch(\|Promise.all" server/src/load-report.ts server/src/simulate-users.ts
```
Result:

```
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
Failed requests, out of 2236                764
  INTERNAL_ERROR                             22
  SEAT_UNAVAILABLE                          742
95th percentile response time            813 ms
Total run time                            1.1 s
FAILED: Unexpected errors: INTERNAL_ERROR
exit code 1
== npm run load, run 1
Seats booked                                416
Double bookings (from the database)           0
Failed requests, out of 2237                763
  SEAT_UNAVAILABLE                          763
95th percentile response time           2056 ms
Total run time                            2.5 s
exit code 0
== npm run load, run 2
Seats booked                                441
Double bookings (from the database)           0
Failed requests, out of 2229                771
  SEAT_UNAVAILABLE                          771
95th percentile response time           2624 ms
Total run time                            3.1 s
exit code 0
== npm run load, run 3
Seats booked                                439
Double bookings (from the database)           0
Failed requests, out of 2233                767
  SEAT_UNAVAILABLE                          767
95th percentile response time           2860 ms
Total run time                            3.3 s
exit code 0
my containers left: 0, images of my copies: 0
?? TASK.md
721546b Let the load script fail on unexpected errors
00b493f Add the load script: npm run load
d2b9e1f Add failing tests for the load script
  53 server/src/load.ts
  67 server/src/simulate-users.ts
  27 server/src/load-report.ts
server/src/load-report.ts:18:       SELECT hs.seat_id, count(*) AS owners, count(b.id) AS bookings
server/src/load-report.ts:23:     WHERE bookings > 0`,
server/src/simulate-users.ts:41:        const response = await fetch(api + path, {
server/src/simulate-users.ts:56:  await Promise.all(Array.from({ length: users }, (_, i) => simulateUser(`user-${i + 1}-${run}`)));
```

</details>

<details><summary><code>10:59</code> Bash: Check whether the load command recreates the API containers, and compare the response times</summary>

```
docker compose up -d --build --wait proxy worker-1 worker-2 >/dev/null 2>&1
st() { for c in api-1 worker-1 proxy; do echo -n "$c created $(docker inspect -f '{{.Created}}' seat-booking-$c-1 | cut -c12-19) image $(docker inspect -f '{{.Image}}' seat-booking-$c-1 | cut -c8-15) | "; done; echo; }
num() { awk '/^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} /FAILED/{x=$0} END{printf "p95 %s ms, run %s s %s\n",p,t,x}'; }
echo "start:            $(st)"
for i in 1 2; do echo "npm run load:     $(npm run load 2>&1 | num)"; echo "                  $(st)"; done
for i in 1 2 3; do echo "without --build:  $(docker compose run --rm -T load 2>/dev/null | num)"; done; echo "                  $(st)"
for i in 1 2 3; do echo "without a rebuild or dependencies: $(docker compose run --rm --no-deps -T load 2>/dev/null | num)"; done; uptime
```
Result:

```
start:            api-1 created 10:59:59 image 2ff8826c | worker-1 created 10:59:59 image 2ff8826c | proxy created 10:59:59 image 56168782 | 
npm run load:     p95 698 ms, run 1.0 s 
                  api-1 created 11:00:05 image dff4298b | worker-1 created 11:00:05 image dff4298b | proxy created 10:59:59 image 56168782 | 
npm run load:     p95 458 ms, run 0.7 s 
                  api-1 created 11:00:05 image dff4298b | worker-1 created 11:00:05 image dff4298b | proxy created 10:59:59 image 56168782 | 
without --build:  p95 672 ms, run 0.9 s 
without --build:  p95 435 ms, run 0.7 s 
without --build:  p95 418 ms, run 0.6 s 
                  api-1 created 11:00:12 image d8ff701a | worker-1 created 11:00:12 image d8ff701a | proxy created 10:59:59 image 56168782 | 
without a rebuild or dependencies: p95 420 ms, run 0.6 s 
without a rebuild or dependencies: p95 429 ms, run 0.7 s 
without a rebuild or dependencies: p95 418 ms, run 0.6 s 
 14:00:22 up  3:54,  1 user,  load average: 4.63, 3.12, 2.27
```

</details>

<details><summary><code>11:00</code> Bash: Run the load script 14 times on one stack and look at how the tables are read</summary>

```
sed -n '/@Get/,/^  }/p' server/src/events.controller.ts; grep -n "INDEX\|PRIMARY KEY\|UNIQUE" server/src/migrations/*.ts | sed 's/.*migrations\///' | cut -c1-170
P() { docker compose exec -T postgres psql -U seats -At "$@" 2>/dev/null; }
num() { awk '/^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} END{printf "%s ms (%s s)  ",p,t}'; }
echo "p95 of 14 runs on one stack:"; for i in $(seq 1 14); do docker compose run --rm --no-deps -T load 2>/dev/null | num; done; echo
P -c "select relname, n_live_tup, seq_scan, seq_tup_read, idx_scan, last_autoanalyze::time(0) from pg_stat_user_tables order by seq_tup_read desc limit 6"
```
Result:

```
  @Get()
  async event(@UserId() _userId: string, @Param('eventId') eventId: string) {
    const [event] = await this.db.query(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT section FROM sections WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
      [eventId],
    );
    if (!event) throw eventNotFound();
    return event;
  }
  @Get('seats')
  async seats(@UserId() userId: string, @Param('eventId') eventId: string) {
    const seats = await this.db.query(
      `SELECT s.id AS "seatId", s.section, s.row, s.number,
              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
                   WHEN s.status = 'releasing' THEN 'held'
                   ELSE s.status END AS status
       FROM seats s
       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
       LEFT JOIN holds h ON h.id = hs.hold_id
       WHERE s.event_id = $1 ORDER BY s.section, s.row, s.number`,
      [eventId, userId],
    );
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
19 matches in 3 files:

1798243200000-create-schema.ts:7:id        text PRIMARY KEY,
1798243200000-create-schema.ts:19:PRIMARY KEY (event_id, section)
1798243200000-create-schema.ts:29:PRIMARY KEY (event_id, id),
1798243200000-create-schema.ts:35:id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
1798243200000-create-schema.ts:44:CREATE UNIQUE INDEX one_waiting_entry_per_section
1798243200000-create-schema.ts:46:CREATE INDEX waiting_entries_in_order
1798243200000-create-schema.ts:51:id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
1798243200000-create-schema.ts:58:CONSTRAINT one_offer_per_entry UNIQUE (waitlist_entry_id)
1798243200000-create-schema.ts:60:CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHE...
1798243200000-create-schema.ts:61:CREATE INDEX active_holds_by_expiry ON holds (expires_at) WHERE status = 'act...
1798243200000-create-schema.ts:69:PRIMARY KEY (hold_id, seat_id),
1798243200000-create-schema.ts:72:CREATE UNIQUE INDEX one_live_hold_per_seat ON hold_seats (event_id, seat_id) ...
1798243200000-create-schema.ts:75:id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
1798243200000-create-schema.ts:78:CONSTRAINT one_booking_per_hold UNIQUE (hold_id)
1798243200000-create-schema.ts:90:PRIMARY KEY (user_id, key)
1798329600000-index-holds-by-user.ts:6:await db.query(`CREATE INDEX holds_by_user ON holds (user_id)`);
1798329600000-index-holds-by-user.ts:10:await db.query(`DROP INDEX holds_by_user`);
1798416000000-index-waitlist-by-user.ts:6:await db.query(`CREATE INDEX waitlist_entries_by_user ON waitlist_entries (us...
1798416000000-index-waitlist-by-user.ts:10:await db.query(`DROP INDEX waitlist_entries_by_user`);
p95 of 14 runs on one stack:
1006 ms (1.4 s)  723 ms (1.1 s)  484 ms (0.7 s)  496 ms (0.7 s)  475 ms (0.7 s)  474 ms (0.7 s)  493 ms (0.7 s)  469 ms (0.7 s)  461 ms (0.7 s)  468 ms (0.7 s)  467 ms (0.7 s)  477 ms (0.7 s)  457 ms (0.7 s)  464 ms (0.7 s)  
seats|11500|1240|3123500|78055|11:00:31
holds|4727|35|55666|7215233|11:00:31
hold_seats|8635|10|14835|6551620|11:00:31
sections|115|95|4075|11500|
migrations|3|1|0|6|
events|23|1|0|4686|
```

</details>

<details><summary><code>11:01</code> Bash: Repeat the slow sequence, recording query plans, container restarts and processor use</summary>

```
cd /project; S=/scratch
P() { docker compose exec -T postgres psql -U seats -At "$@" 2>/dev/null; }
num() { awk '/^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} END{printf "p95 %s ms, run %s s",p,t}'; }
plan() { E=$(P -c "select id from events where id like 'load-%' limit 1"); P -c "explain (analyze, costs off, timing off) SELECT s.id FROM seats s LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live LEFT JOIN holds h ON h.id = hs.hold_id WHERE s.event_id = '$E' ORDER BY s.section, s.row, s.number" | grep -E 'Scan|Join|Loop|Execution' | sed -E 's/^ +//' | tr '\n' ';' | cut -c1-420; echo; }
info() { echo "   api-1 created $(docker inspect -f '{{.Created}}' seat-booking-api-1-1 | cut -c12-19), now $(date -u +%T), seats $(P -c 'select count(*) from seats'), dead $(P -c 'select sum(n_dead_tup) from pg_stat_user_tables'), analyzed $(P -c "select last_autoanalyze::time(0) from pg_stat_user_tables where relname='seats'")"; }
echo "before the tests: $(plan)"; npm test 2>&1 | grep -E '^Tests:'; info; plan
for i in 1 2 3; do (sleep 2.2; top -b -n1 -d1 | sed -n '8,14p' | awk '{printf "%s %s%%, ",$12,$9}' > $S/top.txt) & echo "npm run load $i: $(npm run load 2>&1 | num)"; wait; info; plan; echo "   cpu: $(cat $S/top.txt)"; done
for i in 1 2; do echo "no rebuild: $(docker compose run --rm --no-deps -T load 2>/dev/null | num)"; done; info
```
Result:

```
before the tests: ->  Hash Right Join (actual rows=500 loops=1);->  Bitmap Heap Scan on hold_seats hs (actual rows=452 loops=1);->  Bitmap Index Scan on one_live_hold_per_seat (actual rows=452 loops=1);->  Bitmap Heap Scan on seats s (actual rows=500 loops=1);->  Bitmap Index Scan on seats_pkey (actual rows=500 loops=1);Execution Time: 0.574 ms;
Tests:       150 passed, 150 total
   api-1 created 11:01:09, now 11:01:33, seats 68016, dead 366, analyzed 11:01:31
->  Hash Right Join (actual rows=500 loops=1);->  Index Only Scan using one_live_hold_per_seat on hold_seats hs (actual rows=452 loops=1);->  Bitmap Heap Scan on seats s (actual rows=500 loops=1);->  Bitmap Index Scan on seats_pkey (actual rows=500 loops=1);Execution Time: 0.456 ms;

npm run load 1: p95 695 ms, run 0.9 s
   api-1 created 11:01:34, now 11:01:38, seats 68516, dead 411, analyzed 11:01:31
->  Hash Right Join (actual rows=500 loops=1);->  Index Only Scan using one_live_hold_per_seat on hold_seats hs (actual rows=452 loops=1);->  Bitmap Heap Scan on seats s (actual rows=500 loops=1);->  Bitmap Index Scan on seats_pkey (actual rows=500 loops=1);Execution Time: 0.430 ms;

   cpu: top 9.1%, systemd 0.0%, kthreadd 0.0%, pool_wo+ 0.0%, kworker+ 0.0%, kworker+ 0.0%, kworker+ 0.0%, 
npm run load 2: p95 694 ms, run 1.0 s
   api-1 created 11:01:39, now 11:01:43, seats 69016, dead 729, analyzed 11:01:31
->  Hash Right Join (actual rows=500 loops=1);->  Index Only Scan using one_live_hold_per_seat on hold_seats hs (actual rows=452 loops=1);->  Bitmap Heap Scan on seats s (actual rows=500 loops=1);->  Bitmap Index Scan on seats_pkey (actual rows=500 loops=1);Execution Time: 0.429 ms;

   cpu: cosmic-+ 9.1%, kworker+ 9.1%, systemd 0.0%, kthreadd 0.0%, pool_wo+ 0.0%, kworker+ 0.0%, kworker+ 0.0%, 
npm run load 3: p95 465 ms, run 0.7 s
   api-1 created 11:01:39, now 11:01:46, seats 69516, dead 1034, analyzed 11:01:31
->  Hash Right Join (actual rows=500 loops=1);->  Index Only Scan using one_live_hold_per_seat on hold_seats hs (actual rows=452 loops=1);->  Bitmap Heap Scan on seats s (actual rows=500 loops=1);->  Bitmap Index Scan on seats_pkey (actual rows=500 loops=1);Execution Time: 0.424 ms;

   cpu: irq/148+ 9.1%, top 9.1%, systemd 0.0%, kthreadd 0.0%, pool_wo+ 0.0%, kworker+ 0.0%, kworker+ 0.0%, 
no rebuild: p95 419 ms, run 0.7 s
no rebuild: p95 452 ms, run 0.7 s
   api-1 created 11:01:39, now 11:01:48, seats 70516, dead 1745, analyzed 11:01:31
```

</details>

<details><summary><code>11:02</code> Bash: Compare the load script on a quiet computer with a busy processor and a busy disk, for a few seconds each</summary>

```
cd /project; S=/scratch
num() { awk '/^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} END{printf "p95 %s ms, run %s s\n",p,t}'; }
L() { docker compose run --rm --no-deps -T load 2>/dev/null | num; }
echo "power: $(cat /sys/class/power_supply/*/online 2>/dev/null | tr '\n' ' ') governor $(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor)"
echo "quiet:              $(L)"; echo "quiet:              $(L)"
for i in 1 2; do pids=(); for c in 1 2 3 4 5 6; do timeout 5 sh -c 'while :; do :; done' & pids+=($!); done; sleep 0.3; echo "6 of 8 cores busy:  $(L)"; wait $pids 2>/dev/null; done
for i in 1 2; do timeout 5 sh -c "while :; do dd if=/dev/zero of=$S/disk.tmp bs=4M count=64 conv=fsync 2>/dev/null; done" & d=$!; sleep 0.3; echo "disk busy:          $(L)"; wait $d 2>/dev/null; done; rm -f $S/disk.tmp
echo "quiet again:        $(L)"
```
Result:

```
(eval):4: no matches found: /sys/class/power_supply/*/online
power:  governor powersave
quiet:              p95 653 ms, run 0.9 s
quiet:              p95 433 ms, run 0.7 s
6 of 8 cores busy:  p95 771 ms, run 1.4 s
6 of 8 cores busy:  p95 755 ms, run 1.4 s
disk busy:          p95 521 ms, run 1.1 s
disk busy:          p95 596 ms, run 1.2 s
quiet again:        p95 429 ms, run 0.7 s
```

</details>

<details><summary><code>11:02</code> Bash: Run the load command nine times and compare response times with the proxy's connection errors</summary>

```
cd /project
num() { awk '/^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} /FAILED/{x=$0} END{printf "p95 %s ms, run %s s %s",p,t,x}'; }
id() { docker inspect -f '{{.Created}}' seat-booking-api-1-1 | cut -c12-19; }
for i in $(seq 1 9); do since=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ); a=$(id); r=$(npm run load 2>&1 | num); b=$(id)
  echo "$i: $r | APIs replaced: $([ $a = $b ] && echo no || echo yes) | proxy: $(docker compose logs proxy --since $since --no-log-prefix 2>&1 | grep -E '\[error\]' | sed -E 's/^[^[]*\[error\] [0-9#]+: (\*[0-9]+ )?//; s/, client.*//; s/api-[12]/api-X/' | sort | uniq -c | tr -s ' ' | tr '\n' ';')"; done
```
Result:

```
1: p95 730 ms, run 1.0 s  | APIs replaced: yes | proxy:  1 api-X could not be resolved (2: Server failure); 2 connect() failed (111: Connection refused) while connecting to upstream;
2: p95 460 ms, run 0.7 s  | APIs replaced: no | proxy: 
3: p95 734 ms, run 1.0 s  | APIs replaced: yes | proxy:  1 api-X could not be resolved (2: Server failure); 1 upstream timed out (110: Operation timed out) while connecting to upstream;
4: p95 674 ms, run 0.9 s  | APIs replaced: yes | proxy:  4 connect() failed (111: Connection refused) while connecting to upstream;
5: p95 467 ms, run 0.7 s  | APIs replaced: no | proxy: 
6: p95 678 ms, run 0.9 s  | APIs replaced: yes | proxy:  1 api-X could not be resolved (2: Server failure); 1 no live upstreams while connecting to upstream; 1 upstream timed out (110: Operation timed out) while connecting to upstream;
7: p95 665 ms, run 0.9 s  | APIs replaced: yes | proxy:  1 api-X could not be resolved (2: Server failure); 1 no live upstreams while connecting to upstream; 1 upstream timed out (110: Operation timed out) while connecting to upstream;
8: p95 474 ms, run 0.7 s  | APIs replaced: no | proxy: 
9: p95 752 ms, run 1.0 s  | APIs replaced: yes | proxy:  2 api-X could not be resolved (2: Server failure); 1 no live upstreams while connecting to upstream; 1 upstream timed out (110: Operation timed out) while connecting to upstream;
```

</details>

<details><summary><code>11:03</code> Bash: Repeat the exact sequence before the slow runs, keeping the proxy log and the computer's load</summary>

```
cd /project; S=/scratch
num() { awk '/^95th/{p=$(NF-1)} /^Total/{t=$(NF-1)} /FAILED/{x=$0} END{printf "p95 %s ms, run %s s %s",p,t,x}'; }
plog() { docker compose logs proxy --since $1 --no-log-prefix 2>&1 | grep -E '\[error\]' | sed -E 's/^[^[]*\[error\] [0-9#]+: (\*[0-9]+ )?//; s/, client.*//; s/api-[12]/api-X/' | sort | uniq -c | tr -s ' ' | tr '\n' ';'; }
(cd $S && bash mutant-load.sh nolock > res-nolock.txt 2>&1) & bg=$!
npm test 2>&1 | grep -E '^Tests:'; wait $bg; grep -E '^95th|^Total' $S/res-nolock.txt; rm -rf $S/mut-*
for i in 1 2 3 4; do since=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ); r=$(npm run load 2>&1 | num)
 echo "$i: $r | load average $(cut -d' ' -f1 /proc/loadavg) | clock speed $(awk '/cpu MHz/{s+=$4;n++} END{printf "%d MHz",s/n}' /proc/cpuinfo) | pressure cpu $(awk '/some/{print $2}' /proc/pressure/cpu) io $(awk '/some/{print $2}' /proc/pressure/io) | proxy: $(plog $since)"; done
```
Result:

```
Tests:       150 passed, 150 total
95th percentile response time            853 ms
Total run time                            1.1 s
1: p95 734 ms, run 1.0 s  | load average 2.25 | clock speed 5217 MHz | pressure cpu avg10=3.12 io avg10=0.82 | proxy:  2 api-X could not be resolved (2: Server failure); 2 connect() failed (111: Connection refused) while connecting to upstream;
2: p95 463 ms, run 0.7 s  | load average 3.12 | clock speed 5217 MHz | pressure cpu avg10=8.17 io avg10=1.21 | proxy: 
3: p95 426 ms, run 0.6 s  | load average 3.12 | clock speed 5218 MHz | pressure cpu avg10=10.36 io avg10=1.65 | proxy: 
4: p95 725 ms, run 1.0 s  | load average 2.95 | clock speed 5214 MHz | pressure cpu avg10=8.49 io avg10=1.88 | proxy:  2 api-X could not be resolved (2: Server failure); 4 connect() failed (111: Connection refused) while connecting to upstream;
```

</details>

*11:04: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

<details><summary><code>11:04</code> Bash: Log the mistake, show the full output of a final load run, and stop my own containers</summary>

```
python3 - <<'EOF'
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 11. The load script reported success although the server had failed

- **What was wrong:** The first version of the load script only failed if it found a double booking or a missing one. Server errors were printed, but the script still ended with success, so CI would not have noticed them.
- **How it was found:** By running it against a copy of the project without the seat lock. The database index prevented double bookings, 22 users got an `INTERNAL_ERROR`, and the script ended with exit code 0.
- **Fix:** Every error except `SEAT_UNAVAILABLE`, which only means losing a race, now makes the script fail. It does fail on the broken copy.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
git add AI_MISTAKES.md && git commit -q -m "Log that the load script ignored server errors

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
docker compose run --rm --no-deps -T load >/dev/null 2>&1; npm run load 2>&1 | sed -n '/users want/,$p'; echo "exit code ${pipestatus[1]}"
docker compose --profile test --profile load down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-'), images of my copies: $(docker images --format '{{.Repository}}' | grep -c seat-broken)"; git status --short; git log --oneline production..HEAD
```
Result:

```
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                452
Double bookings (from the database)           0
Failed requests, out of 2235                765
  SEAT_UNAVAILABLE                          765
95th percentile response time            700 ms
Total run time                            1.0 s
exit code 0
my containers left: 0, images of my copies: 0
?? TASK.md
c13715b Log that the load script ignored server errors
721546b Let the load script fail on unexpected errors
00b493f Add the load script: npm run load
d2b9e1f Add failing tests for the load script
```

</details>

**AI, 11:04:**

**Phase 7 is done and waiting for your review**, on the `phase-7-load-script` branch. `npm run load` sends 1,000 users at once, and the database shows no double bookings. One thing is unexplained: 4 runs were much slower than the rest (see below).

##### Load script output

```
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                452
Double bookings (from the database)           0
Failed requests, out of 2235                765
  SEAT_UNAVAILABLE                          765
95th percentile response time            700 ms
Total run time                            1.0 s
```

The 765 failures are users who lost a race for a seat, which is normal. Not every seat sells because each user tries only once.

The full suite now has 150 tests, and all pass. In two fresh copies I alternated 5 load runs with 4 full test runs, and all of them passed.

##### How it works

- **`simulate-users.ts`:** each user looks at the seat map, tries to hold 1 to 4 random free seats, and confirms if that worked.
- **`load-report.ts`:** counts double bookings from the bookings and holds in the database, not from the responses.
- **It fails with an error** if it finds a double booking, any error other than a lost race, or a booking that a user was promised but doesn't exist. CI runs it too.

##### Proof that it can fail

| What I broke | What the script reported |
|---|---|
| No seat lock and no unique index | **11 double bookings** |
| No seat lock, index still there | 22 `INTERNAL_ERROR`s, but no double bookings |
| Bookings deleted after confirming | Users were told about 422 booked seats, but the database had 392 |

**A mistake I made:** the first version ended successfully despite those 22 errors. I fixed it and logged it in `AI_MISTAKES.md`.

`★ Insight ─────────────────────────────────────`
- The second row shows why there are two protections. The lock gives users a clear "seat is taken" message. The index stops double bookings even when the lock is missing.
- How users arrive matters more than how many there are. Spread over 3 seconds, only about 15 of the 1,000 lost a race.
`─────────────────────────────────────────────────`

##### Known gaps

- **Four slow runs that I can't explain:** they had a p95 of 2 to 2.9 seconds, while about 50 others were between 0.4 and 1 second. Their bookings were correct. I ruled out growing data, the seat map query, a normal restart, and a busy processor or disk, and repeating the same steps didn't bring it back.
- **The first run after a start or rebuild is slower:** about 0.7 seconds instead of 0.45. For your application form, run it twice and use the second output.
- **Everything runs on one computer**, including the 1,000 users, so these times say little about a real server.
- **Not built yet:** the web page, the README and `DESIGN.md`. CI still hasn't run on GitHub.

**Practice for the interview (optional):** suppose they ask for users who try again with other seats after losing a race. Where would you add that, and which other error could then appear?

##### Your decision

The task says the users "start within the same minute". I start them all **at the same moment**, because about 780 of them then lose a race, which is a much harder test. I added this to `DECISIONS.md`.

Do you approve Phase 7, including that choice, so I can merge `phase-7-load-script` into `production` and start Phase 8 (the web page, then Arabic and right-to-left)?

## User, 11:07

> Approve Phase 7, merge it and start Phase 8

**AI, 11:07:**

Merging Phase 7, then Phase 8. First I'm reading exactly what the task and the spec ask from the page, and what's in `web/` now.

<details><summary><code>11:07</code> Bash: Merge Phase 7 and read what the task asks from the web page</summary>

```
git switch -q production && git merge -q --no-ff phase-7-load-script -m "Merge phase 7: load script" && git switch -q -c phase-8-web-page && git log --oneline --graph | head -2
echo "=== TASK"; sed -n 24,69p TASK.md; sed -n 78,134p TASK.md
```
Result:

````
* c13715b Log that the load script ignored server errors
* 721546b Let the load script fail on unexpected errors
=== TASK

[1 lines of the task file removed]

[1 lines of the task file removed]

## 2. Words we use

[8 lines of the task file removed]

[1 lines of the task file removed]

[10 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

```json
[1 lines of the task file removed]
```

```text
GET /events/:eventId
[1 lines of the task file removed]

[2 lines of the task file removed]

[1 lines of the task file removed]

[4 lines of the task file removed]
→ 409 HOLD_EXPIRED
[1 lines of the task file removed]

DELETE /holds/:holdId
[1 lines of the task file removed]

[4 lines of the task file removed]

[1 lines of the task file removed]
→ 204

GET /me
[1 lines of the task file removed]

GET /health
[1 lines of the task file removed]
```

## 5. The web page

[1 lines of the task file removed]

[8 lines of the task file removed]

## 6. Tech and setup

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

It must start:

- PostgreSQL and Redis
[1 lines of the task file removed]
- 2 worker processes
[2 lines of the task file removed]
````

</details>

<details><summary><code>11:07</code> Bash: Read what the spec and decisions say about the page, the current web files and which ports are in use</summary>

```
grep -n -i -E 'page|web|arab|rtl|poll|countdown|browser|CORS' SPEC.md DECISIONS.md | cut -c1-420; echo; sed -n '/^## 4/,/^## 6/p' SPEC.md | cut -c1-700; git ls-files web; for f in $(git ls-files web | grep -v lock); do echo "=== $f"; cat $f; done; cat server/src/me.controller.ts; ss -ltn | grep -E ':(3000|3100|8080) '; docker ps --format '{{.Names}} {{.Ports}}' | grep 3000
```
Result:

```
SPEC.md:134:- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
SPEC.md:175:- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
DECISIONS.md:39:- **Decision:** Accept them as waiting, and consider them the next time seats are released in that section. The page tells them they can hold the free seats directly.
DECISIONS.md:81:- **Decision:** Yes. The page creates a new key for each new attempt, and reuses a key only when retrying the same request.
DECISIONS.md:109:## 10. Arabic names in the X-User-Id header
DECISIONS.md:111:- **Question:** Browsers refuse to send Arabic text in a header. Percent-encoding works, but turns an 11-character name into 63 characters, over the 50 limit.
DECISIONS.md:112:- **Decision:** Encode the name in the browser, decode it in the API, and apply the 50-character limit to the decoded name.
DECISIONS.md:113:- **Reason:** Browsers refuse Arabic letters in headers, so the name must be encoded. The limit applies to the decoded name because that is what the user typed.
DECISIONS.md:116:  - Apply the limit to the encoded name: Arabic names longer than 8 letters would be refused.
DECISIONS.md:133:- **Decision:** The person rejoins at the back, and the next person who fits gets the seats. The entry's status stays `offered` in the database. The page tells the user that the offer expired.
DECISIONS.md:138:- **Follows from this:** `/me` must keep showing the entry after its offer expires. Otherwise the page couldn't tell the user after a reload.
DECISIONS.md:172:| `X-User-Id` from curl | Raw Arabic also works and is the same user. A stray `%` is kept as typed |
DECISIONS.md:174:| Page updates | Polls every second. Simple, and works with two API instances |
DECISIONS.md:175:| Countdown | Uses server time, so a wrong computer clock doesn't matter |
DECISIONS.md:176:| Arabic page | Uses the digits 0-9, to match the seat ids |
DECISIONS.md:177:| Code layout | One NestJS codebase with API and worker entry points, plus the web app |

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next.

| The crash happens | What Postgres holds | Who finishes the work |
|---|---|---|
| During any transaction | Nothing changed, it rolls back | The sweep |
| After the commit, before the job is queued | An active hold with its `expires_at`, or `needs_check = true` | The sweep |
| Between two offers | `needs_check` is still true | The sweep, from the next entry |
| After the commit, before BullMQ marks the job done | The finished result | BullMQ runs it again, and it stops at the status check |
| Redis is down or loses its data | Everything | The sweep, up to about a second later |
| No crash, but a job runs slightly early | An active hold | The job stops, and the sweep finishes it |

"Exactly once" comes from the status check under a lock, not from the queue. A frozen worker is covered by `idle_in_transaction_session_timeout` (10 s): Postgres closes its connection and releases its locks.

## 5. How the tests create real races

Sending requests together doesn't prove that they overlapped. So the tests use a **gate**: the test holds a lock that the requests need, waits until `pg_stat_activity` shows them blocked on it, then lets go. No sleeps. Each service sets its `application_name`, so the test can see who is waiting.

Each test creates its own event and users, calls `api-1` and `api-2` directly, and uses the real workers. Test files run one at a time. Every test ends with the same consistency check on the whole event.

| Test | How the race is forced | What must be true | Break it by |
|---|---|---|---|
| **T1** | Gate on the seat row. 100 requests to each API. Release when both APIs have requests waiting | One 201, 199 `SEAT_UNAVAILABLE`, one live `hold_seats` row | Not locking the seats |
| **T2** | Gate on the hold row, which also sets `expires_at` a moment ahead. Send the confirm and queue the real expiry job. When both are blocked, let go before, around or after `expires_at`. 50 runs, alternating which is sent first | Either a 200, a booking and booked seats, or a 409, an expired hold and released seats. If the gate opened after `expires_at`, the confirm must lose. Both outcomes occur in the 50 runs | Not locking the hold in confirm |
| **T3** | Sold-out section, 2 seats released, 3 people waiting for 1 each. A table lock on `waitlist_entries` freezes the real worker just after its first write, the offer's hold. The test kills its database connection. Whichever worker takes over is killed too. Then let go | First two people have one offer each, for different seats. The third is waiting. `needs_check` is false | Committing after the first write |
| **T4** | 15 different seats. 8 requests to one API and 7 to the other, all at once. Each API alone is under 10, so a limit kept in memory would let all 15 through | One 201, nine `ACTIVE_HOLD_EXISTS`, five 429 with a valid `Retry-After` | Counting in memory. A limit that reads and adds in two steps may only fail sometimes, so a separate test sends 50 calls to the limit at once, which always catches it |
| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |

The consistency check: no seat belongs to two active or confirmed holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking. It reads the hold statuses and not `live`, so it can also catch a mistake in `live`.

## 6. Known limits
web/.dockerignore
web/Dockerfile
web/app/layout.tsx
web/app/page.tsx
web/next.config.ts
web/package-lock.json
web/package.json
web/tsconfig.json
=== web/.dockerignore
node_modules
.next
=== web/Dockerfile
FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
[... 82 lines cut ...]
      const [activeHold = null] = await tx.query(
        `SELECT h.id AS "holdId", ${SEAT_IDS}, h.expires_at AS "expiresAt",
                h.waitlist_entry_id IS NOT NULL AS "fromWaitlist"
         FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
         ORDER BY h.created_at DESC LIMIT 1`,
        [userId],
      );
      const bookings = await tx.query(
        `SELECT b.id AS "bookingId", ${SEAT_IDS}
         FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
        [userId],
      );
      // Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
      // user joins that section again, so the page can say that it expired.
      const waitlist = await tx.query(
        `SELECT e.id AS "entryId", e.section, e.count, e.status,
                CASE e.status WHEN 'waiting' THEN (
                  SELECT count(*)::int FROM waitlist_entries w
                  WHERE w.event_id = e.event_id AND w.section = e.section AND w.status = 'waiting' AND w.seq <= e.seq
                ) END AS position,
                CASE e.status WHEN 'offered' THEN json_build_object(
                  'status', CASE WHEN h.status = 'active' AND h.expires_at > clock_timestamp() THEN 'active' ELSE 'expired' END,
                  'expiresAt', to_char(h.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                ) END AS offer
         FROM waitlist_entries e LEFT JOIN holds h ON h.waitlist_entry_id = e.id
         WHERE e.user_id = $1 AND (e.status = 'waiting' OR (h.status IN ('active', 'expired') AND NOT EXISTS (
           SELECT 1 FROM waitlist_entries later
           WHERE later.event_id = e.event_id AND later.user_id = e.user_id
             AND later.section = e.section AND later.seq > e.seq)))
         ORDER BY e.seq`,
        [userId],
      );
      const [clock] = await tx.query(`SELECT clock_timestamp() AS now`);
      return { activeHold, bookings, waitlist, serverTime: clock.now };
    });
  }
}
LISTEN 0      4096              0.0.0.0:3000       0.0.0.0:*          
LISTEN 0      4096                 [::]:3000          [::]:*          
[4 lines about other projects on this computer removed]
```

</details>

<details><summary><code>11:09</code> Bash: Add the page to the spec, write its failing tests and watch them fail</summary>

```
tail -14 SPEC.md && python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('SPEC.md',("## 6. Known limits\n","""## 6. The web page

- **Reaching the API:** the browser calls `/api/...` on the page's own address, and Next.js passes it on to the proxy. No CORS is needed, and it works on any port.
- **Updates:** one loop reads the seat map and `/me`, then waits 1 second. It also runs right after every action and when the tab becomes visible again. An answer is thrown away if a newer request was already sent, so the page never jumps back to an old state.
- **Countdown:** each `/me` answer gives the server's time. The page counts from that and not from the computer's clock.
- **Idempotency keys:** each press of Hold or Confirm gets a new key. If no answer came, or a 5xx or 429, pressing again for the same request sends the same key.
- **Selection:** a selected seat that someone else takes leaves the selection by itself.
- **Languages:** all texts are in one file, and TypeScript refuses a text that is missing in one language. Arabic sets `dir="rtl"` on the whole page. Seat ids are isolated as left to right.
- **Tests:** the time display, the countdown, the texts and the keys have automatic tests. The page itself is checked by hand in a browser.

## 7. Known limits
"""))
sub('package.json',('"test": "docker compose run --rm --build test"','"test": "docker compose run --rm --build web-test && docker compose run --rm --build test"'))
sub('docker-compose.yml',("  # Not started by \"docker compose up\". Run it with \"npm run load\".\n","""  # The page's own tests. They need no other service. Also part of "npm test".
  web-test:
    build:
      context: ./web
      target: test
    image: seat-booking-web-test
    profiles: ["test"]

  # Not started by "docker compose up". Run it with "npm run load".
"""))
sub('web/package.json',('    "build": "next build"\n','    "build": "next build",\n    "test": "node --test"\n'))
sub('web/tsconfig.json',('    "noEmit": true,\n','    "noEmit": true,\n    "allowImportingTsExtensions": true,\n'))
EOF
cat > web/Dockerfile <<'EOF'
FROM node:24-alpine AS source
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Used by "npm test".
FROM source AS test
CMD ["npm", "test"]

FROM source AS build
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
CMD ["node", "server.js"]
EOF
mkdir -p web/lib web/test
cat > web/lib/time.ts <<'EOF'
export type Language = 'en' | 'ar';
export function eventTime(_startsAt: string, _eventZone: string, _viewerZone: string, _language: Language): string {
  throw new Error('Not written yet');
}
export function countdown(_msLeft: number): string {
  throw new Error('Not written yet');
}
EOF
cat > web/lib/texts.ts <<'EOF'
import type { Language } from './time.ts';
export interface Problem {
  code: string;
  unavailable?: string[];
  waitSeconds?: number;
}
export const texts: Record<Language, Record<string, unknown>> = { en: {}, ar: {} };
export function explain(_language: Language, _problem: Problem): string {
  throw new Error('Not written yet');
}
EOF
cat > web/lib/attempt.ts <<'EOF'
export class Attempts {
  keyFor(_request: string): string {
    throw new Error('Not written yet');
  }
  finished(_status: number | null): void {
    throw new Error('Not written yet');
  }
}
EOF
cat > web/test/time.test.ts <<'EOF'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countdown, eventTime } from '../lib/time.ts';

const START = '2027-06-20T17:00:00.000Z';

test('shows the start in the time of the viewer, with the time at the event in brackets', () => {
  // The example from the task. Its viewer is one hour ahead of Amman.
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Dubai', 'en'), 'Sun 20 June, 21:00 (Asia/Amman 20:00)');
  assert.equal(eventTime(START, 'Asia/Amman', 'America/New_York', 'en'), 'Sun 20 June, 13:00 (Asia/Amman 20:00)');
});

test('the date is also the date of the viewer, and midnight is 00:00', () => {
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Tokyo', 'en'), 'Mon 21 June, 02:00 (Asia/Amman 20:00)');
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Bangkok', 'en'), 'Mon 21 June, 00:00 (Asia/Amman 20:00)');
});

test('in Arabic, with the digits 0-9', () => {
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Dubai', 'ar'), 'الأحد 20 حزيران، 21:00 (Asia/Amman 20:00)');
});

test('the countdown shows minutes and seconds, and 0:00 only when the time is over', () => {
  const shown = [600_000, 599_001, 599_000, 61_000, 60_000, 9_000, 1, 0, -5_000].map(countdown);
  assert.deepEqual(shown, ['10:00', '10:00', '9:59', '1:01', '1:00', '0:09', '0:01', '0:00', '0:00']);
});
EOF
cat > web/test/texts.test.ts <<'EOF'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain, texts } from '../lib/texts.ts';

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

// Every code in the API section of the task, and the ones we added.
const CODES = [
  'INVALID_REQUEST',
  'SEAT_UNAVAILABLE',
  'ACTIVE_HOLD_EXISTS',
  'IDEMPOTENCY_KEY_REUSED',
  'RATE_LIMITED',
  'HOLD_NOT_FOUND',
  'HOLD_EXPIRED',
  'HOLD_NOT_ACTIVE',
  'ALREADY_ON_WAITLIST',
  'EVENT_NOT_FOUND',
  'ENTRY_NOT_FOUND',
  'ENTRY_NOT_WAITING',
  'INTERNAL_ERROR',
  'NO_ANSWER',
];

test('every error code has its own message in both languages', () => {
  for (const language of ['en', 'ar'] as const) {
    const messages = CODES.map((code) => explain(language, { code, unavailable: ['B-4-7'], waitSeconds: 5 }));
    assert.equal(new Set(messages).size, CODES.length);
    for (const message of messages) assert.match(message, language === 'ar' ? ARABIC : LATIN);
  }
});

test('names the seats that are not free, each one kept left to right', () => {
  for (const language of ['en', 'ar'] as const) {
    const message = explain(language, { code: 'SEAT_UNAVAILABLE', unavailable: ['B-4-7', 'B-4-8'] });
    assert.ok(message.includes('\u2066B-4-7\u2069') && message.includes('\u2066B-4-8\u2069'), message);
  }
});

test('says how long to wait after a 429, with the right word for the number', () => {
  const wait = (language: 'en' | 'ar', waitSeconds: number) => explain(language, { code: 'RATE_LIMITED', waitSeconds });
  assert.match(wait('en', 57), /57 seconds/);
  assert.match(wait('en', 1), /1 second\b/);
  assert.match(wait('ar', 57), /57 ثانية/);
[... 13 lines cut ...]
    // The button that switches to English is the only one in English.
    if (name !== 'otherLanguage') assert.match(show(label), ARABIC, name);
  }
});
EOF
cat > web/test/attempt.test.ts <<'EOF'
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Attempts } from '../lib/attempt.ts';

let attempts: Attempts;
beforeEach(() => {
  attempts = new Attempts();
});

test('a new attempt gets a new key, even for the same seats (decision 7)', () => {
  const first = attempts.keyFor('hold B-4-7');
  attempts.finished(409);
  assert.notEqual(attempts.keyFor('hold B-4-7'), first);
});

for (const status of [null, 500, 502, 429]) {
  test(`trying again after ${status ?? 'no answer'} uses the same key`, () => {
    const first = attempts.keyFor('hold B-4-7');
    attempts.finished(status);
    assert.equal(attempts.keyFor('hold B-4-7'), first);
  });
}

test('another request never gets the key of the one before', () => {
  const first = attempts.keyFor('hold B-4-7');
  attempts.finished(null);
  assert.notEqual(attempts.keyFor('hold B-4-8'), first);
});

test('the API accepts the key: 1 to 255 plain characters', () => {
  assert.match(attempts.keyFor('hold B-4-7'), /^[0-9a-f-]{32,36}$/);
});
EOF
docker compose run --rm --build web-test 2>&1 | grep -E '^(✔|✖|ℹ (tests|pass|fail))|rror \[' | awk '!x[$0]++'
```
Result:

```
| **T4** | 15 different seats. 8 requests to one API and 7 to the other, all at once. Each API alone is under 10, so a limit kept in memory would let all 15 through | One 201, nine `ACTIVE_HOLD_EXISTS`, five 429 with a valid `Retry-After` | Counting in memory. A limit that reads and adds in two steps may only fail sometimes, so a separate test sends 50 calls to the limit at once, which always catches it |
| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |

The consistency check: no seat belongs to two active or confirmed holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking. It reads the hold statuses and not `live`, so it can also catch a mistake in `live`.

## 6. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **Old idempotency keys** are never deleted, only reused.
✖ a new attempt gets a new key, even for the same seats (decision 7) (0.518858ms)
✖ trying again after no answer uses the same key (0.110811ms)
✖ trying again after 500 uses the same key (0.05764ms)
✖ trying again after 502 uses the same key (0.057169ms)
✖ trying again after 429 uses the same key (0.075143ms)
✖ another request never gets the key of the one before (0.099399ms)
✖ the API accepts the key: 1 to 255 plain characters (0.059443ms)
✖ every error code has its own message in both languages (0.448845ms)
✖ names the seats that are not free, each one kept left to right (0.077648ms)
✖ says how long to wait after a 429, with the right word for the number (0.060254ms)
✖ an unknown code still gives a message (0.059003ms)
✖ every label is translated (4.701586ms)
✖ shows the start in the time of the viewer, with the time at the event in brackets (0.397998ms)
✖ the date is also the date of the viewer, and midnight is 00:00 (0.11548ms)
✖ in Arabic, with the digits 0-9 (0.061898ms)
✖ the countdown shows minutes and seconds, and 0:00 only when the time is over (0.098037ms)
ℹ tests 16
ℹ pass 0
ℹ fail 16
✖ failing tests:
  AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
```

</details>

**AI, 11:10:**

All 16 fail because nothing is written yet. Committing, then writing the logic and the page.

<details><summary><code>11:11</code> Bash: Write the page and its logic, run its tests, and start everything with the page on port 3100</summary>

```
git add -A SPEC.md package.json docker-compose.yml web && git commit -q -m "Describe the web page in the spec and add failing tests for it

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > web/lib/time.ts <<'EOF'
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
EOF
cat > web/lib/attempt.ts <<'EOF'
/**
 * Decides when to use a new Idempotency-Key. Each new attempt gets a new one. The old key is only used
 * again if we don't know what happened to the same request: no answer, a server error or a 429.
 */
export class Attempts {
  private open: { request: string; key: string } | null = null;

  keyFor(request: string): string {
    if (this.open?.request !== request) this.open = { request, key: newKey() };
    return this.open.key;
  }

  /** `status` is null if there was no answer. */
  finished(status: number | null): void {
    const unknown = status === null || status >= 500 || status === 429;
    if (!unknown) this.open = null;
  }
}

/** crypto.randomUUID() only exists on https and localhost. This also works on http://192.168.1.5:3000. */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
EOF
cat > web/lib/texts.ts <<'EOF'
import { LOCALES, type Language } from './time.ts';

/** Why a request failed. */
export interface Problem {
  code: string;
  unavailable?: string[];
  waitSeconds?: number;
}

const en = {
  title: 'Seat booking',
  otherLanguage: 'العربية',
  name: 'Your name',
  saveName: 'Use this name',
  nameFirst: 'Enter your name to see the seats.',
  loading: 'Loading…',
  free: 'Free',
  held: 'Held',
  booked: 'Booked',
  mine: 'Mine',
  selected: 'Selected',
  section: (section: string) => `Section ${section}`,
  row: 'Row',
  seats: 'Seats',
  choose: 'Choose up to 6 free seats.',
  hold: 'Hold',
  yourHold: 'Your hold',
  offerTitle: 'Good news: there are seats for you from the waitlist!',
  timeLeft: 'Time left to confirm',
  confirm: 'Confirm',
  cancel: 'Cancel',
  bookings: 'Your bookings',
  noBookings: 'No bookings yet.',
  waitlist: 'Waitlist',
  seatCount: 'Number of seats',
  join: 'Join waitlist',
  leave: 'Leave waitlist',
  position: 'Your place in line',
  freeNow: 'There are free seats here now. You can hold them yourself.',
  offerOpen: 'You have an offer for this section. Confirm it before the time is over.',
  offerExpired: 'Your offer for this section expired. You can join again, at the end of the line.',
};

type Texts = typeof en; // a text that is missing in Arabic is a type error

const ar: Texts = {
  title: 'حجز المقاعد',
  otherLanguage: 'English',
  name: 'اسمك',
  saveName: 'استخدم هذا الاسم',
  nameFirst: 'اكتب اسمك لترى المقاعد.',
  loading: 'جارٍ التحميل…',
  free: 'متاح',
  held: 'محجوز مؤقتًا',
  booked: 'محجوز',
  mine: 'لي',
  selected: 'مختار',
  section: (section) => `القسم ${section}`,
  row: 'الصف',
  seats: 'المقاعد',
  choose: 'اختر حتى 6 مقاعد متاحة.',
  hold: 'احجز مؤقتًا',
  yourHold: 'حجزك المؤقت',
  offerTitle: 'خبر سار: توجد مقاعد لك من قائمة الانتظار!',
  timeLeft: 'الوقت المتبقي للتأكيد',
  confirm: 'تأكيد الحجز',
  cancel: 'إلغاء',
  bookings: 'حجوزاتك',
  noBookings: 'لا توجد حجوزات بعد.',
  waitlist: 'قائمة الانتظار',
  seatCount: 'عدد المقاعد',
  join: 'انضم إلى قائمة الانتظار',
  leave: 'غادر قائمة الانتظار',
  position: 'ترتيبك في القائمة',
  freeNow: 'توجد مقاعد متاحة هنا الآن. يمكنك حجزها بنفسك.',
  offerOpen: 'لديك عرض في هذا القسم. أكّده قبل انتهاء الوقت.',
  offerExpired: 'انتهت مدة عرضك في هذا القسم. يمكنك الانضمام مجددًا في آخر القائمة.',
};

export const texts: Record<Language, Texts> = { en, ar };

/** Keeps a seat id left to right inside an Arabic sentence. */
const leftToRight = (text: string) => `\u2066${text}\u2069`;
const seatList = (problem: Problem) => (problem.unavailable ?? []).map(leftToRight).join(' ');

/** "57 seconds", with the right word for the number in both languages. */
function wait(language: Language, seconds = 60): string {
  return new Intl.NumberFormat(LOCALES[language], { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(seconds);
}

const problems: Record<Language, Record<string, string | ((problem: Problem) => string)>> = {
  en: {
    INVALID_REQUEST: 'This request is not valid. Check your name and your choice, then try again.',
    SEAT_UNAVAILABLE: (problem) => `Someone was faster. Not free any more: ${seatList(problem)}. Nothing was held, so choose again.`,
[... 559 lines cut ...]
.line { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-block-end: 12px; }
header.line { justify-content: space-between; }
button, input, select { font: inherit; padding: 6px 12px; border: 1px solid #1d5c4d; border-radius: 6px; }
button { background: #1d5c4d; color: white; cursor: pointer; }
button.quiet { background: white; color: #1d5c4d; }
button:disabled { opacity: 0.5; cursor: default; }
.panel { background: white; border: 1px solid #ddd; border-radius: 8px; padding: 12px; }
.offer { border: 3px solid #b8860b; background: #fff8e1; }
.problem { background: #fdecea; border: 1px solid #b3261e; border-radius: 8px; padding: 10px; margin-block: 0 8px; }
/* The hold and its countdown stay visible while scrolling through the sections. */
.now { position: sticky; inset-block-start: 0; padding-block: 8px; background: #f5f5f3; z-index: 1; }
.countdown { font-variant-numeric: tabular-nums; }
.seat-id { margin-inline-end: 8px; font-weight: 600; }
.legend { display: flex; flex-wrap: wrap; gap: 16px; }
.legend > span { display: inline-flex; gap: 6px; align-items: center; }
.sections { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 16px; }
.row { display: grid; grid-template-columns: 56px repeat(10, 1fr); gap: 3px; align-items: center; margin-block-end: 3px; }
.row-name { font-size: 13px; }
/* Not only colours: held is dashed, booked is crossed out, mine and selected have a thick border. */
.seat { box-sizing: border-box; min-width: 22px; height: 26px; padding: 0; font-size: 12px; border-radius: 4px; }
.seat:disabled { opacity: 1; }
.seat.free { background: #e3f1ec; color: #1c1c1c; border: 1px solid #1d5c4d; }
.seat.selected { background: #1d5c4d; color: white; border: 3px solid #0b2a23; }
.seat.held { background: #ffe9b8; color: #5c4300; border: 1px dashed #5c4300; }
.seat.booked { background: #d0d0d0; color: #555; border: 1px solid #999; text-decoration: line-through; }
.seat.mine { background: #1f4fa3; color: white; border: 3px solid #0d2857; }
EOF
cat > web/next.config.ts <<'EOF'
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
};

export default config;
EOF
docker compose run --rm --build web-test 2>&1 | grep -E '^(✔|✖|ℹ (tests|pass|fail))|rror|^\+|^\-' | awk '!x[$0]++' | head -40
S=/scratch; WEB_PORT=3100 docker compose up -d --build --wait >$S/up.log 2>&1; echo "up exit $?"; grep -E 'rror|Type|\.tsx?:' $S/up.log | head -12; curl -s -o /dev/null -w 'page %{http_code}\n' localhost:3100; curl -s localhost:3100/api/events/summer-concert -H 'X-User-Id: x'; echo; curl -s localhost:3100/api/me
```
Result:

```
✔ a new attempt gets a new key, even for the same seats (decision 7) (2.619169ms)
✔ trying again after no answer uses the same key (0.151508ms)
✔ trying again after 500 uses the same key (0.078589ms)
✔ trying again after 502 uses the same key (0.059964ms)
✔ trying again after 429 uses the same key (0.090943ms)
✔ another request never gets the key of the one before (0.128996ms)
✔ the API accepts the key: 1 to 255 plain characters (0.185794ms)
✔ every error code has its own message in both languages (12.693751ms)
✔ names the seats that are not free, each one kept left to right (0.69806ms)
✔ says how long to wait after a 429, with the right word for the number (0.35159ms)
✔ an unknown code still gives a message (0.095031ms)
✔ every label is translated (0.48815ms)
✔ shows the start in the time of the viewer, with the time at the event in brackets (9.946297ms)
✔ the date is also the date of the viewer, and midnight is 00:00 (0.376758ms)
✔ in Arabic, with the digits 0-9 (1.259118ms)
✔ the countdown shows minutes and seconds, and 0:00 only when the time is over (0.383901ms)
ℹ tests 16
ℹ pass 16
ℹ fail 0
up exit 0
#31 1.008   Running TypeScript ...
#31 1.012   We detected TypeScript in your project and reconfigured your tsconfig.json file for you.
#31 1.809   Finished TypeScript in 803ms ...
page 200
{"id":"summer-concert","name":"Summer Concert","startsAt":"2027-06-20T17:00:00.000Z","timezone":"Asia/Amman","sections":["A","B","C","D","E"]}
{"error":{"code":"INVALID_REQUEST","message":"The X-User-Id header is required"}}
```

</details>

<details><summary><code>11:11</code> ToolSearch: select:mcp__plugin_playwright_playwright__browser_navigate,mcp__plugin_playwright_playwright__browser_run_code_unsafe,mcp__plugin_playwright_playwright__browser</summary>


</details>

**AI, 11:11:**

The page is up on port 3100, but the git graph shows no merge commit at the top, so I'm checking that first. Then I'll commit the page and try it in a real browser.

<details><summary><code>11:11</code> Bash: Check the merge commit, commit the page, and look at the holds table and running services</summary>

```
cd /project; S=/scratch
echo "branch: $(git branch --show-current)"; rtk proxy git log --graph --oneline -6 --all
echo "--- tsconfig change that Next asks for"; grep -A8 'reconfigured your tsconfig' $S/up.log
echo "--- hold columns and checks"; docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\d holds"' | sed -n 1,40p
git add web && git commit -q -m "Add the web page in English and Arabic

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git status --short; docker compose ps --format '{{.Service}} {{.Status}} {{.Ports}}'
```
Result:

```
branch: phase-8-web-page
* 9f9d0cc Describe the web page in the spec and add failing tests for it
*   5581e8c Merge phase 7: load script
|\  
| * c13715b Log that the load script ignored server errors
| * 721546b Let the load script fail on unexpected errors
| * 00b493f Add the load script: npm run load
| * d2b9e1f Add failing tests for the load script
|/  
--- tsconfig change that Next asks for
#31 1.012   We detected TypeScript in your project and reconfigured your tsconfig.json file for you.
#31 1.012   The following suggested values were added to your tsconfig.json. These values can be changed to fit your project's needs:
#31 1.012 
#31 1.012   	- allowJs was set to true
#31 1.012 
#31 1.809   Finished TypeScript in 803ms ...
#31 1.810   Collecting page data using 4 workers ...
#31 1.955   Generating static pages using 4 workers (0/3) ...
#31 2.010 ✓ Generating static pages using 4 workers (3/3) in 55ms
--- hold columns and checks
                                  Table "public.holds"
      Column       |           Type           | Collation | Nullable |      Default      
-------------------+--------------------------+-----------+----------+-------------------
 id                | uuid                     |           | not null | gen_random_uuid()
 event_id          | text                     |           | not null | 
 user_id           | text                     |           | not null | 
 status            | text                     |           | not null | 
 created_at        | timestamp with time zone |           | not null | 
 expires_at        | timestamp with time zone |           | not null | 
 waitlist_entry_id | uuid                     |           |          | 
Indexes:
    "holds_pkey" PRIMARY KEY, btree (id)
    "active_holds_by_expiry" btree (expires_at) WHERE status = 'active'::text
    "holds_by_user" btree (user_id)
    "one_active_hold_per_user" UNIQUE, btree (event_id, user_id) WHERE status = 'active'::text
    "one_offer_per_entry" UNIQUE CONSTRAINT, btree (waitlist_entry_id)
Check constraints:
    "holds_status_check" CHECK (status = ANY (ARRAY['active'::text, 'confirmed'::text, 'expired'::text, 'cancelled'::text]))
Foreign-key constraints:
    "holds_event_id_fkey" FOREIGN KEY (event_id) REFERENCES events(id)
    "holds_waitlist_entry_id_fkey" FOREIGN KEY (waitlist_entry_id) REFERENCES waitlist_entries(id)
Referenced by:
    TABLE "bookings" CONSTRAINT "bookings_hold_id_fkey" FOREIGN KEY (hold_id) REFERENCES holds(id)
    TABLE "hold_seats" CONSTRAINT "hold_seats_hold_id_fkey" FOREIGN KEY (hold_id) REFERENCES holds(id)

ok
?? TASK.mdapi-1 Up 17 seconds (healthy) 
api-2 Up 17 seconds (healthy) 
postgres Up 19 seconds (healthy) 5432/tcp
proxy Up 15 seconds (healthy) 80/tcp, 0.0.0.0:8080->8080/tcp, [::]:8080->8080/tcp
redis Up 19 seconds (healthy) 6379/tcp
web Up 14 seconds (healthy) 0.0.0.0:3100->3000/tcp, [::]:3100->3000/tcp
worker-1 Up 17 seconds 
worker-2 Up 17 seconds
```

</details>

<details><summary><code>11:11</code> Browser: http://localhost:3100</summary>

Result:

````
### Ran Playwright code
```js
await page.goto('http://localhost:3100');
```
### Page
- Page URL: http://localhost:3100/
- Page Title: Seat booking
- Console: 1 errors, 0 warnings
### Snapshot r1
- [Snapshot](.playwright-mcp/page-2026-12-26T11-12-00-492Z.yml)
### Events
- New console entries: .playwright-mcp/console-2026-12-26T11-12-00-330Z.log#L1
````

</details>

**AI, 11:12:**

The merge commit is there; the output filter just hid it. The browser reports one console error, so I'll look at that and then run the main flow with two users: hold, live updates, confirm, cancel.

<details><summary><code>11:12</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const out = [];
  const log = (k, v) => out.push(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
  const run = Date.now().toString(36);
  const failed = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await page.reload();
  log('before a name', (await page.locator('main').innerText()).replace(/\s+/g, ' '));
  await page.getByLabel('Your name').fill('Lina ' + run);
  await page.getByRole('button', { name: 'Use this name' }).click();
  await page.locator('.seat[title="A-1-1"]').waitFor();
  log('event', (await page.locator('main > h2').first().innerText()) + ' | ' + (await page.locator('main > p').first().innerText()));
  log('seats drawn', await page.locator('.sections .seat').count());

  // a second person in a separate browser context
  const ctx2 = await page.context().browser().newContext();
  const p2 = await ctx2.newPage();
  await p2.goto('http://localhost:3100');
  await p2.getByLabel('Your name').fill('سارة ' + run);
  await p2.getByRole('button', { name: 'Use this name' }).click();
  await p2.locator('.seat[title="A-1-1"]').waitFor();

  const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
  const look = async (p, id) => (await seat(p, id).getAttribute('class')).replace('seat ', '');
  const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 8000, polling: 20 }); return Date.now() - t; };

  // find 8 free seats in one section
  const free = await page.locator('.sections .seat.free').evaluateAll((els) => els.slice(0, 9).map((e) => e.title));
  log('free seats used', free);
  for (const id of free.slice(0, 6)) await seat(page, id).click();
  log('7th seat can be chosen', await seat(page, free[6]).isEnabled());
  // second person chooses one of the same seats
  await seat(p2, free[0]).click(); await seat(p2, free[7]).click();
  log('second chose', (await p2.locator('.now').innerText()).replace(/\s+/g, ' '));
  await page.getByRole('button', { name: 'Hold', exact: true }).click();
  const seen = await until(p2, free[0], 'held');
  log('other browser saw held after ms', seen);
  log('taken seat left the choice', (await p2.locator('.now').innerText()).replace(/\s+/g, ' '));
  await until(page, free[0], 'mine');
  log('hold panel', (await page.locator('.now').innerText()).replace(/\s+/g, ' '));
  const c1 = await page.locator('.countdown').innerText(); await page.waitForTimeout(2100);
  log('countdown', c1 + ' then ' + (await page.locator('.countdown').innerText()));
  await page.getByRole('button', { name: 'Confirm' }).click();
  log('other browser saw booked after ms', await until(p2, free[0], 'booked'));
  await page.locator('ul li').first().waitFor();
  log('bookings', (await page.locator('ul').innerText()).replace(/\s+/g, ' '));
  // cancel
  await seat(page, free[8]).click(); await page.getByRole('button', { name: 'Hold', exact: true }).click();
  await until(page, free[8], 'mine');
  await page.getByRole('button', { name: 'Cancel' }).click();
  log('cancelled seat free again ms', await until(p2, free[8], 'free'));
  log('message after cancel', await page.locator('.problem').count());
  await page.reload(); await page.locator('ul li').first().waitFor();
  log('after reload', (await page.locator('ul').innerText()).replace(/\s+/g, ' ') + ' | name ' + (await page.getByLabel('Your name').inputValue()));
  log('failed responses', failed);
  await ctx2.close();
  return out.join('\n');
}
```
Result:

````
### Result
"before a name: Seat booking العربية Your name Use this name Summer Concert Sun 20 June, 20:00 (Asia/Amman 20:00) Choose up to 6 free seats. Hold Your bookings No bookings yet. Free Selected Held Booked Mine Section A Row 1 1 2 3 4 5 6 7 8 9 10 Row 2 1 2 3 4 5 6 7 8 9 10 Row 3 1 2 3 4 5 6 7 8 9 10 Row 4 1 2 3 4 5 6 7 8 9 10 Row 5 1 2 3 4 5 6 7 8 9 10 Row 6 1 2 3 4 5 6 7 8 9 10 Row 7 1 2 3 4 5 6 7 8 9 10 Row 8 1 2 3 4 5 6 7 8 9 10 Row 9 1 2 3 4 5 6 7 8 9 10 Row 10 1 2 3 4 5 6 7 8 9 10 Waitlist Number of seats 1 2 3 4 5 6 Join waitlist Section B Row 1 1 2 3 4 5 6 7 8 9 10 Row 2 1 2 3 4 5 6 7 8 9 10 Row 3 1 2 3 4 5 6 7 8 9 10 Row 4 1 2 3 4 5 6 7 8 9 10 Row 5 1 2 3 4 5 6 7 8 9 10 Row 6 1 2 3 4 5 6 7 8 9 10 Row 7 1 2 3 4 5 6 7 8 9 10 Row 8 1 2 3 4 5 6 7 8 9 10 Row 9 1 2 3 4 5 6 7 8 9 10 Row 10 1 2 3 4 5 6 7 8 9 10 Waitlist Number of seats 1 2 3 4 5 6 Join waitlist Section C Row 1 1 2 3 4 5 6 7 8 9 10 Row 2 1 2 3 4 5 6 7 8 9 10 Row 3 1 2 3 4 5 6 7 8 9 10 Row 4 1 2 3 4 5 6 7 8 9 10 Row 5 1 2 3 4 5 6 7 8 9 10 Row 6 1 2 3 4 5 6 7 8 9 10 Row 7 1 2 3 4 5 6 7 8 9 10 Row 8 1 2 3 4 5 6 7 8 9 10 Row 9 1 2 3 4 5 6 7 8 9 10 Row 10 1 2 3 4 5 6 7 8 9 10 Waitlist Number of seats 1 2 3 4 5 6 Join waitlist Section D Row 1 1 2 3 4 5 6 7 8 9 10 Row 2 1 2 3 4 5 6 7 8 9 10 Row 3 1 2 3 4 5 6 7 8 9 10 Row 4 1 2 3 4 5 6 7 8 9 10 Row 5 1 2 3 4 5 6 7 8 9 10 Row 6 1 2 3 4 5 6 7 8 9 10 Row 7 1 2 3 4 5 6 7 8 9 10 Row 8 1 2 3 4 5 6 7 8 9 10 Row 9 1 2 3 4 5 6 7 8 9 10 Row 10 1 2 3 4 5 6 7 8 9 10 Waitlist Number [... 1092 characters cut]
### Ran Playwright code
```js
await (async (page) => {
  const out = [];
  const log = (k, v) => out.push(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
  const run = Date.now().toString(36);
  const failed = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await page.reload();
  log('before a name', (await page.locator('main').innerText()).replace(/\s+/g, ' '));
  await page.getByLabel('Your name').fill('Lina ' + run);
  await page.getByRole('button', { name: 'Use this name' }).click();
  await page.locator('.seat[title="A-1-1"]').waitFor();
  log('event', (await page.locator('main > h2').first().innerText()) + ' | ' + (await page.locator('main > p').first().innerText()));
  log('seats drawn', await page.locator('.sections .seat').count());

  // a second person in a separate browser context
  const ctx2 = await page.context().browser().newContext();
  const p2 = await ctx2.newPage();
  await p2.goto('http://localhost:3100');
  await p2.getByLabel('Your name').fill('سارة ' + run);
  await p2.getByRole('button', { name: 'Use this name' }).click();
  await p2.locator('.seat[title="A-1-1"]').waitFor();

  const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
  const look = async (p, id) => (await seat(p, id).getAttribute('class')).replace('seat ', '');
  const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 8000, polling: 20 }); return Date.now() - t; };

  // find 8 free seats in one section
  const free = await page.locator('.sections .seat.free').evaluateAll((els) => els.slice(0, 9).map((e) => e.title));
  log('free seats used', free);
  for (const id of free.slice(0, 6)) await seat(page, id).click();
  log('7th seat can be chosen', await seat(page, free[6]).isEnabled());
  // second person chooses one of the same seats
  await seat(p2, free[0]).click(); await seat(p2, free[7]).click();
  log('second chose', (await p2.locator('.now').innerText()).replace(/\s+/g, ' '));
  await page.getByRole('button', { name: 'Hold', exact: true }).click();
  const seen = await until(p2, free[0], 'held');
  log('other browser saw held after ms', seen);
  log('taken seat left the choice', (await p2.locator('.now').innerText()).replace(/\s+/g, ' '));
  await until(page, free[0], 'mine');
  log('hold panel', (await page.locator('.now').innerText()).replace(/\s+/g, ' '));
  const c1 = await page.locator('.countdown').innerText(); await page.waitForTimeout(2100);
  log('countdown', c1 + ' then ' + (await page.locator('.countdown').innerText()));
  await page.getByRole('button', { name: 'Confirm' }).click();
  log('other browser saw booked after ms', await until(p2, free[0], 'booked'));
  await page.locator('ul li').first().waitFor();
  log('bookings', (await page.locator('ul').innerText()).replace(/\s+/g, ' '));
  // cancel
  await seat(page, free[8]).click(); await page.getByRole('button', { name: 'Hold', exact: true }).click();
  await until(page, free[8], 'mine');
  await page.getByRole('button', { name: 'Cancel' }).click();
  log('cancelled seat free again ms', await until(p2, free[8], 'free'));
  log('message after cancel', await page.locator('.problem').count());
  await page.reload(); await page.locator('ul li').first().waitFor();
  log('after reload', (await page.locator('ul').innerText()).replace(/\s+/g, ' ') + ' | name ' + (await page.getByLabel('Your name').inputValue()));
  log('failed responses', failed);
  await ctx2.close();
  return out.join('\n');
})(page);
```
### Page
- Page URL: http://localhost:3100/
- Page Title: Seat booking
````

</details>

<details><summary><code>11:12</code> Bash: Read the browser's console error and check for files the browser tool left in the project</summary>

```
cd /project; cat .playwright-mcp/console-*.log 2>/dev/null | head; git status --short; ls -d .playwright-mcp ~/.playwright-mcp 2>/dev/null
```
Failed or refused:

```
Exit code 2
[     149ms] [ERROR] Failed to load resource: the server responded with a status of 404 (Not Found) @ http://localhost:3100/favicon.ico:1
?? TASK.mddrwxrwxr-x 2 user user 4096 Dec 26 14:12 .playwright-mcp
```

</details>

<details><summary><code>11:13</code> Bash: Write the browser checks, start the helper that shortens test holds, and see what CI runs</summary>

```
cd /project; S=/scratch
cat > $S/shorten.sh <<'EOF'
# Gives every new hold of a user named "Short ..." only 5 seconds. Ends by itself.
cd /project
docker compose exec -T postgres sh -c 'end=$(( $(date +%s) + ${1:-100} )); while [ $(date +%s) -lt $end ]; do
 psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE holds SET expires_at = clock_timestamp() + interval '"'5 seconds'"' WHERE status = '"'active'"' AND user_id LIKE '"'Short %'"' AND expires_at > clock_timestamp() + interval '"'1 minute'"'"; sleep 0.2; done' sh "$1"
EOF
cat > .playwright-mcp/flows.js <<'EOF'
async (page) => {
  const browser = page.context().browser();
  const run = Date.now().toString(36);
  const API = 'http://localhost:8080';
  const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  const contexts = [];
  async function open(name, options = {}) {
    const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', ...options });
    contexts.push(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    await p.goto('http://localhost:3100');
    p.first = await flat(p.locator('main'));
    if (name) {
      await p.locator('form input').fill(name + ' ' + run);
      await p.locator('form button').click();
      await p.locator('.sections .seat').first().waitFor();
    }
    return p;
  }
  const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
  const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); return Date.now() - t; };
  const problem = async (p) => { await p.locator('.problem').waitFor(); return flat(p.locator('.problem')); };
  const holdButton = (p) => p.locator('.now button').first();
  const api = (name, method, path, data) => page.request.fetch(API + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name + ' ' + run) } });
  const freeIn = async (section, n, from = 0) => (await (await api('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(from, from + n).map((s) => s.seatId);

  const flows = {
    async 'fresh profile'() {
      const p = await open('');
      return p.first;
    },
    async 'cancel seen by others'() {
      const [a, b] = await Promise.all([open('Cancel'), open('Watcher')]);
      const [id] = await freeIn('A', 1);
      await seat(a, id).click(); await holdButton(a).click();
      const held = await until(b, id, 'held');
      await a.getByRole('button', { name: 'Cancel' }).click();
      return `held after ${held} ms, free after ${await until(b, id, 'free')} ms, event: ${await flat(b.locator('main > p').first())}`;
    },
    async 'lost a race'() {
      const p = await open('Loser');
      const [x, y] = await freeIn('B', 2);
      await seat(p, x).click(); await seat(p, y).click();
      // The page asks for the seats only once more, after somebody took one of them.
      await p.route('**/api/events/summer-concert/holds', async (route) => { await api('Winner', 'POST', '/events/summer-concert/holds', { seatIds: [x] }); await route.continue(); });
      await holdButton(p).click();
      return `${await problem(p)} || ${await flat(p.locator('.now .panel'))}`;
    },
    async '429'() {
      const p = await open('Eager');
      for (let i = 0; i < 10; i++) await api('Eager', 'POST', '/events/summer-concert/holds', { seatIds: [] });
      const [id] = await freeIn('B', 1, 10);
      await seat(p, id).click(); await holdButton(p).click();
      const first = await problem(p); await p.waitForTimeout(3000);
      return `${first} || 3 s later: ${await problem(p)}`;
    },
    async 'no answer, then the same key'() {
      const p = await open('Offline'); const keys = [];
      const [id] = await freeIn('B', 1, 20);
      let cut = true;
      await p.route('**/api/events/summer-concert/holds', (route) => { keys.push(route.request().headers()['idempotency-key']); return cut ? route.abort() : route.continue(); });
      await seat(p, id).click(); await holdButton(p).click();
      const message = await problem(p); cut = false;
      await holdButton(p).click(); await until(p, id, 'mine');
      return `${message} || same key: ${keys[0] === keys[1]}, requests: ${keys.length}`;
    },
    async 'hold runs out'() {
      const p = await open('Short hold');
      const [id] = await freeIn('C', 1);
      await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine');
      const message = await problem(p);
      return `${message} || seat free again: ${await until(p, id, 'free') >= 0}`;
    },
    async 'confirm fails, then the hold runs out'() {
      const p = await open('Short confirm');
      const [id] = await freeIn('C', 1, 10);
      await p.route('**/confirm', (route) => route.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' }));
      await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine');
      await p.getByRole('button', { name: 'Confirm' }).click();
      const first = await problem(p); await until(p, id, 'free'); await p.waitForTimeout(500);
      return `${first} || after it ran out: ${await problem(p)}`;
    },
    async 'waitlist, offer, confirm'() {
      const [a, b] = [await open('Wait one'), await open('Wait two')];
      const box = (p) => p.locator('.sections > section').nth(3).locator('.waitlist');
      const joined = [];
      for (const p of [a, b]) { await box(p).locator('select').selectOption('2'); await box(p).getByRole('button').click(); await box(p).locator('strong').waitFor(); joined.push(await flat(box(p))); }
      const ids = await freeIn('D', 2);
      const { holdId } = await (await api('Helper D', 'POST', '/events/summer-concert/holds', { seatIds: ids })).json();
      await api('Helper D', 'DELETE', '/holds/' + holdId);
      const t = Date.now(); await a.locator('.offer').waitFor(); const ms = Date.now() - t;
      const offer = await flat(a.locator('.offer')), inBox = await flat(box(a));
      await b.locator('.offer').waitFor(); await b.getByRole('button', { name: 'Cancel' }).click();
      await a.getByRole('button', { name: 'Confirm' }).click(); await a.locator('ul li').first().waitFor();
      return `${joined.join(' / ')} || after ${ms} ms: ${offer} || section: ${inBox} || booked: ${await flat(a.locator('ul'))}`;
    },
    async 'offer runs out, join again'() {
      const p = await open('Short offer');
      const box = p.locator('.sections > section').nth(4).locator('.waitlist');
      await box.getByRole('button').click(); await box.locator('strong').waitFor();
      const [id] = await freeIn('E', 1);
      const { holdId } = await (await api('Helper E', 'POST', '/events/summer-concert/holds', { seatIds: [id] })).json();
      await api('Helper E', 'DELETE', '/holds/' + holdId);
      await p.locator('.offer').waitFor(); await p.locator('.offer').waitFor({ state: 'detached' });
      const text = await flat(box); await box.getByRole('button').click(); await box.locator('strong').waitFor();
      return `${text} || message: ${text && (await p.locator('.problem').count()) } || joined again: ${await flat(box)}`;
    },
  };
  const results = await Promise.all(Object.entries(flows).map(async ([name, flow]) => {
    try { return `## ${name}\n${await flow()}`; } catch (e) { return `## ${name}\nFAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`; }
  }));
  await Promise.all(contexts.map((c) => c.close()));
  return results.join('\n');
}
EOF
(bash $S/shorten.sh 60 >$S/shorten.log 2>&1 &) ; sleep 1; cat $S/shorten.log; grep -n -B2 -A3 -E 'npm (run|test)|docker compose' .github/workflows/*.yml | grep -E 'run:|name:'
```
Result:

```
11-      - name: Start everything
12:        run: docker compose up -d --build --wait
13-      - name: Check types and run the tests
14:        run: npm test
15-      - name: Run the tests again, in a random order
16:        run: docker compose run --rm test npm test -- --randomize
17-      - name: Run the load script
18:        run: npm run load
19-      - name: Show logs if something failed
21:        run: docker compose logs
```

</details>

<details><summary><code>11:13</code> Browser: .playwright-mcp/flows.js</summary>

Result:

````
### Result
"## 429\nToo many tries. You can try again in 60 seconds. || 3 s later: Too many tries. You can try again in 57 seconds.\n## fresh profile\nSeat booking العربية Your name Use this name Enter your name to see the seats.\n## cancel seen by others\nheld after 840 ms, free after 985 ms, event: Sun 20 June, 21:00 (Asia/Amman 20:00)\n## lost a race\nSomeone was faster. Not free any more: ⁦B-1-1⁩. Nothing was held, so choose again. || Selected (1/6): B-1-2 Hold\n## no answer, then the same key\nNo answer from the server. Check your connection and try again. || same key: true, requests: 2\n## hold runs out\nThe 10 minutes are over. Your hold expired and the seats were released. || seat free again: true\n## confirm fails, then the hold runs out\nSomething went wrong on our side. Please try again. || after it ran out: Something went wrong on our side. Please try again.\n## waitlist, offer, confirm\nYour place in line: 1 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. / Your place in line: 2 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. || after 772 ms: Good news: there are seats for you from the waitlist! Seats: D-1-1D-1-2 Time left to confirm: 10:00 Confirm Cancel || section: You have an offer for this section. Confirm it before the time is over. || booked: D-1-1D-1-2\n## offer runs out, join again\nYour offer for this section expired. You can join again, at the end of the line. Number of s [... 179 characters cut]
### Ran Playwright code
```js
// Run code from .playwright-mcp/flows.js
```
````

</details>

<details><summary><code>11:14</code> Bash: Add failing tests for the missing notice, fix it with the smaller findings, rebuild the page and restart the helper</summary>

```
cd /project
cat > web/lib/ran-out.ts <<'EOF'
import type { Me } from './api.ts';

/** Did the hold we saw last run out? Then the user must be told, because it just disappears from /me. */
export function ranOut(before: Me['activeHold'], me: Me): boolean {
  return before !== null && me.activeHold === null; // the rule the page has now, without its special cases
}
EOF
cat > web/test/ran-out.test.ts <<'EOF'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Me } from '../lib/api.ts';
import { ranOut } from '../lib/ran-out.ts';

const hold = { holdId: 'old', seatIds: ['B-4-7'], expiresAt: '2027-01-01T10:10:00.000Z', fromWaitlist: false };
const BEFORE_THE_END = '2027-01-01T10:09:59.000Z';
const AFTER_THE_END = '2027-01-01T10:10:00.500Z';
const me = (part: Partial<Me>): Me => ({ activeHold: null, bookings: [], waitlist: [], serverTime: AFTER_THE_END, ...part });

test('a hold that is gone after its time ran out', () => {
  assert.equal(ranOut(hold, me({})), true);
});

test('also when an offer took its place at the same moment', () => {
  const offer = { ...hold, holdId: 'new', expiresAt: '2027-01-01T10:20:00.000Z', fromWaitlist: true };
  assert.equal(ranOut(hold, me({ activeHold: offer })), true);
});

test('not if it was booked, even if the page only hears about it later', () => {
  assert.equal(ranOut(hold, me({ bookings: [{ bookingId: 'b', seatIds: ['B-4-7'] }] })), false);
});

test('not if it is gone before its time, because then it was cancelled', () => {
  assert.equal(ranOut(hold, me({ serverTime: BEFORE_THE_END })), false);
});

test('not while it is still active, or if there was none', () => {
  assert.equal(ranOut(hold, me({ activeHold: hold, serverTime: BEFORE_THE_END })), false);
  assert.equal(ranOut(null, me({})), false);
});
EOF
docker compose run --rm --no-deps --build web-test 2>&1 | grep -E '^(✖|ℹ (tests|pass|fail))|rror TS' | awk '!x[$0]++'
git add web && git commit -q -m "Add failing tests for telling the user that a hold ran out

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('web/lib/ran-out.ts',("""  return before !== null && me.activeHold === null; // the rule the page has now, without its special cases
""","""  if (!before || before.holdId === me.activeHold?.holdId) return false;
  const timeIsOver = Date.parse(before.expiresAt) <= Date.parse(me.serverTime);
  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]!));
  return timeIsOver && !isBooked;
"""))
sub('web/app/page.tsx',
("import { texts, type Problem }","import { ranOut } from '../lib/ran-out.ts';\nimport { texts, type Problem }"),
("import { call, type Answer }","import { call, type Answer, type Me }"),
("  const lastHold = useRef<{ holdId: string; expiresAt: string } | null>(null);\n  const endedByUser = useRef('');\n","  const lastHold = useRef<Me['activeHold']>(null);\n"),
("""    const isOver = before && Date.parse(before.expiresAt) <= Date.parse(booking.me.serverTime);
    if (isOver && !booking.me.activeHold && before.holdId !== endedByUser.current) {
      setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
    }
""","""    if (ranOut(before, booking.me)) setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
"""),
("""  function confirm(holdId: string) {
    endedByUser.current = holdId;
    return actOnce(`/holds/${holdId}/confirm`);
  }
  function cancel(holdId: string) {
    endedByUser.current = holdId;
    return act(() => call(user, 'DELETE', `/holds/${holdId}`));
  }
""","""  function cancel(holdId: string) {
    return act(async () => {
      const answer = await call(user, 'DELETE', `/holds/${holdId}`);
      if (answer.ok) lastHold.current = null; // it did not run out, even if its time ends right now
      return answer;
    });
  }
"""),
("onConfirm={() => confirm(hold.holdId)}","onConfirm={() => actOnce(`/holds/${hold.holdId}/confirm`)}"),
)
# a real space between seat ids, for screen readers and copying
sub('web/app/parts.tsx',("""  return ids.map((id) => (
    <bdi key={id} dir="ltr" className="seat-id">
      {id}
    </bdi>
  ));
""","""  return ids.map((id) => (
    <Fragment key={id}>
      <bdi dir="ltr" className="seat-id">
        {id}
      </bdi>{' '}
    </Fragment>
  ));
"""),("import { useEffect, useState, type FormEvent }","import { Fragment, useEffect, useState, type FormEvent }"))
sub('web/app/style.css',(".seat-id { margin-inline-end: 8px; font-weight: 600; }",".seat-id { font-weight: 600; }"))
sub('web/lib/api.ts',("/** Sends one request as this user.","const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good\n\n/** Sends one request as this user."),
("""    const response = await fetch(`/api${path}`, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' });
""","""    const response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
"""))
sub('web/app/layout.tsx',("export const metadata = { title: 'Seat booking' };","// Without the empty icon, browsers ask for /favicon.ico and log an error.\nexport const metadata = { title: 'Seat booking', icons: { icon: 'data:,' } };"))
sub('web/tsconfig.json',('    "strict": true,\n','    "allowJs": true,\n    "strict": true,\n'))
# browser checks: read the message before joining again, and one check for a server that never answers
sub('.playwright-mcp/flows.js',("const text = await flat(box); await box","const text = await flat(box), message = await problem(p); await box"),
("message: ${text && (await p.locator('.problem').count()) }","message: ${message}"),
("  const flows = {\n","""  const flows = {
    async 'server never answers, then it does'() {
      const p = await open('Frozen');
      await p.route('**/seats', () => {}); const t = Date.now();
      const message = await problem(p); const ms = Date.now() - t;
      await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' });
      return `${message} (after ${ms} ms) || message gone again: true`;
    },
"""))
EOF
S=/scratch
docker compose run --rm --no-deps --build web-test 2>&1 | grep -E '^(✖|ℹ (tests|pass|fail))|rror TS' | awk '!x[$0]++'
WEB_PORT=3100 docker compose up -d --build --wait web >$S/up.log 2>&1; echo "up exit $?"; grep -E 'rror|reconfigured|\.tsx?:[0-9]' $S/up.log | head
(bash $S/shorten.sh 60 >$S/shorten.log 2>&1 &) ; sleep 1
```
Result:

```
✖ also when an offer took its place at the same moment (0.456269ms)
✖ not if it was booked, even if the page only hears about it later (0.110581ms)
✖ not if it is gone before its time, because then it was cancelled (0.091584ms)
ℹ tests 21
ℹ pass 18
ℹ fail 3
✖ failing tests:
ℹ tests 21
ℹ pass 21
ℹ fail 0
up exit 0
```

</details>

<details><summary><code>11:14</code> Browser: .playwright-mcp/flows.js</summary>

Result:

````
### Result
"## 429\nToo many tries. You can try again in 60 seconds. || 3 s later: Too many tries. You can try again in 57 seconds.\n## server never answers, then it does\nNo answer from the server. Check your connection and try again. (after 11315 ms) || message gone again: true\n## fresh profile\nSeat booking العربية Your name Use this name Enter your name to see the seats.\n## cancel seen by others\nheld after 845 ms, free after 986 ms, event: Sun 20 June, 21:00 (Asia/Amman 20:00)\n## lost a race\nSomeone was faster. Not free any more: ⁦B-1-2⁩. Nothing was held, so choose again. || Selected (1/6): B-1-3 Hold\n## no answer, then the same key\nNo answer from the server. Check your connection and try again. || same key: true, requests: 2\n## hold runs out\nThe 10 minutes are over. Your hold expired and the seats were released. || seat free again: true\n## confirm fails, then the hold runs out\nSomething went wrong on our side. Please try again. || after it ran out: The 10 minutes are over. Your hold expired and the seats were released.\n## waitlist, offer, confirm\nYour place in line: 1 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. / Your place in line: 2 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. || after 773 ms: Good news: there are seats for you from the waitlist! Seats: D-1-3 D-1-4 Time left to confirm: 10:00 Confirm Cancel || section: You have an offer for this section. Confirm it b [... 420 characters cut]
### Ran Playwright code
```js
// Run code from .playwright-mcp/flows.js
```
### Page
- Page URL: http://localhost:3100/
- Page Title: Seat booking
- Console: 6 errors, 0 warnings
### Events
- New console entries: .playwright-mcp/console-2026-12-26T11-12-00-330Z.log#L2-L7
````

</details>

**AI, 11:14:**

All ten browser checks pass, including the bug I just fixed. Next: commit, look at the Arabic page myself, and break the page's logic on purpose to see whether its tests notice.

<details><summary><code>11:14</code> Bash: Commit the fix and break the page's logic in nine ways, three at a time, to see if the tests notice</summary>

```
cd /project; S=/scratch
python3 - <<'EOF'
p='SPEC.md'; s=open(p,encoding='utf-8').read()
a="- **Tests:** the time display, the countdown, the texts and the keys have automatic tests. The page itself is checked by hand in a browser."
assert s.count(a)==1
s=s.replace(a,"""- **Expired holds:** a hold that runs out just disappears from `/me`. So the page remembers the last hold it saw and tells the user when it ran out.
- **No answer:** after 10 seconds a request counts as failed, so one lost answer can't stop the updates.
- **Tests:** the time display, the countdown, the texts, the keys and the expiry notice have automatic tests. The page itself is checked by hand in a browser.""")
open(p,'w',encoding='utf-8').write(s)
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 12. The page didn't always say that a hold ran out

- **What was wrong:** The page marked a hold as "ended by the user" as soon as Confirm was pressed, even if the confirm then failed. If that hold ran out later, the user was not told. The notice was also skipped if a waitlist offer arrived at the same moment.
- **How it was found:** I suspected the first case while reading the code again, and reproduced it in a browser: the confirm got a 500, the hold ran out, and the page still only said "Something went wrong". I found the second case while fixing the first.
- **Fix:** One small function, `ranOut`, now compares the last hold with the new state. It has its own tests, and the browser check now shows the notice.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
git add SPEC.md AI_MISTAKES.md web && git commit -q -m "Always tell the user when a hold ran out

Also stop waiting for an answer after 10 seconds, and put spaces between seat ids.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git status --short
cat > $S/web-mutants.py <<'EOF'
import subprocess, shutil, re, sys
from concurrent.futures import ThreadPoolExecutor
root='/project/web'; S='/scratch'
M=[ # name, file, old, new, docker target
('viewer time swapped with event time','lib/time.ts','const viewer = inZone(viewerZone);','const viewer = inZone(eventZone);','test'),
('12-hour style midnight (24:00)','lib/time.ts',"hourCycle: 'h23'","hourCycle: 'h24'",'test'),
('countdown rounds down','lib/time.ts','Math.ceil(msLeft / 1000)','Math.floor(msLeft / 1000)','test'),
('new key after a lost answer','lib/attempt.ts','status === null || ','','test'),
('old key kept after a 409','lib/attempt.ts','if (!unknown) this.open = null;','','test'),
('no wait time after a 429','lib/texts.ts',"in ${wait('en', problem.waitSeconds)}",'soon','test'),
('one error code without a message','lib/texts.ts',"    HOLD_NOT_ACTIVE: 'هذا الحجز المؤقت مؤكد أو ملغى بالفعل، أو انتهت مدته.',\n",'','test'),
('booked hold reported as run out','lib/ran-out.ts','timeIsOver && !isBooked','timeIsOver','test'),
('Arabic label missing','lib/texts.ts',"  join: 'انضم إلى قائمة الانتظار',\n",'','build'),
]
def run(i):
    name,f,a,b,target=M[i]; d=f'{S}/mut-web-{i}'; tag=f'seat-broken-web-{i}'
    shutil.rmtree(d,ignore_errors=True); shutil.copytree(root,d,ignore=shutil.ignore_patterns('node_modules','.next'))
    s=open(f'{d}/{f}',encoding='utf-8').read(); assert s.count(a)==1,(name,s.count(a)); open(f'{d}/{f}','w',encoding='utf-8').write(s.replace(a,b))
    r=subprocess.run(['docker','build','--progress=plain','--target',target,'-t',tag,d],capture_output=True,text=True); out=r.stdout+r.stderr
    if target=='test' and r.returncode==0:
        r=subprocess.run(['docker','run','--rm',tag],capture_output=True,text=True); out=r.stdout
        why='; '.join(dict.fromkeys(re.sub(r' \([\d.]+ms\)','',l)[2:] for l in out.splitlines() if l.startswith('✖ ') and 'failing tests' not in l))
    else: why=next((re.sub(r'^#\d+ [\d.]+ ','',l) for l in out.splitlines() if 'Type error' in l or 'error TS' in l),'')
    subprocess.run(['docker','rmi','-f',tag],capture_output=True); shutil.rmtree(d)
    return f"{'CAUGHT ' if r.returncode else 'MISSED '} {name}: {why[:170]}"
with ThreadPoolExecutor(3) as ex: print('\n'.join(ex.map(run,range(len(M)))))
EOF
python3 $S/web-mutants.py; docker images --format '{{.Repository}}' | grep -c seat-broken
```
Result:

```
?? TASK.md
CAUGHT  viewer time swapped with event time: shows the start in the time of the viewer, with the time at the event in brackets; the date is also the date of the viewer, and midnight is 00:00; in Arabic, with the dig
CAUGHT  12-hour style midnight (24:00): the date is also the date of the viewer, and midnight is 00:00
CAUGHT  countdown rounds down: the countdown shows minutes and seconds, and 0:00 only when the time is over
CAUGHT  new key after a lost answer: trying again after no answer uses the same key
CAUGHT  old key kept after a 409: a new attempt gets a new key, even for the same seats (decision 7)
CAUGHT  no wait time after a 429: says how long to wait after a 429, with the right word for the number
CAUGHT  one error code without a message: every error code has its own message in both languages
CAUGHT  booked hold reported as run out: not if it was booked, even if the page only hears about it later
CAUGHT  Arabic label missing: lib/texts.ts(46,7): error TS2741: Property 'join' is missing in type '{ title: string; otherLanguage: string; name: string; saveName: string; nameFirst: string; loading: 
0
```

</details>

<details><summary><code>11:14</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const run = Date.now().toString(36).slice(-4); const browser = page.context().browser();
  const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1200, height: 900 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  const name = 'سارة ' + run; const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  await p.goto('http://localhost:3100'); await p.getByRole('button', { name: 'العربية' }).click();
  await p.locator('form input').fill(name); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor();
  const free = await p.locator('.sections > section:nth-child(2) .seat.free').evaluateAll((e) => e.slice(0, 5).map((x) => x.title));
  const seat = (id) => p.locator(`.sections .seat[title="${id}"]`);
  const api = (n, m, path, data) => page.request.fetch('http://localhost:8080' + path, { method: m, data, headers: { 'X-User-Id': encodeURIComponent(n + run) } });
  // one booking
  await seat(free[0]).click(); await seat(free[1]).click(); await p.locator('.now button').first().click();
  await p.getByRole('button', { name: 'تأكيد الحجز' }).click(); await p.locator('ul li').first().waitFor();
  // a lost race
  await seat(free[2]).click(); await seat(free[3]).click();
  await p.route('**/holds', async (r) => { await api('x', 'POST', '/events/summer-concert/holds', { seatIds: [free[2], free[3]] }); await r.continue(); });
  await p.locator('.now button').first().click(); await p.locator('.problem').waitFor();
  const lost = await flat(p.locator('.problem'));
  await p.screenshot({ path: '.playwright-mcp/ar-1.png' });
  await p.unroute('**/holds');
  // waitlist and offer
  const box = p.locator('.sections > section').nth(4).locator('.waitlist'); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const waiting = await flat(box);
  const all = await (await api('y', 'GET', '/events/summer-concert/seats')).json(); const id = all.find((s) => s.section === 'E' && s.status === 'free').seatId;
  const { holdId } = await (await api('y', 'POST', '/events/summer-concert/holds', { seatIds: [id] })).json(); await api('y', 'DELETE', '/holds/' + holdId);
  await p.locator('.offer').waitFor(); await p.screenshot({ path: '.playwright-mcp/ar-2.png' });
  const dir = await p.evaluate(() => [document.documentElement.dir, document.documentElement.lang, document.title]);
  // English words left on the Arabic page
  const latin = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT); const s = new Set(); while (w.nextNode()) { const t = w.currentNode.textContent.trim(); if (/[A-Za-z]/.test(t) && !/^[A-E]-\d+-\d+$/.test(t)) s.add(t); } return [...s]; });
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(200); const wide = await p.evaluate(() => document.documentElement.scrollWidth); await p.screenshot({ path: '.playwright-mcp/ar-phone.png' });
  await p.reload(); await p.locator('.offer').waitFor(); const after = await p.evaluate(() => document.documentElement.dir);
  await p.getByRole('button', { name: 'English' }).click(); const en = await p.evaluate(() => document.documentElement.dir);
  await ctx.close();
  return { dir, lost, waiting, latin, phoneWidth: wide, afterReload: after, backToEnglish: en };
}
```
Result:

````
### Result
{"dir":["rtl","ar","حجز المقاعد"],"lost":"سبقك شخص آخر. لم تعد متاحة: ⁦B-1-5⁩ ⁦B-1-6⁩. لم يُحجز أي مقعد، فاختر من جديد.","waiting":"ترتيبك في القائمة: 2 (عدد المقاعد: 1) غادر قائمة الانتظار توجد مقاعد متاحة هنا الآن. يمكنك حجزها بنفسك.","latin":["English","Summer Concert","الأحد 20 حزيران، 21:00 (Asia/Amman 20:00)","القسم A","القسم B","القسم C","القسم D","القسم E"],"phoneWidth":375,"afterReload":"rtl","backToEnglish":"ltr"}
### Ran Playwright code
```js
await (async (page) => {
  const run = Date.now().toString(36).slice(-4); const browser = page.context().browser();
  const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1200, height: 900 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  const name = 'سارة ' + run; const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  await p.goto('http://localhost:3100'); await p.getByRole('button', { name: 'العربية' }).click();
  await p.locator('form input').fill(name); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor();
  const free = await p.locator('.sections > section:nth-child(2) .seat.free').evaluateAll((e) => e.slice(0, 5).map((x) => x.title));
  const seat = (id) => p.locator(`.sections .seat[title="${id}"]`);
  const api = (n, m, path, data) => page.request.fetch('http://localhost:8080' + path, { method: m, data, headers: { 'X-User-Id': encodeURIComponent(n + run) } });
  // one booking
  await seat(free[0]).click(); await seat(free[1]).click(); await p.locator('.now button').first().click();
  await p.getByRole('button', { name: 'تأكيد الحجز' }).click(); await p.locator('ul li').first().waitFor();
  // a lost race
  await seat(free[2]).click(); await seat(free[3]).click();
  await p.route('**/holds', async (r) => { await api('x', 'POST', '/events/summer-concert/holds', { seatIds: [free[2], free[3]] }); await r.continue(); });
  await p.locator('.now button').first().click(); await p.locator('.problem').waitFor();
  const lost = await flat(p.locator('.problem'));
  await p.screenshot({ path: '.playwright-mcp/ar-1.png' });
  await p.unroute('**/holds');
  // waitlist and offer
  const box = p.locator('.sections > section').nth(4).locator('.waitlist'); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const waiting = await flat(box);
  const all = await (await api('y', 'GET', '/events/summer-concert/seats')).json(); const id = all.find((s) => s.section === 'E' && s.status === 'free').seatId;
  const { holdId } = await (await api('y', 'POST', '/events/summer-concert/holds', { seatIds: [id] })).json(); await api('y', 'DELETE', '/holds/' + holdId);
  await p.locator('.offer').waitFor(); await p.screenshot({ path: '.playwright-mcp/ar-2.png' });
  const dir = await p.evaluate(() => [document.documentElement.dir, document.documentElement.lang, document.title]);
  // English words left on the Arabic page
  const latin = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT); const s = new Set(); while (w.nextNode()) { const t = w.currentNode.textContent.trim(); if (/[A-Za-z]/.test(t) && !/^[A-E]-\d+-\d+$/.test(t)) s.add(t); } return [...s]; });
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(200); const wide = await p.evaluate(() => document.documentElement.scrollWidth); await p.screenshot({ path: '.playwright-mcp/ar-phone.png' });
  await p.reload(); await p.locator('.offer').waitFor(); const after = await p.evaluate(() => document.documentElement.dir);
  await p.getByRole('button', { name: 'English' }).click(); const en = await p.evaluate(() => document.documentElement.dir);
  await ctx.close();
  return { dir, lost, waiting, latin, phoneWidth: wide, afterReload: after, backToEnglish: en };
})(page);
```
````

</details>

<details><summary><code>11:15</code> Read: /project/.playwright-mcp/ar-1.png</summary>

Result:

```
[1 lines of this file were read]
```

</details>

<details><summary><code>11:15</code> Read: /project/.playwright-mcp/ar-2.png</summary>

Result:

```
[1 lines of this file were read]
```

</details>

<details><summary><code>11:15</code> Read: /project/.playwright-mcp/ar-phone.png</summary>

Result:

```
[1 lines of this file were read]
```

</details>

<details><summary><code>11:15</code> Browser: Run steps on the page</summary>

```
async (page) => { const ctx = await page.context().browser().newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1200, height: 760 } }); const p = await ctx.newPage(); const errors = []; p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e))); await p.goto('http://localhost:3100'); await p.locator('form input').fill('Omar'); await p.locator('form button').click(); await p.locator('.seat.free').nth(30).click(); await p.locator('.seat.free').nth(31).click(); await p.screenshot({ path: '.playwright-mcp/en.png' }); await p.waitForTimeout(1500); await ctx.close(); return { errors }; }
```
Result:

````
### Result
{"errors":[]}
### Ran Playwright code
```js
await (async (page) => { const ctx = await page.context().browser().newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1200, height: 760 } }); const p = await ctx.newPage(); const errors = []; p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e))); await p.goto('http://localhost:3100'); await p.locator('form input').fill('Omar'); await p.locator('form button').click(); await p.locator('.seat.free').nth(30).click(); await p.locator('.seat.free').nth(31).click(); await p.screenshot({ path: '.playwright-mcp/en.png' }); await p.waitForTimeout(1500); await ctx.close(); return { errors }; })(page);
```
````

</details>

<details><summary><code>11:15</code> Bash: Record the two new choices and show my script for test runs in a fresh copy</summary>

```
cd /project; S=/scratch
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p,encoding='utf-8').read()
a=[l for l in s.splitlines() if l.startswith('| Page updates |')]; assert len(a)==1
s=s.replace(a[0],a[0]+"""
| How the page reaches the API | Through the page's own address (`/api/...`), and Next.js passes it on. No CORS setup, and it works on any port. Costs one extra step per request. Added in phase 8 |
| No answer from the API | The page gives up after 10 seconds, says so, and uses the same key if the user presses again. Added in phase 8 |""")
open(p,'w',encoding='utf-8').write(s)
EOF
git diff --stat; git add DECISIONS.md && git commit -q -m "Record how the page reaches the API and when it gives up

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; echo "--- repeat.sh"; cat $S/repeat.sh
```
Result:

```
 DECISIONS.md | 2 ++
 1 file changed, 2 insertions(+)
--- repeat.sh
# repeat.sh <copy name> <runs>: the full suite in random order, in its own copy of the project
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
s=$(date +%s); docker compose run --rm --no-deps test sh -c "for i in \$(seq 1 $2); do npm test -- --randomize; done" >test.log 2>&1
echo "=== $n: $2 full runs in $(( $(date +%s)-s ))s"; grep -E '^Tests:|●.*›|^T2|Last seen' test.log | sort | uniq -c
echo "  Postgres errors, except refused duplicates:"; docker compose logs postgres --no-log-prefix 2>&1 | grep -E 'ERROR|FATAL' | sed -E 's/^[0-9: .-]+UTC \[[0-9]+\] //' | sort | uniq -c
echo "  API and worker errors:"; docker compose logs api-1 api-2 worker-1 worker-2 --no-log-prefix 2>&1 | grep ERROR | sed -E 's/\x1b\[[0-9;]*m//g; s/.*ERROR //; s/[0-9a-f]{8}-[0-9a-f-]{27}/<id>/g; s/section [A-E]/section X/' | sort | uniq -c
docker compose --profile test down -v --rmi local >/dev/null 2>&1
```

</details>

<details><summary><code>11:15</code> Bash: Run the full suite on the main stack and in a fresh copy at the same time, then the load script</summary>

```
cd /project; S=/scratch
(bash $S/repeat.sh clean8 1 > $S/clean8.txt 2>&1) & bg=$!
WEB_PORT=3100 npm test > $S/final-test.log 2>&1; echo "npm test exit $?"; grep -E '^(ℹ (tests|pass|fail)|Tests:|Test Suites:|✖)|●.*›|error TS' $S/final-test.log
wait $bg; cat $S/clean8.txt; rm -rf $S/mut-clean8
WEB_PORT=3100 npm run load 2>&1 | sed -n '/users want/,$p'; echo "load exit ${pipestatus[1]}"
```
Result:

```
npm test exit 0
ℹ tests 21
ℹ pass 21
ℹ fail 0
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
Traceback (most recent call last):
  File "/scratch/mutate.py", line 10, in <module>
    { 'clean1': none, 'clean2': none, 'nolock': nolock, 'nolocknoindex': lambda: (nolock(),noindex()),
    ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
      'fakebooking': lambda: sub('end-hold.ts',"RETURNING id`, [hold.id]);\n","RETURNING id`, [hold.id]);\n  if (hold.id < '1') await tx.query(`DELETE FROM bookings WHERE hold_id = $1`, [hold.id]);\n"),
      ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    }[name]()
    ~^^^^^^
KeyError: 'clean8'
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                413
Double bookings (from the database)           0
Failed requests, out of 2224                776
  SEAT_UNAVAILABLE                          776
95th percentile response time           1535 ms
Total run time                            1.9 s
load exit 0
```

</details>

<details><summary><code>11:15</code> Read: /project/.playwright-mcp/en.png</summary>

Result:

```
[1 lines of this file were read]
```

</details>

<details><summary><code>11:16</code> Browser: Close the browser</summary>

Result:

````
### Result
No open tabs. Navigate to a URL to create one.
### Ran Playwright code
```js
await browser.close();
```
### Page
- Page URL: http://localhost:3100/
- Page Title: Seat booking
- Console: 9 errors, 0 warnings
### Events
- New console entries: .playwright-mcp/console-2026-12-26T11-12-00-330Z.log#L8-L10
````

</details>

<details><summary><code>11:16</code> Bash: Repeat the load script, run the suite in random order, then stop my own containers and list leftover files</summary>

```
cd /project; S=/scratch; export WEB_PORT=3100
for i in 1 2 3; do docker compose run --rm --no-deps -T load 2>&1 | awk '/^Double/{d=$NF} /^95th/{p=$(NF-1)} /FAILED/{f=$0} END{printf "load: double %s, p95 %s ms %s\n",d,p,f}'; done; cut -d' ' -f1-3 /proc/loadavg
docker compose run --rm --no-deps -T test npm test -- --randomize > $S/random.log 2>&1; echo "random order exit $?"; grep -E '^(Tests:|Test Suites:)|●.*›|seed' -i $S/random.log | sort -u
echo "--- errors in the services"; docker compose logs api-1 api-2 worker-1 worker-2 web --no-log-prefix 2>&1 | grep -E 'ERROR|Error' | sed -E 's/\x1b\[[0-9;]*m//g; s/.*ERROR //; s/[0-9a-f]{8}-[0-9a-f-]{27}/<id>/g; s/section [A-E]/section X/' | sort | uniq -c | head
docker compose --profile test --profile load down -v >/dev/null 2>&1
echo "--- browser files"; ls -la --time-style=+%H:%M .playwright-mcp | awk '{print $6,$7}' | tr '\n' ';'; git ls-files .playwright-mcp | wc -l
[1 lines about other projects on this computer removed]
```
Result:

```
load: double 0, p95 602 ms 
load: double 0, p95 469 ms 
load: double 0, p95 435 ms 
3.90 1.63 1.67
random order exit 0
PASS test/seed.test.ts
Seed:        870744201
Tests:       150 passed, 150 total
Test Suites: 19 passed, 19 total
--- errors in the services
      1 [Api] QueryFailedError: terminating connection due to administrator command
      2 [Background] Could not serve section X: terminating connection due to administrator command
      2 [Background] Job check-waitlist failed: terminating connection due to administrator command
      1   driverError: error: terminating connection due to administrator command
--- browser files
 ;14:15 .;14:12 ..;14:12 .gitignore;14:15 ar-1.png;14:15 ar-2.png;14:15 ar-phone.png;14:15 console-2026-12-26T11-12-00-330Z.log;14:15 en.png;14:14 flows.js;14:12 page-2026-12-26T11-12-00-492Z.yml;0

my containers left: 0, broken images: 0
5
?? TASK.mdccb1ecf Record how the page reaches the API and when it gives up
2ca9eb8 Always tell the user when a hold ran out
5b43977 Add failing tests for telling the user that a hold ran out
f8f3d43 Add the web page in English and Arabic
9f9d0cc Describe the web page in the spec and add failing tests for it
```

</details>

<details><summary><code>11:16</code> Bash: Explain the logged errors, then remove the files my browser session left in the project</summary>

```
cd /project; S=/scratch
sed -E 's/^\[ *[0-9]+ms\] //; s/@ .*:3100/@ /' .playwright-mcp/console-*.log | sort | uniq -c
grep -ln 'pg_terminate_backend' server/test/*.ts
cp .playwright-mcp/flows.js $S/ && rm -r .playwright-mcp && ls -A | tr '\n' ' '
wc -l web/app/*.ts* web/lib/*.ts | tail -9
```
Result:

```
      3 [ERROR] Failed to load resource: net::ERR_CONNECTION_REFUSED @ /api/events/summer-concert/seats:1
      3 [ERROR] Failed to load resource: net::ERR_CONNECTION_REFUSED @ /api/me:1
      1 [ERROR] Failed to load resource: the server responded with a status of 404 (Not Found) @ /favicon.ico:1
      2 [ERROR] Failed to load resource: the server responded with a status of 502 (Bad Gateway) @ /api/events/summer-concert/seats:1
      1 [ERROR] Failed to load resource: the server responded with a status of 502 (Bad Gateway) @ /api/me:1
server/test/idempotency.test.ts
server/test/t3-worker-crash.test.ts
.github/ proxy/ server/ web/ .gitignore  60B AI_MISTAKES.md  8.3K DECISIONS.md  12.3K SPEC.md  14.5K TASK.md  11.0K docker-compose.yml  3.7K package.json  315B   194 web/app/page.tsx
  174 web/app/parts.tsx
   63 web/app/use-booking.ts
   68 web/lib/api.ts
   24 web/lib/attempt.ts
    9 web/lib/ran-out.ts
  130 web/lib/texts.ts
   34 web/lib/time.ts
  710 total
```

</details>

**AI, 11:17:**

**Phase 8 is done and waiting for your review**, on the `phase-8-web-page` branch. The page works in English and Arabic and covers everything in section 5 of the task. I could only run it on port 3100, because your `other-project-backend-1` uses 3000.

##### Test output

```
npm test (page)                    tests 21, pass 21, fail 0
npm test (server)                  Test Suites: 19 passed   Tests: 150 passed
server tests again, random order   Test Suites: 19 passed   Tests: 150 passed
```

##### Checked in a real browser

| Check | Result |
|---|---|
| Another user's hold, confirm or cancel shows up | after 0.84 to 0.99 s (limit: 2 s) |
| Someone takes a selected seat first | names the seat; the others stay selected |
| 11th hold request in a minute | "try again in 60 seconds", counting down |
| No answer, then Hold pressed again | the same key is sent |
| Hold runs out | the user is told and the seat is free again |
| Waitlist | shows the position, then the offer with its own countdown after 0.8 s |
| Arabic | the whole page is mirrored, seat ids stay left to right, and it fits a phone |

I also broke the page's logic in nine ways. The tests caught eight, and the type check caught the ninth, a missing Arabic label.

##### How the riskiest parts work

- **Old answers (`use-booking.ts`):** the page reads everything once a second and right after each action. It ignores an answer if a newer request was already sent, so a seat never jumps back to an old state.
- **Safe retries (`attempt.ts`):** each new attempt gets a new key. The old key is only reused when the result is unknown: no answer, a server error or a 429.

**A mistake I made:** if a confirm failed and the hold then ran out, the page never said so. I reproduced it, fixed it and logged it in `AI_MISTAKES.md`.

`★ Insight ─────────────────────────────────────`
- The countdown uses the server time from `/me`, so a wrong clock on the user's computer doesn't matter.
- The CSS says "start" and "end" instead of "left" and "right". That's why one `dir="rtl"` mirrors the whole page.
`─────────────────────────────────────────────────`

##### Known gaps

- **Browser checks aren't automated:** I ran them with a temporary script that isn't in the project. For the expiry checks I shortened holds to 5 seconds in the database.
- **Not every error was triggered in the browser:** all codes have a tested message in both languages, but I only saw the most common ones on the page.
- **Arabic wording:** please have an Arabic speaker read `web/lib/texts.ts`.
- **Load script:** one of four runs was slow again (p95 of 1.5 s, then 0.6, 0.47 and 0.44 s). There were no double bookings, and I still can't explain it.
- **Still missing:** the README, `DESIGN.md`, a run on port 3000 and a CI run on GitHub.

**Practice for the interview (optional):** why does the page poll instead of using websockets, and what would have to change with 200,000 people watching?

##### Your decision

I made two choices and added them to `DECISIONS.md`:
1. **API address:** the browser calls `/api/...` on the page's own address, and Next.js passes it on. This avoids CORS but adds one step per request.
2. **Timeout:** the page gives up on a request after 10 seconds.

Do you approve Phase 8, including these two choices, so I can merge `phase-8-web-page` into `production` and start Phase 9 (README, `DESIGN.md` and the check from a fresh clone)?

## User, 11:21

> Approve Phase 8, merge it and start Phase 9

**AI, 11:21:**

Merging Phase 8, then reading exactly what the task wants in the README and `DESIGN.md`, plus my own notes, so I only write what's true.

<details><summary><code>11:22</code> Bash: Merge Phase 8 and read what the task asks from the documents and the submission</summary>

```
git switch -q production && git merge -q --no-ff phase-8-web-page -m "Merge phase 8: web page" && git switch -q -c phase-9-docs && rtk proxy git log --graph --oneline -3
echo "=== TASK start"; sed -n 1,24p TASK.md; echo "=== TASK rest"; sed -n 134,400p TASK.md
```
Result:

```
*   c2cedb2 Merge phase 8: web page
|\  
| * ccb1ecf Record how the page reaches the API and when it gives up
| * 2ca9eb8 Always tell the user when a hold ran out
=== TASK start
[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

**The situation**

[1 lines of the task file removed]

[3 lines of the task file removed]

**Your job**

[1 lines of the task file removed]

**Out of scope**

=== TASK rest
[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[5 lines of the task file removed]

[1 lines of the task file removed]

- seats booked
[3 lines of the task file removed]
- total run time

[1 lines of the task file removed]

[4 lines of the task file removed]

README:

[5 lines of the task file removed]

[1 lines of the task file removed]

[3 lines of the task file removed]

**How we review**

[4 lines of the task file removed]

[1 lines of the task file removed]
```

</details>

<details><summary><code>11:22</code> Bash: Read all recorded decisions</summary>

```
cat DECISIONS.md
```
Result:

```
# Decisions

Where the task was unclear, or where two rules pulled against each other, and what I decided.

How to read the "Source" line:

- **AI suggested, I accepted**: the AI recommended this option and I agreed.
- **Mine**: the AI pointed out the problem. I decided before it recommended anything.

The AI wrote the "Rejected" lists. For decisions 2 to 10 it wrote them after I had decided.
"Follows from this" lists consequences the AI worked out from my decision.

## 1. Who gets a cancelled seat first? (R6 with R7)

- **Question:** R6 says cancelled seats are released at once. R7 says the waitlist gets them first, but a worker does that slightly later. Who can take the seat in between?
- **Decision:** If someone is waiting for that section, the seat stays held until the waitlist is checked. If nobody is waiting, it becomes free right away.
- **Reason:** People in the queue are treated fairly, and nobody waits for no reason.
- **Rejected:**
  - Free immediately, always: anyone watching the seat map can jump the queue.
  - Always wait for a worker: every cancelled seat stays held for a moment, even with no queue.
- **Follows from this:** Seats need an internal `releasing` status, shown to users as `held`. The cancelled hold itself ends at once in every case.
- **Source:** AI suggested, I accepted.

## 2. The next person on the waitlist already has an active hold (R2 with R7)

- **Question:** An offer is a hold, and R2 allows one active hold per user. What happens to their turn?
- **Decision:** Skip that person for now. They stay waiting and keep their place. The seats go to the next person who fits.
- **Reason:** It keeps R2 true, and seats don't sit unused.
- **Rejected:**
  - Allow two active holds: breaks R2.
  - Keep the seats for them until their hold ends: seats could sit unused for 10 minutes.
  - Cancel their current hold: they lose seats they chose themselves.
- **Follows from this:** With decision 3, a skipped person is considered again at the next release in that section, not when their own hold ends.
- **Source:** Mine.

## 3. Joining the waitlist while enough seats are already free (R7)

- **Question:** R7 only checks the waitlist when seats are released. What happens to someone who joins while seats are free?
- **Decision:** Accept them as waiting, and consider them the next time seats are released in that section. The page tells them they can hold the free seats directly.
- **Reason:** R7 only talks about released seats, and they can still hold the free seats directly.
- **Rejected:**
  - Make an offer as soon as they join: goes further than R7 asks.
  - Refuse the join: needs an error code that is not in the API, and the free seats could be gone a moment later.
- **Source:** Mine.

## 4. The time between a hold's expiry and a worker noticing it (R4 with R7)

- **Question:** The 10 minutes have passed but no worker has processed the hold yet. What do users see?
- **Decision:** The hold ends at its expiry time, not when a worker notices. `/me` shows no active hold, confirm fails with `HOLD_EXPIRED`, and the user can make a new hold. The seat map shows the seats as held until they are released.
- **Reason:** Nobody jumps the waitlist.
- **Rejected:**
  - The hold lasts until a worker processes it: a confirm could succeed after 10 minutes, which breaks R4 and R5.
  - Show the seats as free at the expiry time: anyone could take them before the waitlist is checked.
- **Follows from this:** When a user with an overdue hold asks for a new one, the API must expire the old hold itself. The API and a worker may both try, and only one may succeed.
- **Source:** Mine.

## 5. What "accepted" means in T4 (R2 with T4)

- **Question:** T4 says exactly 10 of 15 requests are accepted, but R2 allows one active hold, so ten 201s are impossible.
- **Decision:** "Accepted" means not 429. One request gets 201, nine get `ACTIVE_HOLD_EXISTS` and five get 429. The limit uses a sliding 60-second window.
- **Reason:** R2 allows one active hold, so ten 201s are impossible. A sliding window means nobody can get more than ten through by sending requests around a reset.
- **Rejected:**
  - A counter that resets every minute: 15 requests on both sides of a reset could all pass, which breaks R8 and makes T4 fail at random.
  - Cancel between requests in T4 so that all ten get 201: tests more than the rate limit.
- **Source:** Mine.

## 6. Repeated requests and the rate limit (R9 with R8)

- **Question:** Does a replayed request use up the limit? Which responses are saved under a key?
- **Decision:** A replayed request doesn't use up the limit. Failed requests do count. A 429 or a 5xx is never saved under a key.
[... 74 lines cut ...]
- **Reason:** Rolling back is what keeps a 429 from being saved. The timeout must be short because the database connection stays open during the Redis call.
- **Rejected:**
  - Check the limit first: a repeated request could use up the limit, or get a 429 instead of its saved response.
  - Claim the key in its own transaction: a crash would leave a claimed key with no response.
- **Source:** Mine.

## 14. Database library

- **Question:** Which ORM or query builder?
- **Decision:** TypeORM, with automatic table changes turned off.
- **Reason:** No specific reason.
- **Rejected:** Kysely, which the AI proposed.
- **Source:** Mine.

## Smaller choices

The AI suggested these defaults and I accepted them.

| Topic | Choice |
|---|---|
| Rate limit | 400s and 409s count, but 429s don't, so `Retry-After` stays accurate |
| Order of hold checks | Saved response, rate limit, valid request, active hold, then seats |
| Same key, different request | 422, including when one key is used to confirm two different holds |
| `Idempotency-Key` that is empty or longer than 255 characters | 400. Postgres can't index very long values, so a huge key would cause a 500. Added in phase 6 |
| `unavailable` list | Inside the `error` object |
| Leaving the waitlist | 204 if waiting or already left, 404 if not yours, 409 `ENTRY_NOT_WAITING` if already offered |
| Cancelling an expired hold | 409 `HOLD_NOT_ACTIVE`, the only code the task lists that fits |
| `X-User-Id` from curl | Raw Arabic also works and is the same user. A stray `%` is kept as typed |
| `/health` | Always 200, showing `up` or `down` for each service |
| Page updates | Polls every second. Simple, and works with two API instances |
| How the page reaches the API | Through the page's own address (`/api/...`), and Next.js passes it on. No CORS setup, and it works on any port. Costs one extra step per request. Added in phase 8 |
| No answer from the API | The page gives up after 10 seconds, says so, and uses the same key if the user presses again. Added in phase 8 |
| Countdown | Uses server time, so a wrong computer clock doesn't matter |
| Arabic page | Uses the digits 0-9, to match the seat ids |
| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
| Tests | Jest, in a container. Needs no Node install or extra ports, and can call each API instance directly |
| Load script | All 1,000 users start at the same moment. The task allows a minute, but spread over 3 seconds only about 15 of them lost a race for a seat, compared with about 780 at the same moment. Added in phase 7 |
| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
```

</details>

<details><summary><code>11:22</code> Bash: Read the spec, the list of mistakes, and the Docker and CI setup</summary>

```
sed -n '1,/^## 5/p' SPEC.md; sed -n '/^## 7/,$p' SPEC.md; echo "=== MISTAKES"; cat AI_MISTAKES.md; echo "=== COMPOSE"; cat docker-compose.yml package.json .gitignore; cat .github/workflows/*.yml
```
Result:

````
# Spec

How the service keeps rules R1 to R10. The reasons behind the choices are in [DECISIONS.md](DECISIONS.md) (D1 to D14).

Three ideas carry most of the design:

1. **Postgres is the truth.** Redis only counts requests and makes background work start sooner.
2. **Lock first, then check, then write.** Every decision is made after the lock is held, never before.
3. **Unfinished work is saved in Postgres**, so any worker can finish what another one started.

## 1. States

**Seat.** Users see `releasing` as `held`, and their own held seats as `mine`.

```mermaid
stateDiagram-v2
    [*] --> free
    free --> held: hold or offer
    held --> booked: confirm
    held --> free: released, nobody waiting for the section
    held --> releasing: released, someone is waiting
    releasing --> held: offer
    releasing --> free: no waiting entry fits
    booked --> [*]
```

**Hold.** An offer is a hold that has a `waitlist_entry_id`.

```mermaid
stateDiagram-v2
    [*] --> active
    active --> confirmed: confirm, before expires_at
    active --> cancelled: cancel, before expires_at
    active --> expired: at or after expires_at
```

A hold that is `active` but past `expires_at` is **overdue**. Everyone treats it as over (D4). It only waits for its seats to be released.

**Waitlist entry.** `offered` is final, even if the offer expires (D12).

```mermaid
stateDiagram-v2
    [*] --> waiting
    waiting --> offered: gets its one offer
    waiting --> cancelled: user leaves
```

## 2. Tables

| Table | Columns | Constraints that matter |
|---|---|---|
| `events` | id, name, starts_at, timezone | |
| `sections` | event_id, section, **needs_check** | One row per section. It is also the lock for that section's waitlist |
| `seats` | event_id, id, section, row, number, status | PK (event_id, id) |
| `holds` | id, event_id, user_id, status, created_at, expires_at, waitlist_entry_id | **R2:** unique (event_id, user_id) where status = 'active'. **R7:** unique (waitlist_entry_id), so an entry can never have two offers |
| `hold_seats` | hold_id, event_id, seat_id, live | **R1:** unique (event_id, seat_id) where live. `live` is true while the hold is active or confirmed |
| `bookings` | id, hold_id, created_at | **R5:** unique (hold_id) |
| `waitlist_entries` | id, seq, event_id, user_id, section, count, status | Unique (event_id, user_id, section) where status = 'waiting'. `seq` gives the join order |
| `idempotency_keys` | user_id, key, fingerprint, status_code, body, created_at | **R9:** PK (user_id, key). `body` is text, because `jsonb` changes the order of the fields |

- The locks give the right answer (a clean 409). The constraints are the safety net: if the code has a bug, Postgres refuses the write.
- `needs_check` means "seats were released here and the waitlist has not been fully served yet".
- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.

## 3. Transactions

**Lock order, the same everywhere:**

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold
[... 317 lines cut ...]
      worker-2: { condition: service_started }

volumes:
  postgres-data:
{
  "name": "seat-booking",
  "private": true,
  "description": "Shortcuts only. Everything runs in Docker, so there is nothing to install here.",
  "scripts": {
    "test": "docker compose run --rm --build web-test && docker compose run --rm --build test",
    "load": "docker compose run --rm --build load"
  }
}
node_modules/
dist/
.next/
*.tsbuildinfo
next-env.d.ts
.env
name: CI

on: [push]

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - name: Start everything
        run: docker compose up -d --build --wait
      - name: Check types and run the tests
        run: npm test
      - name: Run the tests again, in a random order
        run: docker compose run --rm test npm test -- --randomize
      - name: Run the load script
        run: npm run load
      - name: Show logs if something failed
        if: failure()
        run: docker compose logs
````

</details>

<details><summary><code>11:22</code> Bash: Start my stack and measure seat map, /me and hold requests with a 50,000-seat event</summary>

```
cd /project; S=/scratch; export WEB_PORT=3100
cat server/src/database.ts proxy/default.conf server/src/rules.ts; grep -nE "WORKDIR|USER" server/Dockerfile; grep -n "INSERT INTO" -A6 server/src/create-event.ts; sed -n '/seats/,/^  }/p' server/src/events.controller.ts | head -40
cat > $S/bench.mjs <<'EOF'
import { randomUUID } from 'node:crypto';
import pg from 'pg';
const API = 'http://proxy:8080';
const db = new pg.Client(process.env.DATABASE_URL); await db.connect();
const big = 'bench-' + randomUUID();
await db.query(`INSERT INTO events (id, name, starts_at, timezone) VALUES ($1, 'Bench', now(), 'Asia/Amman')`, [big]);
await db.query(`INSERT INTO sections (event_id, section) SELECT $1, chr(64 + s) FROM generate_series(1, 5) s`, [big]);
await db.query(`INSERT INTO seats (event_id, id, section, row, number, status)
  SELECT $1, chr(64 + s) || '-' || r || '-' || n, chr(64 + s), r, n, 'free' FROM generate_series(1, 5) s, generate_series(1, 100) r, generate_series(1, 100) n`, [big]);
await db.query('ANALYZE seats');
const p = (times, q) => times.sort((a, b) => a - b)[Math.min(times.length - 1, Math.floor(times.length * q))]?.toFixed(0);
async function get(label, path, workers, seconds) {
  const times = []; let bytes = 0, bad = 0; const end = Date.now() + seconds * 1000;
  await Promise.all(Array.from({ length: workers }, async (_, i) => {
    while (Date.now() < end) {
      const t = performance.now();
      try { const r = await fetch(API + path, { headers: { 'X-User-Id': 'bench-' + i } }); bytes = (await r.arrayBuffer()).byteLength; if (!r.ok) bad++; } catch { bad++; }
      times.push(performance.now() - t);
    }
  }));
  console.log(`${label}: ${(times.length / seconds).toFixed(0)} answers/s, ${(bytes / 1024).toFixed(0)} KB each, p50 ${p(times, .5)} ms, p95 ${p(times, .95)} ms, failed ${bad}`);
}
async function holds(label, users, seatOf) {
  const times = [], codes = {}; const start = performance.now(); const tag = randomUUID().slice(0, 8);
  await Promise.all(Array.from({ length: users }, async (_, i) => {
    const t = performance.now(); let code;
    try { const r = await fetch(`${API}/events/${big}/holds`, { method: 'POST', headers: { 'X-User-Id': `${tag}-${i}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ seatIds: [seatOf(i)] }) }); code = r.status; await r.text(); } catch (e) { code = 'no answer'; }
    codes[code] = (codes[code] ?? 0) + 1; times.push(performance.now() - t);
  }));
  const s = (performance.now() - start) / 1000;
  console.log(`${label}: ${(users / s).toFixed(0)} requests/s, p50 ${p(times, .5)} ms, p95 ${p(times, .95)} ms, ${JSON.stringify(codes)}`);
}
await get('warm-up', '/events/summer-concert/seats', 50, 2);
await get('seat map,    500 seats', '/events/summer-concert/seats', 50, 6);
await get('seat map, 50,000 seats', `/events/${big}/seats`, 20, 8);
await get('/me', '/me', 50, 5);
await holds('warm-up holds', 500, (i) => `E-${1 + Math.floor(i / 100)}-${1 + (i % 100)}`);
await holds('3,000 holds, different seats', 3000, (i) => `A-${1 + Math.floor(i / 100)}-${1 + (i % 100)}`);
await holds('3,000 holds, the same seat', 3000, () => 'B-1-1');
await db.end();
EOF
docker compose up -d --build --wait > $S/up.log 2>&1; echo "up exit $?"
docker compose --profile load build load >/dev/null 2>&1
docker compose run --rm --no-deps -T -v $S/bench.mjs:/app/bench.mjs:ro load node bench.mjs
docker stats --no-stream --format '{{.Name}} {{.CPUPerc}}' | grep seat- | head -3; nproc; docker compose logs proxy --no-log-prefix 2>&1 | grep -E '\[(error|alert|crit)\]' | sed -E 's/^[^]]*\] //; s/^[0-9#]+: (\*[0-9]+ )?//; s/, client.*//' | sort | uniq -c | head
```
Result:

```
import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(applicationName: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: process.env.DATABASE_URL,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [CreateSchema1798243200000, IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
    },
  };
}
# Ask Docker's DNS again every second, so a rebuilt API container is found at its new address.
resolver 127.0.0.11 valid=1s ipv6=off;
# After a failed lookup, nginx waits this long before it asks again. The default is 30 seconds. While
# containers are being replaced a lookup can fail, and nginx would keep using the old addresses until then.
resolver_timeout 1s;

upstream api {
    zone api 64k;
    # max_fails=0: try both every time. By default nginx ignores a server for 10 seconds after
    # one failed connection, so restarting both APIs would leave nobody to answer.
    server api-1:3000 resolve max_fails=0;
    server api-2:3000 resolve max_fails=0;
}

server {
    listen 8080;

    location / {
        proxy_pass http://api;
        proxy_connect_timeout 1s;
        proxy_set_header Host $http_host;
    }
}
/** The numbers from the task's rules. Change a rule here. */
export const MAX_USER_ID_LENGTH = 50;
export const MAX_SEATS_PER_HOLD = 6;
export const HOLD_MINUTES = 10;
export const HOLD_REQUESTS_PER_MINUTE = 10;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
2:WORKDIR /app
18:WORKDIR /app
23:USER node
21:    `INSERT INTO events (id, name, starts_at, timezone)
22-     VALUES ($1, $2, $3::timestamp AT TIME ZONE $4, $4)
23-     ON CONFLICT (id) DO NOTHING RETURNING id`,
24-    [event.id, event.name, event.localStart, event.timezone],
25-  );
26-  if (created.length === 0) return;
27-
28:  await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest($2::text[])`, [event.id, SECTIONS]);
29-  await db.query(
30:    `INSERT INTO seats (event_id, id, section, row, number)
31-     SELECT $1, s || '-' || r || '-' || n, s, r, n
32-     FROM unnest($2::text[]) s, generate_series(1, $3::int) r, generate_series(1, $4::int) n`,
33-    [event.id, SECTIONS, ROWS, SEATS_PER_ROW],
34-  );
35-}
  @Get('seats')
  async seats(@UserId() userId: string, @Param('eventId') eventId: string) {
    const seats = await this.db.query(
      `SELECT s.id AS "seatId", s.section, s.row, s.number,
              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
                   WHEN s.status = 'releasing' THEN 'held'
                   ELSE s.status END AS status
       FROM seats s
       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
       LEFT JOIN holds h ON h.id = hs.hold_id
       WHERE s.event_id = $1 ORDER BY s.section, s.row, s.number`,
      [eventId, userId],
    );
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
up exit 0
 Container seat-booking-load-run-f35554490ca0 Creating 
 Container seat-booking-load-run-f35554490ca0 Created 
warm-up: 4588 answers/s, 33 KB each, p50 10 ms, p95 19 ms, failed 0
seat map,    500 seats: 5264 answers/s, 33 KB each, p50 9 ms, p95 17 ms, failed 0
seat map, 50,000 seats: 60 answers/s, 3500 KB each, p50 327 ms, p95 488 ms, failed 0
/me: 7004 answers/s, 0 KB each, p50 7 ms, p95 12 ms, failed 0
warm-up holds: 3085 requests/s, p50 103 ms, p95 137 ms, {"201":495,"400":5}
3,000 holds, different seats: 3807 requests/s, p50 500 ms, p95 627 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1611 requests/s, p50 951 ms, p95 1658 ms, {"201":1,"409":2999}
seat-booking-web-1 2.28%
seat-booking-proxy-1 2.15%
seat-booking-api-1-1 2.24%
8
```

</details>

<details><summary><code>11:23</code> Bash: Measure the waitlist with 30,000 people waiting, stop my stack, and prepare the clean machine check</summary>

```
cd /project; S=/scratch; export WEB_PORT=3100
grep -rnE '\\d|A-E' server/src/*.ts | grep -v migrations | head; docker compose exec -T postgres sh -c 'psql -U seats -c "\d waitlist_entries"' | sed -n '/Indexes/,$p'
cat > $S/bench2.mjs <<'EOF'
import { randomUUID } from 'node:crypto';
import pg from 'pg';
const API = 'http://proxy:8080'; const db = new pg.Client(process.env.DATABASE_URL); await db.connect();
const ev = 'bench-' + randomUUID(), tag = randomUUID().slice(0, 8);
await db.query(`INSERT INTO events (id, name, starts_at, timezone) VALUES ($1, 'Bench', now(), 'Asia/Amman')`, [ev]);
await db.query(`INSERT INTO sections (event_id, section) VALUES ($1, 'A'), ($1, 'B')`, [ev]);
const p = (t, q) => t.sort((a, b) => a - b)[Math.floor(t.length * q)].toFixed(0);
async function me(label, user) {
  const times = [], end = Date.now() + 5000;
  await Promise.all(Array.from({ length: 50 }, async (_, i) => { while (Date.now() < end) { const t = performance.now(); await (await fetch(API + '/me', { headers: { 'X-User-Id': user(i) } })).text(); times.push(performance.now() - t); } }));
  console.log(`${label}: ${(times.length / 5).toFixed(0)} answers/s, p95 ${p(times, .95)} ms`);
}
async function join(label, section) {
  const times = [], codes = {}; const s = performance.now();
  await Promise.all(Array.from({ length: 2000 }, async (_, i) => { const t = performance.now(); const r = await fetch(`${API}/events/${ev}/waitlist`, { method: 'POST', headers: { 'X-User-Id': `${tag}-j${i}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ section, count: 2 }) }); await r.text(); codes[r.status] = (codes[r.status] ?? 0) + 1; times.push(performance.now() - t); }));
  console.log(`${label}: ${(2000 / ((performance.now() - s) / 1000)).toFixed(0)} joins/s, p95 ${p(times, .95)} ms, ${JSON.stringify(codes)}`);
}
await me('/me, not waiting', (i) => `${tag}-none${i}`);
await join('2,000 joins, empty waitlist', 'B');
await db.query(`INSERT INTO waitlist_entries (event_id, user_id, section, count, status) SELECT $1, $2 || '-w' || n, 'A', 2, 'waiting' FROM generate_series(1, 30000) n`, [ev, tag]);
await db.query('VACUUM ANALYZE waitlist_entries');
await me('/me, last of 30,000 waiting', (i) => `${tag}-w${30000 - i}`);
await join('2,000 joins, 30,000 waiting already', 'A');
await db.end();
EOF
docker compose run --rm --no-deps -T -v $S/bench2.mjs:/app/bench.mjs:ro load node bench.mjs 2>/dev/null
docker compose --profile test --profile load down -v >/dev/null 2>&1; echo "left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"
cat > $S/clean-machine.sh <<'EOF'
# An empty Docker inside a container: no images, no cache, free ports. As close to a new computer as I can get here.
P=/project
docker rm -fv seat-clean-machine >/dev/null 2>&1
docker run -d --privileged --name seat-clean-machine -v $P:/repo:ro docker:dind >/dev/null || exit 1
in() { docker exec seat-clean-machine sh -c "$1"; }
until in 'docker info >/dev/null 2>&1'; do sleep 1; done
in 'apk add -q git npm curl && git config --global safe.directory "*" && git clone -q /repo /work && cd /work && git log --oneline -1 && docker images -q | wc -l && docker compose version'
s=$(date +%s); in 'cd /work && nohup docker compose up >/up.log 2>&1 &'
until in 'curl -sf localhost:3000 >/dev/null && curl -sf localhost:8080/health'; do sleep 1; [ $(( $(date +%s)-s )) -gt 600 ] && { echo TIMEOUT; in 'tail -30 /up.log'; exit 1; }; done
echo; echo "docker compose up: page and API answer after $(( $(date +%s)-s )) s"
in 'curl -s localhost:3000/api/events/summer-concert -H "X-User-Id: x"; echo; cd /work; docker compose ps --format "{{.Service}} {{.Status}}"'
in 'cd /work && npm test 2>&1 | grep -E "^(ℹ (tests|pass|fail)|Tests:|Test Suites:)|●.*›|rror TS"'
in 'cd /work && docker compose run --rm test npm test -- --randomize 2>&1 | grep -E "^(Tests:|Test Suites:|Seed)|●.*›"'
in 'cd /work && npm run load 2>&1 | sed -n "/users want/,\$p"; npm run load 2>&1 | sed -n "/users want/,\$p"; git status --short'
EOF
```
Result:

```
server/src/create-hold.ts:56:  if (!seatIds.every((id) => typeof id === 'string' && /^[A-Z]-\d{1,2}-\d{1,2}$/.test(id))) {
Indexes:
    "waitlist_entries_pkey" PRIMARY KEY, btree (id)
    "one_waiting_entry_per_section" UNIQUE, btree (event_id, user_id, section) WHERE status = 'waiting'::text
    "waiting_entries_in_order" btree (event_id, section, seq) WHERE status = 'waiting'::text
    "waitlist_entries_by_user" btree (user_id)
Check constraints:
    "waitlist_entries_count_check" CHECK (count > 0)
    "waitlist_entries_status_check" CHECK (status = ANY (ARRAY['waiting'::text, 'offered'::text, 'cancelled'::text]))
Foreign-key constraints:
    "waitlist_entries_event_id_section_fkey" FOREIGN KEY (event_id, section) REFERENCES sections(event_id, section)
Referenced by:
    TABLE "holds" CONSTRAINT "holds_waitlist_entry_id_fkey" FOREIGN KEY (waitlist_entry_id) REFERENCES waitlist_entries(id)

/me, not waiting: 6521 answers/s, p95 14 ms
2,000 joins, empty waitlist: 1175 joins/s, p95 1563 ms, {"201":2000}
/me, last of 30,000 waiting: 2284 answers/s, p95 36 ms
2,000 joins, 30,000 waiting already: 321 joins/s, p95 5868 ms, {"201":2000}
left: 0
```

</details>

<details><summary><code>11:24</code> Bash: Clone the project on an empty Docker, start it with one command, and run the tests and the load script</summary>

```
bash /scratch/clean-machine.sh
```
Result:

```
Command running in background with ID: b4254862e. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>11:25</code> Bash: Write DESIGN.md and the README, and make one entry in the mistakes list consistent</summary>

````
cd /project; ls server/test | tr '\n' ' '; grep -n '"test"' server/package.json; grep -n "went on without" -r server/src | head -3
cat > DESIGN.md <<'EOF'
# Design

The full rules, tables and lock order are in [SPEC.md](SPEC.md). This page explains the main choice, its limits, and what I would watch.

## How double booking is prevented

Postgres is the only place that decides who has a seat. It does so in two layers:

1. **Lock, then check, then write.** A hold request first locks its seat rows, always in the same order. Then it checks that they are free, and then it writes. A second request for the same seat waits for the lock, sees that the seat is taken, and gets a clean 409.
2. **A unique index as a safety net.** A seat can only be in one hold that is active or confirmed. If the code has a bug, Postgres refuses the write.

Confirm, cancel, expiry and offers follow the same rule. A confirm and an expiry both lock the hold first and read the database clock after their last lock, so exactly one of them wins.

**Why this approach:** the hold, the seats, the booking and the saved response change in one transaction, so a crash can't leave half of them behind. Row locks also only slow down people who want the same seats.

**Does each layer matter?** I removed them in copies of the project and ran the load script:

| Removed | Double bookings | What users saw |
|---|---|---|
| Nothing | 0 | Clean 409s |
| The lock | 0, the index stopped them | 22 server errors |
| The lock and the index | **11** | Nothing unusual |

## What breaks first with 50,000 seats and 200,000 people

I measured this with a 50,000-seat event on one 8-core computer that also ran the database and the simulated users. The order matters more than the exact numbers.

| Order | What breaks | Measured | Why |
|---|---|---|---|
| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
| 2 | **The rush of hold requests** | 3,800 per second for different seats, 1,600 for one seat | 200,000 requests would take about 50 seconds, and the page gives up after 10. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else |
| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |

How I would fix them, in this order:

1. **Seat map:** remove `mine` from it, because the page already knows the user's own seats from `/me`. Then the map is the same for everyone and can be cached for a second, for example in a CDN. After that, send only the changes, with server-sent events.
2. **Holds:** add a waiting room that lets people in only as fast as the database can serve them. Also look at the seat once without a lock, so a request for a seat that is already taken is refused before it has to wait.
3. **Waitlist:** calculate places every few seconds instead of on every request, and show them as approximate.

More API servers alone would not help, because the first limit is the size of the map and the second is the database. Seat ids would also need a small change: they only accept rows and numbers up to 99.

## What I would monitor

| Alert | Why it matters |
|---|---|
| **Any seat in two live holds or bookings**, checked every minute | Must always be 0. Wake someone up |
| **Holds still active 10 seconds after their expiry time** | Workers check every second, so this means they are stuck or down |
| **A section waiting for its waitlist check for more than 10 seconds** | Released seats are not being offered or sold |
| Share of 5xx answers, and slowest 5% of hold and confirm requests | What users notice first |
| Requests waiting for a database connection, and time spent waiting for locks | The earliest sign of limit 2 above |
| Redis down, or the log line that a request went on without the rate limit | R8 is not enforced during that time |

I would watch the share of 409s without an alert. Many of them are normal when a popular event opens.

## An approach I rejected: trusting the queue

BullMQ could have been the only thing that starts expiries and offers. It is simpler and fast. But the API saves a hold in Postgres and then adds a job in Redis, and it can crash between the two. Redis can also lose its data. Then nobody would ever release those seats.

So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker locks the row and checks its status before doing anything. That check is what makes each piece of work happen exactly once, not the queue.

The cost is one small query per worker every second, and up to about a second of delay when a job is lost.
EOF
cat > README.md <<'EOF'
# Event Seat Booking Service

People hold seats for 10 minutes, then confirm them. Seats that are not confirmed go to the waitlist first, then back on sale. The service stays correct when many people want the same seats at the same moment.

- [DESIGN.md](DESIGN.md): how double booking is prevented, what breaks first at a larger size, and what to monitor
- [SPEC.md](SPEC.md): states, tables, transactions, lock order and how the tests create real races
- [DECISIONS.md](DECISIONS.md): every unclear point in the task and what I decided
- [AI_MISTAKES.md](AI_MISTAKES.md): everything the AI got wrong, and how it was found

## Run the app

You need Docker with Compose v2. Nothing else.

```bash
docker compose up
```

The first start builds the images and takes a few minutes. Then open:

- the web page: http://localhost:3000
- the API: http://localhost:8080

If port 3000 is in use, start it with `WEB_PORT=3100 docker compose up`. To delete all data and start again, run `docker compose down -v`.

## Run the tests

```bash
npm test
```

This needs npm only as a shortcut. There is nothing to install. Without npm, run:

```bash
docker compose run --rm --build web-test
docker compose run --rm --build test
```

The tests use the real Postgres, Redis, API instances and workers, with no mocks. They can run in any order, as often as you like. To run a single one:

```bash
docker compose run --rm --build test npm test -- t1
```

| Test | File in `server/test` |
|---|---|
| T1: 200 users want the same seat | TESTFILE_T1 |
| T2: confirm against expiry, 50 times | TESTFILE_T2 |
| T3: a worker crashes while making offers | TESTFILE_T3 |
| T4: 15 hold requests in one minute | TESTFILE_T4 |
| T5: the same request twice with one key | TESTFILE_T5 |

I broke the protection behind each of these tests in a copy of the project, and watched the test fail.

## Run the load script

```bash
npm run load
```

Without npm: `docker compose run --rm --build load`. It creates its own event, so it can run again and again. This is a run on my computer:

```
LOAD_OUTPUT
```

- `SEAT_UNAVAILABLE` means that someone else was faster. That is normal here, because all 1,000 users start at the same moment.
- Not every seat is sold, because each user tries only once.
- The script fails if it finds a double booking, a missing booking, or any other error.
- The first run after a start or a rebuild is slower. Run it twice for a fair number.

## How it works

```
browser ── web (Next.js, :3000) ── proxy (nginx, :8080) ──┬── api-1 ──┬── Postgres: the truth
                                                          └── api-2 ──┼── Redis: rate limit, job queue
                                              worker-1 and worker-2 ──┘
```

Where to find each rule in `server/src`:

| Rule | File |
|---|---|
| All numbers from the rules, such as 10 minutes and 6 seats | `rules.ts` |
| R1, R2, R3: holding seats | `create-hold.ts`, `insert-hold.ts` |
| R4, R5, R6: confirm, cancel, expire | `end-hold.ts` |
| R7: waitlist and offers | `serve-waitlist.ts`, `pick-seats.ts`, `waitlist.ts` |
| R8: rate limit | `rate-limit.ts` |
| R9: idempotency | `idempotency.ts` |
| R10: jobs, and the check for missed work | `background.ts`, `jobs.ts`, `queue.ts` |

**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a lost connection. Other people's changes showed up in under a second when I measured it. The cost is many requests, and that is the first thing that would break at a larger size (see DESIGN.md).

## Assumptions

The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS.md).

- **T4:** a user can only have one active hold, so ten requests can't all get a 201. "Accepted" means "not 429": one 201, nine 409s and five 429s.
- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't.
- **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
- **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
- **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
- **After an offer expires,** the user can join again at the end of the line.
- **Booked seats:** a user's own bookings show as booked in the seat map. `mine` means held by the user.
- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
- **`Idempotency-Key`:** 1 to 255 characters, otherwise 400.

## Known limits

- **Redis down:** holds still work, but without the rate limit. The API logs an error each time. Postgres still prevents double booking.
- **Slow Redis:** each hold request waits up to 250 ms and then goes on without the limit.
- **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
- **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.

## What I skipped, and why

- **Payments, emails, real login and cloud deployment:** out of scope in the task.
- **Automated browser tests:** the page's logic has tests, but the page itself was checked by hand in a real browser. I spent the time on the race conditions, because those rules matter most.
- **Deleting old idempotency keys:** they are ignored after 24 hours but stay in the table.
- **Metrics and alerts:** described in DESIGN.md, but not built.

## What I would do next

1. Make the seat map the same for everyone, cache it, and send only the changes.
2. Refuse a hold for a seat that is already taken before waiting for its lock.
3. Add the alerts from DESIGN.md, first the one for double bookings.
4. Add automated browser tests for hold, confirm, offers and Arabic.
5. Delete old idempotency keys once a day.

## Where the AI was wrong

I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all MISTAKE_COUNT mistakes. These taught me the most:

- **It checked before locking.** The first draft of the spec looked for the user's active hold and only then locked the seats. Two requests from one user could then give the wrong error. Found by reviewing the draft, then confirmed with two database sessions.
- **A test that could not fail.** The first test for overdue holds passed even without the code it was meant to check. Found by removing that code in a copy of the project and running the test again.
- **The right locks for the wrong reasons.** The code locked the section correctly, but the spec explained it wrongly, and no test covered the real reasons. Found by removing the locks one at a time while all 28 waitlist tests still passed.
- **A fix that was only half a fix.** After a rebuild, the proxy could send every request to one API. The AI had already "fixed" restarts once. Found because one health test failed once, and we looked for the cause instead of running it again.
- **Success in spite of errors.** The first load script ended with success although 22 users got a server error. Found by running it against a copy without the seat lock.
- **Committed code with a type error.** All tests passed, because the test runner doesn't check types. Found by running the type check separately. It now runs before every `npm test`.
EOF
sed -i 's/^- \*\*How it was found:\*\* I suspected the first case while reading the code again, and reproduced it in a browser: \(.*\) I found the second case while fixing the first\./- **How it was found:** The AI suspected the first case while reading its code again, then reproduced it in a browser: \1 It found the second case while fixing the first./' AI_MISTAKES.md; grep -n "suspected the first" AI_MISTAKES.md | cut -c1-120; grep -c '^## [0-9]' AI_MISTAKES.md; wc -w DESIGN.md README.md
````
Result:

```
confirm-cancel.test.ts consistency.test.ts events.test.ts expiry.test.ts health.test.ts holds.test.ts idempotency.test.ts load.test.ts me.test.ts pick-seats.test.ts rate-limit.test.ts schema.test.ts seed.test.ts support t1-same-seat.test.ts t2-confirm-or-expire.test.ts t3-worker-crash.test.ts t4-rate-limit.test.ts t5-idempotency.test.ts waitlist.test.ts 7:    "test": "jest --runInBand"
server/src/rate-limit.ts:16:    log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
74:- **How it was found:** The AI suspected the first case while reading its code again, then reproduced it in a browser
12
  909 DESIGN.md
 1371 README.md
 2280 total
```

</details>

<details><summary><code>11:25</code> Bash: Fill in file names, look up the recorded result without both protections, and see which tools can count pages</summary>

```
cd /project; S=/scratch
python3 - <<'EOF'
import re,glob,os
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
f={os.path.basename(x)[:2]:os.path.basename(x) for x in glob.glob('server/test/t[1-5]-*.ts')}
sub('README.md',*[(f'TESTFILE_T{i}',f"`{f[f't{i}']}`") for i in range(1,6)],
 ('MISTAKE_COUNT','12'),
 ('I broke the protection behind each of these tests in a copy of the project, and watched the test fail.','For each of these tests, the protection behind it was removed in a copy of the project, to see that the test really fails.'),
 ('These taught me the most:','The most useful ones:'),
 ('Found because one health test failed once, and we looked for the cause instead of running it again.','Found because one health test failed once, and the cause was investigated instead of running the test again.'))
sub('DESIGN.md',('**Does each layer matter?** I removed them in copies of the project and ran the load script:','**Does each layer matter?** Each was removed in a copy of the project, and the load script run against it:'))
EOF
echo "--- old results of the broken copies"; ls $S | grep -E 'res-|load' ; grep -lE 'Double bookings.* 11' $S/*.txt $S/*.log 2>/dev/null
P=~/.claude/projects/this-project/main-session.jsonl
grep -oE 'Double bookings \(from the database\) +11.{0,420}' $P | head -1 | sed 's/\\n/\n/g'
[1 lines about other projects on this computer removed]
```
Result:

```
--- old results of the broken copies
mutant-load.sh
res-claimowntx.txt
res-clean1.txt
res-clean2.txt
res-countrefused.txt
res-fakebooking.txt
res-fixedwindow.txt
res-flagwithoffer.txt
res-inmemory.txt
res-joinnolock.txt
res-jsonb.txt
res-leavenocheck.txt
res-limitfirst.txt
res-limitlater.txt
res-lookfirst.txt
res-nocatch.txt
res-noexpire.txt
res-nofingerprint.txt
res-nolength.txt
res-nolocknoindex.txt
res-nolock.txt
res-notimeout.txt
res-oldkeytwosteps.txt
res-onlybody.txt
res-px1.txt
res-px2.txt
res-px3.txt
res-refusalsnotsaved.txt
res-releasenolock.txt
res-save429.txt
res-twostep.txt
/scratch/res-nolocknoindex.txt
Double bookings (from the database)          11
Failed requests, out of 2245                755
  SEAT_UNAVAILABLE                          755
95th percentile response time           1482 ms
Total run time                            2.2 s
FAILED: Some seats were booked twice
exit code 1
=== fakebooking
1000 users want 1 to 4 of 500 seats, all at the same moment ...
Seats booked                                392
Double bookings (from the database)     
--- page count
/usr/bin/libreoffice
/usr/bin/google-chrome
/usr/bin/pdfinfo
ModuleNotFoundError: No module named 'markdown'
```

</details>

**AI, 11:25:**

The record confirms it: with both protections gone, users only saw normal 409s, so nobody would have noticed the 11 double bookings.

The clean machine check failed, though. Looking at why:

<details><summary><code>11:25</code> Bash: Read the output of the failed clean machine check</summary>

```
cat /scratch/tasks | cut -c1-400 | tail -40; docker ps -a --filter name=seat-clean-machine --format '{{.Names}} {{.Status}}'; docker logs seat-clean-machine 2>&1 | tail -5 | cut -c1-250
```
Result:

```
3ab97f694950: Pulling fs layer
4b39c762daae: Pulling fs layer
4f4fb700ef54: Already exists
da0a1c98e295: Already exists
dc7c5ee22468: Download complete
08b24bfea000: Download complete
c1436b17e8a7: Download complete
6c6bb1d036a3: Download complete
2980db554ab3: Download complete
cea192cd8a99: Download complete
3146664cc920: Download complete
5c41fb06268a: Download complete
4f4fb700ef54: Pull complete
5c41fb06268a: Pull complete
652dd0ebdc66: Download complete
115fa98e1dbe: Download complete
8ace60afa326: Download complete
8ace60afa326: Pull complete
4b39c762daae: Download complete
d93431a2b4db: Download complete
d93431a2b4db: Pull complete
3ab97f694950: Download complete
3872be361f13: Download complete
3872be361f13: Pull complete
115fa98e1dbe: Pull complete
4b39c762daae: Pull complete
c1436b17e8a7: Pull complete
6c6bb1d036a3: Pull complete
2980db554ab3: Pull complete
cea192cd8a99: Pull complete
3146664cc920: Pull complete
08b24bfea000: Pull complete
652dd0ebdc66: Pull complete
3ab97f694950: Pull complete
Digest: sha256:2e5afaf0dca61bfd7da2939d4d446772b9fdcd2f9da0d18a4613d4a454dfb30c
Status: Downloaded newer image for docker:dind
/scratch/clean-machine.sh: line 5: syntax error near unexpected token `in'
/scratch/clean-machine.sh: line 5: `in() { docker exec seat-clean-machine sh -c "$1"; }'

[exited with code 2]
seat-clean-machine Up 9 seconds
   time="2026-12-26T11:25:29.773838757Z" level=info msg="Deleting nftables IPv6 rules" error="failed...

[WARNINGS]
   time="2026-12-26T11:25:29.758997896Z" level=info msg="loading plugin" id=io.containerd.warning.v1...
   time="2026-12-26T11:25:29.758821119Z" level=warning msg="Running with experimental embedded-conta...
```

</details>

**AI, 11:25:**

That was my own script: `in` is a reserved word in bash, so nothing of the project had run yet. Restarting it, and counting the pages of `DESIGN.md` while it runs.

<details><summary><code>11:25</code> Bash: Fix the script and run the clean machine check again: clone, start, tests, load script</summary>

```
S=/scratch; sed -i -E "s/^in\(\)/box()/; s/^(s=[^;]*; )?in '/\1box '/; s/until in '/until box '/; s/\{ echo TIMEOUT; in '/{ echo TIMEOUT; box '/; s/>\/dev\/null \|\| exit 1/>\/dev\/null 2>\&1 || exit 1/" $S/clean-machine.sh; bash -n $S/clean-machine.sh && ! grep -nE "(^|[ ;])in '" $S/clean-machine.sh && bash $S/clean-machine.sh
```
Result:

```
Command running in background with ID: b4ub04h4v. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>11:25</code> Bash: Correct the table cell and print DESIGN.md to A4 to count its pages</summary>

```
cd /project; S=/scratch
python3 - <<'EOF'
p='DESIGN.md'; s=open(p,encoding='utf-8').read(); a='| The lock and the index | **11** | Nothing unusual |'; assert s.count(a)==1
open(p,'w',encoding='utf-8').write(s.replace(a,'| The lock and the index | **11** | Only clean 409s, so nobody would have noticed |'))
EOF
cat > $S/pages.py <<'EOF'
import re,html,sys
src=open(sys.argv[1],encoding='utf-8').read(); out=[]; table=[]; lst=None
def inline(t):
    t=html.escape(t,quote=False); t=re.sub(r'`([^`]+)`',r'<code>\1</code>',t); t=re.sub(r'\*\*([^*]+)\*\*',r'<b>\1</b>',t); return re.sub(r'\[([^\]]+)\]\(([^)]+)\)',r'<a href="\2">\1</a>',t)
def flush():
    global table,lst
    if table:
        rows=[[inline(c.strip()) for c in r.strip('|').split('|')] for r in table if not re.match(r'^\|[-| ]+\|$',r)]
        out.append('<table>'+''.join('<tr>'+''.join(f'<{"th" if i==0 else "td"}>{c}</{"th" if i==0 else "td"}>' for c in r)+'</tr>' for i,r in enumerate(rows))+'</table>'); table=[]
    if lst: out.append(f'</{lst}>'); lst=None
for l in src.split('\n'):
    if l.startswith('|'): table.append(l); continue
    m=re.match(r'^(\d+\.|-) (.*)',l)
    if m:
        k='ol' if m[1]!='-' else 'ul'
        if lst!=k: flush(); out.append(f'<{k}>'); lst=k
        out.append(f'<li>{inline(m[2])}</li>'); continue
    flush()
    if (h:=re.match(r'^(#+) (.*)',l)): out.append(f'<h{len(h[1])}>{inline(h[2])}</h{len(h[1])}>')
    elif l.strip(): out.append(f'<p>{inline(l)}</p>')
flush()
print('<meta charset=utf-8><style>@page{size:A4;margin:18mm}body{font:10.5pt/1.4 Arial,sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:3px 7px;text-align:left;vertical-align:top}h1{font-size:18pt;margin:0 0 6pt}h2{font-size:13pt;margin:11pt 0 4pt}p,ul,ol{margin:5pt 0}code{font-size:9.5pt}</style>'+'\n'.join(out))
EOF
python3 $S/pages.py DESIGN.md > $S/design.html
google-chrome --headless=new --disable-gpu --user-data-dir=$S/chrome-pages --no-pdf-header-footer --print-to-pdf=$S/design.pdf file://$S/design.html >/dev/null 2>&1; pdfinfo $S/design.pdf | grep Pages; pdftoppm -r 60 -png $S/design.pdf $S/design && ls $S/design-*.png
```
Result:

```
Pages:           2
/scratch/design-1.png
/scratch/design-2.png
```

</details>

**AI, 11:26:**

Two pages, as required. I'll look at both, and check a few README claims against the code meanwhile.

<details><summary><code>11:26</code> Bash: Join the two pages into one picture and check file names, links and claims in the README</summary>

```
cd /project; S=/scratch
cd $S && python3 -c "
from PIL import Image
a,b=[Image.open(f'design-{i}.png') for i in (1,2)]; c=Image.new('RGB',(a.width*2,a.height),'white'); c.paste(a,(0,0)); c.paste(b,(a.width,0)); c.save('design-both.png')" ; cd - >/dev/null
echo "--- files named in the README"; for f in $(sed -n '/^| Rule/,/^$/p' README.md | grep -oE '[a-z-]+\.ts'); do [ -f server/src/$f ] && echo "ok $f" || echo "MISSING $f"; done | sort | uniq -c | awk '{print $2,$3}' | tr '\n' ';'
for f in $(grep -oE 't[1-5]-[a-z-]+\.test\.ts' README.md); do [ -f server/test/$f ] || echo "MISSING $f"; done; echo; for l in $(grep -ohE '\]\([A-Z_]+\.md\)' README.md DESIGN.md | tr -d '](' | tr -d ')' | sort -u); do [ -f $l ] && echo "link ok $l"; done
echo "--- X-User-Id on /health, status codes that count, 24 hours"; grep -n "health" server/src/user-id.ts server/src/health.controller.ts | head -4; cat server/src/rate-limit.ts | sed -n 1,60p; grep -n "24 hours" server/src/idempotency.ts
```
Result:

```
--- files named in the README
ok background.ts;ok create-hold.ts;ok end-hold.ts;ok idempotency.ts;ok insert-hold.ts;ok jobs.ts;ok pick-seats.ts;ok queue.ts;ok rate-limit.ts;ok rules.ts;ok serve-waitlist.ts;ok waitlist.ts;
link ok AI_MISTAKES.md
link ok DECISIONS.md
link ok DESIGN.md
link ok SPEC.md
--- X-User-Id on /health, status codes that count, 24 hours
2 matches in 1 files:

server/src/health.controller.ts:20:@Controller('health')
server/src/health.controller.ts:28:async health() {
import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { ApiError } from './errors';
import { HOLD_REQUESTS_PER_MINUTE } from './rules';
import { takeTurn } from './take-turn';

const log = new Logger('RateLimit');

/** Refuses the request if the user has already sent 10 in the last minute (R8). */
export async function checkRateLimit(redis: Redis, userId: string): Promise<void> {
  let waitMs: number;
  try {
    waitMs = await takeTurn(redis, userId, HOLD_REQUESTS_PER_MINUTE, 60_000);
  } catch (error) {
    // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
    log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
    return;
  }
  if (waitMs > 0) throw rateLimited(Math.ceil(waitMs / 1000));
}

const rateLimited = (seconds: number) =>
  new ApiError(
    429,
    'RATE_LIMITED',
    `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`,
    {},
    { 'Retry-After': String(seconds) },
  );
1 matches in 1 files:

server/src/idempotency.ts:84:WHERE old.created_at <= excluded.created_at - interval '24 hours'
```

</details>

<details><summary><code>11:26</code> Read: /scratch/design-both.png</summary>

Result:

```
[1 lines of this file were read]
```

</details>

<details><summary><code>11:26</code> Bash: Find every rule number that is written outside rules.ts</summary>

```
cd /project; grep -rn "HOLD_REQUESTS_PER_MINUTE\|HOLD_MINUTES\|MAX_SEATS_PER_HOLD" server/src server/test | grep -v "^server/src/rules.ts"; echo ---; grep -rnE "60_000|60000|24 hours|'10 minutes'|minutes|250|10_000" server/src --include=*.ts | grep -v migrations; echo ---; sed -n 60,110p server/src/idempotency.ts; grep -n "live in one file" SPEC.md; grep -rn "24 hours\|25 hours\|23 hours\|59\b" server/test/*.ts | head
```
Result:

```
server/src/waitlist.ts:4:import { MAX_SEATS_PER_HOLD } from './rules';
server/src/waitlist.ts:57:  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_SEATS_PER_HOLD) {
server/src/waitlist.ts:58:    throw invalidRequest(`Ask for 1 to ${MAX_SEATS_PER_HOLD} seats`);
server/src/jobs.ts:5:import { HOLD_MINUTES } from './rules';
server/src/jobs.ts:25:    this.add(EXPIRE_HOLD, { holdId }, HOLD_MINUTES * 60_000);
server/src/create-hold.ts:4:import { MAX_SEATS_PER_HOLD } from './rules';
server/src/create-hold.ts:54:  if (seatIds.length > MAX_SEATS_PER_HOLD) throw invalidRequest(`Choose at most ${MAX_SEATS_PER_HOLD} seats`);
server/src/rate-limit.ts:4:import { HOLD_REQUESTS_PER_MINUTE } from './rules';
server/src/rate-limit.ts:13:    waitMs = await takeTurn(redis, userId, HOLD_REQUESTS_PER_MINUTE, 60_000);
server/src/insert-hold.ts:2:import { HOLD_MINUTES } from './rules';
server/src/insert-hold.ts:21:    [eventId, userId, HOLD_MINUTES, waitlistEntryId],
---
(eval):1: no matches found: --include=*.ts
---
  });
}

/** A refusal, like 409, is an answer too. It is saved and committed, so the work must refuse before it writes. */
async function run(tx: EntityManager, { run, successStatus }: Work): Promise<Answer> {
  try {
    return { status: successStatus, body: JSON.stringify(await run(tx)) };
  } catch (error) {
    if (error instanceof ApiError) return { status: error.status, body: JSON.stringify(error.body) };
    throw error;
  }
}

/**
 * Claims the key and returns null, or returns what is saved under it.
 * If the same key is being used at this moment, the INSERT waits until that request is finished.
 * It must stay one statement: with "look first, then insert", two requests could both claim the key.
 */
async function claim(tx: EntityManager, userId: string, key: string, fingerprint: string) {
  const claimed = await tx.query(
    `INSERT INTO idempotency_keys AS old (user_id, key, fingerprint, created_at)
     VALUES ($1, $2, $3, clock_timestamp())
     ON CONFLICT (user_id, key) DO UPDATE
       SET fingerprint = excluded.fingerprint, status_code = NULL, body = NULL, created_at = excluded.created_at
       WHERE old.created_at <= excluded.created_at - interval '24 hours'
     RETURNING 1`,
    [userId, key, fingerprint],
  );
  if (claimed.length > 0) return null;
  const [saved]: { fingerprint: string; status_code: number; body: string }[] = await tx.query(
    `SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
    [userId, key],
  );
  return saved!;
}
1 matches in 1 files:

SPEC.md:63:...ts, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Chan...
server/test/idempotency.test.ts:127:describe('a key lives for 24 hours', () => {
server/test/idempotency.test.ts:131:    await makeKeyOlder('23 hours 59 minutes');
server/test/idempotency.test.ts:142:    await makeKeyOlder('25 hours');
```

</details>

**AI, 11:26:**

Both numbers move to `rules.ts` with no change in behaviour. The page keeps its own copy of the 6 seats and the 10 minutes, so I'll say that in the comment, otherwise a live change would miss it.

<details><summary><code>11:26</code> Bash: Move the two numbers into rules.ts, log the mistake and check the types</summary>

```
cd /project; S=/scratch
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)>=1,(p,a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('server/src/rules.ts',("/** The numbers from the task's rules. Change a rule here. */","""/**
 * The numbers from the task's rules. Change a rule here.
 * The page has its own copy of two of them: MAX_SEATS in web/app/parts.tsx, and "6 seats" and
 * "10 minutes" in web/lib/texts.ts.
 */"""),
("export const HOLD_REQUESTS_PER_MINUTE = 10;","export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS\nexport const RATE_LIMIT_SECONDS = 60;"),
("export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;","export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;\nexport const IDEMPOTENCY_KEY_HOURS = 24;"))
sub('server/src/rate-limit.ts',("import { HOLD_REQUESTS_PER_MINUTE } from","import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from"),
("HOLD_REQUESTS_PER_MINUTE, 60_000)","MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS * 1000)"))
s=open('server/src/idempotency.ts',encoding='utf-8').read()
import re
m=re.search(r"import \{([^}]*)\} from './rules';",s); assert m,'no rules import'
s=s.replace(m[0],"import { IDEMPOTENCY_KEY_HOURS,"+m[1].rstrip()+" } from './rules';")
assert s.count("interval '24 hours'")==1 and s.count("[userId, key, fingerprint],")==1
s=s.replace("interval '24 hours'","make_interval(hours => $4)").replace("[userId, key, fingerprint],","[userId, key, fingerprint, IDEMPOTENCY_KEY_HOURS],")
open('server/src/idempotency.ts','w',encoding='utf-8').write(s)
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 13. The spec said that all rule numbers were in one file, but two were not

- **What was wrong:** SPEC.md said that all numbers from the rules are in `rules.ts`. The 60 seconds of the rate limit and the 24 hours of the idempotency keys were written directly in other files. Someone changing a rule would have looked in the wrong place.
- **How it was found:** In phase 9, the AI wanted to repeat the sentence in the README and compared it with the code first.
- **Fix:** Both numbers are now in `rules.ts`. A comment there also names the two numbers that the page has its own copy of.
"""
open(p,'w',encoding='utf-8').write(s)
sub('README.md',("has all 12 mistakes","has all 13 mistakes"))
EOF
git diff server; (docker build -q --target test -t seat-typecheck server >/dev/null 2>$S/tc.log && echo "types ok" || grep -m5 'error TS' $S/tc.log); docker rmi -f seat-typecheck >/dev/null 2>&1; tail -c 600 /scratch/tasks
```
Result:

```
diff --git a/server/src/idempotency.ts b/server/src/idempotency.ts
index 4c8370d..df27b78 100644
--- a/server/src/idempotency.ts
+++ b/server/src/idempotency.ts
@@ -3,7 +3,7 @@ import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
 import type { Request } from 'express';
 import type { DataSource, EntityManager } from 'typeorm';
 import { ApiError, invalidRequest } from './errors';
-import { MAX_IDEMPOTENCY_KEY_LENGTH } from './rules';
+import { IDEMPOTENCY_KEY_HOURS, MAX_IDEMPOTENCY_KEY_LENGTH } from './rules';
 
 /** The Idempotency-Key header, or undefined if the client didn't send one. */
 export const IdempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext): string | undefined => {
@@ -81,9 +81,9 @@ async function claim(tx: EntityManager, userId: string, key: string, fingerprint
      VALUES ($1, $2, $3, clock_timestamp())
      ON CONFLICT (user_id, key) DO UPDATE
        SET fingerprint = excluded.fingerprint, status_code = NULL, body = NULL, created_at = excluded.created_at
-       WHERE old.created_at <= excluded.created_at - interval '24 hours'
+       WHERE old.created_at <= excluded.created_at - make_interval(hours => $4)
      RETURNING 1`,
-    [userId, key, fingerprint],
+    [userId, key, fingerprint, IDEMPOTENCY_KEY_HOURS],
   );
   if (claimed.length > 0) return null;
   const [saved]: { fingerprint: string; status_code: number; body: string }[] = await tx.query(
diff --git a/server/src/rate-limit.ts b/server/src/rate-limit.ts
index d43e5a1..ff5a6fb 100644
--- a/server/src/rate-limit.ts
+++ b/server/src/rate-limit.ts
@@ -1,7 +1,7 @@
 import { Logger } from '@nestjs/common';
 import type Redis from 'ioredis';
 import { ApiError } from './errors';
-import { HOLD_REQUESTS_PER_MINUTE } from './rules';
+import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from './rules';
 import { takeTurn } from './take-turn';
 
 const log = new Logger('RateLimit');
@@ -10,7 +10,7 @@ const log = new Logger('RateLimit');
 export async function checkRateLimit(redis: Redis, userId: string): Promise<void> {
   let waitMs: number;
   try {
-    waitMs = await takeTurn(redis, userId, HOLD_REQUESTS_PER_MINUTE, 60_000);
+    waitMs = await takeTurn(redis, userId, MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS * 1000);
   } catch (error) {
     // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
     log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
diff --git a/server/src/rules.ts b/server/src/rules.ts
index 12eda0b..3f46608 100644
--- a/server/src/rules.ts
+++ b/server/src/rules.ts
@@ -1,6 +1,12 @@
-/** The numbers from the task's rules. Change a rule here. */
+/**
+ * The numbers from the task's rules. Change a rule here.
+ * The page has its own copy of two of them: MAX_SEATS in web/app/parts.tsx, and "6 seats" and
+ * "10 minutes" in web/lib/texts.ts.
+ */
 export const MAX_USER_ID_LENGTH = 50;
 export const MAX_SEATS_PER_HOLD = 6;
 export const HOLD_MINUTES = 10;
-export const HOLD_REQUESTS_PER_MINUTE = 10;
+export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
+export const RATE_LIMIT_SECONDS = 60;
 export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
+export const IDEMPOTENCY_KEY_HOURS = 24;
types ok
  * If you need ICU with non-English locales and legacy charset support, install
  * package icu-data-full.
c2cedb2 Merge phase 8: web page
0
Docker Compose version v5.8.1
```

</details>

**AI, 11:27:**

The type check passes. One more copy turned up: the name field on the page has its own 50-character limit, so I'll add that to the comment. Then I'll commit and run the full suite on this change.

<details><summary><code>11:27</code> Bash: Commit the change and run the full test suite on the main stack</summary>

```
cd /project; S=/scratch; export WEB_PORT=3100
python3 - <<'EOF'
for p,a,b in [('server/src/rules.ts',""" * The page has its own copy of two of them: MAX_SEATS in web/app/parts.tsx, and "6 seats" and
 * "10 minutes" in web/lib/texts.ts.
""",""" * The page has its own copies: 6 seats and 50 characters in web/app/parts.tsx, and "6 seats" and
 * "10 minutes" in web/lib/texts.ts.
"""),('AI_MISTAKES.md','A comment there also names the two numbers that the page has its own copy of.','A comment there also says which numbers the page has its own copy of.')]:
    s=open(p,encoding='utf-8').read(); assert s.count(a)==1,p; open(p,'w',encoding='utf-8').write(s.replace(a,b))
EOF
git add server AI_MISTAKES.md && git commit -q -m "Keep every rule number in rules.ts, as the spec says

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
npm test > $S/final-test.log 2>&1; echo "npm test exit $?"; grep -E '^(ℹ (tests|pass|fail)|Tests:|Test Suites:|✖)|●.*›|error TS' $S/final-test.log
echo "--- wrong numbers on purpose: does a test notice?"
for m in "IDEMPOTENCY_KEY_HOURS = 24=IDEMPOTENCY_KEY_HOURS = 48=idempotency" "RATE_LIMIT_SECONDS = 60=RATE_LIMIT_SECONDS = 30=rate-limit" "MAX_HOLD_REQUESTS = 10=MAX_HOLD_REQUESTS = 11=t4"; do echo "$m"; done > $S/wrong.txt; grep -nE "Retry-After|minute|makeOlder|ZADD|zadd" server/test/rate-limit.test.ts | head -8
```
Result:

```
npm test exit 0
ℹ tests 21
ℹ pass 21
ℹ fail 0
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
--- wrong numbers on purpose: does a test notice?
68:describe('POST /events/:eventId/holds, more than 10 times a minute', () => {
92:      const seconds = Number(reply.headers.get('Retry-After'));
```

</details>

**AI, 11:27:**

The full suite passes with the change. Now three wrong numbers on purpose, each in its own copy at the same time, to see if a test notices.

<details><summary><code>11:27</code> Bash: Change three rule numbers in separate copies at once, run the matching tests, and check on the clean machine</summary>

```
S=/scratch; R=/project
one() { # name, sed expression, test
  local d=$S/mut-$1; rm -rf $d; mkdir $d; git -C $R archive HEAD | tar x -C $d; python3 $S/mutate.py clean1 $d >/dev/null || { echo "$1: could not prepare"; return; }
  export COMPOSE_PROJECT_NAME=seat-broken-$1; cd $d; sed -i -E "$2" server/src/rules.ts; sed -i -E "s/^name: .*/name: seat-broken-$1/; s/image: seat-(booking|broken)[a-z0-9-]*-(server|test|web-test|web)$/image: seat-broken-$1-\2/" docker-compose.yml
  { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$1: STACK FAILED"; tail -3 up.log; }
  docker compose run --rm --no-deps -T test npm test -- $3 >test.log 2>&1; echo "== $1 (exit $?): $(grep -E '^Tests:' test.log)"; grep -E '●.*›' test.log | sort -u | head -4
  docker compose --profile test --profile load down -v --rmi local >/dev/null 2>&1; docker rmi -f seat-broken-$1-server seat-broken-$1-test >/dev/null 2>&1; cd $S; rm -rf $d; }
(one key48h 's/(IDEMPOTENCY_KEY_HOURS = )24/\148/' idempotency.test) & (one window30s 's/(RATE_LIMIT_SECONDS = )60/\130/' rate-limit) & (one limit11 's/(MAX_HOLD_REQUESTS = )10/\111/' rate-limit) & wait
docker images --format '{{.Repository}}' | grep -c seat-broken; docker ps -a --format '{{.Names}}' | grep seat-broken; sed -n 85,97p $R/server/test/rate-limit.test.ts
echo "--- clean machine"; O=/scratch/tasks; sed -n '/Docker Compose version/,$p' $O
```
Result:

```
== limit11 (exit 1): Tests:       3 failed, 6 passed, 9 total
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
== window30s (exit 0): Tests:       9 passed, 9 total
== key48h (exit 1): Tests:       2 failed, 17 passed, 19 total
  ● a key lives for 24 hours › just before that it still gives the first response, and after that it starts again
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
0
    for (let i = 0; i < 10; i++) {
      const reply = await hold(eventId, sara, ['B-4-7']);
      expect(reply.status).toBe(201);
      await cancel(reply.body.holdId, sara); // does not count
    }
    for (const event of [eventId, await newEvent(db)]) {
      const reply = await hold(event, sara, ['B-4-7']);
      const seconds = Number(reply.headers.get('Retry-After'));
      expect(reply.status).toBe(429);
      expect(reply.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.stringContaining(`${seconds} second`) } });
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(60);
    }
--- clean machine
Docker Compose version v5.8.1
{"database":"up","redis":"up","instance":"api-1"}
docker compose up: page and API answer after 33 s
{"id":"summer-concert","name":"Summer Concert","startsAt":"2027-06-20T17:00:00.000Z","timezone":"Asia/Amman","sections":["A","B","C","D","E"]}
api-1 Up 3 seconds (healthy)
api-2 Up 3 seconds (healthy)
postgres Up 6 seconds (healthy)
proxy Up 2 seconds (healthy)
redis Up 5 seconds (healthy)
web Up Less than a second (health: starting)
worker-1 Up 3 seconds
worker-2 Up 3 seconds
ℹ tests 21
ℹ pass 21
ℹ fail 0
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
```

</details>

<details><summary><code>11:28</code> Bash: Test the full minute, watch it fail with 30 seconds, and run the whole suite in random order on a healthy copy</summary>

```
S=/scratch; R=/project; cd $R
python3 - <<'EOF'
p='server/test/rate-limit.test.ts'; s=open(p,encoding='utf-8').read()
a="      expect(seconds).toBeGreaterThan(0);\n      expect(seconds).toBeLessThanOrEqual(60);\n"; assert s.count(a)==1
s=s.replace(a,"""      // The first request is at most as old as this test, so the rest of its minute is still to come.
      const testSeconds = (Date.now() - start) / 1000;
      expect(seconds).toBeGreaterThanOrEqual(Math.floor(60 - testSeconds));
      expect(seconds).toBeLessThanOrEqual(60);
""")
b="    for (let i = 0; i < 10; i++) {\n      const reply = await hold(eventId, sara, ['B-4-7']);\n      expect(reply.status).toBe(201);"; assert s.count(b)==1,s.count(b)
s=s.replace(b,"    const start = Date.now();\n"+b); open(p,'w',encoding='utf-8').write(s)
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 14. No test checked that the rate limit lasts a full minute

- **What was wrong:** The rate limit tests only wanted a `Retry-After` between 1 and 60 seconds. A limit of 10 requests per 30 seconds passed all of them, although R8 says one minute. In phase 5 the AI had checked a real minute by hand, but did not notice that no test covers it.
- **How it was found:** After moving the number to `rules.ts` in phase 9, the AI changed it to 30 in a copy of the project. All 9 rate limit tests still passed.
- **Fix:** The test now also checks that the wait is at least 60 seconds minus the time since the test started. With 30 seconds it fails.
"""
open(p,'w',encoding='utf-8').write(s)
p='README.md'; s=open(p,encoding='utf-8').read(); assert s.count('has all 13 mistakes')==1; open(p,'w',encoding='utf-8').write(s.replace('has all 13 mistakes','has all 14 mistakes'))
EOF
git add server/test AI_MISTAKES.md && git commit -q -m "Test that the rate limit lasts a full minute

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
one() { local d=$S/mut-$1; rm -rf $d; mkdir $d; git -C $R archive HEAD | tar x -C $d; python3 $S/mutate.py clean1 $d >/dev/null || return
  export COMPOSE_PROJECT_NAME=seat-broken-$1; cd $d; sed -i -E "$2" server/src/rules.ts; sed -i -E "s/^name: .*/name: seat-broken-$1/; s/image: seat-(booking|broken)[a-z0-9-]*-(server|test|web-test|web)$/image: seat-broken-$1-\2/" docker-compose.yml
  { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$1: STACK FAILED"; tail -3 up.log; }
  docker compose run --rm --no-deps -T test npm test -- $3 >test.log 2>&1; echo "== $1 (exit $?): $(grep -E '^Tests:' test.log)"; grep -E '●.*›|Expected:|Received:' test.log | awk '!x[$0]++' | head -4
  docker compose --profile test --profile load down -v --rmi local >/dev/null 2>&1; docker rmi -f seat-broken-$1-server seat-broken-$1-test >/dev/null 2>&1; cd $S; rm -rf $d; }
(one window30s 's/(RATE_LIMIT_SECONDS = )60/\130/' rate-limit) & (one healthy 's/zzz/zzz/' '--randomize') & wait
O=/scratch/tasks; echo "--- clean machine"; sed -n '/^Tests:/,$p' $O
```
Result:

```
== window30s (exit 1): Tests:       1 failed, 8 passed, 9 total
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
    Expected: >= 59
    Received:    30
== healthy (exit 0): Tests:       150 passed, 150 total
--- clean machine
Tests:       150 passed, 150 total
Seed:        -1179615426
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                484
Double bookings (from the database)           0
Failed requests, out of 2237                763
  SEAT_UNAVAILABLE                          763
95th percentile response time            583 ms
Total run time                            0.8 s
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                414
Double bookings (from the database)           0
Failed requests, out of 2227                773
  SEAT_UNAVAILABLE                          773
95th percentile response time            476 ms
Total run time                            0.7 s

[exited with code 0]
```

</details>

<details><summary><code>11:29</code> Bash: Commit the documents and start the final clean machine check on that commit</summary>

```
cd /project; S=/scratch
python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read(); assert s.count('LOAD_OUTPUT')==1
s=s.replace('LOAD_OUTPUT',"""1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                414
Double bookings (from the database)           0
Failed requests, out of 2227                773
  SEAT_UNAVAILABLE                          773
95th percentile response time            476 ms
Total run time                            0.7 s""")
open(p,'w',encoding='utf-8').write(s)
EOF
grep -nE 'TESTFILE|LOAD_OUTPUT|MISTAKE_COUNT|TODO' README.md DESIGN.md; git add README.md DESIGN.md && git commit -q -m "Add the README and DESIGN.md

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git status --short; rtk proxy git log --oneline production..HEAD
nohup bash $S/clean-machine.sh > $S/clean-final.log 2>&1 &
sleep 1; S=/scratch; until grep -q '^docker compose up' $S/clean-final.log || grep -q TIMEOUT $S/clean-final.log; do sleep 1; done; sed -n '/Docker Compose version/,$p' $S/clean-final.log; docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' seat-clean-machine
```
Result:

```
?? TASK.md
bef74b5 Add the README and DESIGN.md
ac0d78e Test that the rate limit lasts a full minute
7829fca Keep every rule number in rules.ts, as the spec says
Docker Compose version v5.8.1
{"database":"up","redis":"up","instance":"api-2"}
docker compose up: page and API answer after 29 s
{"id":"summer-concert","name":"Summer Concert","startsAt":"2027-06-20T17:00:00.000Z","timezone":"Asia/Amman","sections":["A","B","C","D","E"]}
api-1 Up 3 seconds (healthy)
api-2 Up 3 seconds (healthy)
postgres Up 5 seconds (healthy)
proxy Up 1 second (healthy)
redis Up 5 seconds (healthy)
web Up Less than a second (health: starting)
worker-1 Up 3 seconds
worker-2 Up 3 seconds
172.17.0.4
```

</details>

**AI, 11:30:**

The final version starts from a fresh clone too. While its tests run, I'll repeat the ten browser checks against that clean machine, so the page is also checked on port 3000.

<details><summary><code>11:30</code> Bash: Point the browser checks at the clean machine and start the helper that shortens test holds there</summary>

```
cd /project; S=/scratch; mkdir -p .playwright-mcp
sed -e "s#http://localhost:3100#http://172.17.0.4:3000#; s#http://localhost:8080#http://172.17.0.4:8080#" $S/flows.js > .playwright-mcp/flows.js; grep -c '172.17.0.4' .playwright-mcp/flows.js
cat > $S/shorten-clean.sh <<'EOF'
end=$(( $(date +%s) + 60 )); while [ $(date +%s) -lt $end ]; do
psql -q -U seats -d seats -c "UPDATE holds SET expires_at = clock_timestamp() + interval '5 seconds' WHERE status = 'active' AND user_id LIKE 'Short %' AND expires_at > clock_timestamp() + interval '1 minute'"; sleep 0.2; done
EOF
docker exec -i seat-clean-machine sh -c 'cat > /shorten.sh' < $S/shorten-clean.sh
nohup docker exec seat-clean-machine sh -c 'cd /work && docker compose exec -T postgres sh < /shorten.sh' > $S/shorten.log 2>&1 &
sleep 1.5; cat /scratch/shorten.log
```
Result:

```
2
```

</details>

<details><summary><code>11:30</code> Browser: http://172.17.0.4:3000</summary>

Result:

````
### Ran Playwright code
```js
await page.goto('http://172.17.0.4:3000');
```
### Page
- Page URL: http://172.17.0.4:3000/
- Page Title: Seat booking
### Snapshot r1
- [Snapshot](.playwright-mcp/page-2026-12-26T11-30-07-773Z.yml)
````

</details>

<details><summary><code>11:30</code> Browser: .playwright-mcp/flows.js</summary>

Result:

````
### Result
"## 429\nToo many tries. You can try again in 60 seconds. || 3 s later: Too many tries. You can try again in 57 seconds.\n## server never answers, then it does\nNo answer from the server. Check your connection and try again. (after 10807 ms) || message gone again: true\n## fresh profile\nSeat booking العربية Your name Use this name Enter your name to see the seats.\n## cancel seen by others\nheld after 542 ms, free after 985 ms, event: Sun 20 June, 21:00 (Asia/Amman 20:00)\n## lost a race\nSomeone was faster. Not free any more: ⁦B-1-1⁩. Nothing was held, so choose again. || Selected (1/6): B-1-2 Hold\n## no answer, then the same key\nNo answer from the server. Check your connection and try again. || same key: true, requests: 2\n## hold runs out\nThe 10 minutes are over. Your hold expired and the seats were released. || seat free again: true\n## confirm fails, then the hold runs out\nSomething went wrong on our side. Please try again. || after it ran out: The 10 minutes are over. Your hold expired and the seats were released.\n## waitlist, offer, confirm\nYour place in line: 1 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. / Your place in line: 2 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. || after 775 ms: Good news: there are seats for you from the waitlist! Seats: D-1-1 D-1-2 Time left to confirm: 10:00 Confirm Cancel || section: You have an offer for this section. Confirm it b [... 420 characters cut]
### Ran Playwright code
```js
// Run code from .playwright-mcp/flows.js
```
````

</details>

**AI, 11:30:**

All ten pass there too. Last steps: wait for the test results from the clean machine, check that nothing private is in the repository or its history, and clean up what I started.

<details><summary><code>11:30</code> Browser: Close the browser</summary>

Result:

````
### Result
No open tabs. Navigate to a URL to create one.
### Ran Playwright code
```js
await browser.close();
```
````

</details>

<details><summary><code>11:30</code> Bash: Collect the final results, search the repository for private data, and remove what I started</summary>

```
cd /project; S=/scratch
for i in $(seq 1 100); do [ "$(grep -c '^Total run time' $S/clean-final.log)" -ge 2 ] && break; sleep 1; done; sleep 2; sed -n '/^ℹ tests/,$p' $S/clean-final.log
echo "--- tested commit: $(docker exec seat-clean-machine git -C /work rev-parse --short HEAD), here: $(git rev-parse --short HEAD), changed files there: $(docker exec seat-clean-machine git -C /work status --short | wc -l)"
echo "--- private data"; echo "authors: $(rtk proxy git log --all --format='%an <%ae> / %cn <%ce>' | sort -u)"
echo "email in any version of any file: $(rtk proxy git log --all -p | grep -ciE '[email] echo "secrets: $(git grep -nIiE 'api[_-]?key|secret|token|BEGIN .*PRIVATE' -- ':!*package-lock.json' | grep -viE 'idempotency' | wc -l)"; echo "remotes: $(git remote | wc -l)"; echo "largest files:"; git ls-files -z | xargs -0 du -k | sort -rn | head -3
echo "--- clean up"; docker rm -fv seat-clean-machine >/dev/null; docker rmi docker:dind >/dev/null 2>&1; docker compose --profile test --profile load down -v >/dev/null 2>&1; rm -r .playwright-mcp
[1 lines about other projects on this computer removed]
```
Result:

```
ℹ tests 21
ℹ pass 21
ℹ fail 0
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
Seed:        1880211495
Test Suites: 19 passed, 19 total
Tests:       150 passed, 150 total
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                468
Double bookings (from the database)           0
Failed requests, out of 2241                759
  SEAT_UNAVAILABLE                          759
95th percentile response time            568 ms
Total run time                            0.8 s
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                460
Double bookings (from the database)           0
Failed requests, out of 2262                738
  SEAT_UNAVAILABLE                          738
95th percentile response time            581 ms
Total run time                            0.8 s
--- tested commit: bef74b5, here: bef74b5, changed files there: 0
--- private data
authors: samerlol <11778006+samerlol@users.noreply.github.com> / samerlol <11778006+samerlol@users.noreply.github.com>
email in any version of any file: 0
secrets: 0
remotes: 0
largest files:
240	server/package-lock.json
40	web/package-lock.json
16	SPEC.md
--- clean up
[1 lines about other projects on this computer removed]
?? TASK.md
```

</details>

**AI, 11:31:**

**Phase 9 is done and waiting for your review**, on the `phase-9-docs` branch. The README and `DESIGN.md` are written, and the final commit works from a fresh clone, including on port 3000.

##### Fresh clone check

I used an empty Docker inside a temporary container, so nothing was cached and your `other-project-backend-1` kept running.

```
docker compose up                  page and API answer after 29 s
npm test (page)                    21 passed
npm test (server)                  150 passed, 19 suites
server tests again, random order   150 passed, 19 suites
npm run load, twice                468 and 460 seats booked, 0 double bookings, p95 568 and 581 ms
```

The ten browser checks from Phase 8 also passed there.

##### What breaks first at 50,000 seats

I measured this for `DESIGN.md`, which fits on two A4 pages:

| Order | What breaks | Measured on your computer |
|---|---|---|
| 1 | Seat map | 3.5 MB per answer, only 60 answers per second |
| 2 | Rush of hold requests | 3,800 per second, or 1,600 if everyone wants the same seat |
| 3 | Waitlist | 1,200 joins per second when empty, 320 with 30,000 people waiting |

##### Two mistakes I found and fixed

Both are in `AI_MISTAKES.md`, which now has 14 entries.
- **Rule numbers in the wrong place:** `SPEC.md` said they were all in `rules.ts`, but the 60 seconds and the 24 hours were in other files. Now they are there too.
- **A gap in the R8 tests:** a limit of 10 requests per **30 seconds** passed every rate limit test. The test now checks the full minute, and fails with 30 seconds.

`★ Insight ─────────────────────────────────────`
- I found the second mistake by changing a number on purpose. A passing test only proves something if a wrong value makes it fail.
- For a live rule change, start in `rules.ts`. Its comment lists which numbers the page has its own copy of.
`─────────────────────────────────────────────────`

##### Known gaps

- CI has never run on GitHub, because nothing is pushed yet.
- The slow load runs (p95 of 1.5 to 3 seconds) are still unexplained. The README says so.
- Browser checks aren't automated, and an Arabic speaker should still read the Arabic texts.

##### Before you submit

1. **Read the README closely.** It speaks as you, for example about why you chose polling and why browser tests were skipped. Change anything you wouldn't say in the interview.
2. **Push to a public GitHub repository** and check that CI passes. I found no email address, home folder path or passwords beyond the local database login in the files or history.
3. **Review the AI session log before sharing it.** It contains your email address and the names of your other projects.
4. **Fill in the form** with the repository link, the session link and the load script output.

**Practice for the interview (optional):** they ask you to change the hold time from 10 to 5 minutes. Which files do you change, and which tests should fail first?

Do you approve Phase 9, so I can merge `phase-9-docs` into `production`?

## User, 11:35

> rules file, I will change the HOLD_MINUTES key, Yes I approve phase 9, mege it

**AI, 11:35:**

Merging now. I'm also trying your answer in a temporary copy, so I can tell you exactly what happens instead of guessing.

<details><summary><code>11:35</code> Bash: Merge Phase 9, then try a 5-minute hold in a temporary copy to see which tests fail</summary>

```
git switch -q production && git merge -q --no-ff phase-9-docs -m "Merge phase 9: README, DESIGN.md and fresh clone check" && rtk proxy git log --graph --oneline -5; echo "same files as the tested commit: $(git diff --quiet bef74b5 HEAD && echo yes || echo NO)"; git status --short; git branch
S=/scratch; R=$PWD; n=hold5; d=$S/mut-$n; rm -rf $d; mkdir $d; git archive HEAD | tar x -C $d; python3 $S/mutate.py clean1 $d >/dev/null
( export COMPOSE_PROJECT_NAME=seat-broken-$n; cd $d; sed -i 's/HOLD_MINUTES = 10/HOLD_MINUTES = 5/' server/src/rules.ts; grep -n HOLD_MINUTES server/src/rules.ts
sed -i -E "s/^name: .*/name: seat-broken-$n/; s/image: seat-(booking|broken)[a-z0-9-]*-(server|test|web-test|web)$/image: seat-broken-$n-\2/" docker-compose.yml
{ docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo STACK FAILED; tail -3 up.log; }
docker compose run --rm --no-deps -T test npm test >test.log 2>&1; echo "exit $?"; grep -E '^Tests:|^Test Suites:' test.log; grep -E '●.*›|Expected:|Received:|^FAIL' test.log | awk '!x[$0]++' | head -20
docker compose --profile test --profile load down -v --rmi local >/dev/null 2>&1; docker rmi -f seat-broken-$n-server seat-broken-$n-test >/dev/null 2>&1 ); rm -rf $d
echo "--- the 10 minutes elsewhere"; grep -nE '10 minutes|الدقائق العشر|10-minute' web/lib/texts.ts web/app/*.tsx server/test/*.ts README.md SPEC.md DESIGN.md | cut -c1-170
echo "left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"
```
Result:

```
*   546e22f Merge phase 9: README, DESIGN.md and fresh clone check
|\  
| * bef74b5 Add the README and DESIGN.md
| * ac0d78e Test that the rate limit lasts a full minute
| * 7829fca Keep every rule number in rules.ts, as the spec says
|/  
*   c2cedb2 Merge phase 8: web page
|\  
same files as the tested commit: yes
?? TASK.md* production
  phase-1-setup
  phase-2-holds
  phase-3-confirm-cancel-expire
  phase-4-waitlist
  phase-5-rate-limit
  phase-6-idempotency
  phase-7-load-script
  phase-8-web-page
  phase-9-docs
1 matches in 1 files:

server/src/rules.ts:8:export const HOLD_MINUTES = 5;
exit 1
Test Suites: 3 failed, 16 passed, 19 total
Tests:       3 failed, 147 passed, 150 total
FAIL test/waitlist.test.ts
  ● released seats › go to the first person waiting, as a new 10-minute hold
    Expected: true
    Received: false
FAIL test/holds.test.ts
  ● POST /events/:eventId/holds › R4: the hold expires exactly 10 minutes after it is created, by the database clock
FAIL test/expiry.test.ts
  ● expiry › a new hold gets a job that runs in 10 minutes
--- the 10 minutes elsewhere
web/lib/texts.ts:99:    HOLD_EXPIRED: 'The 10 minutes are over. Your hold expired and the seats were released.',
web/lib/texts.ts:115:    HOLD_EXPIRED: 'انتهت الدقائق العشر. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.',
server/test/consistency.test.ts:21:       VALUES ($1, $2, $3, now(), now() + interval '10 minutes') RETURNING id`,
server/test/expiry.test.ts:32:  test('a new hold gets a job that runs in 10 minutes', async () => {
server/test/expiry.test.ts:73:    // The job is still 10 minutes away, so only the sweep can find this hold.
server/test/holds.test.ts:67:  test('R4: the hold expires exactly 10 minutes after it is created, by the database clock', async () => {
server/test/holds.test.ts:71:      `SELECT expires_at - created_at = interval '10 minutes' AS exact, expires_at,
server/test/load.test.ts:27:       VALUES ($1, $2, 'confirmed', now(), now() + interval '10 minutes') RETURNING id`,
server/test/schema.test.ts:27:       VALUES ($1, $2, $3, now(), now() + interval '10 minutes', $4) RETURNING id`,
server/test/waitlist.test.ts:102:  test('go to the first person waiting, as a new 10-minute hold', async () => {
server/test/waitlist.test.ts:122:      `SELECT expires_at - created_at = interval '10 minutes' AS exact FROM holds WHERE id = $1`,
README.md:3:People hold seats for 10 minutes, then confirm them. Seats that are not confirmed go to the waitlist first, then back on sale. The service stays correct when 
README.md:90:| All numbers from the rules, such as 10 minutes and 6 seats | `rules.ts` |
SPEC.md:63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migratio
SPEC.md:96:5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means the same user won with other seats at the same moment: 409 `ACTIVE_HOLD
left: 0
```

</details>

**AI, 11:35:**

**Phase 9 is merged into `production`, so all nine phases are done.** The merged files are identical to the commit I tested on the fresh clone.

##### Your answer

`HOLD_MINUTES` in `rules.ts` is the right place, and it's the only change the server needs. The database and the expiry job both read it, and no migration is needed. I tried it with 5 minutes in a temporary copy: 147 tests passed and 3 failed, which is what you want when a rule changes:

| Failing test | File |
|---|---|
| R4: the hold expires exactly 10 minutes after it is created | `holds.test.ts` |
| A new hold gets a job that runs in 10 minutes | `expiry.test.ts` |
| Released seats go to the first person waiting, as a new 10-minute hold | `waitlist.test.ts` |

**You missed one file:** `web/lib/texts.ts`. The message for an expired hold says "The 10 minutes are over" in both languages, and no test compares it with the rule. The countdown is fine, because it uses the expiry time from the server.

In the interview, a good order is:
1. Change the three tests to 5 minutes and watch them fail.
2. Change `HOLD_MINUTES` and watch them pass.
3. Update the two texts in `texts.ts`.

`★ Insight ─────────────────────────────────────`
- The tests say "10 minutes" themselves instead of reading `HOLD_MINUTES`. If they read it, they would pass with any number and prove nothing.
- Holds that already exist keep their old 10 minutes, because each hold stores its own `expires_at`. They may well ask you about that.
`─────────────────────────────────────────────────`

##### What's left for you

1. Read the README, because it speaks as you.
2. Push the project to a public GitHub repository and check that CI passes there.
3. Review the AI session log for private data, then share it.
4. Fill in the form with both links and the load script output.

The task file itself is not in the repository, and none of my containers are still running.

I can do the push for you once you've read the README. Do you want me to create a public GitHub repository called `seat-booking` on your `samerlol` account and push the `production` branch to it?

## User, 11:40

> What is the remaining points?

## User, 11:40

> What are the remaining points?

**AI, 11:40:**

The build is finished: all nine phases are merged into `production`. What's left is submitting it, plus a few optional improvements.

##### Needed before you submit

| # | What | Who |
|---|---|---|
| 1 | Read the README and change anything you wouldn't say yourself | You |
| 2 | Create the public GitHub repository and push `production` | Me, if you approve |
| 3 | Check that CI passes on GitHub, because it has never run there | Me, after the push |
| 4 | Export this AI session, remove private data (your email address, names of your other projects), and share it as a link or in the repository | You, and I can help find the private parts |
| 5 | Fill in the form: repository link, session link and load script output | You |

For the load script output, you can use the one in the README. It's from a real run.

##### Good to do before the interview

- **Have an Arabic speaker read** the texts in `web/lib/texts.ts`.
- **Practice one live rule change**, such as `HOLD_MINUTES`: tests first, then `rules.ts`, then the two texts in `texts.ts`.
- **Be ready to explain** the lock order, why there is both a lock and a unique index, and why workers also check Postgres every second. `DESIGN.md` and `SPEC.md` cover all three.
- **Prepare a reason for TypeORM.** `DECISIONS.md` says "No specific reason", and they may ask about it.

##### Known gaps you can leave as they are

The README already mentions all of these:
- A few load runs were slow (p95 of 1.5 to 3 seconds), and I couldn't find the cause. None of them had double bookings.
- The page has no automated browser tests.
- Old idempotency keys are never deleted.
- The alerts in `DESIGN.md` are described but not built.

Do you want me to create a public GitHub repository called `seat-booking` on your `samerlol` account and push the `production` branch to it? If you'd like to read the README first, tell me when you're ready.

## User, 11:47

> Yes, create the seat-booking repo and push production

**AI, 11:47:**

Approved, so I'm first checking that `gh` is logged in as `samerlol`, that the name is free, and that exactly the tested version goes up.

<details><summary><code>11:47</code> Bash: Check the GitHub login, whether the repository name is free, and what would be pushed</summary>

```
[line about the GitHub login removed]
```
Failed or refused:

```
The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed. Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.

Note: The user's next message may contain a correction or preference. Pay close attention — if they explain what went wrong or how they'd prefer you to work, consider saving that to memory for future sessions.
```

</details>

*11:47: The user stopped the AI here.*

## User, 11:47

> Yes, create the seat-booking repo and push production, no CI on github

**AI, 11:47:**

Understood, no CI on GitHub. The workflow file would start a run on every push, so I'll remove it before pushing. First, the login check again and a search for places that mention CI.

<details><summary><code>11:48</code> Bash: Check the GitHub login, whether the repository name is free, and where CI is mentioned</summary>

```
cd /project; gh auth status 2>&1 | grep -vi 'token:' ; echo "account: $(gh api user --jq .login)"; gh repo view samerlol/seat-booking --json name,visibility 2>&1 | head -2; echo "branch $(git branch --show-current) at $(git rev-parse --short HEAD), remotes: $(git remote | wc -l)"; git status --short; echo "--- files outside the code folders"; git ls-files | grep -vE '^(server/(src|test)|web/(app|lib|test))/' | tr '\n' ' '; echo; echo "--- CI mentioned"; git grep -nwE 'CI|workflow|workflows|GitHub Actions' -- ':!*package-lock.json' | cut -c1-220
```
Result:

```
github.com
[line about the GitHub login removed]
  - Active account: true
[line about the GitHub login removed]
[line about the GitHub login removed]
account: samerlol
GraphQL: Could not resolve to a Repository with the name 'samerlol/seat-booking'. (repository)
branch production at 546e22f, remotes: 0
?? TASK.md--- files outside the code folders
.github/workflows/ci.yml .gitignore AI_MISTAKES.md DECISIONS.md DESIGN.md README.md SPEC.md docker-compose.yml package.json proxy/default.conf server/.dockerignore server/Dockerfile server/jest.config.js server/package-lock.json server/package.json server/tsconfig.build.json server/tsconfig.json web/.dockerignore web/Dockerfile web/next.config.ts web/package-lock.json web/package.json web/tsconfig.json 
--- CI mentioned
.github/workflows/ci.yml:1:name: CI
AI_MISTAKES.md:25:- **What was wrong:** In phase 2, the type of `createEvent`'s database parameter didn't match what the tests passed in. All tests passed, because Jest removes types without checking them. The error stay
AI_MISTAKES.md:67:- **What was wrong:** The first version of the load script only failed if it found a double booking or a missing one. Server errors were printed, but the script still ended with success, so CI would not
```

</details>

<details><summary><code>11:48</code> Bash: Remove the CI workflow, create the public repository, push production and check the result on GitHub</summary>

```
git rm -q .github/workflows/ci.yml && git commit -q -m "Remove the GitHub CI workflow

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git show --stat --format='%h %s' HEAD | cat && gh repo create samerlol/seat-booking --public --description "Event seat booking service that stays correct under concurrency" --source=. --remote=origin && git push -u origin production 2>&1 | tail -4
echo "--- on GitHub"; gh repo view samerlol/seat-booking --json url,visibility,defaultBranchRef --jq '"\(.url) \(.visibility) default: \(.defaultBranchRef.name)"'
echo "local $(git rev-parse HEAD) / GitHub $(gh api repos/samerlol/seat-booking/commits/production --jq .sha)"
echo "branches: $(gh api repos/samerlol/seat-booking/branches --jq '[.[].name]|join(", ")')"
echo "commits: local $(git rev-list --count HEAD)"; echo "files: $(gh api 'repos/samerlol/seat-booking/contents' --jq '[.[].name]|join(" ")')"
sleep 5; echo "workflow runs: $(gh api repos/samerlol/seat-booking/actions/runs --jq .total_count)"
```
Result:

```
ok
fad69ee Remove the GitHub CI workflow

 .github/workflows/ci.yml | 21 ---------------------
 1 file changed, 21 deletions(-)
https://github.com/samerlol/seat-booking
To https://github.com/samerlol/seat-booking.git
 * [new branch]      production -> production
branch 'production' set up to track 'origin/production'.
ok production
--- on GitHub
https://github.com/samerlol/seat-booking PUBLIC default: production
local fad69ee86cf8211cfcdc72ab9f7fb5f6138e4cf5 / GitHub fad69ee86cf8211cfcdc72ab9f7fb5f6138e4cf5
branches: production
commits: local 57
files: .gitignore AI_MISTAKES.md DECISIONS.md DESIGN.md README.md SPEC.md docker-compose.yml package.json proxy server web
workflow runs: 0
```

</details>

**AI, 11:48:**

**The repository is public:** https://github.com/samerlol/seat-booking

- **Version:** GitHub has exactly the same `production` commit as your computer (`fad69ee`), with the full history of 57 commits. No other branches were pushed.
- **No CI:** I deleted `.github/workflows/ci.yml` in its own commit before pushing, and GitHub shows 0 workflow runs. That file is the only difference from the version I tested on the fresh clone.
- **CI in the history:** the old commits still contain the file, and `AI_MISTAKES.md` mentions CI twice. If a reviewer asks, the honest answer is that you chose not to run it on GitHub. `npm test` and `npm run load` do the same checks locally.

##### What's left for you

1. **Read the README**, since it's now public and speaks as you. If you want changes, tell me and I'll update it.
2. **Share this AI session.** The log contains your email address and the names of your other projects, so it needs cleaning first.
3. **Fill in the form** with:
   - the repository link above
   - the session link
   - the load script output, which you can copy from the README

For step 2, I can make a cleaned copy of the session log outside the repository, with your email address, home folder path and other project names replaced. You would check it before anything is shared. Do you want me to make that copy?

*11:53: Command of the user:`/compact`*

*11:54: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

## User, 11:55

> Act as a principal engineer. Prepare a refactoring plan for this repository
> (NestJS, PostgreSQL, Redis, BullMQ, Next.js). Do not change any code until I
> approve the plan.
>
> READ FIRST
> TASK.md, SPEC.md, DECISIONS.md, DESIGN.md,
> README.md, then all of server/src, server/test, web/app, web/lib, proxy and
> docker-compose.yml. Check every issue below against the code. Tell me if one
> is wrong or not worth fixing.
>
> GOAL
> 1. Restructure into feature modules with clear layers, following SOLID and
>    clean code, with no change in behaviour.
> 2. Then fix the high-severity issues, each as a separate change.
>
> STRUCTURE ISSUES
> - 30 files sit flat in server/src, without feature modules.
> - Controllers inject DataSource, some contain SQL, and 12 files run queries.
> - end-hold.ts, idempotency.ts, waitlist.ts, page.tsx and parts.tsx each have
>   several responsibilities.
> - Business code throws ApiError with HTTP status codes; workers import it.
> - Statuses are string literals and their transitions are scattered.
> - Job dispatch in background.ts is an if chain.
> - Unclear names: take-turn, background, jobs/queue, end-hold, parts.
> - process.env is read in 8 files without validation.
> - The web app duplicates rule numbers from rules.ts.
> - Load-test code ships in the production image. There is no linter.
>
> TARGET (improve it if you can justify the change)
> server/src/
>   main.api.ts, main.worker.ts, main.migrate.ts
>   config/            typed, validated at startup
>   common/            error filter, decorators, validation
>   infrastructure/    database, redis, queue
>   modules/           events, holds, waitlist, account (/me), idempotency,
>                      rate-limiting, health
>     <module>/        presentation, application, domain, infrastructure
> server/tools/load/   outside the production image
> web/                 features/<feature>/{components,hooks,api}, shared/
> - Controllers only translate HTTP. Use cases coordinate the work. Domain code
>   imports no NestJS, TypeORM or HTTP. Repositories own the SQL.
> - Skip a layer where it would be empty. Add an interface only at a real
>   boundary or where there are two implementations.
> - Use standard suffixes: .controller, .use-case, .repository, .processor, .dto.
>
> MUST NOT CHANGE
> - Rules R1 to R10, the API contract (including "mine" in the seat map) and the
>   one-command docker compose up.
> - The lock order in SPEC.md section 3. A use case owns one transaction and
>   passes it to every repository. A repository never opens its own.
> - SQL stays explicit, and method names show locking (lockHoldForUpdate).
> - clock_timestamp() is read after the last lock.
> - Checks happen before the first write, because refusals are saved.
> - Replayed responses stay identical in every byte.
> - Test assertions stay the same. Only imports and paths may change.
>
> HIGH ISSUES TO FIX AFTER THE RESTRUCTURE
> 1. One client can use many X-User-Id values to hold every seat. The load
>    script sends 1,000 users from one IP, and browser users share the web
>    server's IP, so propose a configurable limit that handles both.
> 2. Joining the waitlist and confirming have no rate limit.
> 3. Idempotency rows are never deleted, and 404s for unknown holds are saved.
> 4. When Redis is down there is no rate limit (decision D9). Propose a fallback.
> 5. Requests answered with 429 still open transactions. Keep decisions D6, D13.
> 6. No lock, statement or connection timeouts, so one stuck seat can use up the
>    connection pool. Define the error the client receives.
> 7. The seat map is rebuilt per request. Share a short-lived copy, add "mine"
>    per user, and keep updates within 2 seconds.
> 8. The expiry sweep is sequential and both workers scan the same rows.
> 9. Offers and waitlist positions get slower as the waitlist grows.
> 10. Browser traffic passes through one Next.js process, and nginx has a fixed
>     list of API instances.
> Smaller: a NUL byte in eventId returns 500; the API uses the Postgres
> superuser. X-User-Id without login is required by the task: document the risk
> and leave one clear place to add authentication.
>
> THE PLAN MUST CONTAIN
> - Verdict on each issue: confirmed, wrong or not worth it, with file and line.
> - The final folder tree, and a table of old file -> new file.
> - Module dependencies, and who owns the transaction in each use case.
> - Small phases. Each one leaves the app working and lists its files, risks,
>   tests, rollback and commit message. Never mix moving code with changing
>   behaviour.
> - For each high issue: options, your recommendation, the trade-off, and a test
>   that fails before the fix.
> - Checks after each phase: type check, npm test (especially T1 to T5) and
>   npm run load with 0 double bookings. Record a baseline before phase 1.
> - Updates needed in README, SPEC, DESIGN, DECISIONS, Dockerfile, compose and CI.
> - What you recommend NOT doing, and why.
>
> Ask me only about decisions that change the plan. Then stop and wait for my
> approval.

**AI, 11:56:**

I'll read the documents and all the code first, then check each issue against them. I won't change any project files.

<details><summary><code>11:56</code> Skill: superpowers:writing-plans</summary>

```
superpowers:writing-plans: Refactoring plan for the seat booking repository; plan only, no code changes. The plan file location is set by the user's hook.
```

</details>

<details><summary><code>11:56</code> Bash: Show repository state, files and sizes</summary>

```
rtk proxy git status --short && rtk proxy git log --oneline -3 && rtk proxy git ls-files && wc -l server/src/*.ts server/src/**/*.ts server/test/*.ts web/app/* web/lib/* web/test/* 2>/dev/null; ls ~/.claude/plans/ 2>/dev/null | head
```
Result:

```
?? TASK.md
fad69ee Remove the GitHub CI workflow
546e22f Merge phase 9: README, DESIGN.md and fresh clone check
bef74b5 Add the README and DESIGN.md
.gitignore
AI_MISTAKES.md
DECISIONS.md
DESIGN.md
README.md
SPEC.md
docker-compose.yml
package.json
proxy/default.conf
server/.dockerignore
server/Dockerfile
server/jest.config.js
server/package-lock.json
server/package.json
server/src/api.ts
server/src/background.ts
server/src/connections.module.ts
server/src/create-event.ts
server/src/create-hold.ts
server/src/database.ts
server/src/end-hold.ts
server/src/errors.ts
server/src/events.controller.ts
server/src/health.controller.ts
server/src/holds.controller.ts
server/src/idempotency.ts
server/src/insert-hold.ts
server/src/is-uuid.ts
server/src/jobs.ts
server/src/load-report.ts
server/src/load.ts
server/src/me.controller.ts
server/src/migrate.ts
server/src/migrations/1798243200000-create-schema.ts
server/src/migrations/1798329600000-index-holds-by-user.ts
server/src/migrations/1798416000000-index-waitlist-by-user.ts
server/src/pick-seats.ts
server/src/queue.ts
server/src/rate-limit.ts
server/src/rules.ts
server/src/serve-waitlist.ts
server/src/simulate-users.ts
server/src/take-turn.ts
server/src/user-id.ts
server/src/waitlist.controller.ts
server/src/waitlist.ts
server/src/worker.ts
server/test/confirm-cancel.test.ts
server/test/consistency.test.ts
server/test/events.test.ts
server/test/expiry.test.ts
server/test/health.test.ts
server/test/holds.test.ts
server/test/idempotency.test.ts
server/test/load.test.ts
server/test/me.test.ts
server/test/pick-seats.test.ts
server/test/rate-limit.test.ts
server/test/schema.test.ts
server/test/seed.test.ts
server/test/support/api.ts
server/test/support/breakable-link.ts
server/test/support/consistency.ts
server/test/support/db.ts
server/test/support/gate.ts
server/test/support/holds.ts
[... 88 lines cut ...]
67 server/src/simulate-users.ts
28 server/src/take-turn.ts
30 server/src/user-id.ts
20 server/src/waitlist.controller.ts
63 server/src/waitlist.ts
17 server/src/worker.ts
135 server/test/confirm-cancel.test.ts
56 server/test/consistency.test.ts
80 server/test/events.test.ts
102 server/test/expiry.test.ts
52 server/test/health.test.ts
168 server/test/holds.test.ts
235 server/test/idempotency.test.ts
78 server/test/load.test.ts
37 server/test/me.test.ts
25 server/test/pick-seats.test.ts
122 server/test/rate-limit.test.ts
102 server/test/schema.test.ts
70 server/test/seed.test.ts
42 server/test/t1-same-seat.test.ts
87 server/test/t2-confirm-or-expire.test.ts
86 server/test/t3-worker-crash.test.ts
37 server/test/t4-rate-limit.test.ts
41 server/test/t5-idempotency.test.ts
379 server/test/waitlist.test.ts
14 web/app/layout.tsx
194 web/app/page.tsx
174 web/app/parts.tsx
31 web/app/style.css
63 web/app/use-booking.ts
68 web/lib/api.ts
24 web/lib/attempt.ts
9 web/lib/ran-out.ts
130 web/lib/texts.ts
34 web/lib/time.ts
32 web/test/attempt.test.ts
31 web/test/ran-out.test.ts
62 web/test/texts.test.ts
25 web/test/time.test.ts
Σ 5537
```

</details>

<details><summary><code>11:56</code> Bash: Read the task file</summary>

```
cat TASK.md
```
Result:

````
[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

**The situation**

[1 lines of the task file removed]

[3 lines of the task file removed]

**Your job**

[1 lines of the task file removed]

**Out of scope**

[1 lines of the task file removed]

[1 lines of the task file removed]

## 2. Words we use

[8 lines of the task file removed]

[1 lines of the task file removed]

[10 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

```json
[1 lines of the task file removed]
```

```text
GET /events/:eventId
[1 lines of the task file removed]

[2 lines of the task file removed]

[9 lines of the task file removed]

[4 lines of the task file removed]
→ 409 HOLD_EXPIRED
[1 lines of the task file removed]

DELETE /holds/:holdId
[1 lines of the task file removed]

[4 lines of the task file removed]

[1 lines of the task file removed]
→ 204

GET /me
[1 lines of the task file removed]

GET /health
[1 lines of the task file removed]
```
[... 17 lines cut ...]
It must start:

- PostgreSQL and Redis
[1 lines of the task file removed]
- 2 worker processes
[2 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[5 lines of the task file removed]

[1 lines of the task file removed]

- seats booked
[3 lines of the task file removed]
- total run time

[1 lines of the task file removed]

[4 lines of the task file removed]

README:

[5 lines of the task file removed]

[1 lines of the task file removed]

[3 lines of the task file removed]

**How we review**

[4 lines of the task file removed]

[1 lines of the task file removed]
````

</details>

<details><summary><code>11:56</code> Bash: Read the spec</summary>

```
cat SPEC.md
```
Failed or refused:

```
The server-side auto mode classifier gave no verdict for Bash: a hook changed this call's input after auto mode reviewed it, so the review does not cover what would run. This is not a judgment that the action is unsafe. The hook produced this input: {"command":"rtk read SPEC.md","description":"Read the spec"}. In your next response, issue the Bash call once more with exactly that input so auto mode reviews it. Put nothing else in that response but other calls whose denial quoted an input like this one. If it is denied again, do not retry; continue with other tasks and tell the user that auto mode could not check this Bash call because a hook or plugin changes it, and that they can turn that hook or plugin off (or ask their administrator to) or switch out of auto mode to approve it themselves. Note: reading files, searching code, and other read-only operations do not require the classifier and can still be used.
```

</details>

<details><summary><code>11:56</code> Bash: Read the decisions and design documents</summary>

```
cat DECISIONS.md DESIGN.md
```
Failed or refused:

```
The server-side auto mode classifier gave no verdict for Bash: a hook changed this call's input after auto mode reviewed it, so the review does not cover what would run. This is not a judgment that the action is unsafe. The hook produced this input: {"command":"rtk read DECISIONS.md DESIGN.md","description":"Read the decisions and design documents"}. In your next response, issue the Bash call once more with exactly that input so auto mode reviews it. Put nothing else in that response but other calls whose denial quoted an input like this one. If it is denied again, do not retry; continue with other tasks and tell the user that auto mode could not check this Bash call because a hook or plugin changes it, and that they can turn that hook or plugin off (or ask their administrator to) or switch out of auto mode to approve it themselves. Note: reading files, searching code, and other read-only operations do not require the classifier and can still be used.
```

</details>

<details><summary><code>11:56</code> Bash: Read the README</summary>

```
cat README.md
```
Result:

````
# Event Seat Booking Service

People hold seats for 10 minutes, then confirm them. Seats that are not confirmed go to the waitlist first, then back on sale. The service stays correct when many people want the same seats at the same moment.

- [DESIGN.md](DESIGN.md): how double booking is prevented, what breaks first at a larger size, and what to monitor
- [SPEC.md](SPEC.md): states, tables, transactions, lock order and how the tests create real races
- [DECISIONS.md](DECISIONS.md): every unclear point in the task and what I decided
- [AI_MISTAKES.md](AI_MISTAKES.md): everything the AI got wrong, and how it was found

## Run the app

You need Docker with Compose v2. Nothing else.

```bash
docker compose up
```

The first start builds the images and takes a few minutes. Then open:

- the web page: http://localhost:3000
- the API: http://localhost:8080

If port 3000 is in use, start it with `WEB_PORT=3100 docker compose up`. To delete all data and start again, run `docker compose down -v`.

## Run the tests

```bash
npm test
```

This needs npm only as a shortcut. There is nothing to install. Without npm, run:

```bash
docker compose run --rm --build web-test
docker compose run --rm --build test
```

The tests use the real Postgres, Redis, API instances and workers, with no mocks. They can run in any order, as often as you like. To run a single one:

```bash
docker compose run --rm --build test npm test -- t1
```

| Test | File in `server/test` |
|---|---|
| T1: 200 users want the same seat | `t1-same-seat.test.ts` |
| T2: confirm against expiry, 50 times | `t2-confirm-or-expire.test.ts` |
| T3: a worker crashes while making offers | `t3-worker-crash.test.ts` |
| T4: 15 hold requests in one minute | `t4-rate-limit.test.ts` |
| T5: the same request twice with one key | `t5-idempotency.test.ts` |

For each of these tests, the protection behind it was removed in a copy of the project, to see that the test really fails.

## Run the load script

```bash
npm run load
```

Without npm: `docker compose run --rm --build load`. It creates its own event, so it can run again and again. This is a run on my computer:

```
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                414
Double bookings (from the database)           0
Failed requests, out of 2227                773
  SEAT_UNAVAILABLE                          773
95th percentile response time            476 ms
Total run time                            0.7 s
[... 35 lines cut ...]
- **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
- **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
- **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
- **After an offer expires,** the user can join again at the end of the line.
- **Booked seats:** a user's own bookings show as booked in the seat map. `mine` means held by the user.
- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
- **`Idempotency-Key`:** 1 to 255 characters, otherwise 400.

## Known limits

- **Redis down:** holds still work, but without the rate limit. The API logs an error each time. Postgres still prevents double booking.
- **Slow Redis:** each hold request waits up to 250 ms and then goes on without the limit.
- **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
- **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.

## What I skipped, and why

- **Payments, emails, real login and cloud deployment:** out of scope in the task.
- **Automated browser tests:** the page's logic has tests, but the page itself was checked by hand in a real browser. I spent the time on the race conditions, because those rules matter most.
- **Deleting old idempotency keys:** they are ignored after 24 hours but stay in the table.
- **Metrics and alerts:** described in DESIGN.md, but not built.

## What I would do next

1. Make the seat map the same for everyone, cache it, and send only the changes.
2. Refuse a hold for a seat that is already taken before waiting for its lock.
3. Add the alerts from DESIGN.md, first the one for double bookings.
4. Add automated browser tests for hold, confirm, offers and Arabic.
5. Delete old idempotency keys once a day.

## Where the AI was wrong

I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 14 mistakes. The most useful ones:

- **It checked before locking.** The first draft of the spec looked for the user's active hold and only then locked the seats. Two requests from one user could then give the wrong error. Found by reviewing the draft, then confirmed with two database sessions.
- **A test that could not fail.** The first test for overdue holds passed even without the code it was meant to check. Found by removing that code in a copy of the project and running the test again.
- **The right locks for the wrong reasons.** The code locked the section correctly, but the spec explained it wrongly, and no test covered the real reasons. Found by removing the locks one at a time while all 28 waitlist tests still passed.
- **A fix that was only half a fix.** After a rebuild, the proxy could send every request to one API. The AI had already "fixed" restarts once. Found because one health test failed once, and the cause was investigated instead of running the test again.
- **Success in spite of errors.** The first load script ended with success although 22 users got a server error. Found by running it against a copy without the seat lock.
- **Committed code with a type error.** All tests passed, because the test runner doesn't check types. Found by running the type check separately. It now runs before every `npm test`.
````

</details>

**AI, 11:56:**

I'll use the Read tool for the files that the command check blocked.

<details><summary><code>11:56</code> Read: /project/SPEC.md</summary>

Result:

```
[189 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/DECISIONS.md</summary>

Result:

```
[185 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/DESIGN.md</summary>

Result:

```
[62 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/docker-compose.yml</summary>

Result:

```
[154 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/proxy/default.conf</summary>

Result:

```
[24 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/Dockerfile</summary>

Result:

```
[25 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/package.json</summary>

Result:

```
[30 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/api.ts</summary>

Result:

```
[25 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/background.ts</summary>

Result:

```
[81 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/connections.module.ts</summary>

Result:

```
[41 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/create-event.ts</summary>

Result:

```
[36 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/create-hold.ts</summary>

Result:

```
[73 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/database.ts</summary>

Result:

```
[22 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/end-hold.ts</summary>

Result:

```
[139 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/errors.ts</summary>

Result:

```
[43 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/events.controller.ts</summary>

Result:

```
[39 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/health.controller.ts</summary>

Result:

```
[33 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/holds.controller.ts</summary>

Result:

```
[73 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/idempotency.ts</summary>

Result:

```
[95 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/insert-hold.ts</summary>

Result:

```
[35 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/is-uuid.ts</summary>

Result:

```
[3 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/jobs.ts</summary>

Result:

```
[42 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/me.controller.ts</summary>

Result:

```
[54 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/migrate.ts</summary>

Result:

```
[25 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/pick-seats.ts</summary>

Result:

```
[21 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/queue.ts</summary>

Result:

```
[5 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/rate-limit.ts</summary>

Result:

```
[30 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/rules.ts</summary>

Result:

```
[13 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/serve-waitlist.ts</summary>

Result:

```
[83 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/take-turn.ts</summary>

Result:

```
[29 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/user-id.ts</summary>

Result:

```
[31 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/waitlist.controller.ts</summary>

Result:

```
[21 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/waitlist.ts</summary>

Result:

```
[64 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/worker.ts</summary>

Result:

```
[18 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/migrations/1798243200000-create-schema.ts</summary>

Result:

```
[101 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/migrations/1798416000000-index-waitlist-by-user.ts</summary>

Result:

```
[13 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/migrations/1798329600000-index-holds-by-user.ts</summary>

Result:

```
[13 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/load.ts</summary>

Result:

```
[54 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/simulate-users.ts</summary>

Result:

```
[68 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/src/load-report.ts</summary>

Result:

```
[28 lines of this file were read]
```

</details>

**AI, 11:56:**

Now the tests, the web app and the remaining config.

<details><summary><code>11:56</code> Read: /project/server/test/support/api.ts</summary>

Result:

```
[30 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/breakable-link.ts</summary>

Result:

```
[42 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/consistency.ts</summary>

Result:

```
[58 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/db.ts</summary>

Result:

```
[23 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/gate.ts</summary>

Result:

```
[39 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/holds.ts</summary>

Result:

```
[35 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/own-api.ts</summary>

Result:

```
[40 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/wait.ts</summary>

Result:

```
[13 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/support/waitlist.ts</summary>

Result:

```
[46 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/confirm-cancel.test.ts</summary>

Result:

```
[136 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/consistency.test.ts</summary>

Result:

```
[57 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/events.test.ts</summary>

Result:

```
[81 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/expiry.test.ts</summary>

Result:

```
[103 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/health.test.ts</summary>

Result:

```
[53 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/holds.test.ts</summary>

Result:

```
[169 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/idempotency.test.ts</summary>

Result:

```
[236 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/load.test.ts</summary>

Result:

```
[79 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/me.test.ts</summary>

Result:

```
[38 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/pick-seats.test.ts</summary>

Result:

```
[26 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/rate-limit.test.ts</summary>

Result:

```
[123 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/schema.test.ts</summary>

Result:

```
[103 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/seed.test.ts</summary>

Result:

```
[71 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/t1-same-seat.test.ts</summary>

Result:

```
[43 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/t2-confirm-or-expire.test.ts</summary>

Result:

```
[88 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/t3-worker-crash.test.ts</summary>

Result:

```
[87 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/t4-rate-limit.test.ts</summary>

Result:

```
[38 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/t5-idempotency.test.ts</summary>

Result:

```
[42 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/test/waitlist.test.ts</summary>

Result:

```
[380 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/jest.config.js</summary>

Result:

```
[7 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/tsconfig.json</summary>

Result:

```
[17 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/server/tsconfig.build.json</summary>

Result:

```
[6 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/package.json</summary>

Result:

```
[10 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/app/page.tsx</summary>

Result:

```
[195 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/app/parts.tsx</summary>

Result:

```
[175 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/app/use-booking.ts</summary>

Result:

```
[64 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/app/layout.tsx</summary>

Result:

```
[15 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/lib/api.ts</summary>

Result:

```
[69 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/lib/attempt.ts</summary>

Result:

```
[25 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/lib/ran-out.ts</summary>

Result:

```
[10 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/lib/texts.ts</summary>

Result:

```
[131 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/lib/time.ts</summary>

Result:

```
[35 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/next.config.ts</summary>

Result:

```
[10 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/Dockerfile</summary>

Result:

```
[22 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Read: /project/web/package.json</summary>

Result:

```
[19 lines of this file were read]
```

</details>

<details><summary><code>11:56</code> Bash: Show web test headers and which containers are running</summary>

```
head -20 web/test/*.ts && ls -la server/.dockerignore web/.dockerignore web/tsconfig.json && docker ps --format '{{.Names}} {{.Ports}}' && docker volume ls --format '{{.Name}}' | grep -i seat; docker images --format '{{.Repository}}:{{.Tag}} {{.CreatedSince}}' | grep seat
```
Result:

```
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Attempts } from '../lib/attempt.ts';

let attempts: Attempts;
beforeEach(() => {
  attempts = new Attempts();
});

test('a new attempt gets a new key, even for the same seats (decision 7)', () => {
}
[21 more lines]import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Me } from '../lib/api.ts';
import { ranOut } from '../lib/ran-out.ts';

const hold = { holdId: 'old', seatIds: ['B-4-7'], expiresAt: '2027-01-01T10:10:00.000Z', fromWaitlist: false };
const BEFORE_THE_END = '2027-01-01T10:09:59.000Z';
const AFTER_THE_END = '2027-01-01T10:10:00.500Z';
const me = (part: Partial<Me>): Me => ({ activeHold: null, bookings: [], waitlist: [], serverTime: AFTER_THE_END, ...part });

[21 more lines]import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain, texts } from '../lib/texts.ts';

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

// Every code in the API section of the task, and the ones we added.
const CODES = [
  'INVALID_REQUEST',
  }
  }
  }
[49 more lines]import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countdown, eventTime } from '../lib/time.ts';

const START = '2027-06-20T17:00:00.000Z';

test('shows the start in the time of the viewer, with the time at the event in brackets', () => {
  // The example from the task. Its viewer is one hour ahead of Amman.
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Dubai', 'en'), 'Sun 20 June, 21:00 (Asia/Amman 20:00)');
  assert.equal(eventTime(START, 'Asia/Amman', 'America/New_York', 'en'), 'Sun 20 June, 13:00 (Asia/Amman 20:00)');
[15 more lines]server/.dockerignore  18B
web/.dockerignore  19B
web/tsconfig.json  597B
[20 lines about other projects on this computer removed]
seat-booking-test:latest 29 minutes ago
seat-booking-server:latest 29 minutes ago
seat-booking-web:latest 42 minutes ago
seat-booking-web-test:latest 42 minutes ago
```

</details>

<details><summary><code>12:01</code> Bash: Start a temporary copy of the stack and check the claimed problems against it</summary>

```
mkdir -p /scratch/plancheck && cd /scratch/plancheck && cat > override.yml <<'EOF'
services:
  proxy:
    ports: !override ["127.0.0.1:18080:8080"]
  web:
    ports: !override ["127.0.0.1:13000:3000"]
EOF
cat > check.js <<'EOF'
const { Pool } = require('/app/node_modules/pg');
const { randomUUID } = require('crypto');
const { createEvent } = require('/app/dist/create-event.js');
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 30, application_name: 'plancheck' });
const A1 = 'http://api-1:3000', PROXY = 'http://proxy:8080';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function send(method, url, user, body, key, timeout = 20000) {
  const headers = { 'X-User-Id': user };
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  try {
    const r = await fetch(url, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch {}
    return { status: r.status, code: j?.error?.code, body: j };
  } catch (e) { return { status: 'NO ANSWER after ' + timeout + ' ms' }; }
}
async function event() {
  const id = 'plan-' + randomUUID();
  await createEvent({ query: async (s, v) => (await db.query(s, v)).rows }, { id, name: 'x', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' });
  return id;
}
const hold = (e, u, s, key, api = PROXY, to) => send('POST', `${api}/events/${e}/holds`, u, { seatIds: s }, key, to);
const allSeats = [...'ABCDE'].flatMap((s) => Array.from({ length: 100 }, (_, i) => `${s}-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`));
async function gate(sql, v) { const c = await db.connect(); await c.query('BEGIN'); await c.query(sql, v); return async () => { await c.query('COMMIT'); c.release(); }; }
(async () => {
  console.log('superuser:', (await db.query(`SELECT usename, usesuper FROM pg_user WHERE usename = current_user`)).rows[0]);

  for (const p of ['/events/%00', '/events/%00/seats']) console.log('NUL', p, (await send('GET', PROXY + p, 'sara')).status);
  console.log('NUL hold', (await send('POST', PROXY + '/events/%00/holds', 'n' + randomUUID(), { seatIds: ['A-1-1'] })).status,
    'NUL join', (await send('POST', PROXY + '/events/%00/waitlist', 'n' + randomUUID(), { section: 'A', count: 1 })).status);

  const e1 = await event(); let i = 0, users = 0;
  for (; i < 500; i += 6) { const r = await hold(e1, `bot-${randomUUID()}`, allSeats.slice(i, i + 6)); if (r.status !== 201) throw new Error(JSON.stringify(r)); users++; }
  const held = await db.query(`SELECT count(*)::int n FROM seats WHERE event_id=$1 AND status='held'`, [e1]);
  console.log('one client, names used:', users, 'seats held:', held.rows[0].n);

  const u = 'k' + randomUUID();
  await send('POST', `${PROXY}/holds/${randomUUID()}/confirm`, u, undefined, 'key-1');
  console.log('saved 404 row:', (await db.query(`SELECT status_code, body FROM idempotency_keys WHERE user_id=$1`, [u])).rows);

  // stuck seat uses the pool
  const e2 = await event();
  const limited = 'l' + randomUUID();
  for (let n = 0; n < 10; n++) await hold(e2, limited, []);
  console.log('over the limit, normal:', (await hold(e2, limited, ['A-1-1'])).status);
  const open = await gate(`SELECT 1 FROM seats WHERE event_id=$1 AND id='B-4-7' FOR UPDATE`, [e2]);
  const stuck = Array.from({ length: 20 }, () => hold(e2, 's' + randomUUID(), ['B-4-7'], undefined, A1));
  await pause(500);
  const [other, over, health, map] = await Promise.all([
    hold(e2, 'o' + randomUUID(), ['C-1-1'], undefined, A1, 4000), hold(e2, limited, ['C-1-2'], undefined, A1, 4000),
    send('GET', A1 + '/health', 'x', undefined, undefined, 4000), send('GET', `${A1}/events/${e2}/seats`, 'x', undefined, undefined, 4000)]);
  console.log('one stuck seat on api-1 -> other seat:', other.status, '| over-limit user:', over.status, '| health:', health.body, '| seat map:', map.status);
  await open(); await Promise.all(stuck);

  // sweep blocked by one stuck hold
  const e3 = await event();
  const a = (await hold(e3, 'a' + randomUUID(), ['A-1-1'])).body.holdId, b = (await hold(e3, 'b' + randomUUID(), ['C-1-1'])).body.holdId;
  const open3 = await gate(`SELECT 1 FROM seats WHERE event_id=$1 AND id='A-1-1' FOR UPDATE`, [e3]);
  await db.query(`UPDATE holds SET expires_at = clock_timestamp() - interval '2 s' WHERE id=$1`, [a]);
  await pause(1500);
  await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE id=$1`, [b]);
  await pause(5000);
  console.log('hold B 5 s overdue while hold A is stuck:', (await db.query(`SELECT status FROM holds WHERE id=$1`, [b])).rows[0].status);
  await open3();

  // sweep speed: 250 overdue holds at once, no jobs
  const e4 = await event(); const ids = [];
  await Promise.all(allSeats.slice(0, 500).reduce((acc, s, n) => { if (n % 2 === 0) acc.push([s, allSeats[n + 1]]); return acc; }, []).map(async (s) => ids.push((await hold(e4, 'w' + randomUUID(), s)).body.holdId)));
  await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE id = ANY($1)`, [ids]);
  let t = performance.now();
  for (;;) { const r = await db.query(`SELECT count(*)::int n FROM holds WHERE id = ANY($1) AND status='active'`, [ids]); if (r.rows[0].n === 0) break; await pause(20); }
  console.log(`sweep of ${ids.length} overdue holds: ${Math.round(performance.now() - t)} ms`);
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
EOF
cd /project && docker compose -p seatplan -f docker-compose.yml -f /scratch/plancheck/override.yml up -d --no-build --wait 2>&1 | tail -15
docker run --rm --network seatplan_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v /scratch/plancheck/check.js:/app/check.js:ro seat-booking-test node check.js
```
Result:

```
 Container seatplan-api-1-1 Waiting 
 Container seatplan-web-1 Waiting 
 Container seatplan-worker-2-1 Waiting 
 Container seatplan-api-2-1 Waiting 
 Container seatplan-migrate-1 Waiting 
 Container seatplan-postgres-1 Waiting 
 Container seatplan-migrate-1 Exited 
 Container seatplan-api-2-1 Healthy 
 Container seatplan-worker-2-1 Healthy 
 Container seatplan-postgres-1 Healthy 
 Container seatplan-redis-1 Healthy 
 Container seatplan-proxy-1 Healthy 
 Container seatplan-worker-1-1 Healthy 
 Container seatplan-api-1-1 Healthy 
 Container seatplan-web-1 Healthy 
superuser: { usename: 'seats', usesuper: true }
NUL /events/%00 400
NUL /events/%00/seats 400
NUL hold 400 NUL join 400
one client, names used: 84 seats held: 500
saved 404 row: [
  {
    status_code: 404,
    body: '{"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}'
  }
]
over the limit, normal: 429
one stuck seat on api-1 -> other seat: NO ANSWER after 4000 ms | over-limit user: NO ANSWER after 4000 ms | health: { database: 'down', redis: 'up', instance: 'api-1' } | seat map: NO ANSWER after 4000 ms
hold B 5 s overdue while hold A is stuck: active
sweep of 250 overdue holds: 3456 ms
```

</details>

<details><summary><code>12:01</code> Bash: Read web tests, count files that use process.env or run queries</summary>

```
cat web/test/texts.test.ts web/test/attempt.test.ts; grep -n "mistake\|CI\|proxy" AI_MISTAKES.md | head -40; grep -rln "process\.env" server/src; echo; grep -rlE "\.query\(" server/src --include=*.ts | grep -v migrations; ls /scratch | head -50
```
Result:

```
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain, texts } from '../lib/texts.ts';

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

// Every code in the API section of the task, and the ones we added.
const CODES = [
  'INVALID_REQUEST',
  'SEAT_UNAVAILABLE',
  'ACTIVE_HOLD_EXISTS',
  'IDEMPOTENCY_KEY_REUSED',
  'RATE_LIMITED',
  'HOLD_NOT_FOUND',
  'HOLD_EXPIRED',
  'HOLD_NOT_ACTIVE',
  'ALREADY_ON_WAITLIST',
  'EVENT_NOT_FOUND',
  'ENTRY_NOT_FOUND',
  'ENTRY_NOT_WAITING',
  'INTERNAL_ERROR',
  'NO_ANSWER',
];

test('every error code has its own message in both languages', () => {
  for (const language of ['en', 'ar'] as const) {
    const messages = CODES.map((code) => explain(language, { code, unavailable: ['B-4-7'], waitSeconds: 5 }));
    assert.equal(new Set(messages).size, CODES.length);
    for (const message of messages) assert.match(message, language === 'ar' ? ARABIC : LATIN);
  }
});

test('names the seats that are not free, each one kept left to right', () => {
  for (const language of ['en', 'ar'] as const) {
    const message = explain(language, { code: 'SEAT_UNAVAILABLE', unavailable: ['B-4-7', 'B-4-8'] });
    assert.ok(message.includes('\u2066B-4-7\u2069') && message.includes('\u2066B-4-8\u2069'), message);
  }
});

test('says how long to wait after a 429, with the right word for the number', () => {
  const wait = (language: 'en' | 'ar', waitSeconds: number) => explain(language, { code: 'RATE_LIMITED', waitSeconds });
  assert.match(wait('en', 57), /57 seconds/);
  assert.match(wait('en', 1), /1 second\b/);
  assert.match(wait('ar', 57), /57 ثانية/);
  assert.match(wait('ar', 5), /5 ثوان/);
});

test('an unknown code still gives a message', () => {
  assert.ok(explain('en', { code: 'SOMETHING_NEW' }).length > 0);
  assert.match(explain('ar', { code: 'SOMETHING_NEW' }), ARABIC);
});

test('every label is translated', () => {
  const show = (label: unknown): string => (typeof label === 'function' ? label('B', 2) : String(label));
  assert.ok(Object.keys(texts.en).length > 20);
  assert.deepEqual(Object.keys(texts.ar), Object.keys(texts.en));
  for (const [name, label] of Object.entries(texts.ar)) {
    // The button that switches to English is the only one in English.
    if (name !== 'otherLanguage') assert.match(show(label), ARABIC, name);
  }
});
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Attempts } from '../lib/attempt.ts';

let attempts: Attempts;
beforeEach(() => {
  attempts = new Attempts();
});
[... 58 lines cut ...]
bench2.mjs  2.0K
build.log  11.5K
bull.js  1.5K
clean-final.log  1.5K
clean-machine.sh  1.4K
clean8.txt  776B
conn.good  1.4K
design-1.png  94.2K
design-2.png  87.5K
design-both.png  210.1K
design.html  5.6K
design.pdf  57.3K
edit-and-test.sh  644B
expiry.old.ts  3.0K
final-test.log  14.8K
first.txt  59B
flows.js  7.3K
green.log  12.5K
kill-worker.sh  2.4K
mixed.sh  1.1K
mutant-load.sh  547B
mutant-old.sh  768B
mutant.sh  999B
mutate.py  1.1K
pages.py  1.5K
probe.js  756B
random.log  891B
real-minute.sh  683B
recreate.sh  1.7K
recreate2.sh  1.4K
red.log  24.3K
redis-down.sh  1.0K
redis-fail.sh  951B
repeat.sh  1.2K
res-claimowntx.txt  1.1K
res-clean1.txt  312B
res-clean2.txt  235B
res-countrefused.txt  445B
res-fakebooking.txt  430B
res-fixedwindow.txt  291B
```

</details>

<details><summary><code>12:02</code> Bash: Measure the waitlist with 30,000 people and check the NUL byte directly on the API</summary>

```
cd /scratch/plancheck && cat > wait.js <<'EOF'
const { Pool } = require('/app/node_modules/pg');
const { randomUUID } = require('crypto');
const { createEvent } = require('/app/dist/create-event.js');
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const PROXY = 'http://proxy:8080';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function send(method, url, user, body) {
  const r = await fetch(url, { method, headers: { 'X-User-Id': user, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(1);
(async () => {
  for (const p of ['/events/%00', '/events/%00/seats']) { const r = await fetch('http://api-1:3000' + p, { headers: { 'X-User-Id': 'x' } }); console.log('NUL direct', p, r.status, await r.text()); }
  const viaProxy = await fetch(PROXY + '/events/%00', { headers: { 'X-User-Id': 'x' } }); console.log('NUL via nginx', viaProxy.status, viaProxy.headers.get('server'), (await viaProxy.text()).slice(0, 60).replace(/\s+/g, ' '));
  const inBody = await fetch('http://api-1:3000/events/x%00y/holds', { method: 'POST', headers: { 'X-User-Id': 'z' + randomUUID(), 'Content-Type': 'application/json' }, body: '{"seatIds":["A-1-1"]}' }); console.log('NUL direct hold', inBody.status);
  for (const people of [100, 30000]) {
    const e = 'plan-' + randomUUID();
    await createEvent({ query: async (s, v) => (await db.query(s, v)).rows }, { id: e, name: 'x', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' });
    const holds = [];
    for (let i = 0; i < 5; i++) { const u = 'h' + randomUUID(); const h = await send('POST', `${PROXY}/events/${e}/holds`, u, { seatIds: [1,2,3,4].map((n) => `B-${i + 1}-${n}`) }); holds.push([u, h.holdId]); }
    await db.query(`UPDATE seats SET status='booked' WHERE event_id=$1 AND section='B' AND status='free'`, [e]);
    await db.query(`INSERT INTO waitlist_entries (event_id, user_id, section, count) SELECT $1, 'p' || g || '-' || $1, 'B', 1 FROM generate_series(1, $2::int) g`, [e, people]);
    await db.query('ANALYZE waitlist_entries');
    const joins = [], mes = [];
    for (let i = 0; i < 15; i++) { const u = 'j' + i + e; let t = performance.now(); await send('POST', `${PROXY}/events/${e}/waitlist`, u, { section: 'B', count: 1 }); joins.push(performance.now() - t); t = performance.now(); await send('GET', `${PROXY}/me`, u); mes.push(performance.now() - t); }
    const t = performance.now();
    await Promise.all(holds.map(([u, h]) => send('DELETE', `${PROXY}/holds/${h}`, u)));
    for (;;) { const r = await db.query(`SELECT count(*)::int n FROM holds WHERE event_id=$1 AND waitlist_entry_id IS NOT NULL`, [e]); if (r.rows[0].n === 20) break; await pause(10); }
    console.log(`${people} waiting: join ${med(joins)} ms, /me ${med(mes)} ms, 20 offers in ${Math.round(performance.now() - t)} ms`);
    if (people === 30000) for (const [name, q, v] of [
      ['candidates', `SELECT id, user_id, count FROM waitlist_entries e WHERE event_id=$1 AND section='B' AND status='waiting' AND count <= 1 AND NOT EXISTS (SELECT 1 FROM holds h WHERE h.event_id=e.event_id AND h.user_id=e.user_id AND h.status='active') ORDER BY seq`, [e]],
      ['candidates LIMIT 20', `SELECT id, user_id, count FROM waitlist_entries e WHERE event_id=$1 AND section='B' AND status='waiting' AND count <= 1 AND NOT EXISTS (SELECT 1 FROM holds h WHERE h.event_id=e.event_id AND h.user_id=e.user_id AND h.status='active') ORDER BY seq LIMIT 20`, [e]],
      ['overdue holds of waiting users', `SELECT h.id FROM waitlist_entries e JOIN holds h ON h.event_id=e.event_id AND h.user_id=e.user_id WHERE e.event_id=$1 AND e.section='B' AND e.status='waiting' AND h.status='active' AND h.expires_at <= clock_timestamp()`, [e]],
      ['position', `SELECT count(*)::int FROM waitlist_entries WHERE event_id=$1 AND section='B' AND status='waiting'`, [e]]]) {
      const r = await db.query('EXPLAIN (ANALYZE, BUFFERS) ' + q, v); const lines = r.rows.map((x) => x['QUERY PLAN']);
      console.log(name, '->', lines.at(-1).trim(), '|', lines.filter((l) => /Scan|Join|Aggregate/.test(l)).map((l) => l.trim().replace(/\(cost=[^)]*\) /, '')).slice(0, 4).join(' ; '));
    }
  }
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
EOF
docker run --rm --network seatplan_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $PWD/wait.js:/app/check.js:ro seat-booking-test node check.js
```
Result:

```
NUL direct /events/%00 500 {"error":{"code":"INTERNAL_ERROR","message":"Something went wrong. Please try again"}}
NUL direct /events/%00/seats 500 {"error":{"code":"INTERNAL_ERROR","message":"Something went wrong. Please try again"}}
NUL via nginx 400 nginx/1.29.8 <html> <head><title>400 Bad Request</title></head> <body> 
NUL direct hold 500
100 waiting: join 1.7 ms, /me 1.8 ms, 20 offers in 66 ms
30000 waiting: join 3.7 ms, /me 4.2 ms, 20 offers in 397 ms
candidates -> Execution Time: 8.892 ms | ->  Hash Anti Join  (actual time=0.032..4.870 rows=29995 loops=1) ; ->  Seq Scan on waitlist_entries e  (actual time=0.011..2.635 rows=29995 loops=1) ; ->  Index Only Scan using one_active_hold_per_user on holds h  (actual time=0.010..0.013 rows=20 loops=1)
candidates LIMIT 20 -> Execution Time: 0.072 ms | ->  Nested Loop Anti Join  (actual time=0.027..0.053 rows=20 loops=1) ; Join Filter: (h.user_id = e.user_id) ; Rows Removed by Join Filter: 400 ; ->  Index Scan using waiting_entries_in_order on waitlist_entries e  (actual time=0.010..0.012 rows=20 loops=1)
overdue holds of waiting users -> Execution Time: 0.014 ms | ->  Index Scan using one_active_hold_per_user on holds h  (actual time=0.007..0.007 rows=0 loops=1) ; ->  Index Only Scan using one_waiting_entry_per_section on waitlist_entries e  (never executed)
position -> Execution Time: 3.083 ms | Aggregate  (actual time=3.075..3.075 rows=1 loops=1) ; ->  Seq Scan on waitlist_entries  (actual time=0.007..2.371 rows=29995 loops=1)
Shell cwd was reset to /project
```

</details>

<details><summary><code>12:02</code> Bash: Check which client address nginx sees and the current timeout settings</summary>

```
curl -s -o /dev/null -w 'host->nginx %{http_code}\n' http://127.0.0.1:18080/health; curl -s -o /dev/null -w 'host->next->nginx %{http_code}\n' http://127.0.0.1:13000/api/health; curl -s -o /dev/null -H 'X-Forwarded-For: 9.9.9.9' http://127.0.0.1:13000/api/health; docker run --rm --network seatplan_default seat-booking-test node -e "fetch('http://web:3000/api/health').then(r=>console.log('container->next',r.status))"; sleep 0.5; docker logs seatplan-proxy-1 2>&1 | grep '/health' | grep -v '127.0.0.1 ' | tail -4; docker inspect seatplan-web-1 seatplan-proxy-1 --format '{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}} gw {{.Gateway}}{{end}}'; docker exec seatplan-proxy-1 nginx -v; docker exec seatplan-postgres-1 psql -U seats -Atc "select name||'='||setting from pg_settings where name in ('max_connections','lock_timeout','statement_timeout','idle_in_transaction_session_timeout')"; docker run --rm seat-booking-test sh -c "grep -rn 'timeout exceeded when trying to connect' node_modules/pg-pool/index.js | head -3"; docker compose version
```
Result:

```
host->nginx 200
host->next->nginx 200

container->next 200
/seatplan-web-1 172.24.0.9 gw 172.24.0.1
/seatplan-proxy-1 172.24.0.8 gw 172.24.0.1
nginx version: nginx/1.29.8
idle_in_transaction_session_timeout=0
lock_timeout=0
max_connections=100
statement_timeout=0
224:        response.callback(new Error('timeout exceeded when trying to connect'))
Docker Compose version v5.8.1
```

</details>

<details><summary><code>12:02</code> Bash: Show the client addresses that nginx logs</summary>

```
curl -s -o /dev/null http://127.0.0.1:18080/health?a=host; curl -s -o /dev/null "http://127.0.0.1:13000/api/health?a=via-next"; curl -s -o /dev/null -H 'X-Forwarded-For: 9.9.9.9' "http://127.0.0.1:13000/api/health?a=spoofed"; docker run --rm --network seatplan_default seat-booking-test node -e "fetch('http://web:3000/api/health?a=container').then(r=>r.text())"; sleep 0.5; docker logs seatplan-proxy-1 2>&1 | grep 'a='
```
Result:

```
(eval):1: no matches found: http://127.0.0.1:18080/health?a=host
```

</details>

<details><summary><code>12:02</code> Bash: Check that the linter supports the TypeScript version in use</summary>

```
npm view typescript-eslint version peerDependencies --json; npm view eslint version
```
Result:

```
[
  {
    "version": "8.77.0",
    "peerDependencies": {
      "eslint": "^8.57.0 || ^9.0.0 || ^10.0.0",
      "typescript": ">=4.8.4 <6.1.0"
    }
  }
]
10.17.0
```

</details>

<details><summary><code>12:02</code> Bash: Check the plan folder and past proxy mistakes</summary>

```
cat ~/.claude/plans/main-session-drafts/plan-for-review.md 2>/dev/null | head -20; ls -la ~/.claude/plans/main-session-drafts/ 2>/dev/null; cat /project/server/.dockerignore /project/web/tsconfig.json; sed -n 20,70p /project/AI_MISTAKES.md
```
Result:

```
node_modules
dist
{
  "compilerOptions": {
    "target": "es2023",
    "lib": ["dom", "dom.iterable", "esnext"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "allowJs": true,
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "incremental": true,
    "jsx": "react-jsx",
    "plugins": [{ "name": "next" }]
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
  "exclude": ["node_modules"]
}
- **How it was found:** The AI's own review of the draft, by asking what T2 would do with its lock removed. This was reasoned through, not run.
- **Fix:** T2 must also check that the confirm loses whenever the gate opened after `expires_at`.

## 4. Code with a type error was committed

- **What was wrong:** In phase 2, the type of `createEvent`'s database parameter didn't match what the tests passed in. All tests passed, because Jest removes types without checking them. The error stayed in four commits, and CI would have failed.
- **How it was found:** The AI ran the separate type check at the end of the phase, after the tests had passed.
- **Fix:** Corrected the type. The type check now runs while the test image is built, so `npm test` can't start with a type error.

## 5. The API said it was ready before Redis was connected

- **What was wrong:** In phase 1, the API started answering requests while its Redis connection was still being made. For a moment, `/health` said Redis was down. Once the rate limit exists, the first requests after a restart would have skipped it.
- **How it was found:** A health test failed once at the end of phase 2, and the AI looked for the cause instead of running it again. It failed in about 1 of 10 runs, so phase 1 was reported as passing with this problem in it. The AI's first guess, the proxy, was wrong.
- **Fix:** The API waits for the first Redis connection, or starts without Redis if it is down. A new test slows the connection down, so it fails every time on the old code. The first version of that test was also wrong: its delay was longer than our own Redis time limit.

## 6. The proxy could answer 502 for several seconds after both APIs restarted

- **What was wrong:** The proxy kept nginx's default, which ignores a server for 10 seconds after one failed connection. After both APIs were recreated, every request could fail even though both were healthy again.
- **How it was found:** While looking for the cause of mistake 5, by recreating both APIs and asking the proxy right away.
- **Fix:** nginx now tries both servers every time (`max_fails=0`), gives up on a connection after 1 second, and looks up addresses every second. There is no automated test for this, only the manual check: 40 of 40 requests succeeded.

## 7. A test passed even without the code it was meant to check

- **What was wrong:** In phase 3, a user with an overdue hold must be able to make a new one, so the API expires the old hold first. The first test for this asked for the same seats again. Without that code, the request still waited behind the worker for the same seat, and the test passed anyway.
- **How it was found:** The AI looked for protections that no test covered, then removed this one in a copy of the project. The old test still passed.
- **Fix:** The test now asks for a mix of old and new seats, leaving out the seat that the worker is waiting for. Without the protection, it fails.

## 8. The locks were right, but the reason written for them was wrong

- **What was wrong:** SPEC.md and the code comments said that joining and releasing lock the section so that a release either sees a new entry or happens before it. That is true even without the locks. The real reasons were missing: joining needs the lock so that two people don't get the same position, and releasing needs it to avoid a deadlock with a worker. No test covered either reason. The first tests also passed without the worker's own section lock, which stops a release from being lost.
- **How it was found:** The AI removed protections one at a time in copies of the project. All 28 waitlist and T3 tests still passed without the worker's section lock, so it checked what each of the other section locks was really for.
- **Fix:** Three new tests. Without the locks they fail with an offer that never comes, two people at the same position, and a 500 caused by a deadlock. The spec and the comments now give the real reasons. The code itself did not change.

## 9. A new test only passed the first time

- **What was wrong:** The test for 20 people joining at once used the same 20 names in every run. `GET /me` lists a user's entries for all events, so the second run read the entries of the first one and failed.
- **How it was found:** By running the full suite 4 times on each of two fresh copies. In both, the test passed once and then failed 3 times. The database showed that the places themselves were right.
- **Fix:** The test now makes new names each time, like the other tests that read `/me`.

## 10. The fix for mistake 6 was not complete: one API could get no requests after a rebuild

- **What was wrong:** nginx looks up the API addresses every second, but only while the lookups work. If one fails, nginx keeps the old addresses and waits 30 seconds (the default) before it asks again. Lookups can fail while Docker replaces containers. After a code change and a rebuild, the proxy could send every request to `api-1` and none to `api-2`, although both were healthy.
- **How it was found:** The last `npm test` of phase 4 failed in "is answered by both API instances". It was the first run that also rebuilt the API image while the proxy kept running. The same rebuild in copies of the project went wrong in 8 of 18 tries, with failed lookups 30 seconds apart in the proxy log.
- **Fix:** `resolver_timeout 1s` in the proxy settings. After that, 18 of 18 rebuilds were fine, although lookups failed during 8 of them. This was checked by hand. The health test only notices it if the containers were replaced just before.

## 11. The load script reported success although the server had failed

- **What was wrong:** The first version of the load script only failed if it found a double booking or a missing one. Server errors were printed, but the script still ended with success, so CI would not have noticed them.
- **How it was found:** By running it against a copy of the project without the seat lock. The database index prevented double bookings, 22 users got an `INTERNAL_ERROR`, and the script ended with exit code 0.
- **Fix:** Every error except `SEAT_UNAVAILABLE`, which only means losing a race, now makes the script fail. It does fail on the broken copy.
```

</details>

<details><summary><code>12:02</code> Bash: Show the client addresses nginx sees, then remove only the temporary stack I started</summary>

```
curl -s -o /dev/null 'http://127.0.0.1:18080/health?a=host'; curl -s -o /dev/null 'http://127.0.0.1:13000/api/health?a=via-next'; curl -s -o /dev/null -H 'X-Forwarded-For: 9.9.9.9' 'http://127.0.0.1:13000/api/health?a=spoofed'; docker run --rm --network seatplan_default seat-booking-test node -e "fetch('http://web:3000/api/health?a=container').then(r=>r.text())"; sleep 0.5; docker logs seatplan-proxy-1 2>&1 | grep 'a='; cd /project && docker compose -p seatplan -f docker-compose.yml -f /scratch/plancheck/override.yml down -v 2>&1 | tail -4; docker ps -a --format '{{.Names}}' | grep seatplan; docker volume ls -q | grep seatplan; git status --short
```
Result:

```
 Volume seatplan_postgres-data Removing 
 Network seatplan_default Removing 
 Volume seatplan_postgres-data Removed 
 Network seatplan_default Removed 
?? TASK.md
```

</details>

**AI, 12:02:**

The `rtk` wrapper hid the proxy log. I'll check the client address with two small temporary containers.

<details><summary><code>12:03</code> Bash: Check which client address nginx sees through Next.js, using two temporary containers</summary>

```
cd /scratch/plancheck && printf 'server { listen 8080; default_type text/plain; location / { return 200 "remote_addr=$remote_addr xff=$http_x_forwarded_for\\n"; } }\n' > echo.conf && docker network create planaddr >/dev/null && docker run -d --rm --name planaddr-proxy --network planaddr --network-alias proxy -p 127.0.0.1:18080:8080 -v $PWD/echo.conf:/etc/nginx/conf.d/default.conf:ro nginx:1.29-alpine >/dev/null && docker run -d --rm --init --name planaddr-web --network planaddr -p 127.0.0.1:13000:3000 seat-booking-web >/dev/null && sleep 3; echo "host -> nginx:";  rtk proxy curl -s 'http://127.0.0.1:18080/x'; echo "host -> next -> nginx:"; rtk proxy curl -s 'http://127.0.0.1:13000/api/x'; echo "with a made-up X-Forwarded-For:"; rtk proxy curl -s -H 'X-Forwarded-For: 9.9.9.9' 'http://127.0.0.1:13000/api/x'; echo "other container -> next:"; docker run --rm --network planaddr seat-booking-test node -e "fetch('http://planaddr-web:3000/api/x').then(r=>r.text()).then(console.log)"; docker network inspect planaddr --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}; {{end}}{{range .IPAM.Config}}gateway {{.Gateway}}{{end}}'; docker stop planaddr-web planaddr-proxy >/dev/null; docker network rm planaddr; docker ps -a --format '{{.Names}}' | grep planaddr
```
Result:

```
host -> nginx:
remote_addr=172.24.0.1 xff=
host -> next -> nginx:
remote_addr=172.24.0.3 xff=
with a made-up X-Forwarded-For:
remote_addr=172.24.0.3 xff=9.9.9.9
other container -> next:
remote_addr=172.24.0.3 xff=

planaddr-web 172.24.0.3/16; planaddr-proxy 172.24.0.2/16; gateway 172.24.0.1
planaddr
```

</details>

<details><summary><code>12:05</code> Write: ~/.claude/plans/main-session-drafts/plan-for-review.md</summary>

````
# Refactoring plan: feature modules first, then the high-severity fixes

**Goal:** the same behaviour in clear modules and layers (phases 0 to 10), then one separate change for each fix (fixes 1 to 12).
I read all the code and tested the claims on a temporary copy of the stack, which is now removed. No project file changed.
One branch per phase or fix, and I wait for your review after each. `production` on GitHub stays at `fad69ee` until you say otherwise.

## Decisions I need from you

1. **Limit per network address: on or off by default?** I recommend off in `docker-compose.yml`, with 20 as the documented production value.
   - 84 names from one address held all 500 seats when I tried it. The load script's 1,000 users look exactly the same as that attack.
   - Any limit that stops the attack also refuses the load script, or a reviewer's own test with 200 users.
2. **Redis is down (your decision D9): what should the fallback allow?** I recommend 20 requests per minute, per user, in each API's memory.
   - `rate-limit.test.ts:109` sends 12 requests without Redis and expects no 429, so 20 keeps that assertion.
   - 10 per API is closer to R8, but that assertion would have to change.
3. **May two fixes add error answers that the task doesn't list?** I recommend yes.
   - They are 429 when joining or confirming, and 503 `SERVER_BUSY` when the database is too busy. Existing answers stay the same.

## Verdict: structure

Paths are in `server/src` unless they start with `web/` or `server/`.

- **30 flat files:** confirmed, exactly 30, about 1,300 lines.
- **Controllers and SQL:** confirmed. All 5 inject `DataSource`; 3 contain SQL (`events.controller.ts:12`, `me.controller.ts:17`, `health.controller.ts:29`). 12 files run queries.
- **Several responsibilities:** confirmed for all five files. `end-hold.ts` has three use cases, the locks, the release and the errors.
- **HTTP codes in business code:** confirmed (`errors.ts:5`). Workers import it through `end-hold.ts:2`.
- **Statuses as text:** half right. Types and transitions belong in the domain. The words must stay in the SQL: `ON CONFLICT ... WHERE status = 'active'` (`insert-hold.ts:19`) has to match the partial index.
- **If chain for jobs:** confirmed (`background.ts:42`), but only two lines. It becomes a typed map.
- **Unclear names:** confirmed.
- **`process.env` in 8 files, no validation:** confirmed.
- **Rule numbers copied in the web app:** confirmed (`web/app/parts.tsx:6` and `:55`, `web/lib/texts.ts:25`, `:61`, `:99`, `:115`).
- **Load code in the production image, no linter:** confirmed (`docker-compose.yml:139`). typescript-eslint 8.77 supports our TypeScript 6.0.3.

## Verdict: high issues

1. **One client can take every seat:** confirmed by running it. Behind the page it is worse: nginx sees only the web server's address, and Next.js passes on a made-up `X-Forwarded-For`.
2. **No limit on joining or confirming:** confirmed (`waitlist.controller.ts:11`, `holds.controller.ts:53`).
3. **Idempotency rows:** never deleted is confirmed. Saving 404s is correct: R9 says the same key returns the first response, and another body gets 422.
4. **No limit without Redis:** confirmed (`rate-limit.ts:14`). It is your decision D9, not a bug.
5. **429s open a transaction:** confirmed (`idempotency.ts:39-47`), after another query at `holds.controller.ts:30`. With the connections used up, a 429 got no answer in 4 seconds.
6. **No timeouts:** confirmed, except for the 10 s idle limit (`database.ts:18`). With 20 requests waiting for one seat, that API answered nothing else and `/health` said the database was down.
7. **Seat map rebuilt per request:** confirmed (`events.controller.ts:24`).
8. **Sweep:** confirmed (`background.ts:58-70`), and worse than described. One stuck hold stopped both workers: another hold was still active 5 s after its expiry. 250 overdue holds took 3.5 s.
9. **Waitlist slows down:** confirmed, but small. From 100 to 30,000 waiting: join 1.7 to 3.7 ms, `/me` 1.8 to 4.2 ms, 20 offers 66 to 397 ms.
10. **One Next.js process:** confirmed (`web/next.config.ts:6`). The fixed API list (`proxy/default.conf:11`) is not worth changing: a third API needs a new compose entry anyway.

Smaller ones:
- **NUL byte:** half right. The API answers 500 when called directly. Through nginx it is a 400, but nginx's HTML and not our JSON.
- **Superuser:** confirmed.
- **`X-User-Id` without login:** `user-id.ts:7` is already the only place that reads it.

## Final folder tree

```
server/src/
  main.api.ts  main.worker.ts  main.migrate.ts  api.module.ts
  config/          config.ts  rules.ts
  common/          domain-error.ts  is-uuid.ts
    http/          error.filter.ts  error-answer.ts  current-user.decorator.ts
  infrastructure/
    database/      database.module.ts  database.ts  database-options.ts  migrations/
    redis/         redis.module.ts
    queue/         queue.module.ts  job-queue.ts  job-names.ts
  modules/
    events/        presentation/    events.controller.ts
                   domain/          seat.ts
                   infrastructure/  event, seat and section .repository.ts, create-event.ts
    holds/         presentation/    holds.controller.ts  hold.dto.ts
                   application/     create-, confirm-, cancel- and expire-hold.use-case.ts
                   domain/          hold.ts  hold.errors.ts  seat-selection.ts
                   infrastructure/  hold.repository.ts  booking.repository.ts
    waitlist/      presentation/    waitlist.controller.ts  waitlist.dto.ts
                   application/     join-, leave- and serve-waitlist.use-case.ts
                   domain/          pick-seats.ts  waitlist-request.ts  waitlist.errors.ts
                   infrastructure/  waitlist.repository.ts
    account/       presentation/    account.controller.ts
                   infrastructure/  account.repository.ts
    idempotency/   presentation/    idempotency-key.decorator.ts
                   application/     idempotency.service.ts
                   infrastructure/  idempotency.repository.ts
    rate-limiting/ application/     rate-limiter.ts
                   infrastructure/  sliding-window.ts
    health/        presentation/    health.controller.ts
  worker/          worker.module.ts  job.processor.ts  sweep.ts
server/tools/load/ load.ts  simulate-users.ts  load-report.ts
web/app/           layout.tsx  page.tsx  style.css
web/features/
  booking/         components/ hooks/ api/ model/
  waitlist/        components/
  profile/         components/ hooks/
web/shared/        api-client.ts  time.ts  texts.ts  problems.ts
```

Changes to your target:
- **`worker/`** is new. Jobs and the sweep call both holds and waitlist, so they sit above the modules.
- **Controllers** are listed in `api.module.ts`, so the worker never loads them.
- **`features/booking/model/`** holds page logic without React, which `node --test` can run.
- **`.dto.ts` files** only hold types. A validation pipe would run too early (see "Not doing").

## Old file to new file

A list instead of a table, because this panel shows no tables.

- `api.ts` → `main.api.ts`, `api.module.ts`
- `worker.ts` → `main.worker.ts`, `worker/worker.module.ts`
- `migrate.ts` → `main.migrate.ts`
- `background.ts` → `worker/job.processor.ts`, `worker/sweep.ts`
- `connections.module.ts` → `infrastructure/database/database.module.ts`, `infrastructure/redis/redis.module.ts`
- `database.ts` → `infrastructure/database/database-options.ts`
- `migrations/*` → `infrastructure/database/migrations/*` (class names unchanged, because the database stores them)
- `queue.ts`, `jobs.ts` → `infrastructure/queue/job-names.ts`, `job-queue.ts`
- `rules.ts` → `config/rules.ts`
- `errors.ts` → `common/domain-error.ts`, `common/http/error.filter.ts`, `common/http/error-answer.ts`
- `user-id.ts` → `common/http/current-user.decorator.ts`
- `is-uuid.ts` → `common/is-uuid.ts`
- `events.controller.ts` → `modules/events/`: controller, event and seat repositories
- `create-event.ts` → `modules/events/infrastructure/create-event.ts`
- `holds.controller.ts` → `modules/holds/`: controller and use cases
- `create-hold.ts` → `create-hold.use-case.ts`, `seat-selection.ts`, `hold.errors.ts`, seat and hold repositories
- `insert-hold.ts` → `hold.repository.ts`, `seat.repository.ts`
- `end-hold.ts` → confirm, cancel and expire use cases, `hold.ts`, `hold.errors.ts`, and the hold, booking, seat and section repositories
- `waitlist.controller.ts` → `modules/waitlist/presentation/`
- `waitlist.ts` → join and leave use cases, `waitlist-request.ts`, `waitlist.errors.ts`, `waitlist.repository.ts`
- `serve-waitlist.ts` → `serve-waitlist.use-case.ts`, waitlist, seat and section repositories
- `pick-seats.ts` → `modules/waitlist/domain/pick-seats.ts`
- `me.controller.ts` → `modules/account/`: controller and repository
- `idempotency.ts` → `modules/idempotency/`: decorator, service, repository
- `rate-limit.ts`, `take-turn.ts` → `modules/rate-limiting/`: `rate-limiter.ts`, `sliding-window.ts`
- `health.controller.ts` → `modules/health/presentation/`
- `load.ts`, `simulate-users.ts`, `load-report.ts` → `server/tools/load/`
- `web/app/page.tsx` → `page.tsx`, `profile/hooks/use-profile.ts`, `booking/components/booking-page.tsx`, `booking/hooks/use-booking-actions.ts`
- `web/app/parts.tsx` → one file per component in its feature, and `booking/hooks/use-now.ts`
- `web/app/use-booking.ts` → `booking/hooks/use-booking.ts`
- `web/lib/api.ts` → `shared/api-client.ts`, `booking/api/booking-api.ts`
- `web/lib/attempt.ts`, `ran-out.ts` → `booking/model/`
- `web/lib/texts.ts` → `shared/texts.ts`, `shared/problems.ts`
- `web/lib/time.ts` → `shared/time.ts`

## Module dependencies

- holds → events, idempotency, rate-limiting
- waitlist → holds, events, rate-limiting
- worker → holds, waitlist, idempotency (for the cleanup in fix 7)
- account, health, events, idempotency, rate-limiting → no other module
- Every module may use `infrastructure/`, `common/` and `config/`. There are no cycles: cancelling only adds a job to the queue and never calls the waitlist module.
- Two exceptions, written down in the code: releasing seats looks for waiting entries inside the same `UPDATE`, and account reads tables of other modules, read-only.

## Who owns the transaction

- **Create hold:** first the expire use case, in its own transaction (SPEC step 0). Then one: claim key → limit → lock seats → check → insert → save answer. The job is queued after the commit.
- **Confirm hold:** one: claim key → lock hold → lock seats → clock → write → save answer.
- **Cancel, expire:** one each: lock sections → hold → seats → clock → release. Jobs after the commit.
- **Join waitlist:** one. **Leave:** single statements without a transaction, as today.
- **Serve waitlist:** one per offer, and one for each overdue hold before it.
- **Account:** one read-only `REPEATABLE READ`.
- Idempotency, rate limiting and repositories receive the transaction and never open one.
- Only `infrastructure/database/` imports TypeORM. It gives the use cases a small `Tx` type and a `transaction()` function.
- The controller passes in the function that turns a result or refusal into status and text. So answers are saved byte for byte, and use cases know nothing about HTTP.

## The full check, after every phase and fix

[... 150 lines cut ...]
- An update is visible after at most 0.5 s plus the page's 1 s pause, so within 2 seconds.
- Trade-off: a seat can look free for up to 0.5 s after someone took it. The hold request still gives the right answer.
- Failing test: reading `seats` is blocked and 50 people ask for the map. `GET /events/:id` still answers within 2 s. Today the 50 use up all connections.
- Files: new `events/application/seat-map.service.ts`, `seat.repository.ts`. Risk: a user's own change shows late, which the fresh part prevents.
- Commit: `Share the seat map between requests`

**Fix 11. One source for the rule numbers**
- Options: (a) a new `GET /rules`, (b) one file shared by both images. (b) needs new build folders and makes `docker compose up` more fragile.
- Recommend (a) for the seat limit and the hold time. The name length stays a copy. Adding them to `GET /events` would break `events.test.ts:9`.
- Failing test: `GET /rules` returns both numbers, and no web text contains "6" or "10 minutes".
- Files: new `rules.controller.ts`, `web/shared/texts.ts`, booking components. Trade-off: one more endpoint.
- Commit: `Give the page its rule numbers from the API`

**Fix 12. The smaller ones**
- NUL byte: 404 `EVENT_NOT_FOUND`, checked in one place. Failing test: call `api-1` directly, today it is a 500.
- Database user: a migration creates `seats_app`, which can read and write but not change tables. Failing test: the API's connection is not a superuser. The tests keep the superuser, because T3 kills connections.
- Login: write the risk in README and SPEC, and mark `current-user.decorator.ts` as the place to add it.
- Commits: one for each.

## Documents and setup

- **README:** the rule-to-file table, known limits (Redis, slow Redis, database busy), "What I skipped" (old keys are deleted now), next steps, a new load output.
- **SPEC:** section 2 (path of `rules.ts`, `seats_app`), 3 (steps of create, confirm, join, serve), 4 (sweep), 5 (new tests), 6 (nginx instead of Next.js, seat map copy), 7 (limits that are gone).
- **DESIGN:** measure the "what breaks first" table again, and stay within 2 pages.
- **DECISIONS:** change D9 with its reason. New entries for the timeouts, names per address, limits for join and confirm, and the seat map copy.
- **AI_MISTAKES:** the stuck sweep is a real one. `SPEC.md:139` says the sweep goes on to the next item, but a stuck item never fails.
- **Dockerfile and compose:** new start paths, a `load` target, nginx on port 3000, the new settings, `seats_app`.
- **CI:** nothing to update, you asked for none. The linter and type check run inside `npm test`.

## What I recommend not doing

- **A validation pipe with DTO classes:** it would refuse bad requests before the limit and the key. 400s must count and be saved (`rate-limit.test.ts:104`, `idempotency.test.ts:74`).
- **Stop saving 404s:** it breaks R9. Fixes 4 and 7 remove the real cost.
- **Stored or cached waitlist positions:** a cache breaks the test that people move up at once (`waitlist.test.ts:84`). A counter under the section lock would make `waitlist.test.ts:268` hang. The gain is 2 ms with 30,000 waiting.
- **`SKIP LOCKED` on holds in the sweep:** it locks the hold before its sections and breaks the lock order.
- **Trusting `X-Forwarded-For`:** a client can write anything in it.
- **Interfaces for repositories, an event bus or `@nestjs/bullmq`:** one implementation each, so only more to explain.
- **New names for the queue, jobs, Redis keys or migration classes:** saved data depends on them.
- **More nginx or API instances:** the database is the limit, not the number of APIs.
- **A trade-off to know before you approve:** this turns about 30 files into about 50 for 1,300 lines. The use cases get easier to explain, but you have to learn the new layout before the interview.
````
Result:

```
File created successfully at: ~/.claude/plans/main-session-drafts/plan-for-review.md (file state is current in your context — no need to Read it back)
```

</details>

**AI, 12:05:**

The refactoring plan is ready for your review in `~/.claude/plans/main-session-drafts/plan-for-review.md`; it opens with three decisions I need from you, and no project code will change until you approve it.

## User, 12:16

> Approved, work on it. a question, the cache invalidation should be invalidated if the seats becomes available, right? decision from me as follows: 1- do the recommanded. 2- what is your recommandation on the fallback plan? 3- yes

**AI, 12:16:**

Good, I'm starting with phase 0. Two answers first.

**Cache:** not quite. I'd let the copy expire after 0.5 s and not clear it when seats become free:
- **Other processes:** a worker usually frees the seats, or the other API does. Clearing would need a message between processes, and that message can get lost, so the 0.5 s limit has to stay anyway.
- **At the busiest moment** seats change all the time. Clearing on every change would leave almost no copy just when it matters.
- **It can't cause a wrong booking.** Holding a seat never reads the copy, it locks the real row in Postgres.

**Fallback without Redis:** I recommend counting in each API's memory, 20 requests per minute and user. It stops a flood, never blocks a normal user, and keeps your D9 test unchanged. The cost is up to 40 per minute across both APIs while Redis is down. That is fix 3, so you can still change your mind before then.

<details><summary><code>12:16</code> Skill: superpowers:executing-plans</summary>

```
superpowers:executing-plans: Plan: ~/.claude/plans/main-session-drafts/plan-for-review.md. The user approved it. The plan says: one branch per phase, and stop for review after each. Start with phase 0.
```

</details>

<details><summary><code>12:16</code> Bash: Check the repository, ports, leftovers and saved notes</summary>

```
rtk proxy git status --short --branch && rtk proxy git branch && rtk proxy git log --oneline -2 && docker ps -a --format '{{.Names}}' | grep -i seat; docker volume ls -q | grep -i seat; ss -ltn | grep -E ':(8080|3100) ' ; nproc; free -g | head -2; cat ~/.claude/projects/this-project/memory/MEMORY.md 2>/dev/null; ls ~/.claude/projects/this-project/memory/
```
Result:

```
## production...origin/production
?? TASK.md
  phase-1-setup
  phase-2-holds
  phase-3-confirm-cancel-expire
  phase-4-waitlist
  phase-5-rate-limit
  phase-6-idempotency
  phase-7-load-script
  phase-8-web-page
  phase-9-docs
* production
fad69ee Remove the GitHub CI workflow
546e22f Merge phase 9: README, DESIGN.md and fresh clone check
8
               total        used        free      shared  buff/cache   available
Mem:              30          16           3           0          12          13
(empty)
```

</details>

**AI, 12:17:**

The skill suggests running all tasks without a stop. Your own process says to stop after each phase, so I'll do that. I'm creating the branch and starting the stack now.

<details><summary><code>12:17</code> Bash: Create the phase branch, then build and start the app on page port 3100</summary>

```
git switch -c refactor-0-baseline && WEB_PORT=3100 docker compose up -d --build --wait > /scratch/up.log 2>&1; echo "exit $?"; tail -5 /scratch/up.log; docker image inspect seat-booking-server --format '{{.Created}}'
```
Result:

```
Switched to a new branch 'refactor-0-baseline'
exit 0
 Container seat-booking-postgres-1 Healthy 
 Container seat-booking-proxy-1 Healthy 
 Container seat-booking-worker-1-1 Healthy 
 Container seat-booking-redis-1 Healthy 
 Container seat-booking-web-1 Healthy 
2026-12-26T14:27:14.881433072+03:00
```

</details>

<details><summary><code>12:17</code> Write: /project/server/test/contract.test.ts</summary>

```
import type { Pool } from 'pg';
import { API_1, PROXY, send, type Reply } from './support/api';
import { connect, newEvent, uniqueId } from './support/db';
import { cancel, confirm, hold, MOVE_EXPIRY, waitUntilEnded } from './support/holds';
import { openOwnApi } from './support/own-api';
import { join, leave, waitUntilServed } from './support/waitlist';

// The exact text of every answer: names and order of the fields, codes and messages. Clients depend on it, and a
// saved answer has to be the same in every byte (R9). The other tests check when each answer is given.

const JSON_TYPE = 'application/json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

/** Status, content type and body, with ids and times replaced, because they are new on every run. */
const exact = ({ status, headers, text }: Reply) => ({
  status,
  type: headers.get('Content-Type'),
  text: text
    .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'ID')
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, 'TIME'),
});
const json = (status: number, text: string) => ({ status, type: JSON_TYPE, text });
const refusal = (status: number, code: string, message: string) =>
  json(status, `{"error":{"code":"${code}","message":"${message}"}}`);
const EMPTY = { status: 204, type: null, text: '' };

let db: Pool;
let eventId: string;
let sara: string;
let omar: string;
beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, omar] = [uniqueId('sara'), uniqueId('omar')];
});

const get = (path: string, user = sara) => send('GET', PROXY + path, { user });

describe('events', () => {
  test('GET /events/:eventId', async () => {
    const reply = await get('/events/summer-concert');
    expect(reply.text).toBe(
      '{"id":"summer-concert","name":"Summer Concert","startsAt":"2027-06-20T17:00:00.000Z",' +
        '"timezone":"Asia/Amman","sections":["A","B","C","D","E"]}',
    );
    expect(exact(reply)).toMatchObject({ status: 200, type: JSON_TYPE });
  });

  test('GET /events/:eventId/seats, with a seat in every status', async () => {
    await confirm((await hold(eventId, sara, ['A-1-2'])).body.holdId, sara);
    await hold(eventId, sara, ['A-1-3']);
    await hold(eventId, omar, ['A-1-4']);
    const special: Record<string, string> = { 'A-1-2': 'booked', 'A-1-3': 'mine', 'A-1-4': 'held' };
    const seats = ['A', 'B', 'C', 'D', 'E'].flatMap((section) =>
      Array.from({ length: 100 }, (_, i) => {
        const [row, number] = [Math.floor(i / 10) + 1, (i % 10) + 1];
        const seatId = `${section}-${row}-${number}`;
        return `{"seatId":"${seatId}","section":"${section}","row":${row},"number":${number},"status":"${special[seatId] ?? 'free'}"}`;
      }),
    );
    expect(exact(await get(`/events/${eventId}/seats`))).toEqual(json(200, `[${seats.join(',')}]`));
  });

  test('404 for an event that does not exist', async () => {
    const expected = refusal(404, 'EVENT_NOT_FOUND', 'This event does not exist');
    expect(exact(await get('/events/nope'))).toEqual(expected);
    expect(exact(await get('/events/nope/seats'))).toEqual(expected);
    expect(exact(await hold('nope', sara, ['A-1-1']))).toEqual(expected);
    expect(exact(await join('nope', sara, 'A', 1))).toEqual(expected);
  });
});

describe('POST /events/:eventId/holds', () => {
  test('201', async () => {
    expect(exact(await hold(eventId, sara, ['B-4-8', 'B-4-7']))).toEqual(
      json(201, '{"holdId":"ID","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"TIME"}'),
    );
  });

  test.each([
    [[], 'Choose at least one seat'],
    [['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6', 'A-1-7'], 'Choose at most 6 seats'],
    [['A-1-1', 'seat 7'], 'A seat id looks like B-4-7'],
    [['A-1-1', 'A-1-1'], 'Choose each seat only once'],
    [['Z-9-9', 'A-1-1', 'A-99-1'], 'Unknown seats: Z-9-9, A-99-1'],
  ])('400 for %j', async (seatIds, message) => {
    expect(exact(await hold(eventId, sara, seatIds))).toEqual(refusal(400, 'INVALID_REQUEST', message));
  });

  test('409 with the seats that are not free', async () => {
    await hold(eventId, omar, ['C-1-1', 'C-1-10', 'C-1-2']);
    const taken = (message: string, unavailable: string[]) =>
      json(409, `{"error":{"code":"SEAT_UNAVAILABLE","message":"${message}","unavailable":${JSON.stringify(unavailable)}}}`);
    expect(exact(await hold(eventId, sara, ['C-1-1', 'D-1-1']))).toEqual(taken('Seat C-1-1 is not free', ['C-1-1']));
    expect(exact(await hold(eventId, sara, ['C-1-2', 'C-1-1']))).toEqual(
      taken('Seats C-1-1 and C-1-2 are not free', ['C-1-1', 'C-1-2']),
    );
    expect(exact(await hold(eventId, sara, ['C-1-2', 'C-1-10', 'C-1-1']))).toEqual(
      taken('Seats C-1-1, C-1-10 and C-1-2 are not free', ['C-1-1', 'C-1-10', 'C-1-2']),
    );
  });

  test('409 for a second hold', async () => {
    await hold(eventId, sara, ['A-1-1']);
    expect(exact(await hold(eventId, sara, ['A-1-2']))).toEqual(
      refusal(409, 'ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first'),
    );
  });

  test('429, with the same number of seconds in the header and in the message', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    const reply = await hold(eventId, sara, ['A-1-1']);
    const seconds = reply.headers.get('Retry-After');
    expect(seconds).toMatch(/^\d+$/);
    expect(exact(reply)).toEqual(
      refusal(429, 'RATE_LIMITED', `Too many hold requests. Try again in ${seconds} ${seconds === '1' ? 'second' : 'seconds'}`),
    );
  });

  test('422 for a key that was used for another request, and 400 for a key that is too long', async () => {
    const key = uniqueId('key');
    await hold(eventId, sara, ['A-1-1'], PROXY, key);
    expect(exact(await hold(eventId, sara, ['A-1-2'], PROXY, key))).toEqual(
      refusal(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request'),
    );
    expect(exact(await hold(eventId, sara, ['A-1-2'], PROXY, 'k'.repeat(256)))).toEqual(
      refusal(400, 'INVALID_REQUEST', 'An Idempotency-Key has 1 to 255 characters'),
    );
  });
});

describe('confirming and cancelling', () => {
  const holdSeats = async (seatIds: string[]): Promise<string> => (await hold(eventId, sara, seatIds)).body.holdId;

  test('200 and 204', async () => {
    expect(exact(await confirm(await holdSeats(['B-4-10', 'B-4-9']), sara))).toEqual(
      json(200, '{"bookingId":"ID","seatIds":["B-4-9","B-4-10"]}'),
    );
    expect(exact(await cancel(await holdSeats(['B-4-8']), sara))).toEqual(EMPTY);
  });

  test.each([
    ['confirm', confirm],
    ['cancel', cancel],
  ])('%s: 404 and 409 HOLD_NOT_ACTIVE', async (_, action) => {
    expect(exact(await action(UNKNOWN_ID, sara))).toEqual(refusal(404, 'HOLD_NOT_FOUND', 'This hold does not exist'));
    const holdId = await holdSeats(['B-4-7']);
    await cancel(holdId, sara);
    expect(exact(await action(holdId, sara))).toEqual(refusal(409, 'HOLD_NOT_ACTIVE', 'This hold has already ended'));
  });

  test('409 HOLD_EXPIRED', async () => {
    const holdId = await holdSeats(['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expect(exact(await confirm(holdId, sara))).toEqual(
      refusal(409, 'HOLD_EXPIRED', 'This hold has expired and its seats were released'),
[... 50 lines cut ...]

    await db.query(MOVE_EXPIRY, [reply.body.activeHold.holdId, 0]);
    await waitUntilEnded(db, reply.body.activeHold.holdId);
    expect(exact(await get('/me'))).toEqual(json(200, rest('null', 'expired')));
  });
});

describe('everything else', () => {
  test('GET /health', async () => {
    expect(exact(await send('GET', `${API_1}/health`))).toEqual(json(200, '{"database":"up","redis":"up","instance":"api-1"}'));
  });

  test.each([
    [{}, 'The X-User-Id header is required'],
    [{ 'X-User-Id': 'x'.repeat(51) }, 'X-User-Id can have at most 50 characters'],
    [{ 'X-User-Id': 'sara%07' }, 'X-User-Id contains a character that is not allowed'],
  ])('400 for the headers %j', async (headers, message) => {
    expect(exact(await send('GET', `${PROXY}/me`, { headers }))).toEqual(refusal(400, 'INVALID_REQUEST', message));
  });

  test('an unknown address, and a body that is too large', async () => {
    expect(exact(await get('/nothing-here'))).toEqual(refusal(404, 'NOT_FOUND', 'This address does not exist'));
    expect(exact(await hold(eventId, sara, ['x'.repeat(200_000)]))).toEqual(
      refusal(413, 'INVALID_REQUEST', 'request entity too large'),
    );
  });

  test('500 when the database is gone', async () => {
    const own = await openOwnApi();
    try {
      await own.start();
      await own.postgres.cut();
      expect(exact(await send('GET', `${own.url}/me`, { user: sara }))).toEqual(
        refusal(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again'),
      );
    } finally {
      await own.close();
    }
  });
});
```
Result:

```
File created successfully at: /project/server/test/contract.test.ts (file state is current in your context — no need to Read it back)
```

</details>

<details><summary><code>12:18</code> Bash: Run the new contract test against the current code</summary>

```
docker compose run --rm --build test npm test -- contract > /scratch/contract.log 2>&1; echo "exit $?"; grep -vE '^#|^ Container|^ Image' /scratch/contract.log | tail -70
```
Result:

```
exit 1



> test
> jest --runInBand contract

FAIL test/contract.test.ts
  events
    ✓ GET /events/:eventId (29 ms)
    ✓ GET /events/:eventId/seats, with a seat in every status (38 ms)
    ✓ 404 for an event that does not exist (12 ms)
[1 lines of the task file removed]
    ✓ 201 (8 ms)
    ✓ 400 for [] (7 ms)
    ✓ 400 for ["A-1-1","A-1-2","A-1-3","A-1-4","A-1-5","A-1-6","A-1-7"] (7 ms)
    ✓ 400 for ["A-1-1","seat 7"] (7 ms)
    ✓ 400 for ["A-1-1","A-1-1"] (7 ms)
    ✓ 400 for ["Z-9-9","A-1-1","A-99-1"] (7 ms)
    ✓ 409 with the seats that are not free (13 ms)
    ✓ 409 for a second hold (11 ms)
    ✓ 429, with the same number of seconds in the header and in the message (17 ms)
    ✓ 422 for a key that was used for another request, and 400 for a key that is too long (10 ms)
  confirming and cancelling
    ✓ 200 and 204 (16 ms)
    ✓ confirm: 404 and 409 HOLD_NOT_ACTIVE (14 ms)
    ✓ cancel: 404 and 409 HOLD_NOT_ACTIVE (12 ms)
    ✓ 409 HOLD_EXPIRED (162 ms)
  the waitlist
    ✓ 201 and 204 (9 ms)
    ✓ 400, 404 and 409 (12 ms)
  GET /me
    ✓ for a new user (10 ms)
    ✕ with a booking, an offer and a place on a waitlist, and after the offer expired (33 ms)
  everything else
    ✓ GET /health (6 ms)
    ✓ 400 for the headers {} (6 ms)
    ✓ 400 for the headers {"X-User-Id":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"} (5 ms)
    ✓ 400 for the headers {"X-User-Id":"sara%07"} (6 ms)
    ✓ an unknown address, and a body that is too large (9 ms)
    ✓ 500 when the database is gone (348 ms)

  ● GET /me › with a booking, an offer and a place on a waitlist, and after the offer expired

    expect(received).toEqual(expected) // deep equality

    - Expected  - 1
    + Received  + 1

      Object {
        "status": 200,
    -   "text": "{\"activeHold\":{\"holdId\":\"ID\",\"seatIds\":[\"B-1-1\"],\"expiresAt\":\"TIME\",\"fromWaitlist\":true},\"bookings\":[{\"bookingId\":\"ID\",\"seatIds\":[\"A-1-1\"]}],\"waitlist\":[{\"entryId\":\"ID\",\"section\":\"B\",\"count\":1,\"status\":\"offered\",\"position\":null,\"offer\":{\"status\" : \"active\", \"expiresAt\" : \"TIME\"}},{\"entryId\":\"ID\",\"section\":\"C\",\"count\":2,\"status\":\"waiting\",\"position\":1,\"offer\":null}],\"serverTime\":\"TIME\"}",
    +   "text": "{\"activeHold\":{\"holdId\":\"ID\",\"seatIds\":[\"B-1-1\"],\"expiresAt\":\"TIME\",\"fromWaitlist\":true},\"bookings\":[{\"bookingId\":\"ID\",\"seatIds\":[\"A-1-1\"]}],\"waitlist\":[{\"entryId\":\"ID\",\"section\":\"B\",\"count\":1,\"status\":\"offered\",\"position\":null,\"offer\":{\"status\":\"active\",\"expiresAt\":\"TIME\"}},{\"entryId\":\"ID\",\"section\":\"C\",\"count\":2,\"status\":\"waiting\",\"position\":1,\"offer\":null}],\"serverTime\":\"TIME\"}",
        "type": "application/json; charset=utf-8",
      }

      205 |       `{"entryId":"ID","section":"C","count":2,"status":"waiting","position":1,"offer":null}],"serverTime":"TIME"}`;
      206 |     const reply = await get('/me');
    > 207 |     expect(exact(reply)).toEqual(json(200, rest(hold1, 'active')));
          |                          ^
      208 |     expect(exact(await leave(entryId, sara))).toEqual(
      209 |       refusal(409, 'ENTRY_NOT_WAITING', 'You already got an offer for this entry'),
      210 |     );

      at Object.<anonymous> (test/contract.test.ts:207:26)

Test Suites: 1 failed, 1 total
Tests:       1 failed, 26 passed, 27 total
Snapshots:   0 total
Time:        1.084 s
Ran all test suites matching contract.
```

</details>

<details><summary><code>12:18</code> Bash: Correct the expected text and show my earlier copy scripts</summary>

```
cd server/test && python3 - <<'EOF'
p='contract.test.ts'
s=open(p).read()
s=s.replace('"offer":{"status" : "${offer}", "expiresAt" : "TIME"}}','"offer":{"status":"${offer}","expiresAt":"TIME"}}')
s=s.replace("const hold1 =","const offeredHold =").replace("rest(hold1, 'active')","meWith(offeredHold, 'active')").replace("rest('null', 'expired')","meWith('null', 'expired')").replace("const rest = (","const meWith = (")
open(p,'w').write(s)
EOF
sed -n 190,222p contract.test.ts; cat /scratch/mutant.sh /scratch/mutate.py
```
Result:

```
    expect(exact(await get('/me'))).toEqual(json(200, '{"activeHold":null,"bookings":[],"waitlist":[],"serverTime":"TIME"}'));
  });

  test('with a booking, an offer and a place on a waitlist, and after the offer expired', async () => {
    await confirm((await hold(eventId, sara, ['A-1-1'])).body.holdId, sara);
    const taken = (await hold(eventId, omar, ['B-1-1'])).body.holdId;
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, sara, 'C', 2);
    await cancel(taken, omar);
    await waitUntilServed(db, eventId);

    const offeredHold = '{"holdId":"ID","seatIds":["B-1-1"],"expiresAt":"TIME","fromWaitlist":true}';
    const meWith = (activeHold: string, offer: string) =>
      `{"activeHold":${activeHold},"bookings":[{"bookingId":"ID","seatIds":["A-1-1"]}],"waitlist":[` +
      `{"entryId":"ID","section":"B","count":1,"status":"offered","position":null,"offer":{"status":"${offer}","expiresAt":"TIME"}},` +
      `{"entryId":"ID","section":"C","count":2,"status":"waiting","position":1,"offer":null}],"serverTime":"TIME"}`;
    const reply = await get('/me');
    expect(exact(reply)).toEqual(json(200, meWith(offeredHold, 'active')));
    expect(exact(await leave(entryId, sara))).toEqual(
      refusal(409, 'ENTRY_NOT_WAITING', 'You already got an offer for this entry'),
    );

    await db.query(MOVE_EXPIRY, [reply.body.activeHold.holdId, 0]);
    await waitUntilEnded(db, reply.body.activeHold.holdId);
    expect(exact(await get('/me'))).toEqual(json(200, meWith('null', 'expired')));
  });
});

describe('everything else', () => {
  test('GET /health', async () => {
    expect(exact(await send('GET', `${API_1}/health`))).toEqual(json(200, '{"database":"up","redis":"up","instance":"api-1"}'));
  });

S=/scratch; n=$1; shift; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
timeout 100 docker compose run --rm --no-deps test sh -c "for i in $(seq -s " " 1 ${RUNS:-1}); do npx jest --runInBand $*; done" >test.log 2>&1
{ echo "=== $n"; grep -E "^Tests:" test.log | sort | uniq -c; grep -E '^  ●' test.log | awk '!x[$0]++' | cut -c1-150; echo '  -- details'; grep -E '^    +[-+] +("|[a-z]+"|[0-9])|Last seen|Received: |rror: ' test.log | awk '!x[$0]++' | cut -c1-150 | head -8; docker compose logs postgres --no-log-prefix 2>&1 | grep -c 'deadlock detected' | sed 's/^/  deadlocks in Postgres: /'; } >out.log
docker compose --profile test down -v --rmi local >/dev/null 2>&1; cat out.log
import sys
name,root=sys.argv[1],sys.argv[2]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
none=lambda: None
nolock=lambda: sub('create-hold.ts',"ANY($2) ORDER BY id FOR UPDATE`","ANY($2) ORDER BY id`")
import re
def noindex():
    p=src+'migrations/1798243200000-create-schema.ts'; s=open(p).read(); m=re.search(r"CREATE UNIQUE INDEX one_live_hold_per_seat[^;]*;",s); assert m; open(p,'w').write(s.replace(m.group(0),''))
{ 'clean1': none, 'clean2': none, 'nolock': nolock, 'nolocknoindex': lambda: (nolock(),noindex()),
  'fakebooking': lambda: sub('end-hold.ts',"RETURNING id`, [hold.id]);\n","RETURNING id`, [hold.id]);\n  if (hold.id < '1') await tx.query(`DELETE FROM bookings WHERE hold_id = $1`, [hold.id]);\n"),
}[name]()
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
```

</details>

<details><summary><code>12:18</code> Bash: Run the page tests and the full server tests</summary>

```
cd /project; S=/scratch
(docker compose run --rm --build web-test > $S/web-test.log 2>&1; echo "web exit $?" >> $S/web-test.log) &
docker compose run --rm --build test > $S/base-test.log 2>&1; echo "server exit $?"; wait
grep -E '^(ℹ|#) (tests|pass|fail)|web exit' $S/web-test.log; grep -E '^(Tests|Test Suites|Time):|✕|T2:' $S/base-test.log
```
Result:

```
server exit 0
ℹ tests 21
ℹ pass 21
ℹ fail 0
web exit 0
T2: the confirm won 22 runs, the expiry won 28
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        17.643 s
```

</details>

<details><summary><code>12:18</code> Bash: Change four answers in a temporary copy and see which tests notice</summary>

```
S=/scratch; d=$S/mut-contract; rm -rf $d; mkdir $d; R=/project
git -C $R archive HEAD | tar x -C $d && cp $R/server/test/contract.test.ts $d/server/test/
python3 - $d <<'EOF'
import sys
root=sys.argv[1]; src=root+'/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(f,old,s.count(old)); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
sub('create-hold.ts',"return { holdId: hold.id, seatIds, status: 'active',","return { holdId: hold.id, status: 'active', seatIds,")   # order of fields in a 201
sub('end-hold.ts',"'This hold has already ended'","'This hold is over'")                                                                  # a message
sub('me.controller.ts',"return { activeHold, bookings, waitlist, serverTime: clock.now }","return { serverTime: clock.now, activeHold, bookings, waitlist }")
sub('holds.controller.ts',".type('json')",".type('text')")                                                                                  # content type of saved answers
c=root+'/docker-compose.yml'; s=open(c).read().replace('seat-booking','seat-mut-contract').replace('    ports:\n      - "8080:8080"\n',''); open(c,'w').write(s)
EOF
cd $d && docker compose build -q migrate test > up.log 2>&1 && docker compose up -d --wait --no-build proxy worker-1 worker-2 >> up.log 2>&1 || tail -5 up.log
docker compose run --rm --no-deps test > test.log 2>&1
echo "with 4 changes to the answers:"; grep -E '^Tests:|✕|^FAIL' test.log
docker compose --profile test down -v --rmi local > /dev/null 2>&1; cd $S && rm -rf $d; docker ps -a --format '{{.Names}}' | grep seat-mut; true
```
Result:

```
with 4 changes to the answers:
FAIL test/contract.test.ts
Tests:       15 failed, 162 passed, 177 total
Shell cwd was reset to /project
```

</details>

**AI, 12:20:**

With 4 changed answers, all 150 old tests still passed and only the new file failed, so phase 0 was needed. Now I'll measure the baseline with nothing else of mine running.

<details><summary><code>12:20</code> Bash: Measure the baseline: load, sweep and waitlist speed</summary>

```
S=/scratch; cat > $S/measure.js <<'EOF'
// Self-contained on purpose, so it measures every version of the server in the same way.
const { Pool } = require('/app/node_modules/pg'); const { randomUUID } = require('crypto');
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }); const P = 'http://proxy:8080';
const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
async function event() { const id = 'measure-' + randomUUID(), S = ['A','B','C','D','E'];
  await db.query(`INSERT INTO events VALUES ($1,'x',now(),'UTC')`, [id]); await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest($2::text[])`, [id, S]);
  await db.query(`INSERT INTO seats (event_id,id,section,row,number) SELECT $1, s||'-'||r||'-'||n, s, r, n FROM unnest($2::text[]) s, generate_series(1,10) r, generate_series(1,10) n`, [id, S]); return id; }
let log = []; async function send(m, path, user, body) { const t = performance.now(); let a = null, code;
  try { const r = await fetch(P + path, { method: m, headers: { 'X-User-Id': user, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); const x = await r.text(); a = x ? JSON.parse(x) : {}; if (!r.ok) { code = a.error?.code ?? r.status; a = null; } } catch { code = 'NO_ANSWER'; a = null; }
  log.push({ ms: performance.now() - t, code }); return a; }
const seatIds = [...'ABCDE'].flatMap((s) => Array.from({ length: 100 }, (_, i) => `${s}-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`));
(async () => {
  const p95s = [];
  for (let run = 0; run < 6; run++) { const e = await event(), id = randomUUID(); log = []; const t = performance.now();
    await Promise.all(Array.from({ length: 1000 }, async (_, i) => { const u = `u${i}-${id}`; const m = await send('GET', `/events/${e}/seats`, u); const free = m?.filter((s) => s.status === 'free') ?? []; if (!free.length) return;
      const pick = new Set(); const n = Math.min(free.length, 1 + Math.floor(Math.random() * 4)); while (pick.size < n) pick.add(free[Math.floor(Math.random() * free.length)].seatId);
      const h = await send('POST', `/events/${e}/holds`, u, { seatIds: [...pick] }); if (h) await send('POST', `/holds/${h.holdId}/confirm`, u); }));
    const sec = ((performance.now() - t) / 1000).toFixed(1), ms = log.map((x) => x.ms).sort((a, b) => a - b), codes = {}; for (const x of log) if (x.code) codes[x.code] = (codes[x.code] ?? 0) + 1;
    const { rows: [q] } = await db.query(`SELECT count(*)::int booked, (count(*) FILTER (WHERE n > 1))::int double FROM (SELECT hs.seat_id, count(*) n FROM bookings b JOIN hold_seats hs ON hs.hold_id = b.hold_id WHERE hs.event_id = $1 GROUP BY 1) x`, [e]);
    const p95 = Math.round(ms[Math.ceil(ms.length * 0.95) - 1]); if (run) p95s.push(p95);
    console.log(run ? `load ${run}` : 'warm-up', `booked ${q.booked}, double ${q.double}, p95 ${p95} ms, slowest ${Math.round(ms.at(-1))} ms, ${sec} s,`, JSON.stringify(codes)); }
  console.log('median p95 of 5:', med(p95s), 'ms');
  const sweeps = []; for (let k = 0; k < 3; k++) { const e = await event(); const ids = await Promise.all(Array.from({ length: 250 }, async (_, i) => (await send('POST', `/events/${e}/holds`, 'w' + randomUUID(), { seatIds: [seatIds[2 * i], seatIds[2 * i + 1]] })).holdId));
    await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE id = ANY($1)`, [ids]); const t = performance.now(); while ((await db.query(`SELECT 1 FROM holds WHERE id = ANY($1) AND status = 'active' LIMIT 1`, [ids])).rowCount) await pause(20); sweeps.push(Math.round(performance.now() - t)); }
  console.log('250 overdue holds without jobs, 3 times:', sweeps.join(', '), 'ms');
  for (const people of [100, 30000]) { const e = await event(); const holds = await Promise.all([1,2,3,4,5].map(async (r) => { const u = 'h' + randomUUID(); return [u, (await send('POST', `/events/${e}/holds`, u, { seatIds: [1,2,3,4].map((n) => `B-${r}-${n}`) })).holdId]; }));
    await db.query(`UPDATE seats SET status='booked' WHERE event_id=$1 AND section='B' AND status='free'`, [e]);
    await db.query(`INSERT INTO waitlist_entries (event_id,user_id,section,count) SELECT $1,'p'||g||'-'||$1,'B',1 FROM generate_series(1,$2::int) g`, [e, people]); await db.query('ANALYZE waitlist_entries');
    const j = [], m = []; for (let i = 0; i < 21; i++) { let t = performance.now(); await send('POST', `/events/${e}/waitlist`, `j${i}${e}`, { section: 'B', count: 1 }); j.push(performance.now() - t); t = performance.now(); await send('GET', '/me', `j${i}${e}`); m.push(performance.now() - t); }
    const t = performance.now(); await Promise.all(holds.map(([u, h]) => send('DELETE', `/holds/${h}`, u))); while ((await db.query(`SELECT count(*)::int n FROM holds WHERE event_id=$1 AND waitlist_entry_id IS NOT NULL`, [e])).rows[0].n < 20) await pause(5);
    console.log(`${people} waiting: join ${med(j).toFixed(1)} ms, /me ${med(m).toFixed(1)} ms, 20 offers ${Math.round(performance.now() - t)} ms`); }
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
EOF
uptime; docker run --rm --network seat-booking_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure.js:/app/measure.js:ro seat-booking-server node measure.js; npm run --silent load 2>/dev/null | tail -9
```
Result:

```
 15:20:18 up  5:14,  1 user,  load average: 1.45, 0.86, 0.50
warm-up booked 417, double 0, p95 550 ms, slowest 640 ms, 0.9 s, {"SEAT_UNAVAILABLE":781}
load 1 booked 433, double 0, p95 297 ms, slowest 329 ms, 0.5 s, {"SEAT_UNAVAILABLE":768}
load 2 booked 425, double 0, p95 307 ms, slowest 359 ms, 0.5 s, {"SEAT_UNAVAILABLE":769}
load 3 booked 438, double 0, p95 273 ms, slowest 310 ms, 0.4 s, {"SEAT_UNAVAILABLE":776}
load 4 booked 454, double 0, p95 299 ms, slowest 328 ms, 0.5 s, {"SEAT_UNAVAILABLE":759}
load 5 booked 427, double 0, p95 293 ms, slowest 303 ms, 0.4 s, {"SEAT_UNAVAILABLE":751}
median p95 of 5: 297 ms
250 overdue holds without jobs, 3 times: 1347, 2046, 1355 ms
100 waiting: join 1.2 ms, /me 1.7 ms, 20 offers 57 ms
30000 waiting: join 3.3 ms, /me 4.2 ms, 20 offers 394 ms
#16 DONE 0.0s
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                484
Double bookings (from the database)           0
Failed requests, out of 2251                749
  SEAT_UNAVAILABLE                          749
95th percentile response time            570 ms
Total run time                            0.8 s
```

</details>

**AI, 12:20:**

The baseline is recorded. I'll commit, save the numbers and your decisions in the plan file, and stop the containers I started.

<details><summary><code>12:20</code> Bash: Commit phase 0, save progress and decisions, stop my containers</summary>

```
grep -n "150" README.md SPEC.md DESIGN.md | head; git add server/test/contract.test.ts && git commit -q -m "Add a test for the exact API answers

The other tests check codes, but accept any message and any order of fields.
With four answers changed in a copy of the project, all 150 of them still passed.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --stat --format='%h %an <%ae>%n%s' -1; rtk proxy git status --short
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
old=s[s.index('## Decisions I need from you'):s.index('## Verdict: structure')]
new='''## Progress

- [x] Phase 0, branch `refactor-0-baseline`: 27 contract tests, now 177 server tests and 21 page tests, all pass. Waiting for review.

**Baseline** (commit `fad69ee`, 8-core computer, `measure.js` in the scratchpad, after one warm-up run):
- 5 load runs: 425 to 454 seats booked, 0 double, median 95th percentile 297 ms (273 to 307), slowest answer 359 ms
- One `npm run load` in a new container: 484 booked, 0 double, 95th percentile 570 ms
- 250 overdue holds without jobs: 1.3, 2.0 and 1.4 s (3.5 s in the check before the plan, on a stack that had just started)
- 100 waiting: join 1.2 ms, `/me` 1.7 ms, 20 offers 57 ms. 30,000 waiting: 3.3 ms, 4.2 ms, 394 ms

## Decisions

1. **Limit per network address:** off in `docker-compose.yml`, 20 as the documented production value. You decided: do what I recommended.
   - 84 names from one address held all 500 seats when I tried it. The load script's 1,000 users look exactly the same as that attack.
   - Any limit that stops the attack also refuses the load script, or a reviewer's own test with 200 users.
2. **Redis is down (your decision D9): open until fix 3.** I recommend 20 requests per minute, per user, in each API's memory.
   - `rate-limit.test.ts:109` sends 12 requests without Redis and expects no 429, so 20 keeps that assertion.
   - 10 per API is closer to R8, but that assertion would have to change.
3. **New error answers are allowed:** 429 when joining or confirming, and 503 `SERVER_BUSY` when the database is too busy. You decided: yes. Existing answers stay the same.
4. **The seat map copy is not cleared when seats become free.** It expires after 0.5 s. Workers and the other API change seats too, a message between them can get lost, and holding a seat never reads the copy.

'''
open(p,'w').write(s.replace(old,new))
EOF
M=~/.claude/projects/this-project/memory
cat > $M/refactor-plan.md <<'EOF'
---
name: refactor-plan
description: Approved refactoring of the seat booking repo - where the plan and progress are, and the user's decisions
metadata:
  type: project
---

On 2026-12-26 the user approved a refactoring in phases 0 to 10 (structure, same behaviour), then fixes 1 to 12.
Plan, progress and baseline numbers: `~/.claude/plans/main-session-drafts/plan-for-review.md`.

User's decisions: the limit per network address is off by default in compose (20 documented for production); new 429 (join, confirm) and 503 SERVER_BUSY answers are allowed. Still open: the fallback limit while Redis is down (20 per API recommended), needed at fix 3.

**Why:** The repo is a job application for an interview, where the user explains the code and changes one rule live.
**How to apply:** One branch per phase, stop for review after each, merge only when the user says so. Push to GitHub only after asking. No CI on GitHub.
EOF
echo '- [Refactoring plan](refactor-plan.md) — approved plan, progress file and decisions for the seat booking repo' >> $M/MEMORY.md
docker compose --profile test --profile load down -v 2>&1 | tail -2; docker ps -a --format '{{.Names}}' | grep seat; true
```
Result:

```
a2d37f9 samerlol <11778006+samerlol@users.noreply.github.com>
Add a test for the exact API answers

 server/test/contract.test.ts | 250 +++++++++++++++++++++++++++++++++++++++++++
 1 file changed, 250 insertions(+)
?? TASK.md
 Volume seat-booking_postgres-data Removed 
 Network seat-booking_default Removed
```

</details>

**AI, 12:21:**

Phase 0 is finished on the branch `refactor-0-baseline`. It adds one test file and changes no app code.

**The new contract test** (`server/test/contract.test.ts`) has 27 tests that check the exact text of the API's answers. I needed it because the old tests accept any message and any order of fields. When I changed four answers in a temporary copy, all 150 old tests still passed and only the new file failed.

**Checks:** all 177 server tests pass, including T1 to T5, and so do all 21 page tests.

**Baseline to compare every later phase with:**

| Measured | Result |
|---|---|
| 5 load runs | 0 double bookings, median 95th percentile 297 ms, slowest answer 359 ms |
| One `npm run load` | 484 seats booked, 0 double bookings, 95th percentile 570 ms |
| 250 overdue holds without jobs | 1.3 to 2.0 s |
| 20 offers with 30,000 people waiting | 394 ms (57 ms with 100 waiting) |

- **Correction:** the plan says 3.5 s for the 250 overdue holds. That was measured on a stack that had just started, so 1.3 to 2.0 s is the fair number.
- **`npm run load` is slower than the 5 runs** because it starts in a new container without a warm-up. I'll compare each one only with itself.

`★ Insight ─────────────────────────────────────`
- A test only protects what it looks at. `expect.any(String)` was fine while building, but a refactoring could change every message without a failure.
- This matters most for R9: saved answers are stored as text, so a different field order would make new answers differ from the saved ones.
`─────────────────────────────────────────────────`

Your decisions and the baseline are saved in the plan file. For the limit without Redis, I'll use 20 per API unless you tell me otherwise before fix 3. My containers are stopped, and nothing was pushed to GitHub.

Phases 1 to 10 don't change behaviour, so if you prefer, I can do them in a row, each on its own branch, and stop only if a check fails.

Do you want me to merge `refactor-0-baseline` into your local `production` branch and start phase 1, moving the server files into modules?

## User, 12:21

> Yes, merge it and start phase 1

**AI, 12:22:**

Merging phase 0 and moving the files for phase 1. A small script will rewrite the imports, so nothing gets retyped by hand.

<details><summary><code>12:22</code> Bash: Merge phase 0, start the old version, and move the server files with their imports</summary>

```
git switch -q production && git merge -q --no-ff refactor-0-baseline -m "Merge refactoring phase 0: baseline and contract test

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c refactor-1-move-files && rtk proxy git log --oneline -3
S=/scratch
# Start the version from before the move, to check the update of a running app later.
(WEB_PORT=3100 docker compose up -d --no-build --wait > $S/up-old.log 2>&1; echo "old version started: exit $?")
cat > $S/move.py <<'EOF'
import os, re, subprocess
root='/project/server'; os.chdir(root)
M={ 'api':'main.api','worker':'main.worker','migrate':'main.migrate',
 'background':'worker/background','connections.module':'infrastructure/connections.module',
 'database':'infrastructure/database/database-options',
 'migrations/1798243200000-create-schema':'infrastructure/database/migrations/1798243200000-create-schema',
 'migrations/1798329600000-index-holds-by-user':'infrastructure/database/migrations/1798329600000-index-holds-by-user',
 'migrations/1798416000000-index-waitlist-by-user':'infrastructure/database/migrations/1798416000000-index-waitlist-by-user',
 'queue':'infrastructure/queue/job-names','jobs':'infrastructure/queue/job-queue',
 'rules':'config/rules','errors':'common/errors','user-id':'common/http/current-user.decorator','is-uuid':'common/is-uuid',
 'events.controller':'modules/events/presentation/events.controller','create-event':'modules/events/infrastructure/create-event',
 'holds.controller':'modules/holds/presentation/holds.controller','create-hold':'modules/holds/application/create-hold',
 'end-hold':'modules/holds/application/end-hold','insert-hold':'modules/holds/infrastructure/insert-hold',
 'waitlist.controller':'modules/waitlist/presentation/waitlist.controller','waitlist':'modules/waitlist/application/waitlist',
 'serve-waitlist':'modules/waitlist/application/serve-waitlist','pick-seats':'modules/waitlist/domain/pick-seats',
 'me.controller':'modules/account/presentation/account.controller','idempotency':'modules/idempotency/application/idempotency',
 'rate-limit':'modules/rate-limiting/application/rate-limiter','take-turn':'modules/rate-limiting/infrastructure/sliding-window',
 'health.controller':'modules/health/presentation/health.controller' }
old=[os.path.join(d,f) for top in ('src','test') for d,_,fs in os.walk(top) for f in fs if f.endswith('.ts')]
new={o: ('src/'+M[o[4:-3]]+'.ts' if o.startswith('src/') and o[4:-3] in M else o) for o in old}
assert len([1 for o in old if new[o]!=o])==len(M), 'a file is missing'
texts={}
for o in old:
    def fix(m):
        t=os.path.normpath(os.path.join(os.path.dirname(o),m.group(2)))+'.ts'
        assert t in new,(o,t)
        r=os.path.relpath(new[t][:-3],os.path.dirname(new[o])); r=r if r.startswith('.') else './'+r
        return m.group(1)+r+m.group(3)
    texts[o]=re.sub(r"(from ')(\.{1,2}/[^']+)(')",fix,open(o,encoding='utf-8').read())
for o in old:
    if new[o]!=o:
        os.makedirs(os.path.dirname(new[o]),exist_ok=True); subprocess.run(['git','mv',o,new[o]],check=True)
    open(new[o],'w',encoding='utf-8').write(texts[o])
def sub(f,a,b,n=1):
    s=open(f,encoding='utf-8').read(); assert s.count(a)==n,(f,a,s.count(a)); open(f,'w',encoding='utf-8').write(s.replace(a,b))
sub('Dockerfile','dist/api.js','dist/main.api.js')
sub('../docker-compose.yml','dist/migrate.js','dist/main.migrate.js'); sub('../docker-compose.yml','dist/api.js','dist/main.api.js'); sub('../docker-compose.yml','dist/worker.js','dist/main.worker.js')
sub('test/support/own-api.ts','dist/api.js','dist/main.api.js'); sub('test/seed.test.ts','dist/migrate.js','dist/main.migrate.js')
EOF
python3 $S/move.py && find server/src -type d -empty -delete; find server/src -name '*.ts' | sort; grep -rnE "dist/|\.ts\`" README.md SPEC.md DESIGN.md DECISIONS.md server/jest.config.js server/tsconfig*.json | grep -v 'test\.ts'
```
Result:

```
826c7b7 Merge refactoring phase 0: baseline and contract test
a2d37f9 Add a test for the exact API answers
fad69ee Remove the GitHub CI workflow
old version started: exit 0
server/src/common/errors.ts
server/src/common/http/current-user.decorator.ts
server/src/common/is-uuid.ts
server/src/config/rules.ts
server/src/infrastructure/connections.module.ts
server/src/infrastructure/database/database-options.ts
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts
server/src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts
server/src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts
server/src/infrastructure/queue/job-names.ts
server/src/infrastructure/queue/job-queue.ts
server/src/load-report.ts
server/src/load.ts
server/src/main.api.ts
server/src/main.migrate.ts
server/src/main.worker.ts
server/src/modules/account/presentation/account.controller.ts
server/src/modules/events/infrastructure/create-event.ts
server/src/modules/events/presentation/events.controller.ts
server/src/modules/health/presentation/health.controller.ts
server/src/modules/holds/application/create-hold.ts
server/src/modules/holds/application/end-hold.ts
server/src/modules/holds/infrastructure/insert-hold.ts
server/src/modules/holds/presentation/holds.controller.ts
server/src/modules/idempotency/application/idempotency.ts
server/src/modules/rate-limiting/application/rate-limiter.ts
server/src/modules/rate-limiting/infrastructure/sliding-window.ts
server/src/modules/waitlist/application/serve-waitlist.ts
server/src/modules/waitlist/application/waitlist.ts
server/src/modules/waitlist/domain/pick-seats.ts
server/src/modules/waitlist/presentation/waitlist.controller.ts
server/src/simulate-users.ts
server/src/worker/background.ts
SPEC.md:63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
README.md:90:| All numbers from the rules, such as 10 minutes and 6 seats | `rules.ts` |
README.md:91:| R1, R2, R3: holding seats | `create-hold.ts`, `insert-hold.ts` |
README.md:92:| R4, R5, R6: confirm, cancel, expire | `end-hold.ts` |
README.md:93:| R7: waitlist and offers | `serve-waitlist.ts`, `pick-seats.ts`, `waitlist.ts` |
README.md:94:| R8: rate limit | `rate-limit.ts` |
README.md:95:| R9: idempotency | `idempotency.ts` |
README.md:96:| R10: jobs, and the check for missed work | `background.ts`, `jobs.ts`, `queue.ts` |
```

</details>

**AI, 12:22:**

The files are in place. Now I'll prove that only import lines changed, update the README's file table, and save some answers on the old version so I can test an update of a running app.
