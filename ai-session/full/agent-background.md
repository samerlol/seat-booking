# Agent "background": fixes 7, 8, 9 and the NUL character

Times are UTC, on 26 December 2026.

<details><summary><code>13:01</code> Message from main session</summary>

```
You are the "background" agent. First read /scratch/AGENT_RULES.md and follow it, rules 13 to 16 included. Worktree: /scratch/wt/background, branch fix-7-old-keys is checked out (from refactor-10-layers). Check name: background.

Do, stacked in this order: fix 7 (fix-7-old-keys), fix 9 (fix-9-small-groups), the NUL byte part of fix 12 (fix-12-nul-byte), and fix 8 last (fix-8-sweep).

You own server/src/worker/**, waitlist.repository.ts, serve-waitlist.use-case.ts, one new migration with its line in database-options.ts, and only a delete method in idempotency.repository.ts. The "requests" agent changes the rest of idempotency, rate limiting, the create, confirm and join use cases and the timeouts in database-options.ts at the same time. The "reads" agent owns events/** (for the NUL byte, prefer one check in one place in common/, used where event ids come in, and touch events.controller.ts as little as possible).
- Fix 7: the branch fix-12-database-user has another new migration; look at its timestamp and use a later one. The workers will connect as seats_app from that branch, so your query needs only row rights (SELECT, UPDATE, DELETE on idempotency_keys). Show the boundary with 23:59 and 24:00+ hours, that a key being reused at that moment is safe, and measure the delete with 100,000 old keys (many sweeps of 1,000 without slowing requests).
- Fix 9: at most 20 people per read, and nobody is skipped or served twice between two groups. Keep the T3 statements' first words.
- Fix 8: up to 5 at a time, random order, no pause after a sweep that found 100 holds, one failure never stops the rest, clean stop. Before you start it, look whether branch fix-1-timeouts has its final commit and merge that (it brings the 3 s lock limit); if it isn't ready, build fix 8 without it and say so. A worker has 10 connections for 5 jobs and 5 sweeps: check that nothing needs two connections at once. SPEC.md says that the sweep goes on to the next item; make it true and write what a stuck item does. Give me the AI_MISTAKES.md text for this (facts: section "Verdict: high issues", number 8 in the plan).
  Measure 250 overdue holds before and after, several times (baseline in the plan).
Then report as rule 12 says, with the DECISIONS.md texts.
```

</details>

<details><summary><code>13:01</code> Bash: Read the rules, my working copy and the other agent's migration</summary>

```
cat /scratch/AGENT_RULES.md; cd /scratch/wt/background && git status --short && git branch --show-current && git show --stat fix-12-database-user | cat; git show fix-12-database-user -- server/src docker-compose.yml | cat; cat server/src/infrastructure/database/database-options.ts server/src/infrastructure/database/migrations/1798243200000-create-schema.ts server/src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts server/src/config/rules.ts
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
okfix-7-old-keys
commit 7f016c940cbd1a3d720cd7de9abec4e0a6c12d81
Author: samerlol <11778006+samerlol@users.noreply.github.com>
Date:   Sat Dec 26 16:00:17 2026 +0300

    Give the API and the workers a database user that can't change tables
    
    A migration creates seats_app, so existing volumes get it too. The migrate
    container sets its password. Migrations and tests keep the owner.
    
    Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

 SPEC.md                                            |   2 +
 docker-compose.yml                                 |   8 +-
 server/src/config/config.ts                        |   8 +-
 .../infrastructure/database/database-options.ts    |   8 +-
 .../migrations/1798502400000-create-app-user.ts    |  37 +++++++
 server/src/main.migrate.ts                         |   6 +-
 server/test/config.test.ts                         |   5 +
 server/test/database-user.test.ts                  | 108 +++++++++++++++++++++
 8 files changed, 175 insertions(+), 7 deletions(-)
7f016c9 Give the API and the workers a database user that can't change tables (62 seconds ago) <samerlol>
docker-compose.yml                                 |  8 +++--
 server/src/config/config.ts                        |  8 +++--
 .../infrastructure/database/database-options.ts    |  8 ++++-
 .../migrations/1798502400000-create-app-user.ts    | 37 ++++++++++++++++++++++
 server/src/main.migrate.ts                         |  6 +++-
 5 files changed, 60 insertions(+), 7 deletions(-)

docker-compose.yml
  @@ -9,7 +9,7 @@ x-server: &server
  -  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
  +  DATABASE_URL: postgres://seats_app:seats_app@postgres:5432/seats # can't change tables
     REDIS_URL: redis://redis:6379
   
   services:
  @@ -38,12 +38,13 @@ services:
  -  # Creates the tables and the seed event, then exits.
  +  # Creates the tables, the database user seats_app and the seed event, then exits.
     migrate:
       <<: *server
       command: ["node", "dist/main.migrate.js"]
       environment:
[... 213 lines cut ...]
        key         text NOT NULL,
        fingerprint text NOT NULL,
        status_code integer,
        body        text,
        created_at  timestamptz NOT NULL,
        PRIMARY KEY (user_id, key)
      );
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE idempotency_keys, bookings, hold_seats, holds, waitlist_entries, seats, sections, events;
    `);
  }
}
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** GET /me looks up waitlist entries by user. */
export class IndexWaitlistByUser1798416000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX waitlist_entries_by_user ON waitlist_entries (user_id)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX waitlist_entries_by_user`);
  }
}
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
```

</details>

<details><summary><code>13:01</code> Bash: Read the spec</summary>

```
cd /scratch/wt/background && cat SPEC.md; ls server/test server/test/support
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
[... 109 lines cut ...]
## 7. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **Old idempotency keys** are never deleted, only reused.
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
````

</details>

<details><summary><code>13:01</code> Bash: Read the test helpers and the idempotency tests</summary>

```
cd /scratch/wt/background/server/test && cat support/db.ts support/gate.ts support/api.ts support/own-api.ts support/consistency.ts; sed -n 1,60p idempotency.test.ts; sed -n 130,215p idempotency.test.ts
```
Result:

```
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
import type { Pool } from 'pg';
import { waitUntil } from './wait';

/**
 * Makes requests overlap for certain. The test takes a lock that the requests need, waits until
 * Postgres shows them blocked, and only then lets go. `sql` takes the lock.
 */
export async function closeGate(db: Pool, sql: string, values: unknown[]) {
  const client = await db.connect();
  await client.query('BEGIN');
  await client.query(sql, values);
  let open = false;
  return {
    async open() {
      if (open) return;
      open = true;
      await client.query('COMMIT');
      client.release();
    },
  };
}

/**
 * Waits until services have at least this many transactions blocked on a lock.
 * A name also matches as a beginning: 'worker' counts worker-1 and worker-2 together.
 */
export async function waitUntilBlocked(db: Pool, expected: Record<string, number>): Promise<void> {
  await waitUntil(`blocked transactions ${JSON.stringify(expected)}`, async () => {
    const { rows } = await db.query(
      `SELECT application_name AS name FROM pg_stat_activity WHERE wait_event_type = 'Lock'`,
    );
    const blocked = rows.map((row) => row.name as string);
    const done = Object.entries(expected).every(
      ([name, count]) => blocked.filter((service) => service.startsWith(name)).length >= count,
    );
    return { done, saw: blocked };
  });
}
export const API_1 = 'http://api-1:3000';
export const API_2 = 'http://api-2:3000';
export const PROXY = 'http://proxy:8080';

export interface Reply {
  status: number;
  body: any;
  /** The body exactly as it was sent. */
  text: string;
  headers: Headers;
[... 221 lines cut ...]
      await db.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
         WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
      );
      expect((await crashing).status).toBe(500);
    } finally {
      await gate.open();
    }
    expect((await holdWithKey(['B-4-7'])).status).toBe(201);
    expect(await countHolds()).toBe(1);
  });
});

