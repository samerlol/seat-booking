# Review session with commands and results

Times are UTC, on 26 December 2026.

## User, 11:44

> Act as a senior software engineer read the task and find any critical or high issues related to security, performance bottlenecks, scalibility issues, write them in bullet points, and after that provide a professional prompt to change the code structure, it doesn't follow SOLID principles, Clean code, OOP, and enterprise  structure/ architure grade in folders and naming, point these issues and write a prompt to prepare a plan to solve them.

**AI, 11:44:**

I'll start with the task spec and the codebase, so that each finding points to real code.

<details><summary><code>11:44</code> Skill: engineering:code-review</summary>

```
engineering:code-review: Whole-repo review: critical/high security, performance, scalability issues plus architecture/SOLID/naming problems
```

</details>

<details><summary><code>11:44</code> Bash: Read the task spec and list tracked files with sizes</summary>

```
cat TASK.md && echo ---- && git ls-files | head -200 && echo ---- && git ls-files | grep -vE 'lock|\.svg|\.ico|\.png' | xargs wc -l | sort -n | tail -80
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
[... 197 lines cut ...]
    45 server/test/support/waitlist.ts
    52 server/test/health.test.ts
    53 server/src/load.ts
    53 server/src/me.controller.ts
    56 server/test/consistency.test.ts
    57 server/test/support/consistency.ts
    61 DESIGN.md
    62 web/test/texts.test.ts
    63 server/src/waitlist.ts
    63 web/app/use-booking.ts
    67 server/src/simulate-users.ts
    68 web/lib/api.ts
    70 server/test/seed.test.ts
    72 server/src/create-hold.ts
    72 server/src/holds.controller.ts
    78 server/test/load.test.ts
    80 server/src/background.ts
    80 server/test/events.test.ts
    82 server/src/serve-waitlist.ts
    86 server/test/t3-worker-crash.test.ts
    87 AI_MISTAKES.md
    87 server/test/t2-confirm-or-expire.test.ts
    94 server/src/idempotency.ts
   100 server/src/migrations/1798243200000-create-schema.ts
   102 server/test/expiry.test.ts
   102 server/test/schema.test.ts
   122 server/test/rate-limit.test.ts
   130 web/lib/texts.ts
   135 server/test/confirm-cancel.test.ts
   138 server/src/end-hold.ts
   145 README.md
   153 docker-compose.yml
   168 server/test/holds.test.ts
   174 web/app/parts.tsx
   184 DECISIONS.md
   188 SPEC.md
   194 web/app/page.tsx
   235 server/test/idempotency.test.ts
   379 server/test/waitlist.test.ts
  5590 total
````

</details>

<details><summary><code>11:44</code> Bash: Read API-side server source</summary>

```
cd /project/server && for f in api connections.module database errors user-id is-uuid rules events.controller holds.controller create-hold insert-hold end-hold idempotency rate-limit take-turn create-event migrate; do echo "=== src/$f.ts"; cat -n src/$f.ts; done
```
Result:

```
<persisted-output>
Output too large (35.3KB). Full output saved to: ~/.claude/projects/this-project/review-session/tool-results/bv4f5yztk.txt

Preview (first 2KB):
=== src/api.ts
 1 │ import 'reflect-metadata';
 2 │ import { Logger, Module } from '@nestjs/common';
 3 │ import { NestFactory } from '@nestjs/core';
 4 │ import { ConnectionsModule } from './connections.module';
 5 │ import { ErrorFilter } from './errors';
 6 │ import { EventsController } from './events.controller';
 7 │ import { HealthController } from './health.controller';
 8 │ import { HoldsController } from './holds.controller';
 9 │ import { Jobs } from './jobs';
