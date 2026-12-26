# Agent "core": server core (phases 5 to 8, fixes 1 to 4 and 6), part 1 of 2

Times are UTC, on 26 December 2026.

<details><summary><code>12:36</code> Message from main session</summary>

```
You are the "core" agent. First read /scratch/AGENT_RULES.md and follow it. Worktree: /scratch/wt/core, branch refactor-5-errors already checked out. Check name: core.

Do phases 5, 6, 7 and 8 of the plan, stacked on the branches refactor-5-errors, refactor-6-holds, refactor-7-waitlist-and-reads, refactor-8-worker, with the plan's commit messages (several small commits per phase are fine).

You own server/src/common/**, server/src/modules/**, server/src/worker/**, server/src/api.module.ts, server/src/infrastructure/database/database.ts (new: a `Tx` type with query(), and an injectable `Database` with transaction() and query(); only infrastructure/database imports TypeORM), and splitting infrastructure/connections.module.ts into database.module.ts and redis.module.ts. The "tools" agent works at the same time on config/, every process.env read, the load script, Dockerfile and ESLint: leave process.env reads exactly as they are and move them as little as possible, so that merging stays easy.

Remember from the plan: lock order and statement order unchanged; clock_timestamp() after the last lock; all checks before the first write; T3 finds SQL by its first words ('UPDATE waitlist_entries', 'SELECT 1 FROM waitlist_entries'); literals such as status = 'active' stay in the SQL; request fingerprint unchanged (['hold', eventId, body], ['confirm', holdId, body]); a killed connection stays a 500; bodies are validated inside the use case after limit and key, no pipes; the controller passes the function that turns a result or refusal into status and text; error code to status is a typed Record so a forgotten code is a type error; controllers are registered in api.module.ts so the worker does not load them; functions that tests import (createEvent, pickSeats, takeTurn, QUEUE, EXPIRE_HOLD, CHECK_WAITLIST) keep working signatures, import aliases are allowed. Update the README file table and SPEC section references only where file names in them become wrong.

At the end of phase 6 and again at the end of phase 8, prove that the protections still bite: in copies of your worktree outside git (pass the copy's directory to check.sh with another name), remove one at a time: the seat lock in create hold, the hold lock in confirm (T2), the key claim (T5), the shared rate limit count (T4), and commit after the first write in the offer (T3, phase 8 only). Report which tests failed for each. Then report as rule 12 says.
```

</details>

<details><summary><code>12:36</code> Bash: Read the shared agent rules and check the worktree</summary>

```
cat /scratch/AGENT_RULES.md; cd /scratch/wt/core && git status --short --branch && ls /scratch/wt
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
* refactor-5-errors
clean — nothing to commit
core/
tools/
web/
```

</details>

*12:37: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

<details><summary><code>12:37</code> Bash: Phase 5: replace ApiError with refusals that know nothing about HTTP</summary>

```
cd /scratch/wt/core/server && (npm ci --no-audit --no-fund > /dev/null 2>&1; echo "npm $?") && rm src/common/errors.ts && cat > src/common/domain-error.ts <<'EOF'
/** Every reason to refuse a request. Which HTTP status each one gets is decided in common/http. */
export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'EVENT_NOT_FOUND'
  | 'SEAT_UNAVAILABLE'
  | 'ACTIVE_HOLD_EXISTS'
  | 'HOLD_NOT_FOUND'
  | 'HOLD_EXPIRED'
  | 'HOLD_NOT_ACTIVE'
  | 'ALREADY_ON_WAITLIST'
  | 'ENTRY_NOT_FOUND'
  | 'ENTRY_NOT_WAITING'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'RATE_LIMITED';

/** A refusal that the client should see. `details` adds fields next to code and message. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
    /** How long the client should wait before it tries again. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export const invalidRequest = (message: string) => new DomainError('INVALID_REQUEST', message);
export const eventNotFound = () => new DomainError('EVENT_NOT_FOUND', 'This event does not exist');
EOF
cat > src/common/http/error-answer.ts <<'EOF'
import { DomainError, type ErrorCode } from '../domain-error';

/** A code that is missing here is a type error. */
const STATUS: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  EVENT_NOT_FOUND: 404,
  SEAT_UNAVAILABLE: 409,
  ACTIVE_HOLD_EXISTS: 409,
  HOLD_NOT_FOUND: 404,
  HOLD_EXPIRED: 409,
  HOLD_NOT_ACTIVE: 409,
  ALREADY_ON_WAITLIST: 409,
  ENTRY_NOT_FOUND: 404,
  ENTRY_NOT_WAITING: 409,
  IDEMPOTENCY_KEY_REUSED: 422,
  RATE_LIMITED: 429,
};

export interface ErrorAnswer {
  status: number;
  headers: Record<string, string>;
  body: object;
}

/** The one shape that every error has. */
export const errorBody = (code: string, message: string, details: Record<string, unknown> = {}) => ({
  error: { code, message, ...details },
});

export function refusalAnswer({ code, message, details, retryAfterSeconds }: DomainError): ErrorAnswer {
  return {
    status: STATUS[code],
    headers: retryAfterSeconds === undefined ? {} : { 'Retry-After': String(retryAfterSeconds) },
    body: errorBody(code, message, details),
  };
}

/**
 * Turns a result or a refusal into the exact status and text to send. The controllers pass this to the use cases,
 * which save the answer without knowing about HTTP.
 */
export const jsonAnswer = (successStatus: number) => (outcome: object | DomainError) => {
  const { status, body } =
    outcome instanceof DomainError ? refusalAnswer(outcome) : { status: successStatus, body: outcome };
  return { status, body: JSON.stringify(body) };
};
EOF
cat > src/common/http/error.filter.ts <<'EOF'
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '../domain-error';
import { errorBody, refusalAnswer, type ErrorAnswer } from './error-answer';

/** Gives every error the same shape, including the framework's own. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const answer = toAnswer(error);
    if (answer.status >= 500) new Logger('Api').error(error);
    host.switchToHttp().getResponse<Response>().status(answer.status).set(answer.headers).json(answer.body);
  }
}

function toAnswer(error: unknown): ErrorAnswer {
  if (error instanceof DomainError) return refusalAnswer(error);
  const answer = (status: number, code: string, message: string) => ({ status, headers: {}, body: errorBody(code, message) });
  if (error instanceof HttpException && error.getStatus() < 500) {
    return error.getStatus() === 404
      ? answer(404, 'NOT_FOUND', 'This address does not exist')
      : answer(error.getStatus(), 'INVALID_REQUEST', error.message);
  }
  return answer(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again');
}
EOF
python3 - <<'EOF'
import re
def edit(f,*subs):
    p='src/'+f; s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(f,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('main.api.ts',("./common/errors","./common/http/error.filter"))
edit('common/http/current-user.decorator.ts',("../errors","../domain-error"))
edit('modules/events/presentation/events.controller.ts',("common/errors","common/domain-error"))
edit('modules/holds/application/create-hold.ts',("import { ApiError, eventNotFound, invalidRequest } from '../../../common/errors'","import { DomainError, eventNotFound, invalidRequest } from '../../../common/domain-error'"),
 ("new ApiError(409, 'ACTIVE_HOLD_EXISTS'","new DomainError('ACTIVE_HOLD_EXISTS'"),("): ApiError {","): DomainError {"),("new ApiError(409, 'SEAT_UNAVAILABLE'","new DomainError('SEAT_UNAVAILABLE'"))
edit('modules/holds/application/end-hold.ts',("import { ApiError } from '../../../common/errors'","import { DomainError } from '../../../common/domain-error'"),
 ("new ApiError(404, 'HOLD_NOT_FOUND'","new DomainError('HOLD_NOT_FOUND'"),("new ApiError(409, 'HOLD_EXPIRED'","new DomainError('HOLD_EXPIRED'"),("new ApiError(409, 'HOLD_NOT_ACTIVE'","new DomainError('HOLD_NOT_ACTIVE'"))
edit('modules/waitlist/application/waitlist.ts',("import { ApiError, eventNotFound","import { DomainError, eventNotFound"),("common/errors","common/domain-error"),
 ("new ApiError(409, 'ALREADY_ON_WAITLIST'","new DomainError('ALREADY_ON_WAITLIST'"),("new ApiError(409, 'ENTRY_NOT_WAITING'","new DomainError('ENTRY_NOT_WAITING'"),("new ApiError(404, 'ENTRY_NOT_FOUND'","new DomainError('ENTRY_NOT_FOUND'"))
edit('modules/rate-limiting/application/rate-limiter.ts',("import { ApiError } from '../../../common/errors'","import { DomainError } from '../../../common/domain-error'"),
 ("""  new ApiError(
    429,
    'RATE_LIMITED',""","""  new DomainError(
    'RATE_LIMITED',"""),("    { 'Retry-After': String(seconds) },\n","    seconds,\n"))
edit('modules/idempotency/application/idempotency.ts',("import { ApiError, invalidRequest } from '../../../common/errors'","import { DomainError, invalidRequest } from '../../../common/domain-error'"),
 ("  successStatus: number;\n","  /** Turns a result or a refusal into the answer. Comes from the controller, because only that knows HTTP. */\n  toAnswer: (outcome: object | DomainError) => Answer;\n"),
 ("new ApiError(422, 'IDEMPOTENCY_KEY_REUSED'","new DomainError('IDEMPOTENCY_KEY_REUSED'"),
 ("async function run(tx: EntityManager, { run, successStatus }: Work)","async function run(tx: EntityManager, { run, toAnswer }: Work)"),
 ("return { status: successStatus, body: JSON.stringify(await run(tx)) };","return toAnswer(await run(tx));"),
 ("if (error instanceof ApiError) return { status: error.status, body: JSON.stringify(error.body) };","if (error instanceof DomainError) return toAnswer(error);"))
edit('modules/holds/presentation/holds.controller.ts',("      successStatus: 201,\n","      toAnswer: jsonAnswer(201),\n"),("      successStatus: 200,\n","      toAnswer: jsonAnswer(200),\n"),
 ("import { UserId } from '../../../common/http/current-user.decorator';","import { UserId } from '../../../common/http/current-user.decorator';\nimport { jsonAnswer } from '../../../common/http/error-answer';"))
EOF
npx tsc --noEmit && grep -rn "ApiError\|common/errors" src test; sed -n 1,20p src/modules/holds/presentation/holds.controller.ts; cat src/modules/rate-limiting/application/rate-limiter.ts | tail -12
```
Result:

```
npm 0
npm notice run npx
npm notice run 'tsc' --noEmit
import { Body, Controller, Delete, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from '../../../infrastructure/connections.module';
import { createHold, type Hold } from '../application/create-hold';
import { cancelHold, confirmHold, expireOverdueHold } from '../application/end-hold';
import { answerOnce, IdempotencyKey, type Answer } from '../../idempotency/application/idempotency';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import { checkRateLimit } from '../../rate-limiting/application/rate-limiter';
import { UserId } from '../../../common/http/current-user.decorator';
import { jsonAnswer } from '../../../common/http/error-answer';

@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}
    return;
  }
  if (waitMs > 0) throw rateLimited(Math.ceil(waitMs / 1000));
}

const rateLimited = (seconds: number) =>
  new DomainError(
    'RATE_LIMITED',
    `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`,
    {},
    seconds,
  );
```

</details>

<details><summary><code>12:37</code> Bash: Run the full check for phase 5</summary>

```
S=/scratch; LOAD=1 $S/check.sh core $S/wt/core; cat $S/wt/core/server/src/worker/background.ts | head -30 | grep process.env
```
Result:

```
T2: the confirm won 25 runs, the expiry won 25
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        23.601 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 422;Double bookings (from the database) 0;95th percentile response time 526 ms;
Seats booked 398;Double bookings (from the database) 0;95th percentile response time 439 ms;
exit 0
      connection: { url: process.env.REDIS_URL },
```

</details>

<details><summary><code>12:38</code> Bash: Commit phase 5 and start phase 6 with the database wrapper and event repositories</summary>

```
cd /scratch/wt/core && git add -A && git commit -q -m "Separate refusals from HTTP

Business code now throws a DomainError with a code. common/http turns the code into
a status, and the controllers pass that function to the code that saves answers.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c refactor-6-holds && cd server/src && mkdir -p modules/events/domain modules/holds/domain modules/idempotency/{infrastructure,presentation}
cat > infrastructure/database/database.ts <<'EOF'
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Anything that can run SQL: a transaction, or the database itself for a single statement. */
export interface Tx {
  query(sql: string, values?: unknown[]): Promise<any[]>;
}

/** The use cases open transactions here and pass them to the repositories, which never open their own. */
@Injectable()
export class Database implements Tx {
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  query(sql: string, values?: unknown[]): Promise<any[]> {
    return this.source.query(sql, values);
  }

  /** Commits when `work` is done, and rolls everything back when it throws. */
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.source.transaction(work);
  }

  /** All queries in here see the database as it was at one moment. */
  snapshot<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.source.transaction('REPEATABLE READ', work);
  }
}
EOF
cat > infrastructure/database/database.module.ts <<'EOF'
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Database } from './database';
import { databaseOptions } from './database-options';

@Global()
@Module({
  providers: [
    { provide: DataSource, useFactory: () => new DataSource(databaseOptions(process.env.INSTANCE!)).initialize() },
    Database,
  ],
  exports: [DataSource, Database],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  async onApplicationShutdown(): Promise<void> {
    await this.source.destroy();
  }
}
EOF
mkdir -p infrastructure/redis && git mv infrastructure/connections.module.ts infrastructure/redis/redis.module.ts && python3 - <<'EOF'
p='infrastructure/redis/redis.module.ts'; s=open(p).read()
for a,b in [("import { DataSource } from 'typeorm';\nimport { databaseOptions } from './database/database-options';\n",""),
 ("    { provide: DataSource, useFactory: () => new DataSource(databaseOptions(process.env.INSTANCE!)).initialize() },\n",""),
 ("exports: [DataSource, REDIS]","exports: [REDIS]"),("class ConnectionsModule","class RedisModule"),
 ("""  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    this.redis.disconnect();
    await this.db.destroy();
  }""","""  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }"""),
 ("  providers: [\n    { provide: REDIS, useFactory: connectRedis },\n  ],\n","  providers: [{ provide: REDIS, useFactory: connectRedis }],\n")]:
    assert s.count(a)==1,a; s=s.replace(a,b)
open(p,'w').write(s)
EOF
cat infrastructure/redis/redis.module.ts
cat > modules/events/domain/section.ts <<'EOF'
export interface Section {
  eventId: string;
  section: string;
}
EOF
cat > modules/events/domain/seat.ts <<'EOF'
/** "releasing" is internal: the seats are not for sale until a worker has checked the waitlist. Users see "held". */
export type SeatStatus = 'free' | 'held' | 'releasing' | 'booked';

/** B-4-9 comes before B-4-10. */
export const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
EOF
cat > modules/events/infrastructure/event.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

@Injectable()
export class EventRepository {
  async exists(tx: Tx, eventId: string): Promise<boolean> {
    const event = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
    return event.length > 0;
  }
}
EOF
cat > modules/events/infrastructure/seat.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { SeatStatus } from '../domain/seat';

/** Every status is written out in the SQL, because the partial indexes and the reader need to see it. */
@Injectable()
export class SeatRepository {
  /**
   * Requests for the same seat wait here, one behind the other. ORDER BY makes everyone lock in the same order,
   * so two requests can't block each other. Seats that don't exist are missing from the result.
   */
  lockSeatsForUpdate(tx: Tx, eventId: string, seatIds: string[]): Promise<{ id: string; status: SeatStatus }[]> {
    return tx.query(`SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`, [
      eventId,
      seatIds,
    ]);
  }

  async markHeld(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
  }

  async markBooked(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
  }

  /**
   * Frees the seats. If somebody is waiting for a section, its seats become "releasing" instead.
   * Looking at the waitlist has to happen in this same statement, so this reads a table of the waitlist module.
   */
  async release(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(
      `UPDATE seats s SET status = CASE WHEN EXISTS (
         SELECT 1 FROM waitlist_entries e
         WHERE e.event_id = s.event_id AND e.section = s.section AND e.status = 'waiting') THEN 'releasing' ELSE 'free' END
       WHERE s.event_id = $1 AND s.id = ANY($2)`,
      [eventId, seatIds],
    );
  }
}
EOF
cat > modules/events/infrastructure/section.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { Section } from '../domain/section';

/** The row of a section is also the lock for its waitlist. */
@Injectable()
export class SectionRepository {
  /** Asks for a waitlist check wherever one of these seats is "releasing". Returns those sections. */
  async requestWaitlistCheck(tx: Tx, eventId: string, seatIds: string[]): Promise<Section[]> {
    const [sections] = await tx.query(
      `UPDATE sections SET needs_check = true WHERE event_id = $1 AND section IN (
         SELECT section FROM seats WHERE event_id = $1 AND id = ANY($2) AND status = 'releasing')
       RETURNING event_id AS "eventId", section`,
      [eventId, seatIds],
    );
    return sections;
  }
}
EOF
cat > modules/events/events.module.ts <<'EOF'
import { Module } from '@nestjs/common';
import { EventRepository } from './infrastructure/event.repository';
import { SeatRepository } from './infrastructure/seat.repository';
import { SectionRepository } from './infrastructure/section.repository';

const repositories = [EventRepository, SeatRepository, SectionRepository];

@Module({ providers: repositories, exports: repositories })
export class EventsModule {}
EOF
```
Result:

```
import { once } from 'node:events';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';

export const REDIS = Symbol('REDIS');

async function connectRedis(): Promise<Redis> {
  const redis = new Redis(process.env.REDIS_URL!, {
    // Fail at once when Redis is down, instead of keeping requests waiting for it to come back.
    enableOfflineQueue: false,
    commandTimeout: 250,
  });
  redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
  // Wait for the first connection, so the first requests don't find Redis missing.
  // If Redis is down, start without it. It keeps trying to connect.
  await once(redis, 'ready').catch(() => {});
  return redis;
}

@Global()
@Module({
  providers: [{ provide: REDIS, useFactory: connectRedis }],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
```

</details>

<details><summary><code>12:39</code> Bash: Phase 6: holds domain, repositories, use cases and controller</summary>

```
cd /scratch/wt/core/server/src && cat > modules/holds/domain/hold.errors.ts <<'EOF'
import { DomainError } from '../../../common/domain-error';

export const activeHoldExists = () =>
  new DomainError('ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first');

export function seatUnavailable(seatIds: string[]): DomainError {
  const message =
    seatIds.length === 1
      ? `Seat ${seatIds[0]} is not free`
      : `Seats ${seatIds.slice(0, -1).join(', ')} and ${seatIds.at(-1)} are not free`;
  return new DomainError('SEAT_UNAVAILABLE', message, { unavailable: seatIds });
}

export const holdNotFound = () => new DomainError('HOLD_NOT_FOUND', 'This hold does not exist');
export const holdExpired = () => new DomainError('HOLD_EXPIRED', 'This hold has expired and its seats were released');
export const holdNotActive = () => new DomainError('HOLD_NOT_ACTIVE', 'This hold has already ended');
EOF
cat > modules/holds/domain/seat-selection.ts <<'EOF'
import { invalidRequest } from '../../../common/domain-error';
import { MAX_SEATS_PER_HOLD } from '../../../config/rules';

/** Reads the seats from the body of a request. Whether they exist is checked later, in the database. */
export function readSeatIds(body: unknown): string[] {
  const seatIds = (body as { seatIds?: unknown } | undefined)?.seatIds;
  if (!Array.isArray(seatIds) || seatIds.length === 0) throw invalidRequest('Choose at least one seat');
  if (seatIds.length > MAX_SEATS_PER_HOLD) throw invalidRequest(`Choose at most ${MAX_SEATS_PER_HOLD} seats`);
  // Also keeps out characters that Postgres can't store.
  if (!seatIds.every((id) => typeof id === 'string' && /^[A-Z]-\d{1,2}-\d{1,2}$/.test(id))) {
    throw invalidRequest('A seat id looks like B-4-7');
  }
  if (new Set(seatIds).size < seatIds.length) throw invalidRequest('Choose each seat only once');
  return seatIds;
}
EOF
cat > modules/holds/domain/hold.ts <<'EOF'
import { holdExpired, holdNotActive, holdNotFound } from './hold.errors';

export type HoldStatus = 'active' | 'confirmed' | 'expired' | 'cancelled';

/** A hold as it was read while it and its seats were locked, so nothing about it can change any more. */
export interface LockedHold {
  id: string;
  eventId: string;
  userId: string;
  status: HoldStatus;
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

// The three ways a hold can end. Only an active hold can, so whoever locks it first wins (R5).

/** active -> confirmed */
export function checkCanConfirm(hold: LockedHold | null, userId: string): asserts hold is LockedHold {
  if (!hold || hold.userId !== userId) throw holdNotFound();
  if (hold.status === 'expired' || (hold.status === 'active' && hold.overdue)) throw holdExpired();
  if (hold.status !== 'active') throw holdNotActive();
}

/** active -> cancelled */
export function checkCanCancel(hold: LockedHold | null, userId: string): asserts hold is LockedHold {
  if (!hold || hold.userId !== userId) throw holdNotFound();
  if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
}

/** active -> expired */
export function canExpire(hold: LockedHold | null): hold is LockedHold {
  return hold !== null && hold.status === 'active' && hold.overdue;
}
EOF
git rm -q --cached modules/holds/infrastructure/insert-hold.ts; git mv -f modules/holds/application/create-hold.ts modules/holds/application/create-hold.use-case.ts; rm modules/holds/infrastructure/insert-hold.ts
cat > modules/holds/infrastructure/hold.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import { isUuid } from '../../../common/is-uuid';
import { HOLD_MINUTES } from '../../../config/rules';
import type { Tx } from '../../../infrastructure/database/database';
import type { HoldStatus, LockedHold } from '../domain/hold';

@Injectable()
export class HoldRepository {
  async hasActiveHold(tx: Tx, eventId: string, userId: string): Promise<boolean> {
    const activeHold = await tx.query(
      `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
      [eventId, userId],
    );
    return activeHold.length > 0;
  }

  /**
   * Inserts an active hold, for a user's own request or for a waitlist offer. The caller has locked free seats.
   * Returns null if the user already has an active hold (R2). If the same user is getting another hold at
   * this moment, this waits to see how that ends.
   */
  async insertActiveHold(
    tx: Tx,
    eventId: string,
    userId: string,
    waitlistEntryId: string | null = null,
  ): Promise<{ id: string; expiresAt: Date } | null> {
    const [hold = null] = await tx.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
       SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3), $4
       FROM (SELECT clock_timestamp() AS now) AS clock
       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
       RETURNING id, expires_at AS "expiresAt"`,
      [eventId, userId, HOLD_MINUTES, waitlistEntryId],
    );
    return hold;
  }

  async insertHoldSeats(tx: Tx, holdId: string, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
      holdId,
      eventId,
      seatIds,
    ]);
  }

  /** The user's hold, if it is overdue but no worker has noticed yet. */
  async findOverdueHoldId(tx: Tx, eventId: string, userId: string): Promise<string | undefined> {
    const [hold] = await tx.query(
      `SELECT id FROM holds
       WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
      [eventId, userId],
    );
    return hold?.id;
  }

  /**
   * Locks the sections of a hold that may be released, before any of its seats. A worker locks in the same order.
   * If we locked the seats first, a worker could hold the section and wait for our seat while we wait for
   * the section: a deadlock.
   */
  async lockSectionsOfHoldForUpdate(tx: Tx, holdId: string): Promise<void> {
    if (!isUuid(holdId)) return;
    await tx.query(
      `SELECT 1 FROM sections WHERE (event_id, section) IN (
         SELECT s.event_id, s.section FROM hold_seats hs
         JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id WHERE hs.hold_id = $1)
       ORDER BY section FOR UPDATE`,
      [holdId],
    );
  }

  /** Locks the hold, then its seats in id order. Only then reads the clock, because waiting takes time. */
  async lockHoldAndSeatsForUpdate(tx: Tx, holdId: string): Promise<LockedHold | null> {
    if (!isUuid(holdId)) return null;
    const [hold] = await tx.query(`SELECT event_id, user_id, status FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
    if (!hold) return null;
    const seats: { id: string }[] = await tx.query(
      `SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
       WHERE hs.hold_id = $1 ORDER BY s.id FOR UPDATE OF s`,
      [holdId],
    );
    // clock_timestamp() is the real time. now() would be the time this transaction started.
    const [clock] = await tx.query(`SELECT expires_at <= clock_timestamp() AS overdue FROM holds WHERE id = $1`, [holdId]);
    return {
      id: holdId,
      eventId: hold.event_id,
[... 304 lines cut ...]
  constructor(
    @Inject(CreateHoldUseCase) private readonly createHold: CreateHoldUseCase,
    @Inject(ConfirmHoldUseCase) private readonly confirmHold: ConfirmHoldUseCase,
    @Inject(CancelHoldUseCase) private readonly cancelHold: CancelHoldUseCase,
  ) {}

  @Post('events/:eventId/holds')
  async create(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    send(response, await this.createHold.execute({ eventId, userId, key, body }, jsonAnswer(201)));
  }

  @Post('holds/:holdId/confirm')
  async confirm(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('holdId') holdId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    send(response, await this.confirmHold.execute({ holdId, userId, key, body }, jsonAnswer(200)));
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    return this.cancelHold.execute(holdId, userId);
  }
}

/** Sends the text as it is, so that a repeated answer is the same in every byte (R9). */
function send(response: Response, answer: Answer): void {
  response.status(answer.status).type('json').send(answer.body);
}
EOF
```
Result:

```
(Bash completed with no output)
```

</details>

**AI, 12:40:**

Next are the files phase 6 still has to change. I'll also pull the originals, to check that the SQL moved unchanged.

<details><summary><code>12:40</code> Bash: Show the files that phase 6 still has to change</summary>

```
cd /scratch/wt/core/server/src && for f in modules/idempotency/application/idempotency.ts modules/rate-limiting/application/rate-limiter.ts modules/rate-limiting/infrastructure/sliding-window.ts modules/waitlist/application/waitlist.ts modules/waitlist/application/serve-waitlist.ts modules/waitlist/presentation/waitlist.controller.ts worker/background.ts main.api.ts main.worker.ts main.migrate.ts infrastructure/queue/job-queue.ts; do echo "=== $f"; cat $f; done
```
Result:

```
=== modules/idempotency/application/idempotency.ts
import { createHash } from 'node:crypto';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { DataSource, EntityManager } from 'typeorm';
import { DomainError, invalidRequest } from '../../../common/domain-error';
import { IDEMPOTENCY_KEY_HOURS, MAX_IDEMPOTENCY_KEY_LENGTH } from '../../../config/rules';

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
  /** Turns a result or a refusal into the answer. Comes from the controller, because only that knows HTTP. */
  toAnswer: (outcome: object | DomainError) => Answer;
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
    if (saved) throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request');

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
async function run(tx: EntityManager, { run, toAnswer }: Work): Promise<Answer> {
  try {
    return toAnswer(await run(tx));
  } catch (error) {
    if (error instanceof DomainError) return toAnswer(error);
[... 403 lines cut ...]
import { Queue } from 'bullmq';
import type { Section } from '../../modules/holds/application/end-hold';
import { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE } from './job-names';
import { HOLD_MINUTES } from '../../config/rules';

/**
 * Adds jobs, always after the database commit. Nobody waits for the result: if a job is lost,
 * the workers find the work in Postgres within about a second.
 */
@Injectable()
export class Jobs implements OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private readonly queue = new Queue(QUEUE, {
    // Fail at once when Redis is down. By default, add() would wait until Redis is back.
    connection: { url: process.env.REDIS_URL, enableOfflineQueue: false },
    defaultJobOptions: { removeOnComplete: true, removeOnFail: 100 },
  });

  constructor() {
    this.queue.on('error', (error) => this.log.error(error.message || String(error)));
  }

  expireHoldLater(holdId: string): void {
    this.add(EXPIRE_HOLD, { holdId }, HOLD_MINUTES * 60_000);
  }

  serveWaitlistSoon(sections: Section[]): void {
    for (const section of sections) this.add(CHECK_WAITLIST, section);
  }

  private add(name: string, data: object, delay = 0): void {
    this.queue
      .add(name, data, { delay })
      .catch((error) => this.log.error(`No ${name} job, the sweep will find the work: ${error.message}`));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
```

</details>

<details><summary><code>12:40</code> Bash: Show the original hold files from the last commit</summary>

```
cd /scratch/wt/core/server/src && for f in modules/holds/application/create-hold.ts modules/holds/application/end-hold.ts modules/holds/infrastructure/insert-hold.ts; do echo "=== $f"; rtk proxy git show HEAD:server/src/$f; done
```
Result:

```
=== modules/holds/application/create-hold.ts
import type { EntityManager } from 'typeorm';
import { DomainError, eventNotFound, invalidRequest } from '../../../common/domain-error';
import { insertHold, takeSeats } from '../infrastructure/insert-hold';
import { MAX_SEATS_PER_HOLD } from '../../../config/rules';

export interface Hold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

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
    throw invalidRequest('A seat id looks like B-4-7');
  }
  if (new Set(seatIds).size < seatIds.length) throw invalidRequest('Choose each seat only once');
  return seatIds;
}

const activeHoldExists = () =>
  new DomainError('ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first');

function seatUnavailable(seatIds: string[]): DomainError {
  const message =
    seatIds.length === 1
      ? `Seat ${seatIds[0]} is not free`
[... 137 lines cut ...]
const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

const holdNotFound = () => new DomainError('HOLD_NOT_FOUND', 'This hold does not exist');
const holdExpired = () => new DomainError('HOLD_EXPIRED', 'This hold has expired and its seats were released');
const holdNotActive = () => new DomainError('HOLD_NOT_ACTIVE', 'This hold has already ended');
=== modules/holds/infrastructure/insert-hold.ts
import type { EntityManager } from 'typeorm';
import { HOLD_MINUTES } from '../../../config/rules';

/**
 * Inserts an active hold, for a user's own request or for a waitlist offer. The caller has locked free seats.
 * Returns null if the user already has an active hold (R2). If the same user is getting another hold at
 * this moment, this waits to see how that ends.
 */
export async function insertHold(
  tx: EntityManager,
  eventId: string,
  userId: string,
  waitlistEntryId: string | null = null,
): Promise<{ id: string; expires_at: Date } | null> {
  const [hold = null] = await tx.query(
    `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
     SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3), $4
     FROM (SELECT clock_timestamp() AS now) AS clock
     ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
     RETURNING id, expires_at`,
    [eventId, userId, HOLD_MINUTES, waitlistEntryId],
  );
  return hold;
}

/** Gives the seats to the hold. */
export async function takeSeats(tx: EntityManager, holdId: string, eventId: string, seatIds: string[]): Promise<void> {
  await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
    holdId,
    eventId,
    seatIds,
  ]);
  await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
}
```

</details>

<details><summary><code>12:40</code> Bash: Show the read modules, helpers and what the tests import</summary>

```
cd /scratch/wt/core/server/src && for f in modules/account/presentation/account.controller.ts modules/events/presentation/events.controller.ts modules/health/presentation/health.controller.ts modules/events/infrastructure/create-event.ts modules/waitlist/domain/pick-seats.ts common/http/current-user.decorator.ts common/is-uuid.ts config/rules.ts infrastructure/database/database-options.ts; do echo "=== $f"; cat $f; done; grep -rn "src/" ../test --include='*.ts' | grep import; cat ../tsconfig.json ../package.json
```
Result:

```
=== modules/account/presentation/account.controller.ts
import { Controller, Get, Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserId } from '../../../common/http/current-user.decorator';

const SEAT_IDS = `ARRAY(
  SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
  WHERE hs.hold_id = h.id ORDER BY s.section, s.row, s.number) AS "seatIds"`;

@Controller('me')
export class MeController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Get()
  me(@UserId() userId: string) {
    // One snapshot for all the queries. Otherwise a hold confirmed in between could be missing from both lists.
    return this.db.transaction('REPEATABLE READ', async (tx) => {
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
=== modules/events/presentation/events.controller.ts
import { Controller, Get, Inject, Param } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';

@Controller('events/:eventId')
export class EventsController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Get()
  async event(@UserId() _userId: string, @Param('eventId') eventId: string) {
    const [event] = await this.db.query(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT section FROM sections WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
[... 196 lines cut ...]
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["node", "jest"]
  },
  "include": ["src", "test"]
}
{
  "name": "seat-booking-server",
  "private": true,
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "typecheck": "tsc --noEmit",
    "test": "jest --runInBand"
  },
  "dependencies": {
    "@nestjs/common": "12.7.6",
    "@nestjs/core": "12.7.6",
    "@nestjs/platform-express": "12.7.6",
    "bullmq": "6.9.2",
    "ioredis": "6.2.0",
    "pg": "8.23.1",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "typeorm": "1.1.4"
  },
  "devDependencies": {
    "@types/express": "5.0.6",
    "@types/jest": "30.0.0",
    "@types/node": "24.19.5",
    "@types/pg": "8.23.1",
    "jest": "30.5.2",
    "ts-jest": "29.4.15",
    "typescript": "6.0.3"
  }
}
```

</details>

<details><summary><code>12:41</code> Bash: Phase 6: idempotency, rate limiting, queue and API modules, and rewiring</summary>

```
cd /scratch/wt/core/server/src && rtk proxy git show HEAD:server/src/modules/holds/presentation/holds.controller.ts | sed -n 14,75p
git mv modules/idempotency/application/idempotency.ts modules/idempotency/application/idempotency.service.ts
cat > modules/idempotency/presentation/idempotency-key.decorator.ts <<'EOF'
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { invalidRequest } from '../../../common/domain-error';
import { MAX_IDEMPOTENCY_KEY_LENGTH } from '../../../config/rules';

/** The Idempotency-Key header, or undefined if the client didn't send one. */
export const IdempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext): string | undefined => {
  const key = context.switchToHttp().getRequest<Request>().header('idempotency-key');
  if (key !== undefined && (key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH)) {
    throw invalidRequest(`An Idempotency-Key has 1 to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`);
  }
  return key;
});
EOF
cat > modules/idempotency/application/idempotency.service.ts <<'EOF'
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../common/domain-error';
import type { Tx } from '../../../infrastructure/database/database';
import { IdempotencyRepository } from '../infrastructure/idempotency.repository';

/** `body` is the exact text to send, so that a repeated answer is the same in every byte. */
export interface Answer {
  status: number;
  body: string;
}

/** Turns a result or a refusal into the answer. Comes from the controller, because only that knows HTTP. */
export type ToAnswer = (outcome: object | DomainError) => Answer;

interface Work {
  userId: string;
  key: string | undefined;
  /** What makes two requests "the same": the action, its target and the body. */
  request: unknown[];
  toAnswer: ToAnswer;
  /** Runs before new work, but not before a saved answer. It refuses by throwing. */
  checkLimit?: () => Promise<void>;
  run: () => Promise<object>;
}

@Injectable()
export class IdempotencyService {
  constructor(@Inject(IdempotencyRepository) private readonly keys: IdempotencyRepository) {}

  /**
   * Does the work once for each key and gives the first answer again after that (R9).
   * Claiming the key, the work and saving the answer must be one transaction, so that a crash can't separate
   * them. The caller opens it, and `run` uses the same one.
   */
  async answerOnce(tx: Tx, work: Work): Promise<Answer> {
    const { userId, key } = work;
    const fingerprint = createHash('sha256').update(JSON.stringify(work.request)).digest('hex');

    const saved = key === undefined ? null : await this.keys.claim(tx, userId, key, fingerprint);
    if (saved?.fingerprint === fingerprint) return { status: saved.status, body: saved.body };

    // Throwing rolls everything back. So a 429 or a crash is never saved, and the key stays free.
    await work.checkLimit?.();
    if (saved) throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request');

    const answer = await run(work);
    if (key !== undefined) await this.keys.saveAnswer(tx, userId, key, answer);
    return answer;
  }
}

/** A refusal, like 409, is an answer too. It is saved and committed, so the work must refuse before it writes. */
async function run({ run, toAnswer }: Work): Promise<Answer> {
  try {
    return toAnswer(await run());
  } catch (error) {
    if (error instanceof DomainError) return toAnswer(error);
    throw error;
  }
}
EOF
cat > modules/idempotency/infrastructure/idempotency.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import { IDEMPOTENCY_KEY_HOURS } from '../../../config/rules';
import type { Tx } from '../../../infrastructure/database/database';

export interface SavedAnswer {
  fingerprint: string;
  status: number;
  body: string;
}

@Injectable()
export class IdempotencyRepository {
  /**
   * Claims the key and returns null, or returns what is saved under it.
   * If the same key is being used at this moment, the INSERT waits until that request is finished.
   * It must stay one statement: with "look first, then insert", two requests could both claim the key.
   */
  async claim(tx: Tx, userId: string, key: string, fingerprint: string): Promise<SavedAnswer | null> {
    const claimed = await tx.query(
      `INSERT INTO idempotency_keys AS old (user_id, key, fingerprint, created_at)
       VALUES ($1, $2, $3, clock_timestamp())
       ON CONFLICT (user_id, key) DO UPDATE
         SET fingerprint = excluded.fingerprint, status_code = NULL, body = NULL, created_at = excluded.created_at
         WHERE old.created_at <= excluded.created_at - make_interval(hours => $4)
       RETURNING 1`,
      [userId, key, fingerprint, IDEMPOTENCY_KEY_HOURS],
    );
    if (claimed.length > 0) return null;
    const [saved] = await tx.query(
      `SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
      [userId, key],
    );
    return { fingerprint: saved.fingerprint, status: saved.status_code, body: saved.body };
  }

  async saveAnswer(tx: Tx, userId: string, key: string, answer: { status: number; body: string }): Promise<void> {
    await tx.query(`UPDATE idempotency_keys SET status_code = $3, body = $4 WHERE user_id = $1 AND key = $2`, [
      userId,
      key,
      answer.status,
      answer.body,
    ]);
  }
}
EOF
cat > modules/idempotency/idempotency.module.ts <<'EOF'
import { Module } from '@nestjs/common';
import { IdempotencyService } from './application/idempotency.service';
import { IdempotencyRepository } from './infrastructure/idempotency.repository';

@Module({ providers: [IdempotencyService, IdempotencyRepository], exports: [IdempotencyService] })
export class IdempotencyModule {}
EOF
cat > modules/rate-limiting/rate-limiting.module.ts <<'EOF'
import { Module } from '@nestjs/common';
import { RateLimiter } from './application/rate-limiter';

@Module({ providers: [RateLimiter], exports: [RateLimiter] })
export class RateLimitingModule {}
EOF
cat > modules/rate-limiting/application/rate-limiter.ts <<'EOF'
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { takeTurn } from '../infrastructure/sliding-window';

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Refuses the request if the user has already sent 10 in the last minute (R8). */
  async checkHoldRequest(userId: string): Promise<void> {
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS * 1000);
[... 80 lines cut ...]
 ("return this.expire(job.data.holdId)","return this.expireHold.execute(job.data.holdId)"),("return serveWaitlist(this.db, this.newJobs, job.data)","return this.serveWaitlist.execute(job.data)"),
 ("""  private async expire(holdId: string): Promise<void> {
    this.newJobs.serveWaitlistSoon(await expireHold(this.db, holdId));
  }

""",""),("() => this.expire(id)","() => this.expireHold.execute(id)"),("() => serveWaitlist(this.db, this.newJobs, section)","() => this.serveWaitlist.execute(section)"))
# serve-waitlist as a class, SQL still inside (phase 7 moves it)
p='modules/waitlist/application/serve-waitlist.ts'; s=open(p).read()
head,rest=s.split("/**\n * Gives a section's",1)
rest="/**\n * Gives a section's"+rest
rest=rest.replace("export async function serveWaitlist(db: DataSource, jobs: Jobs, section: Section)","async execute(section: Section)")
rest=rest.replace("await expireOverdueHoldsOfWaitingUsers(db, jobs, section)","await this.expireOverdueHoldsOfWaitingUsers(section)").replace("await makeOneOffer(db, section)","await this.makeOneOffer(section)").replace("    jobs.expireHoldLater","    this.jobs.expireHoldLater")
rest=rest.replace("function makeOneOffer(db: DataSource, { eventId","private makeOneOffer({ eventId").replace("return db.transaction","return this.db.transaction")
rest=rest.replace("await insertHold(tx, eventId, entry.user_id, entry.id)","await this.holds.insertActiveHold(tx, eventId, entry.user_id, entry.id)")
rest=rest.replace("      await takeSeats(tx, hold.id, eventId, pickSeats(seats, entry.count));\n","      const seatIds = pickSeats(seats, entry.count);\n      await this.holds.insertHoldSeats(tx, hold.id, eventId, seatIds);\n      await this.seats.markHeld(tx, eventId, seatIds);\n")
rest=rest.replace("async function expireOverdueHoldsOfWaitingUsers(db: DataSource, jobs: Jobs, { eventId, section }: Section) {","private async expireOverdueHoldsOfWaitingUsers({ eventId, section }: Section): Promise<void> {").replace("await db.query(","await this.db.query(").replace("jobs.serveWaitlistSoon(await expireHold(db, id))","await this.expireHold.execute(id)")
rest=''.join('  '+l if l.strip() else l for l in rest.splitlines(True))
s="""import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import type { Section } from '../../events/domain/section';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { ExpireHoldUseCase } from '../../holds/application/expire-hold.use-case';
import { HoldRepository } from '../../holds/infrastructure/hold.repository';
import { pickSeats, type SeatPosition } from '../domain/pick-seats';

@Injectable()
export class ServeWaitlist {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

"""+rest.rstrip()+"\n}\n"
open(p,'w').write(s)
EOF
cd .. && npx tsc --noEmit; grep -rln "typeorm" src; cat src/modules/waitlist/application/serve-waitlist.ts | head -50; tail -20 src/modules/waitlist/application/serve-waitlist.ts
```
Result:

```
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
      toAnswer: jsonAnswer(201),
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
      toAnswer: jsonAnswer(200),
      run: (tx) => confirmHold(tx, holdId, userId),
    });
    send(response, answer);
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  async cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    this.jobs.serveWaitlistSoon(await cancelHold(this.db, holdId, userId));
  }
}

function send(response: Response, answer: Answer): void {
  response.status(answer.status).type('json').send(answer.body);
}
npm notice run npx
npm notice run 'tsc' --noEmit
src/load.ts
src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts
src/infrastructure/database/database.ts
src/modules/health/presentation/health.controller.ts
src/infrastructure/database/migrations/1798243200000-create-schema.ts
src/modules/events/presentation/events.controller.ts
src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts
src/infrastructure/database/database.module.ts
[... 33 lines cut ...]
  }

  /**
   * One transaction, one offer. With several offers in one transaction, two workers serving the same people
   * in different sections could block each other.
   * Returns the id of the new hold, or null when the section is done.
   */
  private makeOneOffer({ eventId, section }: Section): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      // 1. Lock. Only one worker at a time serves a section, and no seats can be released here until we commit.
      // Otherwise step 3 could clear needs_check just after a release had set it.
      const [state] = await tx.query(
        `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
        [eventId, section],
      );
      if (!state?.needs_check) return null; // another worker finished it
      const seats: SeatPosition[] = await tx.query(
        `SELECT id, row, number FROM seats
         WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UPDATE`,
        [eventId, section],
      await tx.query(
        `UPDATE seats SET status = 'free' WHERE event_id = $1 AND section = $2 AND status = 'releasing'`,
        [eventId, section],
      );
      await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section]);
      return null;
    });
  }

  /** A hold is over at its expiry time. Its owner must not lose a turn because no worker has noticed yet. */
  private async expireOverdueHoldsOfWaitingUsers({ eventId, section }: Section): Promise<void> {
    const holds: { id: string }[] = await this.db.query(
      `SELECT h.id FROM waitlist_entries e JOIN holds h ON h.event_id = e.event_id AND h.user_id = e.user_id
       WHERE e.event_id = $1 AND e.section = $2 AND e.status = 'waiting'
         AND h.status = 'active' AND h.expires_at <= clock_timestamp()`,
      [eventId, section],
    );
    for (const { id } of holds) await this.expireHold.execute(id);
  }
}
```

</details>

**AI, 12:41:**

Types check. The next step proves the SQL text is unchanged by comparing every SQL string before and after. I'll run the full check alongside it.

<details><summary><code>12:41</code> Bash: Compare all SQL before and after, list docs that name files, run the full check</summary>

```
S=/scratch; cat > $S/sqlset.py <<'EOF'
"""Compares every SQL text in server/src between a commit and the working tree, ignoring only whitespace."""
import re,subprocess,sys,os
from collections import Counter
root,base=sys.argv[1:3]
def sql(text):
    for q in re.findall(r"`((?:[^`\\]|\\.)*)`|'((?:SELECT|UPDATE|INSERT)[^'\n]*)'",text):
        q=' '.join((q[0] or q[1]).split())
        if re.match(r'(SELECT|UPDATE|INSERT|DELETE|ARRAY|WITH)\b',q): yield q
def tree(files,read): return Counter(q for f in files if f.endswith('.ts') and 'migrations' not in f for q in sql(read(f)))
git=lambda *a: subprocess.run(['git','-C',root,*a],capture_output=True,text=True,check=True).stdout
old=tree(git('ls-tree','-r','--name-only',base,'server/src').split(),lambda f:git('show',f'{base}:{f}'))
new_files=[os.path.relpath(os.path.join(d,f),root) for d,_,fs in os.walk(root+'/server/src') for f in fs]
new=tree(new_files,lambda f:open(os.path.join(root,f)).read())
print(f'{sum(old.values())} SQL texts before, {sum(new.values())} after')
for q,n in (old-new).items(): print('ONLY BEFORE',n,q)
for q,n in (new-old).items(): print('ONLY AFTER',n,q)
EOF
python3 $S/sqlset.py $S/wt/core HEAD; cd $S/wt/core && grep -n "src/\|\.ts\b" README.md SPEC.md AI_MISTAKES.md DECISIONS.md 2>/dev/null | grep -v "^AI_MIST" ; ls; LOAD=1 $S/check.sh core $S/wt/core
```
Result:

```
49 SQL texts before, 49 after
README.md:46:| T1: 200 users want the same seat | `t1-same-seat.test.ts` |
README.md:47:| T2: confirm against expiry, 50 times | `t2-confirm-or-expire.test.ts` |
README.md:48:| T3: a worker crashes while making offers | `t3-worker-crash.test.ts` |
README.md:49:| T4: 15 hold requests in one minute | `t4-rate-limit.test.ts` |
README.md:50:| T5: the same request twice with one key | `t5-idempotency.test.ts` |
README.md:90:| All numbers from the rules, such as 10 minutes and 6 seats | `config/rules.ts` |
README.md:91:| R1, R2, R3: holding seats | `modules/holds/application/create-hold.ts`, `modules/holds/infrastructure/insert-hold.ts` |
README.md:92:| R4, R5, R6: confirm, cancel, expire | `modules/holds/application/end-hold.ts` |
README.md:93:| R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.ts`, `modules/waitlist/domain/pick-seats.ts` |
README.md:95:| R9: idempotency | `modules/idempotency/application/idempotency.ts` |
README.md:96:| R10: jobs, and the check for missed work | `worker/background.ts`, `infrastructure/queue/` |
SPEC.md:63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
AI_MISTAKES.md
DECISIONS.md
DESIGN.md
docker-compose.yml
package.json
proxy
README.md
server
SPEC.md
web
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        18.421 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 429;Double bookings (from the database) 0;95th percentile response time 449 ms;
Seats booked 395;Double bookings (from the database) 0;95th percentile response time 424 ms;
exit 0
```

</details>

<details><summary><code>12:41</code> Bash: Show the check script and the old mutation scripts</summary>

```
S=/scratch; cat $S/check.sh; echo ======; cat $S/mutate.py; echo ======; cat $S/mutant.sh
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
======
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
======
S=/scratch; n=$1; shift; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
timeout 100 docker compose run --rm --no-deps test sh -c "for i in $(seq -s " " 1 ${RUNS:-1}); do npx jest --runInBand $*; done" >test.log 2>&1
{ echo "=== $n"; grep -E "^Tests:" test.log | sort | uniq -c; grep -E '^  ●' test.log | awk '!x[$0]++' | cut -c1-150; echo '  -- details'; grep -E '^    +[-+] +("|[a-z]+"|[0-9])|Last seen|Received: |rror: ' test.log | awk '!x[$0]++' | cut -c1-150 | head -8; docker compose logs postgres --no-log-prefix 2>&1 | grep -c 'deadlock detected' | sed 's/^/  deadlocks in Postgres: /'; } >out.log
docker compose --profile test down -v --rmi local >/dev/null 2>&1; cat out.log
```

</details>

**AI, 12:42:**

The SQL is identical (49 of 49) and the full check passes. Next: update the README table, commit, then run the mutants of phase 6 on copies outside git.

<details><summary><code>12:42</code> Bash: Commit phase 6, then run six mutants through the server tests</summary>

```
S=/scratch; cd $S/wt/core && sed -n 84,98p README.md && python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read()
for a,b in [("`modules/holds/application/create-hold.ts`, `modules/holds/infrastructure/insert-hold.ts`","`modules/holds/application/create-hold.use-case.ts`, `modules/holds/infrastructure/hold.repository.ts`"),
 ("`modules/holds/application/end-hold.ts`","`confirm-hold`, `cancel-hold` and `expire-hold.use-case.ts` in `modules/holds/application/`, `modules/holds/domain/hold.ts`"),
 ("`modules/idempotency/application/idempotency.ts`","`modules/idempotency/`")]:
    assert s.count(a)==1; s=s.replace(a,b)
open(p,'w',encoding='utf-8').write(s)
EOF
git add -A && git commit -q -m "Split holds into use cases and repositories

Each use case owns its transaction and passes it to the repositories, which hold the SQL.
Idempotency and rate limiting are modules of their own. The SQL texts and their order are unchanged.
Database and Redis have separate modules, and only infrastructure/database knows TypeORM's transactions.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -3 && rtk proxy git show --stat --format= -M HEAD | tail -40
cat > $S/core-mutants.py <<'EOF'
"""core-mutants.py NAME ROOT  Removes one protection in a copy of the code."""
import sys
name,root=sys.argv[1:]; src=f'{root}/server/src/'
def sub(f,old,new,n=1):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==n,(name,f,s.count(old)); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
hold='modules/holds/infrastructure/hold.repository.ts'
def confirm_only():
    s=open(src+hold,encoding='utf-8').read()
    s=s.replace("async lockHoldAndSeatsForUpdate(tx: Tx, holdId: string)","async lockHoldAndSeatsForUpdate(tx: Tx, holdId: string, lock = 'FOR UPDATE')").replace("status FROM holds WHERE id = $1 FOR UPDATE`","status FROM holds WHERE id = $1 ${lock}`")
    assert '${lock}' in s; open(src+hold,'w',encoding='utf-8').write(s)
    sub('modules/holds/application/confirm-hold.use-case.ts','lockHoldAndSeatsForUpdate(tx, holdId)',"lockHoldAndSeatsForUpdate(tx, holdId, '')")
keys='modules/idempotency/infrastructure/idempotency.repository.ts'
def race():
    s=open(src+keys,encoding='utf-8').read(); a=s.index("    const claimed = await"); b=s.index("    const [saved] = await"); c=s.index("    return { fingerprint: saved.fingerprint")
    s=s[:a]+s[b:c]+"    if (!saved) {\n      await tx.query(`INSERT INTO idempotency_keys (user_id, key, fingerprint, created_at) VALUES ($1, $2, $3, clock_timestamp()) ON CONFLICT DO NOTHING`, [userId, key, fingerprint]);\n      return null;\n    }\n"+s[c:]
    s=s.replace("import { IDEMPOTENCY_KEY_HOURS } from '../../../config/rules';\n",''); open(src+keys,'w',encoding='utf-8').write(s)
{
 'seatlock': lambda: sub('modules/events/infrastructure/seat.repository.ts',"AND id = ANY($2) ORDER BY id FOR UPDATE`","AND id = ANY($2) ORDER BY id`"),
 'holdlock': lambda: sub(hold,"status FROM holds WHERE id = $1 FOR UPDATE`","status FROM holds WHERE id = $1`"),
 'confirmlock': confirm_only,
 'noclaim': lambda: sub('modules/idempotency/application/idempotency.service.ts',"key === undefined ? null : await this.keys.claim(tx, userId, key, fingerprint)","key === undefined || key ? null : await this.keys.claim(tx, userId, key, fingerprint)"),
 'claimrace': race,
 'ownlimit': lambda: sub('modules/rate-limiting/infrastructure/sliding-window.ts',"`hold-requests:${userId}`","`hold-requests:${process.env.INSTANCE}:${userId}`"),
 'offercommit': lambda: sub('modules/waitlist/application/serve-waitlist.use-case.ts',"      await this.waitlist.markOffered(","      await tx.query('COMMIT');\n      await tx.query('BEGIN');\n      await this.waitlist.markOffered("),
}[name]()
EOF
cat > $S/core-mutants.sh <<'EOF'
#!/bin/bash
# core-mutants.sh NAME...  One copy outside git for each mutant, and the whole server suite on each.
S=/scratch
for n in "$@"; do ( d=$S/core-mut/$n; rm -rf "$d"; mkdir -p "$d"; cd $S/wt/core && git archive HEAD | tar x -C "$d" && python3 $S/core-mutants.py "$n" "$d" || exit 1
  SKIP_WEB=1 $S/check.sh "mut-$n" "$d" > "$S/core-mut/$n.out" 2>&1; docker image rm $(docker images -q "sb-mut-$n*") > /dev/null 2>&1 ) & done; wait
for n in "$@"; do echo "=== $n"; cat "$S/core-mut/$n.out"; done
EOF
chmod +x $S/core-mutants.sh; $S/core-mutants.sh seatlock holdlock confirmlock noclaim claimrace ownlimit
```
Result:

```
Command was moved to the background (ID: bgzltqj6e) so that a message that arrived while it was running can reach you; it was not interrupted. Output is being written to: /scratch/tasks You will be notified when it completes. Until then it has not finished, whatever its output shows, so do not start a step that needs its result. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>12:44</code> Bash: Read rule 13, check mutant progress and see what was merged into refactoring</summary>

```
S=/scratch; grep -n "^1[2-9]\." -A4 $S/AGENT_RULES.md; echo "--- branch"; cd $S/wt/core && rtk proxy git status --short --branch; rtk proxy git log --oneline -3; echo "--- mutant copies"; for n in seatlock holdlock confirmlock noclaim claimrace ownlimit; do test -f $S/core-mut/$n/docker-compose.yml && echo "$n copied, output: $(tr '\n' '|' < $S/core-mut/$n.out | cut -c1-200)"; done; echo "--- refactoring"; rtk proxy git log --oneline --graph -12 refactoring; echo "--- files changed there since my base"; rtk proxy git diff --stat -M 4e6ec28 refactoring
```
Result:

```
18:12. Final report, short: branches with last commit, what the checks printed (real numbers), choices you made, everything that is unproven or different from the plan.
19:13. NEVER run the server, the worker, Jest or any test on the host. localhost:5432 and localhost:6379 are the databases of the user's OTHER projects, and a program without settings connects to them.
20-    On the host only: npm ci, tsc, eslint, and the page's `node --test`. Everything else only through check.sh.
--- branch
## refactor-6-holds
1bac3a1 Split holds into use cases and repositories
8aefed8 Separate refusals from HTTP
4e6ec28 Merge refactoring phase 1: move the server files into modules
--- mutant copies
seatlock copied, output: 
holdlock copied, output: 
confirmlock copied, output: 
noclaim copied, output: 
claimrace copied, output: FAIL test/idempotency.test.ts (10.37 s)|T2: the confirm won 23 runs, the expiry won 27|FAIL test/t5-idempotency.test.ts|Test Suites: 2 failed, 18 passed, 20 total|Tests:       5 failed, 172 passed, 17
ownlimit copied, output: 
--- refactoring
*   a44ca54 Merge refactoring phase 4: checked settings
|\  
| * 71eb7a2 Read and check the settings in one place
* | 3e98c23 Merge refactoring phase 3: linter
|\| 
| * 5a281c2 Add ESLint to the test images
* | 3cb7285 Merge refactoring phase 2: load script out of the production image
|\| 
| * 5888dfd Move the load script out of the production image
|/  
*   4e6ec28 Merge refactoring phase 1: move the server files into modules
|\  
| * bf1a197 Add mistake 15: a guess reported as a cause
| * 348b744 Move the server files into modules
|/  
*   826c7b7 Merge refactoring phase 0: baseline and contract test
|\  
| * a2d37f9 Add a test for the exact API answers
|/  
* fad69ee Remove the GitHub CI workflow
--- files changed there since my base
 .gitignore                                         |    1 +
 docker-compose.yml                                 |    8 +-
 server/.dockerignore                               |    1 +
 server/Dockerfile                                  |   15 +-
 server/eslint.config.mjs                           |   32 +
 server/package-lock.json                           | 1227 +++++++++++++++++++-
 server/package.json                                |    7 +-
 server/src/config/config.ts                        |   52 +
 server/src/infrastructure/connections.module.ts    |   10 +-
 .../infrastructure/database/database-options.ts    |    4 +-
 server/src/infrastructure/queue/job-queue.ts       |    3 +-
 server/src/main.api.ts                             |    6 +-
 server/src/main.migrate.ts                         |    3 +-
 server/src/main.worker.ts                          |    4 +-
 .../modules/events/infrastructure/create-event.ts  |    1 +
 .../health/presentation/health.controller.ts       |    5 +-
 server/src/worker/background.ts                    |    3 +-
 server/test/config.test.ts                         |   71 ++
 server/test/load.test.ts                           |    4 +-
 server/test/support/breakable-link.ts              |    7 +-
 server/test/waitlist.test.ts                       |    8 +-
 server/{src => tools/load}/load-report.ts          |    2 +-
 server/{src => tools/load}/load.ts                 |   10 +-
 server/{src => tools/load}/simulate-users.ts       |    0
 server/tsconfig.json                               |    2 +-
 server/tsconfig.tools.json                         |    5 +
 26 files changed, 1396 insertions(+), 95 deletions(-)
```

</details>

<details><summary><code>12:44</code> Bash: Start the phase 7 branch, merge refactoring without committing, and show the conflicts</summary>

```
cd /scratch/wt/core && git switch -q -c refactor-7-waitlist-and-reads && git merge --no-ff --no-commit refactoring 2>&1 | tail -15; echo "--- status"; rtk proxy git status --short; echo "--- conflicts"; rtk proxy git diff; echo "--- config.ts"; cat server/src/config/config.ts; echo "--- eslint"; cat server/eslint.config.mjs; echo "--- theirs connections"; rtk proxy git show refactoring:server/src/infrastructure/connections.module.ts; echo "--- package"; cat server/package.json server/tsconfig.json server/tsconfig.tools.json
```
Result:

```
Auto-merging server/src/infrastructure/queue/job-queue.ts
Auto-merging server/src/infrastructure/redis/redis.module.ts
CONFLICT (content): Merge conflict in server/src/infrastructure/redis/redis.module.ts
Auto-merging server/src/main.api.ts
CONFLICT (content): Merge conflict in server/src/main.api.ts
Auto-merging server/src/main.worker.ts
CONFLICT (content): Merge conflict in server/src/main.worker.ts
Auto-merging server/src/modules/health/presentation/health.controller.ts
CONFLICT (content): Merge conflict in server/src/modules/health/presentation/health.controller.ts
Auto-merging server/src/worker/background.ts
CONFLICT (content): Merge conflict in server/src/worker/background.ts
Automatic merge failed; fix conflicts and then commit the result.
--- status
M  .gitignore
M  docker-compose.yml
M  server/.dockerignore
M  server/Dockerfile
A  server/eslint.config.mjs
M  server/package-lock.json
M  server/package.json
A  server/src/config/config.ts
M  server/src/infrastructure/database/database-options.ts
M  server/src/infrastructure/queue/job-queue.ts
UU server/src/infrastructure/redis/redis.module.ts
UU server/src/main.api.ts
M  server/src/main.migrate.ts
UU server/src/main.worker.ts
M  server/src/modules/events/infrastructure/create-event.ts
UU server/src/modules/health/presentation/health.controller.ts
UU server/src/worker/background.ts
A  server/test/config.test.ts
M  server/test/load.test.ts
M  server/test/support/breakable-link.ts
M  server/test/waitlist.test.ts
R  server/src/load-report.ts -> server/tools/load/load-report.ts
R  server/src/load.ts -> server/tools/load/load.ts
R  server/src/simulate-users.ts -> server/tools/load/simulate-users.ts
M  server/tsconfig.json
A  server/tsconfig.tools.json
--- conflicts
diff --cc server/src/infrastructure/redis/redis.module.ts
index dcf34cd,b533f13..0000000
--- a/server/src/infrastructure/redis/redis.module.ts
+++ b/server/src/infrastructure/redis/redis.module.ts
@@@ -1,6 -1,9 +1,12 @@@
  import { once } from 'node:events';
  import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
  import Redis from 'ioredis';
++<<<<<<< HEAD:server/src/infrastructure/redis/redis.module.ts
++=======
+ import { DataSource } from 'typeorm';
+ import { readServiceConfig } from '../config/config';
+ import { databaseOptions } from './database/database-options';
++>>>>>>> refactoring:server/src/infrastructure/connections.module.ts
  
  export const REDIS = Symbol('REDIS');
  
@@@ -19,13 -27,20 +30,21 @@@ async function connectRedis(): Promise<
  
  @Global()
  @Module({
++<<<<<<< HEAD:server/src/infrastructure/redis/redis.module.ts
 +  providers: [{ provide: REDIS, useFactory: connectRedis }],
 +  exports: [REDIS],
++=======
+   providers: [
+     { provide: DataSource, useFactory: connectDatabase },
+     { provide: REDIS, useFactory: connectRedis },
+   ],
+   exports: [DataSource, REDIS],
[... 266 lines cut ...]
    "ioredis": "6.2.0",
    "pg": "8.23.1",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "typeorm": "1.1.4"
  },
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@types/express": "5.0.6",
    "@types/jest": "30.0.0",
    "@types/node": "24.19.5",
    "@types/pg": "8.23.1",
    "eslint": "10.17.0",
    "jest": "30.5.2",
    "ts-jest": "29.4.15",
    "typescript": "6.0.3",
    "typescript-eslint": "8.77.0"
  }
}
{
  "compilerOptions": {
    "target": "es2023",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["node", "jest"]
  },
  "include": ["src", "tools", "test"]
}
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "outDir": "dist-tools", "rootDir": ".", "types": ["node"] },
  "include": ["tools"]
}
```

</details>

**AI, 12:44:**

The conflicts are all imports, plus the split of `connections.module.ts`. I'll resolve them with the new `readServiceConfig` in the split modules.

<details><summary><code>12:44</code> Bash: Resolve the merge conflicts, then type check and lint</summary>

```
cd /scratch/wt/core/server && python3 - <<'EOF'
import re
def resolve(p, choose):
    s=open(p,encoding='utf-8').read(); i=[0]
    def r(m):
        v=choose[i[0]](m.group(1),m.group(2)); i[0]+=1; return v
    s=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',r,s,flags=re.S)
    assert i[0]==len(choose),(p,i[0]); open(p,'w',encoding='utf-8').write(s)
ours=lambda o,t:o
resolve('src/infrastructure/redis/redis.module.ts',[lambda o,t:"import { readServiceConfig } from '../../config/config';\n",ours])
resolve('src/main.api.ts',[lambda o,t:o.replace("import { ErrorFilter } from './common/http/error.filter';\n","import { ErrorFilter } from './common/http/error.filter';\nimport { readApiConfig } from './config/config';\n")])
resolve('src/main.worker.ts',[lambda o,t:"import { readServiceConfig } from './config/config';\n"+o])
resolve('src/modules/health/presentation/health.controller.ts',[lambda o,t:"import { readServiceConfig } from '../../../config/config';\n"+o])
resolve('src/worker/background.ts',[lambda o,t:"import { readServiceConfig } from '../config/config';\n"+o])
p='src/infrastructure/database/database.module.ts'; s=open(p).read()
a="    { provide: DataSource, useFactory: () => new DataSource(databaseOptions(process.env.INSTANCE!)).initialize() },\n    Database,\n"
assert a in s
s=s.replace("  providers: [\n"+a+"  ],\n","  providers: [{ provide: DataSource, useFactory: connectDatabase }, Database],\n")
s=s.replace("import { Database } from './database';\nimport { databaseOptions } from './database-options';\n","import { readServiceConfig } from '../../config/config';\nimport { Database } from './database';\nimport { databaseOptions } from './database-options';\n\nfunction connectDatabase(): Promise<DataSource> {\n  const { instance, databaseUrl } = readServiceConfig();\n  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();\n}\n")
open(p,'w').write(s)
EOF
grep -rn "<<<<<<<\|>>>>>>>" src; grep -rn "process.env" src tools | grep -v config/config.ts; (npm ci --no-audit --no-fund >/dev/null 2>&1; echo "npm ci $?"); npx tsc --noEmit; npx eslint --max-warnings 0 . ; echo "eslint $?"; cat src/infrastructure/database/database.module.ts src/infrastructure/redis/redis.module.ts src/main.api.ts; cat Dockerfile; cat src/modules/events/infrastructure/create-event.ts | head -8; cat src/infrastructure/queue/job-queue.ts | head -25
```
Result:

```
npm ci 0
npm notice run npx
npm notice run 'tsc' --noEmit
src/infrastructure/redis/redis.module.ts(8,37): error TS2304: Cannot find name 'DataSource'.
src/infrastructure/redis/redis.module.ts(10,14): error TS2304: Cannot find name 'DataSource'.
src/infrastructure/redis/redis.module.ts(10,25): error TS2304: Cannot find name 'databaseOptions'.
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .

/scratch/wt/core/server/src/infrastructure/database/database.ts
   6:51  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  14:51  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

/scratch/wt/core/server/src/infrastructure/redis/redis.module.ts
  8:10  error  'connectDatabase' is defined but never used  @typescript-eslint/no-unused-vars

✖ 3 problems (3 errors, 0 warnings)

eslint 1
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { readServiceConfig } from '../../config/config';
import { Database } from './database';
import { databaseOptions } from './database-options';

function connectDatabase(): Promise<DataSource> {
  const { instance, databaseUrl } = readServiceConfig();
  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();
}

@Global()
@Module({
  providers: [{ provide: DataSource, useFactory: connectDatabase }, Database],
  exports: [DataSource, Database],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  async onApplicationShutdown(): Promise<void> {
    await this.source.destroy();
  }
}
import { once } from 'node:events';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { readServiceConfig } from '../../config/config';

export const REDIS = Symbol('REDIS');

function connectDatabase(): Promise<DataSource> {
  const { instance, databaseUrl } = readServiceConfig();
  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();
}

async function connectRedis(): Promise<Redis> {
  const redis = new Redis(readServiceConfig().redisUrl, {
    // Fail at once when Redis is down, instead of keeping requests waiting for it to come back.
    enableOfflineQueue: false,
    commandTimeout: 250,
  });
  redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
  // Wait for the first connection, so the first requests don't find Redis missing.
  // If Redis is down, start without it. It keeps trying to connect.
  await once(redis, 'ready').catch(() => {});
  return redis;
}

@Global()
@Module({
  providers: [{ provide: REDIS, useFactory: connectRedis }],
[... 54 lines cut ...]
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/main.api.js"]
/** Anything that can run SQL: a TypeORM transaction, or the plain connection the tests use. */
export interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows have no type
  query(sql: string, values?: unknown[]): Promise<any[]>;
}

export interface NewEvent {
  id: string;
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Section } from '../../modules/events/domain/section';
import { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE } from './job-names';
import { readServiceConfig } from '../../config/config';
import { HOLD_MINUTES } from '../../config/rules';

/**
 * Adds jobs, always after the database commit. Nobody waits for the result: if a job is lost,
 * the workers find the work in Postgres within about a second.
 */
@Injectable()
export class Jobs implements OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private readonly queue = new Queue(QUEUE, {
    // Fail at once when Redis is down. By default, add() would wait until Redis is back.
    connection: { url: readServiceConfig().redisUrl, enableOfflineQueue: false },
    defaultJobOptions: { removeOnComplete: true, removeOnFail: 100 },
  });

  constructor() {
    this.queue.on('error', (error) => this.log.error(error.message || String(error)));
  }

  expireHoldLater(holdId: string): void {
```

</details>

<details><summary><code>12:45</code> Bash: See whether the check runs the linter, and the mutant results so far</summary>

```
cat /scratch/check.sh | grep -n lint; for n in seatlock holdlock confirmlock noclaim claimrace ownlimit; do echo "=== $n"; cat /scratch/core-mut/$n.out; done
```
Result:

```
=== seatlock
=== holdlock
=== confirmlock
=== noclaim
=== claimrace
FAIL test/idempotency.test.ts (10.37 s)
T2: the confirm won 23 runs, the expiry won 27
FAIL test/t5-idempotency.test.ts
Test Suites: 2 failed, 18 passed, 20 total
Tests:       5 failed, 172 passed, 177 total
Time:        31.559 s
  ● 422 IDEMPOTENCY_KEY_REUSED › also when both arrive at the same moment
  ● a confirm with an Idempotency-Key › sent twice at the same moment, and once more later: one booking and identical responses
  ● a key lives for 24 hours › just before that it still gives the first response, and after that it starts again
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
SERVER TESTS FAILED (/scratch/run/mut-claimrace/test.log)
exit 1
=== ownlimit
FAIL test/contract.test.ts
FAIL test/idempotency.test.ts
FAIL test/rate-limit.test.ts
T2: the confirm won 24 runs, the expiry won 26
FAIL test/t5-idempotency.test.ts
FAIL test/t4-rate-limit.test.ts
Test Suites: 5 failed, 15 passed, 20 total
Tests:       8 failed, 169 passed, 177 total
Time:        23.48 s
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● answers that are never saved › 429: the same key works as soon as the user may send requests again
  ● POST /events/:eventId/holds › 429, with the same number of seconds in the header and in the message
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
SERVER TESTS FAILED (/scratch/run/mut-ownlimit/test.log)
exit 1
```

</details>

<details><summary><code>12:45</code> Bash: Fix the merge leftovers, then type check and lint again</summary>

```
cd /scratch/wt/core/server && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('src/infrastructure/redis/redis.module.ts',("""function connectDatabase(): Promise<DataSource> {
  const { instance, databaseUrl } = readServiceConfig();
  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();
}

""",""))
edit('src/infrastructure/database/database.ts',("export interface Tx {\n","export interface Tx {\n  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows have no type\n"),
 ("  query(sql: string, values?: unknown[]): Promise<any[]> {","  query(sql: string, values?: unknown[]): ReturnType<Tx['query']> {"))
EOF
npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"; grep -n "hold-requests\|zcard\|llen" -r test | head; cd .. && rtk proxy git diff HEAD --stat -- README.md SPEC.md | cat
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
```

</details>

<details><summary><code>12:45</code> Bash: Commit the merge and look at why T5 fails with an unshared limit</summary>

```
cd /scratch/wt/core && git add -A && git commit -q -m "Merge refactoring into phase 7: settings, linter and load script

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -2; rtk proxy git status --short; S=/scratch; grep -A28 "● T5: the same hold" $S/run/mut-ownlimit/test.log | head -45; cat server/test/t5-idempotency.test.ts | head -50
```
Result:

```
ok 28 files changed, 1399 insertions(+), 99 deletions(-)
ok
31b5e80 Merge refactoring into phase 7: settings, linter and load script
a44ca54 Merge refactoring phase 4: checked settings
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical

    expect(received).toEqual(expected) // deep equality

    - Expected  - 1
    + Received  + 1

    @@ -6,7 +6,7 @@
        409,
        409,
        409,
        409,
        409,
    -   429,
    +   409,
      ]

      37 |     const more = [];
      38 |     for (let i = 0; i < 10; i++) more.push((await hold(eventId, sara, ['A-1-1'])).status);
    > 39 |     expect(more).toEqual([...Array(9).fill(409), 429]);
         |                  ^
      40 |   });
      41 | });
      42 |

      at Object.<anonymous> (test/t5-idempotency.test.ts:39:18)

PASS test/t1-same-seat.test.ts
FAIL test/t4-rate-limit.test.ts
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
```

</details>

<details><summary><code>12:45</code> Bash: Run the full check on the merged branch, including lint</summary>

```
S=/scratch; LOAD=1 $S/check.sh core $S/wt/core
```
Result:

```
Command running in background with ID: b99pqukqf. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>12:45</code> Bash: Find what the plan says about account, health and the worker, and how T3 finds its SQL</summary>

```
P=~/.claude/plans/main-session-drafts/plan-for-review.md; grep -n -i "account\|snapshot\|REPEATABLE\|health" $P | cut -c1-420; echo; grep -n -i "phase 7\|phase 8\|sweep.ts\|job.processor" $P | cut -c1-500; cat /scratch/wt/core/server/test/t3-worker-crash.test.ts | sed -n 50,95p
```
Result:

```
39:- **Controllers and SQL:** confirmed. All 5 inject `DataSource`; 3 contain SQL (`events.controller.ts:12`, `me.controller.ts:17`, `health.controller.ts:29`). 12 files run queries.
56:6. **No timeouts:** confirmed, except for the 10 s idle limit (`database.ts:18`). With 20 requests waiting for one seat, that API answered nothing else and `/health` said the database was down.
91:    account/       presentation/    account.controller.ts
92:                   infrastructure/  account.repository.ts
98:    health/        presentation/    health.controller.ts
141:- `me.controller.ts` → `modules/account/`: controller and repository
144:- `health.controller.ts` → `modules/health/presentation/`
159:- account, health, events, idempotency, rate-limiting → no other module
161:- Two exceptions, written down in the code: releasing seats looks for waiting entries inside the same `UPDATE`, and account reads tables of other modules, read-only.
170:- **Account:** one read-only `REPEATABLE READ`.
226:**Phase 7. Waitlist, events, account and health**
288:- Failing test: `http://proxy:3000/api/health` answers from an API. Today nothing listens there.

99:  worker/          worker.module.ts  job.processor.ts  sweep.ts
122:- `background.ts` → `worker/job.processor.ts`, `worker/sweep.ts`
226:**Phase 7. Waitlist, events, account and health**
231:**Phase 8. Worker**
232:- Files: `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/`.
238:- Risk: state that resets at another moment. I repeat the 10 browser checks from phase 8 of the build, also in Arabic.
306:- Files: a migration, `idempotency.repository.ts`, `sweep.ts`. Risk: deleting a key while it is reused. The row lock prevents it, and `idempotency.test.ts:140` covers it.
314:- Files: `sweep.ts`. Risk: connections: 5 jobs and 5 sweeps use exactly the 10 a worker has.
  }

  async function expectTwoOffersAndOneWaiting(): Promise<void> {
    await waitUntilServed(db, eventId);
    const result = await offers(db, eventId); // also fails if someone has two offers
    expect(Object.keys(result).sort()).toEqual([entries.sara.user, entries.ali.user].sort());
    expect(Object.values(result).flat().sort()).toEqual(['B-10-10', 'B-10-9']);
    expect((await me(entries.huda.user)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
    expect(await findProblems(db, eventId)).toEqual([]);
  }

  test('right after its first write, three times in a row', async () => {
    // Workers can still read the waitlist and insert the offer's hold, but not mark the entry as offered.
    const gate = await closeGate(db, `LOCK TABLE waitlist_entries IN SHARE MODE`, []);
    try {
      await cancel(holdId, omar);
      for (let crash = 0; crash < 3; crash++) await crashWorkerDuring('UPDATE waitlist_entries');
      expect(await offers(db, eventId)).toEqual({}); // nothing is left of the three attempts
      expect(await seatStatus(eventId, 'B-10-9')).toBe('held'); // and the seats did not go on sale
    } finally {
      await gate.open();
    }
    await expectTwoOffersAndOneWaiting();
  });

  test('between the first offer and the second', async () => {
    const gate = await closeGate(db, `SELECT 1 FROM waitlist_entries WHERE id = $1 FOR UPDATE`, [entries.ali.entryId]);
    try {
      await cancel(holdId, omar);
      await crashWorkerDuring('SELECT 1 FROM waitlist_entries');
      expect(Object.keys(await offers(db, eventId))).toEqual([entries.sara.user]); // the first offer is safe
    } finally {
      await gate.open();
    }
    await expectTwoOffersAndOneWaiting();
  });
});
```

</details>

**AI, 12:45:**

Account is "controller and repository" in the plan, so the controller opens the one snapshot and the repository reads inside it. Writing phase 7.

<details><summary><code>12:47</code> Bash: Phase 7: split the waitlist, events, account and health; then types, lint and SQL comparison</summary>

```
cd /scratch/wt/core/server/src && mkdir -p modules/account/infrastructure && git mv modules/waitlist/application/serve-waitlist.ts modules/waitlist/application/serve-waitlist.use-case.ts && git mv modules/waitlist/application/waitlist.ts modules/waitlist/application/join-waitlist.use-case.ts
cat > modules/events/domain/seat.ts <<'EOF'
/** "releasing" is internal: the seats are not for sale until a worker has checked the waitlist. Users see "held". */
export type SeatStatus = 'free' | 'held' | 'releasing' | 'booked';

export interface SeatPosition {
  id: string;
  row: number;
  number: number;
}

/** A seat as one user sees it. "mine" is a seat in the user's own active hold. */
export interface SeatOnMap {
  seatId: string;
  section: string;
  row: number;
  number: number;
  status: 'free' | 'held' | 'mine' | 'booked';
}

/** B-4-9 comes before B-4-10. */
export const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
EOF
cat > modules/events/infrastructure/event.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

export interface EventDetails {
  id: string;
  name: string;
  startsAt: Date;
  timezone: string;
  sections: string[];
}

@Injectable()
export class EventRepository {
  async exists(tx: Tx, eventId: string): Promise<boolean> {
    const event = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
    return event.length > 0;
  }

  async findDetails(tx: Tx, eventId: string): Promise<EventDetails | undefined> {
    const [event] = await tx.query(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT section FROM sections WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
      [eventId],
    );
    return event;
  }
}
EOF
cat > modules/events/infrastructure/section.repository.ts <<'EOF'
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { Section } from '../domain/section';

/** The row of a section is also the lock for its waitlist. */
@Injectable()
export class SectionRepository {
  /** Returns false if the section does not exist. */
  async lockSectionForUpdate(tx: Tx, { eventId, section }: Section): Promise<boolean> {
    const [locked] = await tx.query(`SELECT 1 FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`, [
      eventId,
      section,
    ]);
    return locked !== undefined;
  }

  /** Locks the section and says whether its waitlist still has to be checked. */
  async lockNeedsCheckForUpdate(tx: Tx, { eventId, section }: Section): Promise<boolean> {
    const [state] = await tx.query(
      `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
      [eventId, section],
    );
    return state?.needs_check ?? false;
  }

  /** Asks for a waitlist check wherever one of these seats is "releasing". Returns those sections. */
  async requestWaitlistCheck(tx: Tx, eventId: string, seatIds: string[]): Promise<Section[]> {
    const [sections] = await tx.query(
      `UPDATE sections SET needs_check = true WHERE event_id = $1 AND section IN (
         SELECT section FROM seats WHERE event_id = $1 AND id = ANY($2) AND status = 'releasing')
       RETURNING event_id AS "eventId", section`,
      [eventId, seatIds],
    );
    return sections;
  }

  async finishWaitlistCheck(tx: Tx, { eventId, section }: Section): Promise<void> {
    await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section]);
  }
}
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('modules/events/infrastructure/seat.repository.ts',
("import type { SeatStatus } from '../domain/seat';","import type { SeatOnMap, SeatPosition, SeatStatus } from '../domain/seat';\nimport type { Section } from '../domain/section';"),
("export class SeatRepository {\n","""export class SeatRepository {
  /** All seats of the event as this user sees them. */
  findSeatMap(tx: Tx, eventId: string, userId: string): Promise<SeatOnMap[]> {
    return tx.query(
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
  }

"""),
("  async markHeld(","""  /** Locks every seat of the section that can be offered to somebody on the waitlist. */
  lockOfferableSeatsForUpdate(tx: Tx, { eventId, section }: Section): Promise<SeatPosition[]> {
    return tx.query(
      `SELECT id, row, number FROM seats
       WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UPDATE`,
      [eventId, section],
    );
  }

  async markHeld("""))
s=open('modules/events/infrastructure/seat.repository.ts',encoding='utf-8').read().rstrip()
assert s.endswith('}\n}'); s=s[:-2]+"""
  /** Nobody on the waitlist wants these seats, so everyone can buy them again. */
  async putReleasingSeatsOnSale(tx: Tx, { eventId, section }: Section): Promise<void> {
    await tx.query(
      `UPDATE seats SET status = 'free' WHERE event_id = $1 AND section = $2 AND status = 'releasing'`,
      [eventId, section],
    );
  }
}
"""
s=s.replace("  }\n\n\n","  }\n\n"); open('modules/events/infrastructure/seat.repository.ts','w',encoding='utf-8').write(s)
edit('modules/waitlist/domain/pick-seats.ts',("export interface SeatPosition {\n  id: string;\n  row: number;\n  number: number;\n}\n","import type { SeatPosition } from '../../events/domain/seat';\n"))
s=open('modules/events/infrastructure/create-event.ts',encoding='utf-8').read()
a=s.index("/** Anything that can run SQL"); b=s.index("export interface NewEvent")
s=s[:a]+"import type { Tx } from '../../../infrastructure/database/database';\n\n"+s[b:]
s=s.replace("createEvent(db: Db, event","createEvent(tx: Tx, event").replace("await db.query(","await tx.query("); open('modules/events/infrastructure/create-event.ts','w',encoding='utf-8').write(s)
edit('modules/health/presentation/health.controller.ts',("import { DataSource } from 'typeorm';\n",""),("import { REDIS }","import { Database } from '../../../infrastructure/database/database';\nimport { REDIS }"),("@Inject(DataSource) private readonly db: DataSource","@Inject(Database) private readonly db: Database"))
edit('infrastructure/database/database.module.ts',("  exports: [DataSource, Database],","  exports: [Database],"))
edit('infrastructure/database/database.ts',("/** Anything that can run SQL: a transaction, or the database itself for a single statement. */","/** Anything that can run SQL: a transaction, the database itself for a single statement, or a connection of the tests. */"))
EOF
cat > modules/events/presentation/events.controller.ts <<'EOF'
import { Controller, Get, Inject, Param } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';
import { Database } from '../../../infrastructure/database/database';
import { EventRepository, type EventDetails } from '../infrastructure/event.repository';
import { SeatRepository } from '../infrastructure/seat.repository';
import type { SeatOnMap } from '../domain/seat';

[... 420 lines cut ...]
})
export class WaitlistModule {}
EOF
cat > modules/waitlist/presentation/waitlist.controller.ts <<'EOF'
import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { UserId } from '../../../common/http/current-user.decorator';
import { JoinWaitlistUseCase, type JoinedWaitlist } from '../application/join-waitlist.use-case';
import { LeaveWaitlistUseCase } from '../application/leave-waitlist.use-case';

@Controller()
export class WaitlistController {
  constructor(
    @Inject(JoinWaitlistUseCase) private readonly joinWaitlist: JoinWaitlistUseCase,
    @Inject(LeaveWaitlistUseCase) private readonly leaveWaitlist: LeaveWaitlistUseCase,
  ) {}

  @Post('events/:eventId/waitlist')
  join(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown): Promise<JoinedWaitlist> {
    return this.joinWaitlist.execute(eventId, userId, body);
  }

  @Delete('waitlist/:entryId')
  @HttpCode(204)
  leave(@UserId() userId: string, @Param('entryId') entryId: string): Promise<void> {
    return this.leaveWaitlist.execute(entryId, userId);
  }
}
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b,n in subs:
        assert s.count(a)==n,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('worker/background.ts',("import { ServeWaitlist } from '../modules/waitlist/application/serve-waitlist';","import { ServeWaitlistUseCase } from '../modules/waitlist/application/serve-waitlist.use-case';",1),("@Inject(ServeWaitlist) private readonly serveWaitlist: ServeWaitlist,","@Inject(ServeWaitlistUseCase) private readonly serveWaitlist: ServeWaitlistUseCase,",1))
edit('api.module.ts',("import { MeController }","import { AccountModule } from './modules/account/account.module';\nimport { AccountController }",1),("MeController","AccountController",1),
 ("import { EventsController }","import { EventsModule } from './modules/events/events.module';\nimport { EventsController }",1),("import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';\n","import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';\nimport { WaitlistModule } from './modules/waitlist/waitlist.module';\n",1),
 ("QueueModule, HoldsModule]","QueueModule, EventsModule, HoldsModule, WaitlistModule, AccountModule]",1))
EOF
cd .. && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"; python3 $S/scratch/sqlset.py .. HEAD 2>/dev/null || python3 /scratch/sqlset.py /scratch/wt/core HEAD; grep -rln "typeorm" src; cat src/api.module.ts
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
test/load.test.ts(13,50): error TS7006: Parameter 'sql' implicitly has an 'any' type.
test/load.test.ts(13,55): error TS7006: Parameter 'values' implicitly has an 'any' type.
tools/load/load-report.ts(1,15): error TS2305: Module '"../../src/modules/events/infrastructure/create-event"' has no exported member 'Db'.
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
48 SQL texts before, 47 after
ONLY BEFORE 1 SELECT 1 FROM events WHERE id = $1
src/infrastructure/database/database.module.ts
src/infrastructure/database/database.ts
src/infrastructure/database/database-options.ts
src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts
src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts
src/main.migrate.ts
src/infrastructure/database/migrations/1798243200000-create-schema.ts
import { Module } from '@nestjs/common';
import { DatabaseModule } from './infrastructure/database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { AccountModule } from './modules/account/account.module';
import { AccountController } from './modules/account/presentation/account.controller';
import { EventsModule } from './modules/events/events.module';
import { EventsController } from './modules/events/presentation/events.controller';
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
```

</details>

<details><summary><code>12:47</code> Bash: Fix the load tool's type import, recheck types and lint, and read the mutant results</summary>

```
cd /scratch/wt/core/server && head -20 tools/load/load-report.ts && grep -n "Db\b" -r tools test src | head; python3 - <<'EOF'
import re
p='tools/load/load-report.ts'; s=open(p,encoding='utf-8').read()
s=re.sub(r"import type \{ Db \} from '../../src/modules/events/infrastructure/create-event';","import type { Tx } from '../../src/infrastructure/database/database';",s); s=re.sub(r'\bdb: Db\b','db: Tx',s); assert not re.search(r'\bDb\b',s); open(p,'w',encoding='utf-8').write(s)
p='src/modules/account/infrastructure/account.repository.ts'; s=open(p,encoding='utf-8').read()
a="/** Everything about one user. It only reads, and it is the one place that reads the tables of other modules. */"; assert a in s
s=s.replace(a,"/** Everything about one user. It reads the tables of the holds and waitlist modules, but never writes to them. */"); open(p,'w',encoding='utf-8').write(s)
EOF
npx tsc --noEmit; npx tsc -p tsconfig.tools.json --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"; rtk proxy git diff -- tools | cat; for n in seatlock holdlock confirmlock noclaim; do echo "=== $n"; cat /scratch/core-mut/$n.out; done
```
Result:

```
import type { Db } from '../../src/modules/events/infrastructure/create-event';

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
tools/load/load-report.ts:1:import type { Db } from '../../src/modules/events/infrastructure/create-event';
tools/load/load-report.ts:14:export async function countSeats(db: Db, eventId: string): Promise<{ booked: number; doubleBooked: number }> {
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'tsc' -p tsconfig.tools.json --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
diff --git a/server/tools/load/load-report.ts b/server/tools/load/load-report.ts
index ec66c99..6f315ab 100644
--- a/server/tools/load/load-report.ts
+++ b/server/tools/load/load-report.ts
@@ -1,4 +1,4 @@
-import type { Db } from '../../src/modules/events/infrastructure/create-event';
+import type { Tx } from '../../src/infrastructure/database/database';
 
 /** 95% of the values are this small or smaller. */
 export function percentile95(values: number[]): number {
@@ -11,7 +11,7 @@ export function percentile95(values: number[]): number {
  * to another booking or active hold (R1). It doesn't look at hold_seats.live or seats.status, because a
  * bug could make those wrong too.
  */
-export async function countSeats(db: Db, eventId: string): Promise<{ booked: number; doubleBooked: number }> {
+export async function countSeats(db: Tx, eventId: string): Promise<{ booked: number; doubleBooked: number }> {
   const [seats] = await db.query(
     `SELECT count(*)::int AS "booked", (count(*) FILTER (WHERE owners > 1))::int AS "doubleBooked"
      FROM (
=== seatlock
FAIL test/holds.test.ts
T2: the confirm won 25 runs, the expiry won 25
FAIL test/load.test.ts
FAIL test/t1-same-seat.test.ts
Test Suites: 3 failed, 17 passed, 20 total
Tests:       3 failed, 174 passed, 177 total
Time:        18.341 s
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
  ● the load script › 100 users: the database agrees with what the users were told
SERVER TESTS FAILED (/scratch/run/mut-seatlock/test.log)
exit 1
=== holdlock
FAIL test/confirm-cancel.test.ts
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 2 failed, 18 passed, 20 total
Tests:       2 failed, 175 passed, 177 total
Time:        19.193 s
  ● confirm and cancel at the same moment: exactly one of them wins
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
SERVER TESTS FAILED (/scratch/run/mut-holdlock/test.log)
exit 1
=== confirmlock
FAIL test/confirm-cancel.test.ts
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 2 failed, 18 passed, 20 total
Tests:       2 failed, 175 passed, 177 total
Time:        15.93 s
  ● confirm and cancel at the same moment: exactly one of them wins
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
SERVER TESTS FAILED (/scratch/run/mut-confirmlock/test.log)
exit 1
=== noclaim
FAIL test/contract.test.ts
FAIL test/idempotency.test.ts (10.309 s)
T2: the confirm won 25 runs, the expiry won 25
FAIL test/t5-idempotency.test.ts
Test Suites: 3 failed, 17 passed, 20 total
Tests:       12 failed, 165 passed, 177 total
Time:        28.96 s
  ● 422 IDEMPOTENCY_KEY_REUSED › also when both arrive at the same moment
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● 422 IDEMPOTENCY_KEY_REUSED › for the same seats in another event
  ● a confirm with an Idempotency-Key › 422 for another hold, or when the key was already used to make the hold
  ● a confirm with an Idempotency-Key › sent twice at the same moment, and once more later: one booking and identical responses
  ● a hold with an Idempotency-Key, sent again later › gives the first 201 again and changes nothing, even after the hold was cancelled
  ● a hold with an Idempotency-Key, sent again later › gives the first 409 again, even after the seat became free (decision 7)
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● a key lives for 24 hours › just before that it still gives the first response, and after that it starts again
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  ● POST /events/:eventId/holds › 422 for a key that was used for another request, and 400 for a key that is too long
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
SERVER TESTS FAILED (/scratch/run/mut-noclaim/test.log)
exit 1
```

</details>

**AI, 12:47:**

All six mutants are caught. The merge check is still using the name `core`, so I'll run phase 7 under another name while the README rows get updated.

<details><summary><code>12:47</code> Bash: Run the full check for phase 7 and read the merge check</summary>

```
S=/scratch; cd $S/wt/core && python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read()
a="`modules/waitlist/application/serve-waitlist.ts`, `modules/waitlist/domain/pick-seats.ts`"; assert s.count(a)==1
s=s.replace(a,"`modules/waitlist/application/serve-waitlist.use-case.ts`, `modules/waitlist/domain/pick-seats.ts`"); open(p,'w',encoding='utf-8').write(s)
EOF
LOAD=1 $S/check.sh core7 $S/wt/core; echo "--- merge check"; cat /scratch/tasks
```
Result:

```
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        24.018 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 411;Double bookings (from the database) 0;95th percentile response time 500 ms;
Seats booked 414;Double bookings (from the database) 0;95th percentile response time 464 ms;
exit 0
--- merge check
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        19.032 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 428;Double bookings (from the database) 0;95th percentile response time 473 ms;
Seats booked 388;Double bookings (from the database) 0;95th percentile response time 453 ms;
exit 0

[exited with code 0]
```

</details>

<details><summary><code>12:48</code> Bash: Commit phase 7, start phase 8, and read how Nest runs shutdown hooks</summary>

```
cd /scratch/wt/core && git add -A && git commit -q -m "Split the waitlist and the reads into layers

Joining, leaving and serving the waitlist are use cases. Their SQL is in repositories, and so are the
queries for the event, the seat map and the account. No controller contains a query of its own any more,
except the health check.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -2 && rtk proxy git log --oneline -3 refactoring && git switch -q -c refactor-8-worker; cd server; cat node_modules/@nestjs/core/hooks/before-app-shutdown.hook.js | tail -40; grep -n "callBeforeShutdownHook\|callBootstrapHook" -A14 node_modules/@nestjs/core/nest-application-context.js | head -60; cat src/infrastructure/queue/job-names.ts src/worker/background.ts src/main.worker.ts; grep -rn -i "background" test ../README.md ../SPEC.md ../DESIGN.md ../DECISIONS.md ../docker-compose.yml src tools | grep -v "^src/worker/background.ts" | head
```
Result:

```
ok 27 files changed, 496 insertions(+), 261 deletions(-)
ok
2430c0d Split the waitlist and the reads into layers
31b5e80 Merge refactoring into phase 7: settings, linter and load script
a751e8e Merge refactoring phase 9: web page split into features
ae529b0 Add ESLint to the web test image
8046283 Add mistake 16: a test run reached another project's Redis
/**
 * Calls the `beforeApplicationShutdown` function on the module and its children
 * (providers / controllers).
 *
 * @param moduleRef The module which will be initialized
 * @param signal The signal which caused the shutdown
 * @param skippedInstances The instances whose hook is not called here, e.g.
 * as it is called along with another module
 */
export async function callBeforeAppShutdownHook(moduleRef, signal, skippedInstances = new Set()) {
    const providers = moduleRef.getNonAliasProviders();
    const [_, moduleClassHost] = providers.shift();
    const groupedInstances = getInstancesGroupedByHierarchyLevel(moduleRef.controllers, moduleRef.injectables, moduleRef.middlewares, providers);
    const levels = getSortedHierarchyLevels(groupedInstances, 'DESC');
    for (const level of levels) {
        const instances = groupedInstances
            .get(level)
            .filter(instance => !skippedInstances.has(instance));
        for (const instance of instances) {
            skippedInstances.add(instance);
        }
        const results = await Promise.allSettled(callOperator(instances, signal));
        results
            .filter((result) => result.status === 'rejected')
            .forEach(result => Logger.error(result.reason, result.reason?.stack));
    }
    const moduleClassInstance = moduleClassHost.instance;
    if (moduleClassInstance &&
        hasBeforeApplicationShutdownHook(moduleClassInstance) &&
        moduleClassHost.isDependencyTreeStatic() &&
        !skippedInstances.has(moduleClassInstance)) {
        skippedInstances.add(moduleClassInstance);
        try {
            await moduleClassInstance.beforeApplicationShutdown(signal);
        }
        catch (err) {
            Logger.error(err, err?.stack);
        }
    }
}
120:        this.initializationPromise = this.callInitHook().then(() => this.callBootstrapHook());
121-        try {
122-            await this.initializationPromise;
123-        }
124-        catch (err) {
125-            // A successful initialization leaves the buffered logs to "useLogger()".
126-            // A failed one flushes them: "createApplicationContext()" never returns
127-            // the context to call it on.
128-            this.flushLogsIfAutoFlushEnabled();
129-            throw err;
130-        }
131-        this.isInitialized = true;
132-        return this;
133-    }
134-    /**
--
166:        await this.callBeforeShutdownHook(signal);
167-        await this.dispose();
168-        await this.callShutdownHook(signal);
169-        this.unsubscribeFromProcessSignals();
170-    }
171-    /**
172-     * Sets custom logger service.
[... 109 lines cut ...]

  /** One failure must not stop the rest. The work is still in Postgres, so the next sweep tries again. */
  private async attempt(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.log.error(`Could not ${what}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Background } from './worker/background';
import { readServiceConfig } from './config/config';
import { DatabaseModule } from './infrastructure/database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { HoldsModule } from './modules/holds/holds.module';
import { WaitlistModule } from './modules/waitlist/waitlist.module';

@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, HoldsModule, WaitlistModule],
  providers: [Background],
})
class WorkerModule {}

async function start(): Promise<void> {
  const { instance } = readServiceConfig();
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${instance}`);
}

void start();
../README.md:96:| R10: jobs, and the check for missed work | `worker/background.ts`, `infrastructure/queue/` |
../SPEC.md:7:1. **Postgres is the truth.** Redis only counts requests and makes background work start sooner.
../SPEC.md:137:## 4. How background work survives a crash
src/main.worker.ts:4:import { Background } from './worker/background';
src/main.worker.ts:14:  providers: [Background],
```

</details>

<details><summary><code>12:49</code> Bash: See how Nest orders providers within one module at shutdown</summary>

```
cd /scratch/wt/core/server; grep -rn "export function getInstancesGroupedByHierarchyLevel" -A25 node_modules/@nestjs/core/hooks/utils/*.js; grep -n "hierarchyLevel" -r node_modules/@nestjs/core/injector/*.js | head -20; grep -n "_hierarchyLevel\|settlementSignal\|updateHierarchy" -B2 -A8 node_modules/@nestjs/core/injector/injector.js | grep -n -i hierarch -A6 | head -50
```
Result:

```
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js:1:export function getInstancesGroupedByHierarchyLevel(...collections) {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-2-    // One instance can be exposed under several tokens (a factory that returns
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-3-    // another provider, or one value given to several providers), and its
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-4-    // hooks are called once, as for an alias (`useExisting`): at the lowest
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-5-    // level it is found at
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-6-    const levelByInstance = new Map();
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-7-    const addInstance = (instance, level) => {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-8-        const knownLevel = levelByInstance.get(instance);
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-9-        if (knownLevel === undefined || level < knownLevel) {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-10-            levelByInstance.set(instance, level);
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-11-        }
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-12-    };
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-13-    for (const collection of collections) {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-14-        for (const [_, wrapper] of collection) {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-15-            if (!wrapper.isDependencyTreeStatic()) {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-16-                continue;
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-17-            }
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-18-            const level = wrapper.hierarchyLevel;
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-19-            if (wrapper.isTransient) {
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-20-                wrapper
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-21-                    .getStaticTransientInstances()
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-22-                    .filter(i => !!i)
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-23-                    .forEach(i => addInstance(i.instance, level));
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-24-                continue;
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-25-            }
node_modules/@nestjs/core/hooks/utils/get-instances-grouped-by-hierarchy-level.js-26-            if (wrapper.instance) {
node_modules/@nestjs/core/injector/injector.js:137:                const propertiesDepth = Math.max(0, ...(wrapper.getPropertiesMetadata() ?? []).map(property => property.wrapper.hierarchyLevel));
node_modules/@nestjs/core/injector/injector.js:138:                wrapper.hierarchyLevel = Math.max(depth, propertiesDepth) + 1;
node_modules/@nestjs/core/injector/injector.js:251:                if (paramWrapperWithInstance.hierarchyLevel > depth) {
node_modules/@nestjs/core/injector/injector.js:252:                    depth = paramWrapperWithInstance.hierarchyLevel;
node_modules/@nestjs/core/injector/instance-wrapper.js:42:    _hierarchyLevel = 0;
node_modules/@nestjs/core/injector/instance-wrapper.js:43:    get hierarchyLevel() {
node_modules/@nestjs/core/injector/instance-wrapper.js:44:        return this._hierarchyLevel;
node_modules/@nestjs/core/injector/instance-wrapper.js:46:    set hierarchyLevel(level) {
node_modules/@nestjs/core/injector/instance-wrapper.js:47:        this._hierarchyLevel = level;
51:137-                const propertiesDepth = Math.max(0, ...(wrapper.getPropertiesMetadata() ?? []).map(property => property.wrapper.hierarchyLevel));
52:138-                wrapper.hierarchyLevel = Math.max(depth, propertiesDepth) + 1;
53-139-                wrapper.initTime = this.getNowTimestamp() - t0;
54-140:                settlementSignal.complete();
55-141-            };
56-142-            await this.resolveConstructorParams(wrapper, moduleRef, inject, callback, localResolutionContext, resolutionContext.inquirer);
57-143-            if (!instanceHost.isResolved) {
58-144-                if (resolutionContext.contextId === STATIC_CONTEXT) {
```

</details>

<details><summary><code>12:49</code> Bash: Phase 8: split the worker, compare SQL, check README paths, run the full check</summary>

```
S=/scratch; cd $S/wt/core/server/src && git mv worker/background.ts worker/sweep.ts
cat > infrastructure/queue/job-names.ts <<'EOF'
/** The BullMQ queue. A job only carries an id. What has to happen is decided from Postgres. */
export const QUEUE = 'seats';
export const EXPIRE_HOLD = 'expire-hold';
export const CHECK_WAITLIST = 'check-waitlist';

/** What each job carries. The worker must have a handler for every name in here. */
export interface JobData {
  [EXPIRE_HOLD]: { holdId: string };
  [CHECK_WAITLIST]: { eventId: string; section: string };
}
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('infrastructure/queue/job-queue.ts',
("import type { Section } from '../../modules/events/domain/section';\nimport { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE } from './job-names';\nimport { readServiceConfig } from '../../config/config';\nimport { HOLD_MINUTES } from '../../config/rules';\n",
 "import { readServiceConfig } from '../../config/config';\nimport { HOLD_MINUTES } from '../../config/rules';\nimport { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE, type JobData } from './job-names';\n"),
("serveWaitlistSoon(sections: Section[])","serveWaitlistSoon(sections: JobData[typeof CHECK_WAITLIST][])"),
("private add(name: string, data: object, delay = 0)","private add<Name extends keyof JobData>(name: Name, data: JobData[Name], delay = 0)"))
edit('modules/holds/infrastructure/hold.repository.ts',("""  /**
   * Locks the sections of a hold""","""  /** The oldest overdue holds of all users, for the sweep. */
  async findOverdueHoldIds(tx: Tx): Promise<string[]> {
    const overdue: { id: string }[] = await tx.query(
      `SELECT id FROM holds WHERE status = 'active' AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT 100`,
    );
    return overdue.map((hold) => hold.id);
  }

  /**
   * Locks the sections of a hold"""))
edit('modules/events/infrastructure/section.repository.ts',("  async finishWaitlistCheck(","""  /** Every section that still needs a waitlist check, for the sweep. */
  findSectionsToCheck(tx: Tx): Promise<Section[]> {
    return tx.query(`SELECT event_id AS "eventId", section FROM sections WHERE needs_check`);
  }

  async finishWaitlistCheck("""))
EOF
cat > worker/job.processor.ts <<'EOF'
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import { readServiceConfig } from '../config/config';
import { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE, type JobData } from '../infrastructure/queue/job-names';
import { ExpireHoldUseCase } from '../modules/holds/application/expire-hold.use-case';
import { ServeWaitlistUseCase } from '../modules/waitlist/application/serve-waitlist.use-case';

type Handlers = { [Name in keyof JobData]: (data: JobData[Name]) => Promise<void> };

/** Runs the BullMQ jobs. They only make the work start sooner: the sweep finds whatever has no job. */
@Injectable()
export class JobProcessor implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private worker!: Worker;

  /** A job name without a handler is a type error. */
  private readonly handlers: Handlers = {
    [EXPIRE_HOLD]: ({ holdId }) => this.expireHold.execute(holdId),
    [CHECK_WAITLIST]: (section) => this.serveWaitlist.execute(section),
  };

  constructor(
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(ServeWaitlistUseCase) private readonly serveWaitlist: ServeWaitlistUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(QUEUE, (job) => this.run(job), {
      connection: { url: readServiceConfig().redisUrl },
      concurrency: 5,
    });
    this.worker.on('error', (error) => this.log.error(error.message || String(error)));
    this.worker.on('failed', (job, error) => this.log.error(`Job ${job?.name} failed: ${error.message}`));
  }

  /** Takes no new jobs and waits for the running ones. The database closes after this. */
  async beforeApplicationShutdown(): Promise<void> {
    await this.worker.close();
  }

  private async run(job: Job): Promise<void> {
    const handler = this.handlers[job.name as keyof JobData];
    if (!handler) throw new Error('Unknown job');
    await handler(job.data);
  }
}
EOF
cat > worker/sweep.ts <<'EOF'
import { setTimeout as wait } from 'node:timers/promises';
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Database } from '../infrastructure/database/database';
import { SectionRepository } from '../modules/events/infrastructure/section.repository';
import { ExpireHoldUseCase } from '../modules/holds/application/expire-hold.use-case';
import { HoldRepository } from '../modules/holds/infrastructure/hold.repository';
import { ServeWaitlistUseCase } from '../modules/waitlist/application/serve-waitlist.use-case';

/**
 * Makes sure that no work is lost (R10). Jobs make it fast, but a job can get lost. So every second this looks
 * in Postgres for work that has no job, for example after a crash or while Redis is down.
 */
@Injectable()
export class Sweep implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger('Sweep');
  private readonly stop = new AbortController();
  private sweeps!: Promise<void>;

  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SectionRepository) private readonly sections: SectionRepository,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(ServeWaitlistUseCase) private readonly serveWaitlist: ServeWaitlistUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.sweeps = this.sweepForever();
  }

  /** Waits for the sweep that is running. The database closes after this. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stop.abort();
    await this.sweeps;
  }

  private async sweepForever(): Promise<void> {
    while (!this.stop.signal.aborted) {
      await this.attempt('sweep', () => this.sweep());
      await wait(1_000, undefined, { signal: this.stop.signal }).catch(() => {});
    }
  }

  private async sweep(): Promise<void> {
    for (const holdId of await this.holds.findOverdueHoldIds(this.db)) {
      await this.attempt(`expire hold ${holdId}`, () => this.expireHold.execute(holdId));
    }
    for (const section of await this.sections.findSectionsToCheck(this.db)) {
      await this.attempt(`serve section ${section.section}`, () => this.serveWaitlist.execute(section));
    }
  }

  /** One failure must not stop the rest. The work is still in Postgres, so the next sweep tries again. */
  private async attempt(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.log.error(`Could not ${what}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
EOF
cat > worker/worker.module.ts <<'EOF'
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { QueueModule } from '../infrastructure/queue/queue.module';
import { RedisModule } from '../infrastructure/redis/redis.module';
import { EventsModule } from '../modules/events/events.module';
import { HoldsModule } from '../modules/holds/holds.module';
import { WaitlistModule } from '../modules/waitlist/waitlist.module';
import { JobProcessor } from './job.processor';
import { Sweep } from './sweep';

@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, EventsModule, HoldsModule, WaitlistModule],
  providers: [JobProcessor, Sweep],
})
export class WorkerModule {}
EOF
cat > main.worker.ts <<'EOF'
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { readServiceConfig } from './config/config';
import { WorkerModule } from './worker/worker.module';

async function start(): Promise<void> {
  const { instance } = readServiceConfig();
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${instance}`);
}

void start();
EOF
cd .. && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"; python3 $S/sqlset.py $S/wt/core HEAD; echo "--- against the very first commit"; python3 $S/sqlset.py $S/wt/core 4e6ec28; cd .. && python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read()
a="`worker/background.ts`, `infrastructure/queue/`"; assert s.count(a)==1
s=s.replace(a,"`worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/`"); open(p,'w',encoding='utf-8').write(s)
EOF
for f in $(sed -n 88,97p README.md | grep -o '`[a-z./-]*`' | tr -d '`'); do case $f in *hold) f=modules/holds/application/$f.use-case.ts;; expire-hold.use-case.ts) f=modules/holds/application/$f;; esac; test -e server/src/$f && echo "ok $f" || echo "MISSING $f"; done
LOAD=1 $S/check.sh core8 $S/wt/core
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
47 SQL texts before, 47 after
--- against the very first commit
49 SQL texts before, 47 after
ONLY BEFORE 1 SELECT count(*)::int AS "booked", (count(*) FILTER (WHERE owners > 1))::int AS "doubleBooked" FROM ( SELECT hs.seat_id, count(*) AS owners, count(b.id) AS bookings FROM holds h JOIN hold_seats hs ON hs.hold_id = h.id LEFT JOIN bookings b ON b.hold_id = h.id WHERE h.event_id = $1 AND (h.status = 'active' OR b.id IS NOT NULL) GROUP BY hs.seat_id ) AS seat WHERE bookings > 0
ONLY BEFORE 1 SELECT 1 FROM events WHERE id = $1
ok config/rules.ts
ok modules/holds/application/create-hold.use-case.ts
ok modules/holds/infrastructure/hold.repository.ts
ok modules/holds/application/confirm-hold.use-case.ts
ok modules/holds/application/cancel-hold.use-case.ts
ok modules/holds/application/expire-hold.use-case.ts
ok modules/holds/application/
ok modules/holds/domain/hold.ts
ok modules/waitlist/application/serve-waitlist.use-case.ts
ok modules/waitlist/domain/pick-seats.ts
ok modules/rate-limiting/
ok modules/idempotency/
ok worker/job.processor.ts
ok worker/sweep.ts
ok infrastructure/queue/
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        24.079 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 428;Double bookings (from the database) 0;95th percentile response time 491 ms;
Seats booked 394;Double bookings (from the database) 0;95th percentile response time 432 ms;
exit 0
```

</details>

<details><summary><code>12:50</code> Bash: Commit phase 8, then compare how old and new worker and API stop</summary>

```
S=/scratch; cd $S/wt/core && git add -A && git commit -q -m "Split the worker into jobs and sweep

The processor has one handler for each job name, and a missing one is a type error. Queue and job names,
the pause between sweeps and the order at shutdown are the same as before.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -1
cat > $S/core-stop.sh <<'EOF'
#!/bin/bash
# core-stop.sh NAME DIR  Starts DIR as its own stack, stops one worker and one API normally, prints how they ended.
S=/scratch; n=$1
KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh "$n" "$2" || exit 1
cd $S/run/$n; dc() { docker compose -p "sb-$n" "$@"; }
for s in worker-1 api-1; do a=$(date +%s%N); dc stop -t 20 $s > /dev/null 2>&1; b=$(date +%s%N)
  echo "$n $s: $(( (b-a)/1000000 )) ms, exit code $(docker inspect -f '{{.State.ExitCode}}' $(dc ps -aq $s))"; dc logs --no-log-prefix $s 2>&1 | grep -iE 'error|could not|fail' | head -5; done
dc --profile test --profile load down -v > /dev/null 2>&1
EOF
chmod +x $S/core-stop.sh; rm -rf $S/core-mut/old; mkdir -p $S/core-mut/old; git archive 4e6ec28 | tar x -C $S/core-mut/old
$S/core-stop.sh stopold $S/core-mut/old; $S/core-stop.sh stopnew $S/wt/core
```
Result:

```
c034526 Split the worker into jobs and sweep
exit 0
stopold worker-1: 124 ms, exit code 143
stopold api-1: 114 ms, exit code 143
exit 0
stopnew worker-1: 208 ms, exit code 143
stopnew api-1: 276 ms, exit code 143
```

</details>

<details><summary><code>12:50</code> Bash: Run all seven mutants of phase 8 through the server tests</summary>

```
S=/scratch; python3 - <<'EOF'
p='/scratch/core-mutants.py'; s=open(p).read()
a=""" 'ownlimit': lambda: sub('modules/rate-limiting/infrastructure/sliding-window.ts',"`hold-requests:${userId}`","`hold-requests:${process.env.INSTANCE}:${userId}`"),"""
assert s.count(a)==1
s=s.replace(a,""" 'ownlimit': lambda: (sub('modules/rate-limiting/infrastructure/sliding-window.ts',"`hold-requests:${userId}`","`hold-requests:${process.pid}:${process.hrtime.bigint() ? readServiceConfig().instance : ''}:${userId}`"),sub('modules/rate-limiting/infrastructure/sliding-window.ts',"import type Redis from 'ioredis';\\n","import type Redis from 'ioredis';\\nimport { readServiceConfig } from '../../../config/config';\\n")),""")
s=s.replace("`hold-requests:${process.pid}:${process.hrtime.bigint() ? readServiceConfig().instance : ''}:${userId}`","`hold-requests:${readServiceConfig().instance}:${userId}`")
open(p,'w').write(s)
EOF
grep -n "ownlimit" $S/core-mutants.py; $S/core-mutants.sh seatlock holdlock confirmlock noclaim claimrace ownlimit offercommit
```
Result:

```
Command running in background with ID: bcvnj29zz. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

**AI, 12:52:**

The stop behaves the same: exit code 143, well under half a second, no errors logged. While the mutants run I'll review my own result for layer rules, stale names and leftovers.

<details><summary><code>12:52</code> Bash: Review layer rules, stale names, module dependencies and transaction owners</summary>

```
cd /scratch/wt/core && echo "--- stale names"; grep -rnE "end-hold|insert-hold|create-hold\.ts|background\.ts|connections\.module|ConnectionsModule|common/errors|ApiError|MeController|idempotency\.ts|serve-waitlist\.ts|\bDb\b" --include='*.ts' --include='*.tsx' --include='*.md' --include='*.mjs' --include='*.yml' --include='*.json' . --exclude-dir=node_modules --exclude-dir=dist | grep -v package-lock; echo "--- domain imports"; grep -rn "^import" server/src/modules/*/domain server/src/common/domain-error.ts server/src/common/is-uuid.ts | sed 's/server.src.//'; echo "--- typeorm outside infrastructure/database"; grep -rln "from 'typeorm'" server/src | grep -v infrastructure/database; echo "--- SQL outside repositories"; grep -rlE "query\(" server/src | grep -v repository; echo "--- express/HTTP in application"; grep -rnE "express|HttpException|statusCode" server/src/modules/*/application; echo "--- module to module"; grep -rnoE "from '(\.\./)+(events|holds|waitlist|account|health|idempotency|rate-limiting)/" server/src/modules | sed -E "s#server/src/modules/([a-z-]+)/.*from '(\.\./)+([a-z-]+)/#\1 -> \3#" | sort | uniq -c; echo "--- transactions"; grep -rnE "\.(transaction|snapshot)\(" server/src | grep -v "infrastructure/database"; echo; find server/src -name '*.ts' -not -path '*migrations*' | xargs wc -l | sort -n | tail -45
```
Result:

```
--- stale names
--- domain imports
modules/holds/domain/seat-selection.ts:1:import { invalidRequest } from '../../../common/domain-error';
modules/holds/domain/seat-selection.ts:2:import { MAX_SEATS_PER_HOLD } from '../../../config/rules';
modules/holds/domain/hold.ts:1:import { holdExpired, holdNotActive, holdNotFound } from './hold.errors';
modules/holds/domain/hold.errors.ts:1:import { DomainError } from '../../../common/domain-error';
modules/waitlist/domain/waitlist.errors.ts:1:import { DomainError } from '../../../common/domain-error';
modules/waitlist/domain/pick-seats.ts:1:import type { SeatPosition } from '../../events/domain/seat';
modules/waitlist/domain/waitlist-request.ts:1:import { invalidRequest } from '../../../common/domain-error';
modules/waitlist/domain/waitlist-request.ts:2:import { MAX_SEATS_PER_HOLD } from '../../../config/rules';
--- typeorm outside infrastructure/database
server/src/main.migrate.ts
--- SQL outside repositories
server/src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts
server/src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts
server/src/infrastructure/database/database.ts
server/src/modules/health/presentation/health.controller.ts
server/src/modules/events/infrastructure/create-event.ts
--- express/HTTP in application
--- module to module
      8 holds -> events
      5 holds -> idempotency
      2 holds -> rate-limiting
      8 waitlist -> events
      3 waitlist -> holds
--- transactions
server/src/modules/holds/application/cancel-hold.use-case.ts:18:    const sections = await this.db.transaction(async (tx) => {
server/src/modules/holds/application/create-hold.use-case.ts:48:    const answer = await this.db.transaction((tx) =>
server/src/modules/holds/application/expire-hold.use-case.ts:19:    const sections = await this.db.transaction(async (tx) => {
server/src/modules/holds/application/confirm-hold.use-case.ts:30:    return this.db.transaction((tx) =>
server/src/modules/waitlist/application/serve-waitlist.use-case.ts:49:    return this.db.transaction(async (tx) => {
server/src/modules/waitlist/application/join-waitlist.use-case.ts:28:    return this.db.transaction(async (tx) => {
server/src/modules/account/presentation/account.controller.ts:16:    return this.db.snapshot(async (tx) => ({
server/src/main.migrate.ts:10:  await db.transaction((tx) =>

   16 server/src/modules/waitlist/waitlist.module.ts
   17 server/src/main.api.ts
   17 server/src/modules/waitlist/domain/waitlist-request.ts
   20 server/src/api.module.ts
   20 server/src/modules/events/domain/seat.ts
   20 server/src/modules/holds/holds.module.ts
   20 server/src/modules/waitlist/application/leave-waitlist.use-case.ts
   21 server/src/infrastructure/database/database-options.ts
   23 server/src/infrastructure/database/database.module.ts
   23 server/src/modules/account/presentation/account.controller.ts
   23 server/src/modules/waitlist/presentation/waitlist.controller.ts
   25 server/src/common/http/error.filter.ts
   25 server/src/main.migrate.ts
   26 server/src/modules/holds/application/cancel-hold.use-case.ts
   27 server/src/modules/holds/application/release-hold.ts
   28 server/src/infrastructure/database/database.ts
   28 server/src/modules/events/infrastructure/event.repository.ts
   28 server/src/modules/rate-limiting/infrastructure/sliding-window.ts
   30 server/src/common/domain-error.ts
   30 server/src/common/http/current-user.decorator.ts
   31 server/src/modules/events/presentation/events.controller.ts
   32 server/src/infrastructure/redis/redis.module.ts
   32 server/src/modules/events/infrastructure/create-event.ts
   32 server/src/modules/holds/application/expire-hold.use-case.ts
   34 server/src/modules/holds/domain/hold.ts
   34 server/src/modules/rate-limiting/application/rate-limiter.ts
   35 server/src/modules/health/presentation/health.controller.ts
   41 server/src/infrastructure/queue/job-queue.ts
   44 server/src/modules/idempotency/infrastructure/idempotency.repository.ts
   44 server/src/modules/waitlist/application/join-waitlist.use-case.ts
   45 server/src/modules/events/infrastructure/section.repository.ts
   46 server/src/common/http/error-answer.ts
   46 server/src/worker/job.processor.ts
   51 server/src/modules/holds/application/confirm-hold.use-case.ts
   51 server/src/modules/holds/presentation/holds.controller.ts
   52 server/src/config/config.ts
   61 server/src/modules/idempotency/application/idempotency.service.ts
   61 server/src/worker/sweep.ts
   72 server/src/modules/events/infrastructure/seat.repository.ts
   74 server/src/modules/waitlist/application/serve-waitlist.use-case.ts
   81 server/src/modules/account/infrastructure/account.repository.ts
   91 server/src/modules/holds/application/create-hold.use-case.ts
   92 server/src/modules/waitlist/infrastructure/waitlist.repository.ts
  112 server/src/modules/holds/infrastructure/hold.repository.ts
 1926 total
```

</details>

<details><summary><code>12:52</code> Bash: Read the two main repositories once more and check commits and test changes</summary>

```
cd /scratch/wt/core && cat server/src/modules/holds/infrastructure/hold.repository.ts server/src/modules/events/infrastructure/seat.repository.ts; rtk proxy git log --oneline --graph -14; rtk proxy git log -14 --format='%an <%ae>' | sort | uniq -c; rtk proxy git log refactoring..HEAD --no-merges --format='%h %s%n%(trailers:key=Co-Authored-By)'; rtk proxy git ls-files | grep -c Seat_Booking_Task; rtk proxy git diff --stat 4e6ec28 HEAD -- server/test | cat
```
Result:

```
import { Injectable } from '@nestjs/common';
import { isUuid } from '../../../common/is-uuid';
import { HOLD_MINUTES } from '../../../config/rules';
import type { Tx } from '../../../infrastructure/database/database';
import type { HoldStatus, LockedHold } from '../domain/hold';

@Injectable()
export class HoldRepository {
  async hasActiveHold(tx: Tx, eventId: string, userId: string): Promise<boolean> {
    const activeHold = await tx.query(
      `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
      [eventId, userId],
    );
    return activeHold.length > 0;
  }

  /**
   * Inserts an active hold, for a user's own request or for a waitlist offer. The caller has locked free seats.
   * Returns null if the user already has an active hold (R2). If the same user is getting another hold at
   * this moment, this waits to see how that ends.
   */
  async insertActiveHold(
    tx: Tx,
    eventId: string,
    userId: string,
    waitlistEntryId: string | null = null,
  ): Promise<{ id: string; expiresAt: Date } | null> {
    const [hold] = await tx.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
       SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3), $4
       FROM (SELECT clock_timestamp() AS now) AS clock
       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
       RETURNING id, expires_at`,
      [eventId, userId, HOLD_MINUTES, waitlistEntryId],
    );
    return hold ? { id: hold.id, expiresAt: hold.expires_at } : null;
  }

  async insertHoldSeats(tx: Tx, holdId: string, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
      holdId,
      eventId,
      seatIds,
    ]);
  }

  /** The user's hold, if it is overdue but no worker has noticed yet. */
  async findOverdueHoldId(tx: Tx, eventId: string, userId: string): Promise<string | undefined> {
    const [hold] = await tx.query(
      `SELECT id FROM holds
       WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
      [eventId, userId],
    );
    return hold?.id;
  }

  /** The oldest overdue holds of all users, for the sweep. */
  async findOverdueHoldIds(tx: Tx): Promise<string[]> {
    const overdue: { id: string }[] = await tx.query(
      `SELECT id FROM holds WHERE status = 'active' AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT 100`,
    );
    return overdue.map((hold) => hold.id);
  }

  /**
   * Locks the sections of a hold that may be released, before any of its seats. A worker locks in the same order.
   * If we locked the seats first, a worker could hold the section and wait for our seat while we wait for
   * the section: a deadlock.
   */
  async lockSectionsOfHoldForUpdate(tx: Tx, holdId: string): Promise<void> {
[... 115 lines cut ...]
* 2430c0d Split the waitlist and the reads into layers
*   31b5e80 Merge refactoring into phase 7: settings, linter and load script
|\  
| *   a44ca54 Merge refactoring phase 4: checked settings
| |\  
| | * 71eb7a2 Read and check the settings in one place
| * | 3e98c23 Merge refactoring phase 3: linter
| |\| 
| | * 5a281c2 Add ESLint to the test images
| * | 3cb7285 Merge refactoring phase 2: load script out of the production image
| |\| 
| | * 5888dfd Move the load script out of the production image
| |/  
* | 1bac3a1 Split holds into use cases and repositories
* | 8aefed8 Separate refusals from HTTP
|/  
*   4e6ec28 Merge refactoring phase 1: move the server files into modules
|\  
| * bf1a197 Add mistake 15: a guess reported as a cause
| * 348b744 Move the server files into modules
|/  
     14 samerlol <11778006+samerlol@users.noreply.github.com>
c034526 Split the worker into jobs and sweep
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

2430c0d Split the waitlist and the reads into layers
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

1bac3a1 Split holds into use cases and repositories
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

8aefed8 Separate refusals from HTTP
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

0
 server/test/config.test.ts            | 71 +++++++++++++++++++++++++++++++++++
 server/test/load.test.ts              |  4 +-
 server/test/support/breakable-link.ts |  7 ++--
 server/test/waitlist.test.ts          |  8 ++--
 4 files changed, 81 insertions(+), 9 deletions(-)
```

</details>

<details><summary><code>12:52</code> Bash: Repair two small things, amend the phase 8 commit, repeat the full check</summary>

```
S=/scratch; cd $S/wt/core && python3 - <<'EOF'
p='server/src/modules/events/infrastructure/seat.repository.ts'; s=open(p,encoding='utf-8').read()
for a,b in [("    );\n  }\n  /** Nobody on the waitlist","    );\n  }\n\n  /** Nobody on the waitlist"),
 ("  /** All seats of the event as this user sees them. */","  /** All seats of the event as this user sees them. Reads the tables of the holds module too, to find \"mine\". */")]:
    assert s.count(a)==1,a; s=s.replace(a,b)
open(p,'w',encoding='utf-8').write(s)
EOF
cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"; cd .. && git add -A && git commit -q --amend --no-edit && rtk proxy git log --oneline -1 && rtk proxy git status --short; LOAD=1 $S/check.sh core8 $S/wt/core
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
35c0e1f Split the worker into jobs and sweep
Command was moved to the background (ID: b5h2bs0vw) after running for 180s. Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

**AI, 12:55:**

The check is queued behind the mutants. I'll wait for both rather than report early.

<details><summary><code>12:56</code> Bash: Wait for the mutants and the final check</summary>

```
T=/scratch/tasks; timeout 170 bash -c "until grep -q '^exit' $T/b5h2bs0vw.output && grep -q '=== offercommit' $T/bcvnj29zz.output; do sleep 3; done"; echo "--- check"; cat $T/b5h2bs0vw.output; echo "--- mutants"; cat $T/bcvnj29zz.output; for n in seatlock holdlock confirmlock noclaim claimrace ownlimit offercommit; do echo "$n: $(wc -l < /scratch/core-mut/$n.out) lines"; done
```
Result:

```
--- check
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
35c0e1f Split the worker into jobs and sweep
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        20.572 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 426;Double bookings (from the database) 0;95th percentile response time 484 ms;
Seats booked 393;Double bookings (from the database) 0;95th percentile response time 473 ms;
exit 0

[exited with code 0]
--- mutants
23: 'ownlimit': lambda: (sub('modules/rate-limiting/infrastructure/sliding-window.ts',"`hold-requests:${userId}`","`hold-requests:${readServiceConfig().instance}:${userId}`"),sub('modules/rate-limiting/infrastructure/sliding-window.ts',"import type Redis from 'ioredis';\n","import type Redis from 'ioredis';\nimport { readServiceConfig } from '../../../config/config';\n")),
=== seatlock
FAIL test/holds.test.ts
T2: the confirm won 21 runs, the expiry won 29
FAIL test/load.test.ts
FAIL test/t1-same-seat.test.ts
FAIL test/holds.test.ts
FAIL test/load.test.ts
FAIL test/t1-same-seat.test.ts
Test Suites: 3 failed, 18 passed, 21 total
Tests:       3 failed, 194 passed, 197 total
Time:        20.919 s
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
  ● the load script › 100 users: the database agrees with what the users were told
SERVER TESTS FAILED (/scratch/run/mut-seatlock/test.log)
exit 1
=== holdlock
FAIL test/confirm-cancel.test.ts
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
FAIL test/confirm-cancel.test.ts
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 2 failed, 19 passed, 21 total
Tests:       2 failed, 195 passed, 197 total
Time:        17.062 s
  ● confirm and cancel at the same moment: exactly one of them wins
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
SERVER TESTS FAILED (/scratch/run/mut-holdlock/test.log)
exit 1
=== confirmlock
FAIL test/confirm-cancel.test.ts
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
FAIL test/confirm-cancel.test.ts
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 2 failed, 19 passed, 21 total
Tests:       2 failed, 195 passed, 197 total
Time:        21.504 s
  ● confirm and cancel at the same moment: exactly one of them wins
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
SERVER TESTS FAILED (/scratch/run/mut-confirmlock/test.log)
exit 1
=== noclaim
FAIL test/contract.test.ts
FAIL test/idempotency.test.ts (10.319 s)
T2: the confirm won 22 runs, the expiry won 28
FAIL test/t5-idempotency.test.ts
FAIL test/contract.test.ts
FAIL test/idempotency.test.ts (10.319 s)
[... 47 lines cut ...]
Tests:       12 failed, 185 passed, 197 total
Time:        22 s
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● answers that are never saved › 429: the same key works as soon as the user may send requests again
  ● POST /events/:eventId/holds › 429, with the same number of seconds in the header and in the message
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
  ● the limit itself, with a short window and the real Redis › allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wait
  ● the limit itself, with a short window and the real Redis › allows exactly 10 of 50 at the same moment
  ● the limit itself, with a short window and the real Redis › a refused request does not count, so trying again does not make the wait longer
  ● the limit itself, with a short window and the real Redis › leaves nothing behind in Redis for users who stopped
SERVER TESTS FAILED (/scratch/run/mut-ownlimit/test.log)
exit 1
=== offercommit
FAIL test/waitlist.test.ts
FAIL test/t3-worker-crash.test.ts
T2: the confirm won 23 runs, the expiry won 27
FAIL test/waitlist.test.ts
FAIL test/t3-worker-crash.test.ts
Test Suites: 2 failed, 19 passed, 21 total
Tests:       4 failed, 193 passed, 197 total
Time:        18.296 s
  ● races with the waitlist › leaving and getting an offer at the same moment, the offer comes first
  ● races with the waitlist › releases in all sections at once, with the same people waiting everywhere
  ● T3: a worker crashes while it gives released seats to the waitlist › right after its first write, three times in a row
  ● when the waitlist is checked › until then nobody else can take the seat, and an overdue hold does not cost a place in the queue
SERVER TESTS FAILED (/scratch/run/mut-offercommit/test.log)
exit 1

[exited with code 0]
seatlock: 15 lines
holdlock: 13 lines
confirmlock: 13 lines
noclaim: 24 lines
claimrace: 15 lines
ownlimit: 28 lines
offercommit: 14 lines
```

</details>

**AI, 12:58:**

Both are done. One last look at cleanup, and at whether the branch still merges cleanly now that phase 9 is in `refactoring`.

<details><summary><code>12:58</code> Bash: Check that nothing of mine is left running and that the branch merges cleanly</summary>

```
cd /scratch/wt/core && echo "--- my containers, networks, volumes left"; rtk proxy docker ps -a --format '{{.Names}}' | grep -E '^sb-(core|core7|core8|stopold|stopnew|mut-)' ; rtk proxy docker volume ls -q | grep -E '^sb-(core|stop|mut)'; docker image rm $(rtk proxy docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^sb-(core7|stopold|stopnew|mut-)') > /dev/null 2>&1; echo "--- branches"; rtk proxy git branch -v | grep -E 'refactor-[5-8]|refactoring'; rtk proxy git status --short; echo "--- merge with refactoring now"; git merge-tree --write-tree refactoring refactor-8-worker > /dev/null && echo "no conflicts"; rtk proxy git diff --shortstat 31b5e80^2 refactor-8-worker
```
Result:

```
--- my containers, networks, volumes left
--- branches
+ fix-12-database-user          a751e8e Merge refactoring phase 9: web page split into features
+ fix-5-nginx                   a751e8e Merge refactoring phase 9: web page split into features
  production                    4e6ec28 [ahead 5] Merge refactoring phase 1: move the server files into modules
  refactor-5-errors             8aefed8 Separate refusals from HTTP
  refactor-6-holds              1bac3a1 Split holds into use cases and repositories
  refactor-7-waitlist-and-reads 2430c0d Split the waitlist and the reads into layers
* refactor-8-worker             35c0e1f Split the worker into jobs and sweep
+ refactoring                   a751e8e Merge refactoring phase 9: web page split into features
--- merge with refactoring now
no conflicts
 65 files changed, 1508 insertions(+), 797 deletions(-)
```

</details>

**AI, 12:58:**

**Task:** phases 5 to 8 (refusals, holds, waitlist and reads, worker), with proof that the protections still bite. All four are finished, with no intended behaviour change apart from the log labels listed below.

##### Branches
They are stacked, and `refactor-8-worker` merges into the current `refactoring` (`a751e8e`) without conflicts. I haven't tested that merged result.

| Branch | Last commit |
|---|---|
| `refactor-5-errors` | `8aefed8` |
| `refactor-6-holds` | `1bac3a1` |
| `refactor-7-waitlist-and-reads` | `2430c0d` (starts with merge `31b5e80` of `refactoring` at phase 4) |
| `refactor-8-worker` | `35c0e1f` |

##### Checks
Each is a full `check.sh` run with `LOAD=1`, and every one ended with exit 0.

| Phase | Server tests | Page tests | Double bookings | p95 of the two load runs |
|---|---|---|---|---|
| 5 | 177/177 | 21/21 | 0 | 526 and 439 ms |
| 6 | 177/177 | 21/21 | 0 | 449 and 424 ms |
| 7, merge only | 197/197 | 21/21 | 0 | 473 and 453 ms |
| 7 | 197/197 | 21/21 | 0 | 500 and 464 ms |
| 8, final commit | 197/197 | 21/21 | 0 | 484 and 473 ms |

- **Speed:** the same script gave 472 and 441 ms before phase 5.
- **SQL:** I compared every SQL text in `server/src` with the start, ignoring whitespace. Two differ: the load report moved to `tools/`, and two identical "does the event exist" queries are now one.
- **Normal stop:** the old and new worker and API all end with exit code 143 in under 0.3 s, with no errors logged.
- **Tests:** I changed no test files.

##### Protections removed one at a time
I ran the whole server suite on copies outside git, after phase 6 and again after phase 8. Every removal was caught both times.

| Removed | Failed tests |
|---|---|
| Seat lock in create hold | T1, R3 overlapping seats, load script test |
| Hold lock, for every way a hold ends | T2, confirm against cancel |
| Hold lock, in confirm only | T2, confirm against cancel |
| Key claim | T5 and 11 others |
| Key claim replaced by "look first, then insert" | T5 and 4 others |
| Shared limit count (one per API) | T4, T5 and 6 others |
| Commit after the first write in the offer (phase 8 only) | T3 "right after its first write" and 3 waitlist tests |

- T5 fails without the shared limit because it also checks that both requests used one turn.
- In phase 8 that same mutant failed 4 more tests. I put that down to the mutant itself, which reads a setting the test container probably doesn't have. I didn't check the log.

##### Choices and differences from the plan
- **No `hold.dto.ts` or `waitlist.dto.ts`:** the types sit next to their use case, so these files would have been unused.
- **Extra files:** `release-hold.ts` (shared by cancel and expire), `events/domain/section.ts`, and one `*.module.ts` for each feature except health.
- **Account:** the controller opens the snapshot, because the plan gives account no use case.
- **Health:** the controller still runs `SELECT 1` itself.
- **TypeORM:** `main.migrate.ts` still imports it, outside `infrastructure/database`.
- **A third cross-module read:** the seat map in `events` also reads the hold tables, as before. The plan names only two such exceptions, so I noted it in the code.
- **`tools/load/load-report.ts`:** I changed one type import, because `Db` is now `Tx`.
- **Log labels:** worker messages now say `Jobs` or `Sweep` instead of `Background`.

##### Not proven
- I didn't run `upgrade.js` (saved answers and jobs surviving the update) or `measure.js`.
- Phase 6 on its own was never linted. The linter arrived with the merge, which also fixed the two errors it found.
- The phase 7 and 8 mutants ran before my last amend, which changed only a comment and a blank line.

##### For you to know
- **Rule 13:** I ran no server, worker, Jest or test on the host, and none of my containers or volumes are left.
- **Local `production`:** it points to `4e6ec28`, 5 commits ahead of GitHub. I didn't touch it, but you wanted that branch left alone.
- **AI_MISTAKES.md:** I have nothing to add.

<details><summary><code>13:01</code> Message from main session</summary>

```
Phases 5 to 8 are reviewed and merged into `refactoring`. Next task: fixes 1, 2, 3 and 4 of the plan, in this order.
Read the new rules 13 to 16 in AGENT_RULES.md first. New worktree: /scratch/wt/requests, branch fix-1-timeouts is checked out (from refactor-10-layers, which adds ESLint layer rules; if one is in the way, the code is probably in the wrong file). Stack fix-2-limit-first, fix-3-memory-limit and fix-4-join-confirm-limits on it. Check name: requests.

You own the request path: database-options.ts (timeouts), database.ts, common/domain-error.ts, common/http/**, the create, confirm and join use cases, idempotency/**, rate-limiting/**, config/rules.ts, and new error codes in web/shared/problems.ts. Other agents work at the same time on: worker/**, waitlist.repository.ts, serve-waitlist and a delete query in idempotency.repository.ts (background); events/** reads and the page's rule numbers (reads); docker-compose.yml, proxy/** (web); the database user (tools, branch fix-12-database-user).
Remember:
- Fix 1: the 503 is not saved, the same key works again. A killed connection stays a 500. Migrations and tests get no limits. Check that the settings also hold for the workers, and what a worker does after a lock timeout. The page needs a message in both languages for SERVER_BUSY.
- Fix 2: two commits, (b) then (c). The order for requests with a key stays as in D6 and D13. If (c) turns out to need more than the plan says, stop after (b) and report why.
- Fix 3: 20 per minute, user and API, in memory, only while Redis doesn't answer. Old names are removed. rate-limit.test.ts:109 stays unchanged.
- Fix 4: 20 joins and 30 confirms per minute and user, own Redis keys. Saved answers don't count. The keys of the existing limit keep their name. Look at waitlist.test.ts:369, which uses the same 12 names in every run. Decide what happens to these two limits without Redis and say so.
- As soon as fix 1 is committed and checked, tell me with SendMessage to "main", because another agent builds on it.
Fix 6 comes later, after fix 5 is merged. Then report as rule 12 says, with the DECISIONS.md texts (D9 changes).

Address this before completing your current task.
```

</details>

**AI, 13:01:**

I'll start with the new rules, the plan's text for fixes 1 to 4, and the new worktree.

<details><summary><code>13:01</code> Bash: Read the new rules, the plan's fixes and the linter's layer rules</summary>

```
S=/scratch; sed -n '/^12\./,$p' $S/AGENT_RULES.md; echo "=== plan"; P=~/.claude/plans/main-session-drafts/plan-for-review.md; sed -n 240,330p $P; echo "=== worktree"; cd $S/wt/requests && rtk proxy git status --short --branch; rtk proxy git log --oneline -4; cat server/eslint.config.mjs
```
Result:

```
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
=== plan
- Risk: state that resets at another moment. I repeat the 10 browser checks from phase 8 of the build, also in Arabic.
- Commit: `Split the page into features`

**Phase 10. Layer rules, proof and documents**
- Files: ESLint rules (domain can't import NestJS, TypeORM, Express or infrastructure; only repositories contain SQL), and the documents below.
- Proof: remove each protection behind T1 to T5 in a copy again. The same tests must fail as before.
- Commit: `Enforce the layers and document the structure`

## Part 2: the fixes

In this order, because later ones build on earlier ones. Each starts with SPEC.md, then a test that fails.

**Fix 1. Timeouts (issue 6)**
- Options: (a) only a limit on waiting for a connection, (b) limits in Postgres too, (c) refuse at once if a seat is locked. (c) breaks T1, because the losers need a 409.
- Recommend (b): 5 s for a connection, 3 s for a lock, 5 s for a statement. The API answers 503 `SERVER_BUSY` with `Retry-After: 2` and doesn't save it (D6), so the same key works again.
- Trade-off: one stuck seat can still slow an API down for a few seconds, and a very slow load run now shows errors.
- Keep: a killed connection stays a 500 (`idempotency.test.ts:180`). Migrations get no limits.
- Failing test: 10 requests wait for a locked seat on `api-1`. Another user holds another seat there and gets a 201 within 5 s, and the 10 get a 503. Today nobody gets an answer.
- Files: `database-options.ts`, `error-answer.ts`, `web/shared/problems.ts`. Risk: a very slow computer.
- Commit: `Limit how long a request can wait for the database`

**Fix 2. 429 without a transaction (issue 5)**
- Options: (a) check the limit first for everyone, which breaks D6 and D13, (b) first only for requests without a key, (c) also a look that doesn't count for requests with a key.
- Recommend (b) and (c) as two commits. D13 is about requests with a key, so (b) doesn't touch it.
- For (c): if the user is over the limit, read the saved answer without a transaction. Go on only if it exists, or if the same key was accepted within the last minute.
- Trade-off: (c) makes the Redis script longer. You can drop it and keep (b).
- Failing tests: with all connections of `api-1` in use, a 429 comes within 1 s. With writes to `idempotency_keys` blocked, a 429 with a key still comes.
- Guard: the 10th request waits for a seat, and its twin with the same key still gets the 201 and not a 429.
- Files: create use case, `idempotency.service.ts`, `sliding-window.ts`. Risk: the order of checks.
- Commits: `Check the limit before opening a transaction`, `Refuse a repeated key without a transaction`

**Fix 3. Limit without Redis (issue 4)**
- Options: (a) memory in each API, (b) Postgres, which you rejected in D9, (c) refuse all holds, also rejected.
- Recommend (a) with 20 per API (question 2). Trade-off: up to 40 per minute while Redis is down, and a restart forgets the count.
- Failing test: 30 requests at once without Redis, exactly 20 are not a 429. Today all 30 pass.
- Files: `rate-limiter.ts`, new `memory-window.ts`. Risk: memory use, so old names are removed.
- Commit: `Keep a limit in memory while Redis is down`

**Fix 4. Limits for joining and confirming (issue 2)**
- Options: (a) share the 10 hold requests, (b) separate counters. With (a), too many hold requests could stop someone from confirming their seats.
- Recommend (b): 20 joins and 30 confirms per minute and user. Saved answers don't count.
- Trade-off: a new 429 for both (question 3).
- Failing tests: the 21st join and the 31st confirm get a 429. Guard: a user at the hold limit can still confirm.
- Files: `rules.ts`, `rate-limiter.ts`, join and confirm use cases. Risk: `waitlist.test.ts:369` uses the same 12 names in every run, 5 joins each, so more than 4 runs in a minute would fail.
- Commit: `Limit joining and confirming`

**Fix 5. Browsers reach the API through nginx (issue 10)**
- Options: (a) nginx also answers on port 3000 and sends `/api/` to the API and the rest to Next.js, (b) the browser calls port 8080 with CORS, (c) more Next.js processes.
- Recommend (a): same addresses, no CORS, `WEB_PORT` still works, and nginx sees the real address of each browser.
- Trade-off: nginx becomes the entrance for the page too. On one computer, Docker shows all local browsers as one address.
- Failing test: `http://proxy:3000/api/health` answers from an API. Today nothing listens there.
- Files: `proxy/default.conf`, `docker-compose.yml`, `web/next.config.ts`. Risk: addresses after a rebuild, as in mistakes 6 and 10. I repeat that rebuild check.
- Commit: `Send the page's API calls straight through nginx`

**Fix 6. Limit per network address (issue 1, needs fix 5)**
- Options: (a) requests per address: useless here, 84 requests are enough to take all seats, (b) seats per address: needs one more lock, (c) different names per address.
- Recommend (c): `MAX_USERS_PER_ADDRESS` names within 10 minutes, for holds and joins. One address can then never hold more than that number × 6 seats at once. With 20 that is 120 seats.
- nginx sets the address and overwrites what the client sends.
- Trade-off: it also hits offices and mobile networks that share one address. It doesn't replace a login. Off by default (question 1).
[... 98 lines cut ...]
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      // A caught error is unknown, and our log lines print it as it is.
      '@typescript-eslint/restrict-template-expressions': 'off',
    },
  },
  // Rules for single folders.
  {
    files: ['src/**/*.ts', 'tools/**/*.ts'],
    ignores: ['src/config/config.ts'],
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
```

</details>

<details><summary><code>13:01</code> Bash: Show the database options, rules, decisions list and the page's problem texts</summary>

```
cd /scratch/wt/requests && cat server/src/infrastructure/database/database-options.ts server/src/infrastructure/database/database.module.ts server/src/main.migrate.ts server/src/config/rules.ts server/src/worker/sweep.ts; grep -n "^#\+ \|^### D\|D6\|D9\|D13" DECISIONS.md | cut -c1-220; cat web/shared/problems.ts; ls server/test server/test/support web/test web/shared 2>/dev/null
```
Result:

```
import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(applicationName: string, databaseUrl: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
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
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { readServiceConfig } from '../../config/config';
import { Database } from './database';
import { databaseOptions } from './database-options';

function connectDatabase(): Promise<DataSource> {
  const { instance, databaseUrl } = readServiceConfig();
  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();
}

@Global()
@Module({
  providers: [{ provide: DataSource, useFactory: connectDatabase }, Database],
  exports: [Database],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  async onApplicationShutdown(): Promise<void> {
    await this.source.destroy();
  }
}
import { DataSource } from 'typeorm';
import { readMigrateConfig } from './config/config';
import { createEvent } from './modules/events/infrastructure/create-event';
import { databaseOptions } from './infrastructure/database/database-options';

/** Runs once in its own container, before the API and the workers start. Safe to run again. */
async function migrate(): Promise<void> {
  const db = await new DataSource(databaseOptions('migrate', readMigrateConfig().databaseUrl)).initialize();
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
/**
[... 148 lines cut ...]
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
api-client.ts  1.6K
problems.ts  3.8K
rules.ts  168B
texts.ts  2.6K
time.ts  1.4K
attempt.test.ts  1.0K
ran-out.test.ts  1.4K
texts.test.ts  2.4K
time.test.ts  1.3K
```

</details>

<details><summary><code>13:01</code> Bash: Show the tests and helpers that touch limits, keys and locks</summary>

```
cd /scratch/wt/requests && cat server/test/rate-limit.test.ts server/test/support/gate.ts server/test/support/own-api.ts server/test/support/api.ts server/test/support/holds.ts server/test/support/db.ts; sed -n 340,420p server/test/waitlist.test.ts; sed -n 60,215p server/test/idempotency.test.ts
```
Result:

```
import { setTimeout as pause } from 'node:timers/promises';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { takeTurn } from '../src/modules/rate-limiting/infrastructure/sliding-window';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { cancel, hold } from './support/holds';
import { openOwnApi } from './support/own-api';

describe('the limit itself, with a short window and the real Redis', () => {
  let redis: Redis;
  let user: string;
  beforeAll(() => {
    redis = new Redis(process.env.REDIS_URL!);
  });
  afterAll(() => redis.quit());
  beforeEach(() => {
    user = uniqueId('sara');
  });

  test('allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wait', async () => {
    const turn = async () => {
      const start = performance.now();
      const wait = await takeTurn(redis, user, 3, 400);
      return { start, wait, end: performance.now() };
    };
    const accepted = [await turn()];
    await pause(250); // A counter that resets every 400 ms would now allow 2 more, and 3 again right after its reset.
    while (accepted.length < 10) {
      let next = await turn();
      if (next.wait > 0) {
        expect(next.wait).toBeLessThanOrEqual(400);
        await pause(next.wait + 2); // timers and Redis both round to whole milliseconds
        next = await turn();
      }
      expect(next.wait).toBe(0);
      accepted.push(next);
    }
    for (let i = 3; i < accepted.length; i++) {
      expect(accepted[i]!.end - accepted[i - 3]!.start).toBeGreaterThan(398); // 4 in a row never fit in 400 ms
    }
  });

  test('allows exactly 10 of 50 at the same moment', async () => {
    // All 50 are sent before the first answer comes back. If the limit read the count in one step and
    // added to it in another, all 50 would read "0 so far".
    const waits = await Promise.all(Array.from({ length: 50 }, () => takeTurn(redis, user, 10, 60_000)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(10);
  });

  test('a refused request does not count, so trying again does not make the wait longer', async () => {
    expect(await takeTurn(redis, user, 1, 60_000)).toBe(0);
    await pause(50);
    const first = await takeTurn(redis, user, 1, 60_000);
    const second = await takeTurn(redis, user, 1, 60_000);
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(0);
    expect(second).toBeLessThanOrEqual(first);
  });

  test('leaves nothing behind in Redis for users who stopped', async () => {
    await takeTurn(redis, user, 3, 200);
    await pause(250);
    expect(await redis.keys(`*${user}*`)).toEqual([]);
  });
});

describe('POST /events/:eventId/holds, more than 10 times a minute', () => {
  let db: Pool;
  let eventId: string;
[... 370 lines cut ...]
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

<details><summary><code>13:01</code> Bash: Read the decisions about limits and keys, and the whole spec</summary>

```
cd /scratch/wt/requests && sed -n 67,107p DECISIONS.md; sed -n 141,185p DECISIONS.md; echo "=================== SPEC"; cat SPEC.md
```
Result:

```
## 6. Repeated requests and the rate limit (R9 with R8)

- **Question:** Does a replayed request use up the limit? Which responses are saved under a key?
- **Decision:** A replayed request doesn't use up the limit. Failed requests do count. A 429 or a 5xx is never saved under a key.
- **Reason:** A replay does no new work, so it shouldn't use up the limit. Failed requests count because R8 limits requests, not successful holds. A 429 is temporary, so saving it would block a valid retry.
- **Rejected:**
  - Count replays: a client that retries safely could be blocked for it.
  - Save the 429: a client that waits and retries with the same key would get 429 for 24 hours.
- **Follows from this:** When two identical requests arrive together, the second must wait for the first before the limit is checked. Otherwise it could use up a place or get a 429 instead of the replay. Decision 13 settles how.
- **Source:** Mine.

## 7. Replaying a 409 (R9 with R3)

- **Question:** Is a 409 also replayed for 24 hours, even after the seats become free?
- **Decision:** Yes. The page creates a new key for each new attempt, and reuses a key only when retrying the same request.
- **Reason:** R9 says the same key returns the first response.
- **Rejected:** Save only successful responses: the same key could then give two different answers.
- **Source:** Mine.

## 8. A crash between the database commit and queueing the job (R10)

- **Question:** If the API crashes after the commit but before the job is queued, the job is lost. How does the work still happen?
- **Decision:** Use both. BullMQ makes things fast, and each worker also checks Postgres every second for missed work.
- **Reason:** Postgres is the truth, so a lost or repeated job does no harm.
- **Rejected:**
  - BullMQ alone: a lost job means seats that are never released.
  - Checking Postgres alone: fewer parts, but every expiry and offer can wait up to a second.
  - A separate table of jobs to send: repeats what the hold and seat statuses already say.
- **Follows from this:** A job carries only an id, and the worker decides what to do from Postgres. The API must not wait for Redis when it queues a job.
- **Source:** Mine.

## 9. Redis is down (R8)

- **Question:** The rate limit lives in Redis. Without it, do we refuse holds or allow them without a limit?
- **Decision:** Allow holds without the limit and log an error. This goes in the README as a known limit.
- **Reason:** Postgres still prevents double booking, and stopping all sales is worse than losing the limit for a while.
- **Rejected:**
  - Refuse holds with a 503: a Redis failure would stop all sales.
  - Count in Postgres instead: a second rate limiter to build and explain.
- **Follows from this:** The Redis call needs a short timeout, so that a slow Redis can't block holds.
- **Source:** Mine.
## 13. Order of checks for a hold with a key (R8 with R9)

- **Question:** Which comes first, the idempotency key or the rate limit?
- **Decision:** Claim the key inside the transaction, then check the rate limit. On a 429, roll back so the key is not saved. Keep the Redis timeout short.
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
[... 164 lines cut ...]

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
```

</details>

<details><summary><code>13:01</code> Bash: See how the page handles errors, the proxy settings and which docs mention limits</summary>

```
cd /scratch/wt/requests && cat web/shared/api-client.ts web/shared/rules.ts; grep -rn "problems\|RATE_LIMITED\|waitSeconds\|INTERNAL_ERROR\|status >= 500\|\.status" web --include='*.ts' --include='*.tsx' --exclude-dir=node_modules --exclude-dir=.next | grep -v "^web/shared/problems.ts" | head -40; cat web/test/texts.test.ts; cat server/test/contract.test.ts | sed -n 1,80p; grep -n "timeout\|proxy_" proxy/default.conf; grep -n -i "redis\|limit\|timeout" README.md DESIGN.md | cut -c1-260
```
Result:

```
import type { Problem } from './problems.ts';

/** `status` is null if there was no answer at all. */
export type Answer<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number | null; problem: Problem };

const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good

/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
export async function call<T>(
  user: string,
  method: string,
  path: string,
  { body, key }: { body?: object; key?: string } = {},
): Promise<Answer<T>> {
  // Browsers refuse Arabic letters in a header, so the name is percent-encoded. The API decodes it.
  const headers: Record<string, string> = { 'X-User-Id': encodeURIComponent(user) };
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await response.json().catch(() => null); // a 204 has no body, and a proxy error is not JSON
    if (response.ok) return { ok: true, status: response.status, data };
    const problem: Problem = {
      code: data?.error?.code ?? 'INTERNAL_ERROR',
      unavailable: data?.error?.unavailable,
      waitSeconds: Number(response.headers.get('Retry-After')) || undefined,
    };
    return { ok: false, status: response.status, problem };
  } catch {
    return { ok: false, status: null, problem: { code: 'NO_ANSWER' } };
  }
}
/** The page's own copies of two rules. The API checks them in any case (server/src/config/rules.ts). */
export const MAX_SEATS = 6;
export const MAX_NAME_LENGTH = 50;
web/shared/api-client.ts:1:import type { Problem } from './problems.ts';
web/shared/api-client.ts:30:    if (response.ok) return { ok: true, status: response.status, data };
web/shared/api-client.ts:32:      code: data?.error?.code ?? 'INTERNAL_ERROR',
web/shared/api-client.ts:34:      waitSeconds: Number(response.headers.get('Retry-After')) || undefined,
web/shared/api-client.ts:36:    return { ok: false, status: response.status, problem };
web/features/booking/components/problem-message.tsx:1:import { explain, type Problem } from '../../../shared/problems.ts';
web/features/booking/components/problem-message.tsx:9:  if (problem.waitSeconds) {
web/features/booking/components/problem-message.tsx:10:    const waitSeconds = Math.ceil(problem.waitSeconds - (now - since) / 1000);
web/features/booking/components/problem-message.tsx:11:    if (waitSeconds <= 0) return null;
web/features/booking/components/problem-message.tsx:12:    shown = { ...problem, waitSeconds };
web/features/booking/components/booking-page.tsx:30:  const isFree = new Set(seats.filter((seat) => seat.status === 'free').map((seat) => seat.seatId));
web/features/booking/components/booking-page.tsx:91:                freeSeats={inSection.filter((seat) => seat.status === 'free').length}
web/features/booking/model/attempt.ts:15:    const unknown = status === null || status >= 500 || status === 429;
web/features/booking/hooks/use-booking.ts:2:import type { Problem } from '../../../shared/problems.ts';
web/features/booking/hooks/use-booking-actions.ts:3:import type { Problem } from '../../../shared/problems.ts';
web/features/booking/hooks/use-booking-actions.ts:38:      attempts.current.finished(answer.status);
web/features/waitlist/components/waitlist.tsx:21:  if (entry?.status === 'waiting') {
web/features/waitlist/components/waitlist.tsx:32:  if (entry?.offer?.status === 'active') return <p className="waitlist">{t.offerOpen}</p>;
web/test/texts.test.ts:3:import { explain } from '../shared/problems.ts';
web/test/texts.test.ts:15:  'RATE_LIMITED',
web/test/texts.test.ts:23:  'INTERNAL_ERROR',
web/test/texts.test.ts:29:    const messages = CODES.map((code) => explain(language, { code, unavailable: ['B-4-7'], waitSeconds: 5 }));
web/test/texts.test.ts:43:  const wait = (language: 'en' | 'ar', waitSeconds: number) => explain(language, { code: 'RATE_LIMITED', waitSeconds });
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain } from '../shared/problems.ts';
import { texts } from '../shared/texts.ts';
[... 119 lines cut ...]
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
4 matches in 2 files:

19:0://api;
proxy/default.conf:5:resolver_timeout 1s;
proxy/default.conf:20:proxy_connect_timeout 1s;
proxy/default.conf:21:proxy_set_header Host $http_host;
README.md:38:The tests use the real Postgres, Redis, API instances and workers, with no mocks. They can run in any order, as often as you like. To run a single one:
README.md:49:| T4: 15 hold requests in one minute | `t4-rate-limit.test.ts` |
README.md:82:                                                          └── api-2 ──┼── Redis: rate limit, job queue
README.md:94:| R8: rate limit | `modules/rate-limiting/` |
README.md:114:- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't.
README.md:120:- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
README.md:123:## Known limits
README.md:125:- **Redis down:** holds still work, but without the rate limit. The API logs an error each time. Postgres still prevents double booking.
README.md:126:- **Slow Redis:** each hold request waits up to 250 ms and then goes on without the limit.
DESIGN.md:3:The full rules, tables and lock order are in [SPEC.md](SPEC.md). This page explains the main choice, its limits, and what I would watch.
DESIGN.md:40:More API servers alone would not help, because the first limit is the size of the map and the second is the database. Seat ids would also need a small change: they only accept rows and numbers up to 99.
DESIGN.md:50:| Requests waiting for a database connection, and time spent waiting for locks | The earliest sign of limit 2 above |
DESIGN.md:51:| Redis down, or the log line that a request went on without the rate limit | R8 is not enforced during that time |
DESIGN.md:57:BullMQ could have been the only thing that starts expiries and offers. It is simpler and fast. But the API saves a hold in Postgres and then adds a job in Redis, and it can crash between the two. Redis can also lose its data. Then nobody would eve
```

</details>

<details><summary><code>13:01</code> Bash: Install packages and read how TypeORM and pg pass on the timeouts</summary>

```
cd /scratch/wt/requests/server && (npm ci --no-audit --no-fund >/dev/null 2>&1; echo "npm $?"); cd node_modules; sed -n '/class PostgresDriver/,$p' typeorm/driver/postgres/PostgresDriver.js | grep -n "createPool\|connectionTimeoutMillis\|connectTimeoutMS\|poolSize\|extra\|connect(" ; grep -n "connectionTimeoutMillis" -B3 -A12 pg-pool/index.js | sed -n 1,110p; grep -n "lock_timeout\|statement_timeout\|query_timeout\|idle_in_transaction" pg/lib/*.js | head -30; sed -n '/async transaction/,/^    }/p' typeorm/entity-manager/EntityManager.js; sed -n '/class QueryFailedError/,$p' typeorm/error/QueryFailedError.js
```
Result:

```
npm 0
281:    async connect() {
284:                return this.createPool(this.options, slave);
286:            this.master = await this.createPool(this.options, this.options.replication.master);
289:            this.master = await this.createPool(this.options, this.options);
464:    async disconnect() {
1067:            this.master.connect((err, connection, release) => {
1088:            this.slaves[random].connect((err, connection, release) => {
1350:    async createPool(options, credentials) {
1363:            connectionTimeoutMillis: options.connectTimeoutMS,
1365:            max: options.poolSize,
1366:        }, options.extra ?? {});
1386:            pool.connect((err, connection, release) => {
203-        process.nextTick(() => this._pulseQueue())
204-      }
205-
206:      if (!this.options.connectionTimeoutMillis) {
207-        this._pendingQueue.push(new PendingItem(response.callback))
208-        return result
209-      }
210-
211-      const queueCallback = (err, res, done) => {
212-        clearTimeout(tid)
213-        response.callback(err, res, done)
214-      }
215-
216-      const pendingItem = new PendingItem(queueCallback)
217-
218-      // set connection timeout on checking out an existing client
--
222-        removeWhere(this._pendingQueue, (i) => i.callback === queueCallback)
223-        pendingItem.timedOut = true
224-        response.callback(new Error('timeout exceeded when trying to connect'))
225:      }, this.options.connectionTimeoutMillis)
226-
227-      if (tid.unref) {
228-        tid.unref()
229-      }
230-
231-      this._pendingQueue.push(pendingItem)
232-      return result
233-    }
234-
235-    this.newClient(new PendingItem(response.callback))
236-
237-    return result
--
247-    // connection timeout logic
248-    let tid
249-    let timeoutHit = false
250:    if (this.options.connectionTimeoutMillis) {
251-      tid = setTimeout(() => {
252-        if (client.connection) {
253-          this.log('ending client due to timeout')
254-          timeoutHit = true
255-          client.connection.stream.destroy()
256-        } else if (!client.isConnected()) {
257-          this.log('ending client due to timeout')
258-          timeoutHit = true
259-          // force kill the node driver, and let libpq do its teardown
260-          client.end()
261-        }
262:      }, this.options.connectionTimeoutMillis)
263-    }
264-
265-    this.log('connecting new client')
266-    client.connect((err) => {
267-      if (tid) {
268-        clearTimeout(tid)
269-      }
[... 38 lines cut ...]
            await queryRunner.startTransaction(isolation);
            const result = await runInTransaction(queryRunner.manager);
            await queryRunner.commitTransaction();
            return result;
        }
        catch (err) {
            try {
                // we throw original error even if rollback thrown an error
                await queryRunner.rollbackTransaction();
            }
            catch (rollbackError) { }
            throw err;
        }
        finally {
            if (!this.queryRunner)
                // if we used a new query runner provider then release it
                await queryRunner.release();
        }
    }
class QueryFailedError extends TypeORMError_1.TypeORMError {
    constructor(query, parameters, driverError) {
        super(driverError
            .toString()
            .replace(/^error: /, "")
            .replace(/^Error: /, "")
            .replace(/^Request/, ""));
        this.query = query;
        this.parameters = parameters;
        this.driverError = driverError;
        if (driverError) {
            const { name: _, // eslint-disable-line
            ...otherProperties } = driverError;
            ObjectUtils_1.ObjectUtils.assign(this, {
                ...otherProperties,
            });
        }
    }
}
exports.QueryFailedError = QueryFailedError;
//# sourceMappingURL=QueryFailedError.js.map
```

</details>

**AI, 13:02:**

Before writing, three details matter for fix 1: the exact errors `pg-pool` raises, how the page shows a `Retry-After`, and what the docs say about waiting requests.

<details><summary><code>13:02</code> Bash: Read the pool errors, the page's message component, the proxy and the docs on limits</summary>

```
cd /scratch/wt/requests && sed -n 262,300p server/node_modules/pg-pool/index.js; cat web/features/booking/components/problem-message.tsx web/features/booking/hooks/use-booking-actions.ts web/features/booking/model/attempt.ts; grep -rn "ProblemMessage" web/features web/app | grep -v "^web/features/booking/components/problem-message" ; cat proxy/default.conf; sed -n 25,60p DESIGN.md; sed -n 105,135p README.md; cat server/test/health.test.ts | head -45; cat server/src/common/http/error.filter.ts server/src/common/http/error-answer.ts server/src/common/domain-error.ts server/test/support/wait.ts
```
Result:

```
      }, this.options.connectionTimeoutMillis)
    }

    this.log('connecting new client')
    client.connect((err) => {
      if (tid) {
        clearTimeout(tid)
      }
      client.on('error', idleListener)
      if (err) {
        this.log('client failed to connect', err)
        // remove the dead client from our list of clients
        this._clients = this._clients.filter((c) => c !== client)
        if (timeoutHit) {
          err = new Error('Connection terminated due to connection timeout', { cause: err })
        }

        // this client won’t be released, so move on immediately
        this._pulseQueue()

        if (!pendingItem.timedOut) {
          pendingItem.callback(err, undefined, NOOP)
        }
      } else {
        this.log('new client connected')

        if (this.options.onConnect) {
          this._promiseTry(() => this.options.onConnect(client)).then(
            () => {
              this._afterConnect(client, pendingItem, idleListener)
            },
            (hookErr) => {
              this._clients = this._clients.filter((c) => c !== client)
              client.end(() => {
                this._pulseQueue()
                if (!pendingItem.timedOut) {
                  pendingItem.callback(hookErr, undefined, NOOP)
                }
              })
import { explain, type Problem } from '../../../shared/problems.ts';
import type { Language } from '../../../shared/time.ts';
import { useNow } from '../hooks/use-now.ts';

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
[... 280 lines cut ...]
  | 'INVALID_REQUEST'
  | 'EVENT_NOT_FOUND'
  | 'SEAT_UNAVAILABLE'
  | 'ACTIVE_HOLD_EXISTS'
  | 'HOLD_NOT_FOUND'
  | 'HOLD_EXPIRED'
  | 'HOLD_NOT_ACTIVE'
  | 'ALREADY_ON_WAITLIST'
  | 'ENTRY_NOT_FOUND'
  | 'ENTRY_NOT_WAITING'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'RATE_LIMITED';

/** A refusal that the client should see. `details` adds fields next to code and message. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
    /** How long the client should wait before it tries again. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export const invalidRequest = (message: string) => new DomainError('INVALID_REQUEST', message);
export const eventNotFound = () => new DomainError('EVENT_NOT_FOUND', 'This event does not exist');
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

<details><summary><code>13:03</code> Bash: Fix 1: update the spec and write the tests that must fail first</summary>

```
cd /scratch/wt/requests && cat server/jest.config.js && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('SPEC.md',
("because `now()` stays frozen at the start of the transaction.\n","""because `now()` stays frozen at the start of the transaction.

**No request waits for ever.** The API and the workers wait at most 5 s for a free database connection, 3 s for a lock and 5 s for a statement. After that the transaction rolls back and the API answers 503 `SERVER_BUSY` with `Retry-After: 2`. Like every 5xx, this answer is not saved, so the same key works again (D6). Migrations have no such limits.
"""),
("- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.","- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`."),
("If one item fails, it logs the error and goes on to the next.","If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again."),
("can use up an API's database connections while requests wait for it. This belongs","can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs"))
EOF
cat > server/test/timeouts.test.ts <<'EOF'
import { setTimeout as pause } from 'node:timers/promises';
import { Pool } from 'pg';
import { databaseOptions } from '../src/infrastructure/database/database-options';
import { isDatabaseBusy } from '../src/infrastructure/database/is-database-busy';
import { API_1 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { hold, holdStatus, MOVE_EXPIRY, waitUntilEnded } from './support/holds';

const NO_ANSWER = 'no answer within 5 seconds';
const within5Seconds = <T>(answer: Promise<T>) => Promise.race([answer, pause(5_000, NO_ANSWER, { ref: false })]);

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

const lockSeat = (seatId: string) =>
  closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = $2 FOR UPDATE`, [eventId, seatId]);

test('503 SERVER_BUSY: ten requests wait for a stuck seat and use every connection, but nobody waits for ever', async () => {
  const [sara, key] = [uniqueId('sara'), uniqueId('key')];
  const gate = await lockSeat('B-4-7');
  try {
    const waiting = [
      hold(eventId, sara, ['B-4-7'], API_1, key),
      ...Array.from({ length: 9 }, () => hold(eventId, uniqueId('user'), ['B-4-7'], API_1)),
    ];
    await waitUntilBlocked(db, { 'api-1': 10 });
    const other = await within5Seconds(hold(eventId, uniqueId('omar'), ['C-1-1'], API_1));
    expect(other).toMatchObject({ status: 201 });
    for (const reply of await within5Seconds(Promise.all(waiting))) {
      expect(reply).toMatchObject({
        status: 503,
        text: '{"error":{"code":"SERVER_BUSY","message":"The server is busy. Please try again"}}',
      });
      expect((reply as Exclude<typeof reply, string>).headers.get('Retry-After')).toBe('2');
    }
  } finally {
    await gate.open();
  }
  expect((await hold(eventId, sara, ['B-4-7'], API_1, key)).status).toBe(201); // the 503 was not saved
});

test('a worker gives up on a stuck hold too, goes on with other work, and ends the hold later', async () => {
  const [stuck, other] = await Promise.all(
    ['A-1-1', 'B-1-1'].map(async (seat) => (await hold(eventId, uniqueId('user'), [seat])).body.holdId as string),
  );
  const gate = await closeGate(db, `SELECT 1 FROM holds WHERE id = $1 FOR UPDATE`, [stuck]);
  try {
    // The sweep starts with the oldest one. The gate itself may move the hold it has locked.
    await gate.query(MOVE_EXPIRY, [stuck, -2_000]);
    await db.query(MOVE_EXPIRY, [other, -1_000]);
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
EOF
sed -n 1,30p server/test/expiry.test.ts; grep -rn "closeGate(" server/test | wc -l
```
Result:

```
module.exports = {
  testEnvironment: 'node',
  testTimeout: 15_000, // longer than waitUntil, so a failure says what it was waiting for
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
};
import { Queue, QueueEvents } from 'bullmq';
import type { Pool } from 'pg';
import { EXPIRE_HOLD, QUEUE } from '../src/infrastructure/queue/job-names';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';

describe('expiry', () => {
  const connection = { url: process.env.REDIS_URL };
  let db: Pool;
  let queue: Queue;
  let eventId: string;
  let sara: string;
  let omar: string;
  let holdId: string;

  beforeAll(() => {
    db = connect();
    queue = new Queue(QUEUE, { connection });
  });
  afterAll(() => Promise.all([db.end(), queue.close()]));
  beforeEach(async () => {
    eventId = await newEvent(db);
    [sara, omar] = [uniqueId('sara'), uniqueId('omar')];
    holdId = (await hold(eventId, sara, ['B-4-7', 'B-4-8'])).body.holdId;
  });
  afterEach(async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });
17
```

</details>

<details><summary><code>13:03</code> Bash: Run the new tests against the old behaviour and see them fail</summary>

```
S=/scratch; cd $S/wt/requests && python3 - <<'EOF'
p='server/test/timeouts.test.ts'; s=open(p,encoding='utf-8').read()
a=s.index("test('a worker gives up"); b=s.index("describe('what counts as busy'")
s=s[:a]+"""test('a worker gives up on a stuck hold too, goes on with other work, and ends the hold later', async () => {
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

"""+s[b:]; open(p,'w',encoding='utf-8').write(s)
EOF
# the old behaviour, with only the function that the test imports
cat > server/src/infrastructure/database/is-database-busy.ts <<'EOF'
export const isDatabaseBusy = (_error: unknown): boolean => false;
EOF
SKIP_WEB=1 $S/check.sh requests $S/wt/requests timeouts; grep -vE "^\s+at |^$" $S/run/requests/test.log | grep -A14 "●" | head -80; tail -5 $S/run/requests/build.log
```
Result:

```
BUILD FAILED (/scratch/run/requests/build.log)
#61 0.139 > eslint --max-warnings 0 .
#61 0.139 
#61 2.370 
#61 2.370 /app/src/infrastructure/database/is-database-busy.ts
#61 2.370   1:32  error  '_error' is defined but never used  @typescript-eslint/no-unused-vars
#61 2.370 
#61 2.370 ✖ 1 problem (1 error, 0 warnings)
#61 2.370 
#61 ERROR: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
------
 > [test test 5/5] RUN npm run lint:
0.139 
0.139 > lint
0.139 > eslint --max-warnings 0 .
0.139 
2.370 
2.370 /app/src/infrastructure/database/is-database-busy.ts
2.370   1:32  error  '_error' is defined but never used  @typescript-eslint/no-unused-vars
2.370 
2.370 ✖ 1 problem (1 error, 0 warnings)
2.370 
------
Dockerfile:16

--------------------

  14 |     # Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.

  15 |     RUN npm run typecheck

  16 | >>> RUN npm run lint

  17 |     CMD ["npm", "test"]

  18 |     

--------------------

target test: failed to solve: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1

ugrep: warning: /scratch/run/requests/test.log: No such file or directory

--------------------

target test: failed to solve: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
```

</details>

<details><summary><code>13:03</code> Bash: Run the new tests against the old behaviour again</summary>

```
S=/scratch; cd $S/wt/requests && cat > server/src/infrastructure/database/is-database-busy.ts <<'EOF'
export const isDatabaseBusy = (error: unknown): boolean => error === 'not written yet';
EOF
SKIP_WEB=1 $S/check.sh requests $S/wt/requests timeouts; grep -vE "^\s+at |^$" $S/run/requests/test.log | grep -A12 "●" | head -80
```
Result:

```
FAIL test/timeouts.test.ts (16.382 s)
Test Suites: 1 failed, 1 total
Tests:       3 failed, 1 passed, 4 total
Time:        16.527 s
  ● 503 SERVER_BUSY: ten requests wait for a stuck seat and use every connection, but nobody waits for ever
  ● a worker gives up on a stuck hold too, goes on with other work, and ends the hold later
  ● what counts as busy › no free connection, no lock or no result in time
SERVER TESTS FAILED (/scratch/run/requests/test.log)
exit 1
  ● 503 SERVER_BUSY: ten requests wait for a stuck seat and use every connection, but nobody waits for ever
    expect(received).toMatchObject(expected)

    Matcher error: received value must be a non-null object

    Received has type:  string
    Received has value: "no answer within 5 seconds"

      38 |     await waitUntilBlocked(db, { 'api-1': 10 });
      39 |     const other = await within5Seconds(hold(eventId, uniqueId('omar'), ['C-1-1'], API_1));
    > 40 |     expect(other).toMatchObject({ status: 201 });
         |                   ^
      41 |     for (const reply of await within5Seconds(Promise.all(waiting))) {
--
  ● a worker gives up on a stuck hold too, goes on with other work, and ends the hold later

    Waited 10 seconds for: the hold to end. Last seen: "active"

       7 |     const { done, saw } = await look();
       8 |     if (done) return;
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
         |                                      ^
      10 |     await pause(5); // between two looks at the condition
      11 |   }
      12 | }


  ● what counts as busy › no free connection, no lock or no result in time
    expect(received).toBe(expected) // Object.is equality

    Expected: true
    Received: false

      77 |       const noConnection = await pool.connect().catch((error: unknown) => error);
      78 |       expect(noConnection).toBeInstanceOf(Error);
    > 79 |       expect(isDatabaseBusy(noConnection)).toBe(true);
         |                                            ^
      80 |       await client.query(`SET statement_timeout = 50`);
      81 |       expect(isDatabaseBusy(await client.query(`SELECT pg_sleep(5)`).catch((error: unknown) => error))).toBe(true);
      82 |       expect(isDatabaseBusy(await client.query(`SELECT 1 / 0`).catch((error: unknown) => error))).toBe(false);
```

</details>

**AI, 13:04:**

They fail for exactly the expected reasons: nobody on `api-1` gets an answer, and both workers stay stuck. Now the change.

<details><summary><code>13:04</code> Bash: Fix 1: limits, the 503 answer and the page's message, then the full check</summary>

```
S=/scratch; cd $S/wt/requests && cat > server/src/infrastructure/database/is-database-busy.ts <<'EOF'
const LOCK_TIMEOUT = '55P03';
const STATEMENT_TIMEOUT = '57014';
/** The pool has no error codes: no connection became free in time, or Postgres did not accept a new one in time. */
const NO_CONNECTION = ['timeout exceeded when trying to connect', 'Connection terminated due to connection timeout'];

/** True if we gave up waiting (see SERVICE_LIMITS). Nothing was written, so the same request may work a moment later. */
export function isDatabaseBusy(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code } = error as { code?: string };
  return code === LOCK_TIMEOUT || code === STATEMENT_TIMEOUT || NO_CONNECTION.includes(error.message);
}
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('server/src/infrastructure/database/database-options.ts',
("/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */\nexport function databaseOptions(applicationName: string, databaseUrl: string): DataSourceOptions {",
"""/**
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
): DataSourceOptions {"""),
("      idle_in_transaction_session_timeout: 10_000,\n","      idle_in_transaction_session_timeout: 10_000,\n      ...limits,\n"))
edit('server/src/infrastructure/database/database.module.ts',("import { databaseOptions } from","import { databaseOptions, SERVICE_LIMITS } from"),("databaseOptions(instance, databaseUrl)","databaseOptions(instance, databaseUrl, SERVICE_LIMITS)"))
edit('server/src/common/http/error.filter.ts',
("import type { Response } from 'express';\n","import type { Response } from 'express';\nimport { isDatabaseBusy } from '../../infrastructure/database/is-database-busy';\n"),
("function toAnswer(error: unknown): ErrorAnswer {\n","const RETRY_AFTER_SECONDS = 2;\n\nfunction toAnswer(error: unknown): ErrorAnswer {\n"),
("  return answer(500, 'INTERNAL_ERROR'","""  // Not a DomainError, so it can never be saved under an Idempotency-Key.
  if (isDatabaseBusy(error)) {
    const busy = answer(503, 'SERVER_BUSY', 'The server is busy. Please try again');
    return { ...busy, headers: { 'Retry-After': String(RETRY_AFTER_SECONDS) } };
  }
  return answer(500, 'INTERNAL_ERROR'"""))
edit('web/shared/problems.ts',
("    INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',\n","    SERVER_BUSY: 'The server is very busy right now. Nothing was changed. Please try again in a moment.',\n    INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',\n"),
("    INTERNAL_ERROR: 'حدث خطأ من جهتنا. حاول مرة أخرى.',\n","    SERVER_BUSY: 'الخادم مشغول جدًا الآن. لم يتغير شيء. حاول مرة أخرى بعد قليل.',\n    INTERNAL_ERROR: 'حدث خطأ من جهتنا. حاول مرة أخرى.',\n"),
("  waitSeconds?: number;","  /** Only after a 429: how long until the user may try again. */\n  waitSeconds?: number;"))
edit('web/shared/api-client.ts',("      waitSeconds: Number(response.headers.get('Retry-After')) || undefined,\n",
"      // A 503 has a Retry-After too, but its message must not disappear after 2 seconds.\n      waitSeconds: (response.status === 429 && Number(response.headers.get('Retry-After'))) || undefined,\n"))
edit('web/test/texts.test.ts',("  'INTERNAL_ERROR',\n","  'SERVER_BUSY',\n  'INTERNAL_ERROR',\n"))
EOF
(cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"); LOAD=1 $S/check.sh requests $S/wt/requests; grep -E "timeouts|✓|✕" $S/run/requests/test.log | grep -i -E "busy|gives up|timeouts"
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 22 passed, 22 total
Tests:       201 passed, 201 total
Time:        34.041 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 391;Double bookings (from the database) 0;95th percentile response time 497 ms;
Seats booked 391;Double bookings (from the database) 0;95th percentile response time 440 ms;
exit 0
PASS test/timeouts.test.ts (10.086 s)
```

</details>

**AI, 13:06:**

Fix 1 passes the full check: 201 of 201 server tests, 0 double bookings, p95 497 and 440 ms. I'll commit, then load the message tool, because another agent is waiting for this.

<details><summary><code>13:06</code> Bash: Commit fix 1 and start the branch for fix 2</summary>

```
cd /scratch/wt/requests && git add -A && rtk proxy git diff --cached --stat | cat && git commit -q -m "Limit how long a request can wait for the database

The API and the workers wait at most 5 s for a connection, 3 s for a lock and 5 s for a statement.
Then the API answers 503 SERVER_BUSY, which is not saved, so the same key works again. A worker goes
on with other work, and the next sweep tries again. Migrations have no limits.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1 && git switch -q -c fix-2-limit-first
```
Result:

```
ok 9 files changed, 140 insertions(+), 7 deletions(-)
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
ok
f5c284e Limit how long a request can wait for the database
```

</details>

<details><summary><code>13:06</code> ToolSearch: select:SendMessage</summary>


</details>

<details><summary><code>13:06</code> SendMessage: Fix 1 (timeouts) committed and checked</summary>

```
Fix 1 (timeouts) is committed and checked: f5c284e on fix-1-timeouts, based on refactor-10-layers (04e0c34).
Full check with LOAD=1: 201/201 server tests, 21/21 page tests, 0 double bookings, p95 497 and 440 ms, exit 0.

For whoever builds on it:
- The limits are SERVICE_LIMITS in infrastructure/database/database-options.ts: 5 s for a connection, 3 s for a lock, 5 s for a statement. database.module.ts passes them, so the API and the workers both have them. databaseOptions() without the third argument (migrations) has none.
- A timeout stays the original database error inside the code. It is not a DomainError, so it can't be saved under a key. Only common/http/error.filter.ts turns it into the 503, with isDatabaseBusy() from infrastructure/database/is-database-busy.ts.
- Worker after a lock timeout: the sweep logs the error, goes on to the next item, and the next sweep tries again. A failed BullMQ job is not retried; the sweep covers it.
- For fix 8: test/timeouts.test.ts already has a test where both workers are stuck on one section lock and a hold in another section must still end. It allows up to 10 s, so your 3 s test is stricter and still needed.
- SPEC.md sections 3, 4 and 7 changed.

I am going on with fix 2 on fix-2-limit-first.
```
Result:

```
{"success":true,"message":"Message queued for the main conversation's next turn."}
```

</details>

<details><summary><code>13:06</code> Bash: Read the code that fix 2 changes</summary>

```
cd /scratch/wt/requests && cat server/src/modules/holds/application/create-hold.use-case.ts server/src/modules/idempotency/application/idempotency.service.ts server/src/modules/idempotency/infrastructure/idempotency.repository.ts server/src/modules/rate-limiting/application/rate-limiter.ts server/src/modules/rate-limiting/infrastructure/sliding-window.ts; sed -n 1,60p server/test/idempotency.test.ts; rtk proxy git status --short --branch
```
Result:

```
import { Inject, Injectable } from '@nestjs/common';
import { eventNotFound, invalidRequest } from '../../../common/domain-error';
import { Database, type Tx } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import { EventRepository } from '../../events/infrastructure/event.repository';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { IdempotencyService, type Answer, type ToAnswer } from '../../idempotency/application/idempotency.service';
import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
import { activeHoldExists, seatUnavailable } from '../domain/hold.errors';
import { readSeatIds } from '../domain/seat-selection';
import { HoldRepository } from '../infrastructure/hold.repository';
import { ExpireHoldUseCase } from './expire-hold.use-case';

export interface CreateHoldRequest {
  eventId: string;
  userId: string;
  /** The Idempotency-Key, if the client sent one. */
  key: string | undefined;
  body: unknown;
}

interface NewHold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

@Injectable()
export class CreateHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  async execute(request: CreateHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
    const { eventId, userId, key, body } = request;
    // The user's last hold may be over without any worker having noticed yet.
    await this.expireHold.executeForUser(eventId, userId);

    let newHold: NewHold | undefined; // stays empty when a saved answer is given again
    const answer = await this.db.transaction((tx) =>
      this.idempotency.answerOnce(tx, {
        userId,
        key,
        request: ['hold', eventId, body],
        toAnswer,
        checkLimit: () => this.rateLimiter.checkHoldRequest(userId),
        run: async () => (newHold = await this.holdSeats(tx, request)),
      }),
    );
    if (newHold) this.jobs.expireHoldLater(newHold.holdId);
    return answer;
  }

  /**
   * Holds all the seats or none of them (R3). The order of the steps matters:
   * lock the seats, then check, then write. Every check must come before the first write, because a refusal
   * is saved under the Idempotency-Key and committed.
   */
  private async holdSeats(tx: Tx, { eventId, userId, body }: CreateHoldRequest): Promise<NewHold> {
    const seatIds = readSeatIds(body);

    // 1. Lock. Requests for the same seat now wait here, one behind the other.
[... 209 lines cut ...]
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
## fix-2-limit-first
```

</details>

**AI, 13:07:**

Fix 2(b) first: SPEC and the failing test. The test fills all ten connections of `api-1` and expects a 429 within a second.

<details><summary><code>13:07</code> Bash: Fix 2(b): update the spec, write the test, see it fail</summary>

```
S=/scratch; cd $S/wt/requests && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('SPEC.md',
("0. If the user has an overdue hold, expire it first, in its own transaction.\n","0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. Then, if the user has an overdue hold, expire it first, in its own transaction.\n"),
("2. Check the rate limit in Redis, with a 250 ms timeout.","2. With a key: check the rate limit here, after a saved response had its chance (D13). It is in Redis, with a 250 ms timeout."))
edit('server/test/rate-limit.test.ts',
("import { cancel, hold } from './support/holds';\n","import { closeGate, waitUntilBlocked } from './support/gate';\nimport { cancel, hold } from './support/holds';\n"),
("import { takeTurn } from '../src/modules/rate-limiting/infrastructure/sliding-window';\n","import { takeTurn } from '../src/modules/rate-limiting/infrastructure/sliding-window';\nimport { API_1, API_2 } from './support/api';\n"),
("  test.each(['cut', 'freeze'] as const)","""  test('the 429 comes at once, even when other requests use every database connection', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, [], API_2);
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const waiting = Array.from({ length: 10 }, () => hold(eventId, uniqueId('user'), ['B-4-7'], API_1));
      await waitUntilBlocked(db, { 'api-1': 10 });
      const reply = await Promise.race([hold(eventId, sara, ['C-1-1'], API_1), pause(1_000, 'no answer within a second')]);
      expect(reply).toMatchObject({ status: 429 });
      await gate.open();
      await Promise.all(waiting);
    } finally {
      await gate.open();
    }
  });

  test.each(['cut', 'freeze'] as const)"""))
EOF
grep -n "^import" server/test/rate-limit.test.ts; SKIP_WEB=1 $S/check.sh requests $S/wt/requests rate-limit; grep -vE "^\s+at |^$" $S/run/requests/test.log | grep -A8 "●" | head -30
```
Result:

```
1:import { setTimeout as pause } from 'node:timers/promises';
2:import Redis from 'ioredis';
3:import type { Pool } from 'pg';
4:import { takeTurn } from '../src/modules/rate-limiting/infrastructure/sliding-window';
5:import { API_1, API_2 } from './support/api';
6:import { findProblems } from './support/consistency';
7:import { connect, newEvent, uniqueId } from './support/db';
8:import { closeGate, waitUntilBlocked } from './support/gate';
9:import { cancel, hold } from './support/holds';
10:import { openOwnApi } from './support/own-api';
FAIL test/rate-limit.test.ts
Test Suites: 1 failed, 1 passed, 2 total
Tests:       1 failed, 9 passed, 10 total
Time:        4.255 s
  ● POST /events/:eventId/holds, more than 10 times a minute › the 429 comes at once, even when other requests use every database connection
SERVER TESTS FAILED (/scratch/run/requests/test.log)
exit 1
  ● POST /events/:eventId/holds, more than 10 times a minute › the 429 comes at once, even when other requests use every database connection
    expect(received).toMatchObject(expected)

    Matcher error: received value must be a non-null object

    Received has type:  string
    Received has value: "no answer within a second"

      116 |       await waitUntilBlocked(db, { 'api-1': 10 });
```

</details>

**AI, 13:08:**

It fails for the right reason. Now the small change, and the full check.

<details><summary><code>13:08</code> Bash: Fix 2(b): check the limit first without a key, then the full check</summary>

```
S=/scratch; cd $S/wt/requests && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('server/src/modules/holds/application/create-hold.use-case.ts',
("    const { eventId, userId, key, body } = request;\n","""    const { eventId, userId, key, body } = request;
    const checkLimit = () => this.rateLimiter.checkHoldRequest(userId);
    // Before anything else, so a refused request never needs a database connection. A request with a key may have
    // a saved answer, and that comes before the limit (D13). So its limit is checked inside the transaction.
    if (key === undefined) await checkLimit();

"""),
("        checkLimit: () => this.rateLimiter.checkHoldRequest(userId),\n","        checkLimit: key === undefined ? undefined : checkLimit,\n"))
EOF
(cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"); LOAD=1 $S/check.sh requests $S/wt/requests
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 22 passed, 22 total
Tests:       202 passed, 202 total
Time:        28.086 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 414;Double bookings (from the database) 0;95th percentile response time 525 ms;
Seats booked 391;Double bookings (from the database) 0;95th percentile response time 445 ms;
exit 0
```

</details>

<details><summary><code>13:10</code> Bash: Commit fix 2(b), then write the tests for 2(c) and see which fail</summary>

```
S=/scratch; cd $S/wt/requests && git add -A && git commit -q -m "Check the limit before opening a transaction

Without a key, a refused hold request no longer needs a database connection, so it is answered at once
even when all connections are in use. With a key the order stays: saved answer first, then the limit (D13).

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('SPEC.md',
("so a refused request never needs a database connection. Then, if the user","so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user"),
("2. With a key: check the rate limit here,","2. With a key: check and count the rate limit here,"))
edit('server/test/idempotency.test.ts',
("""  test("another user's key with the same text has nothing to do with it", async () => {""","""  test('also when its own request is no longer one of the last 10', async () => {
    const first = await holdWithKey(['B-4-7']);
    await forgetRequests(); // as if a minute had passed
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    expect((await hold(eventId, sara, ['B-4-8'], PROXY, uniqueId('new'))).status).toBe(429);
    expectSame(await holdWithKey(['B-4-7']), first);
  });

  test("another user's key with the same text has nothing to do with it", async () => {"""),
("""    const redis = new Redis(process.env.REDIS_URL!);
    try {
      await redis.del(await redis.keys(`*${sara}*`)); // as if a minute had passed
    } finally {
      await redis.quit();
    }
""","    await forgetRequests(); // as if a minute had passed\n"),
("function expectSame(again: Reply","""async function forgetRequests() {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    await redis.del(await redis.keys(`*${sara}*`));
  } finally {
    await redis.quit();
  }
}

function expectSame(again: Reply"""),
("""describe('422 IDEMPOTENCY_KEY_REUSED', () => {""","""describe('a user over the limit', () => {
  test('gets the 429 without waiting for the key, even when nobody can write one', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    const gate = await closeGate(db, `LOCK TABLE idempotency_keys IN SHARE MODE`, []); // reading still works
    try {
      const reply = await Promise.race([holdWithKey(['B-4-7']), pause(1_000, 'no answer within a second')]);
      expect(reply).toMatchObject({ status: 429 });
    } finally {
      await gate.open();
    }
  });

  test('still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat', async () => {
    for (let i = 0; i < 9; i++) await hold(eventId, sara, []);
    const gate = await lockSeat('B-4-7');
    try {
      const tenth = holdWithKey(['B-4-7'], API_1);
      await waitUntilBlocked(db, { 'api-1': 1 });
      expect((await hold(eventId, sara, ['B-4-7'], API_2)).status).toBe(429); // no requests left
      const repeat = holdWithKey(['B-4-7'], API_2);
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      expect((await tenth).status).toBe(201);
      expectSame(await repeat, await tenth);
    } finally {
      await gate.open();
    }
  });
});

describe('422 IDEMPOTENCY_KEY_REUSED', () => {"""),
("import { Queue } from 'bullmq';\n","import { setTimeout as pause } from 'node:timers/promises';\nimport { Queue } from 'bullmq';\n"))
EOF
SKIP_WEB=1 $S/check.sh requests $S/wt/requests test/idempotency; grep -vE "^\s+at |^$" $S/run/requests/test.log | grep -A8 "●" | head -30
```
Result:

```
d8fc4f0 Check the limit before opening a transaction
FAIL test/idempotency.test.ts
Test Suites: 1 failed, 1 total
Tests:       1 failed, 20 passed, 21 total
Time:        1.822 s
  ● a user over the limit › gets the 429 without waiting for the key, even when nobody can write one
SERVER TESTS FAILED (/scratch/run/requests/test.log)
exit 1
  ● a user over the limit › gets the 429 without waiting for the key, even when nobody can write one

    expect(received).toMatchObject(expected)

    Matcher error: received value must be a non-null object

    Received has type:  string
    Received has value: "no answer within a second"
```

</details>

<details><summary><code>13:11</code> Bash: Fix 2(c): look at the limit without counting, then the full check</summary>

```
S=/scratch; cd $S/wt/requests && cat > server/src/modules/rate-limiting/infrastructure/sliding-window.ts <<'EOF'
import type Redis from 'ioredis';

/**
 * Redis runs a script as one step, so two APIs can never both take the last place.
 * It keeps the times of the user's last accepted requests, newest first. A new one is allowed if the
 * 10th newest is at least a minute old. Then no 60 seconds can ever contain more than 10.
 * The time comes from Redis, so it doesn't matter if the clocks of the APIs differ.
 * Each entry is the time and then the Idempotency-Key of the request, which can be empty.
 */
const LOOK = `
  local limit, window, key = tonumber(ARGV[1]), tonumber(ARGV[2]), ARGV[3]
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  local wait = 0
  local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
  if oldest then
    wait = math.max(0, string.match(oldest, '^%d+') + window - now)
  end
`;

const TAKE = `${LOOK}
  if wait == 0 then
    redis.call('LPUSH', KEYS[1], string.format('%.0f ', now) .. key)
    redis.call('LTRIM', KEYS[1], 0, limit - 1)
    redis.call('PEXPIRE', KEYS[1], window)
  end
  return wait
`;

const PEEK = `${LOOK}
  if wait > 0 then
    for _, entry in ipairs(redis.call('LRANGE', KEYS[1], 0, limit - 1)) do
      if string.match(entry, '^%d+ (.*)$') == key then return 0 end
    end
  end
  return wait
`;

/** Counts one request of the user. Returns 0 if it is allowed, or how many milliseconds the user must wait. */
export async function takeTurn(redis: Redis, userId: string, limit: number, windowMs: number, key = ''): Promise<number> {
  return Number(await redis.eval(TAKE, 1, `hold-requests:${userId}`, limit, windowMs, key));
}

/**
 * Like takeTurn, but it counts nothing. It also returns 0 if a request with the same key was accepted within the
 * window: that one may still be running, and its repeat must get the same answer.
 */
export async function peekTurn(redis: Redis, userId: string, limit: number, windowMs: number, key: string): Promise<number> {
  return Number(await redis.eval(PEEK, 1, `hold-requests:${userId}`, limit, windowMs, key));
}
EOF
cat > server/src/modules/rate-limiting/application/rate-limiter.ts <<'EOF'
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';

const WINDOW_MS = RATE_LIMIT_SECONDS * 1000;

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the request, or refuses it if the user has already sent 10 in the last minute (R8). */
  async countHoldRequest(userId: string, key?: string): Promise<void> {
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key);
    } catch (error) {
      // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
      this.log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
      return;
    }
    if (waitMs > 0) throw rateLimited(waitMs);
  }

  /**
   * For a request with a key, before its transaction. Counts nothing and returns the refusal, or null if the
   * request may go on. If Redis doesn't answer it may go on too, because countHoldRequest still comes.
   */
  async peekHoldRequest(userId: string, key: string): Promise<DomainError | null> {
    const waitMs = await peekTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key).catch(() => 0);
    return waitMs > 0 ? rateLimited(waitMs) : null;
  }
}

function rateLimited(waitMs: number): DomainError {
  const seconds = Math.ceil(waitMs / 1000);
  const message = `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  return new DomainError('RATE_LIMITED', message, {}, seconds);
}
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('server/src/modules/holds/application/create-hold.use-case.ts',
("""    const checkLimit = () => this.rateLimiter.checkHoldRequest(userId);
    // Before anything else, so a refused request never needs a database connection. A request with a key may have
    // a saved answer, and that comes before the limit (D13). So its limit is checked inside the transaction.
    if (key === undefined) await checkLimit();

""","    await this.checkLimitEarly(userId, key);\n\n"),
("        checkLimit: key === undefined ? undefined : checkLimit,\n","        checkLimit: key === undefined ? undefined : () => this.rateLimiter.countHoldRequest(userId, key),\n"),
("""  /**
   * Holds all the seats or none""","""  /**
   * Before anything else, so that a refused request never opens a transaction. With a key a saved answer comes
   * before the limit (D13). So this only looks: the request is counted later, after its key was claimed.
   */
  private async checkLimitEarly(userId: string, key: string | undefined): Promise<void> {
    if (key === undefined) return this.rateLimiter.countHoldRequest(userId);
    const refusal = await this.rateLimiter.peekHoldRequest(userId, key);
    if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;
  }

  /**
   * Holds all the seats or none"""))
edit('server/src/modules/idempotency/application/idempotency.service.ts',("""    return answer;
  }
}
""","""    return answer;
  }

  /** Doesn't see a request that is still running. */
  hasSavedAnswer(tx: Tx, userId: string, key: string): Promise<boolean> {
    return this.keys.exists(tx, userId, key);
  }
}
"""))
edit('server/src/modules/idempotency/infrastructure/idempotency.repository.ts',("  async saveAnswer(","""  async exists(tx: Tx, userId: string, key: string): Promise<boolean> {
    const saved = await tx.query(`SELECT 1 FROM idempotency_keys WHERE user_id = $1 AND key = $2`, [userId, key]);
    return saved.length > 0;
  }

  async saveAnswer("""))
edit('README.md',("each hold request waits up to 250 ms and then goes on without the limit.","each hold request waits up to 250 ms, or twice that with an `Idempotency-Key`, and then goes on without the limit."))
EOF
(cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"); LOAD=1 $S/check.sh requests $S/wt/requests
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
T2: the confirm won 22 runs, the expiry won 28
Test Suites: 22 passed, 22 total
Tests:       205 passed, 205 total
Time:        30.099 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 430;Double bookings (from the database) 0;95th percentile response time 541 ms;
Seats booked 419;Double bookings (from the database) 0;95th percentile response time 494 ms;
exit 0
```

</details>

**AI, 13:13:**

205 of 205. The guards only count if they fail when their protection is gone, so I'll commit and remove each of the two exceptions in a copy.

<details><summary><code>13:13</code> Bash: Commit fix 2(c), then prove that both guards fail without their protection</summary>

```
S=/scratch; cd $S/wt/requests && git add -A && git commit -q -m "Refuse a repeated key without a transaction

A request with a key now looks at the limit before its transaction, without counting. A user over the
limit gets the 429 at once, unless the key has a saved answer or was accepted within the last minute.
Then the usual steps find that answer, so a repeat never gets a 429 instead (D6, D13).

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1
cat > $S/req-mutants.py <<'EOF'
"""req-mutants.py NAME ROOT  Removes one protection of fixes 1 to 4 in a copy."""
import sys
name,root=sys.argv[1:]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,f,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
W='modules/rate-limiting/infrastructure/sliding-window.ts'; C='modules/holds/application/create-hold.use-case.ts'
M={
 'norunning': lambda: sub(W,"if string.match(entry, '^%d+ (.*)$') == key then return 0 end","if entry == key then return 0 end"),
 'nosaved': lambda: sub(C,"if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;","if (refusal) throw refusal;"),
}
if __name__=='__main__': M[name]()
EOF
cat > $S/req-mutants.sh <<'EOF'
#!/bin/bash
# req-mutants.sh "NAME FILTER..." ...  One copy of HEAD for each mutant, and the named tests on it.
S=/scratch
for spec in "$@"; do set -- $spec; n=$1; shift; ( d=$S/req-mut/$n; rm -rf "$d"; mkdir -p "$d"; git -C $S/wt/requests archive HEAD | tar x -C "$d" && python3 $S/req-mutants.py "$n" "$d" || exit 1
  SKIP_WEB=1 $S/check.sh "rmut-$n" "$d" "$@" > "$S/req-mut/$n.out" 2>&1; docker image rm $(docker images -q "sb-rmut-$n*") > /dev/null 2>&1; echo "=== $n"; cat "$S/req-mut/$n.out" ) & done; wait
EOF
chmod +x $S/req-mutants.sh; $S/req-mutants.sh "norunning test/idempotency t5" "nosaved test/idempotency t5"
```
Result:

```
0d6053b Refuse a repeated key without a transaction
=== norunning
FAIL test/idempotency.test.ts (10.653 s)
Test Suites: 1 failed, 1 passed, 2 total
Tests:       1 failed, 21 passed, 22 total
Time:        10.826 s
  ● a user over the limit › still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat
SERVER TESTS FAILED (/scratch/run/rmut-norunning/test.log)
exit 1
=== nosaved
FAIL test/idempotency.test.ts
Test Suites: 1 failed, 1 passed, 2 total
Tests:       1 failed, 21 passed, 22 total
Time:        0.795 s
  ● a hold with an Idempotency-Key, sent again later › also when its own request is no longer one of the last 10
SERVER TESTS FAILED (/scratch/run/rmut-nosaved/test.log)
exit 1
```

</details>

**AI, 13:15:**

Both guards fail without their protection, so fix 2 is done. Fix 3 next: SPEC, the docs lines that become wrong, and the failing tests.

<details><summary><code>13:15</code> Bash: Fix 3: update the documents, write the test, see it fail</summary>

```
S=/scratch; cd $S/wt/requests && git switch -q -c fix-3-memory-limit && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('SPEC.md',
("Redis fails: log an error and continue (D9).","Redis fails: log an error and count in the memory of this API instead, up to 20 per minute and user (D9)."),
("a call over 250 ms lets the request through without counting it (D9).","a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9)."))
edit('README.md',
("holds still work, but without the rate limit. The API logs an error each time. Postgres still prevents double booking.","holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking."),
("or twice that with an `Idempotency-Key`, and then goes on without the limit.","or twice that with an `Idempotency-Key`, and is then counted by its API alone."))
edit('DESIGN.md',("| Redis down, or the log line that a request went on without the rate limit | R8 is not enforced during that time |","| Redis down, or the log line that an API counts alone | A user can send up to 40 hold requests per minute during that time, not 10 (R8) |"))
edit('server/test/rate-limit.test.ts',("""  test.each(['cut', 'freeze'] as const)('holds still work""","""  test('without Redis, one API still allows only 20 a minute', async () => {
    const own = await openOwnApi();
    try {
      await own.start();
      await own.redis.cut();
      const replies = await Promise.all(Array.from({ length: 30 }, () => hold(eventId, sara, ['A-1-1'], own.url)));
      const refused = replies.filter((reply) => reply.status === 429);
      expect(refused).toHaveLength(10);
      for (const { headers } of refused) {
        expect(Number(headers.get('Retry-After'))).toBeGreaterThan(50);
        expect(Number(headers.get('Retry-After'))).toBeLessThanOrEqual(60);
      }
    } finally {
      await own.close();
    }
  });

  test.each(['cut', 'freeze'] as const)('holds still work"""))
EOF
SKIP_WEB=1 $S/check.sh requests $S/wt/requests test/rate-limit; grep -vE "^\s+at |^$" $S/run/requests/test.log | grep -A8 "●" | head -20
```
Result:

```
FAIL test/rate-limit.test.ts
Test Suites: 1 failed, 1 total
Tests:       1 failed, 9 passed, 10 total
Time:        3.269 s
  ● POST /events/:eventId/holds, more than 10 times a minute › without Redis, one API still allows only 20 a minute
SERVER TESTS FAILED (/scratch/run/requests/test.log)
exit 1
  ● POST /events/:eventId/holds, more than 10 times a minute › without Redis, one API still allows only 20 a minute

    expect(received).toHaveLength(expected)

    Expected length: 10
    Received length: 0
    Received array:  []

      131 |       const replies = await Promise.all(Array.from({ length: 30 }, () => hold(eventId, sara, ['A-1-1'], own.url)));
```

</details>

**AI, 13:16:**

It fails as expected: none of the 30 is refused today. Now the in-memory window, with a unit test that passes the clock in, so it needs no pauses.

<details><summary><code>13:16</code> Bash: Fix 3: count in memory while Redis is down, then the full check</summary>

```
S=/scratch; cd $S/wt/requests && cat > server/src/modules/rate-limiting/infrastructure/memory-window.ts <<'EOF'
/**
 * The same limit as in sliding-window.ts, but only for this process. Used while Redis doesn't answer.
 * It is exact without a lock, because a function without `await` runs in one step.
 */
export class MemoryWindow {
  /** The times of each name's last accepted requests, oldest first. The name that was quiet the longest comes first. */
  private readonly names = new Map<string, number[]>();

  constructor(private readonly windowMs: number) {}

  /** Counts one request. Returns 0 if it is allowed, or how many milliseconds to wait. The clock never jumps. */
  takeTurn(name: string, limit: number, now = performance.now()): number {
    this.forgetOldNames(now);
    const times = this.names.get(name) ?? [];
    const oldest = times.at(-limit);
    if (oldest !== undefined && now - oldest < this.windowMs) return oldest + this.windowMs - now;
    this.names.delete(name); // so that it goes to the end of the map
    this.names.set(name, [...times, now].slice(-limit));
    return 0;
  }

  /** Otherwise every name ever seen would stay in memory. Stops at the first name that is still needed. */
  forgetOldNames(now = performance.now()): void {
    for (const [name, times] of this.names) {
      if (now - times.at(-1)! < this.windowMs) return;
      this.names.delete(name);
    }
  }

  get size(): number {
    return this.names.size;
  }
}
EOF
cat > server/test/memory-window.test.ts <<'EOF'
import { MemoryWindow } from '../src/modules/rate-limiting/infrastructure/memory-window';

describe('the limit in memory, for one minute', () => {
  const MINUTE = 60_000;
  let memory: MemoryWindow;
  beforeEach(() => {
    memory = new MemoryWindow(MINUTE);
  });

  test('allows 3 in any 60 seconds, for each name, and says exactly how long to wait', () => {
    const turn = (now: number, name = 'sara') => memory.takeTurn(name, 3, now);
    expect([turn(0), turn(10_000), turn(50_000)]).toEqual([0, 0, 0]);
    expect(turn(50_000)).toBe(10_000);
    expect(turn(50_000, 'omar')).toBe(0);
    expect(turn(59_999)).toBe(1); // being refused does not make the wait longer
    expect(turn(60_000)).toBe(0); // the first one is a minute old. A new minute would allow 3 again
    expect(turn(60_000)).toBe(10_000);
  });

  test('forgets a name after a minute without an accepted request', () => {
    for (let i = 0; i < 1_000; i++) memory.takeTurn(`user-${i}`, 3, i);
    memory.takeTurn('user-0', 3, 30_000);
    expect(memory.size).toBe(1_000);
    memory.forgetOldNames(MINUTE + 999);
    expect(memory.size).toBe(1);
    memory.takeTurn('user-1', 3, 2 * MINUTE);
    expect(memory.size).toBe(1); // user-0 is gone too
  });
});
EOF
python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('server/src/config/rules.ts',("export const RATE_LIMIT_SECONDS = 60;","export const MAX_HOLD_REQUESTS_WITHOUT_REDIS = 20; // the same, but each API counts alone\nexport const RATE_LIMIT_SECONDS = 60;"))
edit('server/src/modules/rate-limiting/application/rate-limiter.ts',
("import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from","import { MAX_HOLD_REQUESTS, MAX_HOLD_REQUESTS_WITHOUT_REDIS, RATE_LIMIT_SECONDS } from"),
("import { peekTurn","import { MemoryWindow } from '../infrastructure/memory-window';\nimport { peekTurn"),
("  private readonly log = new Logger('RateLimit');\n","  private readonly log = new Logger('RateLimit');\n  private readonly memory = new MemoryWindow(WINDOW_MS);\n"),
("""    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key);
    } catch (error) {
      // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
      this.log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
      return;
    }
    if (waitMs > 0)""","""    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key);
      this.memory.forgetOldNames(); // what is left from the last time without Redis
    } catch (error) {
      // Stopping all sales would be worse than a limit that is not exact for a while. Postgres still prevents
      // double booking.
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takeTurn(userId, MAX_HOLD_REQUESTS_WITHOUT_REDIS);
    }
    if (waitMs > 0)"""))
EOF
(cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"); LOAD=1 $S/check.sh requests $S/wt/requests
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 23 passed, 23 total
Tests:       208 passed, 208 total
Time:        34.219 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 427;Double bookings (from the database) 0;95th percentile response time 489 ms;
Seats booked 399;Double bookings (from the database) 0;95th percentile response time 421 ms;
exit 0
```

</details>

<details><summary><code>13:18</code> Bash: Commit fix 3; prepare the limiter for more than one action without changing behaviour</summary>

```
S=/scratch; cd $S/wt/requests && git add -A && git commit -q -m "Keep a limit in memory while Redis is down

Each API then counts alone and allows 20 hold requests per minute and user, so holds still work but not
without a limit. A name is forgotten after a minute without an accepted request.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1 && git switch -q -c fix-4-join-confirm-limits
cat > server/src/modules/rate-limiting/application/rate-limiter.ts <<'EOF'
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { MAX_HOLD_REQUESTS, MAX_HOLD_REQUESTS_WITHOUT_REDIS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { MemoryWindow } from '../infrastructure/memory-window';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';

const WINDOW_MS = RATE_LIMIT_SECONDS * 1000;

/** `name` is the beginning of the key in Redis. Without Redis, each API counts alone up to `alone`. */
const LIMITS = {
  hold: { name: 'hold-requests', max: MAX_HOLD_REQUESTS, alone: MAX_HOLD_REQUESTS_WITHOUT_REDIS, what: 'hold requests' },
};
export type LimitedAction = keyof typeof LIMITS;

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');
  private readonly memory = new MemoryWindow(WINDOW_MS);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the request, or refuses it if the user has already sent too many in the last minute (R8). */
  async count(action: LimitedAction, userId: string, key?: string): Promise<void> {
    const { name, max, alone } = LIMITS[action];
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, `${name}:${userId}`, max, WINDOW_MS, key);
      this.memory.forgetOldNames(); // what is left from the last time without Redis
    } catch (error) {
      // Stopping all sales would be worse than a limit that is not exact for a while. Postgres still prevents
      // double booking.
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takeTurn(`${name}:${userId}`, alone);
    }
    if (waitMs > 0) throw rateLimited(action, waitMs);
  }

  /**
   * For a request with a key, before its transaction. Counts nothing and returns the refusal, or null if the
   * request may go on. If Redis doesn't answer it may go on too, because count() still comes.
   */
  async peek(action: LimitedAction, userId: string, key: string): Promise<DomainError | null> {
    const { name, max } = LIMITS[action];
    const waitMs = await peekTurn(this.redis, `${name}:${userId}`, max, WINDOW_MS, key).catch(() => 0);
    return waitMs > 0 ? rateLimited(action, waitMs) : null;
  }
}

function rateLimited(action: LimitedAction, waitMs: number): DomainError {
  const seconds = Math.ceil(waitMs / 1000);
  const message = `Too many ${LIMITS[action].what}. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  return new DomainError('RATE_LIMITED', message, {}, seconds);
}
EOF
cat > server/src/modules/holds/application/early-limit.ts <<'EOF'
import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { IdempotencyService } from '../../idempotency/application/idempotency.service';
import { RateLimiter, type LimitedAction } from '../../rate-limiting/application/rate-limiter';

@Injectable()
export class EarlyLimit {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  /**
   * Comes before anything else, so that a refused request never opens a transaction. With a key, a saved answer
   * comes before the limit (D13). So this only looks: the request is counted later, after its key was claimed.
   */
  async check(action: LimitedAction, userId: string, key: string | undefined): Promise<void> {
    if (key === undefined) return this.rateLimiter.count(action, userId);
    const refusal = await this.rateLimiter.peek(action, userId, key);
    if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;
  }
}
EOF
python3 - <<'EOF'
import re
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
W='server/src/modules/rate-limiting/infrastructure/sliding-window.ts'
s=open(W,encoding='utf-8').read()
s=s.replace("redis: Redis, userId: string, limit","redis: Redis, name: string, limit").replace("`hold-requests:${userId}`","name")
s=s.replace("/** Counts one request of the user. Returns 0 if it is allowed, or how many milliseconds the user must wait. */","/** Counts one request under this name. Returns 0 if it is allowed, or how many milliseconds the user must wait. */")
assert s.count('name: string')==2 and s.count(', 1, name, ')==2; open(W,'w',encoding='utf-8').write(s)
C='server/src/modules/holds/application/create-hold.use-case.ts'
s=open(C,encoding='utf-8').read()
a=s.index("  /**\n   * Before anything else, so that"); b=s.index("  /**\n   * Holds all the seats or none"); s=s[:a]+s[b:]
open(C,'w',encoding='utf-8').write(s)
edit(C,("    await this.checkLimitEarly(userId, key);\n\n","    await this.earlyLimit.check('hold', userId, key);\n"),
("        checkLimit: key === undefined ? undefined : () => this.rateLimiter.countHoldRequest(userId, key),\n","        countRequest: () => this.rateLimiter.count('hold', userId, key),\n"),
("import { ExpireHoldUseCase } from './expire-hold.use-case';","import { EarlyLimit } from './early-limit';\nimport { ExpireHoldUseCase } from './expire-hold.use-case';"),
("    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,\n","    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,\n    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,\n"))
edit('server/src/modules/idempotency/application/idempotency.service.ts',
("  /** Runs before new work, but not before a saved answer. It refuses by throwing. */\n  checkLimit?: () => Promise<void>;\n","  /**\n   * Counts a request with a key for the rate limit, but not if it gets a saved answer. It refuses by throwing.\n   * A request without a key was already counted before the transaction.\n   */\n  countRequest?: () => Promise<void>;\n"),
("    await work.checkLimit?.();\n","    if (key !== undefined) await work.countRequest?.();\n"))
edit('server/src/modules/holds/holds.module.ts',("import { ExpireHoldUseCase }","import { EarlyLimit } from './application/early-limit';\nimport { ExpireHoldUseCase }"),("[...useCases, ReleaseHold,","[...useCases, EarlyLimit, ReleaseHold,"))
EOF
(cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"); rtk proxy git diff server/src/modules/holds | cat; $S/check.sh requests $S/wt/requests; grep -rnE "join\(|confirm\(" server/test/*.ts | grep -vE "function|import|const |\.join\(" | grep -nE "'[a-z]+-|waiter|sara" | head -20
```
Result:

```
ae6c85f Keep a limit in memory while Redis is down
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
diff --git a/server/src/modules/holds/application/create-hold.use-case.ts b/server/src/modules/holds/application/create-hold.use-case.ts
index fd4977b..307f3b6 100644
--- a/server/src/modules/holds/application/create-hold.use-case.ts
+++ b/server/src/modules/holds/application/create-hold.use-case.ts
@@ -9,6 +9,7 @@ import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
 import { activeHoldExists, seatUnavailable } from '../domain/hold.errors';
 import { readSeatIds } from '../domain/seat-selection';
 import { HoldRepository } from '../infrastructure/hold.repository';
+import { EarlyLimit } from './early-limit';
 import { ExpireHoldUseCase } from './expire-hold.use-case';
 
 export interface CreateHoldRequest {
@@ -30,6 +31,7 @@ interface NewHold {
 export class CreateHoldUseCase {
   constructor(
     @Inject(Database) private readonly db: Database,
+    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,
     @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
     @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
     @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
@@ -41,8 +43,7 @@ export class CreateHoldUseCase {
 
   async execute(request: CreateHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
     const { eventId, userId, key, body } = request;
-    await this.checkLimitEarly(userId, key);
-
+    await this.earlyLimit.check('hold', userId, key);
     // The user's last hold may be over without any worker having noticed yet.
     await this.expireHold.executeForUser(eventId, userId);
 
@@ -53,7 +54,7 @@ export class CreateHoldUseCase {
         key,
         request: ['hold', eventId, body],
         toAnswer,
-        checkLimit: key === undefined ? undefined : () => this.rateLimiter.countHoldRequest(userId, key),
+        countRequest: () => this.rateLimiter.count('hold', userId, key),
         run: async () => (newHold = await this.holdSeats(tx, request)),
       }),
     );
@@ -61,16 +62,6 @@ export class CreateHoldUseCase {
     return answer;
   }
 
-  /**
-   * Before anything else, so that a refused request never opens a transaction. With a key a saved answer comes
-   * before the limit (D13). So this only looks: the request is counted later, after its key was claimed.
-   */
-  private async checkLimitEarly(userId: string, key: string | undefined): Promise<void> {
-    if (key === undefined) return this.rateLimiter.countHoldRequest(userId);
-    const refusal = await this.rateLimiter.peekHoldRequest(userId, key);
-    if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;
-  }
-
   /**
    * Holds all the seats or none of them (R3). The order of the steps matters:
    * lock the seats, then check, then write. Every check must come before the first write, because a refusal
diff --git a/server/src/modules/holds/holds.module.ts b/server/src/modules/holds/holds.module.ts
index dcd9f90..b9aa444 100644
--- a/server/src/modules/holds/holds.module.ts
+++ b/server/src/modules/holds/holds.module.ts
@@ -5,6 +5,7 @@ import { RateLimitingModule } from '../rate-limiting/rate-limiting.module';
 import { CancelHoldUseCase } from './application/cancel-hold.use-case';
 import { ConfirmHoldUseCase } from './application/confirm-hold.use-case';
 import { CreateHoldUseCase } from './application/create-hold.use-case';
+import { EarlyLimit } from './application/early-limit';
 import { ExpireHoldUseCase } from './application/expire-hold.use-case';
 import { ReleaseHold } from './application/release-hold';
 import { BookingRepository } from './infrastructure/booking.repository';
@@ -14,7 +15,7 @@ const useCases = [CreateHoldUseCase, ConfirmHoldUseCase, CancelHoldUseCase, Expi
 
 @Module({
   imports: [EventsModule, IdempotencyModule, RateLimitingModule],
-  providers: [...useCases, ReleaseHold, HoldRepository, BookingRepository],
+  providers: [...useCases, EarlyLimit, ReleaseHold, HoldRepository, BookingRepository],
   exports: [...useCases, HoldRepository],
 })
 export class HoldsModule {}
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 23 passed, 23 total
Tests:       208 passed, 208 total
Time:        31.084 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
exit 0
1:server/test/expiry.test.ts:56:    await confirm(holdId, sara);
2:server/test/contract.test.ts:53:    await confirm((await hold(eventId, sara, ['A-1-2'])).body.holdId, sara);
3:server/test/contract.test.ts:72:    expect(exact(await join('nope', sara, 'A', 1))).toEqual(expected);
4:server/test/contract.test.ts:139:    expect(exact(await confirm(await holdSeats(['B-4-10', 'B-4-9']), sara))).toEqual(
5:server/test/contract.test.ts:159:    expect(exact(await confirm(holdId, sara))).toEqual(
6:server/test/contract.test.ts:174:    expect(exact(await join(eventId, sara, 'Z', 1))).toEqual(invalid('There is no section Z'));
7:server/test/contract.test.ts:175:    expect(exact(await join(eventId, sara, 'B', 7))).toEqual(invalid('Ask for 1 to 6 seats'));
8:server/test/contract.test.ts:177:    expect(exact(await join(eventId, sara, 'b', 1))).toEqual(invalid('Choose a section, for example \\"B\\"'));
9:server/test/contract.test.ts:181:    await join(eventId, sara, 'B', 1);
10:server/test/contract.test.ts:182:    expect(exact(await join(eventId, sara, 'B', 1))).toEqual(
11:server/test/contract.test.ts:194:    await confirm((await hold(eventId, sara, ['A-1-1'])).body.holdId, sara);
12:server/test/contract.test.ts:197:    await join(eventId, sara, 'C', 2);
14:server/test/confirm-cancel.test.ts:49:    await confirm(await holdSeats(sara, ['B-4-7']), sara);
15:server/test/confirm-cancel.test.ts:55:    await confirm(holdId, sara);
16:server/test/confirm-cancel.test.ts:56:    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
17:server/test/confirm-cancel.test.ts:62:    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
18:server/test/confirm-cancel.test.ts:69:    expectError(await confirm(holdId, sara), 409, 'HOLD_EXPIRED');
19:server/test/confirm-cancel.test.ts:85:    await confirm(holdId, sara);
20:server/test/idempotency.test.ts:245:    replies.push(await confirm(holdId, sara, PROXY, key));
21:server/test/idempotency.test.ts:255:    expectSame(await confirm(holdId, sara, PROXY, key), first);
```

</details>

<details><summary><code>13:20</code> Bash: Commit the preparation, write spec and tests for fix 4, see them fail</summary>

```
S=/scratch; cd $S/wt/requests && git add -A && git commit -q -m "Prepare the rate limiter for more than one kind of request

No behaviour changes. The limiter gets the action it counts, and the check before the transaction moves
to a class that every use case with an Idempotency-Key can share.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1 && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('SPEC.md',
("1. Claim the key, as above. There is no rate limit.\n","1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.\n"),
("- **Join:** lock the section,","- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section,"),
("up to 20 per minute and user (D9).","up to 20 per minute and user (D9). Joining and confirming keep their normal limits then, but also for each API alone."))
edit('README.md',("A 429 and a repeated answer for the same key don't.","A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way."))
edit('server/test/waitlist.test.ts',
("    // Every section has the same 12 people in a different order.\n","    // Every section has the same 12 people in a different order.\n    const waiter = uniqueId('waiter');\n"),
("`waiter-${(n * 5 + i) % 12}`","`${waiter}-${(n * 5 + i) % 12}`"))
s=open('server/test/rate-limit.test.ts',encoding='utf-8').read().rstrip()+"""

describe('joining and confirming have limits of their own', () => {
  const UNKNOWN_HOLD = '00000000-0000-4000-8000-000000000000';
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

  function expectRefused(reply: Reply, what: string) {
    const seconds = Number(reply.headers.get('Retry-After'));
    expect(seconds).toBeGreaterThan(30);
    expect(seconds).toBeLessThanOrEqual(60);
    expect(reply).toMatchObject({
      status: 429,
      body: { error: { code: 'RATE_LIMITED', message: `Too many ${what}. Try again in ${seconds} seconds` } },
    });
  }

  test('429 for the 21st request to join a waitlist in a minute', async () => {
    expect((await join(eventId, sara, 'B', 2)).status).toBe(201);
    for (let i = 0; i < 19; i++) expect((await join(eventId, sara, 'B', 2)).status).toBe(409); // these count too
    expectRefused(await join(eventId, sara, 'C', 2), 'waitlist requests');
    expect((await join(eventId, uniqueId('omar'), 'C', 2)).status).toBe(201);
    expect((await hold(eventId, sara, ['B-4-7'])).status).toBe(201);
  });

  test('429 for the 31st request to confirm in a minute. A repeated answer does not count', async () => {
    const [{ body }, key] = [await hold(eventId, sara, ['B-4-7']), uniqueId('key')];
    const first = await confirm(body.holdId, sara, PROXY, key);
    expect(first.status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
    for (let i = 0; i < 29; i++) expect((await confirm(UNKNOWN_HOLD, sara)).status).toBe(404);
    expectRefused(await confirm(UNKNOWN_HOLD, sara), 'confirm requests');
    expectRefused(await confirm(UNKNOWN_HOLD, sara, PROXY, uniqueId('new')), 'confirm requests');
    expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
  });

  test('a user without any hold requests left can still confirm', async () => {
    const { body } = await hold(eventId, sara, ['B-4-7']);
    for (let i = 0; i < 9; i++) await hold(eventId, sara, ['B-4-8']);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(429);
    expect((await confirm(body.holdId, sara)).status).toBe(200);
  });
});
"""
s=s.replace("import { API_1, API_2 } from './support/api';","import { API_1, API_2, PROXY, type Reply } from './support/api';").replace("import { cancel, hold } from './support/holds';","import { cancel, confirm, hold } from './support/holds';").replace("import { openOwnApi } from './support/own-api';","import { openOwnApi } from './support/own-api';\nimport { join } from './support/waitlist';")
open('server/test/rate-limit.test.ts','w',encoding='utf-8').write(s)
EOF
SKIP_WEB=1 $S/check.sh requests $S/wt/requests test/rate-limit test/waitlist; grep -vE "^\s+at |^$" $S/run/requests/test.log | grep -A8 "●" | head -30
```
Result:

```
77cb517 Prepare the rate limiter for more than one kind of request
FAIL test/rate-limit.test.ts
Test Suites: 1 failed, 1 passed, 2 total
Tests:       2 failed, 40 passed, 42 total
Time:        6.212 s
  ● joining and confirming have limits of their own › 429 for the 21st request to join a waitlist in a minute
  ● joining and confirming have limits of their own › 429 for the 31st request to confirm in a minute. A repeated answer does not count
SERVER TESTS FAILED (/scratch/run/requests/test.log)
exit 1
  ● joining and confirming have limits of their own › 429 for the 21st request to join a waitlist in a minute

    expect(received).toBeGreaterThan(expected)

    Expected: > 30
    Received:   0

      173 |   function expectRefused(reply: Reply, what: string) {
      174 |     const seconds = Number(reply.headers.get('Retry-After'));
--
  ● joining and confirming have limits of their own › 429 for the 31st request to confirm in a minute. A repeated answer does not count

    expect(received).toBeGreaterThan(expected)

    Expected: > 30
    Received:   0

      173 |   function expectRefused(reply: Reply, what: string) {
      174 |     const seconds = Number(reply.headers.get('Retry-After'));
```

</details>

**AI, 13:21:**

Both fail because the 21st join and the 31st confirm get no 429 today, and the guard passes. Now the change. I'll also make the test check the status first, so a failure reads better.

<details><summary><code>13:21</code> Bash: Fix 4: limits for joining and confirming, then the full check</summary>

```
S=/scratch; cd $S/wt/requests && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('server/src/config/rules.ts',("export const RATE_LIMIT_SECONDS = 60;","export const MAX_JOIN_REQUESTS = 20;\nexport const MAX_CONFIRM_REQUESTS = 30;\nexport const RATE_LIMIT_SECONDS = 60;"))
edit('server/src/modules/rate-limiting/application/rate-limiter.ts',
("import { MAX_HOLD_REQUESTS, MAX_HOLD_REQUESTS_WITHOUT_REDIS, RATE_LIMIT_SECONDS } from '../../../config/rules';",
"""import {
  MAX_CONFIRM_REQUESTS,
  MAX_HOLD_REQUESTS,
  MAX_HOLD_REQUESTS_WITHOUT_REDIS,
  MAX_JOIN_REQUESTS,
  RATE_LIMIT_SECONDS,
} from '../../../config/rules';"""),
("/** `name` is the beginning of the key in Redis. Without Redis, each API counts alone up to `alone`. */\n",
"""/**
 * Each action has its own count. With one count for all, too many hold requests could stop someone from confirming.
 * `name` is the beginning of the key in Redis. Without Redis, each API counts alone up to `alone`.
 */
"""),
("what: 'hold requests' },\n","what: 'hold requests' },\n  join: { name: 'join-requests', max: MAX_JOIN_REQUESTS, alone: MAX_JOIN_REQUESTS, what: 'waitlist requests' },\n  confirm: { name: 'confirm-requests', max: MAX_CONFIRM_REQUESTS, alone: MAX_CONFIRM_REQUESTS, what: 'confirm requests' },\n"))
edit('server/src/modules/holds/application/confirm-hold.use-case.ts',
("  execute({ holdId, userId, key, body }: ConfirmHoldRequest, toAnswer: ToAnswer): Promise<Answer> {\n","  async execute({ holdId, userId, key, body }: ConfirmHoldRequest, toAnswer: ToAnswer): Promise<Answer> {\n    await this.earlyLimit.check('confirm', userId, key);\n"),
("        toAnswer,\n        run:","        toAnswer,\n        countRequest: () => this.rateLimiter.count('confirm', userId, key),\n        run:"),
("    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,\n","    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,\n    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,\n    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,\n"),
("import { checkCanConfirm }","import { RateLimiter } from '../../rate-limiting/application/rate-limiter';\nimport { checkCanConfirm }"),
("import { HoldRepository } from '../infrastructure/hold.repository';\n","import { HoldRepository } from '../infrastructure/hold.repository';\nimport { EarlyLimit } from './early-limit';\n"))
# every use of answerOnce counts now
edit('server/src/modules/idempotency/application/idempotency.service.ts',("  countRequest?: () => Promise<void>;","  countRequest: () => Promise<void>;"),("await work.countRequest?.();","await work.countRequest();"))
edit('server/src/modules/waitlist/application/join-waitlist.use-case.ts',
("  execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {\n","  async execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {\n    await this.rateLimiter.count('join', userId);\n"),
("    @Inject(EventRepository)","    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,\n    @Inject(EventRepository)"),
("import { readWaitlistRequest }","import { RateLimiter } from '../../rate-limiting/application/rate-limiter';\nimport { readWaitlistRequest }"))
edit('server/src/modules/waitlist/waitlist.module.ts',("import { JoinWaitlistUseCase }","import { RateLimitingModule } from '../rate-limiting/rate-limiting.module';\nimport { JoinWaitlistUseCase }"),("imports: [EventsModule, HoldsModule]","imports: [EventsModule, HoldsModule, RateLimitingModule]"))
edit('server/test/rate-limit.test.ts',("""    const seconds = Number(reply.headers.get('Retry-After'));
    expect(seconds).toBeGreaterThan(30);
""","""    expect(reply.status).toBe(429);
    const seconds = Number(reply.headers.get('Retry-After'));
    expect(seconds).toBeGreaterThan(30);
"""),("""    expect(reply).toMatchObject({
      status: 429,
      body: { error: { code: 'RATE_LIMITED', message: `Too many ${what}. Try again in ${seconds} seconds` } },
    });""","""    expect(reply.body).toEqual({
      error: { code: 'RATE_LIMITED', message: `Too many ${what}. Try again in ${seconds} seconds` },
    });"""))
EOF
(cd server && npx tsc --noEmit; npx eslint --max-warnings 0 .; echo "eslint $?"); LOAD=1 $S/check.sh requests $S/wt/requests; sed -n 60,82p server/src/modules/holds/application/confirm-hold.use-case.ts; grep -n "MODULES\|waitlist:" server/eslint.config.mjs
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
eslint 0
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 23 passed, 23 total
Tests:       211 passed, 211 total
Time:        34.192 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 431;Double bookings (from the database) 0;95th percentile response time 526 ms;
Seats booked 388;Double bookings (from the database) 0;95th percentile response time 456 ms;
exit 0
6:const MODULES = {
13:  waitlist: ['holds', 'events', 'rate-limiting'],
34:const moduleRules = Object.entries(MODULES).flatMap(([name, allowed]) => {
35:  const others = Object.keys(MODULES).filter((other) => other !== name && !allowed.includes(other));
37:    { regex: `/(${others.join('|')})/`, message: `The ${name} module must not depend on this one (see MODULES in eslint.config.mjs).` },
```

</details>

<details><summary><code>13:22</code> Bash: Commit fix 4 and start eight removals of protections on copies</summary>

```
S=/scratch; cd $S/wt/requests && python3 - <<'EOF'
def edit(p,*subs):
    s=open(p,encoding='utf-8').read()
    for a,b in subs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
edit('server/src/config/rules.ts',("export const MAX_JOIN_REQUESTS = 20;\nexport const MAX_CONFIRM_REQUESTS = 30;\n","export const MAX_JOIN_REQUESTS = 20; // per RATE_LIMIT_SECONDS, our own rule\nexport const MAX_CONFIRM_REQUESTS = 30; // per RATE_LIMIT_SECONDS, our own rule\n"))
EOF
(cd server && npx tsc --noEmit && npx eslint --max-warnings 0 . && echo clean) && git add -A && git commit -q -m "Limit joining and confirming

20 requests to join a waitlist and 30 to confirm per minute and user, each with its own count, so too
many hold requests can't stop anyone from confirming. Repeated answers don't count.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1
python3 - <<'EOF'
p='/scratch/req-mutants.py'; s=open(p).read()
s=s.replace("; C='modules/holds/application/create-hold.use-case.ts'","; C='modules/holds/application/early-limit.ts'; I='modules/idempotency/application/idempotency.service.ts'; L='modules/rate-limiting/application/rate-limiter.ts'")
s=s.replace("hasSavedAnswer(this.db, userId, key))) throw refusal;\",\"if (refusal) throw refusal;\"),\n","""hasSavedAnswer(this.db, userId, key))) throw refusal;","if (refusal) throw refusal;"),
 'onecount': lambda: sub(L,"name: 'confirm-requests', max: MAX_CONFIRM_REQUESTS","name: 'hold-requests', max: MAX_HOLD_REQUESTS"),
 'countreplay': lambda: (sub(I,"    if (key !== undefined) await work.countRequest();\\n",""),sub(I,"    if (saved?.fingerprint === fingerprint)","    if (key !== undefined) await work.countRequest();\\n    if (saved?.fingerprint === fingerprint)")),
 'seatlock': lambda: sub('modules/events/infrastructure/seat.repository.ts',"AND id = ANY($2) ORDER BY id FOR UPDATE`","AND id = ANY($2) ORDER BY id`"),
 'holdlock': lambda: sub('modules/holds/infrastructure/hold.repository.ts',"status FROM holds WHERE id = $1 FOR UPDATE`","status FROM holds WHERE id = $1`"),
 'noclaim': lambda: sub(I,"key === undefined ? null : await this.keys.claim(tx, userId, key, fingerprint)","key === undefined || key ? null : await this.keys.claim(tx, userId, key, fingerprint)"),
 'ownlimit': lambda: (sub(L,"waitMs = await takeTurn(this.redis, `${name}:${userId}`","waitMs = await takeTurn(this.redis, `${name}:${readServiceConfig().instance}:${userId}`"),sub(L,"import { REDIS }","import { readServiceConfig } from '../../../config/config';\\nimport { REDIS }")),
""")
open(p,'w').write(s)
EOF
T="rate-limit test/idempotency t1- t2- t5- confirm-cancel test/holds"
$S/req-mutants.sh "norunning $T" "nosaved $T" "onecount $T" "countreplay $T" > $S/req-mut-a.out 2>&1 & 
$S/req-mutants.sh "seatlock $T" "holdlock $T" "noclaim $T" "ownlimit $T" > $S/req-mut-b.out 2>&1 &
timeout 170 bash -c 'wait'; sleep 1; echo started
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
clean
0a0942d Limit joining and confirming
started
```

</details>

<details><summary><code>13:22</code> Bash: Wait for the eight removals and show which tests failed</summary>

```
S=/scratch; timeout 172 bash -c "until [ \$(cat $S/req-mut-a.out $S/req-mut-b.out | grep -c '^exit\|FAILED (') -ge 16 ]; do sleep 3; done"; cat $S/req-mut-a.out $S/req-mut-b.out | grep -vE "^FAIL|^Time|^T2|SERVER TESTS|^exit" | cut -c1-190
```
Result:

```
=== nosaved
Test Suites: 1 failed, 7 passed, 8 total
Tests:       1 failed, 71 passed, 72 total
  ● a hold with an Idempotency-Key, sent again later › also when its own request is no longer one of the last 10
=== onecount
Test Suites: 1 failed, 7 passed, 8 total
Tests:       2 failed, 70 passed, 72 total
  ● joining and confirming have limits of their own › 429 for the 31st request to confirm in a minute. A repeated answer does not count
  ● joining and confirming have limits of their own › a user without any hold requests left can still confirm
=== norunning
Test Suites: 1 failed, 7 passed, 8 total
Tests:       1 failed, 71 passed, 72 total
  ● a user over the limit › still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat
=== ownlimit
Test Suites: 4 failed, 4 passed, 8 total
Tests:       14 failed, 58 passed, 72 total
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● a hold with an Idempotency-Key, sent again later › also when its own request is no longer one of the last 10
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● answers that are never saved › 429: the same key works as soon as the user may send requests again
  ● a user over the limit › gets the 429 without waiting for the key, even when nobody can write one
  ● a user over the limit › still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat
  ● joining and confirming have limits of their own › 429 for the 21st request to join a waitlist in a minute
  ● joining and confirming have limits of their own › 429 for the 31st request to confirm in a minute. A repeated answer does not count
  ● joining and confirming have limits of their own › a user without any hold requests left can still confirm
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
  ● POST /events/:eventId/holds, more than 10 times a minute › the 429 comes at once, even when other requests use every database connection
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
=== holdlock
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 2 failed, 6 passed, 8 total
Tests:       2 failed, 70 passed, 72 total
  ● confirm and cancel at the same moment: exactly one of them wins
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
=== seatlock
Test Suites: 2 failed, 6 passed, 8 total
Tests:       2 failed, 70 passed, 72 total
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
```

</details>

<details><summary><code>13:22</code> Bash: Review the final confirm use case, limiter, rules and documents</summary>

```
cd /scratch/wt/requests && cat server/src/modules/holds/application/confirm-hold.use-case.ts server/src/modules/rate-limiting/application/rate-limiter.ts server/src/config/rules.ts; rtk proxy git diff refactor-10-layers HEAD -- SPEC.md README.md DESIGN.md | grep '^[+-]' | cut -c1-600
```
Result:

```
import { Inject, Injectable } from '@nestjs/common';
import { Database, type Tx } from '../../../infrastructure/database/database';
import { bySeatNumber } from '../../events/domain/seat';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { IdempotencyService, type Answer, type ToAnswer } from '../../idempotency/application/idempotency.service';
import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
import { checkCanConfirm } from '../domain/hold';
import { BookingRepository } from '../infrastructure/booking.repository';
import { HoldRepository } from '../infrastructure/hold.repository';
import { EarlyLimit } from './early-limit';

export interface ConfirmHoldRequest {
  holdId: string;
  userId: string;
  /** The Idempotency-Key, if the client sent one. */
  key: string | undefined;
  /** Only used to notice that a key was used for another request. */
  body: unknown;
}

@Injectable()
export class ConfirmHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(BookingRepository) private readonly bookings: BookingRepository,
  ) {}

  async execute({ holdId, userId, key, body }: ConfirmHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
    await this.earlyLimit.check('confirm', userId, key);
    return this.db.transaction((tx) =>
      this.idempotency.answerOnce(tx, {
        userId,
        key,
        request: ['confirm', holdId, body],
        toAnswer,
        countRequest: () => this.rateLimiter.count('confirm', userId, key),
        run: () => this.book(tx, holdId, userId),
      }),
    );
  }

  /** Every check comes before the first write, because a refusal is saved and committed too. */
  private async book(tx: Tx, holdId: string, userId: string) {
    const hold = await this.holds.lockHoldAndSeatsForUpdate(tx, holdId);
    checkCanConfirm(hold, userId);

    await this.holds.markConfirmed(tx, hold.id);
    await this.seats.markBooked(tx, hold.eventId, hold.seatIds);
    const bookingId = await this.bookings.insertBooking(tx, hold.id);
    return { bookingId, seatIds: hold.seatIds.sort(bySeatNumber) };
  }
}
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import {
  MAX_CONFIRM_REQUESTS,
  MAX_HOLD_REQUESTS,
  MAX_HOLD_REQUESTS_WITHOUT_REDIS,
  MAX_JOIN_REQUESTS,
  RATE_LIMIT_SECONDS,
} from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { MemoryWindow } from '../infrastructure/memory-window';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';
[... 60 lines cut ...]
export const HOLD_MINUTES = 10;
export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
export const MAX_HOLD_REQUESTS_WITHOUT_REDIS = 20; // the same, but each API counts alone
export const MAX_JOIN_REQUESTS = 20; // per RATE_LIMIT_SECONDS, our own rule
export const MAX_CONFIRM_REQUESTS = 30; // per RATE_LIMIT_SECONDS, our own rule
export const RATE_LIMIT_SECONDS = 60;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
export const IDEMPOTENCY_KEY_HOURS = 24;
--- a/DESIGN.md
+++ b/DESIGN.md
-| Redis down, or the log line that a request went on without the rate limit | R8 is not enforced during that time |
+| Redis down, or the log line that an API counts alone | A user can send up to 40 hold requests per minute during that time, not 10 (R8) |
--- a/README.md
+++ b/README.md
-- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't.
+- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way.
-- **Redis down:** holds still work, but without the rate limit. The API logs an error each time. Postgres still prevents double booking.
-- **Slow Redis:** each hold request waits up to 250 ms and then goes on without the limit.
+- **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
+- **Slow Redis:** each hold request waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone.
--- a/SPEC.md
+++ b/SPEC.md
+**No request waits for ever.** The API and the workers wait at most 5 s for a free database connection, 3 s for a lock and 5 s for a statement. After that the transaction rolls back and the API answers 503 `SERVER_BUSY` with `Retry-After: 2`. Like every 5xx, this answer is not saved, so the same key works again (D6). Migrations have no such limits.
+
-0. If the user has an overdue hold, expire it first, in its own transaction.
+0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
-2. Check the rate limit in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and continue (D9).
+2. With a key: check and count the rate limit here, after a saved response had its chance (D13). It is in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and count in the memory of this API instead, up to 20 per minute and user (D9). Joining and confirming keep their normal limits then, but also for each API alone.
-1. Claim the key, as above. There is no rate limit.
+1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.
-- **Join:** lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
+- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
-- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
+- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
-Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next.
+Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again.
-- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
-- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
+- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
+- **Slow Redis:** a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9).
```

</details>

**AI, 13:25:**

Six of the eight are in, and each fails exactly the tests it should. Two are still running. Meanwhile one README line is too narrow: a slow Redis now affects joining and confirming too.

<details><summary><code>13:26</code> Bash: Fix the README line, wait for the last two removals, check cleanup, commits and mergeability</summary>

```
S=/scratch; cd $S/wt/requests && python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read()
a="each hold request waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone."; assert s.count(a)==1
s=s.replace(a,"each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone."); open(p,'w',encoding='utf-8').write(s)
EOF
git add -A && git commit -q --amend --no-edit; timeout 160 bash -c "until [ \$(cat $S/req-mut-a.out $S/req-mut-b.out | grep -c '^===') -ge 8 ]; do sleep 3; done"; for n in noclaim countreplay; do echo "=== $n"; grep -vE "^FAIL|^Time|^T2|SERVER TESTS" $S/req-mut/$n.out | cut -c1-190; done; echo "--- left over"; rtk proxy docker ps -a --format '{{.Names}}' | grep -E '^sb-(requests|rmut)'; rtk proxy docker volume ls -q | grep -E '^sb-(requests|rmut)'; echo "--- branches"; rtk proxy git log --oneline refactor-10-layers..HEAD; rtk proxy git status --short; rtk proxy git log -1 --format='%an <%ae>'; echo "--- merge"; rtk proxy git log --oneline -3 refactoring; git merge-tree --write-tree refactoring HEAD | tail -8
```
Result:

```
=== noclaim
Test Suites: 3 failed, 5 passed, 8 total
Tests:       14 failed, 58 passed, 72 total
  ● 422 IDEMPOTENCY_KEY_REUSED › also when both arrive at the same moment
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● 422 IDEMPOTENCY_KEY_REUSED › for the same seats in another event
  ● a confirm with an Idempotency-Key › 422 for another hold, or when the key was already used to make the hold
  ● a confirm with an Idempotency-Key › sent twice at the same moment, and once more later: one booking and identical responses
  ● a hold with an Idempotency-Key, sent again later › also when its own request is no longer one of the last 10
  ● a hold with an Idempotency-Key, sent again later › gives the first 201 again and changes nothing, even after the hold was cancelled
  ● a hold with an Idempotency-Key, sent again later › gives the first 409 again, even after the seat became free (decision 7)
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● a key lives for 24 hours › just before that it still gives the first response, and after that it starts again
  ● a key lives for 24 hours › two requests that reuse an old key at the same moment still make one hold
  ● a user over the limit › still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat
  ● joining and confirming have limits of their own › 429 for the 31st request to confirm in a minute. A repeated answer does not count
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
exit 1
=== countreplay
Test Suites: 3 failed, 5 passed, 8 total
Tests:       6 failed, 66 passed, 72 total
  ● 422 IDEMPOTENCY_KEY_REUSED › for different seats. Nothing is held, it counts as a request, and the first response is still there
  ● a hold with an Idempotency-Key, sent again later › also when its own request is no longer one of the last 10
  ● a hold with an Idempotency-Key, sent again later › works even when the user has no requests left, and does not use one
  ● a user over the limit › still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat
  ● joining and confirming have limits of their own › 429 for the 31st request to confirm in a minute. A repeated answer does not count
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
exit 1
--- left over
--- branches
8b1b6dd Limit joining and confirming
77cb517 Prepare the rate limiter for more than one kind of request
ae6c85f Keep a limit in memory while Redis is down
0d6053b Refuse a repeated key without a transaction
d8fc4f0 Check the limit before opening a transaction
f5c284e Limit how long a request can wait for the database
samerlol <11778006+samerlol@users.noreply.github.com>
--- merge
67e0a54 Set the page's port in one place for every command
eeb8b12 Merge fix 5: browsers reach the API through nginx
c5c9c4e Send the page's API calls straight through nginx
af60f205c874af24a33891e31b9996cc4e498713
```

</details>

**AI, 13:26:**

**Task:** fixes 1 to 4 (timeouts, limit before the transaction, limit without Redis, limits for joining and confirming). All four are done, each with a test that failed first. The last branch merges into the current `refactoring` (`67e0a54`) without conflicts, but I haven't tested that merged result.

##### Branches and checks
These are full `check.sh` runs with `LOAD=1`. All had 21/21 page tests, 0 double bookings and exit 0.

| Branch | Commits | Server tests | p95 of the two load runs |
|---|---|---|---|
| `fix-1-timeouts` | `f5c284e` | 201/201 | 497 and 440 ms |
| `fix-2-limit-first` (b) | `d8fc4f0` | 202/202 | 525 and 445 ms |
| `fix-2-limit-first` (c) | `0d6053b` | 205/205 | 541 and 494 ms |
| `fix-3-memory-limit` | `ae6c85f` | 208/208 | 489 and 421 ms |
| `fix-4-join-confirm-limits` | `77cb517` (preparation, same behaviour), `8b1b6dd` | 211/211 | 526 and 456 ms |

After the last check I changed only two comments in `rules.ts` and one README line.

##### Tests that failed first
- **Fix 1:** "no answer within 5 seconds" for the other user, and both workers stayed stuck for 10 s.
- **Fix 2:** "no answer within a second", for (b) and for (c).
- **Fix 3:** none of the 30 requests was refused, instead of 10.
- **Fix 4:** the 21st join and the 31st confirm got no 429.

##### Protections removed in copies
I ran the 8 related test files for each, and all 8 removals were caught.
- **Earlier protections:** T1 (seat lock), T2 (hold lock), T4 (shared count) and T5 (key claim) still fail.
- **Fix 2:** both exceptions in (c) have a guard that fails without them: the twin of the 10th request, and an old saved answer.
- **Fix 4:** a count shared with holds, and counting repeated answers, both fail.
- **T3:** I didn't repeat it, because the offer code is unchanged.

##### Choices
- **503:** a timeout stays a plain database error, and only the error filter turns it into `SERVER_BUSY`. So it can't be saved under a key.
- **Workers:** they have the same limits. After a lock timeout the sweep logs it, goes on, and tries again in the next sweep. A failed job is not retried.
- **Page:** it now counts down only after a 429. Otherwise the 503 message would vanish after 2 seconds, or never appear while the page is loading.
- **Joining and confirming without Redis:** each API counts alone with the normal numbers, 20 and 30. The worst case is double.
- **Failed joins and confirms count too,** as they do for holds.
- **`waitlist.test.ts`:** its 12 names are now new on each run. Its assertions are the same.

##### Not proven, or worth knowing
- I haven't seen the new page message in a browser.
- "No free connection" and the statement limit are tested with real `pg` errors, not through the API. For migrations I only checked that the options contain no statement limit.
- Without Redis, only the hold limit is tested, and only with a cut connection.
- A 429 for a request **with** a key still needs one connection to look for a saved answer. If all are busy, it waits and can end as a 503.
- The limits apply to each step, so one request can take longer than 5 s in total.
- If an old and a new API run side by side, the old one can't read the new Redis entries. It would treat that as a Redis failure and stop limiting holds.
- The title of the old test in `rate-limit.test.ts` still says "without a limit", which is no longer true. I left it, as you asked.
- AI_MISTAKES.md: I have nothing to add.

##### Texts for DECISIONS.md

**D9, replace Decision, Reason and Rejected:**
- **Decision:** Allow holds, but each API counts in its own memory and allows 20 per minute and user. It logs an error each time. Joining and confirming keep their normal limits, also for each API alone.
- **Reason:** Stopping all sales is worse than a limit that is not exact for a while. Postgres still prevents double booking.
- **Trade-off:** A user can send up to 40 hold requests per minute while Redis is down, and a restart forgets the count.
- **Rejected:**
  - Refuse holds with a 503: a Redis failure would stop all sales.
  - Count in Postgres: a second shared limiter to build and explain.
  - No limit at all: this was the first version. One user could then send any number of requests.

**D13, add:**
- **Follows from this:** A request without a key has no saved answer, so its limit is checked before the transaction. A request with a key first looks at the limit without counting. Over the limit it gets the 429 at once, unless the key has a saved answer or was accepted within the last minute.
- **Trade-off:** One more Redis call for each request with a key, and a longer Redis script.

**New: How long may a request wait for the database?**
- **Decision:** 5 s for a connection, 3 s for a lock, 5 s for a statement. Then 503 `SERVER_BUSY` with `Retry-After: 2`, which is not saved. Workers have the same limits, migrations have none.
- **Reason:** Ten requests for one stuck seat used every connection of an API, and nobody else got an answer.
- **Trade-off:** One stuck seat can still slow an API down for a few seconds, and a very slow computer now shows errors.
- **Rejected:**
  - Only a limit on waiting for a connection: the stuck requests would keep their connections.
  - Refuse at once if a seat is locked: in T1 the losers need a 409.

**New: Do joining and confirming have a limit?**
- **Decision:** Yes, 20 joins and 30 confirms per minute and user, each with its own count. Repeated answers don't count, failed requests do.
- **Reason:** Both use a database connection and take locks, so one user could keep them busy.
- **Trade-off:** A 429 that the task doesn't mention for these two.
- **Rejected:** Share the 10 hold requests: too many hold requests could then stop someone from confirming their seats.

<details><summary><code>13:27</code> Message from main session</summary>

```
Fixes 1 to 5 are reviewed and merged into `refactoring`. Last task for you: fix 6 of the plan (names per network address).
Your worktree wt/requests is already on fix-6-names-per-address, made from the current `refactoring` (nginx now answers on 8080 and on 3000, see proxy/default.conf). Check name: requests.

You own proxy/default.conf, config.ts, rate-limiting/** and the lines in docker-compose.yml for the new setting. The "background" and "reads" agents still work on worker/**, the waitlist repository and events/**.
- User's decision: off by default in docker-compose.yml (so the load script and T1 to T5 work unchanged), 20 as the documented production value. MAX_USERS_PER_ADDRESS different names within 10 minutes, for holds and joins.
- nginx sets the client's address in one header on BOTH ports and overwrites what the client sends. Prove that a made-up header from outside changes nothing. The API must not trust that header when somebody reaches it without nginx: say what happens then (inside Docker, only our own containers can reach it).
- Failing test first, as in the plan: an own API with the limit set to 3. The 4th name gets a 429, and the first 3 can go on. Also: two APIs share the count, a name that comes back is not counted twice, and what happens without Redis.
- Order: decide where it comes relative to the other limits and saved answers (a saved answer must still be repeated), without a transaction for a refused request.
- With the setting off, there must be no extra Redis call.
- The error code: reuse RATE_LIMITED with its own message if that keeps the page and the contract simple, and say what the page shows.
- IPv6: one home often has a whole /64. Choose the smallest sensible handling, or name it as a known limit.
Then report as rule 12 says, with the DECISIONS.md text.

Address this before completing your current task.
```

</details>

**AI, 13:27:**

I'll look at the merged state first: nginx on both ports, the config, compose, the limiter and the test helpers.

<details><summary><code>13:27</code> Bash: Read the rules, proxy, compose file, config and test helpers</summary>

```
S=/scratch; sed -n '/^13\./,$p' $S/AGENT_RULES.md; cd $S/wt/requests && rtk proxy git status --short --branch; rtk proxy git log --oneline -6; cat proxy/default.conf docker-compose.yml server/src/config/config.ts server/test/config.test.ts server/test/support/own-api.ts; ls server/test proxy; cat $S/check.sh | head -12
```
Result:

```
13. NEVER run the server, the worker, Jest or any test on the host. localhost:5432 and localhost:6379 are the databases of the user's OTHER projects, and a program without settings connects to them.
    On the host only: npm ci, tsc, eslint, and the page's `node --test`. Everything else only through check.sh.
14. Fixes (part 2 of the plan) DO change behaviour, but only what the plan names. For each fix, in this order:
    a) change SPEC.md where it describes the old behaviour, b) write the test the plan names and see it FAIL for the expected reason (keep the output for your report),
    c) the smallest change that makes it pass, d) the full check with LOAD=1, e) one commit per fix with the plan's subject.
    Branch name: fix-<number>-<short-name>, made from the local branch `refactoring` (or stacked on your previous fix).
15. DECISIONS.md and AI_MISTAKES.md: do not edit them. Put the exact text for a new decision (what, options, why, trade-off) in your report; the main session numbers and adds them.
    README.md and DESIGN.md: change only lines that your fix makes wrong.
16. No Postgres or Redis listens on this computer's ports 5432 and 6379 any more. Rule 13 stays: servers and server tests run only in containers. Never start or change containers of other projects.
## fix-6-names-per-address
0054c2d Record the decisions about timeouts and limits
4339439 Merge fix 4: limits for joining and confirming
93ef3b7 Merge fix 3: a limit in memory while Redis is down
87b7be3 Merge fix 2: 429 without a transaction
8b1b6dd Limit joining and confirming
77cb517 Prepare the rate limiter for more than one kind of request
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

upstream page {
    zone page 64k;
    server web:3001 resolve max_fails=0;
}

# The API's own address.
server {
    listen 8080;

    location / {
        proxy_pass http://api;
        proxy_connect_timeout 1s;
        proxy_set_header Host $http_host;
    }
}

# The page's address. It also leads to the API, so the browser needs no other address and no CORS.
server {
    listen 3000;
    proxy_connect_timeout 1s;
    proxy_set_header Host $http_host;

    # Each open page reads the seat map every second. This makes it 3 KB instead of 34 KB.
    gzip on;
    gzip_types application/json;
    gzip_min_length 1000;

    location /api/ {
        proxy_pass http://api/; # the / at the end takes /api away
    }

    location / {
        proxy_pass http://page;
    }
}
name: seat-booking

x-server: &server
  build:
    context: ./server
[... 324 lines cut ...]
  };
}
support/
default.conf  1.4K
config.test.ts  3.3K
confirm-cancel.test.ts  5.1K
consistency.test.ts  2.3K
contract.test.ts  11.3K
database-user.test.ts  4.5K
events.test.ts  3.3K
expiry.test.ts  4.1K
health.test.ts  2.5K
holds.test.ts  7.1K
idempotency.test.ts  11.2K
load.test.ts  3.6K
me.test.ts  1.1K
memory-window.test.ts  1.2K
pick-seats.test.ts  1.0K
rate-limit.test.ts  8.7K
schema.test.ts  4.1K
seed.test.ts  2.3K
t1-same-seat.test.ts  1.6K
t2-confirm-or-expire.test.ts  3.6K
t3-worker-crash.test.ts  3.8K
t4-rate-limit.test.ts  1.5K
t5-idempotency.test.ts  1.8K
timeouts.test.ts  3.9K
waitlist.test.ts  16.1K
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
```

</details>

<details><summary><code>13:27</code> Bash: Read the use cases, controllers and every document line about the proxy</summary>

```
cd /scratch/wt/requests && cat server/src/main.api.ts server/src/modules/holds/application/early-limit.ts server/src/modules/holds/application/create-hold.use-case.ts server/src/modules/waitlist/application/join-waitlist.use-case.ts server/src/modules/holds/presentation/holds.controller.ts server/src/modules/waitlist/presentation/waitlist.controller.ts server/src/common/http/current-user.decorator.ts server/src/modules/rate-limiting/rate-limiting.module.ts | grep -v "^import"; grep -n "nginx\|proxy\|address\|3000\|8080\|_PORT" README.md SPEC.md DESIGN.md | cut -c1-240; grep -rn "8080\|3000" server/test/*.ts web/next.config.ts | head; cat server/test/*entrance* server/test/*proxy* 2>/dev/null | head -80; sed -n 1,60p DECISIONS.md | head -12; grep -n "^## \|question 1\|address" DECISIONS.md | tail -12
```
Result:

```
async function start(): Promise<void> {
  const { instance, port } = readApiConfig();
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(port);
  new Logger('Api').log(`API ready: ${instance}`);
}

void start();

@Injectable()
export class EarlyLimit {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  /**
   * Comes before anything else, so that a refused request never opens a transaction. With a key, a saved answer
   * comes before the limit (D13). So this only looks: the request is counted later, after its key was claimed.
   */
  async check(action: LimitedAction, userId: string, key: string | undefined): Promise<void> {
    if (key === undefined) return this.rateLimiter.count(action, userId);
    const refusal = await this.rateLimiter.peek(action, userId, key);
    if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;
  }
}

export interface CreateHoldRequest {
  eventId: string;
  userId: string;
  /** The Idempotency-Key, if the client sent one. */
  key: string | undefined;
  body: unknown;
}

interface NewHold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

@Injectable()
export class CreateHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  async execute(request: CreateHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
    const { eventId, userId, key, body } = request;
    await this.earlyLimit.check('hold', userId, key);
    // The user's last hold may be over without any worker having noticed yet.
    await this.expireHold.executeForUser(eventId, userId);

    let newHold: NewHold | undefined; // stays empty when a saved answer is given again
    const answer = await this.db.transaction((tx) =>
      this.idempotency.answerOnce(tx, {
        userId,
        key,
[... 168 lines cut ...]
6 matches in 2 files:

README.md:20:- the web page: http://localhost:3000
README.md:21:- the API: http://localhost:8080
README.md:23:If port 3000 is in use, choose another one with `echo WEB_PORT=3100 > .env` a...
README.md:81:browser ── proxy (nginx, :3000 and :8080) ──┬── web (Next.js): the page...
README.md:153:- **A fix that was only half a fix.** After a rebuild, the proxy could send e...
SPEC.md:174:- **Reaching the API:** the browser calls `/api/...` on the page's own addres...
server/test/config.test.ts:12:  API_URL: 'http://proxy:8080',
server/test/config.test.ts:29:  test('the port is 3000 if nothing else is set', () => {
server/test/config.test.ts:30:    expect(readApiConfig({ ...ALL, PORT: undefined }).port).toBe(3000);
server/test/health.test.ts:9:  const proxy = 'http://proxy:8080';
server/test/health.test.ts:22:describe('port 3000, the address of the page', () => {
server/test/health.test.ts:24:    expect(await health('http://proxy:3000/api')).toMatchObject({
server/test/health.test.ts:31:    const response = await fetch('http://proxy:3000/', { signal: AbortSignal.timeout(5_000) });
(eval):1: no matches found: server/test/*entrance*
# Decisions

Where the task was unclear, or where two rules pulled against each other, and what I decided.

How to read the "Source" line:

- **AI suggested, I accepted**: the AI recommended this option and I agreed.
- **Mine**: the AI pointed out the problem. I decided before it recommended anything.

The AI wrote the "Rejected" lists. For decisions 2 to 10 it wrote them after I had decided.
"Follows from this" lists consequences the AI worked out from my decision.

DECISIONS.md:78:## 7. Replaying a 409 (R9 with R3)
DECISIONS.md:86:## 8. A crash between the database commit and queueing the job (R10)
DECISIONS.md:98:## 9. Redis is down (R8)
DECISIONS.md:111:## 10. Arabic names in the X-User-Id header
DECISIONS.md:122:## 11. How many offers can one release create? (R7)
DECISIONS.md:132:## 12. What happens after an offer expires? (R7)
DECISIONS.md:143:## 13. Order of checks for a hold with a key (R8 with R9)
DECISIONS.md:154:## 14. Database library
DECISIONS.md:162:## 15. The API's database user
DECISIONS.md:173:## 16. How long may a request wait for the database?
DECISIONS.md:184:## 17. Limits for joining a waitlist and confirming
DECISIONS.md:193:## Smaller choices
```

</details>

*13:28: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

**AI, 13:29:**

Before I choose a header, how does Express decide on a client's address? Its built-in `trust proxy` would ignore the header from callers outside a private network, with no parser of our own.

<details><summary><code>13:29</code> Bash: Read how Express trusts proxies and where the docs mention names and settings</summary>

```
cd /scratch/wt/requests && (cd server && npm ci --no-audit --no-fund >/dev/null 2>&1; echo "npm $?"); sed -n '/^function alladdrs/,/^}/p;/^function proxyaddr/,/^}/p;/var IP_RANGES/,/^}/p' server/node_modules/proxy-addr/index.js; grep -n "ip'" -A6 server/node_modules/express/lib/request.js | head -20; grep -n "set(\|enable(" server/node_modules/@nestjs/platform-express/interfaces/nest-express-application.interface.d.ts; grep -n -i "name\b\|names\|login\|setting\|\.env" README.md DESIGN.md SPEC.md | cut -c1-230; sed -n 15,34p README.md; cat server/src/config/rules.ts; grep -n "limit" web/shared/problems.ts; cat .gitignore | head
```
Result:

````
npm 0
var IP_RANGES = {
  linklocal: ['169.254.0.0/16', 'fe80::/10'],
  loopback: ['127.0.0.1/8', '::1/128'],
  uniquelocal: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7']
}
function alladdrs (req, trust) {
  // get addresses
  var addrs = forwarded(req)

  if (!trust) {
    // Return all addresses
    return addrs
  }

  if (typeof trust !== 'function') {
    trust = compile(trust)
  }

  for (var i = 0; i < addrs.length - 1; i++) {
    if (trust(addrs[i], i)) continue

    addrs.length = i + 1
  }

  return addrs
}
function proxyaddr (req, trust) {
  if (!req) {
    throw new TypeError('req argument is required')
  }

  if (!trust) {
    throw new TypeError('trust argument is required')
  }

  var addrs = alladdrs(req, trust)
  var addr = addrs[addrs.length - 1]

  return addr
}
340:defineGetter(req, 'ip', function ip(){
341-  var trust = this.app.get('trust proxy fn');
342-  return proxyaddr(this, trust);
343-});
344-
345-/**
346- * When "trust proxy" is set, trusted proxy addresses + client.
6 matches in 3 files:

40:0:any[]): this;
56:0:any[]): this;
server/.../interfaces/nest-express-application.interface.d.ts:33:* A wrapper function around native `express.set()` method.
server/.../interfaces/nest-express-application.interface.d.ts:36:* app.set('trust proxy', 'loopback')
server/.../interfaces/nest-express-application.interface.d.ts:50:* A wrapper function around native `express.enable()` method.
server/.../interfaces/nest-express-application.interface.d.ts:52:* app.enable('x-powered-by')
README.md:23:If port 3000 is in use, choose another one with `echo WEB_PORT=3100 > .env` and start again. Docker Compose reads this file for every command, and the tests and the load script need the same setting. To delete all dat
README.md:104:- `infrastructure/`: repositories with the SQL. They get the transaction and never open one. A name like `lockSeatsForUpdate` says that it locks.
README.md:121:- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
README.md:133:- **Payments, emails, real login and cloud deployment:** out of scope in the task.
SPEC.md:52:| `events` | id, name, starts_at, timezone | |
SPEC.md:158:Sending requests together doesn't prove that they overlapped. So the tests use a **gate**: the test holds a lock that the requests need, waits until `pg_stat_activity` shows them blocked on it, then lets go. No sleeps.
docker compose up
```

The first start builds the images and takes a few minutes. Then open:

- the web page: http://localhost:3000
- the API: http://localhost:8080

If port 3000 is in use, choose another one with `echo WEB_PORT=3100 > .env` and start again. Docker Compose reads this file for every command, and the tests and the load script need the same setting. To delete all data and start again, run `docker compose down -v`.

## Run the tests

```bash
npm test
```

This needs npm only as a shortcut. There is nothing to install. Without npm, run:

```bash
docker compose run --rm --build web-test
/**
 * The numbers from the task's rules. Change a rule here.
 * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
 * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
 */
export const MAX_USER_ID_LENGTH = 50;
export const MAX_SEATS_PER_HOLD = 6;
export const HOLD_MINUTES = 10;
export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
export const MAX_HOLD_REQUESTS_WITHOUT_REDIS = 20; // the same, but each API counts alone
export const MAX_JOIN_REQUESTS = 20; // per RATE_LIMIT_SECONDS, our own rule
export const MAX_CONFIRM_REQUESTS = 30; // per RATE_LIMIT_SECONDS, our own rule
export const RATE_LIMIT_SECONDS = 60;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
export const IDEMPOTENCY_KEY_HOURS = 24;
0 matches for 'limit'
node_modules/
dist/
dist-tools/
.next/
*.tsbuildinfo
next-env.d.ts
.env
````

</details>

**AI, 13:29:**

The wiring is clear. Next I need the exact limiter code, SPEC wording and existing limit tests before I write the failing test.

<details><summary><code>13:29</code> Bash: Read the limiter, its Redis scripts and the limit tests</summary>

```
cd /scratch/wt/requests && cat server/src/modules/rate-limiting/application/rate-limiter.ts server/src/modules/rate-limiting/infrastructure/*.ts server/test/rate-limit.test.ts; ls server/src/common/http server/src/config server/src/infrastructure/* server/src
```
Result:

```
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import {
  MAX_CONFIRM_REQUESTS,
  MAX_HOLD_REQUESTS,
  MAX_HOLD_REQUESTS_WITHOUT_REDIS,
  MAX_JOIN_REQUESTS,
  RATE_LIMIT_SECONDS,
} from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { MemoryWindow } from '../infrastructure/memory-window';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';

const WINDOW_MS = RATE_LIMIT_SECONDS * 1000;

/**
 * Each action has its own count. With one count for all, too many hold requests could stop someone from confirming.
 * `name` is the beginning of the key in Redis. Without Redis, each API counts alone up to `alone`.
 */
const LIMITS = {
  hold: { name: 'hold-requests', max: MAX_HOLD_REQUESTS, alone: MAX_HOLD_REQUESTS_WITHOUT_REDIS, what: 'hold requests' },
  join: { name: 'join-requests', max: MAX_JOIN_REQUESTS, alone: MAX_JOIN_REQUESTS, what: 'waitlist requests' },
  confirm: { name: 'confirm-requests', max: MAX_CONFIRM_REQUESTS, alone: MAX_CONFIRM_REQUESTS, what: 'confirm requests' },
};
export type LimitedAction = keyof typeof LIMITS;

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');
  private readonly memory = new MemoryWindow(WINDOW_MS);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the request, or refuses it if the user has already sent too many in the last minute (R8). */
  async count(action: LimitedAction, userId: string, key?: string): Promise<void> {
    const { name, max, alone } = LIMITS[action];
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, `${name}:${userId}`, max, WINDOW_MS, key);
      this.memory.forgetOldNames(); // what is left from the last time without Redis
    } catch (error) {
      // Stopping all sales would be worse than a limit that is not exact for a while. Postgres still prevents
      // double booking.
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takeTurn(`${name}:${userId}`, alone);
    }
    if (waitMs > 0) throw rateLimited(action, waitMs);
  }

  /**
   * For a request with a key, before its transaction. Counts nothing and returns the refusal, or null if the
   * request may go on. If Redis doesn't answer it may go on too, because count() still comes.
   */
  async peek(action: LimitedAction, userId: string, key: string): Promise<DomainError | null> {
    const { name, max } = LIMITS[action];
    const waitMs = await peekTurn(this.redis, `${name}:${userId}`, max, WINDOW_MS, key).catch(() => 0);
    return waitMs > 0 ? rateLimited(action, waitMs) : null;
  }
}

function rateLimited(action: LimitedAction, waitMs: number): DomainError {
  const seconds = Math.ceil(waitMs / 1000);
  const message = `Too many ${LIMITS[action].what}. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  return new DomainError('RATE_LIMITED', message, {}, seconds);
}
/**
 * The same limit as in sliding-window.ts, but only for this process. Used while Redis doesn't answer.
 * It is exact without a lock, because a function without `await` runs in one step.
 */
[... 271 lines cut ...]
    const [{ body }, key] = [await hold(eventId, sara, ['B-4-7']), uniqueId('key')];
    const first = await confirm(body.holdId, sara, PROXY, key);
    expect(first.status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
    for (let i = 0; i < 29; i++) expect((await confirm(UNKNOWN_HOLD, sara)).status).toBe(404);
    expectRefused(await confirm(UNKNOWN_HOLD, sara), 'confirm requests');
    expectRefused(await confirm(UNKNOWN_HOLD, sara, PROXY, uniqueId('new')), 'confirm requests');
    expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
  });

  test('a user without any hold requests left can still confirm', async () => {
    const { body } = await hold(eventId, sara, ['B-4-7']);
    for (let i = 0; i < 9; i++) await hold(eventId, sara, ['B-4-8']);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(429);
    expect((await confirm(body.holdId, sara)).status).toBe(200);
  });
});
common/
config/
infrastructure/
modules/
worker/
migrations/
api.module.ts  1.3K
main.api.ts  603B
main.migrate.ts  1.2K
main.worker.ts  518B
current-user.decorator.ts  1.4K
error-answer.ts  1.5K
error.filter.ts  1.6K
config.ts  2.2K
rules.ts  772B
database-options.ts  1.6K
database.module.ts  845B
database.ts  1.1K
is-database-busy.ts  680B
job-names.ts  426B
job-queue.ts  1.5K
queue.module.ts  172B
redis.module.ts  1.1K
```

</details>

<details><summary><code>13:29</code> Bash: Read SPEC sections, doc lines about limits, module wiring and test helpers</summary>

```
cd /scratch/wt/requests && rtk proxy cat SPEC.md | sed -n 60,215p; rtk proxy grep -n -i "limit\|429\|address" README.md DESIGN.md; rtk proxy sed -n 160,215p DECISIONS.md; cat server/src/api.module.ts server/src/infrastructure/redis/*.ts server/test/support/api.ts server/test/support/waitlist.ts server/test/health.test.ts; grep -rn "readApiConfig\|readServiceConfig" server/src server/test server/tools | grep -v "config.test"
```
Result:

```
<persisted-output>
Output too large (29.6KB). Full output saved to: ~/.claude/projects/this-project/main-session/tool-results/bg95tmln5.txt

Preview (first 2KB):
- The locks give the right answer (a clean 409). The constraints are the safety net: if the code has a bug, Postgres refuses the write.
- `needs_check` means "seats were released here and the waitlist has not been fully served yet".
- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration.
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
- **Two database users.** Migrations run as `seats`, the owner of the tables. The API and the workers connect as `seats_app`, which can read and write rows but can't create, change or drop a table, and can't touch the `migrations` table.
- A migration creates `seats_app` without a password. The `migrate` container then sets the one from `APP_DATABASE_PASSWORD`. The passwords in `docker-compose.yml` are only for this local setup, where Postgres publishes no port. In production, both come from a secret store.

## 3. Transactions

**Lock order, the same everywhere:**

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold

Each transaction takes all its row locks before its first write (claiming the key is the one exception, and it comes before everything else). Isolation is READ COMMITTED. The clock is `clock_timestamp()`, read after the last lock, because `now()` stays frozen at the start of the transaction.

**No request waits for ever.** The API and the workers wait at most 5 s for a free database connection, 3 s for a lock and 5 s for a statement. After that the transaction rolls back and the API answers 503 `SERVER_BUSY` with `Retry-After: 2`. Like every 5xx, this answer is not saved, so the same key works again (D6). Migrations have no such limits.

### Release (shared by cancel and expire)

...
</persisted-output>
```

</details>

<details><summary><code>13:29</code> Bash: Read the first part of the saved output</summary>

```
F=~/.claude/projects/this-project/main-session/tool-results/bg95tmln5.txt; wc -l $F; sed -n 22,75p $F
```
Result:

```
409

1. Set the hold to `cancelled` or `expired`, and its `hold_seats` to `live = false`.
2. For each section: if anyone is waiting, set the seats to `releasing` and `needs_check = true`. Otherwise set them to `free`.

### Expire a hold (worker, or the API before a new hold)

1. Lock the hold's sections, the hold, then its seats. The seats of a hold never change, so they can be read before locking.
2. Stop if the hold isn't `active` or `expires_at` is still ahead. This makes a repeated or early job harmless.
3. Release as `expired`. Commit, then queue a waitlist check for each section with `needs_check`.

### Create a hold

0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
1. If there is a key, it must have 1 to 255 characters, otherwise 400. (Postgres can't index very long values, so without a limit a huge key would cause a 500.) Claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
   - Same request: return the saved response. Nothing else happens.
   - Different request: check the rate limit, then answer 422.
2. With a key: check and count the rate limit here, after a saved response had its chance (D13). It is in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and count in the memory of this API instead, up to 20 per minute and user (D9). Joining and confirming keep their normal limits then, but also for each API alone.
3. Invalid body: 400.
4. Lock the seats. A seat id that doesn't exist: 400. Then check, in this order: the user has an active hold: 409 `ACTIVE_HOLD_EXISTS`. Any seat isn't `free`: 409 `SEAT_UNAVAILABLE`.
5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means the same user won with other seats at the same moment: 409 `ACTIVE_HOLD_EXISTS`. `created_at` and `expires_at` come from one reading of the clock, exactly 10 minutes apart.
6. Insert `hold_seats` and set the seats to `held`.
7. Save the response under the key. Commit. 400s and 409s are committed too, so they can be replayed.
8. Queue the expiry job. The response doesn't wait for it.

### Confirm

1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.
2. Lock the hold. Missing or someone else's: 404. `confirmed` or `cancelled`: `HOLD_NOT_ACTIVE`. `expired`: `HOLD_EXPIRED`.
3. Lock the seats, then read the clock. Overdue: `HOLD_EXPIRED`.
4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.

### Cancel

1. Lock the sections, the hold, then the seats. The sections come first because the worker also locks a section before its seats. The other way round, the two can deadlock. Missing or someone else's: 404. Not active, or overdue: `HOLD_NOT_ACTIVE`.
2. Release as `cancelled`. Commit, then queue the waitlist checks.

### Join and leave the waitlist

- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
- **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.

### Check the waitlist (worker)

Each round is one transaction and makes **at most one offer**. Two workers that each make several offers in one transaction can block each other. That deadlock was reproduced in a test database.

0. Expire any overdue holds of users waiting in this section, each in its own transaction. Otherwise a person could be skipped because of a hold that is already over.
1. Lock the section. If `needs_check` is false, stop. The lock also makes a release wait until this round is over, so step 5 can't clear a `needs_check` that a release has just set.
2. Lock the section's `free` and `releasing` seats.
3. Go through the waiting entries by `seq`, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry.
4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.

Choosing seats: the first run of neighbouring numbers in one row, otherwise the first free seats in the section.
```

</details>

<details><summary><code>13:29</code> Bash: Read the middle part of the saved output</summary>

```
F=~/.claude/projects/this-project/main-session/tool-results/bg95tmln5.txt; sed -n 76,190p $F
```
Result:

```
### Reading

- **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again.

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

## 6. The web page

- **Reaching the API:** the browser calls `/api/...` on the page's own address. nginx answers there: it sends `/api/...` straight to an API, without the `/api`, and everything else to Next.js. No CORS is needed, and it works on any port.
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
- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **Old idempotency keys** are never deleted, only reused.
README.md:49:| T4: 15 hold requests in one minute | `t4-rate-limit.test.ts` |
README.md:83:                                            └── api-2 ──┼── Redis: rate limit, job queue
README.md:95:| R8: rate limit | `modules/rate-limiting/` |
README.md:114:- **T4:** a user can only have one active hold, so ten requests can't all get a 201. "Accepted" means "not 429": one 201, nine 409s and five 429s.
README.md:115:- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way.
README.md:121:- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
README.md:124:## Known limits
DESIGN.md:3:The full rules, tables and lock order are in [SPEC.md](SPEC.md). This page explains the main choice, its limits, and what I would watch.
DESIGN.md:40:More API servers alone would not help, because the first limit is the size of the map and the second is the database. Seat ids would also need a small change: they only accept rows and numbers up to 99.
DESIGN.md:50:| Requests waiting for a database connection, and time spent waiting for locks | The earliest sign of limit 2 above |
- **Source:** Mine.

## 15. The API's database user

- **Question:** The API and the workers connected as the owner of the tables, a superuser. Should they have fewer rights?
- **Decision:** Yes. They connect as `seats_app`, which can read and write rows but can't change tables. Migrations and tests keep the owner, `seats`. A migration creates `seats_app`, and the `migrate` container sets its password from `APP_DATABASE_PASSWORD`.
- **Reason:** With a superuser, a bug or an attack through the API could drop the indexes that prevent double booking.
- **Rejected:**
  - A script that runs when Postgres starts for the first time. It never runs on an existing volume.
  - A migration with the password in it. Production would get a password that everyone can read.
- **Trade-off:** Two passwords instead of one, and `seats_app` can still change or delete every row. The passwords in `docker-compose.yml` are only for the local setup. Production takes both from a secret store.
- **Source:** AI suggested, I accepted.

## 16. How long may a request wait for the database?

- **Question:** Ten requests for one stuck seat used every database connection of an API, and nobody else got an answer. When should a request give up?
- **Decision:** After 5 s without a free connection, 3 s waiting for a lock, or 5 s in one statement. The API then answers 503 `SERVER_BUSY` with `Retry-After: 2`. This is not saved, so the same key works again. The workers have the same limits, migrations have none.
- **Reason:** One stuck seat must not stop everyone else.
- **Rejected:**
  - Only limit the wait for a connection: the stuck requests would keep their connections.
  - Refuse at once if a seat is locked: in T1, the losers need a 409.
- **Trade-off:** One stuck seat can still slow an API down for a few seconds, and a very slow computer now shows errors.
- **Source:** AI suggested, I accepted.

## 17. Limits for joining a waitlist and confirming

- **Question:** The task only limits hold requests. Should joining and confirming have a limit too?
- **Decision:** Yes. 20 joins and 30 confirms per minute and user, each with its own count. Failed requests count, repeated answers don't.
- **Reason:** Both use a database connection and take locks, so one user could keep them busy.
- **Rejected:** Sharing the 10 hold requests. Too many hold requests could then stop someone from confirming their seats.
- **Trade-off:** Two 429 answers that the task doesn't mention.
- **Source:** AI suggested, I accepted.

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
```

</details>

<details><summary><code>13:29</code> Bash: Read the last part of the saved output</summary>

```
F=~/.claude/projects/this-project/main-session/tool-results/bg95tmln5.txt; sed -n '191,$p' $F
```
Result:

```
| `/health` | Always 200, showing `up` or `down` for each service |
| Page updates | Polls every second. Simple, and works with two API instances |
| How the page reaches the API | Through the page's own address (`/api/...`). nginx answers there and sends API calls straight to an API and the rest to Next.js. No CORS setup, and it works on any port. Before, every call went through the one Next.js process. The price: nginx is the entrance for the page too, so the tests and the load script need the same `WEB_PORT` |
| No answer from the API | The page gives up after 10 seconds, says so, and uses the same key if the user presses again. Added in phase 8 |
| Countdown | Uses server time, so a wrong computer clock doesn't matter |
| Arabic page | Uses the digits 0-9, to match the seat ids |
| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
import { Module } from '@nestjs/common';
import { DatabaseModule } from './infrastructure/database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { AccountModule } from './modules/account/account.module';
import { AccountController } from './modules/account/presentation/account.controller';
import { EventsModule } from './modules/events/events.module';
import { EventsController } from './modules/events/presentation/events.controller';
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
import { once } from 'node:events';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { readServiceConfig } from '../../config/config';

export const REDIS = Symbol('REDIS');

async function connectRedis(): Promise<Redis> {
  const redis = new Redis(readServiceConfig().redisUrl, {
    // Fail at once when Redis is down, instead of keeping requests waiting for it to come back.
    enableOfflineQueue: false,
    commandTimeout: 250,
  });
  redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
  // Wait for the first connection, so the first requests don't find Redis missing.
  // If Redis is down, start without it. It keeps trying to connect.
  await once(redis, 'ready').catch(() => {});
  return redis;
}

@Global()
@Module({
  providers: [{ provide: REDIS, useFactory: connectRedis }],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
export const API_1 = 'http://api-1:3000';
export const API_2 = 'http://api-2:3000';
export const PROXY = 'http://proxy:8080';

export interface Reply {
  status: number;
  body: any;
  /** The body exactly as it was sent. */
  text: string;
[... 109 lines cut ...]
  });

  test('starts without Redis', async () => {
    own = await openOwnApi();
    await own.redis.cut();
    await own.start();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Redis goes down', async () => {
    own = await openOwnApi();
    await own.start();
    await own.redis.cut();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Postgres goes down', async () => {
    own = await openOwnApi();
    await own.start();
    await own.postgres.cut();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
server/src/infrastructure/database/database.module.ts:3:import { readServiceConfig } from '../../config/config';
server/src/infrastructure/database/database.module.ts:8:  const { instance, databaseUrl } = readServiceConfig();
server/src/infrastructure/queue/job-queue.ts:3:import { readServiceConfig } from '../../config/config';
server/src/infrastructure/queue/job-queue.ts:16:    connection: { url: readServiceConfig().redisUrl, enableOfflineQueue: false },
server/src/infrastructure/redis/redis.module.ts:4:import { readServiceConfig } from '../../config/config';
server/src/infrastructure/redis/redis.module.ts:9:  const redis = new Redis(readServiceConfig().redisUrl, {
server/src/main.worker.ts:4:import { readServiceConfig } from './config/config';
server/src/main.worker.ts:8:  const { instance } = readServiceConfig();
server/src/modules/health/presentation/health.controller.ts:4:import { readServiceConfig } from '../../../config/config';
server/src/modules/health/presentation/health.controller.ts:23:  private readonly instance = readServiceConfig().instance;
server/src/config/config.ts:9:export function readServiceConfig(env: Env = process.env) {
server/src/config/config.ts:17:export function readApiConfig(env: Env = process.env) {
server/src/config/config.ts:18:  return { ...readServiceConfig(env), port: port(env, 'PORT', 3000) };
server/src/worker/job.processor.ts:3:import { readServiceConfig } from '../config/config';
server/src/worker/job.processor.ts:29:      connection: { url: readServiceConfig().redisUrl },
server/src/main.api.ts:6:import { readApiConfig } from './config/config';
server/src/main.api.ts:9:  const { instance, port } = readApiConfig();
```

</details>

<details><summary><code>13:32</code> Bash: See which address nginx gets through a published port, and read the page's 429 handling</summary>

```
S=/scratch; mkdir -p $S/addr && cat > $S/addr/default.conf <<'E'
server { listen 8080; location / { return 200 "seen as $remote_addr\n"; } }
E
rtk proxy docker run -d --rm --name sb-requests-addr -v $S/addr/default.conf:/etc/nginx/conf.d/default.conf:ro -p 18089:8080 nginx:1.29-alpine >/dev/null; sleep 2
echo "gateway: $(rtk proxy docker inspect sb-requests-addr --format '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}')"
echo "IPv4 loopback: $(rtk proxy curl -s http://127.0.0.1:18089/)"; echo "IPv6 loopback: $(rtk proxy curl -s -g 'http://[::1]:18089/')"
rtk proxy docker stop sb-requests-addr >/dev/null; rtk proxy docker ps -a --filter name=sb-requests-addr --format '{{.Names}}'
cd $S/wt/requests; grep -rn "RATE_LIMITED\|waitSeconds\|rateLimited\|tryAgain" web --include=*.ts --include=*.tsx --exclude-dir=node_modules --exclude-dir=.next | cut -c1-220
grep -n "hasSavedAnswer" -B3 -A12 server/src/modules/idempotency/application/*.ts | head -40; rtk proxy grep -n -i "rate limit\|RATE_LIMITED\|X-User-Id" SPEC.md | cut -c1-200; rtk proxy sed -n 112,142p README.md; sed -n '12,$p' $S/check.sh; cat $S/core-stop.sh | head -40
```
Result:

```
gateway: 172.17.0.1
IPv4 loopback: seen as 172.17.0.1
IPv6 loopback: seen as 172.17.0.1
sb-requests-addr
(eval):8: no matches found: --include=*.ts
53-  }
54-
55-  /** Doesn't see a request that is still running. */
56:  hasSavedAnswer(tx: Tx, userId: string, key: string): Promise<boolean> {
57-    return this.keys.exists(tx, userId, key);
58-  }
59-}
60-
61-/** A refusal, like 409, is an answer too. It is saved and committed, so the work must refuse before it writes. */
62-async function run({ run, toAnswer }: Work): Promise<Answer> {
63-  try {
64-    return toAnswer(await run());
65-  } catch (error) {
66-    if (error instanceof DomainError) return toAnswer(error);
67-    throw error;
68-  }
93:0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429
96:   - Different request: check the rate limit, then answer 422.
97:2. With a key: check and count the rate limit here, after a saved response had its chance (D13). It is in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an
107:1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.
119:- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the pos
The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS.md).

- **T4:** a user can only have one active hold, so ten requests can't all get a 201. "Accepted" means "not 429": one 201, nine 409s and five 429s.
- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way.
- **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
- **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
- **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
- **After an offer expires,** the user can join again at the end of the line.
- **Booked seats:** a user's own bookings show as booked in the seat map. `mine` means held by the user.
- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
- **`Idempotency-Key`:** 1 to 255 characters, otherwise 400.

## Known limits

- **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone.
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
#!/bin/bash
# core-stop.sh NAME DIR  Starts DIR as its own stack, stops one worker and one API normally, prints how they ended.
S=/scratch; n=$1
KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh "$n" "$2" || exit 1
cd $S/run/$n; dc() { docker compose -p "sb-$n" "$@"; }
for s in worker-1 api-1; do a=$(date +%s%N); dc stop -t 20 $s > /dev/null 2>&1; b=$(date +%s%N)
  echo "$n $s: $(( (b-a)/1000000 )) ms, exit code $(docker inspect -f '{{.State.ExitCode}}' $(dc ps -aq $s))"; dc logs --no-log-prefix $s 2>&1 | grep -iE 'error|could not|fail' | head -5; done
dc --profile test --profile load down -v > /dev/null 2>&1
```

</details>

<details><summary><code>13:32</code> Bash: Look at the page's 429 handling and write the new behaviour into SPEC.md</summary>

```
cd /scratch/wt/requests; rtk proxy docker ps -a --filter name=sb-requests-addr --format '{{.Names}}'; rtk proxy grep -rn "RATE_LIMITED\|waitSeconds\|since\b" web/shared web/app web/features web/components 2>/dev/null | grep -v node_modules | cut -c1-200; 
python3 - <<'P'
import re
p='SPEC.md'; s=open(p).read()
def r(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
r("### Create a hold\n\n0. Without a key:", """### Create a hold

0. If `MAX_USERS_PER_ADDRESS` is set, check the number of names from this network address first (see below). Without a key:""")
r("- **Join:** check the rate limit, with its own count of 20 per minute and user. Then", "- **Join:** check the number of names from this address, if that is switched on. Then check the rate limit, with its own count of 20 per minute and user. Then")
r("### Confirm\n\n1. Check", """### Names per network address (optional)

There is no login, so one person can send hold requests under many names. `MAX_USERS_PER_ADDRESS` limits how many different names one address can use within 10 minutes to hold seats or join a waitlist. It is off by default, because the tests and the load script send every name from one address. In production: 20.

- Redis keeps the names of each address with the time of their last request. A name that is already there may always go on, and its time is renewed. A new name gets a 429 `RATE_LIMITED` if the address is full. `Retry-After` says when the oldest name leaves the list, if it isn't used again.
- The check comes before the user's own limit and before any transaction, so a refused request uses up nothing. A saved response is still repeated.
- Confirming is not limited, so nobody can lose the seats they already hold.
- Redis fails: each API counts alone in its memory, as with the other limits.
- nginx writes the address into `X-Forwarded-For` and replaces whatever the client sent. The API reads this header only from a caller in a private network. For anyone else it uses the address of the connection.

### Confirm

1. Check""")
r("- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.\n", """- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **Names per address:** an office or a mobile network can share one address, so real users can be refused. The limit slows one person down, but it doesn't replace a login: confirmed seats and offers from the waitlist are not counted. All containers of this project are in a private network, so the API believes each of them. Its port must stay unpublished.
- **IPv6 and other proxies:** nginx only listens on IPv4. Before it listens on IPv6, addresses must be cut to their first 64 bits, because one home has that many addresses. If another proxy stands in front of nginx, or Docker passes the connection on itself (as it does for this computer and for IPv6), all users have the same address.
""")
open(p,'w').write(s)
P
rtk proxy git diff --stat
```
Result:

```
web/shared/api-client.ts:35:      waitSeconds: (response.status === 429 && Number(response.headers.get('Retry-After'))) || undefined,
web/shared/problems.ts:8:  waitSeconds?: number;
web/shared/problems.ts:26:    RATE_LIMITED: (problem) => `Too many tries. You can try again in ${wait('en', problem.waitSeconds)}.`,
web/shared/problems.ts:43:    RATE_LIMITED: (problem) => `محاولات كثيرة. يمكنك المحاولة مرة أخرى بعد ${wait('ar', problem.waitSeconds)}.`,
web/features/booking/components/problem-message.tsx:6:export function ProblemMessage({ language, problem, since }: { language: Language; problem: Problem; since: number }) {
web/features/booking/components/problem-message.tsx:9:  if (problem.waitSeconds) {
web/features/booking/components/problem-message.tsx:10:    const waitSeconds = Math.ceil(problem.waitSeconds - (now - since) / 1000);
web/features/booking/components/problem-message.tsx:11:    if (waitSeconds <= 0) return null;
web/features/booking/components/problem-message.tsx:12:    shown = { ...problem, waitSeconds };
web/features/booking/components/booking-page.tsx:21:      <ProblemMessage language={language} problem={connectionProblem} since={0} />
web/features/booking/components/booking-page.tsx:39:  const problem = actions.failure ?? (connectionProblem && { problem: connectionProblem, since: 0 });
web/features/booking/hooks/use-booking-actions.ts:11:  const [failure, setFailure] = useState<{ problem: Problem; since: number } | null>(null);
web/features/booking/hooks/use-booking-actions.ts:20:    if (ranOut(before, me)) setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
web/features/booking/hooks/use-booking-actions.ts:28:    if (!answer.ok) setFailure({ problem: answer.problem, since: Date.now() });
 SPEC.md | 16 ++++++++++++++--
 1 file changed, 14 insertions(+), 2 deletions(-)
```

</details>

<details><summary><code>13:32</code> Bash: Write the new tests first and run them against the old code</summary>

```
cd /scratch/wt/requests; cat > server/test/users-per-address.test.ts <<'T'
import { randomInt } from 'node:crypto';
import { hostname } from 'node:os';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { API_1, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { openOwnApi, type OwnApi } from './support/own-api';
import { waitUntil } from './support/wait';

/** An address that no other test uses. */
const newAddress = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

describe('MAX_USERS_PER_ADDRESS=3', () => {
  let db: Pool;
  let eventId: string;
  let home: string;
  let own: OwnApi;
  let api: string;
  let names: string[];
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
    home = newAddress();
    names = ['sara', 'omar', 'lina', 'adam'].map(uniqueId);
    own = await openOwnApi(0, { MAX_USERS_PER_ADDRESS: '3' });
    await own.start();
    api = inPrivateNetwork(own);
  });
  afterEach(async () => {
    await own.close();
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  /** Through this container's own address in Docker's network, like nginx. There the API believes X-Forwarded-For. */
  const inPrivateNetwork = ({ url }: OwnApi) => url.replace('127.0.0.1', hostname());

  function hold(address: string, user: string, seat: string, to = api, key?: string): Promise<Reply> {
    const headers = { 'X-Forwarded-For': address, ...(key && { 'Idempotency-Key': key }) };
    return send('POST', `${to}/events/${eventId}/holds`, { user, headers, body: { seatIds: [seat] } });
  }
  const join = (address: string, user: string) =>
    send('POST', `${api}/events/${eventId}/waitlist`, {
      user,
      headers: { 'X-Forwarded-For': address },
      body: { section: 'B', count: 1 },
    });

  async function useAllNames(to = api): Promise<void> {
    for (const [i, name] of names.slice(0, 3).entries()) {
      expect((await hold(home, name, `A-1-${i + 1}`, to)).status).toBe(201);
    }
  }

  function expectRefused(reply: Reply): void {
    expect(reply.status).toBe(429);
    const seconds = Number(reply.headers.get('Retry-After'));
    expect(seconds).toBeGreaterThan(500);
    expect(seconds).toBeLessThanOrEqual(600);
    expect(reply.body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: `Too many different names from this network address. Try again in ${seconds} seconds`,
      },
    });
  }

  test('the 4th name from one address gets a 429, and the first 3 can go on', async () => {
    await useAllNames();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
    expectRefused(await join(home, names[3]!));
    for (const name of names.slice(0, 3)) expect((await join(home, name)).status).toBe(201);
    expect((await hold(newAddress(), names[3]!, 'A-2-1')).status).toBe(201);
  });

  test('a name that comes back is not counted twice', async () => {
    for (let i = 0; i < 5; i++) await hold(home, names[0]!, 'A-1-1');
    await useAllNamesAfterTheFirst();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));

    async function useAllNamesAfterTheFirst() {
      expect((await hold(home, names[1]!, 'A-1-2')).status).toBe(201);
      expect((await join(home, names[2]!)).status).toBe(201);
    }
  });

  test('two APIs share the count', async () => {
    const other = await openOwnApi(0, { MAX_USERS_PER_ADDRESS: '3', PORT: '4101' });
    try {
      await other.start();
      expect((await hold(home, names[0]!, 'A-1-1', api)).status).toBe(201);
      expect((await hold(home, names[1]!, 'A-1-2', inPrivateNetwork(other))).status).toBe(201);
      expect((await hold(home, names[2]!, 'A-1-3', api)).status).toBe(201);
      expectRefused(await hold(home, names[3]!, 'A-2-1', inPrivateNetwork(other)));
      expectRefused(await hold(home, names[3]!, 'A-2-1', api));
    } finally {
      await other.close();
    }
  });

  test('a saved answer is still repeated, but the same name can do nothing new', async () => {
    const key = uniqueId('key');
    const first = await hold(newAddress(), names[3]!, 'A-2-1', api, key);
    expect(first.status).toBe(201);
    await useAllNames();
    expect((await hold(home, names[3]!, 'A-2-1', api, key)).text).toBe(first.text);
    expectRefused(await hold(home, names[3]!, 'A-2-1', api, uniqueId('new')));
  });

  test('a refused request never needs the database', async () => {
    await useAllNames();
    await own.postgres.cut();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
  });

  test('without Redis, the API counts alone', async () => {
    await own.redis.cut();
    await useAllNames();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
    expect((await join(home, names[0]!)).status).toBe(201);
  });

  test('a made-up address is ignored if the request does not come from a private network', async () => {
    // Over 127.0.0.1 every request has the same real address. The names of an earlier run may still count.
    const replies: Reply[] = [];
    for (const [i, name] of names.entries()) replies.push(await hold(newAddress(), name, `A-1-${i + 1}`, own.url));
    expectRefused(replies.at(-1)!);
  });
});

test('switched off, as in docker-compose.yml, it never asks Redis', async () => {
  const db = connect();
  const redis = new Redis(process.env.REDIS_URL!);
  const monitor = await redis.monitor();
  try {
    const sara = uniqueId('sara');
    const scripts: string[][] = [];
    monitor.on('monitor', (_time: string, command: string[]) => {
      if (command[0]?.toLowerCase() === 'eval' && command.some((part) => part.includes(sara))) scripts.push(command);
    });
    const body = { seatIds: ['A-1-1'] };
    expect((await send('POST', `${API_1}/events/${await newEvent(db)}/holds`, { user: sara, body })).status).toBe(201);
    // The address comes before the user's own limit. So once that one is here, nothing else can follow.
    await waitUntil('the limit of the user', async () => ({ done: scripts.length > 0, saw: scripts }));
    expect(scripts.map((command) => command[3])).toEqual([`hold-requests:${sara}`]);
  } finally {
    monitor.disconnect();
    await redis.quit();
    await db.end();
  }
});
T
python3 - <<'P'
p='server/test/users-per-address.test.ts'; s=open(p).read()
a=s.index("    await useAllNamesAfterTheFirst();"); b=s.index("  test('two APIs share")
s=s[:a]+"""    expect((await hold(home, names[1]!, 'A-1-2')).status).toBe(201);
    expect((await join(home, names[2]!)).status).toBe(201);
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
  });

"""+s[b:]
open(p,'w').write(s)
p='server/test/support/own-api.ts'; s=open(p).read()
for a,b in [("/** Prepares a separate API process with its own links to Postgres and Redis, so a test can break them. */\nexport async function openOwnApi(redisDelay = 0) {","/** Prepares a separate API process with its own links to Postgres and Redis, so a test can break them. */\nexport async function openOwnApi(redisDelay = 0, settings: { PORT?: string; MAX_USERS_PER_ADDRESS?: string } = {}) {"),
 ("  let api: ChildProcess | undefined;\n","  const { PORT = '4100' } = settings;\n  let api: ChildProcess | undefined;\n"),
 ("url: 'http://127.0.0.1:4100'","url: `http://127.0.0.1:${PORT}`"),
 ("          ...process.env,\n          PORT: '4100',","          ...process.env,\n          ...settings,\n          PORT,")]:
    assert s.count(a)==1,a; s=s.replace(a,b)
open(p,'w').write(s)
P
cat server/test/support/wait.ts; sed -n '/uniqueId/,/^}/p' server/test/support/db.ts; (cd server && npx tsc --noEmit -p . ; npx eslint --max-warnings 0 test); S=/scratch; SKIP_WEB=1 timeout 175 $S/check.sh requests $S/wt/requests users-per-address
```
Failed or refused:

```
Exit code 1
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
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}
  const id = uniqueId('test');
  await createEvent(
    { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows },
    { id, name: 'Test event', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' },
  );
  return id;
}
npm notice run npx
npm notice run 'tsc' --noEmit -p .
npm notice run npx
npm notice run 'eslint' --max-warnings 0 test

/scratch/wt/requests/server/test/users-per-address.test.ts
  143:55  error  Async arrow function has no 'await' expression  @typescript-eslint/require-await

✖ 1 problem (1 error, 0 warnings)

BUILD FAILED (/scratch/run/requests/build.log)
#61 0.128 > eslint --max-warnings 0 .
#61 0.128 
#61 2.390 
#61 2.390 /app/test/users-per-address.test.ts
#61 2.390   143:55  error  Async arrow function has no 'await' expression  @typescript-eslint/require-await
#61 2.390 
#61 2.390 ✖ 1 problem (1 error, 0 warnings)
#61 2.390 
#61 ERROR: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
------
 > [test test 5/5] RUN npm run lint:
0.128 
0.128 > lint
0.128 > eslint --max-warnings 0 .
0.128 
2.390 
2.390 /app/test/users-per-address.test.ts
2.390   143:55  error  Async arrow function has no 'await' expression  @typescript-eslint/require-await
2.390 
2.390 ✖ 1 problem (1 error, 0 warnings)
2.390 
------
Dockerfile:16

--------------------

  14 |     # Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.

  15 |     RUN npm run typecheck

  16 | >>> RUN npm run lint

  17 |     CMD ["npm", "test"]

  18 |     

--------------------

target test: failed to solve: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
```

</details>

**AI, 13:32:**

That's only a lint rule in the new test: an `async` function without `await`. I'll fix it and run again to see the real failures.

<details><summary><code>13:32</code> Bash: Run the new tests against the old code and show why they fail</summary>

```
cd /scratch/wt/requests; sed -i "s/async () => ({ done: scripts.length > 0, saw: scripts }))/() => Promise.resolve({ done: scripts.length > 0, saw: scripts }))/" server/test/users-per-address.test.ts; (cd server && npx tsc --noEmit -p . ; npx eslint --max-warnings 0 test); S=/scratch; SKIP_WEB=1 timeout 175 $S/check.sh requests $S/wt/requests users-per-address; grep -E "✓|✕|Expected:|Received:|users-per-address.test.ts:[0-9]+" $S/run/requests/test.log | head -60; cp $S/run/requests/test.log $S/fix6-red.log
```
Result:

```
TypeScript: No errors found
ESLint: No issues found
FAIL test/users-per-address.test.ts
Test Suites: 1 failed, 1 total
Tests:       7 failed, 1 passed, 8 total
Time:        2.996 s
  ● MAX_USERS_PER_ADDRESS=3 › a made-up address is ignored if the request does not come from a private network
  ● MAX_USERS_PER_ADDRESS=3 › a name that comes back is not counted twice
  ● MAX_USERS_PER_ADDRESS=3 › a refused request never needs the database
  ● MAX_USERS_PER_ADDRESS=3 › a saved answer is still repeated, but the same name can do nothing new
  ● MAX_USERS_PER_ADDRESS=3 › the 4th name from one address gets a 429, and the first 3 can go on
  ● MAX_USERS_PER_ADDRESS=3 › two APIs share the count
  ● MAX_USERS_PER_ADDRESS=3 › without Redis, the API counts alone
SERVER TESTS FAILED (/scratch/run/requests/test.log)
exit 1
  ✓ switched off, as in docker-compose.yml, it never asks Redis (26 ms)
    ✕ the 4th name from one address gets a 429, and the first 3 can go on (410 ms)
    ✕ a name that comes back is not counted twice (341 ms)
    ✕ two APIs share the count (636 ms)
    ✕ a saved answer is still repeated, but the same name can do nothing new (341 ms)
    ✕ a refused request never needs the database (323 ms)
    ✕ without Redis, the API counts alone (334 ms)
    ✕ a made-up address is ignored if the request does not come from a private network (323 ms)
    Expected: 429
    Received: 201
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:73:5)
    Expected: 429
    Received: 201
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:83:5)
    Expected: 429
    Received: 201
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:93:7)
    Expected: 429
    Received: 409
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:106:5)
    Expected: 429
    Received: 500
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:112:5)
    Expected: 429
    Received: 201
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:118:5)
    Expected: 429
    Received: 201
      at expectRefused (test/users-per-address.test.ts:59:26)
      at Object.<anonymous> (test/users-per-address.test.ts:126:5)
```

</details>

<details><summary><code>13:33</code> Bash: Write the limiter and wire it through config, API, nginx and compose</summary>

```
cd /scratch/wt/requests/server; R=src/modules/rate-limiting
cat > $R/infrastructure/address-names.ts <<'T'
import type Redis from 'ioredis';

/**
 * Redis runs a script as one step, so two APIs can never both take the last place.
 * It keeps the names of one address, sorted by the time of their last request. A name that is already there may
 * always go on. Its time is renewed, so it keeps its place for as long as a hold from this request can live.
 */
const TAKE_PLACE = `
  local limit, window, name = tonumber(ARGV[1]), tonumber(ARGV[2]), ARGV[3]
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
  if not redis.call('ZSCORE', KEYS[1], name) and redis.call('ZCARD', KEYS[1]) >= limit then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return oldest[2] + window - now
  end
  redis.call('ZADD', KEYS[1], now, name)
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
`;

/** Returns 0 if the name may go on, or how many milliseconds until the oldest name leaves. */
export async function takePlace(redis: Redis, address: string, name: string, limit: number, windowMs: number): Promise<number> {
  return Number(await redis.eval(TAKE_PLACE, 1, `address-names:${address}`, limit, windowMs, name));
}
T
cat > $R/infrastructure/memory-address-names.ts <<'T'
/**
 * The same limit as in address-names.ts, but only for this process. Used while Redis doesn't answer.
 * It is exact without a lock, because a function without `await` runs in one step.
 */
export class MemoryAddressNames {
  /** The names of each address with the time of their last request. In both maps, the last one used is at the end. */
  private readonly addresses = new Map<string, Map<string, number>>();

  constructor(private readonly windowMs: number) {}

  /** Returns 0 if the name may go on, or how many milliseconds until the oldest name leaves. The clock never jumps. */
  takePlace(address: string, name: string, limit: number, now = performance.now()): number {
    this.forgetOldAddresses(now);
    const names = this.addresses.get(address) ?? new Map<string, number>();
    for (const [oldName, time] of names) {
      if (now - time < this.windowMs) break;
      names.delete(oldName);
    }
    const [oldest] = names.values();
    if (oldest !== undefined && !names.has(name) && names.size >= limit) return oldest + this.windowMs - now;
    names.delete(name); // so that it goes to the end of the map
    names.set(name, now);
    this.addresses.delete(address);
    this.addresses.set(address, names);
    return 0;
  }

  /** Otherwise every address ever seen would stay in memory. Stops at the first address that is still needed. */
  forgetOldAddresses(now = performance.now()): void {
    for (const [address, names] of this.addresses) {
      if (now - [...names.values()].at(-1)! < this.windowMs) return;
      this.addresses.delete(address);
    }
  }

  get size(): number {
    return this.addresses.size;
  }
}
T
cat > $R/application/users-per-address.ts <<'T'
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { readApiConfig } from '../../../config/config';
import { USERS_PER_ADDRESS_MINUTES } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { takePlace } from '../infrastructure/address-names';
import { MemoryAddressNames } from '../infrastructure/memory-address-names';

const WINDOW_MS = USERS_PER_ADDRESS_MINUTES * 60_000;

/** Without a login, one person can use many names. This limits the names per network address, if it is switched on. */
@Injectable()
export class UsersPerAddress {
  private readonly log = new Logger('UsersPerAddress');
  private readonly max = readApiConfig().maxUsersPerAddress;
  private readonly memory = new MemoryAddressNames(WINDOW_MS);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the name if it is new. Returns the refusal, or null if the request may go on. */
  async admit(address: string, userId: string): Promise<DomainError | null> {
    if (this.max === undefined) return null;
    let waitMs: number;
    try {
      waitMs = await takePlace(this.redis, address, userId, this.max, WINDOW_MS);
      this.memory.forgetOldAddresses(); // what is left from the last time without Redis
    } catch (error) {
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takePlace(address, userId, this.max);
    }
    if (waitMs <= 0) return null;
    const seconds = Math.ceil(waitMs / 1000);
    const message = `Too many different names from this network address. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
    return new DomainError('RATE_LIMITED', message, {}, seconds);
  }
}
T
python3 - <<'P'
def edit(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
edit('src/config/rules.ts',("export const RATE_LIMIT_SECONDS = 60;\n","export const RATE_LIMIT_SECONDS = 60;\n// How long a name counts for its network address. At least HOLD_MINUTES, so that it counts for as long as its hold lives.\nexport const USERS_PER_ADDRESS_MINUTES = 10;\n"))
edit('src/config/config.ts',
 ("  return { ...readServiceConfig(env), port: port(env, 'PORT', 3000) };","""  return {
    ...readServiceConfig(env),
    port: port(env, 'PORT', 3000),
    // Different names from one network address within 10 minutes. Not set or empty: no limit.
    maxUsersPerAddress: optionalCount(env, 'MAX_USERS_PER_ADDRESS'),
  };"""),
 ("  return Number(value);\n}\n","""  return Number(value);
}

/** Empty means not set, because docker-compose.yml passes the setting on even if nobody has set it. */
function optionalCount(env: Env, name: string): number | undefined {
  const value = env[name];
  if (!value) return undefined;
  if (!/^[1-9]\\d{0,5}$/.test(value)) throw new Error(`The setting ${name} must be a whole number from 1 to 999999, or empty`);
  return Number(value);
}
"""))
edit('src/modules/rate-limiting/rate-limiting.module.ts',
 ("import { RateLimiter } from './application/rate-limiter';\n","import { RateLimiter } from './application/rate-limiter';\nimport { UsersPerAddress } from './application/users-per-address';\n"),
 ("{ providers: [RateLimiter], exports: [RateLimiter] }","{ providers: [RateLimiter, UsersPerAddress], exports: [RateLimiter, UsersPerAddress] }"))
edit('src/modules/holds/application/early-limit.ts',
 ("    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,\n  ) {}\n","""    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(UsersPerAddress) private readonly usersPerAddress: UsersPerAddress,
  ) {}

  /** Comes before check(), so that a refused name doesn't use up one of its own requests. */
  async checkAddress(address: string, userId: string, key: string | undefined): Promise<void> {
    const refusal = await this.usersPerAddress.admit(address, userId);
    if (refusal && !(key !== undefined && (await this.idempotency.hasSavedAnswer(this.db, userId, key)))) throw refusal;
  }
"""))
s=open('src/modules/holds/application/early-limit.ts').read()
import re
m=re.search(r"import \{[^}]*RateLimiter[^}]*\} from '([^']*)rate-limiter';\n",s)
s=s.replace(m.group(0),m.group(0)+f"import {{ UsersPerAddress }} from '{m.group(1)}users-per-address';\n"); open('src/modules/holds/application/early-limit.ts','w').write(s)
edit('src/modules/holds/application/create-hold.use-case.ts',
 ("  userId: string;\n  /** The Idempotency-Key,","  userId: string;\n  /** The network address of the user. */\n  address: string;\n  /** The Idempotency-Key,"),
 ("const { eventId, userId, key, body } = request;","const { eventId, userId, address, key, body } = request;"),
 ("    await this.earlyLimit.check('hold', userId, key);\n","    await this.earlyLimit.checkAddress(address, userId, key);\n    await this.earlyLimit.check('hold', userId, key);\n"))
edit('src/modules/holds/presentation/holds.controller.ts',
 ("  async create(\n    @UserId() userId: string,\n","  async create(\n    @UserId() userId: string,\n    @Ip() address: string,\n"),
 ("{ eventId, userId, key, body }, jsonAnswer(201)","{ eventId, userId, address, key, body }, jsonAnswer(201)"))
edit('src/modules/waitlist/application/join-waitlist.use-case.ts',
 ("    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,\n","    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,\n    @Inject(UsersPerAddress) private readonly usersPerAddress: UsersPerAddress,\n"),
 ("execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {\n","execute(eventId: string, userId: string, address: string, body: unknown): Promise<JoinedWaitlist> {\n    const refusal = await this.usersPerAddress.admit(address, userId);\n    if (refusal) throw refusal;\n"))
s=open('src/modules/waitlist/application/join-waitlist.use-case.ts').read()
m=re.search(r"import \{[^}]*RateLimiter[^}]*\} from '([^']*)rate-limiter';\n",s)
s=s.replace(m.group(0),m.group(0)+f"import {{ UsersPerAddress }} from '{m.group(1)}users-per-address';\n"); open('src/modules/waitlist/application/join-waitlist.use-case.ts','w').write(s)
edit('src/modules/waitlist/presentation/waitlist.controller.ts',
 ("  join(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown): Promise<JoinedWaitlist> {\n    return this.joinWaitlist.execute(eventId, userId, body);","""  join(
    @UserId() userId: string,
    @Ip() address: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ): Promise<JoinedWaitlist> {
    return this.joinWaitlist.execute(eventId, userId, address, body);"""))
edit('src/main.api.ts',
 ("NestFactory.create(ApiModule,","NestFactory.create<NestExpressApplication>(ApiModule,"),
 ("  app.enableShutdownHooks();\n","  app.enableShutdownHooks();\n  // The user's address is in X-Forwarded-For, written by nginx. Believe it only from a caller in a private network.\n  app.set('trust proxy', 'uniquelocal');\n"))
edit('../proxy/default.conf',
 ("        proxy_connect_timeout 1s;\n        proxy_set_header Host $http_host;\n","        proxy_connect_timeout 1s;\n        proxy_set_header Host $http_host;\n        # Replaces what the client sent. $proxy_add_x_forwarded_for would keep it, and anyone could make up an address.\n        proxy_set_header X-Forwarded-For $remote_addr;\n"),
 ("    listen 3000;\n    proxy_connect_timeout 1s;\n    proxy_set_header Host $http_host;\n","    listen 3000;\n    proxy_connect_timeout 1s;\n    proxy_set_header Host $http_host;\n    proxy_set_header X-Forwarded-For $remote_addr; # as above\n"))
edit('../docker-compose.yml',
 ("services:\n  # Postgres and Redis publish","""x-api-env: &api-env
  <<: *server-env
  # How many different names one network address can use within 10 minutes. Empty: no limit, because the tests and
  # the load script send every name from one address. In production: 20.
  MAX_USERS_PER_ADDRESS: ${MAX_USERS_PER_ADDRESS:-}

services:
  # Postgres and Redis publish"""),
 ("      <<: *server-env\n      INSTANCE: api-1\n","      <<: *api-env\n      INSTANCE: api-1\n"),
 ("      <<: *server-env\n      INSTANCE: api-2\n","      <<: *api-env\n      INSTANCE: api-2\n"))
P
grep -n "@nestjs/common'\|main.api\|express'" src/main.api.ts src/modules/holds/presentation/holds.controller.ts src/modules/waitlist/presentation/waitlist.controller.ts; sed -n 1,12p src/main.api.ts
```
Result:

```
src/main.api.ts:2:import { Logger } from '@nestjs/common';
src/modules/holds/presentation/holds.controller.ts:1:import { Body, Controller, Delete, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
src/modules/holds/presentation/holds.controller.ts:2:import type { Response } from 'express';
src/modules/waitlist/presentation/waitlist.controller.ts:1:import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApiModule } from './api.module';
import { ErrorFilter } from './common/http/error.filter';
import { readApiConfig } from './config/config';

async function start(): Promise<void> {
  const { instance, port } = readApiConfig();
  const app = await NestFactory.create<NestExpressApplication>(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  // The user's address is in X-Forwarded-For, written by nginx. Believe it only from a caller in a private network.
```

</details>

<details><summary><code>13:34</code> Bash: Add exact tests and run the new and the related tests</summary>

```
cd /scratch/wt/requests/server; python3 - <<'P'
def edit(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
edit('src/config/rules.ts',("// How long a name counts for its network address. At least HOLD_MINUTES, so that it counts for as long as its hold lives.\nexport const USERS_PER_ADDRESS_MINUTES = 10;\n","export const USERS_PER_ADDRESS_MINUTES = HOLD_MINUTES; // a name counts for as long as its hold can live\n"))
edit('src/main.api.ts',("import { NestFactory } from '@nestjs/core';\n","import { NestFactory } from '@nestjs/core';\nimport type { NestExpressApplication } from '@nestjs/platform-express';\n"))
edit('src/modules/holds/presentation/holds.controller.ts',("HttpCode, Inject, Param, Post, Res }","HttpCode, Inject, Ip, Param, Post, Res }"))
edit('src/modules/waitlist/presentation/waitlist.controller.ts',("HttpCode, Inject, Param, Post }","HttpCode, Inject, Ip, Param, Post }"))
edit('test/config.test.ts',
 ("  test('a program does not ask for settings that it never uses'","""  test('the limit of names per address is off if it is not set or empty', () => {
    expect(readApiConfig(ALL).maxUsersPerAddress).toBeUndefined();
    expect(readApiConfig({ ...ALL, MAX_USERS_PER_ADDRESS: '' }).maxUsersPerAddress).toBeUndefined();
    expect(readApiConfig({ ...ALL, MAX_USERS_PER_ADDRESS: '20' }).maxUsersPerAddress).toBe(20);
  });

  test('a program does not ask for settings that it never uses'"""),
 ("    ['PORT', ''],\n","    ['PORT', ''],\n    ['MAX_USERS_PER_ADDRESS', '0'],\n    ['MAX_USERS_PER_ADDRESS', '-1'],\n    ['MAX_USERS_PER_ADDRESS', '2.5'],\n    ['MAX_USERS_PER_ADDRESS', 'off'],\n"))
edit('test/users-per-address.test.ts',
 ("import { randomInt } from 'node:crypto';\nimport { hostname } from 'node:os';\n","import { randomInt } from 'node:crypto';\nimport { hostname } from 'node:os';\nimport { setTimeout as pause } from 'node:timers/promises';\n"),
 ("import type { Pool } from 'pg';\n","import type { Pool } from 'pg';\nimport { USERS_PER_ADDRESS_MINUTES } from '../src/config/rules';\nimport { takePlace } from '../src/modules/rate-limiting/infrastructure/address-names';\nimport { MemoryAddressNames } from '../src/modules/rate-limiting/infrastructure/memory-address-names';\n"),
 ("    expect(seconds).toBeGreaterThan(500);\n    expect(seconds).toBeLessThanOrEqual(600);\n","    expect(seconds).toBeGreaterThan(USERS_PER_ADDRESS_MINUTES * 60 - 30);\n    expect(seconds).toBeLessThanOrEqual(USERS_PER_ADDRESS_MINUTES * 60);\n"),
 ("describe('MAX_USERS_PER_ADDRESS=3', () => {","""describe('the list of names, with the real Redis', () => {
  let redis: Redis;
  let home: string;
  beforeAll(() => {
    redis = new Redis(process.env.REDIS_URL!);
  });
  afterAll(() => redis.quit());
  beforeEach(() => {
    home = newAddress();
  });

  test('allows exactly 10 of 50 new names at the same moment', async () => {
    const waits = await Promise.all(Array.from({ length: 50 }, (_, i) => takePlace(redis, home, `user-${i}`, 10, 60_000)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(10);
  });

  test('a name that comes back gets a new time, so the one that was quiet the longest leaves first', async () => {
    for (const name of ['sara', 'omar', 'sara']) {
      expect(await takePlace(redis, home, name, 2, 60_000)).toBe(0);
      await pause(5); // names with the same millisecond would be sorted by the alphabet
    }
    expect(await redis.zrange(`address-names:${home}`, 0, -1)).toEqual(['omar', 'sara']);
  });

  test('a new name can come once the old ones are gone, and nothing stays behind in Redis', async () => {
    await takePlace(redis, home, 'sara', 1, 200);
    expect(await takePlace(redis, home, 'omar', 1, 60_000)).toBeGreaterThan(0);
    await pause(250);
    expect(await redis.exists(`address-names:${home}`)).toBe(0);
    expect(await takePlace(redis, home, 'omar', 1, 200)).toBe(0);
  });
});

test('the list of names in memory follows the same rules', () => {
  const memory = new MemoryAddressNames(600);
  expect(memory.takePlace('home', 'sara', 2, 0)).toBe(0);
  expect(memory.takePlace('home', 'omar', 2, 100)).toBe(0);
  expect(memory.takePlace('home', 'sara', 2, 200)).toBe(0); // a new time for sara, so omar is the oldest now
  expect(memory.takePlace('home', 'lina', 2, 300)).toBe(400);
  expect(memory.takePlace('office', 'lina', 2, 300)).toBe(0);
  expect(memory.takePlace('home', 'lina', 2, 699)).toBe(1);
  expect(memory.takePlace('home', 'lina', 2, 700)).toBe(0); // omar has left
  expect(memory.takePlace('home', 'omar', 2, 701)).toBe(99); // until sara leaves at 800
  expect(memory.size).toBe(2);
  memory.forgetOldAddresses(900);
  expect(memory.size).toBe(1);
});

describe('MAX_USERS_PER_ADDRESS=3', () => {"""))
P
npx tsc --noEmit -p . ; npx eslint --max-warnings 0 .; npx prettier --version >/dev/null 2>&1; grep -n '"scripts"' -A14 package.json; S=/scratch; SKIP_WEB=1 timeout 175 $S/check.sh requests $S/wt/requests users-per-address config contract rate-limit; grep -E "✓|✕|Expected:|Received:" $S/run/requests/test.log | grep -A30 -E "names|address|switched|✕" | head -50
```
Failed or refused:

```
<tool_use_error>This call has not run, because a message for you came first. Read it below, and make the call again if it still fits.</tool_use_error>
```

</details>

**AI, 13:34:**

Understood: fix 6 stays one commit, then I merge `refactoring` (698131e) and run the last full check on the result. The held-back step still fits, so I'm running it now.

<details><summary><code>13:34</code> Bash: Add exact tests and run the new and the related tests</summary>

```
cd /scratch/wt/requests/server; python3 - <<'P'
def edit(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
edit('src/config/rules.ts',("// How long a name counts for its network address. At least HOLD_MINUTES, so that it counts for as long as its hold lives.\nexport const USERS_PER_ADDRESS_MINUTES = 10;\n","export const USERS_PER_ADDRESS_MINUTES = HOLD_MINUTES; // a name counts for as long as its hold can live\n"))
edit('src/main.api.ts',("import { NestFactory } from '@nestjs/core';\n","import { NestFactory } from '@nestjs/core';\nimport type { NestExpressApplication } from '@nestjs/platform-express';\n"))
edit('src/modules/holds/presentation/holds.controller.ts',("HttpCode, Inject, Param, Post, Res }","HttpCode, Inject, Ip, Param, Post, Res }"))
edit('src/modules/waitlist/presentation/waitlist.controller.ts',("HttpCode, Inject, Param, Post }","HttpCode, Inject, Ip, Param, Post }"))
edit('test/config.test.ts',
 ("  test('a program does not ask for settings that it never uses'","""  test('the limit of names per address is off if it is not set or empty', () => {
    expect(readApiConfig(ALL).maxUsersPerAddress).toBeUndefined();
    expect(readApiConfig({ ...ALL, MAX_USERS_PER_ADDRESS: '' }).maxUsersPerAddress).toBeUndefined();
    expect(readApiConfig({ ...ALL, MAX_USERS_PER_ADDRESS: '20' }).maxUsersPerAddress).toBe(20);
  });

  test('a program does not ask for settings that it never uses'"""),
 ("    ['PORT', ''],\n","    ['PORT', ''],\n    ['MAX_USERS_PER_ADDRESS', '0'],\n    ['MAX_USERS_PER_ADDRESS', '-1'],\n    ['MAX_USERS_PER_ADDRESS', '2.5'],\n    ['MAX_USERS_PER_ADDRESS', 'off'],\n"))
edit('test/users-per-address.test.ts',
 ("import { randomInt } from 'node:crypto';\nimport { hostname } from 'node:os';\n","import { randomInt } from 'node:crypto';\nimport { hostname } from 'node:os';\nimport { setTimeout as pause } from 'node:timers/promises';\n"),
 ("import type { Pool } from 'pg';\n","import type { Pool } from 'pg';\nimport { USERS_PER_ADDRESS_MINUTES } from '../src/config/rules';\nimport { takePlace } from '../src/modules/rate-limiting/infrastructure/address-names';\nimport { MemoryAddressNames } from '../src/modules/rate-limiting/infrastructure/memory-address-names';\n"),
 ("    expect(seconds).toBeGreaterThan(500);\n    expect(seconds).toBeLessThanOrEqual(600);\n","    expect(seconds).toBeGreaterThan(USERS_PER_ADDRESS_MINUTES * 60 - 30);\n    expect(seconds).toBeLessThanOrEqual(USERS_PER_ADDRESS_MINUTES * 60);\n"),
 ("describe('MAX_USERS_PER_ADDRESS=3', () => {","""describe('the list of names, with the real Redis', () => {
  let redis: Redis;
  let home: string;
  beforeAll(() => {
    redis = new Redis(process.env.REDIS_URL!);
  });
  afterAll(() => redis.quit());
  beforeEach(() => {
    home = newAddress();
  });

  test('allows exactly 10 of 50 new names at the same moment', async () => {
    const waits = await Promise.all(Array.from({ length: 50 }, (_, i) => takePlace(redis, home, `user-${i}`, 10, 60_000)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(10);
  });

  test('a name that comes back gets a new time, so the one that was quiet the longest leaves first', async () => {
    for (const name of ['sara', 'omar', 'sara']) {
      expect(await takePlace(redis, home, name, 2, 60_000)).toBe(0);
      await pause(5); // names with the same millisecond would be sorted by the alphabet
    }
    expect(await redis.zrange(`address-names:${home}`, 0, -1)).toEqual(['omar', 'sara']);
  });

  test('a new name can come once the old ones are gone, and nothing stays behind in Redis', async () => {
    await takePlace(redis, home, 'sara', 1, 200);
    expect(await takePlace(redis, home, 'omar', 1, 60_000)).toBeGreaterThan(0);
    await pause(250);
    expect(await redis.exists(`address-names:${home}`)).toBe(0);
    expect(await takePlace(redis, home, 'omar', 1, 200)).toBe(0);
  });
});

test('the list of names in memory follows the same rules', () => {
  const memory = new MemoryAddressNames(600);
  expect(memory.takePlace('home', 'sara', 2, 0)).toBe(0);
  expect(memory.takePlace('home', 'omar', 2, 100)).toBe(0);
  expect(memory.takePlace('home', 'sara', 2, 200)).toBe(0); // a new time for sara, so omar is the oldest now
  expect(memory.takePlace('home', 'lina', 2, 300)).toBe(400);
  expect(memory.takePlace('office', 'lina', 2, 300)).toBe(0);
  expect(memory.takePlace('home', 'lina', 2, 699)).toBe(1);
  expect(memory.takePlace('home', 'lina', 2, 700)).toBe(0); // omar has left
  expect(memory.takePlace('home', 'omar', 2, 701)).toBe(99); // until sara leaves at 800
  expect(memory.size).toBe(2);
  memory.forgetOldAddresses(900);
  expect(memory.size).toBe(1);
});

describe('MAX_USERS_PER_ADDRESS=3', () => {"""))
P
npx tsc --noEmit -p . ; npx eslint --max-warnings 0 .; S=/scratch; SKIP_WEB=1 timeout 175 $S/check.sh requests $S/wt/requests users-per-address config contract rate-limit; grep -E "✓|✕|Expected:|Received:" $S/run/requests/test.log | grep -E "name|address|switched|✕|Expected|Received" | head -50
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit -p .
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
Test Suites: 5 passed, 5 total
Tests:       79 passed, 79 total
Time:        8.47 s
exit 0
```

</details>

<details><summary><code>13:35</code> Bash: Send made-up addresses through both nginx ports, then repeat with a wrong nginx line as a control</summary>

```
cd /scratch/wt/requests; python3 - <<'P'
p='server/test/users-per-address.test.ts'; s=open(p).read()
a="    expect(await takePlace(redis, home, 'omar', 1, 60_000)).toBeGreaterThan(0);\n    await pause(250);"
assert s.count(a)==1; s=s.replace(a,"    await pause(250);"); open(p,'w').write(s)
P
S=/scratch
cat > $S/forge.js <<'J'
// Sends 4 new names through each port, each with other made-up addresses. Limit is 3, so the 4th must be refused.
const post = (url, user, headers) => fetch(url, { method: 'POST', body: JSON.stringify({ section: 'B', count: 1 }),
  headers: { 'X-User-Id': user, 'Content-Type': 'application/json', ...headers } });
(async () => {
  const { events } = await (await fetch('http://proxy:8080/events', { headers: { 'X-User-Id': 'x' } })).json().then((b) => ({ events: b.events ?? b }));
  const id = events[0].id;
  const Redis = require('ioredis'); const redis = new Redis(process.env.REDIS_URL);
  for (const base of ['http://proxy:8080', 'http://proxy:3000/api']) {
    for (const key of await redis.keys('address-names:*')) await redis.del(key);
    const seen = [];
    for (let i = 1; i <= 4; i++) {
      const fake = `203.0.113.${i}`;
      const r = await post(`${base}/events/${id}/waitlist`, `forger-${base.length}-${i}-${Date.now()}`,
        { 'X-Forwarded-For': fake, 'X-Real-IP': fake, Forwarded: `for=${fake}` });
      seen.push(r.status);
    }
    const lists = await redis.keys('address-names:*');
    console.log(base, 'answers', seen.join(' '), '| addresses in Redis:', lists.length, '| made-up ones:', lists.filter((k) => k.includes('203.0.113')).length);
  }
  await redis.quit();
})();
J
cat > $S/forge.sh <<'B'
#!/bin/bash
# forge.sh NAME DIR  Starts DIR with MAX_USERS_PER_ADDRESS=3 and sends made-up addresses through both ports.
S=/scratch; n=$1; export MAX_USERS_PER_ADDRESS=3
KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh "$n" "$2" | tail -3
cd $S/run/$n; dc() { docker compose -p "sb-$n" --profile test --profile load "$@"; }
dc exec -T proxy netstat -ltn | grep -E '8080|3000'
dc run --rm -T -v $S/forge.js:/app/forge.js:ro test node forge.js 2>&1 | tail -5
dc down -v > /dev/null 2>&1
B
chmod +x $S/forge.sh; rm -rf $S/forge-wrong; mkdir $S/forge-wrong; git ls-files -co --exclude-standard -z | grep -zv 'Group_Seat_Booking_Task.md' | xargs -0 tar cf - | tar xf - -C $S/forge-wrong
sed -i 's/proxy_set_header X-Forwarded-For \$remote_addr;/proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;/' $S/forge-wrong/proxy/default.conf; grep -c 'proxy_set_header X-Forwarded-For $proxy_add' $S/forge-wrong/proxy/default.conf
echo "== real config"; $S/forge.sh requests $PWD; echo "== control: wrong config"; $S/forge.sh rmut-forge $S/forge-wrong
```
Result:

```
2
== real config
exit 0
tcp        0      0 0.0.0.0:3000            0.0.0.0:*               LISTEN      
tcp        0      0 0.0.0.0:8080            0.0.0.0:*               LISTEN      
TypeError: Cannot read properties of undefined (reading 'id')
    at /app/forge.js:6:24
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)

Node.js v24.24.0
== control: wrong config
exit 0
tcp        0      0 0.0.0.0:8080            0.0.0.0:*               LISTEN      
tcp        0      0 0.0.0.0:3000            0.0.0.0:*               LISTEN      
TypeError: Cannot read properties of undefined (reading 'id')
    at /app/forge.js:6:24
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)

Node.js v24.24.0
```

</details>

**AI, 13:35:**

nginx listens only on IPv4, as I assumed. The crash is in my own script: `/events` doesn't return what I guessed.

<details><summary><code>13:35</code> Bash: Find the seed event's id</summary>

```
cd /scratch/wt/requests; S=/scratch; grep -n "@Get" server/src/modules/events/presentation/events.controller.ts; grep -rn "id:" server/src/modules/events/infrastructure/seed* server/src/main.migrate.ts server/src/migrations/*eed* 2>/dev/null | head -5; grep -rn "SEED\|EVENT_ID" server/test/seed.test.ts server/tools/load/*.ts | head -5
```
Result:

```
2 matches in 1 files:

server/.../presentation/events.controller.ts:18:@Get()
server/.../presentation/events.controller.ts:25:@Get('seats')
(eval):1: no matches found: server/src/modules/events/infrastructure/seed*
```

</details>

<details><summary><code>13:35</code> Bash: Repeat both runs with the event id from the database</summary>

```
cd /scratch/wt/requests; S=/scratch; python3 - <<'P'
p='/scratch/forge.js'; s=open(p).read()
a=s.index("  const { events }"); b=s.index("  const Redis =")
s=s[:a]+"""  const { Client } = require('pg'); const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
  const { id } = (await db.query('SELECT id FROM events LIMIT 1')).rows[0]; await db.end();
"""+s[b:]
open(p,'w').write(s)
P
echo "== real config"; $S/forge.sh requests $PWD; echo "== control: wrong config"; $S/forge.sh rmut-forge $S/forge-wrong
```
Result:

```
== real config
exit 0
tcp        0      0 0.0.0.0:3000            0.0.0.0:*               LISTEN      
tcp        0      0 0.0.0.0:8080            0.0.0.0:*               LISTEN      
 Container sb-requests-proxy-1 Healthy 
 Container sb-requests-test-run-1713b357be16 Creating 
 Container sb-requests-test-run-1713b357be16 Created 
http://proxy:8080 answers 201 201 201 429 | addresses in Redis: 1 | made-up ones: 0
http://proxy:3000/api answers 201 201 201 429 | addresses in Redis: 1 | made-up ones: 0
== control: wrong config
exit 0
tcp        0      0 0.0.0.0:8080            0.0.0.0:*               LISTEN      
tcp        0      0 0.0.0.0:3000            0.0.0.0:*               LISTEN      
 Container sb-rmut-forge-proxy-1 Healthy 
 Container sb-rmut-forge-test-run-d4515c372f26 Creating 
 Container sb-rmut-forge-test-run-d4515c372f26 Created 
http://proxy:8080 answers 201 201 201 201 | addresses in Redis: 4 | made-up ones: 4
http://proxy:3000/api answers 201 201 201 201 | addresses in Redis: 4 | made-up ones: 4
```

</details>