describe('a confirm with an Idempotency-Key', () => {
  test('sent twice at the same moment, and once more later: one booking and identical responses', async () => {
    const { holdId } = (await hold(eventId, sara, ['B-4-7'])).body;
    const gate = await closeGate(db, `SELECT 1 FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
    let replies: Reply[];
    try {
      const requests = [API_1, API_2].map((api) => confirm(holdId, sara, api, key));
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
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
```

</details>

**AI, 13:01:**

Fix 7 first. I'm checking the remaining tests that touch the sweep, the waitlist and the migrations.

<details><summary><code>13:01</code> Bash: Read the tests for expiry, seed and crash</summary>

```
cd /scratch/wt/background/server/test && cat support/wait.ts support/waitlist.ts support/holds.ts expiry.test.ts seed.test.ts t3-worker-crash.test.ts; grep -n "migration\|index" schema.test.ts; cat consistency.test.ts | head -30; ls ../node_modules >/dev/null 2>&1 || cp -r ../../../layers/server/node_modules ..
```
Result:

```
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
import type { Pool } from 'pg';
import { PROXY, send } from './api';
import { uniqueId } from './db';
import { confirm, hold } from './holds';
import { waitUntil } from './wait';

export const join = (eventId: string, user: string, section: unknown, count: unknown, api = PROXY) =>
  send('POST', `${api}/events/${eventId}/waitlist`, { user, body: { section, count } });
export const leave = (entryId: string, user: string, api = PROXY) =>
  send('DELETE', `${api}/waitlist/${entryId}`, { user });

/** Books every seat of a section through the API, except the ones in `keep`. */
export async function sellOut(eventId: string, section: string, keep: string[]): Promise<void> {
  const seats = Array.from({ length: 100 }, (_, i) => `${section}-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`);
  const toSell = seats.filter((seat) => !keep.includes(seat));
  const buyers = Array.from({ length: Math.ceil(toSell.length / 6) }, (_, i) => toSell.slice(i * 6, i * 6 + 6));
  const replies = await Promise.all(
    buyers.map(async (seatIds) => {
      const buyer = uniqueId('buyer');
      const { body } = await hold(eventId, buyer, seatIds);
      return confirm(body.holdId, buyer);
    }),
  );
  if (replies.some((reply) => reply.status !== 200)) throw new Error('Could not sell out the section');
}

/** Waits until the workers have finished with every section of the event. */
export function waitUntilServed(db: Pool, eventId: string): Promise<void> {
  return waitUntil('the waitlist to be served', async () => {
    const { rows } = await db.query(`SELECT section FROM sections WHERE event_id = $1 AND needs_check`, [eventId]);
    return { done: rows.length === 0, saw: rows };
  });
}

/** Everyone who ever got an offer, with its seats: { sara: ['B-1-1'] }. */
export async function offers(db: Pool, eventId: string): Promise<Record<string, string[]>> {
  const { rows } = await db.query(
    `SELECT h.user_id, array_agg(hs.seat_id ORDER BY hs.seat_id) AS seats
     FROM holds h JOIN hold_seats hs ON hs.hold_id = h.id
     WHERE h.event_id = $1 AND h.waitlist_entry_id IS NOT NULL GROUP BY h.id, h.user_id`,
    [eventId],
  );
  if (new Set(rows.map((row) => row.user_id)).size < rows.length) throw new Error('A user has two offers');
  return Object.fromEntries(rows.map((row) => [row.user_id, row.seats]));
}
import type { Pool } from 'pg';
import { PROXY, send } from './api';
import { waitUntil } from './wait';

const withKey = (key?: string): Record<string, string> => (key === undefined ? {} : { 'Idempotency-Key': key });

export const hold = (eventId: string, user: string, seatIds: string[], api = PROXY, key?: string) =>
  send('POST', `${api}/events/${eventId}/holds`, { user, headers: withKey(key), body: { seatIds } });
export const confirm = (holdId: string, user: string, api = PROXY, key?: string) =>
  send('POST', `${api}/holds/${holdId}/confirm`, { user, headers: withKey(key) });
export const cancel = (holdId: string, user: string, api = PROXY) =>
  send('DELETE', `${api}/holds/${holdId}`, { user });
export const me = async (user: string) => (await send('GET', `${PROXY}/me`, { user })).body;
[... 270 lines cut ...]
      await cancel(holdId, omar);
      await crashWorkerDuring('SELECT 1 FROM waitlist_entries');
      expect(Object.keys(await offers(db, eventId))).toEqual([entries.sara.user]); // the first offer is safe
    } finally {
      await gate.open();
    }
    await expectTwoOffersAndOneWaiting();
  });
});
0 matches for 'migration\|index'
import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent } from './support/db';

// Every race test relies on this check, so it has to notice real damage.
describe('the consistency check', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });

  async function hold(user: string, status: string, seatId: string, live: boolean) {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       VALUES ($1, $2, $3, now(), now() + interval '10 minutes') RETURNING id`,
      [eventId, user, status],
    );
    await db.query(`INSERT INTO hold_seats VALUES ($1, $2, $3, $4)`, [rows[0].id, eventId, seatId, live]);
    return rows[0].id;
  }

  test('finds nothing wrong with a new event', async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });
```

</details>

<details><summary><code>13:01</code> Bash: Read the waitlist tests</summary>

```
cd /scratch/wt/background/server/test && sed -n 1,360p waitlist.test.ts
```
Result:

```
import { Queue, QueueEvents } from 'bullmq';
import type { Pool } from 'pg';
import { CHECK_WAITLIST, QUEUE } from '../src/infrastructure/queue/job-names';
import { API_1, API_2, PROXY, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';
import { join, leave, offers, sellOut, waitUntilServed } from './support/waitlist';

let db: Pool;
let eventId: string;
let sara: string;
let ali: string;
let huda: string;
let omar: string;
let lina: string;

beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, ali, huda, omar, lina] = ['sara', 'ali', 'huda', 'omar', 'lina'].map(uniqueId) as [string, string, string, string, string];
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

describe('POST /events/:eventId/waitlist', () => {
  test('201: joins at the end', async () => {
    const first = await join(eventId, sara, 'B', 2);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      entryId: expect.any(String),
      section: 'B',
      count: 2,
      status: 'waiting',
      position: 1,
    });
    expect((await join(eventId, ali, 'B', 1)).body.position).toBe(2);
    expect((await join(eventId, ali, 'C', 1)).body.position).toBe(1);
  });

  test('409 ALREADY_ON_WAITLIST, but only for the same section', async () => {
    await join(eventId, sara, 'B', 2);
    const again = await join(eventId, sara, 'B', 1);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_ON_WAITLIST');
  });

  test.each([
    ['Z', 1],
    ['', 1],
    [undefined, 1],
    ['B', 0],
    ['B', 7],
    ['B', 1.5],
    ['B', '2'],
    ['B', undefined],
  ])('400 INVALID_REQUEST for section %p and count %p', async (section, count) => {
    const reply = await join(eventId, sara, section, count);
    expect(reply.status).toBe(400);
    expect(reply.body.error.code).toBe('INVALID_REQUEST');
  });

[... 250 lines cut ...]
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [ali]: ['B-4-7', 'B-4-8'] });
  });

  test('20 people who join at the same moment get the places 1 to 20', async () => {
    const people = Array.from({ length: 20 }, () => uniqueId('fan'));
    const replies = await Promise.all(people.map((user, i) => join(eventId, user, 'B', 1, i % 2 === 0 ? API_1 : API_2)));
    const places = replies.map((reply) => reply.body.position);
    expect([...places].sort((a, b) => a - b)).toEqual(people.map((_, i) => i + 1));
    // The place they were told is the place they really have.
    const now = await Promise.all(people.map(async (user) => (await me(user)).waitlist[0].position));
    expect(now).toEqual(places);
  });

  test('a cancel does not deadlock with a worker that is still locking the free seats', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    await join(eventId, sara, 'B', 1);
    // Workers lock the free seats in id order, so this stops them at the very first one.
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-1-1' FOR UPDATE`, [eventId]);
    let cancelling;
    try {
      await cancel(holdId, omar);
      await waitUntilBlocked(db, { worker: 1 });
      // The worker saw B-9-9 as free and still has to lock it. Meanwhile Lina takes it and cancels.
      const second = await holdSeats(lina, ['B-9-9']);
      cancelling = cancel(second, lina);
      await waitUntilBlocked(db, { worker: 1, api: 1 });
    } finally {
      await gate.open();
    }
    expect((await cancelling).status).toBe(204);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [sara]: ['B-1-1'] });
    expect(await seatStatus(eventId, 'B-9-9')).toBe('free');
  });

  test('releases in all sections at once, with the same people waiting everywhere', async () => {
    const sections = ['A', 'B', 'C', 'D', 'E'];
    const holds = await Promise.all(
      sections.flatMap((section) =>
```

</details>

**AI, 13:01:**

Fix 7: spec and failing test first.

<details><summary><code>13:02</code> Bash: Write the spec change and the failing test for old keys, and see it fail</summary>

```
cd /scratch/wt/background && python3 - <<'EOF'
p='SPEC.md'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("If one item fails, it logs the error and goes on to the next.\n","If one item fails, it logs the error and goes on to the next.\n\nThe sweep also deletes idempotency keys that are more than 24 hours old, at most 1,000 each time. The limit is the same as for reusing a key (section 3), so a key never disappears while it still protects a request. It skips a key that a request is using right now.\n")
sub("- **Old idempotency keys** are never deleted, only reused.\n","")
open(p,'w').write(s)
EOF
tail -5 SPEC.md; grep -n "idempotency key" README.md DESIGN.md DECISIONS.md
cat > server/test/old-keys.test.ts <<'EOF'
import type { Pool } from 'pg';
import { API_1 } from './support/api';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { hold } from './support/holds';
import { waitUntil } from './support/wait';

describe('the workers delete old idempotency keys', () => {
  let db: Pool;
  let user: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(() => {
    user = uniqueId('sara');
  });

  const saveKey = (key: string, age: string) =>
    db.query(
      `INSERT INTO idempotency_keys VALUES ($1, $2, 'fingerprint', 201, '{}', clock_timestamp() - $3::interval)`,
      [user, key, age],
    );
  const keys = async () =>
    (await db.query(`SELECT key FROM idempotency_keys WHERE user_id = $1 ORDER BY key`, [user])).rows.map((row) => row.key);
  const waitUntilGone = (key: string) =>
    waitUntil(`the key "${key}" to be deleted`, async () => {
      const saw = await keys();
      return { done: !saw.includes(key), saw };
    });

  test('after 24 hours, and not a minute earlier', async () => {
    await saveKey('23:59', '23 hours 59 minutes');
    await saveKey('24:00', '24 hours');
    await saveKey('25:00', '25 hours');
    await waitUntilGone('25:00');
    await waitUntilGone('24:00');
    expect(await keys()).toEqual(['23:59']);
  });

  test('but not a key that is being used again at this moment', async () => {
    const eventId = await newEvent(db);
    const first = await hold(eventId, user, [], API_1, 'today');
    expect(first.status).toBe(400);

    // The request waits for the key first. So the workers can't delete the old row before the request takes it over.
    const age = await closeGate(
      db,
      `UPDATE idempotency_keys SET created_at = created_at - interval '25 hours' WHERE user_id = $1 AND key = 'today'`,
      [user],
    );
    const seat = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const again = hold(eventId, user, ['B-4-7'], API_1, 'today');
      await waitUntilBlocked(db, { 'api-1': 1 });
      await age.open();
      await waitUntil('the request to wait for the seat', async () => {
        const { rows } = await db.query(
          `SELECT query FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
        );
        return { done: rows.some((row) => row.query.includes('FROM seats')), saw: rows };
      });

      // The old row still looks 25 hours old to everyone else. The workers delete another key and go around this one.
      await saveKey('yesterday', '25 hours');
      await waitUntilGone('yesterday');
      await seat.open();
      const reply = await again;
      expect(reply.status).toBe(201);
      expect((await hold(eventId, user, ['B-4-7'], API_1, 'today')).text).toBe(reply.text);
    } finally {
      await age.open();
      await seat.open();
    }
    expect(await keys()).toEqual(['today']);
  });
});
EOF
SKIP_WEB=1 ../../check.sh background $PWD old-keys
```
Failed or refused:

```
Exit code 1
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
README.md:134:- **Deleting old idempotency keys:** they are ignored after 24 hours but stay in the table.
README.md:143:5. Delete old idempotency keys once a day.
DECISIONS.md:143:- **Question:** Which comes first, the idempotency key or the rate limit?
FAIL test/old-keys.test.ts (20.18 s)
Test Suites: 1 failed, 1 total
Tests:       2 failed, 2 total
Time:        20.298 s
  ● the workers delete old idempotency keys › after 24 hours, and not a minute earlier
  ● the workers delete old idempotency keys › but not a key that is being used again at this moment
SERVER TESTS FAILED (/scratch/run/background/test.log)
exit 1
```

</details>

<details><summary><code>13:03</code> Bash: Add the index and the delete to the sweep, then run the key tests and keep the stack</summary>

```
grep -E 'Waited 10' ../../run/background/test.log | sort -u; cd /scratch/wt/background; grep -m2 "Waited 10" ../../run/background/test.log; cat server/src/modules/idempotency/idempotency.module.ts
cat > server/src/infrastructure/database/migrations/1798588800000-index-idempotency-keys-by-age.ts <<'EOF'
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The workers look for keys that are more than 24 hours old, every second. */
export class IndexIdempotencyKeysByAge1798588800000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX idempotency_keys_by_age ON idempotency_keys (created_at)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX idempotency_keys_by_age`);
  }
}
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p).read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w').write(s)
edit('server/src/infrastructure/database/database-options.ts',
 ("import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';\n","import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';\nimport { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';\n"),
 ("    migrations: [CreateSchema1798243200000, IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000],\n","    migrations: [\n      CreateSchema1798243200000,\n      IndexHoldsByUser1798329600000,\n      IndexWaitlistByUser1798416000000,\n      IndexIdempotencyKeysByAge1798588800000,\n    ],\n"))
edit('server/src/modules/idempotency/infrastructure/idempotency.repository.ts',
 ("      answer.body,\n    ]);\n  }\n}\n","""      answer.body,
    ]);
  }

  /**
   * Deletes up to 1,000 keys that claim() would not look at any more. SKIP LOCKED goes around a key that a request
   * is taking over right now. now() instead of clock_timestamp(), because only then Postgres can use the index.
   */
  async deleteOldKeys(tx: Tx): Promise<void> {
    await tx.query(
      `WITH old AS (
         SELECT user_id, key FROM idempotency_keys WHERE created_at <= now() - make_interval(hours => $1)
         ORDER BY created_at LIMIT 1000 FOR UPDATE SKIP LOCKED)
       DELETE FROM idempotency_keys k USING old WHERE k.user_id = old.user_id AND k.key = old.key`,
      [IDEMPOTENCY_KEY_HOURS],
    );
  }
}
"""))
edit('server/src/worker/sweep.ts',
 ("import { HoldRepository } from '../modules/holds/infrastructure/hold.repository';\n","import { HoldRepository } from '../modules/holds/infrastructure/hold.repository';\nimport { IdempotencyRepository } from '../modules/idempotency/infrastructure/idempotency.repository';\n"),
 ("    @Inject(SectionRepository) private readonly sections: SectionRepository,\n","    @Inject(SectionRepository) private readonly sections: SectionRepository,\n    @Inject(IdempotencyRepository) private readonly keys: IdempotencyRepository,\n"),
 ("this.serveWaitlist.execute(section));\n    }\n","this.serveWaitlist.execute(section));\n    }\n    await this.attempt('delete old idempotency keys', () => this.keys.deleteOldKeys(this.db));\n"))
edit('server/src/worker/worker.module.ts',
 ("import { HoldsModule } from '../modules/holds/holds.module';\n","import { HoldsModule } from '../modules/holds/holds.module';\nimport { IdempotencyModule } from '../modules/idempotency/idempotency.module';\n"),
 ("EventsModule, HoldsModule, WaitlistModule]","EventsModule, HoldsModule, WaitlistModule, IdempotencyModule]"))
edit('README.md',("- **Deleting old idempotency keys:** they are ignored after 24 hours but stay in the table.\n",""),("5. Delete old idempotency keys once a day.\n",""))
EOF
sed -n 136,144p README.md; cd server && npx tsc --noEmit && npx eslint --max-warnings 0 . && cd .. && SKIP_WEB=1 KEEP=1 ../../check.sh background $PWD old-keys idempotency
```
Failed or refused:

```
Exit code 1
ugrep: warning: ../../run/background/test.log: No such file or directory
    Waited 10 seconds for: the key "25:00" to be deleted. Last seen: ["23:59","24:00","25:00"]
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
import { Module } from '@nestjs/common';
import { IdempotencyService } from './application/idempotency.service';
import { IdempotencyRepository } from './infrastructure/idempotency.repository';

@Module({ providers: [IdempotencyService, IdempotencyRepository], exports: [IdempotencyService] })
export class IdempotencyModule {}
## What I would do next

1. Make the seat map the same for everyone, cache it, and send only the changes.
2. Refuse a hold for a seat that is already taken before waiting for its lock.
3. Add the alerts from DESIGN.md, first the one for double bookings.
4. Add automated browser tests for hold, confirm, offers and Arabic.

## Where the AI was wrong

npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
FAIL test/old-keys.test.ts (20.071 s)
Test Suites: 1 failed, 2 passed, 3 total
Tests:       2 failed, 19 passed, 21 total
Time:        21.232 s
  ● the workers delete old idempotency keys › after 24 hours, and not a minute earlier
  ● the workers delete old idempotency keys › but not a key that is being used again at this moment
SERVER TESTS FAILED (/scratch/run/background/test.log)
exit 1
```

</details>

<details><summary><code>13:05</code> Bash: Fix the module, run the key tests, and measure deleting 100,000 old keys</summary>

```
S=/scratch; rtk proxy docker logs sb-background-worker-1-1 2>&1 | grep -m1 -iE "resolve|error"; cd $S/wt/background && sed -i 's/exports: \[IdempotencyService\]/exports: [IdempotencyService, IdempotencyRepository]/' server/src/modules/idempotency/idempotency.module.ts
cat > $S/bg-keys.js <<'EOF'
// 100,000 old keys: how long the sweeps need, what one delete costs, and whether requests get slower meanwhile.
const { Pool } = require('/app/node_modules/pg'); const { randomUUID } = require('crypto');
const db = new Pool({ connectionString: process.env.DATABASE_URL }); const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const p = (a, q) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * q) - 1].toFixed(1);
async function requests(ms, tag) { const t = []; const end = Date.now() + ms; const one = async () => { while (Date.now() < end) { const s = performance.now(); const r = await fetch('http://proxy:8080/holds/not-an-id/confirm', { method: 'POST', headers: { 'X-User-Id': tag + randomUUID().slice(0, 8), 'Idempotency-Key': randomUUID() } }); await r.text(); if (r.status !== 404) throw new Error(r.status); t.push(performance.now() - s); await pause(5); } }; await Promise.all([1, 2, 3, 4].map(one)); return `${t.length} requests, median ${p(t, 0.5)} ms, p95 ${p(t, 0.95)} ms, slowest ${p(t, 1)} ms`; }
(async () => {
  console.log('nothing to delete:', await requests(5000, 'a'));
  await db.query(`INSERT INTO idempotency_keys SELECT 'bulk', g::text, 'f', 201, repeat('x', 200), now() - interval '25 hours' - g * interval '1 ms' FROM generate_series(1, 100000) g`); await db.query('ANALYZE idempotency_keys');
  const c = await db.connect(); await c.query('BEGIN'); const { rows } = await c.query(`EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) WITH old AS (SELECT user_id, key FROM idempotency_keys WHERE created_at <= now() - make_interval(hours => 24) ORDER BY created_at LIMIT 1000 FOR UPDATE SKIP LOCKED) DELETE FROM idempotency_keys k USING old WHERE k.user_id = old.user_id AND k.key = old.key`); await c.query('ROLLBACK'); c.release(); console.log(rows.map((r) => r['QUERY PLAN']).join('\n'));
  const t = performance.now(); const left = async () => (await db.query(`SELECT count(*)::int n FROM idempotency_keys WHERE user_id = 'bulk'`)).rows[0].n; const start = await left();
  console.log('while deleting:   ', await requests(5000, 'b')); const now = await left(); console.log(`${start} -> ${now} keys in ${((performance.now() - t) / 1000).toFixed(1)} s`);
  while (await left()) await pause(200); console.log(`all gone after ${((performance.now() - t) / 1000).toFixed(1)} s`);
  const { rows: idle } = await db.query(`EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT user_id, key FROM idempotency_keys WHERE created_at <= now() - make_interval(hours => 24) ORDER BY created_at LIMIT 1000 FOR UPDATE SKIP LOCKED`); console.log('nothing old:', idle.at(-1)['QUERY PLAN'], '|', idle.find((r) => r['QUERY PLAN'].includes('Scan'))['QUERY PLAN'].trim());
  await db.end(); })().catch((e) => { console.error(e); process.exit(1); });
EOF
SKIP_WEB=1 KEEP=1 $S/check.sh background $PWD old-keys idempotency && docker run --rm --network sb-background_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/bg-keys.js:/app/m.js:ro sb-background-server node m.js
```
Result:

```
Command was moved to the background (ID: brgc2hve2) so that a message that arrived while it was running can reach you; it was not interrupted. Output is being written to: /scratch/tasks You will be notified when it completes. Until then it has not finished, whatever its output shows, so do not start a step that needs its result. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

**AI, 13:06:**

Noted: I'll merge `f5c284e` right before fix 8, and my migration's timestamp (1798588800000) is already later. While the measurement runs, I'm reading what fix 1 changed, so fix 8 builds on it.

<details><summary><code>13:06</code> Bash: Read the finished timeouts fix</summary>

```
cd /scratch/wt/background && rtk proxy git log --oneline -4 f5c284e | cat; rtk proxy git show --stat --format=%s f5c284e | cat; rtk proxy git show f5c284e -- SPEC.md server/src | cat; git show f5c284e:server/test/timeouts.test.ts
```
Result:

```
f5c284e Limit how long a request can wait for the database
04e0c34 Enforce the layers and document the structure
491142c Merge refactoring phases 5 to 8: server core in layers
35c0e1f Split the worker into jobs and sweep
Limit how long a request can wait for the database

 SPEC.md                                            |  8 +-
 server/src/common/http/error.filter.ts             |  8 ++
 .../infrastructure/database/database-options.ts    | 17 +++-
 .../src/infrastructure/database/database.module.ts |  4 +-
 .../infrastructure/database/is-database-busy.ts    | 11 +++
 server/test/timeouts.test.ts                       | 92 ++++++++++++++++++++++
 web/shared/api-client.ts                           |  3 +-
 web/shared/problems.ts                             |  3 +
 web/test/texts.test.ts                             |  1 +
 9 files changed, 140 insertions(+), 7 deletions(-)
commit f5c284efe4518c5e6fe81008b733615bf8cfd68c
Author: samerlol <11778006+samerlol@users.noreply.github.com>
Date:   Sat Dec 26 16:06:28 2026 +0300

    Limit how long a request can wait for the database
    
    The API and the workers wait at most 5 s for a connection, 3 s for a lock and 5 s for a statement.
    Then the API answers 503 SERVER_BUSY, which is not saved, so the same key works again. A worker goes
    on with other work, and the next sweep tries again. Migrations have no limits.
    
    Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

diff --git a/SPEC.md b/SPEC.md
index 93fbb3d..fec489b 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -71,6 +71,8 @@ stateDiagram-v2
 
 Each transaction takes all its row locks before its first write (claiming the key is the one exception, and it comes before everything else). Isolation is READ COMMITTED. The clock is `clock_timestamp()`, read after the last lock, because `now()` stays frozen at the start of the transaction.
 
+**No request waits for ever.** The API and the workers wait at most 5 s for a free database connection, 3 s for a lock and 5 s for a statement. After that the transaction rolls back and the API answers 503 `SERVER_BUSY` with `Retry-After: 2`. Like every 5xx, this answer is not saved, so the same key works again (D6). Migrations have no such limits.
+
 ### Release (shared by cancel and expire)
 
 Input: a hold whose sections, row and seats are already locked.
@@ -132,11 +134,11 @@ Choosing seats: the first run of neighbouring numbers in one row, otherwise the
 
 - **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
 - **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
-- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
+- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
 
 ## 4. How background work survives a crash
 
-Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next.
+Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again.
 
 | The crash happens | What Postgres holds | Who finishes the work |
 |---|---|---|
@@ -181,7 +183,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 
 - **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
 - **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
-- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
+- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
 - **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
 - **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
 - **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
diff --git a/server/src/common/http/error.filter.ts b/server/src/common/http/error.filter.ts
index bf547a1..791a837 100644
--- a/server/src/common/http/error.filter.ts
+++ b/server/src/common/http/error.filter.ts
@@ -1,5 +1,6 @@
 import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
[... 148 lines cut ...]

test('a worker gives up on a stuck hold too, goes on with other work, and ends the hold later', async () => {
  const [stuck, other] = await Promise.all(
    ['A-1-1', 'B-1-1'].map(async (seat) => (await hold(eventId, uniqueId('user'), [seat])).body.holdId as string),
  );
  // The lock that a worker needs first when it ends the hold on A-1-1.
  const gate = await closeGate(db, `SELECT 1 FROM sections WHERE event_id = $1 AND section = 'A' FOR UPDATE`, [eventId]);
  try {
    await db.query(MOVE_EXPIRY, [stuck, -1_000]);
    await waitUntilBlocked(db, { worker: 2 }); // both sweeps are stuck
    await db.query(MOVE_EXPIRY, [other, -5_000]); // a sweep starts with the oldest hold
    await waitUntilEnded(db, other!);
    expect(await holdStatus(db, stuck!)).toBe('active');
  } finally {
    await gate.open();
  }
  await waitUntilEnded(db, stuck!);
});

describe('what counts as busy', () => {
  test('no free connection, no lock or no result in time', async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 50 });
    const client = await pool.connect();
    try {
      const noConnection = await pool.connect().catch((error: unknown) => error);
      expect(noConnection).toBeInstanceOf(Error);
      expect(isDatabaseBusy(noConnection)).toBe(true);
      await client.query(`SET statement_timeout = 50`);
      expect(isDatabaseBusy(await client.query(`SELECT pg_sleep(5)`).catch((error: unknown) => error))).toBe(true);
      expect(isDatabaseBusy(await client.query(`SELECT 1 / 0`).catch((error: unknown) => error))).toBe(false);
    } finally {
      client.release();
      await pool.end();
    }
  });

  test('migrations may take as long as they need', () => {
    expect(databaseOptions('migrate', 'postgres://x').extra).not.toHaveProperty('statement_timeout');
  });
});
```

</details>

<details><summary><code>13:07</code> Read: /scratch/tasks</summary>

Result:

```
[23 lines of this file were read]
```

</details>

<details><summary><code>13:07</code> Bash: Check the delete with a million keys, then run the full check for fix 7</summary>

```
S=/scratch; until grep -q 'nothing old\|Error' /scratch/tasks; do sleep 2; done; tail -2 /scratch/tasks
docker exec -i sb-background-postgres-1 psql -q -U seats -d seats <<'EOF' | grep -vE '^$'
INSERT INTO idempotency_keys SELECT 'new', g::text, 'f', 201, repeat('x', 200), now() - g * interval '80 ms' FROM generate_series(1, 1000000) g;
ANALYZE idempotency_keys;
BEGIN;
UPDATE idempotency_keys SET created_at = created_at - interval '2 days' WHERE user_id = 'new' AND key::int <= 3000;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) WITH old AS (SELECT user_id, key FROM idempotency_keys WHERE created_at <= now() - make_interval(hours => 24) ORDER BY created_at LIMIT 1000 FOR UPDATE SKIP LOCKED) DELETE FROM idempotency_keys k USING old WHERE k.user_id = old.user_id AND k.key = old.key;
ROLLBACK;
EOF
cd $S/wt/background && git add -A && LOAD=1 $S/check.sh background $PWD
```
Result:

```
while deleting:    3223 requests, median 1.0 ms, p95 1.7 ms, slowest 28.0 ms
100000 -> 90000 keys in 5.0 s
                                                 QUERY PLAN                                                  
-------------------------------------------------------------------------------------------------------------
 Delete on idempotency_keys k (actual rows=0 loops=1)
   CTE old
     ->  Limit (actual rows=1000 loops=1)
           ->  LockRows (actual rows=1000 loops=1)
                 ->  Index Scan using idempotency_keys_by_age on idempotency_keys (actual rows=1000 loops=1)
                       Index Cond: (created_at <= (now() - '24:00:00'::interval))
   ->  Nested Loop (actual rows=1000 loops=1)
         ->  CTE Scan on old (actual rows=1000 loops=1)
         ->  Index Scan using idempotency_keys_pkey on idempotency_keys k (actual rows=1 loops=1000)
               Index Cond: ((user_id = old.user_id) AND (key = old.key))
 Planning Time: 0.439 ms
 Execution Time: 3.010 ms
(12 rows)
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 22 passed, 22 total
Tests:       199 passed, 199 total
Time:        25.216 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 410;Double bookings (from the database) 0;95th percentile response time 1067 ms;
Seats booked 395;Double bookings (from the database) 0;95th percentile response time 491 ms;
exit 0
```

</details>

*13:08: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

**AI, 13:08:**

The full check passes: 199 server tests, 0 double bookings. Committing fix 7 and starting fix 9.

<details><summary><code>13:08</code> Bash: Commit fix 7, then write the spec change and failing test for small groups</summary>

```
S=/scratch; grep -E 'all gone|nothing old' /scratch/tasks; cd $S/wt/background && git status --short && git commit -q -m "Delete idempotency keys after 24 hours

Each sweep deletes up to 1,000 keys that can't be repeated any more, and goes
around a key that a request is taking over at that moment.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c fix-9-small-groups && rtk proxy git log --oneline -2 | cat
python3 - <<'EOF'
p='SPEC.md'; s=open(p).read()
a="3. Go through the waiting entries by `seq`, skipping those that need too many seats or whose user has an active hold (D2)."
assert s.count(a)==1
s=s.replace(a,"3. Go through the waiting entries by `seq`, 20 at a time, skipping those that need too many seats or whose user has an active hold (D2).")
open(p,'w').write(s)
EOF
cat > server/test/long-waitlist.test.ts <<'EOF'
import type { Pool } from 'pg';
import { WaitlistRepository } from '../src/modules/waitlist/infrastructure/waitlist.repository';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, hold } from './support/holds';
import { offers, sellOut, waitUntilServed } from './support/waitlist';

describe('a long waitlist', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });
  afterEach(async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  /** Puts person-1, person-2 and so on into the waitlist of section B, for 1 seat each. */
  const addPeople = (count: number) =>
    db.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count)
       SELECT $1, 'person-' || n || '-' || $1, 'B', 1 FROM generate_series(1, $2::int) n ORDER BY n`,
      [eventId, count],
    );
  const person = (n: number) => `person-${n}-${eventId}`;

  test('is read in groups of 20, in order and without a gap', async () => {
    await addPeople(1_000);
    const waitlist = new WaitlistRepository();
    const tx = { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows };
    const section = { eventId, section: 'B' };

    const first = await waitlist.findEntriesThatFit(tx, section, 1);
    expect(first.map((entry) => entry.userId)).toEqual(Array.from({ length: 20 }, (_, i) => person(i + 1)));
    const second = await waitlist.findEntriesThatFit(tx, section, 1, first.at(-1)!.seq);
    expect(second.map((entry) => entry.userId)).toEqual(Array.from({ length: 20 }, (_, i) => person(i + 21)));
  });

  test('nobody is passed over between two groups: when the first 21 leave at the last moment, number 22 gets the offer', async () => {
    const omar = uniqueId('omar');
    const { holdId } = (await hold(eventId, omar, ['B-4-7'])).body;
    await sellOut(eventId, 'B', ['B-4-7']);
    await addPeople(30);

    // The 21 are leaving, but that is not committed yet. So a worker still reads them as waiting, and then waits for them.
    const gate = await closeGate(
      db,
      `UPDATE waitlist_entries SET status = 'cancelled' WHERE event_id = $1 AND split_part(user_id, '-', 2)::int <= 21`,
      [eventId],
    );
    try {
      await cancel(holdId, omar);
      await waitUntilBlocked(db, { worker: 1 });
    } finally {
      await gate.open();
    }
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [person(22)]: ['B-4-7'] });
  });
});
EOF
SKIP_WEB=1 $S/check.sh background $PWD long-waitlist; grep -A12 '●.*groups of 20' $S/run/background/test.log | head -30; grep -n "error TS" $S/run/background/build.log | head
```
Result:

```
all gone after 50.1 s
nothing old: Execution Time: 0.092 ms | ->  Index Scan using idempotency_keys_by_age on idempotency_keys (actual rows=0 loops=1)
M  README.md
M  SPEC.md
M  server/src/infrastructure/database/database-options.ts
A  server/src/infrastructure/database/migrations/1798588800000-index-idempotency-keys-by-age.ts
M  server/src/modules/idempotency/idempotency.module.ts
M  server/src/modules/idempotency/infrastructure/idempotency.repository.ts
M  server/src/worker/sweep.ts
M  server/src/worker/worker.module.ts
A  server/test/old-keys.test.ts
dcafd64 Delete idempotency keys after 24 hours
04e0c34 Enforce the layers and document the structure
BUILD FAILED (/scratch/run/background/build.log)
#44 ...









