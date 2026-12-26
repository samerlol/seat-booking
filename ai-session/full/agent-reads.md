# Agent "reads": fixes 10 and 11

Times are UTC, on 26 December 2026.

<details><summary><code>13:01</code> Message from main session</summary>

```
You are the "reads" agent. First read /scratch/AGENT_RULES.md and follow it, rules 13 to 16 included. Worktree: /scratch/wt/reads, branch fix-10-seat-map is checked out (from refactor-10-layers). Check name: reads.

Do fix 10 (fix-10-seat-map) and fix 11 (fix-11-rules-endpoint, stacked), as in the plan.

You own server/src/modules/events/**, a new rules controller and its line in api.module.ts, and in web/ the seat limit and hold time (shared/rules.ts, shared/texts.ts, shared/problems.ts only for the "10 minutes" text, booking and waitlist components). Other agents change at the same time: the request path and a new SERVER_BUSY text in web/shared/problems.ts (requests), worker and waitlist repository (background), proxy/** and web/next.config.ts (web). Keep your lines there few.
- Fix 10: user decision: a copy in each API for 0.5 s, never cleared when seats change, holding a seat never reads it. Requests that arrive together share one query. The user's own seats ("mine") are read fresh and laid over the copy, also when the copy still says "mine" seats of an ended hold are held or free: list every case (own new hold, own cancel, own confirm, own expiry, someone else's change) and test the ones that a user can see. A failed query must not stay in the copy, and unknown event ids must not fill the memory. The text and field order of the answer stay the same (contract.test.ts).
  Existing tests that read the map right after a change must stay unchanged and pass every time, not only usually: look at each one and explain why it can't see an old copy. If one can, stop and report it before you change anything.
  Measure the map with 50 and 1,000 requests at once, before and after, alternating (other agents use the computer, so compare CPU time as well: see $S/cpu.sh).
- Fix 11: GET /rules gives the seat limit and the hold time from config/rules.ts. Decide whether it needs X-User-Id (like /health it has no user data) and say why. The page gets both numbers from it, in both languages, with correct Arabic plural forms if the number is in a text. What does the page show if /rules fails? The interview change is HOLD_MINUTES in one file: show that changing it changes the page's text without another edit. Do that with your own project sb-reads. The "web" agent may still use the browser: check with it by SendMessage only if you need the browser, otherwise use curl and node tests.
Then report as rule 12 says, with the DECISIONS.md texts.
```

</details>

<details><summary><code>13:01</code> Bash: Read the rules and find every test that reads the seat map</summary>

```
cat /scratch/AGENT_RULES.md; cd /scratch/wt/reads && git status --short && git log --oneline -1 | cat; ls server/test server/test/support web/test; grep -rnE "/seats|seatMap|getMap|seatStatus" server/test server/tools | grep -v "^server/test/contract" | head -80
```
Result:

```
# Rules for every agent on this refactoring
Plan: ~/.claude/plans/main-session-drafts/plan-for-review.md (approved; do not edit it, the main session does)
1. Work ONLY in your own worktree. Never touch /project, other worktrees, or the branches production / refactoring.
2. Never push, never publish, never start agents. Never stop or change containers that you did not start. No docker prune.
3. Tests: `S=/scratch; $S/check.sh <your-name> <worktree> [jest filters]` (about 30 s plus waiting for your turn; use a 600000 ms timeout).
   LOAD=1 adds two load runs, SKIP_WEB=1 / SKIP_SERVER=1 leave a part out. Never run `docker compose` in the worktree itself: its names and ports belong to the main session.
   For fast type checks you may run `npm ci` and `npx tsc --noEmit` inside the worktree (node_modules is git-ignored).
4. Before each commit that ends a phase or fix: the full check passes with LOAD=1, 0 double bookings.
5. Existing test assertions stay the same. Only imports and paths may change. New tests are welcome where the plan names them.
   A flaky test is a finding: find the race. No retry, no longer sleep, no weaker assertion.
6. Phases 2 to 10 do not change behaviour. contract.test.ts must pass unchanged. SQL text moves unchanged, in the same order.
7. Moving code and changing behaviour are separate commits.
8. Style: like the existing code. Short comments that say why, simple English, no banner comments. No extra features, no speculative interfaces.
9. Commits: small, git identity is already set (never change it, never write a real e-mail address). Subject as in the plan. End every message with a blank line and
   Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
10. One branch per phase or fix, stacked: `git switch -c <next>` from the finished one.
11. If the plan is wrong or a decision is missing: take the smallest choice that keeps SPEC.md true, and report it. If you made a real mistake that a reader should know (AI_MISTAKES.md), report it; do not edit AI_MISTAKES.md.
12. Final report, short: branches with last commit, what the checks printed (real numbers), choices you made, everything that is unproven or different from the plan.
13. NEVER run the server, the worker, Jest or any test on the host. localhost:5432 and localhost:6379 are the databases of the user's OTHER projects, and a program without settings connects to them.
    On the host only: npm ci, tsc, eslint, and the page's `node --test`. Everything else only through check.sh.
14. Fixes (part 2 of the plan) DO change behaviour, but only what the plan names. For each fix, in this order:
    a) change SPEC.md where it describes the old behaviour, b) write the test the plan names and see it FAIL for the expected reason (keep the output for your report),
    c) the smallest change that makes it pass, d) the full check with LOAD=1, e) one commit per fix with the plan's subject.
    Branch name: fix-<number>-<short-name>, made from the local branch `refactoring` (or stacked on your previous fix).
15. DECISIONS.md and AI_MISTAKES.md: do not edit them. Put the exact text for a new decision (what, options, why, trade-off) in your report; the main session numbers and adds them.
    README.md and DESIGN.md: change only lines that your fix makes wrong.
16. No Postgres or Redis listens on this computer's ports 5432 and 6379 any more. Rule 13 stays: servers and server tests run only in containers. Never start or change containers of other projects.
ok04e0c34 Enforce the layers and document the structure
support/
config.test.ts  3.0K
confirm-cancel.test.ts  5.1K
consistency.test.ts  2.3K
contract.test.ts  11.3K
events.test.ts  3.3K
expiry.test.ts  4.1K
health.test.ts  1.9K
holds.test.ts  7.1K
idempotency.test.ts  9.5K
load.test.ts  3.6K
me.test.ts  1.1K
pick-seats.test.ts  1.0K
rate-limit.test.ts  4.8K
schema.test.ts  4.1K
seed.test.ts  2.3K
t1-same-seat.test.ts  1.6K
t2-confirm-or-expire.test.ts  3.6K
t3-worker-crash.test.ts  3.8K
t4-rate-limit.test.ts  1.5K
t5-idempotency.test.ts  1.8K
waitlist.test.ts  16.1K
api.ts  1.0K
breakable-link.ts  1.4K
consistency.ts  2.5K
db.ts  843B
gate.ts  1.3K
holds.ts  1.7K
own-api.ts  1.3K
wait.ts  554B
waitlist.ts  2.3K
attempt.test.ts  1.0K
ran-out.test.ts  1.4K
texts.test.ts  2.4K
time.test.ts  1.3K
server/test/holds.test.ts:25:  async function seatStatus(seatId: string, headers: Record<string, string>): Promise<string> {
server/test/holds.test.ts:26:    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { headers });
server/test/holds.test.ts:82:    expect(await seatStatus('B-4-7', { 'X-User-Id': encodeURIComponent(samer) })).toBe('mine');
server/test/holds.test.ts:85:    expect(await seatStatus('B-4-7', { 'X-User-Id': asSentByCurl })).toBe('mine');
server/test/holds.test.ts:86:    expect(await seatStatus('B-4-7', { 'X-User-Id': omar })).toBe('held');
server/test/holds.test.ts:100:    expect(await seatStatus('B-4-9', { 'X-User-Id': sara })).toBe('free');
server/test/holds.test.ts:150:    expect(await seatStatus('A-1-1', { 'X-User-Id': sara })).toBe('free');
server/test/expiry.test.ts:7:import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';
server/test/expiry.test.ts:60:    expect(await seatStatus(eventId, 'B-4-7')).toBe('booked');
server/test/expiry.test.ts:69:    expect(await seatStatus(eventId, 'B-4-7', omar)).toBe('mine');
server/test/expiry.test.ts:77:    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');
server/test/expiry.test.ts:88:      expect(await seatStatus(eventId, 'B-4-7', sara)).toBe('held');
server/test/expiry.test.ts:89:      expect(await seatStatus(eventId, 'B-4-7', omar)).toBe('held');
server/test/confirm-cancel.test.ts:6:import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';
server/test/confirm-cancel.test.ts:41:    expect(await seatStatus(eventId, 'B-4-9', sara)).toBe('booked');
server/test/confirm-cancel.test.ts:87:    expect(await seatStatus(eventId, 'B-4-7')).toBe('booked');
server/test/waitlist.test.ts:8:import { cancel, confirm, hold, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';
server/test/waitlist.test.ts:170:    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');
server/test/waitlist.test.ts:238:      expect(await seatStatus(eventId, 'B-4-7')).toBe('held');
server/test/waitlist.test.ts:354:    expect(await seatStatus(eventId, 'B-9-9')).toBe('free');
server/test/waitlist.test.ts:374:    const { body } = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'x' });
server/test/t3-worker-crash.test.ts:5:import { cancel, hold, me, seatStatus } from './support/holds';
server/test/t3-worker-crash.test.ts:68:      expect(await seatStatus(eventId, 'B-10-9')).toBe('held'); // and the seats did not go on sale
server/test/idempotency.test.ts:9:import { cancel, confirm, hold, seatStatus } from './support/holds';
server/test/idempotency.test.ts:53:    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');
server/test/support/holds.ts:15:export async function seatStatus(eventId: string, seatId: string, user = 'somebody'): Promise<string> {
server/test/support/holds.ts:16:  const { body } = await send('GET', `${PROXY}/events/${eventId}/seats`, { user });
server/test/support/own-api.ts:23:          DATABASE_URL: `postgres://seats:seats@127.0.0.1:${postgres.port}/seats`,
server/test/config.test.ts:10:  DATABASE_URL: 'postgres://seats:secret@postgres:5432/seats',
server/test/config.test.ts:46:    ['DATABASE_URL', 'postgres:5432/seats'],
server/test/config.test.ts:47:    ['DATABASE_URL', 'mysql://seats:secret@postgres/seats'],
server/test/config.test.ts:59:    expect(() => readApiConfig({ ...ALL, DATABASE_URL: 'mysql://seats:secret@postgres/seats' })).toThrow(
server/test/events.test.ts:18:  test.each(['/events/no-such-event', '/events/no-such-event/seats'])('%s: 404 EVENT_NOT_FOUND', async (path) => {
server/test/events.test.ts:25:describe('GET /events/:eventId/seats', () => {
server/test/events.test.ts:34:    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'sara' });
server/test/events.test.ts:45:    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'sara' });
server/tools/load/simulate-users.ts:25:    const seats: { seatId: string; status: string }[] | null = await send('GET', `/events/${eventId}/seats`);
```

</details>

<details><summary><code>13:01</code> Bash: Read the specification</summary>

```
cd /scratch/wt/reads && cat SPEC.md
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
- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration.
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.

## 3. Transactions

**Lock order, the same everywhere:**

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold
[... 78 lines cut ...]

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

## 6. The web page

- **Reaching the API:** the browser calls `/api/...` on the page's own address, and Next.js passes it on to the proxy. No CORS is needed, and it works on any port.
- **Updates:** one loop reads the seat map and `/me`, then waits 1 second. It also runs right after every action and when the tab becomes visible again. An answer is thrown away if a newer request was already sent, so the page never jumps back to an old state.
- **Countdown:** each `/me` answer gives the server's time. The page counts from that and not from the computer's clock.
- **Idempotency keys:** each press of Hold or Confirm gets a new key. If no answer came, or a 5xx or 429, pressing again for the same request sends the same key.
- **Selection:** a selected seat that someone else takes leaves the selection by itself.
- **Languages:** all texts are in one file, and TypeScript refuses a text that is missing in one language. Arabic sets `dir="rtl"` on the whole page. Seat ids are isolated as left to right.
- **Expired holds:** a hold that runs out just disappears from `/me`. So the page remembers the last hold it saw and tells the user when it ran out.
- **No answer:** after 10 seconds a request counts as failed, so one lost answer can't stop the updates.
- **Tests:** the time display, the countdown, the texts, the keys and the expiry notice have automatic tests. The page itself is checked by hand in a browser.

## 7. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **Old idempotency keys** are never deleted, only reused.
````

</details>

<details><summary><code>13:01</code> Bash: Read the hold and expiry tests</summary>

```
cd /scratch/wt/reads/server/test && sed -n 1,160p holds.test.ts; echo "=== expiry"; sed -n 25,110p expiry.test.ts
```
Result:

```
import type { Pool } from 'pg';
import { API_1, API_2, PROXY, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';

describe('POST /events/:eventId/holds', () => {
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

  const hold = (user: string, seatIds: unknown, api = PROXY) =>
    send('POST', `${api}/events/${eventId}/holds`, { user, body: { seatIds } });

  async function seatStatus(seatId: string, headers: Record<string, string>): Promise<string> {
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { headers });
    return reply.body.find((seat: any) => seat.seatId === seatId).status;
  }

  /** Sends the requests to both APIs in turn, and lets none finish before all of them wait for a seat. */
  async function race(seatsToLock: string[], requests: ((api: string) => Promise<Reply>)[]): Promise<Reply[]> {
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = ANY($2) FOR UPDATE`, [
      eventId,
      seatsToLock,
    ]);
    try {
      const replies = requests.map((request, i) => request(i % 2 === 0 ? API_1 : API_2));
      const half = Math.floor(requests.length / 2);
      await waitUntilBlocked(db, { 'api-1': requests.length - half, 'api-2': half });
      await gate.open();
      return await Promise.all(replies);
    } finally {
      await gate.open();
    }
  }

  const outcomes = (replies: Reply[]) => replies.map((r) => (r.status === 201 ? '201' : r.body.error.code)).sort();

  test('201: holds the seats', async () => {
    const reply = await hold(sara, ['B-4-8', 'B-4-7']);
    expect(reply.status).toBe(201);
    expect(reply.body).toEqual({
      holdId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      seatIds: ['B-4-8', 'B-4-7'],
      status: 'active',
      expiresAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    });
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('201: accepts 6 seats, the most allowed', async () => {
    const reply = await hold(sara, ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6']);
    expect(reply.status).toBe(201);
    expect(reply.body.seatIds).toHaveLength(6);
  });

  test('R4: the hold expires exactly 10 minutes after it is created, by the database clock', async () => {
    const { rows: before } = await db.query('SELECT clock_timestamp() AS now');
    const { body } = await hold(sara, ['B-4-7']);
    const { rows } = await db.query(
[... 129 lines cut ...]
  test('the job of a cancelled hold does not free the seat for a second time', async () => {
    await cancel(holdId, sara);
    await hold(eventId, omar, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('cancelled');
    expect(await seatStatus(eventId, 'B-4-7', omar)).toBe('mine');
  });

  test('the workers expire a hold whose job was lost, and its seats are free again', async () => {
    // The job is still 10 minutes away, so only the sweep can find this hold.
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expect(await holdStatus(db, holdId)).toBe('expired');
    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');
  });

  test('between the expiry time and the release, the hold is over but its seats still look held', async () => {
    // The gate keeps the workers from releasing the seats.
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      await db.query(MOVE_EXPIRY, [holdId, 0]);
      await waitUntilBlocked(db, { worker: 1 });
      expect(await holdStatus(db, holdId)).toBe('active');
      expect((await me(sara)).activeHold).toBeNull();
      expect(await seatStatus(eventId, 'B-4-7', sara)).toBe('held');
      expect(await seatStatus(eventId, 'B-4-7', omar)).toBe('held');

      // Sara wants a new hold, with one of her old seats. The API and a worker now both try to expire
      // her old hold. B-4-7 is not in the new hold, so the API can only be waiting because of the old one.
      const again = hold(eventId, sara, ['B-4-8', 'C-1-1']);
      await waitUntilBlocked(db, { worker: 1, api: 1 });
      await gate.open();
      expect((await again).status).toBe(201);
    } finally {
      await gate.open();
    }
    expect(await holdStatus(db, holdId)).toBe('expired');
  });
});
```

</details>

<details><summary><code>13:01</code> Bash: Read the other tests that use the map, and the helpers</summary>

```
cd /scratch/wt/reads/server/test && sed -n 10,130p confirm-cancel.test.ts; echo "=== waitlist"; sed -n 150,175p waitlist.test.ts; sed -n 215,250p waitlist.test.ts; sed -n 322,420p waitlist.test.ts; echo "=== t3"; sed -n 25,100p t3-worker-crash.test.ts; echo "=== idem"; sed -n 30,60p idempotency.test.ts; echo "== events"; cat events.test.ts; echo "=== support"; cat support/holds.ts support/api.ts support/own-api.ts support/gate.ts support/db.ts support/wait.ts
```
Result:

```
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
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

function expectError(reply: Reply, status: number, code: string) {
  expect({ status: reply.status, body: reply.body }).toEqual({
    status,
    body: { error: { code, message: expect.any(String) } },
  });
}

describe('POST /holds/:holdId/confirm', () => {
  test('200: turns the hold into a booking', async () => {
    const holdId = await holdSeats(sara, ['B-4-10', 'B-4-9']);
    const reply = await confirm(holdId, sara);
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ bookingId: expect.any(String), seatIds: ['B-4-9', 'B-4-10'] });
    expect(await seatStatus(eventId, 'B-4-9', sara)).toBe('booked');
    expect(await me(sara)).toMatchObject({
      activeHold: null,
      bookings: [{ bookingId: reply.body.bookingId, seatIds: ['B-4-9', 'B-4-10'] }],
    });
  });

  test('the user can hold other seats after confirming', async () => {
    await confirm(await holdSeats(sara, ['B-4-7']), sara);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(201);
  });

  test('409 HOLD_NOT_ACTIVE when it is already confirmed', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await confirm(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_NOT_ACTIVE when it was cancelled', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await cancel(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_EXPIRED after a worker expired it', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expectError(await confirm(holdId, sara), 409, 'HOLD_EXPIRED');
  });
});

describe('DELETE /holds/:holdId', () => {
  test('204: the seats are free at once, for anyone', async () => {
    const holdId = await holdSeats(sara, ['B-4-7', 'B-4-8']);
    const reply = await cancel(holdId, sara);
    expect(reply.status).toBe(204);
    expect(reply.body).toBeUndefined();
    expect((await hold(eventId, omar, ['B-4-7'])).status).toBe(201);
[... 483 lines cut ...]
    const done = Object.entries(expected).every(
      ([name, count]) => blocked.filter((service) => service.startsWith(name)).length >= count,
    );
    return { done, saw: blocked };
  });
}
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createEvent } from '../../src/modules/events/infrastructure/create-event';

export function connect(): Pool {
  return new Pool({ connectionString: process.env.DATABASE_URL, application_name: 'test' });
}

/** Unique on every run, so tests never depend on what an earlier run left behind. */
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

/** Creates a new event with 500 free seats and returns its id. */
export async function newEvent(db: Pool): Promise<string> {
  const id = uniqueId('test');
  await createEvent(
    { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows },
    { id, name: 'Test event', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' },
  );
  return id;
}
import { setTimeout as pause } from 'node:timers/promises';

/** Looks at a condition until it is true. Fails with the last thing it saw. */
export async function waitUntil(what: string, look: () => Promise<{ done: boolean; saw: unknown }>): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const { done, saw } = await look();
    if (done) return;
    if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
    await pause(5); // between two looks at the condition
  }
}
```

</details>

<details><summary><code>13:01</code> Bash: Read the contract test, load test and settings</summary>

```
cd /scratch/wt/reads/server/test && cat contract.test.ts | head -330; cat load.test.ts | sed -n 1,80p; cat ../tools/load/simulate-users.ts; cat ../src/infrastructure/database/database-options.ts; cat ../../docker-compose.yml; cat ../../proxy/default.conf
```
Result:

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
[... 484 lines cut ...]
  load:
    build:
      context: ./server
      target: load
    image: seat-booking-load
    profiles: ["load"]
    init: true
    environment:
      <<: *server-env
      API_URL: http://proxy:8080
    depends_on:
      proxy: { condition: service_healthy }
      worker-1: { condition: service_started }
      worker-2: { condition: service_started }

volumes:
  postgres-data:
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
```

</details>

**AI, 13:02:**

Every test creates its own event, and I now have all map reads in view. I'll check the remaining pieces (indexes, seed test, web files, design document) before I start with SPEC.md.

<details><summary><code>13:02</code> Bash: Read the schema, the design document and the decisions</summary>

```
cd /scratch/wt/reads && cat server/src/infrastructure/database/migrations/1798243200000-create-schema.ts server/src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts | grep -vE '^\s*$'; grep -nE "seats|send" server/test/seed.test.ts server/test/me.test.ts server/test/t1-same-seat.test.ts server/test/health.test.ts | head -40; cat DESIGN.md; sed -n 1,60p README.md; tail -60 DECISIONS.md
```
Result:

```
import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateSchema1798243200000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE events (
        id        text PRIMARY KEY,
        name      text NOT NULL,
        starts_at timestamptz NOT NULL,
        timezone  text NOT NULL
      );
      -- One row per section. The row is also the lock for that section's waitlist.
      -- needs_check: seats were released here and the waitlist is not fully served yet.
      CREATE TABLE sections (
        event_id    text NOT NULL REFERENCES events (id),
        section     text NOT NULL,
        needs_check boolean NOT NULL DEFAULT false,
        PRIMARY KEY (event_id, section)
      );
      CREATE TABLE seats (
        event_id text NOT NULL,
        id       text NOT NULL,
        section  text NOT NULL,
        row      integer NOT NULL,
        number   integer NOT NULL,
        status   text NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'held', 'releasing', 'booked')),
        PRIMARY KEY (event_id, id),
        FOREIGN KEY (event_id, section) REFERENCES sections (event_id, section)
      );
      -- seq gives the order in which people joined.
      CREATE TABLE waitlist_entries (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        seq        bigint GENERATED ALWAYS AS IDENTITY,
        event_id   text NOT NULL,
        user_id    text NOT NULL,
        section    text NOT NULL,
        count      integer NOT NULL CHECK (count > 0),
        status     text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'cancelled')),
        FOREIGN KEY (event_id, section) REFERENCES sections (event_id, section)
      );
      CREATE UNIQUE INDEX one_waiting_entry_per_section
        ON waitlist_entries (event_id, user_id, section) WHERE status = 'waiting';
      CREATE INDEX waiting_entries_in_order
        ON waitlist_entries (event_id, section, seq) WHERE status = 'waiting';
      -- An offer is a hold with a waitlist_entry_id.
      CREATE TABLE holds (
        id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id          text NOT NULL REFERENCES events (id),
        user_id           text NOT NULL,
        status            text NOT NULL CHECK (status IN ('active', 'confirmed', 'expired', 'cancelled')),
        created_at        timestamptz NOT NULL,
        expires_at        timestamptz NOT NULL,
        waitlist_entry_id uuid REFERENCES waitlist_entries (id),
        CONSTRAINT one_offer_per_entry UNIQUE (waitlist_entry_id)
      );
      CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHERE status = 'active';
      CREATE INDEX active_holds_by_expiry ON holds (expires_at) WHERE status = 'active';
      -- live is true while the hold is active or confirmed.
      CREATE TABLE hold_seats (
        hold_id  uuid NOT NULL REFERENCES holds (id),
        event_id text NOT NULL,
        seat_id  text NOT NULL,
        live     boolean NOT NULL DEFAULT true,
        PRIMARY KEY (hold_id, seat_id),
        FOREIGN KEY (event_id, seat_id) REFERENCES seats (event_id, id)
      );
      CREATE UNIQUE INDEX one_live_hold_per_seat ON hold_seats (event_id, seat_id) WHERE live;
      CREATE TABLE bookings (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        hold_id    uuid NOT NULL REFERENCES holds (id),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
[... 184 lines cut ...]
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

<details><summary><code>13:02</code> Bash: Read the page's texts, rules and tests</summary>

```
cd /scratch/wt/reads && cat server/src/config/rules.ts web/shared/rules.ts web/shared/texts.ts web/shared/problems.ts web/shared/time.ts web/features/booking/components/{selection-panel,seat-map,problem-message,bookings-list,seat-ids}.tsx web/test/*.ts web/next.config.ts web/app/page.tsx; grep -rnE "MAX_SEATS|MAX_NAME|10 min|minutes|6 seats|دقائق|مقاعد" web --include=*.ts --include=*.tsx --exclude-dir=node_modules | grep -v "^web/shared/\(texts\|problems\)"
```
Result:

```
/**
 * The numbers from the task's rules. Change a rule here.
 * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
 * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
 */
export const MAX_USER_ID_LENGTH = 50;
export const MAX_SEATS_PER_HOLD = 6;
export const HOLD_MINUTES = 10;
export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
export const RATE_LIMIT_SECONDS = 60;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
export const IDEMPOTENCY_KEY_HOURS = 24;
/** The page's own copies of two rules. The API checks them in any case (server/src/config/rules.ts). */
export const MAX_SEATS = 6;
export const MAX_NAME_LENGTH = 50;
import type { Language } from './time.ts';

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
[... 383 lines cut ...]
  const shown = [600_000, 599_001, 599_000, 61_000, 60_000, 9_000, 1, 0, -5_000].map(countdown);
  assert.deepEqual(shown, ['10:00', '10:00', '9:59', '1:01', '1:00', '0:09', '0:01', '0:00', '0:00']);
});
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
};