10 │ import { MeController } from './me.controller';
11 │ import { WaitlistController } from './waitlist.controller';
12 │ 
13 │ @Module({ imports: [ConnectionsModule], controllers: [HealthController, EventsController, HoldsController, MeController, WaitlistController], providers: [Jobs] })
14 │ class ApiModule {}
15 │ 
16 │ async function start(): Promise<void> {
17 │   const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
18 │   app.enableShutdownHooks();
19 │   app.useGlobalFilters(new ErrorFilter());
20 │   await app.listen(process.env.PORT ?? 3000);
21 │   new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
22 │ }
23 │ 
24 │ void start();
=== src/connections.module.ts
 1 │ import { once } from 'node:events';
 2 │ import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
 3 │ import Redis from 'ioredis';
 4 │ import { DataSource } from 'typeorm';
 5 │ import { databaseOptions } from './database';
 6 │ 
 7 │ export const REDIS = Symbol('REDIS');
 8 │ 
 9 │ async function connectRedis(): Promise<Redis> {
10 │   const redis = new Redis(process.env.REDIS_URL!, {
11 │     // Fail at once when Redis is down, instead of keeping requests waiting for it to come back.
12 │     enableOfflineQueue: false,
13 │     commandTimeout: 250,
14 │   });
15 │   redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
16 │   // Wait for the first connection, so the first requests don't find Redis missing.
...
</persisted-output>
```

</details>

<details><summary><code>11:44</code> Bash: Read worker, waitlist, load and migration source</summary>

```
cd /project/server && for f in me.controller health.controller waitlist.controller waitlist serve-waitlist pick-seats queue jobs background worker load load-report simulate-users migrations/1798243200000-create-schema migrations/1798329600000-index-holds-by-user migrations/1798416000000-index-waitlist-by-user; do echo "=== src/$f.ts"; cat -n src/$f.ts; done; cat package.json Dockerfile tsconfig.json jest.config.js
```
Result:

```
<persisted-output>
Output too large (35.5KB). Full output saved to: ~/.claude/projects/this-project/review-session/tool-results/bosc158go.txt

Preview (first 2KB):
=== src/me.controller.ts
 1 │ import { Controller, Get, Inject } from '@nestjs/common';
 2 │ import { DataSource } from 'typeorm';
 3 │ import { UserId } from './user-id';
 4 │ 
 5 │ const SEAT_IDS = `ARRAY(
 6 │   SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
 7 │   WHERE hs.hold_id = h.id ORDER BY s.section, s.row, s.number) AS "seatIds"`;
 8 │ 
 9 │ @Controller('me')
10 │ export class MeController {
11 │   constructor(@Inject(DataSource) private readonly db: DataSource) {}
12 │ 
13 │   @Get()
14 │   me(@UserId() userId: string) {
15 │     // One snapshot for all the queries. Otherwise a hold confirmed in between could be missing from both lists.
16 │     return this.db.transaction('REPEATABLE READ', async (tx) => {
17 │       const [activeHold = null] = await tx.query(
18 │         `SELECT h.id AS "holdId", ${SEAT_IDS}, h.expires_at AS "expiresAt",
19 │                 h.waitlist_entry_id IS NOT NULL AS "fromWaitlist"
20 │          FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
21 │          ORDER BY h.created_at DESC LIMIT 1`,
22 │         [userId],
23 │       );
24 │       const bookings = await tx.query(
25 │         `SELECT b.id AS "bookingId", ${SEAT_IDS}
26 │          FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
27 │         [userId],
28 │       );
29 │       // Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
30 │       // user joins that section again, so the page can say that it expired.
31 │       const waitlist = await tx.query(
32 │         `SELECT e.id AS "entryId", e.section, e.count, e.status,
33 │                 CASE e.status WHEN 'waiting' THEN (
34 │                   SELECT count(*)::int FROM waitlist_entries w
35 │                   WHERE w.event_id = e.event_id AND w.section = e.section AND w.status = 'waiting' AND w.seq <= e.seq
...
</persisted-output>
```

</details>

<details><summary><code>11:44</code> Bash: Read infrastructure and web source</summary>

```
cat -n docker-compose.yml proxy/default.conf .github/workflows/ci.yml package.json; for f in web/lib/*.ts web/app/*.ts web/app/*.tsx web/next.config.ts web/package.json web/Dockerfile; do echo "=== $f"; cat -n $f; done
```
Result:

```
<persisted-output>
Output too large (41KB). Full output saved to: ~/.claude/projects/this-project/review-session/tool-results/b558vioy9.txt

Preview (first 2KB):
  1 │ name: seat-booking
  2 │ 
  3 │ x-server: &server
  4 │   build:
  5 │     context: ./server
  6 │     target: runtime
  7 │   image: seat-booking-server
  8 │   init: true
  9 │   restart: on-failure
 10 │ 
 11 │ x-server-env: &server-env
 12 │   DATABASE_URL: postgres://seats:seats@postgres:5432/seats
 13 │   REDIS_URL: redis://redis:6379
 14 │ 
 15 │ services:
 16 │   # Postgres and Redis publish no ports, so they can't clash with others on this computer.
 17 │   postgres:
 18 │     image: postgres:16-alpine
 19 │     environment:
 20 │       POSTGRES_USER: seats
 21 │       POSTGRES_PASSWORD: seats
 22 │       POSTGRES_DB: seats
 23 │     volumes:
 24 │       - postgres-data:/var/lib/postgresql/data
 25 │     healthcheck:
 26 │       # Over TCP on purpose: during its first start, Postgres runs a temporary
 27 │       # server on the local socket only, and would look ready too early.
 28 │       test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "seats"]
 29 │       interval: 1s
 30 │       timeout: 3s
 31 │       retries: 60
 32 │ 
 33 │   redis:
 34 │     image: redis:7-alpine
 35 │     healthcheck:
 36 │       test: ["CMD", "redis-cli", "ping"]
 37 │       interval: 1s
 38 │       timeout: 3s
 39 │       retries: 60
 40 │ 
 41 │   # Creates the tables and the seed event, then exits.
 42 │   migrate:
 43 │     <<: *server
 44 │     command: ["node", "dist/migrate.js"]
 45 │     environment:
 46 │       <<: *server-env
 47 │     depends_on:
 48 │       postgres: { condition: service_healthy }
 49 │ 
 50 │   api-1: &api
 51 │     <<: *server
 52 │     command: ["node", "dist/api.js"]
 53 │     environment:
 54 │       <<: *server-env
 55 │       INSTANCE: api-1
 56 │     depends_on: &server-needs
 57 │       migrate: { condition: service_completed_successfully }
 58 │       redis: { condition: service_healthy }
 59 │     healthcheck:
 60 │       test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/health"]
 61 │       interval: 1s
...
</persisted-output>
```

</details>

<details><summary><code>11:44</code> Bash: Read design, decisions, README and spec docs</summary>

```
cat DESIGN.md DECISIONS.md README.md AI_MISTAKES.md SPEC.md
```
Result:

```
<persisted-output>
Output too large (49.1KB). Full output saved to: ~/.claude/projects/this-project/review-session/tool-results/buvcbg75p.txt

Preview (first 2KB):
# Design

The full rules, tables and lock order are in [SPEC.md](SPEC.md). This page explains the main choice, its limits, and what I would watch.

## How double booking is prevented

Postgres is the only place that decides who has a seat. It does so in two layers:

1. **Lock, then check, then write.** A hold request first locks its seat rows, always in the same order. Then it checks that they are free, and then it writes. A second request for the same seat waits for the lock, sees that the seat is taken, and gets a clean 409.
2. **A unique index as a safety net.** A seat can only be in one hold that is active or confirmed. If the code has a bug, Postgres refuses the write.

Confirm, cancel, expiry and offers follow the same rule. A confirm and an expiry both lock the hold first and read the database clock after their last lock, so exactly one of them wins.

**Why this approach:** the hold, the seats, the booking and the saved response change in one transaction, so a crash can't leave half of them behind. Row locks also only slow down people who want the same seats.

**Does each layer matter?** Each was removed in a copy of the project, and the load script run against it:

| Removed | Double bookings | What users saw |
|---|---|---|
| Nothing | 0 | Clean 409s |
| The lock | 0, the index stopped them | 22 server errors |
| The lock and the index | **11** | Only clean 409s, so nobody would have noticed |

## What breaks first with 50,000 seats and 200,000 people

I measured this with a 50,000-seat event on one 8-core computer that also ran the database and the simulated users. The order matters more than the exact numbers.

| Order | What breaks | Measured | Why |
|---|---|---|---|
| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
...
</persisted-output>
```

</details>

<details><summary><code>11:44</code> Read: ~/.claude/projects/this-project/review-session/tool-results/bv4f5yztk.txt</summary>

Result:

```
[753 lines of this file were read]
```

</details>

<details><summary><code>11:44</code> Read: ~/.claude/projects/this-project/review-session/tool-results/bosc158go.txt</summary>

Result:

```
[775 lines of this file were read]
```

</details>

<details><summary><code>11:44</code> Read: ~/.claude/projects/this-project/review-session/tool-results/b558vioy9.txt</summary>

Result:

```
[977 lines of this file were read]
```

</details>

<details><summary><code>11:44</code> Read: ~/.claude/projects/this-project/review-session/tool-results/buvcbg75p.txt</summary>

Result:

```
[666 lines of this file were read]
```

</details>

**AI, 11:45:**

The code is small and well documented, so I won't rely on reading alone. I'll check whether I can run it in isolation and test the suspicious parts.

<details><summary><code>11:45</code> Bash: Check Docker state, images and machine resources</summary>

```
docker compose ls -a 2>&1 | head; docker ps --format '{{.Names}} {{.Ports}}' 2>&1 | head -20; docker images 2>/dev/null | grep -E 'seat-booking|postgres|redis|nginx|node' ; nproc; free -g | head -2; node -v; npm -v
```
Result:

```
NAME                  STATUS                  CONFIG FILES
[27 lines about other projects on this computer removed]
  seat-booking-test:latest [502MB]
  seat-booking-server:latest [354MB]
  seat-booking-web:latest [292MB]
  seat-booking-web-test:latest [955MB]
  node:24-alpine [244MB]
  postgres:16-alpine [435MB]
  redis:7-alpine [58.5MB]
  node:22-bookworm-slim [329MB]
[1 lines about other projects on this computer removed]
8
               total        used        free      shared  buff/cache   available
Mem:              30          16           4           0          12          14
v22.22.3
12.0.2
```

</details>

<details><summary><code>11:45</code> Bash: Map which source files tests import, and view history</summary>

```
grep -rn "from '\.\./\|from '\.\./\.\./" server/test web/test | sed -E "s/import (.*) from/\1 <-/" ; echo; git log --oneline | cat | head -60; echo; cat server/tsconfig.build.json; ls -a . server web
```
Result:

```
server/test/load.test.ts:2:{ countSeats, percentile95 } <- '../src/load-report';
server/test/load.test.ts:3:{ simulateUsers } <- '../src/simulate-users';
server/test/expiry.test.ts:3:{ EXPIRE_HOLD, QUEUE } <- '../src/queue';
server/test/waitlist.test.ts:3:{ CHECK_WAITLIST, QUEUE } <- '../src/queue';
server/test/idempotency.test.ts:4:{ QUEUE } <- '../src/queue';
server/test/t2-confirm-or-expire.test.ts:3:{ EXPIRE_HOLD, QUEUE } <- '../src/queue';
server/test/support/db.ts:3:{ createEvent } <- '../../src/create-event';
server/test/pick-seats.test.ts:1:{ pickSeats } <- '../src/pick-seats';
server/test/rate-limit.test.ts:4:{ takeTurn } <- '../src/take-turn';
web/test/texts.test.ts:3:{ explain, texts } <- '../lib/texts.ts';
web/test/attempt.test.ts:3:{ Attempts } <- '../lib/attempt.ts';
web/test/time.test.ts:3:{ countdown, eventTime } <- '../lib/time.ts';
web/test/ran-out.test.ts:3:type { Me } <- '../lib/api.ts';
web/test/ran-out.test.ts:4:{ ranOut } <- '../lib/ran-out.ts';

bef74b5 Add the README and DESIGN.md
ac0d78e Test that the rate limit lasts a full minute
7829fca Keep every rule number in rules.ts, as the spec says
ccb1ecf Record how the page reaches the API and when it gives up
2ca9eb8 Always tell the user when a hold ran out
5b43977 Add failing tests for telling the user that a hold ran out
f8f3d43 Add the web page in English and Arabic
9f9d0cc Describe the web page in the spec and add failing tests for it
c13715b Log that the load script ignored server errors
721546b Let the load script fail on unexpected errors
00b493f Add the load script: npm run load
d2b9e1f Add failing tests for the load script
7681d6f Record the rule for the length of an Idempotency-Key
aab4ce7 Answer a repeated request with the first response
2921560 Add failing tests for idempotency keys and T5
f892eb2 Say exactly what happens to a hold request when Redis does not answer
b6eb307 Test that the limit counts and adds in one step
4e9ffc7 Limit each user to 10 hold requests per minute
d7655a8 Add failing tests for the rate limit and T4
ba60b53 Look up the API addresses again soon after a failed lookup
f515433 Make the test for joining at once repeatable
5afa270 Correct the reasons given for the section locks
c7eca22 Test the section locks of joining and cancelling
6cf4b45 Test that a release is not lost while a worker finishes a section
95c350a Give released seats to the waitlist first
dda1de3 Add failing tests for the waitlist, offers and T3
16a5d72 Log a test that could not fail
fb30625 Test that old jobs and overdue holds do no harm
22a40e5 Confirm, cancel and expire holds, with two workers and /me
ccd5e4f Add failing tests for confirm, cancel, expiry, /me and T2
99df876 Wait for Redis before the API is ready, and stop the proxy from ignor...
a8a9ce5 Add a failing test: the API is ready before Redis is connected
0d1a20d Test that 6 seats are accepted
5d4d29b Fix a type error and check types before the tests run
55ca514 Hold seats: all or nothing, one active hold per user
7b82a40 Add failing tests for holds: T1, R2, R3 and R4
cf4b610 Add the event, the seat map, the user header and one error format
6d987ef Add failing tests for the event, the seat map and the user header
c45111e Run the type check in CI without starting the services
7d6d5ee Add the web container and CI
a151271 Run two APIs behind a proxy, two workers and a health check
6040cc8 Add failing tests for the health check
2ac2ef1 Create the tables and seed the event
257378c Add failing tests for the constraints and the seed
d4286d3 Add project skeleton with Postgres, Redis and a test container
ac38c35 Add the spec and the first AI mistakes
5d05fb3 Record design decisions before writing the spec

{
  "extends": "./tsconfig.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src", "types": ["node"] },
  "include": ["src"]
}
.git/
.github/
proxy/
server/
web/
node_modules/
src/
test/
app/
lib/
node_modules/
test/
.gitignore  60B
AI_MISTAKES.md  9.5K
DECISIONS.md  12.3K
DESIGN.md  4.7K
README.md  8.1K
SPEC.md  14.5K
TASK.md  11.0K
docker-compose.yml  3.7K
package.json  315B
.dockerignore  18B
Dockerfile  667B
jest.config.js  260B
package-lock.json  237.7K
package.json  674B
tsconfig.build.json  137B
tsconfig.json  390B
.dockerignore  19B
Dockerfile  476B
next.config.ts  312B
package-lock.json  39.6K
package.json  335B
tsconfig.json  597B
```

</details>

<details><summary><code>11:46</code> Bash: Build and start an isolated copy of the stack without published ports</summary>

```
S=/scratch; mkdir -p $S/review && cd $S/review
R=/project
docker build -q --target runtime -t seat-review-server $R/server 2>&1 | tail -3
docker build -q -t seat-review-web $R/web 2>&1 | tail -3
cat > compose.yml <<'EOF'
name: seat-review
x-s: &s
  image: seat-review-server
  init: true
x-e: &e
  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
  REDIS_URL: redis://redis:6379
services:
  postgres:
    image: postgres:16-alpine
    environment: { POSTGRES_USER: seats, POSTGRES_PASSWORD: seats, POSTGRES_DB: seats }
    healthcheck: { test: ["CMD","pg_isready","-h","127.0.0.1","-U","seats"], interval: 1s, retries: 60 }
  redis:
    image: redis:7-alpine
    healthcheck: { test: ["CMD","redis-cli","ping"], interval: 1s, retries: 60 }
  migrate:
    <<: *s
    command: ["node","dist/migrate.js"]
    environment: { <<: *e }
    depends_on: { postgres: { condition: service_healthy } }
  api-1: &api
    <<: *s
    command: ["node","dist/api.js"]
    environment: { <<: *e, INSTANCE: api-1 }
    depends_on: &d
      migrate: { condition: service_completed_successfully }
      redis: { condition: service_healthy }
  proxy: # stands in for nginx, so the web container finds its upstream
    <<: *api
    environment: { <<: *e, INSTANCE: api-2, PORT: "8080" }
  worker-1:
    <<: *s
    command: ["node","dist/worker.js"]
    environment: { <<: *e, INSTANCE: worker-1 }
    depends_on: *d
  worker-2:
    <<: *s
    command: ["node","dist/worker.js"]
    environment: { <<: *e, INSTANCE: worker-2 }
    depends_on: *d
  web:
    image: seat-review-web
    init: true
  probe:
    <<: *s
    command: ["sleep","infinity"]
    environment: { <<: *e }
EOF
docker compose -f compose.yml up -d 2>&1 | tail -15; sleep 6; docker compose -f compose.yml ps -a --format '{{.Service}} {{.Status}}'
```
Result:

```
sha256:27265b9346ea6ed8324a48384591df4cd1da7115d8c71360ff468e80d6f6620a
sha256:ce1a54a563198c385e929ff0c1fef95a7ec9b8810c8336b0f76c7d0daa109d7c
 Container seat-review-web-1 Started 
 Container seat-review-postgres-1 Healthy 
 Container seat-review-migrate-1 Starting 
 Container seat-review-migrate-1 Started 
 Container seat-review-migrate-1 Waiting 
 Container seat-review-redis-1 Healthy 
 Container seat-review-migrate-1 Exited 
 Container seat-review-worker-2-1 Starting 
 Container seat-review-worker-1-1 Starting 
 Container seat-review-api-1-1 Starting 
 Container seat-review-proxy-1 Starting 
 Container seat-review-worker-2-1 Started 
 Container seat-review-worker-1-1 Started 
 Container seat-review-api-1-1 Started 
 Container seat-review-proxy-1 Started 
api-1 Up 6 seconds
migrate Exited (0) 6 seconds ago
postgres Up 8 seconds (healthy)
probe Up 8 seconds
proxy Up 6 seconds
redis Up 8 seconds (healthy)
web Up 8 seconds
worker-1 Up 6 seconds
worker-2 Up 6 seconds
Shell cwd was reset to /project
```

</details>

<details><summary><code>11:46</code> Bash: Probe the isolated copy for abuse and validation problems</summary>

```
cd /scratch/review
cat > probe1.js <<'EOF'
const { Client } = require('/app/node_modules/pg');
const { createEvent } = require('/app/dist/create-event.js');
const { randomUUID } = require('crypto');
const A='http://api-1:3000', B='http://proxy:8080';
const pick=i=>i%2?A:B;
(async()=>{
  const db=new Client({connectionString:process.env.DATABASE_URL}); await db.connect();
  const q=async(s,v)=>(await db.query(s,v)).rows;
  const mk=async()=>{const id='e-'+randomUUID(); await createEvent({query:q},{id,name:'x',localStart:'2027-06-20 20:00',timezone:'Asia/Amman'}); return id;};
  const call=async(base,m,p,u,body,h={})=>{const t=performance.now(); const r=await fetch(base+p,{method:m,headers:{'X-User-Id':u,'Content-Type':'application/json',...h},body:body&&JSON.stringify(body)}); const text=await r.text(); return {s:r.status,ms:performance.now()-t,text,h:r.headers};};

  console.log('1. NUL byte in event id:'); 
  for (const [m,p,b] of [['GET','/events/%00'],['GET','/events/%00/seats'],['POST','/events/%00/holds',{seatIds:['A-1-1']}],['POST','/events/%00/waitlist',{section:'A',count:1}]]) { const r=await call(A,m,p,'u',b); console.log('  ',m,p,r.s,r.text); }

  console.log('2. seat map'); let r=await call(A,'GET','/events/summer-concert/seats','u',undefined,{'Accept-Encoding':'gzip'});
  console.log('   direct bytes',r.text.length,'encoding',r.h.get('content-encoding'),'etag',r.h.get('etag'),'x-powered-by',r.h.get('x-powered-by'));
  r=await fetch('http://web:3000/api/events/summer-concert/seats',{headers:{'X-User-Id':'u','Accept-Encoding':'gzip'}}); console.log('   via web encoding',r.headers.get('content-encoding'),r.status); await r.text();

  console.log('3. one client, invented names, holds the venue'); const ev=await mk();
  const seats=JSON.parse((await call(A,'GET',`/events/${ev}/seats`,'u')).text).map(s=>s.seatId); const groups=[]; for(let i=0;i<seats.length;i+=6) groups.push(seats.slice(i,i+6));
  let t=performance.now(); const rs=await Promise.all(groups.map((g,i)=>call(pick(i),'POST',`/events/${ev}/holds`,'bot-'+i+ev,{seatIds:g})));
  console.log('  ',groups.length,'requests',Math.round(performance.now()-t),'ms, 201s:',rs.filter(x=>x.s===201).length,'free seats left:',(await q(`select count(*)::int c from seats where event_id=$1 and status='free'`,[ev]))[0].c);

  console.log('4. confirm with random keys on a hold that does not exist, one user'); 
  const before=(await q('select count(*)::int c from idempotency_keys'))[0].c; t=performance.now(); const st={};
  for(let k=0;k<20;k++) (await Promise.all(Array.from({length:100},(_,i)=>call(pick(i),'POST',`/holds/${randomUUID()}/confirm`,'spammer',undefined,{'Idempotency-Key':randomUUID()+'x'.repeat(200)})))).forEach(x=>st[x.s]=(st[x.s]||0)+1);
  console.log('   statuses',st,'rows added',(await q('select count(*)::int c from idempotency_keys'))[0].c-before,Math.round(performance.now()-t),'ms');

  console.log('5. waitlist flood from one client, invented names'); t=performance.now(); const w={};
  for(let k=0;k<20;k++) (await Promise.all(Array.from({length:100},(_,i)=>call(pick(i),'POST',`/events/${ev}/waitlist`,`wl-${k}-${i}-${ev}`,{section:'A',count:1})))).forEach(x=>w[x.s]=(w[x.s]||0)+1);
  console.log('  ',w,Math.round(performance.now()-t),'ms');
  const holdId=JSON.parse(rs[0].text).holdId; await call(A,'DELETE',`/holds/${holdId}`,'bot-0'+ev); await new Promise(r=>setTimeout(r,2500));
  console.log('   after 6 seats were cancelled, given to:',(await q(`select user_id from holds where event_id=$1 and waitlist_entry_id is not null and status='active'`,[ev])).map(x=>x.user_id.slice(0,7)).join(' '));

  console.log('6. database work caused by requests that end in 429'); const ev2=await mk(); const u='lim-'+ev2;
  for(let i=0;i<10;i++) await call(A,'POST',`/events/${ev2}/holds`,u,{seatIds:['Z-1-1']});
  await new Promise(r=>setTimeout(r,1500));
  const stat=async()=>{await q('select pg_stat_force_next_flush()'); return (await q(`select sum(calls)::int c from pg_stat_statements`).catch(()=>[{c:null}]))[0].c;};
  const x0=(await q(`select (xact_commit+xact_rollback)::int x from pg_stat_database where datname='seats'`))[0].x; const c429={};
  (await Promise.all(Array.from({length:500},(_,i)=>call(pick(i),'POST',`/events/${ev2}/holds`,u,{seatIds:['A-1-1']},{'Idempotency-Key':randomUUID()})))).forEach(x=>c429[x.s]=(c429[x.s]||0)+1);
  await new Promise(r=>setTimeout(r,1500));
  const x1=(await q(`select (xact_commit+xact_rollback)::int x from pg_stat_database where datname='seats'`))[0].x;
  console.log('  ',c429,'transactions during that time',x1-x0,'dead key rows',(await q(`select n_dead_tup::int d from pg_stat_user_tables where relname='idempotency_keys'`))[0].d);
  await db.end();
})().catch(e=>{console.error(e);process.exit(1)});
EOF
docker cp probe1.js seat-review-probe-1:/tmp/p1.js >/dev/null && docker exec seat-review-probe-1 node /tmp/p1.js; docker logs seat-review-api-1-1 2>&1 | grep -vE "^\s+at " | cut -c1-200 | sort | uniq -c | sort -rn | head -12
```
Result:

```
1. NUL byte in event id:
   GET /events/%00 500 {"error":{"code":"INTERNAL_ERROR","message":"Something went wrong. Please try again"}}
   GET /events/%00/seats 500 {"error":{"code":"INTERNAL_ERROR","message":"Something went wrong. Please try again"}}
   POST /events/%00/holds 500 {"error":{"code":"INTERNAL_ERROR","message":"Something went wrong. Please try again"}}
   POST /events/%00/waitlist 500 {"error":{"code":"INTERNAL_ERROR","message":"Something went wrong. Please try again"}}
2. seat map
   direct bytes 34201 encoding null etag W/"8599-u70ARGEy8H6S/TvekOuYAuqHkI0" x-powered-by Express
   via web encoding gzip 200
3. one client, invented names, holds the venue
   84 requests 97 ms, 201s: 84 free seats left: 0
4. confirm with random keys on a hold that does not exist, one user
   statuses { '404': 2000 } rows added 2000 291 ms
5. waitlist flood from one client, invented names
   { '201': 2000 } 1623 ms
   after 6 seats were cancelled, given to: wl-0-0- wl-0-1- wl-0-2- wl-0-3- wl-0-5- wl-0-7-
6. database work caused by requests that end in 429
   { '429': 500 } transactions during that time 996 dead key rows 200
      4   where: 'unnamed portal parameter $1',
      4     where: 'unnamed portal parameter $1',
      4   table: undefined,
      4     table: undefined,
      4   severity: 'ERROR',
      4     severity: 'ERROR',
      4   schema: undefined,
      4     schema: undefined,
      4   routine: 'report_invalid_encoding_int'
      4     routine: 'report_invalid_encoding_int'
      4   position: undefined,
      4     position: undefined,
Shell cwd was reset to /project
```

</details>

**AI, 11:46:**

Several suspicions are confirmed. Next: does the rate limit (R8) hold under load, does one hot seat slow everyone else, and how do the workers handle a mass expiry?

<details><summary><code>11:47</code> Bash: Probe rate limit under load and connection pool starvation</summary>

```
cd /scratch/review
cat > probe2.js <<'EOF'
const { Client } = require('/app/node_modules/pg');
const { createEvent } = require('/app/dist/create-event.js');
const { randomUUID } = require('crypto');
const A='http://api-1:3000', B='http://proxy:8080'; const pick=i=>i%2?A:B; const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pct=(a,p)=>Math.round([...a].sort((x,y)=>x-y)[Math.ceil(a.length*p)-1]);
(async()=>{
  const db=new Client({connectionString:process.env.DATABASE_URL}); await db.connect();
  const q=async(s,v)=>(await db.query(s,v)).rows;
  const mk=async()=>{const id='e-'+randomUUID(); await createEvent({query:q},{id,name:'x',localStart:'2027-06-20 20:00',timezone:'Asia/Amman'}); return id;};
  const call=async(base,m,p,u,body,h={})=>{const t=performance.now(); const r=await fetch(base+p,{method:m,headers:{'X-User-Id':u,'Content-Type':'application/json',...h},body:body&&JSON.stringify(body)}); const text=await r.text(); return {s:r.status,ms:performance.now()-t,text};};
  const tally=a=>a.reduce((o,x)=>(o[x.s]=(o[x.s]||0)+1,o),{});

  const ev=await mk();
  console.log('A. rate limit while the API is busy with seat maps');
  for (const load of [0,500,1500,3000]) {
    const u='rl-'+randomUUID();
    const bg=Array.from({length:load},(_,i)=>call(pick(i),'GET',`/events/${ev}/seats`,'v'+i));
    await sleep(load?30:0);
    const mine=await Promise.all(Array.from({length:60},(_,i)=>call(pick(i),'POST',`/events/${ev}/holds`,u,{seatIds:['Z-9-9']})));
    const bgr=await Promise.all(bg);
    console.log('   seat map requests:',load,'| 60 hold requests of ONE user ->',tally(mine),'(limit is 10)', load?`| seat map p95 ${pct(bgr.map(x=>x.ms),.95)} ms`:'');
  }

  console.log('B. a hot seat and everyone else'); const ev2=await mk();
  const quiet=[]; for(let i=0;i<50;i++) quiet.push((await call(pick(i),'GET','/me','calm')).ms);
  const hot=Array.from({length:3000},(_,i)=>call(pick(i),'POST',`/events/${ev2}/holds`,`h-${i}-${ev2}`,{seatIds:['A-1-1']}));
  await sleep(50); const during=await Promise.all(Array.from({length:50},(_,i)=>call(pick(i),'GET','/me','calm'))); const hr=await Promise.all(hot);
  console.log('   /me p95 quiet',pct(quiet,.95),'ms, during 3000 requests for one seat',pct(during.map(x=>x.ms),.95),'ms; hot',tally(hr),'p95',pct(hr.map(x=>x.ms),.95),'ms');

  console.log('B2. one stuck transaction on one seat'); const ev3=await mk();
  const lock=new Client({connectionString:process.env.DATABASE_URL}); await lock.connect(); await lock.query('begin'); await lock.query(`select 1 from seats where event_id=$1 and id='A-1-1' for update`,[ev3]);
  const stuck=Array.from({length:24},(_,i)=>call(pick(i),'POST',`/events/${ev3}/holds`,`s-${i}-${ev3}`,{seatIds:['A-1-1']}));
  await sleep(500); const t=performance.now(); const others=Promise.all([call(A,'GET','/events/summer-concert','x'),call(B,'GET','/events/summer-concert','x')]); const h=await call(A,'GET','/health','x');
  console.log('   /health says',h.text); setTimeout(()=>lock.query('commit'),12000); await others; console.log('   GET /events (another event) answered after',Math.round(performance.now()-t),'ms; the lock was held 12 s'); await Promise.all(stuck); await lock.end();
  await db.end();
})().catch(e=>{console.error(e);process.exit(1)});
EOF
docker cp probe2.js seat-review-probe-1:/tmp/p2.js >/dev/null && docker exec seat-review-probe-1 node /tmp/p2.js; for c in api-1 proxy; do echo "$c fail-open log lines: $(docker logs seat-review-$c-1 2>&1 | grep -c 'went on without the limit')"; done; docker logs seat-review-api-1-1 2>&1 | grep 'without the limit' | tail -1
```
Result:

```
A. rate limit while the API is busy with seat maps
   seat map requests: 0 | 60 hold requests of ONE user -> { '400': 10, '429': 50 } (limit is 10) 
   seat map requests: 500 | 60 hold requests of ONE user -> { '400': 10, '429': 50 } (limit is 10) | seat map p95 183 ms
   seat map requests: 1500 | 60 hold requests of ONE user -> { '400': 10, '429': 50 } (limit is 10) | seat map p95 403 ms
   seat map requests: 3000 | 60 hold requests of ONE user -> { '400': 10, '429': 50 } (limit is 10) | seat map p95 1163 ms
B. a hot seat and everyone else
   /me p95 quiet 1 ms, during 3000 requests for one seat 834 ms; hot { '201': 1, '409': 2999 } p95 1755 ms
B2. one stuck transaction on one seat
   /health says {"database":"down","redis":"up","instance":"api-1"}
   GET /events (another event) answered after 13016 ms; the lock was held 12 s
api-1 fail-open log lines: 0
proxy fail-open log lines: 0
Shell cwd was reset to /project
```

</details>

<details><summary><code>11:47</code> Bash: Measure mass expiry and waitlist cost while auditing dependencies in parallel</summary>

```
cd /scratch/review
cat > probe3.js <<'EOF'
const { Client } = require('/app/node_modules/pg');
const { Queue } = require('/app/node_modules/bullmq');
const { createEvent } = require('/app/dist/create-event.js');
const { randomUUID } = require('crypto');
const A='http://api-1:3000'; const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const db=new Client({connectionString:process.env.DATABASE_URL}); await db.connect();
  const q=async(s,v)=>(await db.query(s,v)).rows;
  const mk=async()=>{const id='e-'+randomUUID(); await createEvent({query:q},{id,name:'x',localStart:'2027-06-20 20:00',timezone:'Asia/Amman'}); return id;};
  const overdue=async(events)=>{ const ids=[]; for(let i=0;i<events;i++) ids.push(await mk());
    await q('begin');
    await q(`insert into holds(event_id,user_id,status,created_at,expires_at) select s.event_id,'m-'||s.id,'active',clock_timestamp()-interval '10 min',clock_timestamp() from seats s where s.event_id=any($1)`,[ids]);
    await q(`insert into hold_seats(hold_id,event_id,seat_id) select h.id,h.event_id,substr(h.user_id,3) from holds h where h.event_id=any($1)`,[ids]);
    await q(`update seats set status='held' where event_id=any($1)`,[ids]); await q('commit'); return ids; };
  const left=async ids=>(await q(`select count(*)::int c from holds where event_id=any($1) and status='active'`,[ids]))[0].c;

  let ids=await overdue(4); let n=2000, t=performance.now(); while(performance.now()-t<15000 && (n=await left(ids))>0) await sleep(100);
  let s=(performance.now()-t)/1000; console.log(`C1. 2000 holds end together, no jobs (sweep only): ${2000-n} released in ${s.toFixed(1)} s = ${Math.round((2000-n)/s)}/s by 2 workers`);
  await q(`update holds set status='expired' where event_id=any($1) and status='active'`,[ids]); await q(`update hold_seats set live=false where event_id=any($1)`,[ids]);

  ids=await overdue(4); const hs=await q(`select id from holds where event_id=any($1)`,[ids]);
  const queue=new Queue('seats',{connection:{url:process.env.REDIS_URL}}); t=performance.now();
  await queue.addBulk(hs.map(h=>({name:'expire-hold',data:{holdId:h.id},opts:{removeOnComplete:true}}))); n=2000; while(performance.now()-t<12000 && (n=await left(ids))>0) await sleep(50);
  s=(performance.now()-t)/1000; console.log(`C2. the same with jobs: ${2000-n} released in ${s.toFixed(1)} s = ${Math.round((2000-n)/s)}/s`); await queue.close();

  for (const people of [100,20000]) {
    const ev=await mk(); await q(`insert into waitlist_entries(event_id,user_id,section,count) select $1,'w-'||g,'B',1 from generate_series(1,$2::int) g`,[ev,people]); await q('analyze waitlist_entries');
    const lat=[]; for(let i=0;i<20;i++){const x=performance.now(); await (await fetch(A+'/me',{headers:{'X-User-Id':'w-'+people}})).text(); lat.push(performance.now()-x);} lat.sort((a,b)=>a-b);
    await q('begin'); await q(`update seats set status='releasing' where event_id=$1 and section='B'`,[ev]); await q(`update sections set needs_check=true where event_id=$1 and section='B'`,[ev]); await q('commit');
    t=performance.now(); let o=0; while(performance.now()-t<12000 && (o=(await q(`select count(*)::int c from waitlist_entries where event_id=$1 and status='offered'`,[ev]))[0].c)<100) await sleep(50);
    s=(performance.now()-t)/1000; console.log(`D. ${people} people waiting: ${o} offers in ${s.toFixed(1)} s = ${Math.round(s*1000/Math.max(o,1))} ms each (up to 1 s is the sweep pause); /me median for the last person ${lat[10].toFixed(1)} ms`);
  }
  await db.end();
})().catch(e=>{console.error(e);process.exit(1)});
EOF
docker cp probe3.js seat-review-probe-1:/tmp/p3.js >/dev/null
audit(){ mkdir -p audit-$1; for f in package.json package-lock.json; do sed 's/seat-booking-[a-z]*/x/' /project/$1/$f > audit-$1/$f; done; (cd audit-$1 && timeout 45 npm audit --omit=dev 2>&1 | tail -25) > audit-$1.txt; }
timeout 100 docker exec seat-review-probe-1 node /tmp/p3.js > p3.txt 2>&1 &
audit server & audit web & wait
cat p3.txt; echo '--- audit server'; cat audit-server.txt; echo '--- audit web'; cat audit-web.txt
```
Result:

```
C1. 2000 holds end together, no jobs (sweep only): 1262 released in 15.1 s = 84/s by 2 workers
C2. the same with jobs: 2000 released in 2.8 s = 718/s
D. 100 people waiting: 100 offers in 0.5 s = 5 ms each (up to 1 s is the sweep pause); /me median for the last person 1.6 ms
D. 20000 people waiting: 100 offers in 1.8 s = 18 ms each (up to 1 s is the sweep pause); /me median for the last person 3.2 ms
--- audit server
found 0 vulnerabilities
--- audit web
found 0 vulnerabilities
Shell cwd was reset to /project
```

</details>

**AI, 11:48:**

All the measurements are in. I'll remove the throwaway stack and collect exact counts for the structure findings at the same time.

<details><summary><code>11:48</code> Bash: Remove the review stack and count structure facts in the source</summary>

```
S=/scratch/review; cd /project
(docker compose -f $S/compose.yml down -v -t 3 >/dev/null 2>&1; docker rmi seat-review-server seat-review-web >/dev/null 2>&1; echo "review containers left: $(docker ps -a --filter name=seat-review -q | wc -l)") > $S/clean.txt &
{
echo "ts files directly in server/src: $(ls server/src/*.ts | wc -l)"
echo "folders in server/src:"; find server/src -type d
echo "files with SQL (.query calls):"; grep -c '\.query(' server/src/*.ts | grep -v ':0'
echo "DataSource injected:"; grep -n '@Inject(DataSource)' server/src/*.ts
echo "process.env reads:"; grep -n 'process\.env' server/src/*.ts
echo "new Queue/Worker/Logger/Redis:"; grep -nE 'new (Queue|Worker|Redis|Logger)\(' server/src/*.ts
echo "classes:"; grep -nE '^(export )?(abstract )?class ' server/src/*.ts
echo "status literals:"; grep -oE "'(free|held|releasing|booked|active|confirmed|expired|cancelled|waiting|offered)'" server/src/*.ts | grep -v migrations | sort | uniq -c | sort -rn | wc -l
grep -nE '\bany\b' server/src/*.ts | grep -v '^\S*:\s*[/*]'
grep -rn '10 minutes\|10 min\|الدقائق العشر\|up to 6\|MAX_SEATS =\|maxLength' web/lib web/app
}
wait; cat $S/clean.txt; git status --short
```
Result:

```
ts files directly in server/src: 30
folders in server/src:
1F 1D:

./ migrations
files with SQL (.query calls):
server/src/background.ts:2
server/src/create-event.ts:3
server/src/create-hold.ts:3
server/src/end-hold.ts:12
server/src/events.controller.ts:2
server/src/health.controller.ts:1
server/src/idempotency.ts:3
server/src/insert-hold.ts:3
server/src/load-report.ts:1
server/src/me.controller.ts:4
server/src/serve-waitlist.ts:8
server/src/waitlist.ts:6
DataSource injected:
7 matches in 7 files:

server/src/background.ts:22:@Inject(DataSource) private readonly db: DataSource,
server/src/connections.module.ts:32:@Inject(DataSource) private readonly db: DataSource,
server/src/events.controller.ts:8:constructor(@Inject(DataSource) private readonly db: DataSource) {}
server/src/health.controller.ts:23:@Inject(DataSource) private readonly db: DataSource,
server/src/holds.controller.ts:16:@Inject(DataSource) private readonly db: DataSource,
server/src/me.controller.ts:11:constructor(@Inject(DataSource) private readonly db: DataSource) {}
server/src/waitlist.controller.ts:8:constructor(@Inject(DataSource) private readonly db: DataSource) {}
process.env reads:
10 matches in 8 files:

server/src/api.ts:20:await app.listen(process.env.PORT ?? 3000);
server/src/api.ts:21:new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
server/src/background.ts:28:connection: { url: process.env.REDIS_URL },
server/src/connections.module.ts:10:const redis = new Redis(process.env.REDIS_URL!, {
server/src/connections.module.ts:25:{ provide: DataSource, useFactory: () => new DataSource(databaseOptions(proce...
server/src/database.ts:10:url: process.env.DATABASE_URL,
server/src/health.controller.ts:30:return { database, redis, instance: process.env.INSTANCE };
server/src/jobs.ts:16:connection: { url: process.env.REDIS_URL, enableOfflineQueue: false },
server/src/load.ts:24:const { replies, confirmedSeats } = await simulateUsers(process.env.API_URL!,...
server/src/worker.ts:14:new Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
new Queue/Worker/Logger/Redis:
server/src/api.ts:21:  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
server/src/background.ts:16:  private readonly log = new Logger('Background');
server/src/background.ts:27:    this.jobs = new Worker(QUEUE, (job) => this.runJob(job), {
server/src/connections.module.ts:10:  const redis = new Redis(process.env.REDIS_URL!, {
server/src/connections.module.ts:15:  redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
server/src/errors.ts:29:    if (answer.status >= 500) new Logger('Api').error(error);
server/src/jobs.ts:13:  private readonly log = new Logger('Jobs');
server/src/jobs.ts:14:  private readonly queue = new Queue(QUEUE, {
server/src/rate-limit.ts:7:const log = new Logger('RateLimit');
server/src/worker.ts:14:  new Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
classes:
server/src/api.ts:14:class ApiModule {}
server/src/background.ts:15:export class Background implements OnApplicationBootstrap, BeforeApplicationShutdown {
server/src/connections.module.ts:30:export class ConnectionsModule implements OnApplicationShutdown {
server/src/errors.ts:5:export class ApiError extends Error {
server/src/errors.ts:26:export class ErrorFilter implements ExceptionFilter {
server/src/events.controller.ts:7:export class EventsController {
server/src/health.controller.ts:21:export class HealthController {
server/src/holds.controller.ts:14:export class HoldsController {
server/src/jobs.ts:12:export class Jobs implements OnApplicationShutdown {
server/src/me.controller.ts:10:export class MeController {
server/src/waitlist.controller.ts:7:export class WaitlistController {
server/src/worker.ts:9:class WorkerModule {}
status literals:
29
server/src/create-event.ts:3:  query(sql: string, values?: unknown[]): Promise<any[]>;
server/src/simulate-users.ts:36:    async function send(method: string, path: string, body?: object): Promise<any> {
server/src/simulate-users.ts:38:      let answer: any = null;
web/app/parts.tsx:6:export const MAX_SEATS = 6;
web/app/parts.tsx:55:        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={50} dir="auto" required />
web/lib/texts.ts:25:  choose: 'Choose up to 6 free seats.',
web/lib/texts.ts:99:    HOLD_EXPIRED: 'The 10 minutes are over. Your hold expired and the seats were released.',
web/lib/texts.ts:115:    HOLD_EXPIRED: 'انتهت الدقائق العشر. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.',
review containers left: 0
?? TASK.md
```

</details>

**AI, 11:49:**

I found no critical bug in the core rules: with 3,000 simultaneous requests for one seat, exactly one won. There is one critical risk if this goes public, plus ten high issues.

I tested a separate copy of the app, now removed, and changed nothing in your repo. I called the APIs directly, without nginx, on a busy machine, so treat timings as rough. I didn't run your test suite.

##### Critical and high issues

**Security**
- **Critical if public: no real identity.** Anyone who types your name can see, confirm or cancel your holds (`server/src/user-id.ts:7`). The task excludes login, so this is accepted for now.
- **High: one client can take the whole venue.** 84 invented names held all 500 seats in 97 ms, because limits apply per name, not per client.
- **High: the waitlist can be flooded.** One client added 2,000 fake entries in 1.6 s, and the next 6 released seats all went to fake names (`waitlist.controller.ts:10`).
- **High: confirm can fill the database.** It has no rate limit and saves a row per key, even for holds that don't exist. 2,000 requests left 2,000 rows that are never deleted (`idempotency.ts:68`).
- **High: no rate limit when Redis is down.** This was your decision 9, but nothing replaces the limit (`rate-limit.ts:14`).

**Performance**
- **High: rejected requests still hit Postgres.** 500 requests answered with 429 caused about 1,000 transactions (`holds.controller.ts:30`, `idempotency.ts:43`).
- **High: one stuck seat blocks everything.** There are no lock, query or connection timeouts (`database.ts:14`). I locked one seat for 12 s, and a request for a different event waited 13 s.
- **High: the seat map is rebuilt on every request.** It is 34 KB per open tab per second, uncached (`events.controller.ts:23`). With 3,000 requests at once, p95 was 1.2 s.

**Scalability**
- **High: slow recovery when jobs are lost.** Both workers scan the same 100 holds one by one (`background.ts:59`). They released 84 holds/s, against 718/s with jobs.
- **High: waitlist cost grows with its length.** Each offer reads every waiting entry that fits (`serve-waitlist.ts:41`): about 5 ms with 100 people, 18 ms with 20,000. Each `/me` also recounts positions.
- **High: fixed capacity (from reading, not measured).** All browser traffic goes through one Next.js process (`web/next.config.ts:6`), and nginx lists exactly two APIs.

**Below high:** `/events/%00` returns 500, and the API uses the Postgres superuser.

**No problem found:** SQL injection, the rate limit under load, or known vulnerabilities in production dependencies.

##### Structure issues

I agree about folders, layers and naming. I only partly agree on clean code: most functions are short, and the comments explain why.

- **Folders:** 30 files sit directly in `server/src`, with no feature modules.
- **Single responsibility:** `end-hold.ts` mixes confirm, cancel, expire, locking, SQL and errors. `page.tsx` and `parts.tsx` mix many concerns too.
- **Dependency inversion:** all five controllers inject `DataSource`, and 12 files run SQL. There are no services or repositories.
- **Open/closed:** a new job type means editing an `if` chain (`background.ts:42`).
- **Domain model:** statuses are plain strings, and their transitions are spread over several files.
- **Layer leaks:** business code throws errors with HTTP status codes, and the workers import that code.
- **Naming:** `take-turn.ts`, `background.ts`, `jobs.ts`/`queue.ts` and `parts.tsx` don't say what they do.
- **Configuration:** `process.env` is read in 8 files without validation, and the web app has its own copies of the rule numbers.
- **Tooling:** load-test code ships in the production image, and there is no linter.

`★ Insight ─────────────────────────────────────`
- **Repositories can break this app.** Its safety comes from one transaction with a fixed lock order. If each repository opened its own transaction, the code would look cleaner but could double book.
- **Two obvious fixes conflict with the task.** A strict per-IP limit would block the load script, which sends 1,000 users from one address. Removing `mine` from the seat map, as `DESIGN.md` suggests, would break the required API.
`─────────────────────────────────────────────────`

##### The prompt

```text
Act as a principal engineer. Prepare a refactoring plan for this repository
(NestJS, PostgreSQL, Redis, BullMQ, Next.js). Do not change any code until I
approve the plan.

READ FIRST
TASK.md, SPEC.md, DECISIONS.md, DESIGN.md,
README.md, then all of server/src, server/test, web/app, web/lib, proxy and
docker-compose.yml. Check every issue below against the code. Tell me if one
is wrong or not worth fixing.

GOAL
1. Restructure into feature modules with clear layers, following SOLID and
   clean code, with no change in behaviour.
2. Then fix the high-severity issues, each as a separate change.

STRUCTURE ISSUES
- 30 files sit flat in server/src, without feature modules.
- Controllers inject DataSource, some contain SQL, and 12 files run queries.
- end-hold.ts, idempotency.ts, waitlist.ts, page.tsx and parts.tsx each have
  several responsibilities.
- Business code throws ApiError with HTTP status codes; workers import it.
- Statuses are string literals and their transitions are scattered.
- Job dispatch in background.ts is an if chain.
- Unclear names: take-turn, background, jobs/queue, end-hold, parts.
- process.env is read in 8 files without validation.
- The web app duplicates rule numbers from rules.ts.
- Load-test code ships in the production image. There is no linter.

TARGET (improve it if you can justify the change)
server/src/
  main.api.ts, main.worker.ts, main.migrate.ts
  config/            typed, validated at startup
  common/            error filter, decorators, validation
  infrastructure/    database, redis, queue
  modules/           events, holds, waitlist, account (/me), idempotency,
                     rate-limiting, health
    <module>/        presentation, application, domain, infrastructure
server/tools/load/   outside the production image
web/                 features/<feature>/{components,hooks,api}, shared/
- Controllers only translate HTTP. Use cases coordinate the work. Domain code
  imports no NestJS, TypeORM or HTTP. Repositories own the SQL.
- Skip a layer where it would be empty. Add an interface only at a real
  boundary or where there are two implementations.
- Use standard suffixes: .controller, .use-case, .repository, .processor, .dto.

MUST NOT CHANGE
- Rules R1 to R10, the API contract (including "mine" in the seat map) and the
  one-command docker compose up.
- The lock order in SPEC.md section 3. A use case owns one transaction and
  passes it to every repository. A repository never opens its own.
- SQL stays explicit, and method names show locking (lockHoldForUpdate).
- clock_timestamp() is read after the last lock.
- Checks happen before the first write, because refusals are saved.
- Replayed responses stay identical in every byte.
- Test assertions stay the same. Only imports and paths may change.

HIGH ISSUES TO FIX AFTER THE RESTRUCTURE
1. One client can use many X-User-Id values to hold every seat. The load
   script sends 1,000 users from one IP, and browser users share the web
   server's IP, so propose a configurable limit that handles both.
2. Joining the waitlist and confirming have no rate limit.
3. Idempotency rows are never deleted, and 404s for unknown holds are saved.
4. When Redis is down there is no rate limit (decision D9). Propose a fallback.
5. Requests answered with 429 still open transactions. Keep decisions D6, D13.
6. No lock, statement or connection timeouts, so one stuck seat can use up the
   connection pool. Define the error the client receives.
7. The seat map is rebuilt per request. Share a short-lived copy, add "mine"
   per user, and keep updates within 2 seconds.
8. The expiry sweep is sequential and both workers scan the same rows.
9. Offers and waitlist positions get slower as the waitlist grows.
10. Browser traffic passes through one Next.js process, and nginx has a fixed
    list of API instances.
Smaller: a NUL byte in eventId returns 500; the API uses the Postgres
superuser. X-User-Id without login is required by the task: document the risk
and leave one clear place to add authentication.

THE PLAN MUST CONTAIN
- Verdict on each issue: confirmed, wrong or not worth it, with file and line.
- The final folder tree, and a table of old file -> new file.
- Module dependencies, and who owns the transaction in each use case.
- Small phases. Each one leaves the app working and lists its files, risks,
  tests, rollback and commit message. Never mix moving code with changing
  behaviour.
- For each high issue: options, your recommendation, the trade-off, and a test
  that fails before the fix.
- Checks after each phase: type check, npm test (especially T1 to T5) and
  npm run load with 0 double bookings. Record a baseline before phase 1.
- Updates needed in README, SPEC, DESIGN, DECISIONS, Dockerfile, compose and CI.
- What you recommend NOT doing, and why.

Ask me only about decisions that change the plan. Then stop and wait for my
approval.
```

If you haven't submitted yet, I'd restructure `holds` and `waitlist` first and fix the timeouts and the confirm flood. Those give the most benefit for the least risk.