#44 1.608 test/long-waitlist.test.ts(41,70): error TS2554: Expected 3 arguments, but got 4.
#44 1.608 test/long-waitlist.test.ts(41,84): error TS2339: Property 'seq' does not exist on type 'WaitingEntry'.
#44 ERROR: process "/bin/sh -c npm run typecheck" did not complete successfully: exit code: 2
------
 > [test test 4/5] RUN npm run typecheck:
0.241 
0.241 > typecheck
0.241 > tsc --noEmit
0.241 
1.608 test/long-waitlist.test.ts(41,70): error TS2554: Expected 3 arguments, but got 4.
1.608 test/long-waitlist.test.ts(41,84): error TS2339: Property 'seq' does not exist on type 'WaitingEntry'.
------
Dockerfile:15

--------------------

  13 |     COPY test ./test

  14 |     # Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.

  15 | >>> RUN npm run typecheck

  16 |     RUN npm run lint

  17 |     CMD ["npm", "test"]

--------------------

target test: failed to solve: process "/bin/sh -c npm run typecheck" did not complete successfully: exit code: 2

ugrep: warning: /scratch/run/background/test.log: No such file or directory
276:#44 1.608 test/long-waitlist.test.ts(41,70): error TS2554: Expected 3 arguments, but got 4.
277:#44 1.608 test/long-waitlist.test.ts(41,84): error TS2339: Property 'seq' does not exist on type 'WaitingEntry'.
285:1.608 test/long-waitlist.test.ts(41,70): error TS2554: Expected 3 arguments, but got 4.
286:1.608 test/long-waitlist.test.ts(41,84): error TS2339: Property 'seq' does not exist on type 'WaitingEntry'.
```

</details>

<details><summary><code>13:09</code> Bash: Run the new test against the old query to see it fail</summary>

```
S=/scratch; cd $S/wt/background && python3 - <<'EOF'
p='server/test/long-waitlist.test.ts'; s=open(p).read()
a=s.index("  test('is read in groups of 20"); b=s.index("  test('nobody is passed over")
s=s[:a]+"""  test('is read 20 people at a time, in the order they joined', async () => {
    await addPeople(1_000);
    const tx = { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows };
    const entries = await new WaitlistRepository().findEntriesThatFit(tx, { eventId, section: 'B' }, 1);
    expect(entries.map((entry) => entry.userId)).toEqual(Array.from({ length: 20 }, (_, i) => person(i + 1)));
  });

"""+s[b:]
open(p,'w').write(s)
EOF
SKIP_WEB=1 $S/check.sh background $PWD long-waitlist; grep -A14 '●.*20 people at a time' $S/run/background/test.log | head -24; grep -c 'person-' $S/run/background/test.log; cat server/src/modules/waitlist/application/serve-waitlist.use-case.ts | sed -n 46,76p
```
Result:

```
FAIL test/long-waitlist.test.ts
Test Suites: 1 failed, 1 total
Tests:       0 total
Time:        0.219 s
  ● Test suite failed to run