export default config;
'use client';

import { BookingPage } from '../features/booking/components/booking-page.tsx';
import { NameForm } from '../features/profile/components/name-form.tsx';
import { useProfile } from '../features/profile/hooks/use-profile.ts';
import { texts } from '../shared/texts.ts';

export default function Page() {
  const { profile, setProfile } = useProfile();
  if (!profile) return null;

  const { name, language } = profile;
  const t = texts[language];
  return (
    <main>
      <header className="line">
        <h1>{t.title}</h1>
        <button className="quiet" onClick={() => setProfile({ name, language: language === 'en' ? 'ar' : 'en' })}>
          {t.otherLanguage}
        </button>
      </header>
      <NameForm language={language} name={name} onSave={(newName) => setProfile({ name: newName, language })} />
      {/* The key starts everything again for another name, so nothing of the last user stays. */}
      {name ? <BookingPage key={name} user={name} language={language} /> : <p>{t.nameFirst}</p>}
    </main>
  );
}
(eval):1: no matches found: --include=*.ts
```

</details>

**AI, 13:02:**

The design is clear, so SPEC.md goes first, then the failing test. A copy of the old version builds at the same time for the comparison.

<details><summary><code>13:03</code> Bash: Update the spec, write the new tests and see them fail on the old code</summary>

```
cd /scratch/wt/reads && S=/scratch && python3 - <<'EOF'
def sub(p,a,b):
    s=open(p).read(); assert s.count(a)==1,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b))
sub('SPEC.md',"The user's own bookings show as `booked`.\n","""The user's own bookings show as `booked`.
- **The map is shared:** an API reads the seats of an event at most about twice a second and gives this copy to everyone who asks. Requests that arrive together wait for the same query. After that it reads the seats of this user's own holds, old ones too, and lays them over the copy. So a user's own hold, confirm, cancel or expiry shows at once, and only other people's changes can be 0.5 seconds late. Holding a seat never looks at the copy.
""")
sub('SPEC.md',"- **Old idempotency keys** are never deleted, only reused.","- **A seat can look free** for up to 0.5 seconds after someone else took it, because the map is shared. The hold request still gives the right answer.\n- **Old idempotency keys** are never deleted, only reused.")
EOF
cat > server/test/seat-map.test.ts <<'EOF'
import type { Pool } from 'pg';
import { API_1, API_2, send } from './support/api';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, MOVE_EXPIRY } from './support/holds';
import { waitUntil } from './support/wait';

// Each API keeps its own copy of the map, so these tests ask api-1 directly.

let db: Pool;
let eventId: string;
let sara: string;
beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  sara = uniqueId('sara');
});

const getMap = (user: string) => send('GET', `${API_1}/events/${eventId}/seats`, { user });
async function seatsOf(user: string, seatIds: string[]): Promise<string[]> {
  const { body } = await getMap(user);
  return seatIds.map((id) => body.find((seat: any) => seat.seatId === id).status);
}
/** Nobody can read or change any seat until this gate opens. */
const lockAllSeats = () => closeGate(db, `LOCK TABLE seats IN ACCESS EXCLUSIVE MODE`, []);