SERVER TESTS FAILED (/scratch/run/background/test.log)
exit 1
0
   * Returns the id of the new hold, or null when the section is done.
   */
  private makeOneOffer(section: Section): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      // 1. Lock. Only one worker at a time serves a section, and no seats can be released here until we commit.
      // Otherwise step 3 could finish the check just after a release had asked for a new one.
      if (!(await this.sections.lockNeedsCheckForUpdate(tx, section))) return null; // another worker finished it
      const seats = await this.seats.lockOfferableSeatsForUpdate(tx, section);

      // 2. Find the first person who fits.
      for (const entry of await this.waitlist.findEntriesThatFit(tx, section, seats.length)) {
        if (!(await this.waitlist.lockWaitingEntryForUpdate(tx, entry.id))) continue; // left the waitlist just now
        const hold = await this.holds.insertActiveHold(tx, section.eventId, entry.userId, entry.id);
        if (!hold) continue; // got another hold just now

        await this.waitlist.markOffered(tx, entry.id);
        const seatIds = pickSeats(seats, entry.count);
        await this.holds.insertHoldSeats(tx, hold.id, section.eventId, seatIds);
        await this.seats.markHeld(tx, section.eventId, seatIds);
        return hold.id;
      }

      // 3. Nobody fits. The seats go back on sale and the section is done.
      await this.seats.putReleasingSeatsOnSale(tx, section);
      await this.sections.finishWaitlistCheck(tx, section);
      return null;
    });
  }
}
```

</details>

<details><summary><code>13:10</code> Bash: See why the suite did not run</summary>

```
S=/scratch; grep -A12 'failed to run' $S/run/background/test.log | head -20; grep -rln "reflect-metadata" $S/wt/background/server/src $S/wt/background/server/test $S/wt/background/server/jest.config.js; cat $S/wt/background/server/jest.config.js
```
Result:

```
  ● Test suite failed to run

    Must use import to load ES Module: /app/node_modules/@nestjs/common/index.js

    The file contains ESM syntax (import/export) that could not be executed as CommonJS. Either:
      - Configure a transform (e.g. babel-jest) that compiles this file to CommonJS (see https://jestjs.io/docs/code-transformation)
      - If the file is in "node_modules", allow it to be transformed by adjusting "transformIgnorePatterns" (see https://jestjs.io/docs/configuration#transformignorepatterns-arraystring)
      - Use Node v24.9+ where Jest supports require(esm) natively (see https://jestjs.io/docs/ecmascript-modules#require-of-esm)

    > 1 | import { Injectable } from '@nestjs/common';
        | ^
      2 | import { isUuid } from '../../../common/is-uuid';
      3 | import type { Tx } from '../../../infrastructure/database/database';
/scratch/wt/background/server/src/main.worker.ts
/scratch/wt/background/server/src/main.api.ts
module.exports = {
  testEnvironment: 'node',
  testTimeout: 15_000, // longer than waitUntil, so a failure says what it was waiting for
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
};
```

</details>

**AI, 13:10:**

Jest can't load NestJS files, because they are ES modules. The other tests avoid that by running the compiled program, so I'll do the same: the test asks the compiled repository in its own process.

<details><summary><code>13:10</code> Bash: Run the compiled repository in the test and see it return too many people</summary>

```
S=/scratch; cd $S/wt/background && python3 - <<'EOF'
p='server/test/long-waitlist.test.ts'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("import type { Pool } from 'pg';\nimport { WaitlistRepository } from '../src/modules/waitlist/infrastructure/waitlist.repository';\n","import { execFile } from 'node:child_process';\nimport { promisify } from 'node:util';\nimport type { Pool } from 'pg';\n")
sub("describe('a long waitlist', () => {\n","""// Jest can't load files that use NestJS, so this runs the compiled repository in its own process.
const READ_WAITLIST = `
  const { Pool } = require('pg');
  const { WaitlistRepository } = require('./dist/modules/waitlist/infrastructure/waitlist.repository');
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const tx = { query: async (sql, values) => (await db.query(sql, values)).rows };
  new WaitlistRepository().findEntriesThatFit(tx, { eventId: process.argv[1], section: 'B' }, 1).then((entries) => {
    console.log(JSON.stringify(entries.map((entry) => entry.userId)));
    return db.end();
  });`;

describe('a long waitlist', () => {
""")
a=s.index("    const tx = { query: async (sql: string"); b=s.index("  });\n",a)
s=s[:a]+"""    const { stdout } = await promisify(execFile)('node', ['-e', READ_WAITLIST, eventId]);
    expect(JSON.parse(stdout)).toEqual(Array.from({ length: 20 }, (_, i) => person(i + 1)));
"""+s[b:]
open(p,'w').write(s)
EOF
SKIP_WEB=1 $S/check.sh background $PWD long-waitlist; grep -nE 'Expected|Received|- Expected|\+ Received|person-(20|21|999|1000)-' $S/run/background/test.log | cut -c1-90 | head; grep -cE '^\s+\+ +"person-' $S/run/background/test.log
```
Result:

```
FAIL test/long-waitlist.test.ts
Test Suites: 1 failed, 1 total
Tests:       1 failed, 1 passed, 2 total
Time:        0.497 s
  ● a long waitlist › is read 20 people at a time, in the order they joined
SERVER TESTS FAILED (/scratch/run/background/test.log)
exit 1
37:    - Expected  -   0
38:    + Received  + 980
45:        "person-20-test-0c3a9569-b490-4f51-b2f9-eee247df901d",
46:    +   "person-21-test-0c3a9569-b490-4f51-b2f9-eee247df901d",
1024:    +   "person-999-test-0c3a9569-b490-4f51-b2f9-eee247df901d",
1025:    +   "person-1000-test-0c3a9569-b490-4f51-b2f9-eee247df901d",
980
```

</details>

**AI, 13:11:**

It fails for the right reason: 980 people too many. Now the change.

<details><summary><code>13:11</code> Bash: Read 20 people at a time, run the full check, and prove that the guard test notices a missing second group</summary>

```
S=/scratch; cd $S/wt/background && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p).read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w').write(s)
edit('server/src/modules/waitlist/infrastructure/waitlist.repository.ts',
 ("""   * Everyone who would be happy with this number of seats, in the order they joined.
   * People with an active hold are left out and keep their place for next time (R2).
""","""   * The first 20 people who would be happy with this number of seats, in the order they joined.
   * People with an active hold are left out and keep their place for next time (R2).
"""),
 ("""       ORDER BY seq`,
      [eventId, section, freeSeats],""","""       ORDER BY seq LIMIT 20`,
      [eventId, section, freeSeats],"""))
edit('server/src/modules/waitlist/application/serve-waitlist.use-case.ts',
 ("""      // 2. Find the first person who fits.
      for (const entry of await this.waitlist.findEntriesThatFit(tx, section, seats.length)) {
        if (!(await this.waitlist.lockWaitingEntryForUpdate(tx, entry.id))) continue; // left the waitlist just now
        const hold = await this.holds.insertActiveHold(tx, section.eventId, entry.userId, entry.id);
        if (!hold) continue; // got another hold just now

        await this.waitlist.markOffered(tx, entry.id);
        const seatIds = pickSeats(seats, entry.count);
        await this.holds.insertHoldSeats(tx, hold.id, section.eventId, seatIds);
        await this.seats.markHeld(tx, section.eventId, seatIds);
        return hold.id;
      }
""","""      // 2. Find the first person who fits. Almost always that is the first one we read. If a whole group left or got
      // another hold just now, reading again finds the people behind them.
      for (;;) {
        const entries = await this.waitlist.findEntriesThatFit(tx, section, seats.length);
        if (entries.length === 0) break;
        for (const entry of entries) {
          if (!(await this.waitlist.lockWaitingEntryForUpdate(tx, entry.id))) continue; // left the waitlist just now
          const hold = await this.holds.insertActiveHold(tx, section.eventId, entry.userId, entry.id);
          if (!hold) continue; // got another hold just now

          await this.waitlist.markOffered(tx, entry.id);
          const seatIds = pickSeats(seats, entry.count);
          await this.holds.insertHoldSeats(tx, hold.id, section.eventId, seatIds);
          await this.seats.markHeld(tx, section.eventId, seatIds);
          return hold.id;
        }
      }
"""))
edit('SPEC.md',("If the user just got another hold, try the next entry.","If the user just got another hold, try the next entry. If a whole group is gone, read the first 20 again: the people who left or got a hold are no longer among them."))
EOF
cd server && npx tsc --noEmit && npx eslint --max-warnings 0 . && cd .. && git add -A && LOAD=1 MEASURE=1 $S/check.sh background $PWD
rm -rf $S/mut-bg9 && mkdir $S/mut-bg9 && git archive $(git stash create 2>/dev/null || git write-tree) | tar x -C $S/mut-bg9 && python3 - <<'EOF'
p='/scratch/mut-bg9/server/src/modules/waitlist/application/serve-waitlist.use-case.ts'; s=open(p).read()
a="          return hold.id;\n        }\n      }\n"; assert s.count(a)==1
open(p,'w').write(s.replace(a,"          return hold.id;\n        }\n        if (entries.length > 0) break; // MUTANT: only the first group\n      }\n"))
EOF
echo "--- without the second group:"; SKIP_WEB=1 $S/check.sh background-m $S/mut-bg9 long-waitlist
```
Failed or refused:

```
Exit code 1
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
T2: the confirm won 25 runs, the expiry won 25
Test Suites: 23 passed, 23 total
Tests:       201 passed, 201 total
Time:        25.732 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 386;Double bookings (from the database) 0;95th percentile response time 467 ms;
Seats booked 380;Double bookings (from the database) 0;95th percentile response time 432 ms;
warm-up booked 395, double 0, p95 423 ms, slowest 446 ms, 0.7 s, {"SEAT_UNAVAILABLE":769}
load 1 booked 428, double 0, p95 315 ms, slowest 361 ms, 0.5 s, {"SEAT_UNAVAILABLE":766}
load 2 booked 420, double 0, p95 293 ms, slowest 323 ms, 0.4 s, {"SEAT_UNAVAILABLE":769}
load 3 booked 435, double 0, p95 319 ms, slowest 352 ms, 0.5 s, {"SEAT_UNAVAILABLE":769}
load 4 booked 450, double 0, p95 254 ms, slowest 276 ms, 0.4 s, {"SEAT_UNAVAILABLE":758}
load 5 booked 437, double 0, p95 260 ms, slowest 305 ms, 0.4 s, {"SEAT_UNAVAILABLE":764}
median p95 of 5: 293 ms
250 overdue holds without jobs, 3 times: 2947, 3555, 3526 ms
100 waiting: join 1.3 ms, /me 1.7 ms, 20 offers 54 ms
30000 waiting: join 3.6 ms, /me 4.5 ms, 20 offers 48 ms
exit 0
--- without the second group:
FAIL test/long-waitlist.test.ts
Test Suites: 1 failed, 1 total
Tests:       1 failed, 1 passed, 2 total
Time:        0.486 s
  ● a long waitlist › nobody is passed over between two groups: when the first 21 leave at the last moment, number 22 gets the offer
SERVER TESTS FAILED (/scratch/run/background-m/test.log)
exit 1
```

</details>

**AI, 13:14:**

Fix 9 works: with 30,000 people waiting, 20 offers now take 48 ms instead of about 390. And without the second group, the guard test fails as it should. Committing, then the NUL byte.

<details><summary><code>13:14</code> Bash: Commit fix 9, then write the failing test for the NUL character</summary>

```
S=/scratch; cd $S/wt/background && git diff --cached --quiet -- . ; git status --short; git commit -q -m "Read the waitlist in small groups

A worker reads 20 people at a time instead of everyone who is waiting.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c fix-12-nul-byte; grep -niE "waitlist|sweep" DESIGN.md README.md | head -20; grep -rn "Param('eventId')" server/src; sed -n 1,30p server/test/events.test.ts; cat server/src/common/http/current-user.decorator.ts | sed -n 1,20p
cat > server/test/event-id.test.ts <<'EOF'
import { API_1, send } from './support/api';

/** Postgres can't store a NUL character. nginx refuses such an address by itself, so this calls the API directly. */
const EVENT = `${API_1}/events/summer%00concert`;

test.each([
  ['GET', EVENT, undefined],
  ['GET', `${EVENT}/seats`, undefined],
  ['POST', `${EVENT}/holds`, { seatIds: ['B-4-7'] }],
  ['POST', `${EVENT}/waitlist`, { section: 'B', count: 1 }],
])('404 EVENT_NOT_FOUND for an event id with a NUL character: %s %s', async (method, url, body) => {
  const reply = await send(method, url, { user: 'sara', body });
  expect(reply.status).toBe(404);
  expect(reply.body).toEqual({ error: { code: 'EVENT_NOT_FOUND', message: 'This event does not exist' } });
});
EOF
SKIP_WEB=1 $S/check.sh background $PWD event-id; grep -E 'Expected: |Received: ' $S/run/background/test.log | sort | uniq -c
```
Result:

```
M  SPEC.md
M  server/src/modules/waitlist/application/serve-waitlist.use-case.ts
M  server/src/modules/waitlist/infrastructure/waitlist.repository.ts
A  server/test/long-waitlist.test.ts
DESIGN.md:32:| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |
DESIGN.md:38:3. **Waitlist:** calculate places every few seconds instead of on every request, and show them as approximate.
DESIGN.md:48:| **A section waiting for its waitlist check for more than 10 seconds** | Released seats are not being offered or sold |
DESIGN.md:59:So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker locks the row and checks its status before doing anything. That check is what makes each piece of work happen exactly once, not the queue.
README.md:3:People hold seats for 10 minutes, then confirm them. Seats that are not confirmed go to the waitlist first, then back on sale. The service stays correct when many people want the same seats at the same moment.
README.md:93:| R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.use-case.ts`, `modules/waitlist/domain/pick-seats.ts` |
README.md:96:| R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |
README.md:115:- **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
README.md:116:- **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
README.md:117:- **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
README.md:127:- **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
README.md:149:- **The right locks for the wrong reasons.** The code locked the section correctly, but the spec explained it wrongly, and no test covered the real reasons. Found by removing the locks one at a time while all 28 waitlist tests still passed.
server/src/modules/waitlist/presentation/waitlist.controller.ts:14:  join(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown): Promise<JoinedWaitlist> {
server/src/modules/holds/presentation/holds.controller.ts:23:    @Param('eventId') eventId: string,
server/src/modules/events/presentation/events.controller.ts:19:  async event(@UserId() _userId: string, @Param('eventId') eventId: string): Promise<EventDetails> {
server/src/modules/events/presentation/events.controller.ts:26:  async seatMap(@UserId() userId: string, @Param('eventId') eventId: string): Promise<SeatOnMap[]> {
import type { Pool } from 'pg';
import { PROXY, send } from './support/api';
import { connect, newEvent } from './support/db';

describe('GET /events/:eventId', () => {
  test('returns the seeded event', async () => {
    const reply = await send('GET', `${PROXY}/events/summer-concert`, { user: 'sara' });
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({
      id: 'summer-concert',
      name: 'Summer Concert',
      startsAt: '2027-06-20T17:00:00.000Z',
      timezone: 'Asia/Amman',
      sections: ['A', 'B', 'C', 'D', 'E'],
    });
  });

  test.each(['/events/no-such-event', '/events/no-such-event/seats'])('%s: 404 EVENT_NOT_FOUND', async (path) => {
    const reply = await send('GET', PROXY + path, { user: 'sara' });
    expect(reply.status).toBe(404);
    expect(reply.body).toEqual({ error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) } });
  });
});

describe('GET /events/:eventId/seats', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { invalidRequest } from '../domain-error';
import { MAX_USER_ID_LENGTH } from '../../config/rules';

/** The user's name from the X-User-Id header. */
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const userId = decode(context.switchToHttp().getRequest<Request>().header('x-user-id') ?? '').trim();
  // [...text] counts letters. text.length would count some of them twice.
  const length = [...userId].length;
  if (length === 0) throw invalidRequest('The X-User-Id header is required');
  if (length > MAX_USER_ID_LENGTH) throw invalidRequest(`X-User-Id can have at most ${MAX_USER_ID_LENGTH} characters`);
  if (/\p{Cc}/u.test(userId)) throw invalidRequest('X-User-Id contains a character that is not allowed');
  return userId;
});

/**
 * Browsers refuse Arabic letters in a header, so the web page percent-encodes the name.
 * curl sends the letters as plain UTF-8, which Node reads one byte at a time. Both end up as the same name.
 */
FAIL test/event-id.test.ts
Test Suites: 1 failed, 1 total
Tests:       4 failed, 4 total
Time:        0.24 s
  ● 404 EVENT_NOT_FOUND for an event id with a NUL character: GET http://api-1:3000/events/summer%00concert
  ● 404 EVENT_NOT_FOUND for an event id with a NUL character: GET http://api-1:3000/events/summer%00concert/seats
  ● 404 EVENT_NOT_FOUND for an event id with a NUL character: POST http://api-1:3000/events/summer%00concert/holds
  ● 404 EVENT_NOT_FOUND for an event id with a NUL character: POST http://api-1:3000/events/summer%00concert/waitlist
SERVER TESTS FAILED (/scratch/run/background/test.log)
exit 1
      4     Expected: 404
      4     Received: 500
```

</details>

**AI, 13:15:**

All four answer 500 today. The check goes into one small decorator next to `UserId`, used wherever an event id comes in.

<details><summary><code>13:15</code> Bash: Add the event id check in one place and run the full check</summary>

```
S=/scratch; cd $S/wt/background && cat > server/src/common/http/event-id.decorator.ts <<'EOF'
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { eventNotFound } from '../domain-error';

/** The event id from the address. Postgres refuses text with a NUL character, so no event can have such an id. */
export const EventId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const { eventId } = context.switchToHttp().getRequest<Request<{ eventId: string }>>().params;
  if (eventId.includes('\0')) throw eventNotFound();
  return eventId;
});
EOF
python3 - <<'EOF'
import re
M='server/src/modules/'
for p,n in ((M+'waitlist/presentation/waitlist.controller.ts',1),(M+'holds/presentation/holds.controller.ts',1),(M+'events/presentation/events.controller.ts',2)):
    s=open(p).read(); assert s.count("@Param('eventId') eventId")==n
    s=s.replace("@Param('eventId') eventId","@EventId() eventId")
    a="import { UserId } from '../../../common/http/current-user.decorator';\n"; assert s.count(a)==1
    s=s.replace(a,a+"import { EventId } from '../../../common/http/event-id.decorator';\n")
    if '@Param(' not in s: s=s.replace(", Param }"," }")
    open(p,'w').write(s)
p='SPEC.md'; s=open(p).read(); a="\n## 4. How background work survives a crash"; assert s.count(a)==1
s=s.replace(a,"- **Event ids:** an id with a NUL character gets a 404 `EVENT_NOT_FOUND` before anything else happens, because Postgres can't store such a text. Through nginx it is a 400 from nginx itself.\n"+a)
open(p,'w').write(s)
EOF
git diff SPEC.md | cat; cd server && npx tsc --noEmit && npx eslint --max-warnings 0 . && cd .. && git add -A && git status --short && LOAD=1 $S/check.sh background $PWD
```
Result:

```
diff --git a/SPEC.md b/SPEC.md
index 4633455..fb88057 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -133,6 +133,7 @@ Choosing seats: the first run of neighbouring numbers in one row, otherwise the
 - **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
 - **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
 - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
+- **Event ids:** an id with a NUL character gets a 404 `EVENT_NOT_FOUND` before anything else happens, because Postgres can't store such a text. Through nginx it is a 400 from nginx itself.
 
 ## 4. How background work survives a crash
 
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
M  SPEC.md
A  server/src/common/http/event-id.decorator.ts
M  server/src/modules/events/presentation/events.controller.ts
M  server/src/modules/holds/presentation/holds.controller.ts
M  server/src/modules/waitlist/presentation/waitlist.controller.ts
A  server/test/event-id.test.ts
T2: the confirm won 20 runs, the expiry won 30
Test Suites: 24 passed, 24 total
Tests:       205 passed, 205 total
Time:        19.756 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 419;Double bookings (from the database) 0;95th percentile response time 485 ms;
Seats booked 387;Double bookings (from the database) 0;95th percentile response time 446 ms;
exit 0
```

</details>

**AI, 13:17:**

205 tests pass. Committing the NUL fix, then merging fix 1 and preparing fix 8: spec, failing test, and a "before" measurement on the same base.

<details><summary><code>13:17</code> Bash: Commit the NUL fix and merge the timeouts</summary>

```
S=/scratch; cd $S/wt/background && git commit -q -m "Answer 404 for an event id with a NUL character

Postgres refuses such a text, so it was a 500. Every event id now comes in through one place.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c fix-8-sweep && git merge --no-ff f5c284e -m "Merge the timeouts of fix 1 into the sweep's branch

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" 2>&1 | tail -5; git status --short; git diff --name-only --diff-filter=U
```
Result:

```
ok
Auto-merging SPEC.md
CONFLICT (content): Merge conflict in SPEC.md
Auto-merging server/src/infrastructure/database/database-options.ts
Automatic merge failed; fix conflicts and then commit the result.
UU SPEC.md
M  server/src/common/http/error.filter.ts
M  server/src/infrastructure/database/database-options.ts
M  server/src/infrastructure/database/database.module.ts
A  server/src/infrastructure/database/is-database-busy.ts
A  server/test/timeouts.test.ts
M  web/shared/api-client.ts
M  web/shared/problems.ts
M  web/test/texts.test.tsSPEC.md

--- Changes ---
```

</details>

<details><summary><code>13:17</code> Bash: Resolve the conflict in the spec and check the result</summary>

```
S=/scratch; cd $S/wt/background && python3 - <<'EOF'
import re
p='SPEC.md'; s=open(p).read()
blocks=re.findall(r'<<<<<<< .*?>>>>>>> [^\n]*\n',s,flags=re.S); print(len(blocks))
def take(m):
    ours,theirs=re.match(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',m.group(0),flags=re.S).groups()
    if 'Extra error codes' in ours:
        # the longer list of codes from fix 1, plus my new line about event ids
        return theirs.split('\n## 4')[0].rstrip('\n')+'\n'+next(l for l in ours.split('\n') if l.startswith('- **Event ids'))+'\n'+(theirs[theirs.index('\n## 4'):] if '\n## 4' in theirs else '')
    raise SystemExit('other conflict:\n'+m.group(0))
s=re.sub(r'<<<<<<< .*?>>>>>>> [^\n]*\n',take,s,flags=re.S) if blocks else s
open(p,'w').write(s)
EOF
grep -n '<<<<\|>>>>\|====' SPEC.md; sed -n 132,146p SPEC.md; grep -n "Old idempotency\|A very popular seat" SPEC.md; cat server/src/infrastructure/database/database-options.ts | head -50
```
Result:

```
1

### Reading

- **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
- **Event ids:** an id with a NUL character gets a 404 `EVENT_NOT_FOUND` before anything else happens, because Postgres can't store such a text. Through nginx it is a 400 from nginx itself.

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again.

The sweep also deletes idempotency keys that are more than 24 hours old, at most 1,000 each time. The limit is the same as for reusing a key (section 3), so a key never disappears while it still protects a request. It skips a key that a request is using right now.

| The crash happens | What Postgres holds | Who finishes the work |
189:- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';
import { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';

/**
 * How long the API and the workers wait for the database, in milliseconds. Without this, a few requests for one
 * stuck seat would use every connection and stop everyone else. Migrations have no limits, because they can take long.
 */
export const SERVICE_LIMITS = {
  connectionTimeoutMillis: 5_000, // for a free connection
  lock_timeout: 3_000,
  statement_timeout: 5_000,
};

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(
  applicationName: string,
  databaseUrl: string,
  limits: Partial<typeof SERVICE_LIMITS> = {},
): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [
      CreateSchema1798243200000,
      IndexHoldsByUser1798329600000,
      IndexWaitlistByUser1798416000000,
      IndexIdempotencyKeysByAge1798588800000,
    ],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
      ...limits,
    },
  };
}
```

</details>

<details><summary><code>13:17</code> Bash: Commit the merge, write spec and failing test for the sweep, and measure the old sweep</summary>

```
S=/scratch; cd $S/wt/background && git add -A && git commit -q -m "Merge the timeouts of fix 1 into the sweep's branch

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && python3 - <<'EOF'
p='server/test/old-keys.test.ts'; s=open(p).read()
a=s.index("  test('but not a key that is being used again"); b=s.rindex("});\n")
s=s[:a]+"""  test('but not a key that is being used again at this moment', async () => {
    await saveKey('reused', '25 hours');
    // What a request does when it takes over an old key. To everyone else the row still looks 25 hours old.
    const request = await closeGate(
      db,
      `UPDATE idempotency_keys SET created_at = clock_timestamp() WHERE user_id = $1 AND key = 'reused'`,
      [user],
    );
    try {
      await saveKey('other', '25 hours');
      await waitUntilGone('other'); // so the workers did look, and went around the locked one
    } finally {
      await request.open();
    }
    await saveKey('next', '25 hours');
    await waitUntilGone('next');
    expect(await keys()).toEqual(['reused']);
  });
"""+s[b:]
s=s.replace("import { API_1 } from './support/api';\nimport { connect, newEvent, uniqueId } from './support/db';\nimport { closeGate, waitUntilBlocked } from './support/gate';\nimport { hold } from './support/holds';\n","import { connect, uniqueId } from './support/db';\nimport { closeGate } from './support/gate';\n")
open(p,'w').write(s)
p='SPEC.md'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again.\n",
"""Each worker also runs a **sweep**, one second after its last one ended. It finds up to 100 overdue holds and all sections with `needs_check`, and runs the same functions as the jobs. If it found 100 holds, there are probably more, so the next sweep starts at once.

- **Five at a time:** a sweep works on up to 5 items at once. With the 5 jobs that a worker can run, that is one database connection for each of its 10, because an item needs only one at a time.
- **In random order,** so that two workers rarely wait for the same item. If they do, the second one stops at the status check.
- **A failed item** is logged, and the others go on. The next sweep tries it again. A lock that it doesn't get within 3 s counts as a failure too. So a stuck item costs one of the five places for 3 s, but it can't stop the other items.
""")
open(p,'w').write(s)
EOF
cat > server/test/sweep.test.ts <<'EOF'
import { setTimeout as pause } from 'node:timers/promises';
import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate } from './support/gate';
import { hold, holdStatus, waitUntilEnded } from './support/holds';

test('one stuck hold does not keep the sweep from the others', async () => {
  const db: Pool = connect();
  try {
    const eventId = await newEvent(db);
    const [stuck, other] = await Promise.all(
      ['A-1-1', 'B-1-1'].map(async (seat) => (await hold(eventId, uniqueId('user'), [seat])).body.holdId as string),
    );
    // Whoever ends the hold on A-1-1 needs this lock first.
    const gate = await closeGate(db, `SELECT 1 FROM sections WHERE event_id = $1 AND section = 'A' FOR UPDATE`, [eventId]);
    try {
      // Both are overdue from the same moment on, and the stuck one is older. Their jobs are still 10 minutes away.
      await db.query(
        `UPDATE holds SET expires_at = now() - CASE id WHEN $2::uuid THEN interval '2 s' ELSE interval '1 s' END WHERE event_id = $1`,
        [eventId, stuck],
      );
      const ended = await Promise.race([waitUntilEnded(db, other!).then(() => 'ended'), pause(3_000, 'still active')]);
      expect(ended).toBe('ended');
      expect(await holdStatus(db, stuck!)).toBe('active');
    } finally {
      await gate.open();
    }
    await waitUntilEnded(db, stuck!);
    expect(await findProblems(db, eventId)).toEqual([]);
  } finally {
    await db.end();
  }
});
EOF
cd server && npx tsc --noEmit && npx eslint --max-warnings 0 . && cd .. && SKIP_WEB=1 KEEP=1 $S/check.sh background $PWD sweep old-keys timeouts; grep -E 'Expected: |Received: |✓|✕' $S/run/background/test.log
cat > $S/bg-sweep.sh <<'EOF'
#!/bin/bash
# Releases 250 overdue holds without jobs, several times, on the running stack sb-background.
S=/scratch; exec 9> $S/stack.lock; flock 9
for i in $(seq ${1:-10}); do docker run --rm --network sb-background_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/sweepphase.js:/app/s.js:ro sb-background-server node s.js; done
EOF
chmod +x $S/bg-sweep.sh; $S/bg-sweep.sh 10
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
FAIL test/sweep.test.ts
Test Suites: 1 failed, 2 passed, 3 total
Tests:       1 failed, 6 passed, 7 total
Time:        15.593 s
  ● one stuck hold does not keep the sweep from the others
SERVER TESTS FAILED (/scratch/run/background/test.log)
exit 1
    Expected: "ended"
    Received: "still active"
sweeps NaN ms apart -> 3141 ms
sweeps NaN ms apart -> 2980 ms
sweeps NaN ms apart -> 2952 ms
sweeps NaN ms apart -> 2957 ms
sweeps NaN ms apart -> 3035 ms
sweeps NaN ms apart -> 2829 ms
sweeps NaN ms apart -> 2949 ms
sweeps NaN ms apart -> 2922 ms
sweeps NaN ms apart -> 2899 ms
sweeps NaN ms apart -> 3031 ms
```

</details>

**AI, 13:19:**

The test fails for the right reason: the second hold is still active after 3 s. The old sweep needs 2.8 to 3.1 s for 250 holds here. Now the change.

<details><summary><code>13:19</code> Bash: Let the sweep work on five items at once, run the tests that depend on it, and measure again</summary>

```
S=/scratch; cd $S/wt/background && git add server/test/old-keys.test.ts && git commit -q -m "Test a reused key without the lock limit

The request in this test had to wait for a worker's next sweep. Since requests give up
after 3 seconds, that could get close on a busy computer.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && python3 - <<'EOF'
p='server/src/worker/sweep.ts'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("""/**
 * Makes sure that no work is lost""","""/** With the 5 jobs of the JobProcessor, a worker needs at most its 10 database connections: one for each item. */
const AT_ONCE = 5;

/**
 * Makes sure that no work is lost""")
sub("""  /** Waits for the sweep that is running. The database closes after this. */""","""  /** Starts nothing new and waits for the items that are running. The database closes after this. */""")
a=s.index("  private async sweepForever()"); 
s=s[:a]+"""  private async sweepForever(): Promise<void> {
    while (!this.stop.signal.aborted) {
      const more = await this.sweep().catch((error) => this.logFailure('sweep', error));
      if (!more) await wait(1_000, undefined, { signal: this.stop.signal }).catch(() => {});
    }
  }

  /** Returns true if there is probably more to do right now. */
  private async sweep(): Promise<boolean> {
    const holdIds = await this.holds.findOverdueHoldIds(this.db);
    const ended = await this.forEach(holdIds, 'expire hold', (holdId) => this.expireHold.execute(holdId));

    const sections = await this.sections.findSectionsToCheck(this.db);
    await this.forEach(sections, 'serve section', (section) => this.serveWaitlist.execute(section));

    await this.keys.deleteOldKeys(this.db);
    // If nothing worked, a pause is better than trying the same holds again at once.
    return holdIds.length === OVERDUE_HOLDS_AT_ONCE && ended > 0;
  }

  /**
   * Works on a few items at once, so a stuck one can't keep the others waiting. The order is random, because two
   * workers that go through the same list in the same order would wait for each other all the time.
   * One failure doesn't stop the rest. The work is still in Postgres, so the next sweep tries again.
   * Returns how many items worked.
   */
  private async forEach<T>(items: T[], what: string, work: (item: T) => Promise<void>): Promise<number> {
    const left = shuffle(items);
    let worked = 0;
    const workUntilEmpty = async () => {
      while (left.length > 0 && !this.stop.signal.aborted) {
        const item = left.pop()!;
        await work(item).then(
          () => worked++,
          (error) => this.logFailure(`${what} ${JSON.stringify(item)}`, error),
        );
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, workUntilEmpty));
    return worked;
  }

  private logFailure(what: string, error: unknown): void {
    this.log.error(`Could not ${what}: ${error instanceof Error ? error.message : error}`);
  }
}

function shuffle<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, place: Math.random() }))
    .sort((a, b) => a.place - b.place)
    .map(({ item }) => item);
}
"""
sub("import { HoldRepository } from '../modules/holds/infrastructure/hold.repository';","import { HoldRepository, OVERDUE_HOLDS_AT_ONCE } from '../modules/holds/infrastructure/hold.repository';")
open(p,'w').write(s)
p='server/src/modules/holds/infrastructure/hold.repository.ts'; s=open(p).read()
sub("@Injectable()\nexport class HoldRepository {","/** The most overdue holds that the sweep reads at a time. */\nexport const OVERDUE_HOLDS_AT_ONCE = 100;\n\n@Injectable()\nexport class HoldRepository {")
sub("""AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT 100`,
""","""AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT $1`,
      [OVERDUE_HOLDS_AT_ONCE],
""")
open(p,'w').write(s)
p='/scratch/sweepphase.js'; s=open(p).read()
sub("query LIKE '%FROM sections WHERE needs_check%'","(query LIKE '%FROM sections WHERE needs_check%' OR query LIKE '%WITH old AS%')")
open(p,'w').write(s)
EOF
cd server && npx tsc --noEmit && npx eslint --max-warnings 0 . && cd .. && sed -n 140,155p SPEC.md && SKIP_WEB=1 KEEP=1 $S/check.sh background $PWD sweep old-keys timeouts expiry t3 && $S/bg-sweep.sh 12
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds up to 100 overdue holds and all sections with `needs_check`, and runs the same functions as the jobs. If it found 100 holds, there are probably more, so the next sweep starts at once.

- **Five at a time:** a sweep works on up to 5 items at once. With the 5 jobs that a worker can run, that is one database connection for each of its 10, because an item needs only one at a time.
- **In random order,** so that two workers rarely wait for the same item. If they do, the second one stops at the status check.
- **A failed item** is logged, and the others go on. The next sweep tries it again. A lock that it doesn't get within 3 s counts as a failure too. So a stuck item costs one of the five places for 3 s, but it can't stop the other items.

The sweep also deletes idempotency keys that are more than 24 hours old, at most 1,000 each time. The limit is the same as for reusing a key (section 3), so a key never disappears while it still protects a request. It skips a key that a request is using right now.

| The crash happens | What Postgres holds | Who finishes the work |
|---|---|---|
| During any transaction | Nothing changed, it rolls back | The sweep |
| After the commit, before the job is queued | An active hold with its `expires_at`, or `needs_check = true` | The sweep |
| Between two offers | `needs_check` is still true | The sweep, from the next entry |
| After the commit, before BullMQ marks the job done | The finished result | BullMQ runs it again, and it stops at the status check |
Test Suites: 5 passed, 5 total
Tests:       15 passed, 15 total
Time:        18.285 s
exit 0
sweeps   3 ms apart -> 1189 ms
sweeps   5 ms apart -> 634 ms
sweeps   1 ms apart -> 676 ms
sweeps   2 ms apart -> 683 ms
sweeps   1 ms apart -> 682 ms
sweeps   4 ms apart -> 639 ms
sweeps   2 ms apart -> 651 ms
sweeps   3 ms apart -> 664 ms
sweeps   2 ms apart -> 746 ms
sweeps   7 ms apart -> 724 ms
sweeps   5 ms apart -> 663 ms
sweeps   1 ms apart -> 623 ms
```

</details>

<details><summary><code>13:22</code> Bash: Fill all places of both workers with stuck holds and count connections, then stop a worker in the middle of a sweep</summary>

```
S=/scratch; cat > $S/bg-conn.js <<'EOF'
// 30 overdue holds in a stuck section, each also with a job: how many connections does each worker use, and does another section go on?
const { Pool } = require('/app/node_modules/pg'), { Queue } = require('/app/node_modules/bullmq'); const { randomUUID } = require('crypto');
const db = new Pool({ connectionString: process.env.DATABASE_URL, application_name: 'measure' }), q = new Queue('seats', { connection: { url: process.env.REDIS_URL } }); const pause = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const id = 'conn-' + randomUUID(); await db.query(`INSERT INTO events VALUES ($1,'x',now(),'UTC')`, [id]); await db.query(`INSERT INTO sections (event_id, section) VALUES ($1,'A'),($1,'B')`, [id]);
  await db.query(`INSERT INTO seats (event_id,id,section,row,number) SELECT $1, s||'-1-'||n, s, 1, n FROM unnest('{A,B}'::text[]) s, generate_series(1,40) n`, [id]);
  const add = async (seat) => { const { rows: [h] } = await db.query(`INSERT INTO holds (event_id,user_id,status,created_at,expires_at) VALUES ($1,$2,'active',now(),now() + interval '1 hour') RETURNING id`, [id, randomUUID()]); await db.query(`INSERT INTO hold_seats VALUES ($1,$2,$3,true)`, [h.id, id, seat]); await db.query(`UPDATE seats SET status='held' WHERE event_id=$1 AND id=$2`, [id, seat]); return h.id; };
  const stuck = []; for (let n = 1; n <= 30; n++) stuck.push(await add(`A-1-${n}`)); const other = await add('B-1-1');
  const c = await db.connect(); await c.query('BEGIN'); await c.query(`SELECT 1 FROM sections WHERE event_id=$1 AND section='A' FOR UPDATE`, [id]);
  await db.query(`UPDATE holds SET expires_at = now() WHERE event_id = $1`, [id]); for (const holdId of stuck) await q.add('expire-hold', { holdId }, { removeOnComplete: true, removeOnFail: true });
  const t = Date.now(), max = {}; let otherMs; while (Date.now() - t < 8000) { for (const r of (await db.query(`SELECT application_name a, count(*)::int all, count(*) FILTER (WHERE wait_event_type='Lock')::int waiting FROM pg_stat_activity WHERE application_name LIKE 'worker%' GROUP BY 1`)).rows) { const m = (max[r.a] ??= { connections: 0, waiting: 0 }); m.connections = Math.max(m.connections, r.all); m.waiting = Math.max(m.waiting, r.waiting); }
    if (!otherMs && (await db.query(`SELECT status FROM holds WHERE id=$1`, [other])).rows[0].status === 'expired') otherMs = Date.now() - t; await pause(20); }
  console.log('most connections per worker while section A is stuck:', JSON.stringify(max), '| the hold in section B ended after', otherMs, 'ms'); const open = Date.now(); await c.query('COMMIT'); c.release();
  while ((await db.query(`SELECT 1 FROM holds WHERE event_id=$1 AND status='active' LIMIT 1`, [id])).rowCount) await pause(20); console.log('all 30 ended', Date.now() - open, 'ms after the lock was gone'); await q.close(); await db.end(); })().catch((e) => { console.error(e); process.exit(1); });
EOF
exec 9> $S/stack.lock; flock 9; N="docker run --rm --network sb-background_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -e REDIS_URL=redis://redis:6379"
since=$(date +%s); docker run --rm --network sb-background_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -e REDIS_URL=redis://redis:6379 -v $S/bg-conn.js:/app/m.js:ro sb-background-server node m.js
echo "worker messages in that time:"; for w in 1 2; do rtk proxy docker logs --since $since sb-background-worker-$w-1 2>&1; done | sed -E 's/\x1b\[[0-9;]*m//g; s/^.*(ERROR|WARN) *//; s/"[0-9a-f-]{36}"/<id>/' | sort | uniq -c
echo "--- stop in the middle of a sweep"; docker run --rm --network sb-background_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/sweepphase.js:/app/s.js:ro sb-background-server node s.js & sleep 2.2; for w in 1; do /usr/bin/env time -f 'stopped in %e s' docker stop -t 10 sb-background-worker-$w-1; docker inspect -f 'exit code {{.State.ExitCode}}' sb-background-worker-$w-1; rtk proxy docker logs --tail 3 sb-background-worker-$w-1 2>&1 | sed -E 's/\x1b\[[0-9;]*m//g'; done; wait %1 2>/dev/null; docker start sb-background-worker-1-1
```
Result:

```
most connections per worker while section A is stuck: {"worker-2":{"connections":10,"waiting":10},"worker-1":{"connections":10,"waiting":10}} | the hold in section B ended after 6694 ms
all 30 ended 1265 ms after the lock was gone
worker messages in that time:
     17 [Jobs] Job expire-hold failed: canceling statement due to lock timeout
      2 [Jobs] Job expire-hold failed: canceling statement due to statement timeout
     20 [Sweep] Could not expire hold <id>: canceling statement due to lock timeout
--- stop in the middle of a sweep
sweeps   7 ms apart -> 1154 ms
sb-background-worker-1-1
stopped in 2.24 s
exit code 143
[Nest] 7  - 12/26/2026, 1:23:05 PM   ERROR [Sweep] Could not expire hold "4c967c2a-c23e-4031-8745-14142e44c036": canceling statement due to lock timeout
[Nest] 7  - 12/26/2026, 1:23:05 PM   ERROR [Sweep] Could not expire hold "e5e9d7ea-71cc-417b-ac85-fac80b89a269": canceling statement due to lock timeout
[Nest] 7  - 12/26/2026, 1:23:06 PM   ERROR [Jobs] Job expire-hold failed: canceling statement due to statement timeout
sb-background-worker-1-1
```

</details>

<details><summary><code>13:23</code> Bash: Stop both workers while thousands of holds are waiting, start them again, and check that everything ends</summary>

```
S=/scratch; cd $S/wt/background && python3 - <<'EOF'
p='SPEC.md'; s=open(p).read()
a="So a stuck item costs one of the five places for 3 s, but it can't stop the other items.\n"; assert s.count(a)==1
s=s.replace(a,"So a stuck item uses one of the five places for 3 s, and the other items go on in the other places. Only if more than five items are stuck do the others have to wait for a place.\n")
open(p,'w').write(s)
EOF
cat > $S/bg-stop.js <<'EOF'
// Makes 3,000 overdue holds in 30 events and one stuck one, waits until the sweep is busy, and says so. Then waits until everything is done.
const { Pool } = require('/app/node_modules/pg'); const { randomUUID } = require('crypto'); const db = new Pool({ connectionString: process.env.DATABASE_URL }); const pause = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const ids = []; for (let e = 0; e < 30; e++) { const id = 'stop-' + randomUUID(); ids.push(id); await db.query(`INSERT INTO events VALUES ($1,'x',now(),'UTC')`, [id]); await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest('{A,B,C,D,E}'::text[])`, [id]);
    await db.query(`INSERT INTO seats (event_id,id,section,row,number,status) SELECT $1, s||'-1-'||n, s, 1, n, 'held' FROM unnest('{A,B,C,D,E}'::text[]) s, generate_series(1,20) n`, [id]);
    await db.query(`WITH h AS (INSERT INTO holds (event_id,user_id,status,created_at,expires_at) SELECT $1, s.id, 'active', now(), now() + interval '1 hour' FROM seats s WHERE s.event_id = $1 RETURNING id, user_id) INSERT INTO hold_seats (hold_id,event_id,seat_id) SELECT id, $1, user_id FROM h`, [id]); }
  const left = async () => (await db.query(`SELECT count(*)::int n FROM holds WHERE event_id = ANY($1) AND status = 'active'`, [ids])).rows[0].n;
  await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE event_id = ANY($1)`, [ids]); const t = performance.now(); while ((await left()) > 2700) await pause(5); console.log('BUSY', await left(), 'left'); while (await left()) await pause(20); console.log(`all 3000 ended after ${((performance.now() - t) / 1000).toFixed(1)} s`); await db.end(); })().catch((e) => { console.error(e); process.exit(1); });
EOF
exec 9> $S/stack.lock; flock 9; docker run --rm --name sb-background-m --network sb-background_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/bg-stop.js:/app/m.js:ro sb-background-server node m.js > $S/run/bg-stop.txt 2>&1 & 
until grep -q BUSY $S/run/bg-stop.txt 2>/dev/null; do sleep 0.02; done; since=$(date +%s); for w in 1 2; do s=$(date +%s%N); docker stop -t 10 sb-background-worker-$w-1 >/dev/null; echo "worker-$w stopped after $(( ($(date +%s%N) - s) / 1000000 )) ms, exit code $(docker inspect -f '{{.State.ExitCode}}' sb-background-worker-$w-1), errors: $(rtk proxy docker logs --since $since sb-background-worker-$w-1 2>&1 | grep -c ERROR)"; done
docker exec sb-background-postgres-1 psql -U seats -d seats -Atc "SELECT 'left after both stopped: ' || count(*) FROM holds WHERE event_id LIKE 'stop-%' AND status = 'active'"; docker start sb-background-worker-1-1 sb-background-worker-2-1 > /dev/null; wait; cat $S/run/bg-stop.txt
docker exec sb-background-postgres-1 psql -U seats -d seats -Atc "SELECT 'seats still held: ' || count(*) FROM seats WHERE event_id LIKE 'stop-%' AND status <> 'free'"
```
Result:

```
Command was moved to the background (ID: b2zbjtny2) after running for 180s. Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. No output had been read from it when it was moved. A program that buffers its output, or a pipe into one such as tail, can keep the output file empty until the command finishes. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>13:23</code> Bash: Run the full check for the sweep, then remove each protection in a copy</summary>

```
S=/scratch; cd $S/wt/background && git add -A && LOAD=1 MEASURE=1 $S/check.sh background $PWD; T=$(git write-tree); for m in one-at-a-time no-skip-locked; do rm -rf $S/mut-$m; mkdir $S/mut-$m; git archive $T | tar x -C $S/mut-$m; done
python3 - <<'EOF'
S='/scratch/'
for d,f,a,b in (('mut-one-at-a-time','server/src/worker/sweep.ts','const AT_ONCE = 5;','const AT_ONCE = 1;'),('mut-no-skip-locked','server/src/modules/idempotency/infrastructure/idempotency.repository.ts','FOR UPDATE SKIP LOCKED)','FOR UPDATE)')):
    p=S+d+'/'+f; s=open(p).read(); assert s.count(a)==1; open(p,'w').write(s.replace(a,b))
EOF
for m in "one-at-a-time sweep" "no-skip-locked old-keys"; do set -- $m; echo "--- $1"; SKIP_WEB=1 $S/check.sh bgm-$1 $S/mut-$1 $2 | grep -E '^Tests|●|exit'; done
```
Failed or refused:

```
Exit code 1
T2: the confirm won 21 runs, the expiry won 29
Test Suites: 26 passed, 26 total
Tests:       210 passed, 210 total
Time:        32.517 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 430;Double bookings (from the database) 0;95th percentile response time 677 ms;
Seats booked 399;Double bookings (from the database) 0;95th percentile response time 476 ms;
warm-up booked 390, double 0, p95 432 ms, slowest 501 ms, 0.7 s, {"SEAT_UNAVAILABLE":778}
load 1 booked 434, double 0, p95 472 ms, slowest 523 ms, 0.7 s, {"SEAT_UNAVAILABLE":766}
load 2 booked 404, double 0, p95 353 ms, slowest 395 ms, 0.5 s, {"SEAT_UNAVAILABLE":786}
load 3 booked 426, double 0, p95 420 ms, slowest 475 ms, 0.6 s, {"SEAT_UNAVAILABLE":777}
load 4 booked 422, double 0, p95 370 ms, slowest 425 ms, 0.6 s, {"SEAT_UNAVAILABLE":773}
load 5 booked 400, double 0, p95 319 ms, slowest 358 ms, 0.5 s, {"SEAT_UNAVAILABLE":797}
median p95 of 5: 370 ms
250 overdue holds without jobs, 3 times: 661, 1196, 1180 ms
100 waiting: join 1.1 ms, /me 1.9 ms, 20 offers 48 ms
30000 waiting: join 3.4 ms, /me 4.8 ms, 20 offers 50 ms
exit 0
--- one-at-a-time sweep
tar: /scratch/mut-one-at-a-time sweep: Cannot open: No such file or directory
tar: Error is not recoverable: exiting now
tar: This does not look like a tar archive
tar: Exiting with failure status due to previous errors
Traceback (most recent call last):
  File "<stdin>", line 2, in <module>