test('50 people who ask at once share one query, so a slow seat map does not stop the rest of the API', async () => {
  const gate = await lockAllSeats();
  const maps = Array.from({ length: 50 }, () => getMap(uniqueId('user')));
  try {
    await waitUntilBlocked(db, { 'api-1': 1 });
    const event = send('GET', `${API_1}/events/${eventId}`, { user: sara });
    const tooLate = new Promise((resolve) => setTimeout(resolve, 2_000, 'no answer in 2 seconds').unref());
    expect(await Promise.race([event, tooLate])).toMatchObject({ status: 200 });
    const { rows } = await db.query(
      `SELECT count(*)::int AS queries FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
    );
    expect(rows[0].queries).toBe(1);
  } finally {
    await gate.open();
  }
  for (const map of await Promise.all(maps)) expect(map.body).toHaveLength(500);
});

test("a user's own changes show at once, also while everyone else still gets the older copy", async () => {
  const seats = ['B-4-7', 'B-4-8'];
  const stranger = uniqueId('stranger');
  let olderCopies = 0;
  /** `mine` is what Sara must see now, and `truth` is what a new copy would show to others. */
  async function expectMap(mine: string[], truth: string[]) {
    expect(await seatsOf(sara, seats)).toEqual(mine);
    // If a stranger, who asks later, still gets the old state, then Sara was served from that copy too.
    if ((await seatsOf(stranger, seats)).join() !== truth.join()) olderCopies++;
  }

  // The changes go through the other API, so api-1 can't know about them.
  for (let round = 0; round < 5; round++) {
    await seatsOf(stranger, seats); // makes a copy, if there is none
    const cancelled = await hold(eventId, sara, seats, API_2);
    await expectMap(['mine', 'mine'], ['held', 'held']);
    await cancel(cancelled.body.holdId, sara, API_2);
    await expectMap(['free', 'free'], ['free', 'free']);
  }

  // Sara's next request releases her overdue hold. One seat is free again, and the other is in the new hold.
  const expired = await hold(eventId, sara, seats, API_2);
  await expectMap(['mine', 'mine'], ['held', 'held']);
  await db.query(MOVE_EXPIRY, [expired.body.holdId, 0]);
  const last = await hold(eventId, sara, ['B-4-8'], API_2);
  await expectMap(['free', 'mine'], ['free', 'held']);
  await confirm(last.body.holdId, sara, API_2);
  await expectMap(['free', 'booked'], ['free', 'booked']);

  expect(olderCopies).toBeGreaterThan(0); // otherwise this test has shown nothing about the copy
});

test("a seat that is over for its owner is not theirs any more, even if someone else has it now", async () => {
  const omar = uniqueId('omar');
  const { holdId } = (await hold(eventId, sara, ['B-4-7'], API_2)).body;
  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['mine']);
  await cancel(holdId, sara, API_2);
  await hold(eventId, omar, ['B-4-7'], API_2);
  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['held']);
  expect(await seatsOf(omar, ['B-4-7'])).toEqual(['mine']);
});

test("someone else's change shows within 2 seconds", async () => {
  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['free']);
  await hold(eventId, uniqueId('omar'), ['B-4-7'], API_2);
  const start = performance.now();
  await waitUntil('the seat to look held', async () => {
    const [status] = await seatsOf(sara, ['B-4-7']);
    return { done: status === 'held', saw: status };
  });
  expect(performance.now() - start).toBeLessThan(2_000);
});

test('a query that failed is not kept', async () => {
  const gate = await lockAllSeats();
  try {
    const failing = getMap(sara);
    await waitUntilBlocked(db, { 'api-1': 1 });
    await db.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
    );
    expect((await failing).status).toBe(500);
  } finally {
    await gate.open();
  }
  expect((await getMap(sara)).status).toBe(200);
});

test('an event that does not exist is not kept either', async () => {
  const existing = eventId;
  eventId = uniqueId('later');
  expect((await getMap(sara)).status).toBe(404);
  await db.query(
    `WITH event AS (INSERT INTO events (id, name, starts_at, timezone) SELECT $2, name, starts_at, timezone FROM events WHERE id = $1),
          section AS (INSERT INTO sections (event_id, section) VALUES ($2, 'A'))
     INSERT INTO seats (event_id, id, section, row, number) VALUES ($2, 'A-1-1', 'A', 1, 1)`,
    [existing, eventId],
  );
  expect(await seatsOf(sara, ['A-1-1'])).toEqual(['free']);
});
EOF
[ -d server/node_modules ] || cp -r ../layers/server/node_modules server/; [ -d web/node_modules ] || cp -r ../web/web/node_modules web/ ; ls server/node_modules | wc -l; ls web/node_modules | wc -l
cd server && node_modules/.bin/tsc --noEmit && node_modules/.bin/eslint --max-warnings 0 . && echo clean; cd ..
rm -rf $S/reads-before && mkdir $S/reads-before && git archive HEAD | tar x -C $S/reads-before
(KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh rbefore $S/reads-before > $S/run/rbefore.txt 2>&1; tail -1 $S/run/rbefore.txt) & SKIP_WEB=1 $S/check.sh reads $PWD seat-map; wait; grep -vE '^\s*at ' $S/run/reads/test.log | grep -A14 '●' | head -90
```
Result:

```
358
109
clean
exit 0
FAIL test/seat-map.test.ts
Test Suites: 1 failed, 1 total
Tests:       2 failed, 4 passed, 6 total
Time:        2.495 s
  ● 50 people who ask at once share one query, so a slow seat map does not stop the rest of the API
  ● a user's own changes show at once, also while everyone else still gets the older copy
SERVER TESTS FAILED (/scratch/run/reads/test.log)
exit 1
  ● 50 people who ask at once share one query, so a slow seat map does not stop the rest of the API

    expect(received).toMatchObject(expected)

    Matcher error: received value must be a non-null object

    Received has type:  string
    Received has value: "no answer in 2 seconds"

      35 |     const event = send('GET', `${API_1}/events/${eventId}`, { user: sara });
      36 |     const tooLate = new Promise((resolve) => setTimeout(resolve, 2_000, 'no answer in 2 seconds').unref());
    > 37 |     expect(await Promise.race([event, tooLate])).toMatchObject({ status: 200 });
         |                                                  ^
      38 |     const { rows } = await db.query(
      39 |       `SELECT count(*)::int AS queries FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
--
  ● a user's own changes show at once, also while everyone else still gets the older copy

    expect(received).toBeGreaterThan(expected)

    Expected: > 0
    Received:   0

      75 |   await expectMap(['free', 'booked'], ['free', 'booked']);
      76 |
    > 77 |   expect(olderCopies).toBeGreaterThan(0); // otherwise this test has shown nothing about the copy
         |                       ^
      78 | });
      79 |
      80 | test("a seat that is over for its owner is not theirs any more, even if someone else has it now", async () => {
```

</details>

**AI, 13:03:**

Both new behaviours fail for the expected reason: "no answer in 2 seconds", and no shared copy exists. The other four are guards that already pass. Now the change itself.

<details><summary><code>13:04</code> Bash: Share the seat map between requests and run the full check</summary>

```
cd /scratch/wt/reads && S=/scratch && mkdir -p server/src/modules/events/application && cat > server/src/modules/events/application/seat-map.service.ts <<'EOF'
import { Inject, Injectable } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { Database } from '../../../infrastructure/database/database';
import type { SeatOnMap } from '../domain/seat';
import { SeatRepository } from '../infrastructure/seat.repository';

/** How old the shared part of a seat map can get. */
const COPY_MS = 500;

/**
 * Every open page asks for the seat map every second, and it is almost the same for everyone. So each API reads
 * it only once for all requests that come within half a second.
 * Only for looking: holding a seat never uses this copy, it locks the seats and reads them again.
 */
@Injectable()
export class SeatMapService {
  /** A copy is in here from the moment its query starts, so requests that arrive meanwhile wait for the same one. */
  private readonly copies = new Map<string, Promise<SeatOnMap[]>>();

  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
  ) {}

  async getSeatMap(eventId: string, userId: string): Promise<SeatOnMap[]> {
    const shared = await this.getCopy(eventId);
    // After the copy, never before or together with it: then this is always the newer one, also for seats that
    // the user has just cancelled, booked or lost.
    const own = await this.seats.findSeatsOfUser(this.db, eventId, userId);
    const newer = new Map(own.map((seat) => [seat.seatId, seat.status]));
    return shared.map((seat) => ({ ...seat, status: newer.get(seat.seatId) ?? seat.status }));
  }

  private getCopy(eventId: string): Promise<SeatOnMap[]> {
    const existing = this.copies.get(eventId);
    if (existing) return existing;

    const start = performance.now();
    const copy = this.readSeats(eventId);
    this.copies.set(eventId, copy);
    const forget = () => this.copies.delete(eventId);
    // A failed query or an unknown event is forgotten at once. The time counts from the start of the query,
    // because that is how old the seats are.
    copy.then(() => setTimeout(forget, COPY_MS - (performance.now() - start)).unref(), forget);
    return copy;
  }

  private async readSeats(eventId: string): Promise<SeatOnMap[]> {
    const seats = await this.seats.findSeats(this.db, eventId);
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
}
EOF
python3 - <<'EOF'
import re
p='server/src/modules/events/infrastructure/seat.repository.ts'; s=open(p).read()
a=s.index("  /** All seats of the event as this user sees them."); b=s.index("  /**\n   * Requests for the same seat wait here")
s=s[:a]+'''  /** All seats of the event, the same for every user. Nobody's own seats are marked in here. */
  findSeats(tx: Tx, eventId: string): Promise<SeatOnMap[]> {
    return tx.query(
      `SELECT id AS "seatId", section, row, number, CASE status WHEN 'releasing' THEN 'held' ELSE status END AS status
       FROM seats WHERE event_id = $1 ORDER BY section, row, number`,
      [eventId],
    );
  }

  /**
   * Every seat that a hold of this user has ever had, as the user sees it now. The holds that are over matter too:
   * their seats have changed because of this user. Reads the tables of the holds module, to find "mine".
   */
  findSeatsOfUser(tx: Tx, eventId: string, userId: string): Promise<Pick<SeatOnMap, 'seatId' | 'status'>[]> {
    return tx.query(
      `SELECT s.id AS "seatId",
              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
                   WHEN s.status = 'releasing' THEN 'held'
                   ELSE s.status END AS status
       FROM seats s
       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
       LEFT JOIN holds h ON h.id = hs.hold_id
       WHERE s.event_id = $1 AND s.id IN (
         SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
         WHERE holds.event_id = $1 AND holds.user_id = $2)`,
      [eventId, userId],
    );
  }

'''+s[b:]
open(p,'w').write(s)
p='server/src/modules/events/presentation/events.controller.ts'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
sub("import { SeatRepository } from '../infrastructure/seat.repository';\nimport type { SeatOnMap } from '../domain/seat';\n","import { SeatMapService } from '../application/seat-map.service';\nimport type { SeatOnMap } from '../domain/seat';\n")
sub("/** Only reads, one statement each, so there is no use case in between. */\n","")
sub("    @Inject(SeatRepository) private readonly seats: SeatRepository,\n","    @Inject(SeatMapService) private readonly seatMaps: SeatMapService,\n")
sub("  async seatMap(","  seatMap(")
sub("    const seats = await this.seats.findSeatMap(this.db, eventId, userId);\n    if (seats.length === 0) throw eventNotFound();\n    return seats;\n","    return this.seatMaps.getSeatMap(eventId, userId);\n")
open(p,'w').write(s)
p='server/src/modules/events/events.module.ts'; s=open(p).read()
sub("import { EventRepository }","import { SeatMapService } from './application/seat-map.service';\nimport { EventRepository }")
sub("@Module({ providers: repositories, exports: repositories })","@Module({ providers: [...repositories, SeatMapService], exports: [...repositories, SeatMapService] })")
open(p,'w').write(s)
EOF
cat server/src/modules/events/presentation/events.controller.ts; cd server && node_modules/.bin/tsc --noEmit && node_modules/.bin/eslint --max-warnings 0 . && echo clean; cd ..; LOAD=1 $S/check.sh reads $PWD; grep -vE '^\s*at ' $S/run/reads/test.log | grep -A14 '●' | head -60
```
Result:

```
import { Controller, Get, Inject, Param } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';
import { Database } from '../../../infrastructure/database/database';
import { EventRepository, type EventDetails } from '../infrastructure/event.repository';
import { SeatMapService } from '../application/seat-map.service';
import type { SeatOnMap } from '../domain/seat';

@Controller('events/:eventId')
export class EventsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SeatMapService) private readonly seatMaps: SeatMapService,
  ) {}

  @Get()
  async event(@UserId() _userId: string, @Param('eventId') eventId: string): Promise<EventDetails> {
    const event = await this.events.findDetails(this.db, eventId);
    if (!event) throw eventNotFound();
    return event;
  }

  @Get('seats')
  seatMap(@UserId() userId: string, @Param('eventId') eventId: string): Promise<SeatOnMap[]> {
    return this.seatMaps.getSeatMap(eventId, userId);
  }
}
clean
FAIL test/seat-map.test.ts
T2: the confirm won 25 runs, the expiry won 25
FAIL test/seat-map.test.ts
Test Suites: 1 failed, 21 passed, 22 total
Tests:       1 failed, 202 passed, 203 total
Time:        24.152 s
  ● a query that failed is not kept
SERVER TESTS FAILED (/scratch/run/reads/test.log)
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 396;Double bookings (from the database) 0;95th percentile response time 414 ms;
Seats booked 391;Double bookings (from the database) 0;95th percentile response time 417 ms;
exit 1
  ● a query that failed is not kept

    expect(received).toBe(expected) // Object.is equality

    Expected: 200
    Received: 500

      111 |     await gate.open();
      112 |   }
    > 113 |   expect((await getMap(sara)).status).toBe(200);
          |                                       ^
      114 | });
      115 |
      116 | test('an event that does not exist is not kept either', async () => {

--
  ● a query that failed is not kept

    expect(received).toBe(expected) // Object.is equality

    Expected: 200
    Received: 500

      111 |     await gate.open();
      112 |   }
    > 113 |   expect((await getMap(sara)).status).toBe(200);
          |                                       ^
      114 | });
      115 |
      116 | test('an event that does not exist is not kept either', async () => {
```

</details>

*13:04: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

<details><summary><code>13:05</code> Bash: Repeat the failing test ten times and read the API's log</summary>

```
cd /scratch/wt/reads && S=/scratch; KEEP=1 SKIP_WEB=1 $S/check.sh reads $PWD seat-map | grep -E 'Tests:|●'; cd $S/run/reads
flock $S/stack.lock bash -c 'for i in 1 2 3 4 5 6 7 8 9 10; do docker compose -p sb-reads --profile test run --rm -T test npm test -- seat-map -t "not kept" 2>&1 | grep -E "^Tests:|●.*kept" | sort -u | tr "\n" " "; echo; done'
rtk proxy docker logs sb-reads-api-1-1 2>&1 | grep -E 'ERROR|rror:|at ' | grep -vE 'node:internal' | cut -c1-170 | tail -30
```
Result:

```
Tests:       6 passed, 6 total
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
Tests:       4 skipped, 2 passed, 6 total 
      at async PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:197:25)
      at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
      at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
[Nest] 7  - 12/26/2026, 1:08:00 PM   ERROR [Api] QueryFailedError: terminating connection due to administrator command
    at PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:232:19)
    at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
    at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
  driverError: error: terminating connection due to administrator command
      at /app/node_modules/pg/lib/client.js:694:17
      at async PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:197:25)
      at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
      at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
[Nest] 7  - 12/26/2026, 1:08:02 PM   ERROR [Api] QueryFailedError: terminating connection due to administrator command
    at PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:232:19)
    at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
    at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
  driverError: error: terminating connection due to administrator command
      at /app/node_modules/pg/lib/client.js:694:17
      at async PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:197:25)
      at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
      at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
[Nest] 7  - 12/26/2026, 1:08:03 PM   ERROR [Api] QueryFailedError: terminating connection due to administrator command
    at PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:232:19)
    at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
    at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
  driverError: error: terminating connection due to administrator command
      at /app/node_modules/pg/lib/client.js:694:17
      at async PostgresQueryRunner.query (/app/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js:197:25)
      at async DataSource.query (/app/node_modules/typeorm/data-source/DataSource.js:373:20)
      at async SeatMapService.readSeats (/app/dist/modules/events/application/seat-map.service.js:58:23) {
```

</details>

<details><summary><code>13:08</code> Bash: Kill waiting connections 150 times on the old and new version and look at the next request</summary>

```
S=/scratch; cat > $S/reads-kill.js <<'EOF'
// Kills the connection of a waiting map request again and again, and asks one more time as soon as the 500 arrives.
const { Pool } = require('/app/node_modules/pg'); const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 }); const API = 'http://api-1:3000/events/summer-concert';
const get = async (path) => { const r = await fetch(API + path, { headers: { 'X-User-Id': 'x' } }); await r.arrayBuffer(); return r.status; };
(async () => { for (const next of ['/seats', '']) { const seen = {}; let odd = 0;
  for (let i = 0; i < 150; i++) { const gate = await db.connect(); await gate.query('BEGIN'); await gate.query('LOCK TABLE seats IN ACCESS EXCLUSIVE MODE');
    const failing = get('/seats'); let pids = []; while (!pids.length) pids = (await db.query(`SELECT pid FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`)).rows;
    await db.query('SELECT pg_terminate_backend($1)', [pids[0].pid]); await gate.query('COMMIT'); gate.release();
    if ((await failing) !== 500) { odd++; continue; } const s = await get(next); seen[s] = (seen[s] ?? 0) + 1; await new Promise((r) => setTimeout(r, 20)); }
  console.log(`next request ${next || '/events/:id'}:`, JSON.stringify(seen), 'first one not a 500:', odd); } await db.end(); })().catch((e) => { console.error(e); process.exit(1); });
EOF
for p in rbefore reads; do echo "== $p"; flock $S/stack.lock docker run --rm --network sb-${p}_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/reads-kill.js:/app/k.js:ro sb-$p-server node k.js; for a in 1; do rtk proxy docker logs sb-$p-api-1-1 2>&1 | grep -oE '(QueryFailedError|Error): [^[]{5,90}' | sort | uniq -c; done; done
grep -nE "release|onErrorCallback|removeListener" /scratch/wt/reads/server/node_modules/typeorm/driver/postgres/PostgresQueryRunner.js | head -20
```
Result:

```
== rbefore
next request /seats: {"200":49,"500":101} first one not a 500: 0
next request /events/:id: {"200":22,"500":128} first one not a 500: 0
    229 Error: Error: Connection terminated unexpectedly
    300 Error: error: terminating connection due to administrator command
    229 QueryFailedError: Connection terminated unexpectedly
    300 QueryFailedError: terminating connection due to administrator command
== reads
next request /seats: {"200":26,"500":124} first one not a 500: 0
next request /events/:id: {"200":12,"500":138} first one not a 500: 0
    262 Error: Error: Connection terminated unexpectedly
    311 Error: error: terminating connection due to administrator command
    262 QueryFailedError: Connection terminated unexpectedly
    311 QueryFailedError: terminating connection due to administrator command