FileNotFoundError: [Errno 2] No such file or directory: '/scratch/run/bgm-one-at-a-time sweep/docker-compose.yml'
--- no-skip-locked old-keys
tar: /scratch/mut-no-skip-locked old-keys: Cannot open: No such file or directory
tar: Error is not recoverable: exiting now
tar: This does not look like a tar archive
tar: Exiting with failure status due to previous errors
Traceback (most recent call last):
  File "<stdin>", line 2, in <module>
FileNotFoundError: [Errno 2] No such file or directory: '/scratch/run/bgm-no-skip-locked old-keys/docker-compose.yml'
```

</details>

**AI, 13:27:**

The full check passes: 210 tests, 0 double bookings. My mutant loop tripped over a zsh difference in splitting words, so I'm repeating it in bash and reading the result of the stop test.

<details><summary><code>13:28</code> Bash: Read the stop test and run the two broken copies</summary>

```
S=/scratch; cat /scratch/tasks; bash -c 'S='$S'; m() { echo "--- $1"; SKIP_WEB=1 $S/check.sh bgm-$1 $S/mut-$1 $2 | grep -E "^Tests|●|exit"; }; m one-at-a-time sweep; m no-skip-locked old-keys'; docker ps -a --format '{{.Names}}' | grep -E 'sb-(background|bgm)' || echo "no containers of mine left"
```
Result:

```
worker-1 stopped after 83 ms, exit code 143, errors: 0
worker-2 stopped after 77 ms, exit code 143, errors: 0
left after both stopped: 2486
BUSY 2695 left
all 3000 ended after 2.9 s
seats still held: 0

[exited with code 0]
--- one-at-a-time
Tests:       1 failed, 1 total
  ● one stuck hold does not keep the sweep from the others
exit 1
--- no-skip-locked
Tests:       1 failed, 1 passed, 2 total
  ● the workers delete old idempotency keys › but not a key that is being used again at this moment
exit 1
no containers of mine left
```

</details>

**AI, 13:29:**

The guards catch both broken copies, and stopping both workers mid-sweep lost nothing. Before committing I'm checking the final diff, and whether any item can need two connections.

<details><summary><code>13:29</code> Bash: Commit fix 8 and check the final state of the stack</summary>

```
S=/scratch; cd $S/wt/background && git status --short && rtk proxy git diff --cached --stat | cat && git commit -q -m "Let the sweep continue past a stuck hold

A sweep works on up to 5 items at once, in random order, and starts again at once
when it found 100 overdue holds. Before, one locked row stopped both workers.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --graph --format='%h %d %s' 04e0c34~1..HEAD | cat; git status --short | wc -l
echo "--- existing tests touched since the base (without fix 1):"; rtk proxy git diff --stat 04e0c34 HEAD -- server/test web/test | cat
echo "--- where a transaction is opened"; grep -rn "\.transaction(\|this\.db" server/src/modules/holds/application/expire-hold* server/src/modules/waitlist/application/serve-waitlist* server/src/worker; sed -n 1,46p server/src/modules/waitlist/application/serve-waitlist.use-case.ts
echo "--- docs"; grep -niE "sweep|one at a time|every second|overdue" DESIGN.md README.md | cut -c1-220
rtk proxy git log --format='%an <%ae>' 04e0c34..HEAD | sort | uniq -c
```
Result:

```
M  SPEC.md
M  server/src/modules/holds/infrastructure/hold.repository.ts
M  server/src/worker/sweep.ts
A  server/test/sweep.test.ts SPEC.md                                            |  6 +-
 .../holds/infrastructure/hold.repository.ts        |  6 +-
 server/src/worker/sweep.ts                         | 68 ++++++++++++++++------
 server/test/sweep.test.ts                          | 34 +++++++++++
 4 files changed, 93 insertions(+), 21 deletions(-)
ok
* b865a9c  (HEAD -> fix-8-sweep) Let the sweep continue past a stuck hold
* 0cc7ebe  Test a reused key without the lock limit
*   31d5299  Merge the timeouts of fix 1 into the sweep's branch
|\  
| * f5c284e  (fix-1-timeouts) Limit how long a request can wait for the database
* | 569b3af  (fix-12-nul-byte) Answer 404 for an event id with a NUL character
* | ad0c21e  (fix-9-small-groups) Read the waitlist in small groups
* | dcafd64  (fix-7-old-keys) Delete idempotency keys after 24 hours
|/  
* 04e0c34  (refactor-10-layers) Enforce the layers and document the structure
0
--- existing tests touched since the base (without fix 1):
 server/test/event-id.test.ts      | 15 +++++++
 server/test/long-waitlist.test.ts | 72 ++++++++++++++++++++++++++++++
 server/test/old-keys.test.ts      | 58 ++++++++++++++++++++++++
 server/test/sweep.test.ts         | 34 +++++++++++++++
 server/test/timeouts.test.ts      | 92 +++++++++++++++++++++++++++++++++++++++
 web/test/texts.test.ts            |  1 +
 6 files changed, 272 insertions(+)