58:                .then(([connection, release]) => {
61:                const onErrorCallback = (err) => this.releasePostgresConnection(err);
62:                this.releaseCallback = (err) => {
63:                    this.databaseConnection.removeListener("error", onErrorCallback);
64:                    release(err);
66:                this.databaseConnection.on("error", onErrorCallback);
74:                .then(([connection, release]) => {
77:                const onErrorCallback = (err) => this.releasePostgresConnection(err);
78:                this.releaseCallback = (err) => {
79:                    this.databaseConnection.removeListener("error", onErrorCallback);
80:                    release(err);
82:                this.databaseConnection.on("error", onErrorCallback);
89:     * Release a connection back to the pool, optionally specifying an Error to release with.
94:    async releasePostgresConnection(err) {
99:        if (this.releaseCallback) {
100:            this.releaseCallback(err);
101:            this.releaseCallback = undefined;
110:     * You cannot use query runner methods once its released.
112:    release() {
113:        return this.releasePostgresConnection();
```

</details>

<details><summary><code>13:10</code> Bash: Fix the test, check that it notices two deliberate mistakes, then run the full check</summary>

```
cd /scratch/wt/reads && S=/scratch && python3 - <<'EOF'
p='server/test/seat-map.test.ts'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
sub("""    await db.query(
      `SELECT pg_terminate_backend(pid) FROM""","""    // Only cancels the query. After a killed connection, the next request could fail for another reason: the
    // connection pool can hand out the dead connection once more.
    await db.query(
      `SELECT pg_cancel_backend(pid) FROM""")
sub("expect((await failing).status).toBe(500);","expect((await failing).status).toBeGreaterThanOrEqual(500);")
open(p,'w').write(s)
EOF
cd $S/run/rbefore && docker compose -p sb-reads -f $S/run/reads/docker-compose.yml --profile test down -v >/dev/null 2>&1; cd $S/wt/reads
# does this test notice a copy that keeps failures? 
rm -rf $S/mut-reads && mkdir $S/mut-reads && git ls-files -co --exclude-standard | tar cf - -T - | tar xf - -C $S/mut-reads
python3 - <<'EOF'
p='/scratch/mut-reads/server/src/modules/events/application/seat-map.service.ts'; s=open(p).read()
a="copy.then(() => setTimeout(forget, COPY_MS - (performance.now() - start)).unref(), forget);"; assert a in s
s=s.replace(a,"const later = () => setTimeout(forget, COPY_MS - (performance.now() - start)).unref(); copy.then(later, later);"); open(p,'w').write(s)
EOF
SKIP_WEB=1 $S/check.sh rmutkeep $S/mut-reads seat-map
python3 - <<'EOF'
p='/scratch/mut-reads/server/src/modules/events/application/seat-map.service.ts'; s=open(p).read()
a="status: newer.get(seat.seatId) ?? seat.status"; assert a in s
s=s.replace(a,"status: newer.get(seat.seatId) === 'mine' ? 'mine' as const : seat.status"); open(p,'w').write(s)
EOF
echo "--- also: only 'mine' laid over the copy"; SKIP_WEB=1 $S/check.sh rmutmine $S/mut-reads seat-map
echo "--- the real one"; LOAD=1 $S/check.sh reads $PWD
```
Result:

```
FAIL test/seat-map.test.ts
Test Suites: 1 failed, 1 total
Tests:       2 failed, 4 passed, 6 total
Time:        0.99 s
  ● an event that does not exist is not kept either
  ● a query that failed is not kept
SERVER TESTS FAILED (/scratch/run/rmutkeep/test.log)
exit 1
--- also: only 'mine' laid over the copy
FAIL test/seat-map.test.ts
Test Suites: 1 failed, 1 total
Tests:       3 failed, 3 passed, 6 total
Time:        0.941 s
  ● an event that does not exist is not kept either
  ● a query that failed is not kept
  ● a user's own changes show at once, also while everyone else still gets the older copy
SERVER TESTS FAILED (/scratch/run/rmutmine/test.log)
exit 1
--- the real one
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 22 passed, 22 total
Tests:       203 passed, 203 total
Time:        21.933 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 386;Double bookings (from the database) 0;95th percentile response time 391 ms;
Seats booked 386;Double bookings (from the database) 0;95th percentile response time 427 ms;
exit 0
```

</details>

<details><summary><code>13:12</code> Bash: Run all tests with a copy that lives 60 seconds, then measure the old and new seat map alternately</summary>

```
cd /scratch/wt/reads && S=/scratch && git add -A && git status --short
git ls-files | tar cf - -T - | tar xf - -C $S/mut-reads && sed -i 's/^const COPY_MS = 500;/const COPY_MS = 60_000;/' $S/mut-reads/server/src/modules/events/application/seat-map.service.ts && grep -n "COPY_MS =" $S/mut-reads/server/src/modules/events/application/seat-map.service.ts
echo "--- copies live for 60 seconds"; SKIP_WEB=1 $S/check.sh rmut60 $S/mut-reads
cat > $S/reads-measure.js <<'EOF'
// Many users ask for the seat map at the same moment, in rounds one second apart like the page does it.
const { Pool } = require('/app/node_modules/pg'); const { randomUUID } = require('crypto'); const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
(async () => { const id = 'map-' + randomUUID();
  await db.query(`INSERT INTO events VALUES ($1,'x',now(),'UTC')`, [id]); await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest('{A,B,C,D,E}'::text[])`, [id]);
  await db.query(`INSERT INTO seats (event_id,id,section,row,number) SELECT $1, s||'-'||r||'-'||n, s, r, n FROM unnest('{A,B,C,D,E}'::text[]) s, generate_series(1,10) r, generate_series(1,10) n`, [id]);
  const users = Number(process.env.USERS), rounds = Number(process.env.ROUNDS), ms = []; let bad = 0;
  for (let r = 0; r <= rounds; r++) { const start = performance.now();
    await Promise.all(Array.from({ length: users }, async (_, i) => { const t = performance.now(); const a = await fetch(`http://proxy:8080/events/${id}/seats`, { headers: { 'X-User-Id': `u${i}-${id}` } }); await a.arrayBuffer(); if (a.status !== 200) bad++; if (r) ms.push(performance.now() - t); }));
    await new Promise((f) => setTimeout(f, Math.max(0, 1000 - (performance.now() - start)))); }
  ms.sort((a, b) => a - b); console.log(`half within ${Math.round(ms[ms.length >> 1])} ms, 95% within ${Math.round(ms[Math.ceil(ms.length * 0.95) - 1])} ms, not 200: ${bad}`); await db.end(); })().catch((e) => { console.error(e); process.exit(1); });
EOF
(KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh reads $PWD | tail -1)
cat > $S/reads-cpu.sh <<'EOF'
#!/bin/bash
S=/scratch; exec 9> $S/stack.lock; flock 9
use() { for c in "$@"; do docker exec $c awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat; done | awk '{s+=$1} END {printf "%d", s/1000}'; }
one() { A="sb-$1-api-1-1 sb-$1-api-2-1"; D=sb-$1-postgres-1; a=$(use $A); d=$(use $D)
  r=$(docker run --rm --network sb-$1_default -e USERS=$2 -e ROUNDS=$3 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/reads-measure.js:/app/m.js:ro sb-$1-server node m.js)
  echo "$2 users, $1: APIs $(( $(use $A) - a )) ms CPU, Postgres $(( $(use $D) - d )) ms CPU; $r"; }
for n in "50 6" "1000 4"; do one rbefore $n; one reads $n; one reads $n; one rbefore $n; done
EOF
chmod +x $S/reads-cpu.sh; $S/reads-cpu.sh
```
Result:

```
M  SPEC.md
A  server/src/modules/events/application/seat-map.service.ts
M  server/src/modules/events/events.module.ts
M  server/src/modules/events/infrastructure/seat.repository.ts
M  server/src/modules/events/presentation/events.controller.ts
A  server/test/seat-map.test.ts
8:const COPY_MS = 60_000;
--- copies live for 60 seconds
FAIL test/seat-map.test.ts (10.22 s)
T2: the confirm won 24 runs, the expiry won 26
FAIL test/seat-map.test.ts (10.22 s)
Test Suites: 1 failed, 21 passed, 22 total
Tests:       1 failed, 202 passed, 203 total
Time:        28.633 s
  ● someone else's change shows within 2 seconds
SERVER TESTS FAILED (/scratch/run/rmut60/test.log)
exit 1
exit 0
Command was moved to the background (ID: bwrh63ea6) after running for 180s. Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>13:15</code> Bash: Update two document lines, and read the files for the next fix</summary>

```
cd /scratch/wt/reads && python3 - <<'EOF'
def sub(p,a,b):
    s=open(p).read(); assert s.count(a)==1,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b))
sub('README.md','1. Make the seat map the same for everyone, cache it, and send only the changes.','1. Send only the changes of the seat map, instead of the whole map every second.')
sub('DESIGN.md','1. **Seat map:** remove `mine` from it, because the page already knows the user\'s own seats from `/me`. Then the map is the same for everyone and can be cached for a second, for example in a CDN. After that, send only the changes, with server-sent events.','1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user\'s own seats from `/me`. Then a CDN can send the same map to everyone. After that, send only the changes, with server-sent events.')
EOF
git diff --stat | cat; cat server/src/api.module.ts | tail -12; cat server/src/common/http/current-user.decorator.ts | head -8; cat web/features/booking/api/booking-api.ts web/features/booking/hooks/use-booking.ts web/features/waitlist/components/waitlist.tsx web/shared/api-client.ts | head -190; cat web/features/booking/components/booking-page.tsx | sed -n 1,75p; cat /scratch/tasks | tail -9
```
Result:

```
 DESIGN.md | 2 +-
 README.md | 2 +-
 2 files changed, 2 insertions(+), 2 deletions(-)
import { HealthController } from './modules/health/presentation/health.controller';
import { HoldsModule } from './modules/holds/holds.module';
import { HoldsController } from './modules/holds/presentation/holds.controller';
import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';
import { WaitlistModule } from './modules/waitlist/waitlist.module';

/** The controllers are listed here and not in their modules, because the worker uses the same modules without HTTP. */
@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, EventsModule, HoldsModule, WaitlistModule, AccountModule],
  controllers: [HealthController, EventsController, HoldsController, AccountController, WaitlistController],
})
export class ApiModule {}
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { invalidRequest } from '../domain-error';
import { MAX_USER_ID_LENGTH } from '../../config/rules';

/** The user's name from the X-User-Id header. */
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const userId = decode(context.switchToHttp().getRequest<Request>().header('x-user-id') ?? '').trim();
import { call } from '../../../shared/api-client.ts';

const EVENT_ID = 'summer-concert';

export interface Seat {
  seatId: string;
  section: string;
  row: number;
  number: number;
  status: 'free' | 'held' | 'booked' | 'mine';
}
export interface EventInfo {
  name: string;
  startsAt: string;
  timezone: string;
  sections: string[];
}
export interface WaitlistEntry {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting' | 'offered';
  position: number | null;
  offer: { status: 'active' | 'expired' } | null;
}
export interface Me {
  activeHold: { holdId: string; seatIds: string[]; expiresAt: string; fromWaitlist: boolean } | null;
  bookings: { bookingId: string; seatIds: string[] }[];
  waitlist: WaitlistEntry[];
  serverTime: string;
}

export const getEvent = (user: string) => call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`);
export const getSeats = (user: string) => call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`);
export const getMe = (user: string) => call<Me>(user, 'GET', '/me');

/** `key` is the Idempotency-Key. It makes sending the same request again safe. */
export const holdSeats = (user: string, seatIds: string[], key: string) =>
  call(user, 'POST', `/events/${EVENT_ID}/holds`, { body: { seatIds }, key });
export const confirmHold = (user: string, holdId: string, key: string) =>
  call(user, 'POST', `/holds/${holdId}/confirm`, { key });
export const cancelHold = (user: string, holdId: string) => call(user, 'DELETE', `/holds/${holdId}`);

export const joinWaitlist = (user: string, section: string, count: number) =>
  call(user, 'POST', `/events/${EVENT_ID}/waitlist`, { body: { section, count } });
export const leaveWaitlist = (user: string, entryId: string) => call(user, 'DELETE', `/waitlist/${entryId}`);
import { useCallback, useEffect, useRef, useState } from 'react';
[... 187 lines cut ...]
      <p>{eventTime(event.startsAt, event.timezone, viewerZone, language)}</p>

      <div className="now">
        {problem && <ProblemMessage language={language} {...problem} />}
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
          <SelectionPanel language={language} selected={selected} busy={busy} onHold={holdSelected} />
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
Test Suites: 1 failed, 21 passed, 22 total
Tests:       1 failed, 202 passed, 203 total
Time:        28.633 s
  ● someone else's change shows within 2 seconds
SERVER TESTS FAILED (/scratch/run/rmut60/test.log)
exit 1
exit 0
50 users, rbefore: APIs 811 ms CPU, Postgres 575 ms CPU; half within 13 ms, 95% within 21 ms, not 200: 0
50 users, reads: APIs 549 ms CPU, Postgres 375 ms CPU; half within 15 ms, 95% within 25 ms, not 200: 0
```

</details>

<details><summary><code>13:16</code> Bash: Commit fix 10, then write the spec and the failing tests for fix 11</summary>

```
cd /scratch/wt/reads && git add -A && git commit -q -m "Share the seat map between requests

Each API reads the map of an event at most about twice a second. A user's own
seats are read fresh and laid over this copy.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c fix-11-rules-endpoint && git log --oneline -2 | cat
grep -nE "web/|6 seats|MAX_|rules" README.md SPEC.md | head -20; grep -nE "X-User-Id|/health|header" /project/TASK.md | head
node -e "
for (const l of ['en-GB','ar-JO-u-nu-latn']) console.log([1,2,5,10,11,15,100].map(n=>new Intl.NumberFormat(l,{style:'unit',unit:'minute',unitDisplay:'long'}).format(n)).join(' | '));
console.log([1,2,3,6,10,11,99,100].map(n=>n+':'+new Intl.PluralRules('ar').select(n)).join(' '))"
python3 - <<'EOF'
def sub(p,a,b):
    s=open(p).read(); assert s.count(a)==1,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b))
sub('SPEC.md','not in constraints. Changing a rule then needs no migration.','not in constraints. Changing a rule then needs no migration. The page has no copy of the seat limit and the hold time: it gets both from `GET /rules`.')
sub('SPEC.md','- **Extra error codes:**','- **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.\n- **Extra error codes:**')
sub('SPEC.md','- **Languages:** all texts','- **Rules:** the page asks for `/rules` once, together with the event, and shows the seats only when it has both. If that fails, it shows the error and asks again a second later. It never shows a number that could be wrong.\n- **Languages:** all texts')
p='web/test/texts.test.ts'; s=open(p).read()
s+='''
test('the seat limit in the text comes from the API, with the right words for the number', () => {
  assert.equal(texts.en.choose(6), 'Choose up to 6 free seats.');
  assert.equal(texts.en.choose(1), 'Choose one free seat.');
  assert.equal(texts.ar.choose(6), 'اختر حتى 6 مقاعد متاحة.');
  assert.equal(texts.ar.choose(1), 'اختر مقعدًا واحدًا متاحًا.');
  assert.equal(texts.ar.choose(2), 'اختر حتى مقعدين متاحين.');
  assert.equal(texts.ar.choose(12), 'اختر حتى 12 مقعدًا متاحًا.');
});

test('the hold time in the text comes from the API too, and is left out if it is not known', () => {
  const expired = (language: 'en' | 'ar', holdMinutes?: number) => explain(language, { code: 'HOLD_EXPIRED' }, holdMinutes);
  assert.match(expired('en', 10), /A hold lasts 10 minutes\\.$/);
  assert.match(expired('en', 1), /A hold lasts 1 minute\\.$/);
  assert.match(expired('ar', 10), /مدة الحجز 10 دقائق\\.$/);
  assert.match(expired('ar', 15), /مدة الحجز 15 دقيقة\\.$/);
  assert.match(expired('ar', 2), /مدة الحجز دقيقتان\\.$/);
  for (const language of ['en', 'ar'] as const) assert.doesNotMatch(expired(language), /\\d|undefined/);
});

test('no text has a number of its own, so a changed rule can never be shown wrong', () => {
  for (const language of ['en', 'ar'] as const) {
    for (const [name, label] of Object.entries(texts[language])) {
      if (typeof label === 'string') assert.doesNotMatch(label, /\\d/, name);
    }
    const withoutNumbers = CODES.filter((code) => code !== 'RATE_LIMITED');
    for (const code of withoutNumbers) assert.doesNotMatch(explain(language, { code }), /\\d/, code);
  }
});
'''
open(p,'w').write(s)
open('server/test/rules.test.ts','w').write('''import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from '../src/config/rules';
import { PROXY, send } from './support/api';

test('GET /rules gives the page its numbers, without a user, because they are the same for everyone', async () => {
  const reply = await send('GET', `${PROXY}/rules`);
  expect({ status: reply.status, text: reply.text }).toEqual({ status: 200, text: '{"maxSeatsPerHold":6,"holdMinutes":10}' });
  expect(reply.body).toEqual({ maxSeatsPerHold: MAX_SEATS_PER_HOLD, holdMinutes: HOLD_MINUTES });
});
''')
EOF
cd web && node --test 2>&1 | grep -E '^✖|^ℹ (tests|pass|fail)|Expected|TypeError|did not|AssertionError' | sort | uniq -c | head -20; cat /scratch/tasks | tail -8
```
Result:

```
d5cc788 Share the seat map between requests
04e0c34 Enforce the layers and document the structure
README.md:90:| All numbers from the rules, such as 10 minutes and 6 seats | `config/rules.ts` |
README.md:102:- `domain/`: rules and types in plain TypeScript, without a database or HTTP.
README.md:133:- **Automated browser tests:** the page's logic has tests, but the page itself was checked by hand in a real browser. I spent the time on the race conditions, because those rules matter most.
SPEC.md:3:How the service keeps rules R1 to R10. The reasons behind the choices are in [DECISIONS.md](DECISIONS.md) (D1 to D14).
SPEC.md:63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration.
[7 lines of the task file removed]
101:GET /health
[1 lines of the task file removed]
1 minute | 2 minutes | 5 minutes | 10 minutes | 11 minutes | 15 minutes | 100 minutes
دقيقة | دقيقتان | 5 دقائق | 10 دقائق | 11 دقيقة | 15 دقيقة | 100 دقيقة
1:one 2:two 3:few 6:few 10:few 11:many 99:many 100:other
      2   name: 'AssertionError'
      1   name: 'TypeError'
      1     The input did not match the regular expression /A hold lasts 10 minutes\.$/. Input:
50 users, reads: APIs 554 ms CPU, Postgres 374 ms CPU; half within 9 ms, 95% within 15 ms, not 200: 0
50 users, rbefore: APIs 725 ms CPU, Postgres 571 ms CPU; half within 14 ms, 95% within 21 ms, not 200: 0
1000 users, rbefore: APIs 3141 ms CPU, Postgres 3734 ms CPU; half within 136 ms, 95% within 230 ms, not 200: 0
1000 users, reads: APIs 2011 ms CPU, Postgres 1996 ms CPU; half within 91 ms, 95% within 149 ms, not 200: 0
1000 users, reads: APIs 1888 ms CPU, Postgres 1987 ms CPU; half within 90 ms, 95% within 146 ms, not 200: 0
1000 users, rbefore: APIs 3054 ms CPU, Postgres 3758 ms CPU; half within 124 ms, 95% within 228 ms, not 200: 0

[exited with code 0]
```

</details>

<details><summary><code>13:16</code> Bash: Read the page's texts, rules and tests</summary>

```
cd /scratch/wt/reads && git status --short | cat; echo; cat web/shared/rules.ts web/shared/problems.ts web/shared/texts.ts web/test/texts.test.ts; ls web/test web/shared web/features/*/*
```
Result:

```
 M SPEC.md
 M web/test/texts.test.ts
?? server/test/rules.test.ts
/** The page's own copies of two rules. The API checks them in any case (server/src/config/rules.ts). */
export const MAX_SEATS = 6;
export const MAX_NAME_LENGTH = 50;
import { LOCALES, type Language } from './time.ts';

/** Why a request failed. */
export interface Problem {
  code: string;
  unavailable?: string[];
  waitSeconds?: number;
}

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
    ACTIVE_HOLD_EXISTS: 'You already have a hold. Confirm or cancel it first.',
    IDEMPOTENCY_KEY_REUSED: 'This does not match the request sent before. Please try again.',
    RATE_LIMITED: (problem) => `Too many tries. You can try again in ${wait('en', problem.waitSeconds)}.`,
    HOLD_NOT_FOUND: 'This hold does not exist, or it belongs to someone else.',
    HOLD_EXPIRED: 'The 10 minutes are over. Your hold expired and the seats were released.',
    HOLD_NOT_ACTIVE: 'This hold was already confirmed or cancelled, or its time is over.',
    ALREADY_ON_WAITLIST: 'You are already on the waitlist for this section.',
    EVENT_NOT_FOUND: 'This event does not exist.',
    ENTRY_NOT_FOUND: 'This place on the waitlist does not exist.',
    ENTRY_NOT_WAITING: 'You already got an offer for this place on the waitlist.',
    INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
    NO_ANSWER: 'No answer from the server. Check your connection and try again.',
  },
  ar: {
    INVALID_REQUEST: 'هذا الطلب غير صالح. تحقق من اسمك واختيارك ثم حاول مرة أخرى.',
    SEAT_UNAVAILABLE: (problem) => `سبقك شخص آخر. لم تعد متاحة: ${seatList(problem)}. لم يُحجز أي مقعد، فاختر من جديد.`,
    ACTIVE_HOLD_EXISTS: 'لديك حجز مؤقت بالفعل. أكّده أو ألغه أولًا.',
    IDEMPOTENCY_KEY_REUSED: 'هذا الطلب لا يطابق الطلب السابق. حاول مرة أخرى.',
    RATE_LIMITED: (problem) => `محاولات كثيرة. يمكنك المحاولة مرة أخرى بعد ${wait('ar', problem.waitSeconds)}.`,
    HOLD_NOT_FOUND: 'هذا الحجز المؤقت غير موجود، أو يخص شخصًا آخر.',
    HOLD_EXPIRED: 'انتهت الدقائق العشر. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.',
    HOLD_NOT_ACTIVE: 'هذا الحجز المؤقت مؤكد أو ملغى بالفعل، أو انتهت مدته.',
    ALREADY_ON_WAITLIST: 'أنت بالفعل في قائمة الانتظار لهذا القسم.',
    EVENT_NOT_FOUND: 'هذه الفعالية غير موجودة.',
    ENTRY_NOT_FOUND: 'هذا الدور في قائمة الانتظار غير موجود.',
    ENTRY_NOT_WAITING: 'حصلت بالفعل على عرض مقابل هذا الدور في قائمة الانتظار.',
    INTERNAL_ERROR: 'حدث خطأ من جهتنا. حاول مرة أخرى.',
    NO_ANSWER: 'لا يوجد رد من الخادم. تحقق من اتصالك ثم حاول مرة أخرى.',
  },
};

/** A clear message for an error code. An unknown code gets the general message. */
export function explain(language: Language, problem: Problem): string {
  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR;
  return typeof message === 'function' ? message(problem) : message;
}
import type { Language } from './time.ts';

const en = {
  title: 'Seat booking',
  otherLanguage: 'العربية',
  name: 'Your name',
[... 144 lines cut ...]
  assert.match(expired('ar', 10), /مدة الحجز 10 دقائق\.$/);
  assert.match(expired('ar', 15), /مدة الحجز 15 دقيقة\.$/);
  assert.match(expired('ar', 2), /مدة الحجز دقيقتان\.$/);
  for (const language of ['en', 'ar'] as const) assert.doesNotMatch(expired(language), /\d|undefined/);
});

test('no text has a number of its own, so a changed rule can never be shown wrong', () => {
  for (const language of ['en', 'ar'] as const) {
    for (const [name, label] of Object.entries(texts[language])) {
      if (typeof label === 'string') assert.doesNotMatch(label, /\d/, name);
    }
    const withoutNumbers = CODES.filter((code) => code !== 'RATE_LIMITED');
    for (const code of withoutNumbers) assert.doesNotMatch(explain(language, { code }), /\d/, code);
  }
});
booking-api.ts  1.7K
booking-page.tsx  3.8K
bookings-list.tsx  635B
hold-panel.tsx  1.2K
problem-message.tsx  729B
seat-ids.tsx  287B
seat-map.tsx  1.4K
selection-panel.tsx  875B
use-booking-actions.ts  2.5K
use-booking.ts  2.4K
use-now.ts  371B
attempt.ts  932B
ran-out.ts  507B
name-form.tsx  853B
use-profile.ts  1.2K
waitlist.tsx  1.7K
api-client.ts  1.6K
problems.ts  3.8K
rules.ts  168B
texts.ts  2.6K
time.ts  1.4K
attempt.test.ts  1.0K
ran-out.test.ts  1.4K
texts.test.ts  4.0K
time.test.ts  1.3K
```

</details>

<details><summary><code>13:16</code> Bash: Read the components, the rules file, the layer rules and the proxy routes</summary>

```
cd /scratch/wt/reads && cat web/features/booking/components/seat-map.tsx web/features/booking/components/selection-panel.tsx web/features/booking/components/problem-message.tsx web/features/booking/hooks/use-booking-actions.ts; sed -n 75,130p web/features/booking/components/booking-page.tsx; cat server/src/config/rules.ts server/src/modules/health/presentation/health.controller.ts server/eslint.config.mjs; grep -rn "MAX_SEATS\|MAX_NAME" web --include='*.ts' --include='*.tsx' --exclude-dir=node_modules --exclude-dir=.next; grep -nE "health|location|rules" proxy/* web/next.config.ts
```
Result:

```
import { MAX_SEATS } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import type { Seat } from '../api/booking-api.ts';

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
import { MAX_SEATS } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import { SeatIds } from './seat-ids.tsx';

interface SelectionPanelProps {
  language: Language;
  selected: string[];
  busy: boolean;
  onHold: () => void;
}

/** Shows the chosen seats and the Hold button, while the user has no hold. */
export function SelectionPanel({ language, selected, busy, onHold }: SelectionPanelProps) {
  const t = texts[language];
  return (
    <section className="panel">
      {selected.length === 0 ? (
        t.choose
      ) : (
        <>
          {t.selected} ({selected.length}/{MAX_SEATS}): <SeatIds ids={selected} />
        </>
      )}{' '}
      <button onClick={onHold} disabled={busy || selected.length === 0}>
        {t.hold}
      </button>
[... 225 lines cut ...]
    rules: { 'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read settings in src/config/config.ts.' }] },
  },
  // The layers. If one of these rules is in the way, the code is probably in the wrong file.
  { files: ['src/worker/**/*.ts'], rules: noImports(HTTP) },
  {
    files: ['src/common/**/*.ts', 'src/config/**/*.ts', 'src/infrastructure/**/*.ts'],
    ignores: ['src/infrastructure/database/**'],
    rules: noImports(layers('modules|worker', 'This is used by every module, so it must not know any of them.')),
  },
  ...moduleRules,
  {
    files: ['src/modules/**/*.ts', 'src/worker/**/*.ts'],
    ignores: ['src/modules/*/infrastructure/**', 'src/modules/health/**'],
    rules: {
      'no-restricted-syntax': ['error', { selector: "CallExpression[callee.property.name='query']", message: 'SQL belongs in a repository.' }],
    },
  },
  {
    files: ['src/modules/*/infrastructure/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.property.name=/^(transaction|snapshot)$/]", message: 'The use case opens the transaction and passes it in.' },
      ],
    },
  },
  // The tests and the load script read answers and rows of any shape.
  { files: ['test/**/*.ts', 'tools/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
web/shared/rules.ts:2:export const MAX_SEATS = 6;
web/shared/rules.ts:3:export const MAX_NAME_LENGTH = 50;
web/features/booking/components/seat-map.tsx:1:import { MAX_SEATS } from '../../../shared/rules.ts';
web/features/booking/components/seat-map.tsx:34:            disabled={!canSelect || status !== 'free' || (!isSelected && selected.length >= MAX_SEATS)}
web/features/booking/components/selection-panel.tsx:1:import { MAX_SEATS } from '../../../shared/rules.ts';
web/features/booking/components/selection-panel.tsx:22:          {t.selected} ({selected.length}/{MAX_SEATS}): <SeatIds ids={selected} />
web/features/waitlist/components/waitlist.tsx:2:import { MAX_SEATS } from '../../../shared/rules.ts';
web/features/waitlist/components/waitlist.tsx:39:          {Array.from({ length: MAX_SEATS }, (_, i) => (
web/features/profile/components/name-form.tsx:2:import { MAX_NAME_LENGTH } from '../../../shared/rules.ts';
web/features/profile/components/name-form.tsx:16:        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_NAME_LENGTH} dir="auto" required />
proxy/default.conf:18:    location / {
```

</details>

<details><summary><code>13:16</code> Bash: See the new rules tests fail on the unchanged code</summary>

```
cd /scratch/wt/reads && S=/scratch; SKIP_WEB=1 $S/check.sh reads $PWD rules.test; grep -vE '^\s*at ' $S/run/reads/test.log | grep -A16 '●' | head -24; cd web && node --test 2>&1 | grep -E '^✖|^ℹ (tests|pass|fail)|TypeError' | sort | uniq -c
```
Result:

```
BUILD FAILED (/scratch/run/reads/build.log)
#52 1.553   Type 'String' has no call signatures.
#52 1.553 test/texts.test.ts(75,112): error TS2554: Expected 2 arguments, but got 3.
#52 ERROR: process "/bin/sh -c npm run typecheck" did not complete successfully: exit code: 2

#53 0.249 
#53 0.249 > typecheck
#53 0.249 > tsc --noEmit
#53 0.249 
#53 CANCELED
------
 > [web-test test 1/2] RUN npm run typecheck:
1.553   Type 'String' has no call signatures.
1.553 test/texts.test.ts(68,25): error TS2349: This expression is not callable.
1.553   Type 'String' has no call signatures.
1.553 test/texts.test.ts(69,25): error TS2349: This expression is not callable.
1.553   Type 'String' has no call signatures.
1.553 test/texts.test.ts(70,25): error TS2349: This expression is not callable.
1.553   Type 'String' has no call signatures.
1.553 test/texts.test.ts(71,25): error TS2349: This expression is not callable.
1.553   Type 'String' has no call signatures.
1.553 test/texts.test.ts(75,112): error TS2554: Expected 2 arguments, but got 3.
------
Dockerfile:11

--------------------

   9 |     FROM source AS test

  10 |     # node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.

  11 | >>> RUN npm run typecheck

  12 |     RUN npm run lint

  13 |     CMD ["npm", "test"]

--------------------

target web-test: failed to solve: process "/bin/sh -c npm run typecheck" did not complete successfully: exit code: 2

/usr/bin/grep: /scratch/run/reads/test.log: No such file or directory
      1   name: 'TypeError'
```

</details>

<details><summary><code>13:17</code> Bash: See the server test fail in a copy, then add the rules endpoint and use it in the page</summary>

```
cd /scratch/wt/reads && S=/scratch
rm -rf $S/red-rules && mkdir $S/red-rules && git archive HEAD | tar x -C $S/red-rules && cp server/test/rules.test.ts $S/red-rules/server/test/
(SKIP_WEB=1 $S/check.sh rred $S/red-rules rules.test > $S/run/rred.txt 2>&1; tail -8 $S/run/rred.txt; grep -vE '^\s*at ' $S/run/rred/test.log | grep -A14 '●' | head -18) &
grep -nE "GET /|/health|/me|endpoint" README.md DESIGN.md | head
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
import os
os.makedirs('server/src/modules/rules/presentation',exist_ok=True)
open('server/src/modules/rules/presentation/rules.controller.ts','w').write('''import { Controller, Get } from '@nestjs/common';
import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from '../../../config/rules';

/** The rule numbers that the page shows. Needs no X-User-Id, because the answer is the same for everyone. */
@Controller('rules')
export class RulesController {
  @Get()
  rules() {
    return { maxSeatsPerHold: MAX_SEATS_PER_HOLD, holdMinutes: HOLD_MINUTES };
  }
}
''')
sub('server/src/api.module.ts',
 ("import { WaitlistController }","import { RulesController } from './modules/rules/presentation/rules.controller';\nimport { WaitlistController }"),
 ("AccountController, WaitlistController],","AccountController, WaitlistController, RulesController],"))
sub('server/eslint.config.mjs',("  health: [],\n","  health: [],\n  rules: [],\n"))
sub('server/src/config/rules.ts',(''' * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
 * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
''',''' * The page gets the seat limit and the hold time from GET /rules. Its only own copy is the length of a name,
 * in web/shared/rules.ts.
'''))
open('web/shared/rules.ts','w').write('''/** The page's own copy of one rule. The API checks it in any case (server/src/config/rules.ts). */
export const MAX_NAME_LENGTH = 50;
''')
sub('web/shared/texts.ts',
 ("  choose: 'Choose up to 6 free seats.',","  choose: (maxSeats: number) => (maxSeats === 1 ? 'Choose one free seat.' : `Choose up to ${maxSeats} free seats.`),"),
 ("  choose: 'اختر حتى 6 مقاعد متاحة.',","  choose: chooseInArabic,"),
 ("const ar: Texts = {",'''/** Arabic has different words for 1, 2, 3 to 10, and 11 to 99 seats. */
function chooseInArabic(maxSeats: number): string {
  switch (new Intl.PluralRules('ar').select(maxSeats)) {
    case 'one':
      return 'اختر مقعدًا واحدًا متاحًا.';
    case 'two':
      return 'اختر حتى مقعدين متاحين.';
    case 'few':
      return `اختر حتى ${maxSeats} مقاعد متاحة.`;
    case 'many':
      return `اختر حتى ${maxSeats} مقعدًا متاحًا.`;
    default:
      return `اختر حتى ${maxSeats} مقعد متاح.`;
  }
}

const ar: Texts = {'''))
sub('web/shared/problems.ts',
 ('''/** "57 seconds", with the right word for the number in both languages. */
function wait(language: Language, seconds = 60): string {
  return new Intl.NumberFormat(LOCALES[language], { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(seconds);
}
''','''/** "57 seconds", with the right word for the number in both languages. */
function wait(language: Language, time = 60, unit: 'second' | 'minute' = 'second'): string {
  return new Intl.NumberFormat(LOCALES[language], { style: 'unit', unit, unitDisplay: 'long' }).format(time);
}
'''),
 ("string | ((problem: Problem) => string)>>","string | ((problem: Problem, holdMinutes?: number) => string)>>"),
 ("    HOLD_EXPIRED: 'The 10 minutes are over. Your hold expired and the seats were released.',",
  "    HOLD_EXPIRED: (_, holdMinutes) =>\n      `The time is over. Your hold expired and the seats were released.${holdMinutes ? ` A hold lasts ${wait('en', holdMinutes, 'minute')}.` : ''}`,"),
 ("    HOLD_EXPIRED: 'انتهت الدقائق العشر. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.',",
  "    HOLD_EXPIRED: (_, holdMinutes) =>\n      `انتهى الوقت. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.${holdMinutes ? ` مدة الحجز المؤقت ${wait('ar', holdMinutes, 'minute')}.` : ''}`,"),
 ('''/** A clear message for an error code. An unknown code gets the general message. */
export function explain(language: Language, problem: Problem): string {''','''/** A clear message for an error code. An unknown code gets the general message. `holdMinutes` comes from GET /rules. */
export function explain(language: Language, problem: Problem, holdMinutes?: number): string {'''),
 ("message(problem) : message","message(problem, holdMinutes) : message"))
sub('web/features/booking/api/booking-api.ts',
 ("export interface WaitlistEntry {","export interface Rules {\n  maxSeatsPerHold: number;\n  holdMinutes: number;\n}\nexport interface WaitlistEntry {"),
 ("export const getSeats =","export const getRules = (user: string) => call<Rules>(user, 'GET', '/rules');\nexport const getSeats ="))
sub('web/features/booking/hooks/use-booking.ts',
 ("import { getEvent, getMe, getSeats, type EventInfo, type Me, type Seat }","import { getEvent, getMe, getRules, getSeats, type EventInfo, type Me, type Rules, type Seat }"),
 ("  event: EventInfo;\n","  event: EventInfo;\n  rules: Rules;\n"),
 ("/** Reads the seat map and /me every second. Also gives a function to read them right now. */","/** Reads the seat map and /me every second, the event and the rules once. Also gives a function to read right now. */"),
 ("  const event = useRef<EventInfo | null>(null);\n","  const event = useRef<EventInfo | null>(null);\n  const rules = useRef<Rules | null>(null);\n"),
 ("const [info, seats, me] =","const [info, numbers, seats, me] ="),
 ("      event.current ?? getEvent(user),\n","      event.current ?? getEvent(user),\n      rules.current ?? getRules(user),\n"),
 ("event.current = info.data;\n","event.current = info.data;\n    if ('ok' in numbers && numbers.ok) rules.current = numbers.data;\n"),
 ("[info, seats, me].find","[info, numbers, seats, me].find"),
 ("if (event.current && seats.ok && me.ok)","if (event.current && rules.current && seats.ok && me.ok)"),
 ("setBooking({ event: event.current, seats:","setBooking({ event: event.current, rules: rules.current, seats:"))
sub('web/features/booking/components/seat-map.tsx',
 ("import { MAX_SEATS } from '../../../shared/rules.ts';\n",""),
 ("  selected: string[];\n","  selected: string[];\n  maxSeats: number;\n"),
 ("seats, selected, canSelect,","seats, selected, maxSeats, canSelect,"),(">= MAX_SEATS",">= maxSeats"))
sub('web/features/booking/components/selection-panel.tsx',
 ("import { MAX_SEATS } from '../../../shared/rules.ts';\n",""),
 ("  selected: string[];\n","  selected: string[];\n  maxSeats: number;\n"),
 ("language, selected, busy, onHold }","language, selected, maxSeats, busy, onHold }"),("t.choose\n","t.choose(maxSeats)\n"),("{MAX_SEATS}","{maxSeats}"))
sub('web/features/waitlist/components/waitlist.tsx',
 ("import { MAX_SEATS } from '../../../shared/rules.ts';\n",""),
 ("  freeSeats: number;\n","  freeSeats: number;\n  maxSeats: number;\n"),
 ("freeSeats, busy, onJoin, onLeave }","freeSeats, maxSeats, busy, onJoin, onLeave }"),("length: MAX_SEATS","length: maxSeats"))
sub('web/features/booking/components/problem-message.tsx',
 ("/** An error message.","interface ProblemMessageProps {\n  language: Language;\n  problem: Problem;\n  since: number;\n  /** Not known as long as the page has not loaded. */\n  holdMinutes?: number;\n}\n\n/** An error message."),
 ("{ language, problem, since }: { language: Language; problem: Problem; since: number })","{ language, problem, since, holdMinutes }: ProblemMessageProps)"),
 ("explain(language, shown)","explain(language, shown, holdMinutes)"))
sub('web/features/booking/components/booking-page.tsx',
 ("const { event, seats, me, clockOffset } = booking;","const { event, rules, seats, me, clockOffset } = booking;"),
 ("<ProblemMessage language={language} {...problem} />","<ProblemMessage language={language} {...problem} holdMinutes={rules.holdMinutes} />"),
 ("<SelectionPanel language={language} selected={selected} busy={busy} onHold={holdSelected} />",
  "<SelectionPanel\n            language={language}\n            selected={selected}\n            maxSeats={rules.maxSeatsPerHold}\n            busy={busy}\n            onHold={holdSelected}\n          />"),
 ("                selected={selected}\n                canSelect","                selected={selected}\n                maxSeats={rules.maxSeatsPerHold}\n                canSelect"),
 ("                busy={busy}\n                onJoin","                maxSeats={rules.maxSeatsPerHold}\n                busy={busy}\n                onJoin"))
p='web/test/texts.test.ts'; s=open(p).read(); assert s.count('مدة الحجز ')==3; s=s.replace('مدة الحجز ','مدة الحجز المؤقت '); open(p,'w').write(s)
sub('SPEC.md',("It never shows a number that could be wrong.","It has no numbers of its own to fall back on. A page that is already open keeps its numbers until it is loaded again."))
EOF
(cd server && node_modules/.bin/tsc --noEmit && node_modules/.bin/eslint --max-warnings 0 . && echo server clean)
(cd web && node_modules/.bin/tsc --noEmit && node_modules/.bin/eslint --max-warnings 0 . && echo web clean; rtk proxy node --test 2>&1 | grep -vE 'duration|^ℹ (suites|cancel|skip|todo)' | tail -40)
wait; git diff web/shared web/features | cat; grep -rnE "\b6\b|10 min" web/shared web/features --include='*.ts' --include='*.tsx'
```
Result:

```
README.md:120:- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
DESIGN.md:32:| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |
DESIGN.md:36:1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user's own seats from `/me`. Then a CDN can send the same map to everyone. After that, send only the changes, with server-sent events.
server clean
web clean
  ---
  type: 'test'
  ...
# Subtest: no text has a number of its own, so a changed rule can never be shown wrong
ok 20 - no text has a number of its own, so a changed rule can never be shown wrong
  ---
  type: 'test'
  ...
# (node:2549085) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///scratch/wt/reads/web/test/time.test.ts is not specified and it doesn't parse as CommonJS.
# Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
# To eliminate this warning, add "type": "module" to /scratch/wt/reads/web/package.json.
# (Use `node --trace-warnings ...` to show where the warning was created)
# Subtest: shows the start in the time of the viewer, with the time at the event in brackets
ok 21 - shows the start in the time of the viewer, with the time at the event in brackets
  ---
  type: 'test'
  ...
# Subtest: the date is also the date of the viewer, and midnight is 00:00
ok 22 - the date is also the date of the viewer, and midnight is 00:00
  ---
  type: 'test'
  ...
# Subtest: in Arabic, with the digits 0-9
ok 23 - in Arabic, with the digits 0-9
  ---
  type: 'test'
  ...
# Subtest: the countdown shows minutes and seconds, and 0:00 only when the time is over
ok 24 - the countdown shows minutes and seconds, and 0:00 only when the time is over
  ---
  type: 'test'
  ...
1..24
# tests 24
# suites 0
# pass 24
# fail 0
# cancelled 0
# skipped 0
# todo 0
FAIL test/rules.test.ts
Test Suites: 1 failed, 1 total
Tests:       1 failed, 1 total
Time:        0.214 s
  ● GET /rules gives the page its numbers, without a user, because they are the same for everyone
SERVER TESTS FAILED (/scratch/run/rred/test.log)
exit 1
  ● GET /rules gives the page its numbers, without a user, because they are the same for everyone

    expect(received).toEqual(expected) // deep equality

    - Expected  - 2
    + Received  + 2

      Object {
    -   "status": 200,
    -   "text": "{\"maxSeatsPerHold\":6,\"holdMinutes\":10}",
    +   "status": 404,
    +   "text": "{\"error\":{\"code\":\"NOT_FOUND\",\"message\":\"This address does not exist\"}}",
      }

      4 | test('GET /rules gives the page its numbers, without a user, because they are the same for everyone', async () => {
diff --git a/web/features/booking/api/booking-api.ts b/web/features/booking/api/booking-api.ts
index 2a1b51c..59c877d 100644
--- a/web/features/booking/api/booking-api.ts
[... 327 lines cut ...]
   section: (section: string) => `Section ${section}`,
   row: 'Row',
   seats: 'Seats',
-  choose: 'Choose up to 6 free seats.',
+  choose: (maxSeats: number) => (maxSeats === 1 ? 'Choose one free seat.' : `Choose up to ${maxSeats} free seats.`),
   hold: 'Hold',
   yourHold: 'Your hold',
   offerTitle: 'Good news: there are seats for you from the waitlist!',
@@ -36,6 +36,22 @@ const en = {
 
 type Texts = typeof en; // a text that is missing in Arabic is a type error
 
+/** Arabic has different words for 1, 2, 3 to 10, and 11 to 99 seats. */
+function chooseInArabic(maxSeats: number): string {
+  switch (new Intl.PluralRules('ar').select(maxSeats)) {
+    case 'one':
+      return 'اختر مقعدًا واحدًا متاحًا.';
+    case 'two':
+      return 'اختر حتى مقعدين متاحين.';
+    case 'few':
+      return `اختر حتى ${maxSeats} مقاعد متاحة.`;
+    case 'many':
+      return `اختر حتى ${maxSeats} مقعدًا متاحًا.`;
+    default:
+      return `اختر حتى ${maxSeats} مقعد متاح.`;
+  }
+}
+
 const ar: Texts = {
   title: 'حجز المقاعد',
   otherLanguage: 'English',
@@ -51,7 +67,7 @@ const ar: Texts = {
   section: (section) => `القسم ${section}`,
   row: 'الصف',
   seats: 'المقاعد',
-  choose: 'اختر حتى 6 مقاعد متاحة.',
+  choose: chooseInArabic,
   hold: 'احجز مؤقتًا',
   yourHold: 'حجزك المؤقت',
   offerTitle: 'خبر سار: توجد مقاعد لك من قائمة الانتظار!',
```

</details>

<details><summary><code>13:17</code> ToolSearch: select:SendMessage,mcp__plugin_playwright_playwright__browser_run_code_unsafe,mcp__plugin_playwright_playwright__browser_close,mcp__plugin_playwright_playwright</summary>


</details>

<details><summary><code>13:17</code> ListAgents: </summary>

Result:

```
This process's main session is Event seat booking service [1a51d5] — the name OTHER sessions use to message it (it is not listed below; from inside this process, address the main conversation as "main").

Subagents (3):
  agent-core  ·  fork  ·  running  ·  started 16m ago
  agent-background  ·  fork  ·  running  ·  started 16m ago
  agent-reads  ·  fork  ·  running  ·  started 16m ago

Peer sessions (2):
  [company] application task [28dd6e]  ·  interactive  ·  idle  ·  started 5h ago
  Codebase security and SOLID structure [3bfa53]  ·  interactive  ·  idle  ·  started 1h ago

[Cloud sessions and other computers are not listed because Remote Control is off in this session. The user can turn it on with /remote-control; then list again.]
```

</details>

<details><summary><code>13:18</code> Bash: Run the full check with load runs for fix 11</summary>

```
cd /scratch/wt/reads && S=/scratch; LOAD=1 $S/check.sh reads $PWD; grep -vE '^\s*at ' $S/run/reads/test.log | grep -A14 '●' | head -40
```
Result:

```
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 23 passed, 23 total
Tests:       204 passed, 204 total
Time:        18.906 s
ℹ tests 24 ℹ pass 24 ℹ fail 0 
Seats booked 389;Double bookings (from the database) 0;95th percentile response time 449 ms;
Seats booked 386;Double bookings (from the database) 0;95th percentile response time 454 ms;
exit 0
```

</details>

<details><summary><code>13:18</code> Bash: Read the check script and find out which agent is the web agent</summary>

```
S=/scratch; cat $S/check.sh; docker ps --format '{{.Names}}' | sort | cut -d- -f1-2 | uniq -c; for w in $S/wt/*/; do echo "$w $(git -C $w log --oneline -1) | $(git -C $w status --short | wc -l) changed"; done; D=$(ls -d ~/.claude/projects/this-project/*/subagents 2>/dev/null); for a in agent-core agent-background agent-reads; do for f in $(echo "$D" | while read d; do ls $d/*$a* 2>/dev/null; done); do echo "$f"; case $f in *.meta.json) cut -c1-300 $f; echo;; esac; done; done
```
Result:

```
#!/bin/bash
# check.sh NAME DIR [jest filters...]   Builds DIR (also uncommitted files) as its own Docker project and runs the tests.
# Env: LOAD=1 also runs the load script twice. MEASURE=1 also runs measure.js. SKIP_WEB=1 / SKIP_SERVER=1 skip that part. KEEP=1 leaves it running.
# Stacks take turns (flock), because the race tests and the load script need a quiet computer.
set -u; S=/scratch; name=$1; dir=$2; shift 2; P=sb-$name; d=$S/run/$name; rm -rf "$d"; mkdir -p "$d"
if git -C "$dir" rev-parse --show-toplevel >/dev/null 2>&1; then (cd "$dir" && git ls-files -co --exclude-standard -z | grep -zv 'Group_Seat_Booking_Task.md' | xargs -0 ls -d 2>/dev/null | tar cf - -T -) | tar xf - -C "$d"; else tar cf - -C "$dir" --exclude node_modules --exclude dist --exclude .next . | tar xf - -C "$d"; fi
python3 - "$d/docker-compose.yml" "$P" <<'PY'
import re,sys
p,n=sys.argv[1:]; s=open(p).read().replace('seat-booking',n); s=re.sub(r'^    ports:\n(?:      (?:#|-).*\n)+','',s,flags=re.M); open(p,'w').write(s)
PY
cd "$d"; dc() { docker compose -p "$P" --profile test --profile load "$@"; }
dc build > build.log 2>&1 || { echo "BUILD FAILED ($d/build.log)"; grep -vE '^#[0-9]+ (CACHED|DONE|sha256|extracting|\[)' build.log | tail -40; exit 1; }
exec 9> $S/stack.lock; flock 9; bad=0
clean() { [ "${KEEP:-}" ] || dc down -v > /dev/null 2>&1; }; trap clean EXIT
docker compose -p "$P" up -d --wait --no-build > up.log 2>&1 || { echo "START FAILED"; tail -5 up.log; dc logs --no-log-prefix migrate api-1 worker-1 2>&1 | tail -30; exit 1; }
if [ ! "${SKIP_WEB:-}" ]; then docker compose -p "$P" run --rm -T web-test > web.log 2>&1 & w=$!; fi
if [ ! "${SKIP_SERVER:-}" ]; then docker compose -p "$P" run --rm -T test npm test -- "$@" > test.log 2>&1 || bad=1; grep -E '^(Tests|Test Suites|Time):|T2:|^FAIL' test.log; grep -E '^  ●' test.log | sort -u | head -20; [ $bad = 1 ] && echo "SERVER TESTS FAILED ($d/test.log)"; fi
if [ ! "${SKIP_WEB:-}" ]; then wait $w || { bad=1; echo "WEB TESTS FAILED ($d/web.log)"; }; grep -E '^(ℹ|#) (tests|pass|fail)' web.log | tr '\n' ' '; echo; fi
if [ "${LOAD:-}" ]; then for i in 1 2; do docker compose -p "$P" run --rm -T load > load.log 2>&1 || { bad=1; echo "LOAD FAILED"; tail -5 load.log; }; grep -E 'Seats booked|Double|95th' load.log | tr -s ' ' | tr '\n' ';'; echo; done; fi
if [ "${MEASURE:-}" ]; then docker run --rm --network "${P}_default" -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure.js:/app/measure.js:ro "$P-server" node measure.js || bad=1; fi
echo "exit $bad"; exit $bad
[3 lines about other projects on this computer removed]
      8 sb-background
      8 sb-rbefore
[14 lines about other projects on this computer removed]
      1 wizardly_lamarr
[1 lines about other projects on this computer removed]
/scratch/wt/background/ 31d5299 Merge the timeouts of fix 1 into the sweep's branch | 3 changed
/scratch/wt/core/ 35c0e1f Split the worker into jobs and sweep | 0 changed
/scratch/wt/layers/ 04e0c34 Enforce the layers and document the structure | 0 changed
/scratch/wt/reads/ d5cc788 Share the seat map between requests | 17 changed
/scratch/wt/requests/ ae6c85f Keep a limit in memory while Redis is down | 6 changed
/scratch/wt/tools/ 7f016c9 Give the API and the workers a database user that can't change tables | 0 changed
/scratch/wt/web/ c5c9c4e Send the page's API calls straight through nginx | 0 changed
~/.claude/projects/this-project/main-session/subagents/agent-agent-core.jsonl
~/.claude/projects/this-project/main-session/subagents/agent-agent-core.meta.json
{"agentType":"fork","isFork":true,"isBuiltIn":true,"launchedWithDefaults":true,"description":"Phases 5 to 8: server core","toolUseId":"[id]","spawnDepth":1,"requestShape":"background","requestNonInteractive":false,"model":"inherit"}

~/.claude/projects/this-project/main-session/subagents/agent-agent-background.jsonl
~/.claude/projects/this-project/main-session/subagents/agent-agent-background.meta.json
{"agentType":"fork","isFork":true,"isBuiltIn":true,"launchedWithDefaults":true,"description":"Fixes 7, 8, 9 and NUL byte","toolUseId":"[id]","spawnDepth":1,"requestShape":"background","requestNonInteractive":false,"model":"inherit"}

~/.claude/projects/this-project/main-session/subagents/agent-agent-reads.jsonl
~/.claude/projects/this-project/main-session/subagents/agent-agent-reads.meta.json
{"agentType":"fork","isFork":true,"isBuiltIn":true,"launchedWithDefaults":true,"description":"Fixes 10 and 11: reads","toolUseId":"[id]","spawnDepth":1,"requestShape":"background","requestNonInteractive":false,"model":"inherit"}
```

</details>

<details><summary><code>13:19</code> Bash: Start the normal stack and one with only HOLD_MINUTES changed, and ask both for the rules</summary>

```
cd /scratch/wt/reads && S=/scratch
(cd $S/run/rbefore && docker compose -p sb-rbefore --profile test --profile load down -v >/dev/null 2>&1)
rm -rf $S/hold15 && mkdir $S/hold15 && git ls-files -co --exclude-standard | tar cf - -T - | tar xf - -C $S/hold15 && sed -i 's/^export const HOLD_MINUTES = 10;/export const HOLD_MINUTES = 15;/' $S/hold15/server/src/config/rules.ts
echo "--- the only difference:"; diff -r -x node_modules -x .git -x dist -x .next -x '*.tsbuildinfo' -x next-env.d.ts . $S/hold15
KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh reads $PWD & KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh reads15 $S/hold15; wait
cat web/next.config.ts | head -20
for p in reads reads15; do ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' sb-$p-web-1); echo "$p web $ip"; for port in 3000; do curl -s -m 5 -w ' %{http_code}\n' http://$ip:$port/api/rules; curl -s -m 5 -o /dev/null -w 'page %{http_code}\n' http://$ip:$port/; done; done
```
Result:

```
--- the only difference:
diff -r -x node_modules -x .git -x dist -x .next -x '*.tsbuildinfo' -x next-env.d.ts ./server/src/config/rules.ts /scratch/hold15/server/src/config/rules.ts
8c8
< export const HOLD_MINUTES = 10;
---
> export const HOLD_MINUTES = 15;
exit 0
exit 0
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
};

export default config;
reads web 172.24.0.9
{"maxSeatsPerHold":6,"holdMinutes":10} 200
page 200
reads15 web 172.25.0.9
{"maxSeatsPerHold":6,"holdMinutes":15} 200
page 200
```

</details>

**AI, 13:20:**

Both stacks answer through the page's own address, and only the number differs. Now the real page: choose, hold, let the hold run out, both languages, and `/rules` failing on load.

<details><summary><code>13:20</code> Bash: Read how a hold's expiry is moved and how the page stores the name</summary>

```
cd /scratch/wt/reads && grep -n -A6 "MOVE_EXPIRY" server/test/support/holds.ts | head -12; cat web/features/booking/model/attempt.ts web/features/booking/model/ran-out.ts web/features/profile/hooks/use-profile.ts web/features/profile/components/name-form.tsx | head -110; docker exec sb-reads-postgres-1 psql -U seats -d seats -Atc "\d holds" | head -20
```
Result:

```
21:export const MOVE_EXPIRY = `
22-  UPDATE holds SET expires_at = moved.at, created_at = moved.at - interval '10 minutes'
23-  FROM (SELECT clock_timestamp() + $2 * interval '1 millisecond' AS at) AS moved WHERE id = $1`;
24-
25-export async function holdStatus(db: Pool, holdId: string): Promise<string> {
26-  return (await db.query(`SELECT status FROM holds WHERE id = $1`, [holdId])).rows[0].status;
27-}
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
import type { Me } from '../api/booking-api.ts';

/** Did the hold we saw last run out? Then the user must be told, because it just disappears from /me. */
export function ranOut(before: Me['activeHold'], me: Me): boolean {
  if (!before || before.holdId === me.activeHold?.holdId) return false;
  const timeIsOver = Date.parse(before.expiresAt) <= Date.parse(me.serverTime);
  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]));
  return timeIsOver && !isBooked;
}
import { useEffect, useState } from 'react';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';

export interface Profile {
  name: string;
  language: Language;
}

/** Keeps the name and the language in local storage, which only exists in the browser. `profile` is null until it is read. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
    // The server can't know the name, so the first render is empty in both places and the page is drawn after this.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProfile({ name: localStorage.getItem('name') ?? '', language });
  }, []);
  useEffect(() => {
    if (!profile) return;
    localStorage.setItem('name', profile.name);
    localStorage.setItem('language', profile.language);
    document.documentElement.lang = profile.language;
    document.documentElement.dir = profile.language === 'ar' ? 'rtl' : 'ltr';
    document.title = texts[profile.language].title;
  }, [profile]);
  return { profile, setProfile };
}
import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';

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
        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_NAME_LENGTH} dir="auto" required />
      </label>
      <button disabled={!draft.trim() || draft.trim() === name}>{t.saveName}</button>
    </form>
  );
}
id|uuid||not null|gen_random_uuid()
event_id|text||not null|
user_id|text||not null|
status|text||not null|
created_at|timestamp with time zone||not null|
expires_at|timestamp with time zone||not null|
waitlist_entry_id|uuid|||
```

</details>

<details><summary><code>13:20</code> Bash: Let the demo user's holds run out after 4 seconds, for about 4 minutes</summary>

```
for i in $(seq 1 100); do for p in reads reads15; do docker exec sb-$p-postgres-1 psql -U seats -d seats -Atqc "UPDATE holds SET expires_at = clock_timestamp() WHERE user_id LIKE 'demo-%' AND status = 'active' AND created_at < clock_timestamp() - interval '4 seconds' AND expires_at > clock_timestamp() RETURNING user_id" 2>&1; done; sleep 2; done
```
Result:

```
Command running in background with ID: b2olbbxyj. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

**AI, 13:20:**

The page only says "expired" when it has already seen the expiry time that then passes. So the loop has to shorten the time to a few seconds, not end it at once.

<details><summary><code>13:20</code> TaskStop: </summary>

Result:

```
{"message":"Successfully stopped task: b2olbbxyj (for i in $(seq 1 100); do for p in reads reads15; do docker exec sb-$p-postgres-1 psql -U seats -d seats -Atqc \"UPDATE holds SET expires_at = clock_timestamp() WHERE user_id LIKE 'demo-%' AND status = 'active' AND created_at < clock_timestamp() - interval '4 seconds' AND expires_at > clock_timestamp() RETURNING user_id\" 2>&1; done; sleep 2; done)","task_id":"b2olbbxyj","task_type":"local_bash","command":"for i in $(seq 1 100); do for p in reads reads15; do docker exec sb-$p-postgres-1 psql -U seats -d seats -Atqc \"UPDATE holds SET expires_at = clock_timestamp() WHERE user_id LIKE 'demo-%' AND status = 'active' AND created_at < clock_timestamp() - interval '4 seconds' AND expires_at > clock_timestamp() RETURNING user_id\" 2>&1; done; sleep 2; done"}
```

</details>

<details><summary><code>13:20</code> Bash: Shorten the demo users' holds to 4 seconds, for about 3 minutes</summary>

```
for i in $(seq 1 80); do for p in reads reads15; do docker exec sb-$p-postgres-1 psql -U seats -d seats -Atqc "UPDATE holds SET expires_at = clock_timestamp() + interval '4 seconds' WHERE user_id LIKE 'demo-%' AND status = 'active' AND created_at < clock_timestamp() - interval '3 seconds' AND expires_at > clock_timestamp() + interval '10 seconds' RETURNING user_id" 2>&1; done; sleep 2; done
```
Result:

```
Command running in background with ID: bibhrrei2. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>13:20</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const out = [];
  const browser = page.context().browser();
  for (const [label, ip] of [['HOLD_MINUTES 10', '172.24.0.9'], ['HOLD_MINUTES 15', '172.25.0.9']]) {
    for (const language of ['en', 'ar']) {
      const context = await browser.newContext();
      try {
        const p = await context.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        let rulesRequests = 0;
        p.on('request', (r) => { if (r.url().endsWith('/api/rules')) rulesRequests++; });
        await context.addInitScript(([name, l]) => { if (!localStorage.getItem('name')) { localStorage.setItem('name', name); localStorage.setItem('language', l); } }, [`demo-${language}-${Date.now()}`, language]);
        // 1. /rules fails first: what does the page show?
        let mode = 'abort';
        await context.route('**/api/rules', (route) => mode === 'abort' ? route.abort() : mode === '500' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' }) : route.continue());
        await p.goto(`http://${ip}:3000/`);
        await p.locator('[role=alert].problem').waitFor({ timeout: 8000 });
        const noAnswer = await p.locator('[role=alert].problem').innerText();
        const seatsThen = await p.locator('button.seat').count();
        mode = '500';
        await p.waitForTimeout(1500);
        const failed = await p.locator('[role=alert].problem').innerText();
        mode = 'ok';
        await p.locator('button.seat.free').first().waitFor({ timeout: 8000 });
        const alertsAfter = await p.locator('[role=alert].problem').count();
        // 2. the numbers in the page
        const panel = await p.locator('.now section.panel').innerText();
        const options = await p.locator('.waitlist select').first().locator('option').count();
        const free = p.locator('button.seat.free');
        for (let i = 0; i < 6; i++) await p.locator('button.seat.free:enabled').nth(i === 0 ? 0 : 0).click();
        const chosen = await p.locator('.now section.panel').innerText();
        const stillClickable = await p.locator('button.seat.free:enabled').count();
        // 3. hold, let it run out
        await p.locator('.now section.panel button').click();
        await p.locator('button.seat.mine').first().waitFor({ timeout: 5000 });
        const holdPanel = (await p.locator('.now').innerText()).replace(/\s+/g, ' ');
        await p.locator('[role=alert].problem').waitFor({ timeout: 20000 });
        const expired = await p.locator('[role=alert].problem').innerText();
        out.push({ label, language, noAnswer, seatsThen, failed, alertsAfter, panel: panel.replace(/\s+/g, ' '), options, chosen: chosen.replace(/\s+/g, ' '), stillClickable, holdPanel, expired, rulesRequests, errors });
      } catch (e) { out.push({ label, language, error: String(e).slice(0, 400) }); }
      finally { await context.close(); }
    }
  }
  return out;
}
```
Result:

````
### Result
[{"label":"HOLD_MINUTES 10","language":"en","noAnswer":"No answer from the server. Check your connection and try again.","seatsThen":0,"failed":"Something went wrong on our side. Please try again.","alertsAfter":0,"panel":"Choose up to 6 free seats. Hold","options":6,"chosen":"Selected (6/6): A-1-1 A-1-2 A-1-3 A-1-4 A-1-5 A-1-6 Hold","stillClickable":0,"holdPanel":"Your hold Seats: A-1-1 A-1-2 A-1-3 A-1-4 A-1-5 A-1-6 Time left to confirm: 10:00 Confirm Cancel","expired":"The time is over. Your hold expired and the seats were released. A hold lasts 10 minutes.","rulesRequests":3,"errors":[]},{"label":"HOLD_MINUTES 10","language":"ar","noAnswer":"لا يوجد رد من الخادم. تحقق من اتصالك ثم حاول مرة أخرى.","seatsThen":0,"failed":"حدث خطأ من جهتنا. حاول مرة أخرى.","alertsAfter":0,"panel":"اختر حتى 6 مقاعد متاحة. احجز مؤقتًا","options":6,"chosen":"مختار (6/6): A-1-1 A-1-2 A-1-3 A-1-4 A-1-5 A-1-6 احجز مؤقتًا","stillClickable":0,"holdPanel":"حجزك المؤقت المقاعد: A-1-1 A-1-2 A-1-3 A-1-4 A-1-5 A-1-6 الوقت المتبقي للتأكيد: 10:00 تأكيد الحجز إلغاء","expired":"انتهى الوقت. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك. مدة الحجز المؤقت 10 دقائق.","rulesRequests":3,"errors":[]},{"label":"HOLD_MINUTES 15","language":"en","noAnswer":"No answer from the server. Check your connection and try again.","seatsThen":0,"failed":"Something went wrong on our side. Please try again.","alertsAfter":0,"panel":"Choose up to 6 free seats. Hold","options":6,"chosen":"Selected (6/6): A-1-1 A-1-2 A-1-3 A-1-4 A-1- [... 857 characters cut]
### Ran Playwright code
```js
await (async (page) => {
  const out = [];
  const browser = page.context().browser();
  for (const [label, ip] of [['HOLD_MINUTES 10', '172.24.0.9'], ['HOLD_MINUTES 15', '172.25.0.9']]) {
    for (const language of ['en', 'ar']) {
      const context = await browser.newContext();
      try {
        const p = await context.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        let rulesRequests = 0;
        p.on('request', (r) => { if (r.url().endsWith('/api/rules')) rulesRequests++; });
        await context.addInitScript(([name, l]) => { if (!localStorage.getItem('name')) { localStorage.setItem('name', name); localStorage.setItem('language', l); } }, [`demo-${language}-${Date.now()}`, language]);
        // 1. /rules fails first: what does the page show?
        let mode = 'abort';
        await context.route('**/api/rules', (route) => mode === 'abort' ? route.abort() : mode === '500' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' }) : route.continue());
        await p.goto(`http://${ip}:3000/`);
        await p.locator('[role=alert].problem').waitFor({ timeout: 8000 });
        const noAnswer = await p.locator('[role=alert].problem').innerText();
        const seatsThen = await p.locator('button.seat').count();
        mode = '500';
        await p.waitForTimeout(1500);
        const failed = await p.locator('[role=alert].problem').innerText();
        mode = 'ok';
        await p.locator('button.seat.free').first().waitFor({ timeout: 8000 });
        const alertsAfter = await p.locator('[role=alert].problem').count();
        // 2. the numbers in the page
        const panel = await p.locator('.now section.panel').innerText();
        const options = await p.locator('.waitlist select').first().locator('option').count();
        const free = p.locator('button.seat.free');
        for (let i = 0; i < 6; i++) await p.locator('button.seat.free:enabled').nth(i === 0 ? 0 : 0).click();
        const chosen = await p.locator('.now section.panel').innerText();
        const stillClickable = await p.locator('button.seat.free:enabled').count();
        // 3. hold, let it run out
        await p.locator('.now section.panel button').click();
        await p.locator('button.seat.mine').first().waitFor({ timeout: 5000 });
        const holdPanel = (await p.locator('.now').innerText()).replace(/\s+/g, ' ');
        await p.locator('[role=alert].problem').waitFor({ timeout: 20000 });
        const expired = await p.locator('[role=alert].problem').innerText();
        out.push({ label, language, noAnswer, seatsThen, failed, alertsAfter, panel: panel.replace(/\s+/g, ' '), options, chosen: chosen.replace(/\s+/g, ' '), stillClickable, holdPanel, expired, rulesRequests, errors });
      } catch (e) { out.push({ label, language, error: String(e).slice(0, 400) }); }
      finally { await context.close(); }
    }
  }
  return out;
})(page);
```
### Page
- Page URL: about:blank
````

</details>

<details><summary><code>13:21</code> TaskStop: </summary>

Result:

```
{"message":"Successfully stopped task: bibhrrei2 (for i in $(seq 1 80); do for p in reads reads15; do docker exec sb-$p-postgres-1 psql -U seats -d seats -Atqc \"UPDATE holds SET expires_at = clock_timestamp() + interval '4 seconds' WHERE user_id LIKE 'demo-%' AND status = 'active' AND created_at < clock_timestamp() - interval '3 seconds' AND expires_at > clock_timestamp() + interval '10 seconds' RETURNING user_id\" 2>&1; done; sleep 2; done)","task_id":"bibhrrei2","task_type":"local_bash","command":"for i in $(seq 1 80); do for p in reads reads15; do docker exec sb-$p-postgres-1 psql -U seats -d seats -Atqc \"UPDATE holds SET expires_at = clock_timestamp() + interval '4 seconds' WHERE user_id LIKE 'demo-%' AND status = 'active' AND created_at < clock_timestamp() - interval '3 seconds' AND expires_at > clock_timestamp() + interval '10 seconds' RETURNING user_id\" 2>&1; done; sleep 2; done"}
```

</details>

<details><summary><code>13:21</code> Bash: Make the rules test independent of the number, then run all tests with 15 minutes and with 10</summary>

```
cd /scratch/wt/reads && S=/scratch
for p in reads reads15; do (cd $S/run/$p && docker compose -p sb-$p --profile test --profile load down -v >/dev/null 2>&1); done
cat > server/test/rules.test.ts <<'EOF'
import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from '../src/config/rules';
import { PROXY, send } from './support/api';

test('GET /rules gives the page its numbers, without a user, because they are the same for everyone', async () => {
  const reply = await send('GET', `${PROXY}/rules`);
  expect(reply.status).toBe(200);
  expect(reply.body).toEqual({ maxSeatsPerHold: MAX_SEATS_PER_HOLD, holdMinutes: HOLD_MINUTES });
});
EOF
cp server/test/rules.test.ts $S/hold15/server/test/
echo "--- HOLD_MINUTES = 15"; $S/check.sh reads15 $S/hold15
echo "--- the real one"; LOAD=1 $S/check.sh reads $PWD
grep -nE "every second|twice|copy|cache" README.md DESIGN.md | cut -c1-220; git diff HEAD -- SPEC.md | cat
```
Result:

```
--- HOLD_MINUTES = 15
FAIL test/waitlist.test.ts
FAIL test/holds.test.ts
FAIL test/expiry.test.ts
T2: the confirm won 26 runs, the expiry won 24
FAIL test/waitlist.test.ts
FAIL test/holds.test.ts
FAIL test/expiry.test.ts
Test Suites: 3 failed, 20 passed, 23 total
Tests:       3 failed, 201 passed, 204 total
Time:        20.355 s
  ● expiry › a new hold gets a job that runs in 10 minutes
  ● POST /events/:eventId/holds › R4: the hold expires exactly 10 minutes after it is created, by the database clock
  ● released seats › go to the first person waiting, as a new 10-minute hold
SERVER TESTS FAILED (/scratch/run/reads15/test.log)
ℹ tests 24 ℹ pass 24 ℹ fail 0 
exit 1
--- the real one
Command was moved to the background (ID: b87fksunk) after running for 180s. Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>13:24</code> Bash: Check the documents for lines that the two fixes made wrong</summary>

```
cd /scratch/wt/reads && grep -nE "every second|twice|copy|cache" README.md DESIGN.md | cut -c1-260; git diff HEAD -- SPEC.md | cat; git status --short; grep -nE "^## |D1[0-9]" DECISIONS.md | tail -8; sed -n 118,122p README.md; sed -n 26,36p DESIGN.md
```
Result:

```
README.md:50:| T5: the same request twice with one key | `t5-idempotency.test.ts` |
README.md:52:For each of these tests, the protection behind it was removed in a copy of the project, to see that the test really fails.
README.md:76:- The first run after a start or a rebuild is slower. Run it twice for a fair number.
README.md:107:**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a lost connection. Other people's changes 
README.md:139:1. Send only the changes of the seat map, instead of the whole map every second.
README.md:150:- **A test that could not fail.** The first test for overdue holds passed even without the code it was meant to check. Found by removing that code in a copy of the project and running the test again.
README.md:153:- **Success in spite of errors.** The first load script ended with success although 22 users got a server error. Found by running it against a copy without the seat lock.
DESIGN.md:16:**Does each layer matter?** Each was removed in a copy of the project, and the load script run against it:
DESIGN.md:30:| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
DESIGN.md:36:1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user's own seats from `/me`. Then a CDN can send the same map to ev
DESIGN.md:47:| **Holds still active 10 seconds after their expiry time** | Workers check every second, so this means they are stuck or down |
DESIGN.md:59:So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker locks the row and checks its status befor
DESIGN.md:61:The cost is one small query per worker every second, and up to about a second of delay when a job is lost.
SPEC.md | 4 +++-
 1 file changed, 3 insertions(+), 1 deletion(-)

--- Changes ---

SPEC.md
  @@ -60,7 +60,7 @@ stateDiagram-v2
  -- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration.
  +- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration. The page has no copy of the seat limit and the hold time: it gets both from `GET /rules`.
   - TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
   
   ## 3. Transactions
  @@ -133,6 +133,7 @@ Choosing seats: the first run of neighbouring numbers in one row, otherwise the
  +- **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
   - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
   
   ## 4. How background work survives a crash
  @@ -173,6 +174,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
  +- **Rules:** the page asks for `/rules` once, together with the event, and shows the seats only when it has both. If that fails, it shows the error and asks again a second later. It has no numbers of its own to fall back on. A page that is already open keeps its numbers until it is loaded again.
   - **Languages:** all texts are in one file, and TypeScript refuses a text that is missing in one language. Arabic sets `dir="rtl"` on the whole page. Seat ids are isolated as left to right.
   - **Expired holds:** a hold that runs out just disappears from `/me`. So the page remembers the last hold it saw and tells the user when it ran out.
   - **No answer:** after 10 seconds a request counts as failed, so one lost answer can't stop the updates.
  +3 -1
 M SPEC.md
 M server/eslint.config.mjs
 M server/src/api.module.ts
 M server/src/config/rules.ts
 M web/features/booking/api/booking-api.ts
 M web/features/booking/components/booking-page.tsx
 M web/features/booking/components/problem-message.tsx
 M web/features/booking/components/seat-map.tsx
 M web/features/booking/components/selection-panel.tsx
 M web/features/booking/hooks/use-booking.ts
 M web/features/waitlist/components/waitlist.tsx
 M web/shared/problems.ts
 M web/shared/rules.ts
 M web/shared/texts.ts
 M web/test/texts.test.ts
?? server/src/modules/rules/
?? server/test/rules.test.ts86:## 8. A crash between the database commit and queueing the job (R10)
98:## 9. Redis is down (R8)
109:## 10. Arabic names in the X-User-Id header
120:## 11. How many offers can one release create? (R7)
130:## 12. What happens after an offer expires? (R7)
141:## 13. Order of checks for a hold with a key (R8 with R9)
151:## 14. Database library
159:## Smaller choices
- **After an offer expires,** the user can join again at the end of the line.
- **Booked seats:** a user's own bookings show as booked in the seat map. `mine` means held by the user.
- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
- **`Idempotency-Key`:** 1 to 255 characters, otherwise 400.

I measured this with a 50,000-seat event on one 8-core computer that also ran the database and the simulated users. The order matters more than the exact numbers.

| Order | What breaks | Measured | Why |
|---|---|---|---|
| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
| 2 | **The rush of hold requests** | 3,800 per second for different seats, 1,600 for one seat | 200,000 requests would take about 50 seconds, and the page gives up after 10. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else |
| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |

How I would fix them, in this order:

1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user's own seats from `/me`. Then a CDN can send the same map to everyone. After that, send only the changes, with server-sent events.
```

</details>

<details><summary><code>13:25</code> Bash: Wait for the last full check and look for leftovers of my stacks</summary>

```
cd /scratch/wt/reads && python3 - <<'EOF'
p='README.md'; s=open(p).read(); a='`/health` works without the header.'; assert s.count(a)==1; open(p,'w').write(s.replace(a,'`/health` and `/rules` work without the header.'))
EOF
O=/scratch/tasks
timeout 170 bash -c "until [ \$(grep -c '^exit' $O) -ge 2 ]; do sleep 2; done"; sed -n '/the real one/,$p' $O; docker ps -a --format '{{.Names}}' | grep -E '^sb-(reads|r[a-z]+)' ; docker volume ls -q | grep -E '^sb-(reads|rbefore|rmut|rred)'
```
Result:

```
--- the real one
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 23 passed, 23 total
Tests:       204 passed, 204 total
Time:        18.994 s
ℹ tests 24 ℹ pass 24 ℹ fail 0 
Seats booked 381;Double bookings (from the database) 0;95th percentile response time 389 ms;
Seats booked 388;Double bookings (from the database) 0;95th percentile response time 432 ms;
exit 0
sb-reads-proxy-1
sb-reads-worker-2-1
sb-reads-api-2-1
sb-reads-api-1-1
sb-reads-migrate-1
sb-reads-postgres-1
sb-reads-redis-1
sb-reads_postgres-data
```

</details>

**AI, 13:27:**

All green. Now the commit, a last look for leftovers, and a dry run of the merge with the other agents' branches, which changes nothing.

<details><summary><code>13:27</code> Bash: Commit fix 11, remove my leftovers and try the merges without changing a branch</summary>

```
cd /scratch/wt/reads && S=/scratch && git add -A && git commit -q -m "Give the page its rule numbers from the API

GET /rules returns the seat limit and the hold time from config/rules.ts. The
page has no copies of them any more, also not in its texts.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git status --short && rtk proxy git log --format='%h %an %s' -3 && rtk proxy git show --stat --format= HEAD HEAD~1 | cat
sleep 5; echo "containers left:"; docker ps -a --format '{{.Names}}' | grep -E '^sb-r(eads|before|mut|ed)'; docker volume ls -q | grep -E '^sb-r(eads|before|mut|ed)'
docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^sb-(reads|reads15|rbefore|rmutkeep|rmutmine|rmut60|rred)-' | xargs -r docker image rm >/dev/null 2>&1
rm -rf $S/mut-reads $S/red-rules $S/hold15 $S/reads-before
for b in $(git for-each-ref --format='%(refname:short)' refs/heads | grep -vE 'reads|fix-10|fix-11'); do if git merge-base --is-ancestor $b HEAD; then continue; fi; r=$(rtk proxy git merge-tree --write-tree --name-only HEAD $b 2>&1); c=$?; echo "$b: $([ $c = 0 ] && echo merges cleanly || echo "conflicts: $(echo "$r" | grep '^CONFLICT' | sed 's/.* in //' | tr '\n' ' ')")"; done
```
Result:

```
ok 18 files changed, 132 insertions(+), 38 deletions(-)
ok
okc34fea0 samerlol Give the page its rule numbers from the API
d5cc788 samerlol Share the seat map between requests
04e0c34 samerlol Enforce the layers and document the structure
 README.md                                          |  2 +-
 SPEC.md                                            |  4 ++-
 server/eslint.config.mjs                           |  1 +
 server/src/api.module.ts                           |  3 ++-
 server/src/config/rules.ts                         |  4 +--
 .../modules/rules/presentation/rules.controller.ts | 11 ++++++++
 server/test/rules.test.ts                          |  8 ++++++
 web/features/booking/api/booking-api.ts            |  5 ++++
 web/features/booking/components/booking-page.tsx   | 14 ++++++++---
 .../booking/components/problem-message.tsx         | 12 +++++++--
 web/features/booking/components/seat-map.tsx       |  6 ++---
 .../booking/components/selection-panel.tsx         |  8 +++---
 web/features/booking/hooks/use-booking.ts          | 16 +++++++-----
 web/features/waitlist/components/waitlist.tsx      |  6 ++---
 web/shared/problems.ts                             | 18 ++++++++------
 web/shared/rules.ts                                |  3 +--
 web/shared/texts.ts                                | 20 +++++++++++++--
 web/test/texts.test.ts                             | 29 ++++++++++++++++++++++
 18 files changed, 132 insertions(+), 38 deletions(-)
 DESIGN.md                                          |   2 +-
 README.md                                          |   2 +-
 SPEC.md                                            |   2 +
 .../modules/events/application/seat-map.service.ts |  53 +++++++++
 server/src/modules/events/events.module.ts         |   3 +-
 .../events/infrastructure/seat.repository.ts       |  22 +++-
 .../events/presentation/events.controller.ts       |  11 +-
 server/test/seat-map.test.ts                       | 129 +++++++++++++++++++++
 8 files changed, 210 insertions(+), 14 deletions(-)
containers left:
fix-1-timeouts: conflicts: SPEC.md 
fix-12-database-user: merges cleanly
fix-12-nul-byte: conflicts: SPEC.md server/src/modules/events/presentation/events.controller.ts 
fix-2-limit-first: conflicts: SPEC.md 
fix-3-memory-limit: conflicts: SPEC.md 
fix-4-join-confirm-limits: conflicts: SPEC.md 
fix-5-nginx: merges cleanly
fix-7-old-keys: conflicts: SPEC.md 
fix-8-sweep: conflicts: SPEC.md server/src/modules/events/presentation/events.controller.ts 
fix-9-small-groups: conflicts: SPEC.md 
refactoring: conflicts: SPEC.md
```

</details>

**AI, 13:27:**

Task: fix 10 (shared seat map) and fix 11 (`GET /rules`). Both are done and committed.

| Branch | Commit |
|---|---|
| `fix-10-seat-map` | `d5cc788` Share the seat map between requests |
| `fix-11-rules-endpoint` (stacked) | `c34fea0` Give the page its rule numbers from the API |

Paths:
- **Fix 10:** `server/src/modules/events/**`, `server/test/seat-map.test.ts`, and lines in SPEC, README and DESIGN.
- **Fix 11:** `server/src/modules/rules/presentation/rules.controller.ts`, `api.module.ts`, `eslint.config.mjs`, a comment in `config/rules.ts`, `server/test/rules.test.ts`, the files under `web/`, and lines in SPEC and README.

**Full checks with LOAD=1** (`contract.test.ts` unchanged and passing)

| | Server tests | Page tests | Double bookings | Seats booked | 95% of answers within |
|---|---|---|---|---|---|
| Fix 10 | 203 of 203 | 21 of 21 | 0 and 0 | 386, 386 | 391, 427 ms |
| Fix 11 | 204 of 204 | 24 of 24 | 0 and 0 | 381, 388 | 389, 432 ms |

After the last check I only changed one README line (`/rules` also works without the header).

##### Fix 10

**Failing first, on the old code:**
- With 50 blocked map requests, `GET /events/:id` gave "no answer in 2 seconds". Now it answers, and only 1 connection is blocked.
- The own-changes test found no shared copy (expected more than 0, received 0).

**What a user sees while the copy is old.** Their own part is read after the copy and covers every seat any of their holds ever had.

| Change | What this user sees | Tested |
|---|---|---|
| Own new hold | `mine` at once | yes |
| Own cancel | `free` at once | yes |
| Own confirm | `booked` at once | yes |
| Own expiry | `held` until released, then `free` | yes, after the release |
| Own old seat, now held by someone else | `held` at once | yes |
| Someone else's change on another seat | up to 0.5 s late | yes, visible within 2 s |

**Existing tests can't see an old copy.** Each test makes its own event and reads the map for the first time after its last change. As proof, I let copies live 60 s: all existing tests passed, and only my own "within 2 seconds" test failed.

**Do the new tests notice mistakes?** Keeping failed queries made 2 tests fail. Laying only `mine` over the copy made the own-changes test fail as well.

**Measured,** alternating old and new, two runs each:

| Users at once | | API CPU | Postgres CPU | Half within | 95% within |
|---|---|---|---|---|---|
| 50 | before | 811, 725 ms | 575, 571 ms | 13, 14 ms | 21, 21 ms |
| 50 | after | 549, 554 ms | 375, 374 ms | 15, 9 ms | 25, 15 ms |
| 1,000 | before | 3141, 3054 ms | 3734, 3758 ms | 136, 124 ms | 230, 228 ms |
| 1,000 | after | 2011, 1888 ms | 1996, 1987 ms | 91, 90 ms | 149, 146 ms |

With 1,000 users, both use about 35 to 47% less CPU. Each request still makes one small query for the user's own seats.

##### Fix 11

- **Failing first:** `GET /rules` gave 404, and the page's type check failed because `choose` was plain text.
- **No `X-User-Id` needed:** the answer has no user data and is the same for everyone. The page sends the header anyway.
- **If `/rules` fails** (seen in the browser): the page shows the normal error and no seats, tries again every second, and recovers by itself.
- **`HOLD_MINUTES` 10 to 15, one line changed** (seen in the browser): the countdown starts at 15:00. The text says "A hold lasts 15 minutes." and "مدة الحجز المؤقت 15 دقيقة."
- **For the interview:** after that change, 3 existing tests fail, in `holds`, `expiry` and `waitlist`. They check the task's 10 minutes, so I left them. My new tests don't depend on the number.

##### Choices and differences from the plan
- The "expired" text has new wording in both languages, because "The 10 minutes are over" can't take any number.
- The page reads `/rules` once, so an open page keeps the old number until it is reloaded.
- The rules controller has its own module folder, so the layer rules cover it.
- I used the Playwright browser in separate, closed contexts. The web agent was no longer running, so I sent no message.

##### Not proven
- If `seats` is blocked while a copy is still valid, the small own-seat queries could still use up the connections. Only a table lock does this; row locks don't block reads.
- A waitlist offer with an old copy has no test of its own. It uses the same query as a hold.
- The own-changes test proves that an old copy was in use at least once, not at every step.
- A native speaker should read the new Arabic sentences.
- DESIGN.md's "60 answers per second" for the seat map is from before this change and needs a new measurement.

##### For the merge
- A dry run gives conflicts in `SPEC.md` with `refactoring` and most server branches. `fix-12-nul-byte` and `fix-8-sweep` also conflict in `events.controller.ts`. `fix-5-nginx` and `fix-12-database-user` merge cleanly.
- **Outside my task:** after Postgres kills a connection, the next request often gets a 500 too, because the pool hands out the dead connection (101 of 150 on the old code, 124 of 150 on mine).

**For AI_MISTAKES.md:** My test for "a failed query is not kept" killed the database connection. It passed alone but failed in the full check, for a different reason: the pool gave the dead connection to the next request. I found it by running the same steps 150 times on the old code. Now the test only cancels the query.

##### Text for DECISIONS.md

> **The seat map is shared for half a second**
> **What:** each API keeps a copy of an event's seats for 0.5 seconds. Requests that arrive together wait for one query. The user's own seats are read fresh and laid over the copy.
> **Options:** (a) a copy in each API, (b) a copy in Redis, (c) remove `mine` from the map, so that it is the same for everyone.
> **Why (a):** it needs no extra part and keeps the API as the task describes it. (b) adds a network call for each map and fails together with Redis. (c) changes the API.
> The copy is not cleared when a seat changes. The change can happen in the other API or in a worker, so clearing would need messages between them. Waiting half a second is simpler and can't be forgotten anywhere.
> **Trade-off:** a seat can look free for up to 0.5 seconds after someone else took it. The hold request never uses the copy, so it still gives the right answer.

> **The page gets the rule numbers from the API**
> **What:** `GET /rules` returns the seat limit and the hold time from `config/rules.ts`. The page has no copy of them, also not in its texts.
> **Options:** (a) a new endpoint, (b) more fields in `GET /events/:id`, (c) copies in the page.
> **Why (a):** the numbers belong to the service, not to one event, and an existing test fixes the exact answer of `GET /events/:id`. With copies, a changed rule needs edits in several files, and a forgotten one shows a wrong number. It needs no `X-User-Id`, because the answer is the same for everyone.
> **Trade-off:** one more request when the page opens, and no seats until it succeeds. An open page keeps the old numbers until it is loaded again. The longest name (50) is still a copy in the page.