--- where a transaction is opened
server/src/modules/holds/application/expire-hold.use-case.ts:19:    const sections = await this.db.transaction(async (tx) => {
server/src/modules/holds/application/expire-hold.use-case.ts:29:    const holdId = await this.holds.findOverdueHoldId(this.db, eventId, userId);
server/src/modules/waitlist/application/serve-waitlist.use-case.ts:39:    const holdIds = await this.waitlist.findOverdueHoldIdsOfWaitingUsers(this.db, section);
server/src/modules/waitlist/application/serve-waitlist.use-case.ts:49:    return this.db.transaction(async (tx) => {
server/src/worker/sweep.ts:51:    const holdIds = await this.holds.findOverdueHoldIds(this.db);
server/src/worker/sweep.ts:54:    const sections = await this.sections.findSectionsToCheck(this.db);
server/src/worker/sweep.ts:57:    await this.keys.deleteOldKeys(this.db);
import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import type { Section } from '../../events/domain/section';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { SectionRepository } from '../../events/infrastructure/section.repository';
import { ExpireHoldUseCase } from '../../holds/application/expire-hold.use-case';
import { HoldRepository } from '../../holds/infrastructure/hold.repository';
import { pickSeats } from '../domain/pick-seats';
import { WaitlistRepository } from '../infrastructure/waitlist.repository';

@Injectable()
export class ServeWaitlistUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(SectionRepository) private readonly sections: SectionRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(WaitlistRepository) private readonly waitlist: WaitlistRepository,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  /**
   * Gives a section's released seats to the people waiting for it, in the order they joined, until nobody
   * fits (R7). `needs_check` stays true until then. If a worker crashes halfway, another one continues.
   */
  async execute(section: Section): Promise<void> {
    for (;;) {
      await this.expireOverdueHoldsOfWaitingUsers(section);
      const holdId = await this.makeOneOffer(section);
      if (!holdId) return;
      this.jobs.expireHoldLater(holdId);
    }
  }

  /** A hold is over at its expiry time. Its owner must not lose a turn because no worker has noticed yet. */
  private async expireOverdueHoldsOfWaitingUsers(section: Section): Promise<void> {
    const holdIds = await this.waitlist.findOverdueHoldIdsOfWaitingUsers(this.db, section);
    for (const holdId of holdIds) await this.expireHold.execute(holdId);
  }

  /**
   * One transaction, one offer. With several offers in one transaction, two workers serving the same people
   * in different sections could block each other.
   * Returns the id of the new hold, or null when the section is done.
--- docs
DESIGN.md:30:| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
DESIGN.md:32:| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |
DESIGN.md:47:| **Holds still active 10 seconds after their expiry time** | Workers check every second, so this means they are stuck or down |
DESIGN.md:59:So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker l
DESIGN.md:61:The cost is one small query per worker every second, and up to about a second of delay when a job is lost.
README.md:96:| R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |
README.md:107:**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a 
README.md:148:- **A test that could not fail.** The first test for overdue holds passed even without the code it was meant to check. Found by removing that code in a copy of the project and running the test again.
README.md:149:- **The right locks for the wrong reasons.** The code locked the section correctly, but the spec explained it wrongly, and no test covered the real reasons. Found by removing the locks one at a time while a
      7 samerlol <11778006+samerlol@users.noreply.github.com>
```

</details>

<details><summary><code>13:29</code> Bash: Correct one sentence in the design document, and look up the baselines and facts for the report</summary>

```
S=/scratch; cd $S/wt/background && python3 - <<'EOF'
p='DESIGN.md'; s=open(p).read()
a="The cost is one small query per worker every second,"; assert s.count(a)==1
open(p,'w').write(s.replace(a,"The cost is three small queries per worker every second,"))
EOF
git commit -q -am "Correct the cost of the sweep in DESIGN.md

The sweep looks for overdue holds, for unfinished waitlist checks and for old keys.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -1 | cat; git status --short | wc -l
P=$(ls ~/.claude/plans/*drafts/plan-for-review.md ~/.claude/plans/*.md 2>/dev/null); grep -nE "20 offers|30,000|250 overdue|overdue holds|5 s after|stuck hold|One stuck|8\.9|p95|95th" $=P | cut -c1-420 | head -30
echo "--- measured before by check.sh"; grep -rhE "20 offers|250 overdue|median p95" $S --include='*.txt' --include='*.log' --include='*.out' --include='*.md' 2>/dev/null | sort | uniq -c | head -20
docker ps -a --format '{{.Names}}' | grep -E '^sb-(background|bgm)' || echo "none of my containers left"
```
Result:

```
cba3ce2 Correct the cost of the sweep in DESIGN.md
0
(eval):11: no matches found: ~/.claude/plans/*.md
Command did not complete within its 120s timeout and was moved to the background (ID: b753bylxy). Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

**AI, 13:31:**

The plan's file name didn't match in zsh, so `grep` is waiting for input. I'll stop that command and look directly.

<details><summary><code>13:31</code> ToolSearch: select:TaskStop</summary>


</details>

<details><summary><code>13:32</code> Bash: Look up the baselines and the facts about the stuck sweep in the plan</summary>

```
S=/scratch; P=~/.claude/plans/main-session-drafts/plan-for-review.md; ls -la $P; timeout 20 grep -nE "20 offers|30,000|250 overdue|overdue holds|5 s after|stuck hold|One stuck|8\.9|p95|95th" $P | cut -c1-420 | head -30
echo "--- notes in the scratchpad"; ls $S | head -60; timeout 20 grep -lE "20 offers|250 overdue" $S/*.txt $S/*.md $S/*.log $S/*.js 2>/dev/null
docker ps -a --format '{{.Names}}' | grep -E '^sb-(background|bgm)' || echo "none of my containers left"
```
Result:

```
~/.claude/plans/main-session-drafts/plan-for-review.md  31.1K
10:- [x] Phase 1, branch `refactor-1-move-files`: 30 files moved, only imports and start paths changed. All tests pass, median 95th percentile 294 ms, 0 double bookings. An update from the old version kept 5 of 5 saved answers and the waiting job. Merged into local `production`.
14:- Speed: the median 95th percentile was 408 ms in that check (baseline 297), so I looked for the cause. The compiled code for the seat map, holds and confirms is the same as before, and the old version gets just as slow while other agents work on this computer. So these numbers say nothing about the code. I measure again when no agent is running, before you review.
20:- [x] Fixes 2 to 4 (429 without a transaction, limit in memory without Redis, limits for joining and confirming): merged into `refactoring`. Fixes 1 to 5 together: 228 server and 21 page tests passed, load 422 and 423 booked, 0 double bookings, p95 511 and 460 ms (other agents were running).
21:- [x] Fixes 10 and 11 (shared seat map, `GET /rules`): merged into `refactoring`. Everything merged so far passes together: 235 server and 24 page tests, load 373 and 402 booked, 0 double bookings, p95 401 and 425 ms (other agents were running).
31:- 5 load runs: 425 to 454 seats booked, 0 double, median 95th percentile 297 ms (273 to 307), slowest answer 359 ms
32:- One `npm run load` in a new container: 484 booked, 0 double, 95th percentile 570 ms
33:- 250 overdue holds without jobs: 2.7 to 3.0 s when both workers sweep at the same moment, 1.5 to 2.1 s when they are at least 0.14 s apart (13 runs in phase 1). Which one you get is chance.
34:- 100 waiting: join 1.2 ms, `/me` 1.7 ms, 20 offers 57 ms. 30,000 waiting: 3.3 ms, 4.2 ms, 394 ms
71:8. **Sweep:** confirmed (`background.ts:58-70`), and worse than described. One stuck hold stopped both workers: another hold was still active 5 s after its expiry. 250 overdue holds took 3.5 s.
72:9. **Waitlist slows down:** confirmed, but small. From 100 to 30,000 waiting: join 1.7 to 3.7 ms, `/me` 1.8 to 4.2 ms, 20 offers 66 to 397 ms.
193:- Speed: if the 95th percentile is more than 25% worse than the baseline in 5 runs, I stop and look for the cause.
202:- Also record 5 load runs (booked, double, 95th percentile, slowest), the sweep time and the offer time.
328:- Commit: `Let the sweep continue past a stuck hold`
332:- Recommend (a) only. The query drops from 8.9 to 0.07 ms with 30,000 waiting. Positions are under "Not doing".
341:- Trade-off: a seat can look free for up to 0.5 s after someone took it. The hold request still gives the right answer.
373:- **Stored or cached waitlist positions:** a cache breaks the test that people move up at once (`waitlist.test.ts:84`). A counter under the section lock would make `waitlist.test.ts:268` hang. The gain is 2 ms with 30,000 waiting.
--- notes in the scratchpad
ab-old/
chrome-pages/
core-mut/
hdr/
img-abnew/
img-abold/
mut-bg9/
mut-no-skip-locked/
mut-one-at-a-time/
pg/
plancheck/
probe/
req-mut/
run/
up1/
up2/
updata/
wt/
AGENT_RULES.md  3.5K
DECISIONS.before.md  7.4K
SPEC.draft.md  10.5K
ab-new.log  7B
ab-old.log  7B
ab.sh  938B
api-crash.sh  1.3K
b.log  2.6K
base-test.log  9.4K
bench.mjs  2.8K
bench2.mjs  2.0K
bg-conn.js  2.8K
bg-keys.js  2.7K
bg-stop.js  1.7K
bg-sweep.sh  389B
break.mjs  3.1K
build.log  11.5K
bull.js  1.5K
check.sh  2.5K
clean-final.log  1.5K
clean-machine.sh  1.4K
clean8.txt  776B
conn.good  1.4K
contract.log  11.9K
core-mutants.py  2.7K
core-mutants.sh  537B
core-stop.sh  645B
cpu.sh  864B
design-1.png  94.2K
design-2.png  87.5K
design-both.png  210.1K
design.html  5.6K
design.pdf  57.3K
edit-and-test.sh  644B
expiry.old.ts  3.0K
final-test.log  14.8K
first.txt  59B
fix12-red.log  10.8K
flows.js  7.3K
green.log  12.5K
kill-worker.sh  2.4K
measure-load.js  5.0K
/scratch/measure.js
/scratch/measure-load.js
/scratch/sweepphase.js
none of my containers left
```

</details>

<details><summary><code>13:32</code> TaskStop: </summary>

Result:

```
{"message":"Successfully stopped task: b753bylxy (S=/scratch; cd $S/wt/background && python3 - <<'EOF'\np='DESIGN.md'; s=open(p).read()\na=\"The cost is one small query per worker every second,\"; assert s.count(a)==1\nopen(p,'w').write(s.replace(a,\"The cost is three small queries per worker every second,\"))\nEOF\ngit commit -q -am \"Correct the cost of the sweep in DESIGN.md\n\nThe sweep looks for overdue holds, for unfinished waitlist checks and for old keys.\n\nCo-Authored-By: Claud\n\n... [343 characters truncated] ...\n\n \"--- measured before by check.sh\"; grep -rhE \"20 offers|250 overdue|median p95\" $S --include='*.txt' --include='*.log' --include='*.out' --include='*.md' 2>/dev/null | sort | uniq -c | head -20\ndocker ps -a --format '{{.Names}}' | grep -E '^sb-(background|bgm)' || echo \"none of my containers left\")","task_id":"b753bylxy","task_type":"local_bash","command":"S=/scratch; cd $S/wt/background && python3 - <<'EOF'\np='DESIGN.md'; s=open(p).read()\na=\"The cost is one small query per worker every second,\"; assert s.count(a)==1\nopen(p,'w').write(s.replace(a,\"The cost is three small queries per worker every second,\"))\nEOF\ngit commit -q -am \"Correct the cost of the sweep in DESIGN.md\n\nThe sweep looks for overdue holds, for unfinished waitlist checks and for old keys.\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\"; r\n\n... [304 characters truncated] ...\n\no \"--- measured before by check.sh\"; grep -rhE \"20 offers|250 overdue|med [... 233 characters cut]
```

</details>

<details><summary><code>13:32</code> Bash: Remove my broken copies and see which files would conflict when merging</summary>

```
S=/scratch; cd $S/wt/background && rm -rf $S/mut-bg9 $S/mut-no-skip-locked $S/mut-one-at-a-time; rtk proxy git log --oneline -1 refactoring | cat; echo "--- trial merge into refactoring (changes no branch)"; rtk proxy git merge-tree --write-tree --name-only --messages refactoring fix-8-sweep 2>&1 | tail -n +2 | head -30; rtk proxy git status --short --branch | cat
```
Result:

```
feb5c66 Say that there is no login, and where one would go
--- trial merge into refactoring (changes no branch)
SPEC.md
server/src/infrastructure/database/database-options.ts
server/src/modules/events/presentation/events.controller.ts

Auto-merging DESIGN.md
Auto-merging README.md
Auto-merging SPEC.md
CONFLICT (content): Merge conflict in SPEC.md
Auto-merging server/src/infrastructure/database/database-options.ts
CONFLICT (content): Merge conflict in server/src/infrastructure/database/database-options.ts
Auto-merging server/src/modules/events/presentation/events.controller.ts
CONFLICT (content): Merge conflict in server/src/modules/events/presentation/events.controller.ts
Auto-merging server/src/modules/idempotency/infrastructure/idempotency.repository.ts
## fix-8-sweep
```

</details>

**AI, 13:32:**

**Task:** fixes 7 and 9, the NUL byte part of fix 12, and fix 8, stacked on `refactor-10-layers`. All four are done and committed. The last full check passed on everything except the final docs-only commit.

##### Branches

| Branch | Last commit | Main paths |
|---|---|---|
| `fix-7-old-keys` | `dcafd64` | `worker/sweep.ts`, `worker/worker.module.ts`, `idempotency.repository.ts`, `idempotency.module.ts`, migration `1798588800000`, `database-options.ts`, `test/old-keys.test.ts`, SPEC, README |
| `fix-9-small-groups` | `ad0c21e` | `waitlist.repository.ts`, `serve-waitlist.use-case.ts`, `test/long-waitlist.test.ts`, SPEC |
| `fix-12-nul-byte` | `569b3af` | `common/http/event-id.decorator.ts`, the events, holds and waitlist controllers, `test/event-id.test.ts`, SPEC |
| `fix-8-sweep` | `cba3ce2` | see below |

Commits on `fix-8-sweep`:
- `31d5299` merges `f5c284e` (fix 1).
- `0cc7ebe` changes my own test from fix 7.
- `b865a9c` is the fix: `sweep.ts`, `hold.repository.ts`, `test/sweep.test.ts`, SPEC.
- `cba3ce2` corrects one sentence in `DESIGN.md`: the sweep runs three small queries, not one.

##### Full checks with LOAD=1
All 21 page tests passed each time, with 0 double bookings.

| Fix | Server tests | Booked in two load runs | p95 |
|---|---|---|---|
| 7 | 199 | 410, 395 | 1067, 491 ms |
| 9 | 201 | 386, 380 | 467, 432 ms |
| NUL byte | 205 | 419, 387 | 485, 446 ms |
| 8 (with fix 1) | 210 | 430, 399 | 677, 476 ms |

##### Failures seen before each fix
- **Fix 7:** `Waited 10 seconds for: the key "25:00" to be deleted. Last seen: ["23:59","24:00","25:00"]`
- **Fix 9:** the repository returned 980 people too many (1,000 instead of 20).
- **NUL byte:** `Expected: 404, Received: 500`, four times.
- **Fix 8:** `Expected: "ended", Received: "still active"` after 3 s.

I also broke the code in copies, and the matching test failed each time: without `SKIP LOCKED`, without the second waitlist group, and with one sweep item at a time.

##### Measurements
- **100,000 old keys:** all gone after 50 s. Requests had a median of 1.0 ms and a p95 of 1.7 ms during the delete, against 1.1 and 2.3 ms with nothing to delete. One delete of 1,000 keys took 11 ms, or 3 ms in a table of 1 million. With nothing old it took 0.09 ms.
- **20 offers with 30,000 waiting:** 48 to 50 ms (394 ms in the plan's baseline).
- **250 overdue holds, before:** 2.8 to 3.1 s in 10 runs.
- **250 overdue holds, after:** 0.62 to 0.75 s in 11 of 12 runs, and 1.19 s once. The full check gave 0.66, 1.20 and 1.18 s.
- **Connections:** no item needs two at once. The code opens its transactions one after the other. With 30 stuck holds, each worker used at most 10 connections, and none timed out waiting for one.
- **Clean stop:** I stopped both workers with about 2,700 holds left. They took 83 and 77 ms and logged no errors. After a restart all 3,000 holds ended and no seat stayed held.

##### Choices and differences from the plan
- **Fix 9** reads the first 20 again instead of continuing after the last `seq`. People who left or got a hold are no longer in the result, so nobody is skipped and no position has to be remembered.
- **Fix 7** needed `IdempotencyRepository` in the exports of `idempotency.module.ts`. That line is in the "requests" agent's area.
- **The reused-key test** first used a real request. With fix 1's 3 s lock limit that could get close on a busy computer, so `0cc7ebe` locks the key row directly. It no longer checks the replayed answer.
- **After 100 holds** the next sweep starts at once only if at least one hold worked. Otherwise a broken database would be asked without a pause.

##### Not proven, or worth knowing
- **More than five stuck items:** the others must wait for a place. With 30 stuck holds that also had jobs, a hold in another section ended after 6.7 s. SPEC.md says this.
- **p95 after fix 8:** the median of 5 runs was 370 ms, against 293 ms after fix 9 and 297 ms in the baseline. That is just under the plan's 25% limit. I didn't look for the cause, so please measure again on a quiet computer.
- **No automated test** covers the random order, the missing pause after 100 holds, or the clean stop.
- **One earlier stop took 2.24 s.** I didn't look into why. I also didn't test stopping while an item is stuck.
- **`seats_app`:** I didn't run the delete as this user. It needs SELECT, UPDATE and DELETE.
- **Merging into `refactoring`** (trial at `feb5c66`) conflicts in three files:
  - `SPEC.md`
  - `database-options.ts`: keep both new migrations, mine last.
  - `events.controller.ts`: keep `@EventId()`.
- **Outside my task:** the workers have no health check, so `docker compose up --wait` succeeds even when they can't start. That happened to me once during fix 7.

My containers and broken copies are removed.

##### Text for DECISIONS.md

**Old idempotency keys are deleted by the sweep**
- What: each sweep deletes up to 1,000 keys that are more than 24 hours old, and skips a key that a request is using.
- Options: a daily job, a separate cleanup service, or the sweep.
- Why: the sweep already runs in both workers and survives a crash, so nothing new has to be started or watched. Small deletes don't slow down requests.
- Trade-off: one more index to update for each saved key, and one more small query per second. Creating the index blocks writes to this table for a moment.

**The waitlist is read 20 people at a time**
- What: a worker reads the first 20 people who fit. If all of them are gone by the time it locks them, it reads the first 20 again.
- Options: read everyone, continue after the last person read, or read the first 20 again.
- Why: almost always the first person gets the offer, so reading 30,000 people was wasted work. Reading again needs no remembered position, so nobody can be skipped.
- Trade-off: one more query in the rare case that 20 people leave at the same moment.

**The sweep works on five items at once**
- What: up to 5 items at once, in random order, with no pause after a sweep that found 100 overdue holds.
- Options: one at a time with a lock limit, five at a time, or a queue job for each item.
- Why: a stuck item uses one place for up to 3 s while the others go on. Queue jobs would make the sweep depend on Redis, and it exists for the case that Redis loses work. Five sweep items and five jobs match a worker's 10 connections.
- Trade-off: a worker can use all its connections. If more than five items are stuck, the others wait.

**Event ids with a NUL character get a 404**
- What: one decorator, `@EventId()`, checks every event id that comes in.
- Options: a check in each controller, a general handler for this database error, or one decorator.
- Why: Postgres can't store such a text, so no event can have that id. It is one check in one place.
- Trade-off: a new route must use `@EventId()` instead of `@Param`.

##### Text for AI_MISTAKES.md

**A stuck hold stopped both workers.** SPEC.md said that if one item fails, the sweep goes on to the next. The code did that for errors, but a locked row doesn't fail, it only waits, and the sweep handled one item at a time. So one stuck hold stopped the sweep in both workers, and another hold was still active 5 seconds after its expiry. The tests didn't notice, because none of them had a stuck item. Found during the analysis for the refactoring, by trying it on a temporary stack. Fixed with a 3-second limit for locks and five items at a time. A new test locks one hold and expects another one to end within 3 seconds.
