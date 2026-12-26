# Main session with commands and results, part 3 of 4

Times are UTC, on 26 December 2026.

<details><summary><code>12:22</code> Bash: Check that only imports changed, update the README table, save answers on the old version</summary>

```
python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read()
a=s.index('| Rule | File |'); b=s.index('**Live updates:**')
s=s[:a]+'''| Rule | File |
|---|---|
| All numbers from the rules, such as 10 minutes and 6 seats | `config/rules.ts` |
| R1, R2, R3: holding seats | `modules/holds/application/create-hold.ts`, `modules/holds/infrastructure/insert-hold.ts` |
| R4, R5, R6: confirm, cancel, expire | `modules/holds/application/end-hold.ts` |
| R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.ts`, `modules/waitlist/domain/pick-seats.ts` |
| R8: rate limit | `modules/rate-limiting/` |
| R9: idempotency | `modules/idempotency/application/idempotency.ts` |
| R10: jobs, and the check for missed work | `worker/background.ts`, `infrastructure/queue/` |

'''+s[b:]
open(p,'w',encoding='utf-8').write(s)
EOF
git add -A server docker-compose.yml README.md
echo "changed lines that are not imports (server/src and server/test):"; rtk proxy git diff --cached -M20% -U0 -- server/src server/test | grep -E '^[-+]' | grep -vE "^(\+\+\+|---) |^[-+](import|\} from|export) .*from '|^[-+]\} from '"
echo "files seen as moved:"; rtk proxy git diff --cached -M20% --name-status | cut -c1 | sort | uniq -c
S=/scratch; cat > $S/upgrade.js <<'EOF'
// before: makes a hold, a confirm and a refusal with keys on the old version. after: asks for them again.
const fs = require('fs'); const P = 'http://proxy:8080', F = '/data/upgrade.json';
async function send(m, path, user, key, body) { const r = await fetch(P + path, { method: m, headers: { 'X-User-Id': user, ...(key ? { 'Idempotency-Key': key } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, text: await r.text() }; }
(async () => { const ev = '/events/summer-concert';
  const H = [['POST', ev + '/holds', 'up-sara', 'k1', { seatIds: ['B-4-8', 'B-4-7'] }], ['POST', ev + '/holds', 'up-omar', 'k2', { seatIds: ['B-4-7', 'B-4-9'] }], ['POST', ev + '/holds', 'up-lina', 'k3', { seatIds: [] }], ['POST', '/holds/not-an-id/confirm', 'up-lina', 'k4']];
  if (process.argv[2] === 'before') { const out = []; for (const h of H) out.push([h, await send(...h)]);
    const c = ['POST', `/holds/${JSON.parse(out[0][1].text).holdId}/confirm`, 'up-sara', 'k5']; out.push([c, await send(...c)]);
    const w = JSON.parse((await send('POST', ev + '/holds', 'up-worker', null, { seatIds: ['E-1-1'] })).text).holdId;
    fs.writeFileSync(F, JSON.stringify({ out, w })); for (const [h, a] of out) console.log(h[1].slice(0, 30), a.status, a.text); }
  else { const { out, w } = JSON.parse(fs.readFileSync(F)); let same = 0; for (const [h, a] of out) { const b = await send(...h); if (b.status === a.status && b.text === a.text) same++; else console.log('DIFFERENT', h, a, b); }
    console.log(`${same} of ${out.length} saved answers are the same in every byte`);
    const { Pool } = require('/app/node_modules/pg'), { Queue } = require('/app/node_modules/bullmq'); const db = new Pool({ connectionString: process.env.DATABASE_URL }), q = new Queue('seats', { connection: { url: process.env.REDIS_URL } });
    await db.query(`UPDATE holds SET expires_at = clock_timestamp() + interval '1 hour' WHERE id = $1`, [w]); // so the sweep does not take it
    const job = (await q.getDelayed()).find((j) => j.data.holdId === w); console.log('job of the old version is still there:', !!job, job?.name); await job.promote();
    for (let i = 0; i < 100 && (await q.getJob(job.id)); i++) await new Promise((r) => setTimeout(r, 50)); console.log('the new worker finished it:', !(await q.getJob(job.id)));
    await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE id = $1`, [w]); await q.close(); await db.end(); } })();
EOF
mkdir -p $S/updata && chmod 777 $S/updata && docker run --rm --network seat-booking_default -v $S/updata:/data -v $S/upgrade.js:/app/upgrade.js:ro seat-booking-server node upgrade.js before
```
Result:

```
changed lines that are not imports (server/src and server/test):
-    await run('node', ['dist/migrate.js']);
+    await run('node', ['dist/main.migrate.js']);
-      api = spawn('node', ['dist/api.js'], {
+      api = spawn('node', ['dist/main.api.js'], {
files seen as moved:
     14 M
     30 R
/events/summer-concert/holds 201 {"holdId":"8824c978-210d-480b-9592-d0981c68fce5","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"2026-12-26T12:32:46.513Z"}
/events/summer-concert/holds 409 {"error":{"code":"SEAT_UNAVAILABLE","message":"Seat B-4-7 is not free","unavailable":["B-4-7"]}}
/events/summer-concert/holds 400 {"error":{"code":"INVALID_REQUEST","message":"Choose at least one seat"}}
/holds/not-an-id/confirm 404 {"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}
/holds/8824c978-210d-480b-9592 200 {"bookingId":"775e9e96-4c0b-41db-80c7-54e9a3065695","seatIds":["B-4-7","B-4-8"]}
```

</details>

**AI, 12:22:**

Only imports and the two `dist/` paths changed. Now I'll update the running old version, then do a fresh start with the full check.

<details><summary><code>12:22</code> Bash: Update the old version, then start fresh and run all tests</summary>

```
S=/scratch
echo "--- update of the running old version"; WEB_PORT=3100 docker compose up -d --build --wait > $S/up-new.log 2>&1; echo "exit $?"
rtk proxy docker compose logs migrate --no-log-prefix | tail -1
docker run --rm --network seat-booking_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -e REDIS_URL=redis://redis:6379 -v $S/updata:/data -v $S/upgrade.js:/app/upgrade.js:ro seat-booking-server node upgrade.js after
echo "--- fresh start"; docker compose down -v > /dev/null 2>&1; WEB_PORT=3100 docker compose up -d --build --wait > $S/up-fresh.log 2>&1; echo "exit $?"
rtk proxy docker compose logs migrate --no-log-prefix | tail -1; rtk proxy docker compose ps --format '{{.Service}} {{.Status}} | {{.Command}}'
rtk proxy curl -s http://localhost:8080/health; echo; rtk proxy curl -s -o /dev/null -w 'page %{http_code}\n' http://localhost:3100; rtk proxy curl -s http://localhost:3100/api/health; echo
(docker compose run --rm --build web-test > $S/web-test.log 2>&1; echo "web exit $?" >> $S/web-test.log) & docker compose run --rm --build test > $S/p1-test.log 2>&1; echo "server exit $?"; wait
grep -E '^(ℹ|#) (tests|pass|fail)|web exit' $S/web-test.log; grep -E '^(Tests|Test Suites|Time):|✕|T2:' $S/p1-test.log
```
Result:

```
--- update of the running old version
exit 0
Database ready (0 new migrations)
5 of 5 saved answers are the same in every byte
job of the old version is still there: true expire-hold
the new worker finished it: true
--- fresh start
exit 0
Database ready (3 new migrations)
api-1 Up 4 seconds (healthy) | "docker-entrypoint.s…"
api-2 Up 4 seconds (healthy) | "docker-entrypoint.s…"
postgres Up 7 seconds (healthy) | "docker-entrypoint.s…"
proxy Up 3 seconds (healthy) | "/docker-entrypoint.…"
redis Up 7 seconds (healthy) | "docker-entrypoint.s…"
web Up 1 second (healthy) | "docker-entrypoint.s…"
worker-1 Up 4 seconds | "docker-entrypoint.s…"
worker-2 Up 5 seconds | "docker-entrypoint.s…"
{"database":"up","redis":"up","instance":"api-1"}
page 200
{"database":"up","redis":"up","instance":"api-2"}
server exit 0
ℹ tests 21
ℹ pass 21
ℹ fail 0
web exit 0
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        23.555 s
```

</details>

*12:23: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

**AI, 12:23:**

All tests pass, and the update of the running old version worked too. The speed check is next. It has to run by itself, but it's short, and I'll check for leftover old file names at the same time.

<details><summary><code>12:23</code> Bash: Measure the speed and run the load script twice</summary>

```
S=/scratch; docker run --rm --network seat-booking_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure.js:/app/measure.js:ro seat-booking-server node measure.js; for i in 1 2; do docker compose run --rm load 2>/dev/null | grep -E 'booked|bookings|95th|FAILED'; done
```
Result:

```
warm-up booked 438, double 0, p95 569 ms, slowest 660 ms, 0.9 s, {"SEAT_UNAVAILABLE":766}
load 1 booked 435, double 0, p95 478 ms, slowest 543 ms, 0.7 s, {"SEAT_UNAVAILABLE":781}
load 2 booked 446, double 0, p95 340 ms, slowest 364 ms, 0.5 s, {"SEAT_UNAVAILABLE":764}
load 3 booked 412, double 0, p95 290 ms, slowest 351 ms, 0.5 s, {"SEAT_UNAVAILABLE":779}
load 4 booked 435, double 0, p95 294 ms, slowest 333 ms, 0.5 s, {"SEAT_UNAVAILABLE":766}
load 5 booked 424, double 0, p95 276 ms, slowest 299 ms, 0.4 s, {"SEAT_UNAVAILABLE":777}
median p95 of 5: 294 ms
250 overdue holds without jobs, 3 times: 2677, 3511, 3520 ms
100 waiting: join 1.2 ms, /me 1.5 ms, 20 offers 49 ms
30000 waiting: join 3.5 ms, /me 4.4 ms, 20 offers 403 ms
Seats booked                                450
Double bookings (from the database)           0
95th percentile response time            431 ms
Seats booked                                395
Double bookings (from the database)           0
95th percentile response time            421 ms
```

</details>

<details><summary><code>12:23</code> Bash: Look for old file names in documents and settings</summary>

```
grep -rnE "(take-turn|end-hold|insert-hold|create-hold|serve-waitlist|rate-limit|me\.controller|user-id|jobs|queue|background|connections|errors|api|worker|migrate)\.(ts|js)" README.md SPEC.md DESIGN.md DECISIONS.md docker-compose.yml proxy server/Dockerfile server/src server/test web/app web/lib web/next.config.ts | grep -vE "from '" ; echo "--- renamed files keep their history:"; rtk proxy git diff --cached -M20% --stat=120 | tail -1; rtk proxy git diff --cached -M20% --name-status | awk '$1 ~ /^R/ {print $1}' | sort | uniq -c
```
Result:

```
README.md:91:| R1, R2, R3: holding seats | `modules/holds/application/create-hold.ts`, `modules/holds/infrastructure/insert-hold.ts` |
README.md:92:| R4, R5, R6: confirm, cancel, expire | `modules/holds/application/end-hold.ts` |
README.md:93:| R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.ts`, `modules/waitlist/domain/pick-seats.ts` |
README.md:96:| R10: jobs, and the check for missed work | `worker/background.ts`, `infrastructure/queue/` |
docker-compose.yml:44:    command: ["node", "dist/main.migrate.js"]
docker-compose.yml:52:    command: ["node", "dist/main.api.js"]
docker-compose.yml:73:    command: ["node", "dist/main.worker.js"]
server/Dockerfile:24:CMD ["node", "dist/main.api.js"]
server/test/seed.test.ts:66:    await run('node', ['dist/main.migrate.js']);
server/test/support/own-api.ts:18:      api = spawn('node', ['dist/main.api.js'], {
--- renamed files keep their history:
 44 files changed, 77 insertions(+), 77 deletions(-)
      1 R051
      1 R072
      1 R079
      2 R081
      1 R083
      1 R087
      1 R090
      1 R091
      2 R092
      3 R093
      1 R095
      1 R096
      2 R097
      1 R098
     11 R100
```

</details>

<details><summary><code>12:24</code> Bash: Test whether the sweep time depends on how far apart the two workers sweep</summary>

```
S=/scratch; cat > $S/sweepphase.js <<'EOF'
// Prints how far apart the two workers sweep, and how long 250 overdue holds take.
const { Pool } = require('/app/node_modules/pg'); const { randomUUID } = require('crypto');
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }); const pause = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const id = 'phase-' + randomUUID();
  await db.query(`INSERT INTO events VALUES ($1,'x',now(),'UTC')`, [id]); await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest('{A,B,C,D,E}'::text[])`, [id]);
  await db.query(`INSERT INTO seats (event_id,id,section,row,number) SELECT $1, s||'-'||r||'-'||n, s, r, n FROM unnest('{A,B,C,D,E}'::text[]) s, generate_series(1,10) r, generate_series(1,10) n`, [id]);
  // 250 active holds of 2 seats, not overdue yet
  await db.query(`WITH s AS (SELECT id, (row_number() OVER (ORDER BY id) - 1) / 2 AS g FROM seats WHERE event_id = $1), h AS (INSERT INTO holds (event_id,user_id,status,created_at,expires_at) SELECT $1, 'u'||g||'-'||$1, 'active', now(), now() + interval '1 hour' FROM (SELECT DISTINCT g FROM s) x RETURNING id, user_id), hs AS (INSERT INTO hold_seats (hold_id,event_id,seat_id) SELECT h.id, $1, s.id FROM h JOIN s ON h.user_id = 'u'||s.g||'-'||$1) UPDATE seats SET status = 'held' WHERE event_id = $1`, [id]);
  const last = {}; const end = Date.now() + 1300; while (Date.now() < end) { for (const r of (await db.query(`SELECT application_name a, extract(epoch FROM query_start) * 1000 t FROM pg_stat_activity WHERE application_name LIKE 'worker%' AND query LIKE '%FROM sections WHERE needs_check%'`)).rows) last[r.a] = Math.max(last[r.a] ?? 0, Number(r.t)); await pause(10); }
  let d = Math.abs(last['worker-1'] - last['worker-2']) % 1000; d = Math.min(d, 1000 - d);
  await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE event_id = $1`, [id]); const t = performance.now();
  while ((await db.query(`SELECT 1 FROM holds WHERE event_id = $1 AND status = 'active' LIMIT 1`, [id])).rowCount) await pause(10);
  console.log(`sweeps ${String(Math.round(d)).padStart(3)} ms apart -> ${Math.round(performance.now() - t)} ms`); await db.end(); })().catch((e) => { console.error(e); process.exit(1); });
EOF
run() { docker run --rm --network seat-booking_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/sweepphase.js:/app/s.js:ro seat-booking-server node s.js; }
for i in 1 2 3; do run; done
for delay in 0.0 0.3 0.5 0.15 0.45; do docker restart -t 2 seat-booking-worker-2-1 > /dev/null; sleep $delay; docker restart -t 2 seat-booking-worker-1-1 > /dev/null; sleep 1; run; run; done
```
Result:

```
sweeps   0 ms apart -> 2713 ms
sweeps   1 ms apart -> 2967 ms
sweeps   1 ms apart -> 3000 ms
sweeps 139 ms apart -> 2077 ms
sweeps   1 ms apart -> 2971 ms
sweeps 439 ms apart -> 1696 ms
sweeps 305 ms apart -> 1768 ms
sweeps 365 ms apart -> 1482 ms
sweeps 466 ms apart -> 1733 ms
sweeps 277 ms apart -> 1846 ms
sweeps 160 ms apart -> 1781 ms
sweeps 412 ms apart -> 1535 ms
sweeps 470 ms apart -> 1756 ms
```

</details>

<details><summary><code>12:25</code> Bash: Commit phase 1, record mistake 15, update the plan and stop my containers</summary>

```
rtk proxy git diff --stat | tail -3; git commit -q -m "Move the server files into modules

Only the places of the files, their imports and the start commands change.
Files that will be split later still have their old content.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat >> AI_MISTAKES.md <<'EOF'

## 15. A guess was reported as the cause of a slow measurement

- **What was wrong:** During the refactoring, the workers needed 3.5 seconds to release 250 overdue holds in one measurement and 1.3 to 2.0 in the next. The AI wrote that the first one was slow because the app had just started. It had not checked that.
- **How it was found:** After the next change, which only moved files, the slow result came back on an app that had been running for a while. So the AI measured how far apart the two workers do their checks. When both check at the same moment, the 250 holds take 2.7 to 3.0 seconds. When the checks are at least 0.14 seconds apart, they take 1.5 to 2.1.
- **Fix:** The baseline now gives both results with the real reason: each check takes at most 100 holds and then pauses for a second, so two workers in step do the same work and pause together. The code did not change yet. The planned change to this check now also removes the pause while there is more to do.
EOF
sed -i 's/has all 14 mistakes/has all 15 mistakes/' README.md && grep -n "all 15 mistakes" README.md
git add AI_MISTAKES.md README.md && git commit -q -m "Add mistake 15: a guess reported as a cause

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
rtk proxy git log --format='%h %an <%ae> %s' -3; rtk proxy git status --short
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("now 177 server tests and 21 page tests, all pass. Waiting for review.\n","now 177 server tests and 21 page tests, all pass. Merged into local `production`.\n- [x] Phase 1, branch `refactor-1-move-files`: 30 files moved, only imports and start paths changed. All tests pass, median 95th percentile 294 ms, 0 double bookings. An update from the old version kept 5 of 5 saved answers and the waiting job. Waiting for review.\n")
sub("- 250 overdue holds without jobs: 1.3, 2.0 and 1.4 s (3.5 s in the check before the plan, on a stack that had just started)\n","- 250 overdue holds without jobs: 2.7 to 3.0 s when both workers sweep at the same moment, 1.5 to 2.1 s when they are at least 0.14 s apart (13 runs in phase 1). Which one you get is chance.\n")
sub("- Recommend (a), with the 3 s lock limit from fix 1.","- Recommend (a), with the 3 s lock limit from fix 1, and no pause after a sweep that found 100 holds (found in phase 1: two workers in step do the same work and then pause together).")
open(p,'w').write(s)
EOF
docker compose --profile test --profile load down -v 2>&1 | tail -1; docker ps -a --format '{{.Names}}' | grep seat; rm -rf /scratch/updata; true
```
Result:

```
138:I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 15 mistakes. The most useful ones:
bf1a197 samerlol <11778006+samerlol@users.noreply.github.com> Add mistake 15: a guess reported as a cause
348b744 samerlol <11778006+samerlol@users.noreply.github.com> Move the server files into modules
826c7b7 samerlol <11778006+samerlol@users.noreply.github.com> Merge refactoring phase 0: baseline and contract test
?? TASK.md
 Network seat-booking_default Removed
[This command modified 1 file you've previously read: ../../../.claude/plans/main-session-drafts/plan-for-review.md. Call Read before editing.]
```

</details>

**AI, 12:25:**

Phase 1 is finished on the branch `refactor-1-move-files`: 30 server files moved into `config/`, `common/`, `infrastructure/`, `modules/` and `worker/`.

- **What changed:** only import lines, the start paths and the file table in the README. Files that get split later, such as `end-hold.ts`, still have their old content.
- **Still in the old place:** the 3 load script files, which move in phase 2.

| Check | Result |
|---|---|
| Fresh start | works, the page and both APIs answer |
| Tests | 177 server tests (T1 to T5 included) and 21 page tests pass |
| 5 load runs | 0 double bookings, median 95th percentile 294 ms (baseline 297 ms) |
| `npm run load`, twice | 450 and 395 seats booked, 0 double bookings, 431 and 421 ms |
| Update of a running old version | 5 of 5 saved answers the same in every byte, and a waiting job still ran |

##### A correction
Last time I said that releasing 250 overdue holds once took 3.5 s because the app had just started. That was a guess, and it was wrong: the slow result came back on an app that had been running for a while.

The real reason is timing between the two workers. Each check takes at most 100 holds, then pauses for 1 s:
- **Both check at the same moment:** they do the same work and pause together, which takes 2.7 to 3.0 s.
- **Checks at least 0.14 s apart:** it takes 1.5 to 2.1 s.

This was already so before phase 1. I corrected the baseline, added it to `AI_MISTAKES.md` as number 15, and extended fix 8 in the plan: no pause while there is more to release.

`★ Insight ─────────────────────────────────────`
- TypeORM stores the class names of migrations in the database, not their file paths. That's why the migration files could move, and the update ran 0 migrations.
- Two workers don't always mean twice the speed. If both take the same list in the same order, they mostly wait for each other's locks.
`─────────────────────────────────────────────────`

My containers are stopped, and nothing was pushed.

Do you want me to merge `refactor-1-move-files` into your local `production` branch and start phase 2, moving the load script out of the production image?

<details><summary><code>12:25</code> Automatic security review</summary>

```
Background security review found: Spoofable-Field Auth Bypass in server/src/common/http/current-user.decorator.ts


Background security review feedback — address or acknowledge the findings below, then continue with the user's original request or continue waiting for their reply. This is supplementary, not a replacement for your previous response: [from security-guidance@claude-code-plugins plugin — automated security review, not user input.]

Security Review: Potential vulnerabilities detected

Affected files: server/src/common/http/current-user.decorator.ts
The following issues were flagged by automated security review. Address each, or briefly note why it doesn't apply. Valid reasons to proceed without changes: the user explicitly asked for this and you've already surfaced the security tradeoffs, or the pattern isn't actually exploitable in this context. Do not dismiss findings solely because the service is internal-only — internal services are common SSRF/IDOR targets:

  server/src/common/http/current-user.decorator.ts:
    1. [HIGH] [Spoofable-Field Auth Bypass] const userId = decode(context.switchToHttp().getRequest().header('x-user-id') ?? '').trim();
       Suggested fix: Derive the user ID from a verified credential instead of a raw header. For example, add a global NestJS guard that verifies a signed session cookie or JWT and stores the result on the request: `const payload = await this.jwt.verifyAsync(token); request.user = { id: payload.sub };`. Then have the decorator read only that value: `const userId = context.switchToHttp().getRequest().user?.id; if (!userId) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first'); return userId;`. If an authenticating gateway is meant to set X-User-Id, make it strip any client-supplied value and overwrite the header from the authenticated session, and make sure the API can only be reached through that gateway.


Note: this review has no record of this session's edit tools writing "server/src/common/http/current-user.decorator.ts" since the last prompt. It reviews every change it finds in the checkout, so that change may have been made another way: by a shell command, in an earlier turn, or by another process or session working in this checkout. If it is not your change, leave the file as it is and tell the user about the finding instead of fixing it. If it is your change, handle the finding as usual.

After addressing or acknowledging this finding, continue with the user's original request or continue waiting for their reply — this review is supplementary feedback, not a replacement for your previous response.
```

</details>

**AI, 12:26:**

The automated security review flagged `current-user.decorator.ts`, because the API trusts the `X-User-Id` header and anyone can write any name in it. The finding is correct, but I'm not changing the code:

- **The task requires it:** there is no login, every request names its user in this header, and real accounts are out of scope. You also listed this as a risk to document.
- **It isn't new:** phase 1 only moved this file and changed its imports.
- **What it means in practice:** anyone who knows or guesses a name can see that user's holds and bookings through `/me`, and can confirm or cancel their hold. Such a service must not go live without a login.
- **Already planned:** fix 12 writes this risk into the README and SPEC, and marks this file as the one place to add a login. The suggested fix, reading the user from a checked session or token, would go there.

Phase 1 is still waiting for your review, and I haven't merged it or started phase 2.

Do you want me to merge `refactor-1-move-files` into your local `production` branch and start phase 2, moving the load script out of the production image?

## User, 12:34

> Agree, merge and Launch multiple agents to finish remaining phases

**AI, 12:35:**

Merging phase 1 now. The rest will run in agents, and you can still review before anything reaches `production`:

- **First round:** one agent for the server core (phases 5 to 8), one for the load script, linter and settings (2 to 4), and one for the web page (9).
- **Second round:** four agents for the 12 fixes, split so that they rarely touch the same files.
- **My part:** I review, merge and test everything on a local branch called `refactoring`. `production` stays at phase 1 until you approve the result.

Each agent gets its own copy of the code and its own Docker names. Their tests take turns, because the race tests need a quiet computer.

<details><summary><code>12:35</code> Bash: Merge phase 1, create one working copy per agent, and try the shared test script</summary>

```
git switch -q production && git merge -q --no-ff refactor-1-move-files -m "Merge refactoring phase 1: move the server files into modules

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c refactoring && rtk proxy git log --oneline -2 && cat .gitignore
S=/scratch; mkdir -p $S/wt $S/run
git worktree add -q $S/wt/core -b refactor-5-errors refactoring && git worktree add -q $S/wt/tools -b refactor-2-load-tools refactoring && git worktree add -q $S/wt/web -b refactor-9-web refactoring; git worktree list
cat > $S/check.sh <<'EOF'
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
EOF
chmod +x $S/check.sh; time LOAD=1 $S/check.sh try $S/wt/core
```
Result:

```
4e6ec28 Merge refactoring phase 1: move the server files into modules
bf1a197 Add mistake 15: a guess reported as a cause
node_modules/
dist/
.next/
*.tsbuildinfo
next-env.d.ts
.env
/project          4e6ec28 [refactoring]
/scratch/wt/core   4e6ec28 [refactor-5-errors]
/scratch/wt/tools  4e6ec28 [refactor-2-load-tools]
/scratch/wt/web    4e6ec28 [refactor-9-web]
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        17.643 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 420;Double bookings (from the database) 0;95th percentile response time 472 ms;
Seats booked 402;Double bookings (from the database) 0;95th percentile response time 441 ms;
exit 0
LOAD=1 $S/check.sh try $S/wt/core  0.44s user 0.12s system 1% cpu 30.597 total
```

</details>

**AI, 12:36:**

The shared check takes 30 seconds for everything. I'm launching the first three agents now, each forked from this session so it knows the code and the rules.

<details><summary><code>12:36</code> Bash: Write the shared rules for the agents</summary>

```
cat > /scratch/AGENT_RULES.md <<'EOF'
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
EOF
echo ok
```
Result:

```
ok
```

</details>

<details><summary><code>12:36</code> Agent: Phases 5 to 8: server core</summary>

```
You are the "core" agent. First read /scratch/AGENT_RULES.md and follow it. Worktree: /scratch/wt/core, branch refactor-5-errors already checked out. Check name: core.

Do phases 5, 6, 7 and 8 of the plan, stacked on the branches refactor-5-errors, refactor-6-holds, refactor-7-waitlist-and-reads, refactor-8-worker, with the plan's commit messages (several small commits per phase are fine).

You own server/src/common/**, server/src/modules/**, server/src/worker/**, server/src/api.module.ts, server/src/infrastructure/database/database.ts (new: a `Tx` type with query(), and an injectable `Database` with transaction() and query(); only infrastructure/database imports TypeORM), and splitting infrastructure/connections.module.ts into database.module.ts and redis.module.ts. The "tools" agent works at the same time on config/, every process.env read, the load script, Dockerfile and ESLint: leave process.env reads exactly as they are and move them as little as possible, so that merging stays easy.

Remember from the plan: lock order and statement order unchanged; clock_timestamp() after the last lock; all checks before the first write; T3 finds SQL by its first words ('UPDATE waitlist_entries', 'SELECT 1 FROM waitlist_entries'); literals such as status = 'active' stay in the SQL; request fingerprint unchanged (['hold', eventId, body], ['confirm', holdId, body]); a killed connection stays a 500; bodies are validated inside the use case after limit and key, no pipes; the controller passes the function that turns a result or refusal into status and text; error code to status is a typed Record so a forgotten code is a type error; controllers are registered in api.module.ts so the worker does not load them; functions that tests import (createEvent, pickSeats, takeTurn, QUEUE, EXPIRE_HOLD, CHECK_WAITLIST) keep working signatures, import aliases are allowed. Update the README file table and SPEC section references only where file names in them become wrong.

At the end of phase 6 and again at the end of phase 8, prove that the protections still bite: in copies of your worktree outside git (pass the copy's directory to check.sh with another name), remove one at a time: the seat lock in create hold, the hold lock in confirm (T2), the key claim (T5), the shared rate limit count (T4), and commit after the first write in the offer (T3, phase 8 only). Report which tests failed for each. Then report as rule 12 says.
```
Result:

```
Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)
agentId: agent-core (internal ID - do not mention to user. Use SendMessage with to: 'agent-core', summary: '<5-10 word recap>' to continue this agent.)
The agent is working in the background. You will be notified automatically when it completes. You know nothing about its results until that notification arrives — do not report, assume, or predict them; continue other work or respond to the user in the meantime.
Do not duplicate this agent's work — avoid working with the same files or topics it is using.
output_file: /scratch/tasks
Do NOT Read or tail this file via the shell tool — it is the full subagent JSONL transcript and reading it will overflow your context. If the user asks for progress, say the agent is still running; you'll get a completion notification.
```

</details>

<details><summary><code>12:36</code> Agent: Phases 2 to 4: tools, linter, settings</summary>

```
You are the "tools" agent. First read /scratch/AGENT_RULES.md and follow it. Worktree: /scratch/wt/tools, branch refactor-2-load-tools already checked out. Check name: tools.

Do phases 2, 3 (server only) and 4 of the plan, stacked on the branches refactor-2-load-tools, refactor-3-linter, refactor-4-settings, with the plan's commit messages.

Phase 2: load.ts, simulate-users.ts and load-report.ts go to server/tools/load/, with tsconfig.tools.json and a `load` target in server/Dockerfile and docker-compose.yml. The runtime image must contain no load files: show it. Keep `npm run load` working from the repository root and `docker compose run --rm --build load` too. Note that load.ts uses createEvent and the database options from src. If the compose image name for load changes, keep the prefix seat-booking so check.sh can rename it. The type check must also cover tools/.
Phase 3: ESLint 10 with typescript-eslint 8.77 (flat config, exact versions, updated package-lock.json), run in the server test image next to the type check, so `npm test` cannot start with a lint error. Choose a small rule set that finds real mistakes (unhandled promises, unused code, explicit any only where it already exists for query results). No formatting rules. Fix findings only in form, never in behaviour. The layer rules come in phase 10, but leave a clear place. The "web" agent does the web linter itself.
Phase 4: server/src/config/config.ts, no new library, typed. Each program (api, worker, migrate, load) checks only what it uses: migrate has no INSTANCE in seed.test.ts, own-api.ts sets PORT, INSTANCE, DATABASE_URL, REDIS_URL, and the "API ready" log line must stay. A missing or wrong setting stops the start with a clear message that names the setting. Unit tests for missing and wrong values, written first and seen failing. No process.env outside config.ts in server/src and tools.

The "core" agent works at the same time on common/, modules/, worker/ and splits infrastructure/connections.module.ts. Change as few lines as possible in those files (only the process.env reads), so that merging stays easy. Then report as rule 12 says.
```
Result:

```
Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)
agentId: agent-tools (internal ID - do not mention to user. Use SendMessage with to: 'agent-tools', summary: '<5-10 word recap>' to continue this agent.)
The agent is working in the background. You will be notified automatically when it completes. You know nothing about its results until that notification arrives — do not report, assume, or predict them; continue other work or respond to the user in the meantime.
Do not duplicate this agent's work — avoid working with the same files or topics it is using.
output_file: /scratch/tasks
Do NOT Read or tail this file via the shell tool — it is the full subagent JSONL transcript and reading it will overflow your context. If the user asks for progress, say the agent is still running; you'll get a completion notification.
```

</details>

<details><summary><code>12:36</code> Agent: Phase 9: web page into features</summary>

```
You are the "web" agent. First read /scratch/AGENT_RULES.md and follow it. Worktree: /scratch/wt/web, branch refactor-9-web already checked out. Check name: web.

Do phase 9 of the plan (commit "Split the page into features"), plus the web part of phase 3 as its own commit afterwards ("Add ESLint to the web test image": ESLint 10 with typescript-eslint 8.77 and the React hooks rules, exact versions, updated lock file, run in the web test image before the tests together with a type check; no formatting rules; fix findings only in form, not in behaviour).

You own web/** only, and the comment about the page's copies in server/src/config/rules.ts. Keep: `node --test` runs .ts files directly, so model files have no JSX and imports use the .ts ending; test assertions unchanged; the CSS and the HTML that users see unchanged; React state in the same places, so nothing resets at another moment (the key on the booking page, lastHold, attempts, the ignored older answers).

Check the page in a real browser before and after, with the Playwright tools: run the 10 flows from build phase 8 (your earlier script is $S/flows.js if it still fits), also in Arabic and at phone width. To have a page with a port, run your own copy with KEEP=1 through check.sh and publish the port through a small extra container or a compose override on 127.0.0.1:13100 with your own project name sb-web; stop only that afterwards. Also compare the HTML of the page before and after in at least three states (no name, seats with a selection, active hold) in both languages. Only you use the browser. Then report as rule 12 says.
```
Result:

```
Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)
agentId: agent-web (internal ID - do not mention to user. Use SendMessage with to: 'agent-web', summary: '<5-10 word recap>' to continue this agent.)
The agent is working in the background. You will be notified automatically when it completes. You know nothing about its results until that notification arrives — do not report, assume, or predict them; continue other work or respond to the user in the meantime.
Do not duplicate this agent's work — avoid working with the same files or topics it is using.
output_file: /scratch/tasks
Do NOT Read or tail this file via the shell tool — it is the full subagent JSONL transcript and reading it will overflow your context. If the user asks for progress, say the agent is still running; you'll get a completion notification.
```

</details>

<details><summary><code>12:36</code> Bash: Update the plan's progress and the saved notes</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("and the waiting job. Waiting for review.\n","and the waiting job. Merged into local `production`.\n- [ ] You asked for several agents for everything that is left. `production` stays at phase 1. The result is collected on the local branch `refactoring`, for one review at the end.\n- [ ] Running now: phases 5 to 8 (server core), phases 2 to 4 (load script, linter, settings), phase 9 (web page)\n- [ ] Then: phase 10, and fixes 1 to 12 in four groups: 1-4 and 6, 5 and 12, 7-9, 10 and 11\n")
sub("2. **Redis is down (your decision D9): open until fix 3.** I recommend 20","2. **Redis is down (your decision D9):** I said I would use 20 per API unless you object, and you agreed to go on. That means 20")
open(p,'w').write(s)
m='~/.claude/projects/this-project/memory/refactor-plan.md'
t=open(m).read()
t=t.replace("Still open: the fallback limit while Redis is down (20 per API recommended), needed at fix 3.","Fallback limit while Redis is down: 20 per API in memory (recommended, not objected to).")
t=t.replace("One branch per phase, stop for review after each, merge only when the user says so.","On 2026-12-26 the user asked for multiple agents to finish all remaining phases. Work is collected on the local branch `refactoring`; merge it into `production` only when the user says so.")
open(m,'w').write(t)
EOF
grep -n "20 per API\|refactoring" ~/.claude/projects/this-project/memory/refactor-plan.md | head
```
Result:

```
3:description: Approved refactoring of the seat booking repo - where the plan and progress are, and the user's decisions
8:On 2026-12-26 the user approved a refactoring in phases 0 to 10 (structure, same behaviour), then fixes 1 to 12.
11:User's decisions: the limit per network address is off by default in compose (20 documented for production); new 429 (join, confirm) and 503 SERVER_BUSY answers are allowed. Fallback limit while Redis is down: 20 per API in memory (recommended, not objected to).
14:**How to apply:** On 2026-12-26 the user asked for multiple agents to finish all remaining phases. Work is collected on the local branch `refactoring`; merge it into `production` only when the user says so. Push to GitHub only after asking. No CI on GitHub.
```

</details>

**AI, 12:36:**

Phase 1 is merged into your local `production`, and three agents are now working on the rest of the restructure:

| Agent | Work |
|---|---|
| Server core | Phases 5 to 8: refusals without HTTP, holds, waitlist and reads, worker |
| Tools | Phases 2 to 4: load script out of the production image, linter, checked settings |
| Web page | Phase 9: the page split into features, checked in a real browser |

**Next:** when they finish, I review and merge their work and run the full check on the combined code. Then I do phase 10, which includes breaking each protection behind T1 to T5 on purpose to see that the tests still notice. After that, four agents do the 12 fixes.

**What I decided for you:**
- **`production` stays at phase 1.** Everything is collected on a local branch called `refactoring`, so you review it once at the end. Nothing gets pushed.
- **Limit without Redis:** 20 per minute and user in each API, as I recommended. It's built in fix 3, so tell me before then if you want something else.

You don't need to do anything now. I'll report when the first round is merged and tested, or earlier if something needs your decision.

<details><summary><code>12:44</code> Report of an agent</summary>

```
Task: phases 2, 3 (server only) and 4. All three are finished and committed as stacked branches, with nothing pushed or merged.

**One thing needs the user's decision.** I ran the first, failing version of `config.test.ts` on the host instead of in a container. It started the real programs without addresses, so they fell back to `localhost`.
- **What it left:** one key, `bull:seats:meta` (two fields), in `other-project-redis-1`, which belongs to another project. That project has no other `bull:seats` keys. Its Postgres log showed nothing from us, and none of my programs are still running.
- **State now:** I haven't deleted the key, because that container isn't ours to change. If the user agrees: `docker exec other-project-redis-1 redis-cli del bull:seats:meta`.
- **Prevention:** those tests now point at port 1. This may belong in `AI_MISTAKES.md`; I didn't edit that file.

**Branches and full checks** (each with `LOAD=1`, exit 0, 21 page tests passed, 0 double bookings)

| Branch | Commit | Server tests | Load runs: seats booked | p95 |
|---|---|---|---|---|
| `refactor-2-load-tools` | 5888dfd | 177 passed | 417, 376 | 445, 491 ms |
| `refactor-3-linter` | 5a281c2 | 177 passed | 438, 388 | 441, 452 ms |
| `refactor-4-settings` | 71eb7a2 | 197 passed (20 new) | 424, 374 | 485, 436 ms |

**Phase 2**
- The three load files are in `server/tools/load/`, with their own `load` image target (`seat-booking-load`).
- The production image has 0 files with "load" or "simulate" in their name, not counting `node_modules`.
- `npm run load` from the project root, with nothing running before, booked 453 seats with 0 double (p95 972 ms).

**Phase 3**
- ESLint 10.17.0 and typescript-eslint 8.77.0 run in the test image after the type check. A promise that nobody waits for made the image build fail at `npm run lint`.
- The `no-unsafe-*` rules are off, because SQL rows have no type. `restrict-template-expressions` is off too, and `any` is allowed in `test/` and `tools/`.
- The layer rules can go under "Rules for single folders" in `eslint.config.mjs`.

**Phase 4**
- `src/config/config.ts` is now the only file in `src` and `tools` that reads `process.env`. I added a lint rule that keeps it that way.
- Each program stops with exit code 1 and names the setting, for example `Error: The setting REDIS_URL is missing`. The message never shows the value, because it can hold a password.
- The API and worker print Node's stack trace around that line.
- An empty `PORT` is now refused; only an unset one means 3000.

**Changes in existing tests:** no expected value changed. Besides import paths, the linter led to small edits in form:
- `waitlist.test.ts`: two unneeded `!` removed inside `expect(...)`, and one variable got a type.
- `breakable-link.ts`: the same code in a named function, and `freeze` is no longer `async`.

**Merging:** a trial merge with `refactor-5-errors` as it was at the time conflicts only in `server/src/main.api.ts`. I didn't build or test the merged result. The core agent is still working, so later commits may add conflicts.
```

</details>

**AI, 12:44:**

The tools agent finished, but one of its test runs wrote a key into your other project's Redis. I'll confirm exactly what is there with read-only commands, and review the agent's work.

<details><summary><code>12:44</code> Bash: Look, without changing anything, at what the test left in the other project's Redis</summary>

```
for k in $(docker exec other-project-redis-1 redis-cli --scan --pattern 'bull:seats*'); do echo "$k"; docker exec other-project-redis-1 redis-cli hgetall "$k"; docker exec other-project-redis-1 redis-cli ttl "$k"; done; echo "other keys with 'seat':"; docker exec other-project-redis-1 redis-cli --scan --pattern '*seat*' | wc -l; docker exec other-project-postgres-1 sh -c "psql -U \$POSTGRES_USER -Atc \"select count(*) from pg_stat_activity where application_name in ('api','worker','migrate','load','api-1','api-test')\"" 2>&1 | head -2; ps aux | grep -E 'dist/main|config.test|jest' | grep -v grep | head
```
Result:

```
bull:seats:meta
opts.maxLenEvents
10000
version
bullmq:6.9.2
-1
other keys with 'seat':
1
0
```

</details>

<details><summary><code>12:44</code> Bash: Review the changes of phases 2 to 4</summary>

```
rtk proxy git log --format='%h %an <%ae> %s' refactoring..refactor-4-settings && rtk proxy git diff --stat refactoring..refactor-4-settings -- . ':!server/package-lock.json' && rtk proxy git diff refactoring..refactor-4-settings -- . ':!server/package-lock.json' ':!server/tools' | head -700
```
Result:

```
<persisted-output>
Output too large (30.7KB). Full output saved to: ~/.claude/projects/this-project/main-session/tool-results/bdj0vsa6g.txt

Preview (first 2KB):
71eb7a2 samerlol <11778006+samerlol@users.noreply.github.com> Read and check the settings in one place
5a281c2 samerlol <11778006+samerlol@users.noreply.github.com> Add ESLint to the test images
5888dfd samerlol <11778006+samerlol@users.noreply.github.com> Move the load script out of the production image
 .gitignore                                         |  1 +
 docker-compose.yml                                 |  8 ++-
 server/.dockerignore                               |  1 +
 server/Dockerfile                                  | 15 ++++-
 server/eslint.config.mjs                           | 32 ++++++++++
 server/package.json                                |  7 ++-
 server/src/config/config.ts                        | 52 ++++++++++++++++
 server/src/infrastructure/connections.module.ts    | 10 ++-
 .../infrastructure/database/database-options.ts    |  4 +-
 server/src/infrastructure/queue/job-queue.ts       |  3 +-
 server/src/main.api.ts                             |  6 +-
 server/src/main.migrate.ts                         |  3 +-
 server/src/main.worker.ts                          |  4 +-
 .../modules/events/infrastructure/create-event.ts  |  1 +
 .../health/presentation/health.controller.ts       |  5 +-
 server/src/worker/background.ts                    |  3 +-
 server/test/config.test.ts                         | 71 ++++++++++++++++++++++
 server/test/load.test.ts                           |  4 +-
 server/test/support/breakable-link.ts              |  7 ++-
 server/test/waitlist.test.ts                       |  8 +--
 server/{src => tools/load}/load-report.ts          |  2 +-
 server/{src => tools/load}/load.ts                 | 10 +--
 server/{src => tools/load}/simulate-users.ts       |  0
 server/tsconfig.json                               |  2 +-
 server/tsconfig.tools.json                         |  5 ++
 25 files changed, 232 insertions(+), 32 deletions(-)
diff --git a/.gitignore b/.gitignore
index fbcabd7..52ee7fa 100644
--- a/.gitignore
...
</persisted-output>
```

</details>

**AI, 12:44:**

Confirmed: exactly one key, with two settings fields and no data. First I'm warning the other agents so this can't happen again, then I'll read the diff.

<details><summary><code>12:44</code> ToolSearch: select:SendMessage</summary>


</details>

<details><summary><code>12:44</code> Bash: Add a rule against running tests on the host, and read the diff</summary>

```
cat >> /scratch/AGENT_RULES.md <<'EOF'
13. NEVER run the server, the worker, Jest or any test on the host. localhost:5432 and localhost:6379 are the databases of the user's OTHER projects, and a program without settings connects to them.
    On the host only: npm ci, tsc, eslint, and the page's `node --test`. Everything else only through check.sh.
EOF
sed -n 60,420p ~/.claude/projects/this-project/main-session/tool-results/bdj0vsa6g.txt
```
Result:

```
       API_URL: http://proxy:8080
diff --git a/server/.dockerignore b/server/.dockerignore
index f06235c..bf28f33 100644
--- a/server/.dockerignore
+++ b/server/.dockerignore
@@ -1,2 +1,3 @@
 node_modules
 dist
+dist-tools
diff --git a/server/Dockerfile b/server/Dockerfile
index 94ab6de..4971859 100644
--- a/server/Dockerfile
+++ b/server/Dockerfile
@@ -2,17 +2,28 @@ FROM node:24-alpine AS build
 WORKDIR /app
 COPY package.json package-lock.json ./
 RUN npm ci
-COPY tsconfig.json tsconfig.build.json jest.config.js ./
+COPY tsconfig.json tsconfig.build.json ./
 COPY src ./src
 RUN npm run build
 
 # Has the test files and the dev tools. Used by "npm test".
 FROM build AS test
+COPY jest.config.js eslint.config.mjs ./
+COPY tools ./tools
 COPY test ./test
-# Jest doesn't check types, so do it here. A type error then stops the tests from running.
+# Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
 RUN npm run typecheck
+RUN npm run lint
 CMD ["npm", "test"]
 
+# The load script. It is not part of the image below. Used by "npm run load".
+FROM build AS load
+COPY tsconfig.tools.json ./
+COPY tools ./tools
+RUN npm run build:tools
+USER node
+CMD ["node", "dist-tools/tools/load/load.js"]
+
 # What the API, the workers and the migrations run.
 FROM node:24-alpine AS runtime
 WORKDIR /app
diff --git a/server/eslint.config.mjs b/server/eslint.config.mjs
new file mode 100644
index 0000000..f322e91
--- /dev/null
+++ b/server/eslint.config.mjs
@@ -0,0 +1,32 @@
+import eslint from '@eslint/js';
+import { defineConfig } from 'eslint/config';
+import tseslint from 'typescript-eslint';
+
+/** Rules that find mistakes, for example a promise that nobody waits for. Nothing here is about formatting. */
+export default defineConfig(
+  { ignores: ['dist/', 'dist-tools/'] },
+  {
+    files: ['**/*.ts'],
+    extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked],
+    languageOptions: { parserOptions: { projectService: true } },
+    linterOptions: { reportUnusedDisableDirectives: 'error' },
+    rules: {
+      // Rows from SQL have no type, so these would report almost every query.
+      '@typescript-eslint/no-unsafe-argument': 'off',
+      '@typescript-eslint/no-unsafe-assignment': 'off',
+      '@typescript-eslint/no-unsafe-call': 'off',
+      '@typescript-eslint/no-unsafe-member-access': 'off',
+      '@typescript-eslint/no-unsafe-return': 'off',
+      // A caught error is unknown, and our log lines print it as it is.
[... 251 lines cut ...]
-  const unexpected = [...failures.keys()].filter((code) => code !== 'SEAT_UNAVAILABLE'); // losing a race is normal
-  if (unexpected.length > 0) throw new Error(`Unexpected errors: ${unexpected.join(', ')}`);
-  if (booked !== confirmedSeats) throw new Error(`Users were told that ${confirmedSeats} seats are booked`);
-}
-
-function print(label: string, value: number | string): void {
-  console.log(label.padEnd(38), String(value).padStart(8));
-}
-
-load().catch((error) => {
-  console.error(`\nFAILED: ${error instanceof Error ? error.message : error}`);
-  process.exit(1);
-});
diff --git a/server/src/main.api.ts b/server/src/main.api.ts
index 156e22f..173e409 100644
--- a/server/src/main.api.ts
+++ b/server/src/main.api.ts
@@ -2,6 +2,7 @@ import 'reflect-metadata';
 import { Logger, Module } from '@nestjs/common';
 import { NestFactory } from '@nestjs/core';
 import { ConnectionsModule } from './infrastructure/connections.module';
+import { readApiConfig } from './config/config';
 import { ErrorFilter } from './common/errors';
 import { EventsController } from './modules/events/presentation/events.controller';
 import { HealthController } from './modules/health/presentation/health.controller';
@@ -14,11 +15,12 @@ import { WaitlistController } from './modules/waitlist/presentation/waitlist.con
 class ApiModule {}
 
 async function start(): Promise<void> {
+  const { instance, port } = readApiConfig();
   const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
   app.enableShutdownHooks();
   app.useGlobalFilters(new ErrorFilter());
-  await app.listen(process.env.PORT ?? 3000);
-  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
+  await app.listen(port);
+  new Logger('Api').log(`API ready: ${instance}`);
 }
 
 void start();
```

</details>

**AI, 12:44:**

The diff looks right. I'm warning the two running agents and merging phases 2 to 4 into `refactoring`.

<details><summary><code>12:44</code> SendMessage: Never run server or tests on the host</summary>

```
New rule 13 in AGENT_RULES.md: never run the server, the worker, Jest or any test directly on the host.
localhost:5432 and localhost:6379 belong to the user's other projects, and another agent's test run wrote a key there. On the host only npm ci, tsc and eslint. Everything else only through check.sh. If you already ran something on the host, tell me what in your report, and do not clean it up yourself.
Also: phases 2 to 4 are now merged into `refactoring` (settings come from src/config/config.ts, ESLint runs in the test image). Finish the phase you are in, then merge `refactoring` into your next phase branch at its start and resolve the conflicts (expected only in main.api.ts, connections.module.ts, job-queue.ts, background.ts), so your later phases are checked with the linter. Use --no-ff merge commits with the usual trailer.
```
Result:

```
{"success":true,"message":"Message queued for delivery to agent-core at its next tool round. Moved 1 running tool call to the background without stopping it, so that round no longer waits for it. If it finishes first, it is resumed with the message and notifies again, so wait for that notification before resending.","pin":{"id":"agent-core","name":"agent-core","ref":"5bce86"}}
```

</details>

<details><summary><code>12:44</code> SendMessage: Never run server or tests on the host</summary>

```
New rule 13 in AGENT_RULES.md: never run the server, the worker or server tests directly on the host.
localhost:5432, 6379 and 3000 belong to the user's other projects. On the host only npm ci, tsc, eslint and the page's `node --test`. Everything else only through check.sh or your own sb-web containers. If you already ran something else on the host, tell me what in your report, and do not clean it up yourself.
```
Result:

```
{"success":true,"message":"Message queued for delivery to agent-web at its next tool round. Moved 1 running tool call to the background without stopping it, so that round no longer waits for it. If it finishes first, it is resumed with the message and notifies again, so wait for that notification before resending.","pin":{"id":"agent-web","name":"agent-web","ref":"22bbb4"}}
```

</details>

<details><summary><code>12:44</code> Bash: Merge phases 2 to 4 into the local collecting branch and read the changed tests</summary>

```
T='Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>' && git merge -q --no-ff refactor-2-load-tools -m "Merge refactoring phase 2: load script out of the production image

$T" && git merge -q --no-ff refactor-3-linter -m "Merge refactoring phase 3: linter

$T" && git merge -q --no-ff refactor-4-settings -m "Merge refactoring phase 4: checked settings

$T"; rtk proxy git log --oneline --first-parent -4; rtk proxy git diff --stat refactoring refactor-4-settings | tail -1; cat server/test/config.test.ts; rtk proxy git diff production refactoring -- server/test/waitlist.test.ts server/test/support server/test/load.test.ts server/tsconfig.json; cat server/tsconfig.tools.json; git worktree list | cut -c1-120
```
Result:

```
a44ca54 Merge refactoring phase 4: checked settings
3e98c23 Merge refactoring phase 3: linter
3cb7285 Merge refactoring phase 2: load script out of the production image
4e6ec28 Merge refactoring phase 1: move the server files into modules
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readApiConfig, readLoadConfig, readMigrateConfig, readServiceConfig } from '../src/config/config';

const run = promisify(execFile);

const ALL = {
  INSTANCE: 'api-1',
  PORT: '4100',
  DATABASE_URL: 'postgres://seats:secret@postgres:5432/seats',
  REDIS_URL: 'redis://redis:6379',
  API_URL: 'http://proxy:8080',
};

describe('the settings of each program', () => {
  test('are read from the environment', () => {
    const service = { instance: 'api-1', databaseUrl: ALL.DATABASE_URL, redisUrl: ALL.REDIS_URL };
    expect(readServiceConfig(ALL)).toEqual(service);
    expect(readApiConfig(ALL)).toEqual({ ...service, port: 4100 });
    expect(readMigrateConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL });
    expect(readLoadConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL, apiUrl: ALL.API_URL });
  });

  test('the port is 3000 if nothing else is set', () => {
    expect(readApiConfig({ ...ALL, PORT: undefined }).port).toBe(3000);
  });

  test('a program does not ask for settings that it never uses', () => {
    expect(() => readMigrateConfig({ DATABASE_URL: ALL.DATABASE_URL })).not.toThrow();
    expect(() => readLoadConfig({ DATABASE_URL: ALL.DATABASE_URL, API_URL: ALL.API_URL })).not.toThrow();
  });

  test.each([
    [readServiceConfig, 'INSTANCE'],
    [readServiceConfig, 'DATABASE_URL'],
    [readServiceConfig, 'REDIS_URL'],
    [readMigrateConfig, 'DATABASE_URL'],
    [readLoadConfig, 'API_URL'],
  ])('%p: a missing or empty %s is refused by name', (read, name) => {
    for (const value of [undefined, '', '  ']) {
      expect(() => read({ ...ALL, [name]: value })).toThrow(`The setting ${name} is missing`);
    }
  });

  test.each([
    ['DATABASE_URL', 'postgres:5432/seats'],
    ['DATABASE_URL', 'mysql://seats:secret@postgres/seats'],
    ['REDIS_URL', 'redis:6379'],
    ['REDIS_URL', 'http://redis:6379'],
    ['PORT', '0'],
    ['PORT', '70000'],
    ['PORT', '80a'],
    ['PORT', ''],
  ])('a wrong %s is refused by name: %s', (name, value) => {
    expect(() => readApiConfig({ ...ALL, [name]: value })).toThrow(`The setting ${name} must be`);
  });

  test('the message does not contain the value, because it can hold a password', () => {
    expect(() => readApiConfig({ ...ALL, DATABASE_URL: 'mysql://seats:secret@postgres/seats' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('secret') }),
    );
  });
});

test.each(['main.api', 'main.worker', 'main.migrate'])('%s stops at once and says which setting is missing', async (program) => {
  // If the check is ever lost, the clients would try their default ports. Port 1 makes sure that they reach nothing.
[... 67 lines cut ...]
       if (first === 'leaving') {
         leaving = leave(entryId, sara);
@@ -317,7 +317,7 @@ describe('races with the waitlist', () => {
     } finally {
       await gate.open();
     }
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
     await waitUntilServed(db, eventId);
     expect(await offers(db, eventId)).toEqual({ [ali]: ['B-4-7', 'B-4-8'] });
   });
@@ -348,7 +348,7 @@ describe('races with the waitlist', () => {
     } finally {
       await gate.open();
     }
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
     await waitUntilServed(db, eventId);
     expect(await offers(db, eventId)).toEqual({ [sara]: ['B-1-1'] });
     expect(await seatStatus(eventId, 'B-9-9')).toBe('free');
diff --git a/server/tsconfig.json b/server/tsconfig.json
index 98730bd..aaccc5a 100644
--- a/server/tsconfig.json
+++ b/server/tsconfig.json
@@ -12,5 +12,5 @@
     "skipLibCheck": true,
     "types": ["node", "jest"]
   },
-  "include": ["src", "test"]
+  "include": ["src", "tools", "test"]
 }
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "outDir": "dist-tools", "rootDir": ".", "types": ["node"] },
  "include": ["tools"]
}
/project a44ca54 [refactoring]
/scratch/wt/core 1bac3a1 [refactor-6-holds]
/scratch/wt/tools 71eb7a2 [refactor-4-settings]
/scratch/wt/web a172abf [refactor-9-web]
```

</details>

<details><summary><code>12:44</code> Bash: Record mistake 16, commit it locally and update the plan's progress</summary>

```
git branch --show-current && rtk proxy git diff --quiet refactoring refactor-4-settings && echo "same content as refactor-4-settings"
cat >> AI_MISTAKES.md <<'EOF'

## 16. A test run reached the Redis of another project

- **What was wrong:** During the refactoring, an AI agent ran the first version of the settings test directly on the computer instead of in a container. That test starts the real programs without addresses. The settings check did not exist yet, so the programs used their default, `localhost`, where another project's Redis was listening. The queue library wrote one small key there.
- **How it was found:** The agent reported it. A look at that Redis, without changing anything, showed one key with two settings of the queue library and no data.
- **Fix:** Every program now stops before it connects to anything if an address is missing. The test also points at port 1, where nothing listens, in case that check is ever lost. Server tests now only run in containers.
EOF
sed -i 's/has all 15 mistakes/has all 16 mistakes/' README.md && grep -c "all 16 mistakes" README.md
git add AI_MISTAKES.md README.md && git commit -q -m "Add mistake 16: a test run reached another project's Redis

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
a="- [ ] Running now: phases 5 to 8 (server core), phases 2 to 4 (load script, linter, settings), phase 9 (web page)\n"
assert s.count(a)==1
[1 lines about other projects on this computer removed]
open(p,'w').write(s)
EOF
rtk proxy git log --oneline -1; rtk proxy git status --short
```
Result:

```
refactoring
same content as refactor-4-settings
1
8046283 Add mistake 16: a test run reached another project's Redis
?? TASK.md
[This command modified 1 file you've previously read: ../../../.claude/plans/main-session-drafts/plan-for-review.md. Call Read before editing.]
```

</details>

**AI, 12:44:**

Phases 2 to 4 are finished and merged into the local `refactoring` branch. The other two agents are still working: one on the server core (phases 5 to 8), one on the web page (phase 9).

| Phase | What changed |
|---|---|
| 2 | The load script has its own image, and the production image no longer contains it |
| 3 | A linter runs before the server tests, so a promise nobody waits for now stops the build |
| 4 | Each program checks its settings at the start and names the one that is missing or wrong |

All 197 server tests (20 of them new) and 21 page tests pass, with 0 double bookings in the load runs. No expected value in an existing test changed.

##### A mistake that touched another project
One agent ran an early version of its settings test directly on your computer instead of in a container. The programs had no addresses, so they fell back to `localhost` and reached the Redis of your `other-project` project.

- **What it left:** one key, `bull:seats:meta`, with two settings of the queue library and no data. I checked this without changing anything.
- **Postgres:** the agent found nothing from us in the `other-project` Postgres log, and I saw no open connections from our programs.
- **So it can't happen again:** I told the running agents to run server tests only in containers. The programs now also stop before connecting if an address is missing.
- **Recorded:** it's number 16 in `AI_MISTAKES.md`, without the name of your other project, because the repository is public.

`★ Insight ─────────────────────────────────────`
- A default like `localhost` is risky for a database address: a forgotten setting then doesn't fail, it connects to whatever is running there.
- That's why only `PORT` still has a default. A wrong port is noticed at once, but a wrong database may not be.
`─────────────────────────────────────────────────`

`production` is still at phase 1, and nothing was pushed. I'll continue when the two agents finish.

Do you want me to delete the key `bull:seats:meta` from the Redis container `other-project-redis-1`?

<details><summary><code>12:44</code> Report of an agent</summary>

```
This is a progress note, not my final report: the ESLint commit isn't made yet. The full check of the linter version has built, which includes the type check and the linter, and is now waiting for its turn behind another agent's test stacks. My wait for it is still running, and I'll commit only if the check passes on exactly the staged files.

- **Rule 13:** I've read it, and I ran no server, worker, Jest or database program on the host. What I ran there beyond the allowed list was `npm install` in `web/` to update the lock file, `npm view`, and a few read-only `node -e` one-liners on package files. There's nothing to clean up.
- **Phase 9:** it's committed as `a172abf` on `refactor-9-web`.
- **My containers:** the two stacks I used for the browser checks are stopped.

I'll send the final report when the check finishes.
```

</details>

**AI, 12:45:**

The web agent isn't done yet: its page split is committed, and the linter commit is waiting for its test turn. I'll use the time to review the split.

<details><summary><code>12:45</code> Bash: Review the committed page split without changing anything</summary>

```
rtk proxy git log --format='%h %an <%ae> %s' refactoring..refactor-9-web; rtk proxy git diff -M40% --stat 4e6ec28..a172abf | cat; echo "--- tests: lines that are not imports"; rtk proxy git diff -M40% -U0 4e6ec28..a172abf -- 'web/**/*.test.ts' | grep -E '^[-+]' | grep -vE "^(\+\+\+|---) |from '"; echo "--- css:"; rtk proxy git diff -M40% --stat 4e6ec28..a172abf -- 'web/**/*.css' | cat; git ls-tree -r --name-only a172abf web | grep -vE 'package|public' ; wc -l $(git ls-tree -r --name-only 4e6ec28 web | grep -E '\.tsx?$' | grep -v test) 2>/dev/null | tail -20
```
Result:

```
a172abf samerlol <11778006+samerlol@users.noreply.github.com> Split the page into features
 server/src/config/rules.ts                         |   4 +-
 web/app/page.tsx                                   | 185 +--------------------
 web/app/parts.tsx                                  | 174 -------------------
 web/features/booking/api/booking-api.ts            |  46 +++++
 web/features/booking/components/booking-page.tsx   | 102 ++++++++++++
 web/features/booking/components/bookings-list.tsx  |  21 +++
 web/features/booking/components/hold-panel.tsx     |  36 ++++
 .../booking/components/problem-message.tsx         |  19 +++
 web/features/booking/components/seat-ids.tsx       |  12 ++
 web/features/booking/components/seat-map.tsx       |  43 +++++
 .../booking/components/selection-panel.tsx         |  30 ++++
 web/features/booking/hooks/use-booking-actions.ts  |  57 +++++++
 web/{app => features/booking/hooks}/use-booking.ts |  11 +-
 web/features/booking/hooks/use-now.ts              |  11 ++
 web/{lib => features/booking/model}/attempt.ts     |   0
 web/{lib => features/booking/model}/ran-out.ts     |   2 +-
 web/features/profile/components/name-form.tsx      |  21 +++
 web/features/profile/hooks/use-profile.ts          |  26 +++
 web/features/waitlist/components/waitlist.tsx      |  49 ++++++
 web/{lib/api.ts => shared/api-client.ts}           |  30 +---
 web/{lib/texts.ts => shared/problems.ts}           |  72 --------
 web/shared/rules.ts                                |   3 +
 web/shared/texts.ts                                |  73 ++++++++
 web/{lib => shared}/time.ts                        |   0
 web/test/attempt.test.ts                           |   2 +-
 web/test/ran-out.test.ts                           |   4 +-
 web/test/texts.test.ts                             |   3 +-
 web/test/time.test.ts                              |   2 +-
 28 files changed, 573 insertions(+), 465 deletions(-)
--- tests: lines that are not imports
--- css:
web/.dockerignore
web/Dockerfile
web/app/layout.tsx
web/app/page.tsx
web/app/style.css
web/features/booking/api/booking-api.ts
web/features/booking/components/booking-page.tsx
web/features/booking/components/bookings-list.tsx
web/features/booking/components/hold-panel.tsx
web/features/booking/components/problem-message.tsx
web/features/booking/components/seat-ids.tsx
web/features/booking/components/seat-map.tsx
web/features/booking/components/selection-panel.tsx
web/features/booking/hooks/use-booking-actions.ts
web/features/booking/hooks/use-booking.ts
web/features/booking/hooks/use-now.ts
web/features/booking/model/attempt.ts
web/features/booking/model/ran-out.ts
web/features/profile/components/name-form.tsx
web/features/profile/hooks/use-profile.ts
web/features/waitlist/components/waitlist.tsx
web/next.config.ts
web/shared/api-client.ts
web/shared/problems.ts
web/shared/rules.ts
web/shared/texts.ts
web/shared/time.ts
web/test/attempt.test.ts
web/test/ran-out.test.ts
web/test/texts.test.ts
web/test/time.test.ts
web/tsconfig.json
14 app/layout.tsx
194 app/page.tsx
174 app/parts.tsx
63 app/use-booking.ts
68 lib/api.ts
24 lib/attempt.ts
9 lib/ran-out.ts
130 lib/texts.ts
34 lib/time.ts
9 next.config.ts
Σ 719
```

</details>

<details><summary><code>12:45</code> Bash: Read the page's new files</summary>

```
for f in $(git ls-tree -r --name-only a172abf web | grep -E '\.tsx?$' | grep -vE 'test|next-env'); do echo "=== $f"; git show a172abf:$f; done | head -900
```
Result:

```
<persisted-output>
Output too large (33KB). Full output saved to: ~/.claude/projects/this-project/main-session/tool-results/bonca2dvx.txt

Preview (first 2KB):
=== web/app/layout.tsx
import type { ReactNode } from 'react';
import './style.css';

// Without the empty icon, browsers ask for /favicon.ico and log an error.
export const metadata = { title: 'Seat booking', icons: { icon: 'data:,' } };

/** The page changes lang and dir when the user switches to Arabic. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
=== web/app/page.tsx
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
=== web/features/booking/api/booking-api.ts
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
...
</persisted-output>
```

</details>

<details><summary><code>12:45</code> Bash: Read the parts of the page that hold state</summary>

```
f=~/.claude/projects/this-project/main-session/tool-results/bonca2dvx.txt; awk '/^=== .*(booking-page|use-booking-actions|use-booking|use-now|use-profile|waitlist|name-form|hold-panel|api-client)\.tsx?$/{p=1} /^=== .*(bookings-list|problem-message|seat-ids|seat-map|selection-panel|attempt|ran-out|problems|rules|texts|time|next.config)\.tsx?$/{p=0} p' $f
```
Result:

```
=== web/features/booking/components/booking-page.tsx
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
  const { event, seats, me, clockOffset } = booking;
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
[... 303 lines cut ...]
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
```

</details>

<details><summary><code>12:45</code> Bash: Read the old page to compare it</summary>

```
git show 4e6ec28:web/app/page.tsx; echo "=== old use-booking"; rtk proxy git diff -M40% 4e6ec28..a172abf -- web/app/use-booking.ts web/features/booking/hooks/use-booking.ts server/src/config/rules.ts
```
Result:

```
'use client';

import { useEffect, useRef, useState } from 'react';
import { call, type Answer, type Me } from '../lib/api.ts';
import { Attempts } from '../lib/attempt.ts';
import { ranOut } from '../lib/ran-out.ts';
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
  const lastHold = useRef<Me['activeHold']>(null);

  // Tell the user when a hold ran out. Otherwise it would just disappear.
  useEffect(() => {
    if (!booking) return;
    const before = lastHold.current;
    lastHold.current = booking.me.activeHold;
    if (ranOut(before, booking.me)) setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
  }, [booking]);

  if (!booking) {
    return connectionProblem ? (
      <ProblemMessage language={language} problem={connectionProblem} since={0} />
    ) : (
      <p>{t.loading}</p>
    );
  }
  const { event, seats, me, clockOffset } = booking;
[... 130 lines cut ...]
 /**
  * The numbers from the task's rules. Change a rule here.
- * The page has its own copies: 6 seats and 50 characters in web/app/parts.tsx, and "6 seats" and
- * "10 minutes" in web/lib/texts.ts.
+ * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
+ * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
  */
 export const MAX_USER_ID_LENGTH = 50;
 export const MAX_SEATS_PER_HOLD = 6;
diff --git a/web/app/use-booking.ts b/web/features/booking/hooks/use-booking.ts
similarity index 86%
rename from web/app/use-booking.ts
rename to web/features/booking/hooks/use-booking.ts
index 079a101..2e5c23a 100644
--- a/web/app/use-booking.ts
+++ b/web/features/booking/hooks/use-booking.ts
@@ -1,8 +1,7 @@
 import { useCallback, useEffect, useRef, useState } from 'react';
-import { call, type EventInfo, type Me, type Seat } from '../lib/api.ts';
-import type { Problem } from '../lib/texts.ts';
+import type { Problem } from '../../../shared/problems.ts';
+import { getEvent, getMe, getSeats, type EventInfo, type Me, type Seat } from '../api/booking-api.ts';
 
-export const EVENT_ID = 'summer-concert';
 const PAUSE_MS = 1_000;
 
 export interface Booking {
@@ -23,9 +22,9 @@ export function useBooking(user: string) {
   const refresh = useCallback(async () => {
     const number = ++lastSent.current;
     const [info, seats, me] = await Promise.all([
-      event.current ?? call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`),
-      call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`),
-      call<Me>(user, 'GET', '/me'),
+      event.current ?? getEvent(user),
+      getSeats(user),
+      getMe(user),
     ]);
     // A newer request was sent, for example after pressing Hold. This answer could be older than that.
     if (number !== lastSent.current) return;
```

</details>

**AI, 12:45:**

Phase 9 isn't finished yet. The page split is committed on its own branch, and I reviewed it:

- **Behaviour:** the state, the idempotency keys and the "hold ran out" message work the same way as before. Only their place changed.
- **Tests and styles:** the page tests only have new import paths, and the CSS is unchanged.
- **For phase 10:** the waitlist feature takes one type from the booking feature, while the booking page uses the waitlist. That's harmless, but I'll look at it when I set the rules for which folder may import what.

The web agent's linter commit is waiting for its test turn, because the test stacks run one after another. The agent for phases 5 to 8 is still working. I'll merge both when their final checks pass, then test everything together.

My question from before is still open, and nothing waits for it: do you want me to delete the key `bull:seats:meta` from the Redis container `other-project-redis-1`?

## User, 12:47

> No need, you can stop postgres and redis on this computer to work on this project, since other-project currently is not used, and it should be launched via docker

**AI, 12:47:**

Understood: the key stays. I'll check what's running before I stop anything, so I only stop other-project's Postgres and Redis.

<details><summary><code>12:47</code> Bash: Look at the running databases and who uses them, without changing anything</summary>

```
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' | grep -vE '^sb-|^seat-booking' | sort; echo "--- who listens on 5432, 6379 and 3000"; ss -ltnH | awk '{print $4}' | grep -E ':(5432|6379|3000)$'; systemctl list-units --type=service --state=running --no-legend 2>/dev/null | grep -iE 'postgres|redis' || echo "no Postgres or Redis service outside Docker"; echo "--- other-project"; for c in $(docker ps --format '{{.Names}}' | grep '^other-project'); do docker inspect -f '{{.Name}} restart={{.HostConfig.RestartPolicy.Name}} mounts={{range .Mounts}}{{.Type}}:{{.Name}}->{{.Destination}} {{end}} compose={{index .Config.Labels "com.docker.compose.project"}}/{{index .Config.Labels "com.docker.compose.service"}}' $c; done; echo "--- open connections in other-project's Postgres, except this one"; docker exec other-project-postgres-1 sh -c 'psql -U "$POSTGRES_USER" -d postgres -Atc "select coalesce(application_name,'"''"'), state, count(*) from pg_stat_activity where backend_type = '"'client backend'"' and pid <> pg_backend_pid() group by 1,2"'; docker exec other-project-redis-1 redis-cli config get save; docker exec other-project-redis-1 redis-cli config get appendonly; docker exec other-project-redis-1 redis-cli client list | wc -l
```
Result:

```
[20 lines about other projects on this computer removed]
--- who listens on 5432, 6379 and 3000
0.0.0.0:5432
0.0.0.0:6379
0.0.0.0:3000
[::]:5432
[::]:6379
[::]:3000
no Postgres or Redis service outside Docker
[7 lines about other projects on this computer removed]
|idle|4
save
3600 1 300 100 60 10000
appendonly
yes
16
```

</details>

**AI, 12:47:**

These two are exactly what you named, and their data is safe in Docker volumes. I'm stopping only them, with a clean shutdown.

<details><summary><code>12:47</code> Bash: Stop other-project's Postgres and Redis cleanly and check the result</summary>

```
docker stop -t 30 other-project-postgres-1 other-project-redis-1; docker ps -a --filter name=other-project --format '{{.Names}}\t{{.Status}}'; docker logs --tail 3 other-project-postgres-1 2>&1; echo "---"; docker logs --tail 3 other-project-redis-1 2>&1; docker volume ls -q | grep '^other-project_'; ss -ltnH | awk '{print $4}' | grep -E ':(5432|6379)$' || echo "nothing listens on 5432 and 6379 any more"; sleep 15; docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}}' other-project-backend-1 other-project-worker-1; docker ps --filter name=other-project --format '{{.Names}}\t{{.Status}}'
```
Result:

```
[10 lines about other projects on this computer removed]
2026-12-26 12:47:25.203 UTC [27] LOG:  checkpoint starting: shutdown immediate
2026-12-26 12:47:25.213 UTC [27] LOG:  checkpoint complete: wrote 0 buffers (0.0%); 0 WAL file(s) added, 0 removed, 0 recycled; write=0.004 s, sync=0.001 s, total=0.011 s; sync files=0, longest=0.000 s, average=0.000 s; distance=0 kB, estimate=0 kB; lsn=0/6095270, redo lsn=0/6095270
2026-12-26 12:47:25.214 UTC [1] LOG:  database system is shut down
---
1:M 26 Dec 2026 12:47:25.244 * Saving the final RDB snapshot before exiting.
1:M 26 Dec 2026 12:47:25.304 * DB saved on disk
1:M 26 Dec 2026 12:47:25.304 # Redis is now ready to exit, bye bye...
[4 lines about other projects on this computer removed]
nothing listens on 5432 and 6379 any more
[5 lines about other projects on this computer removed]
```

</details>

<details><summary><code>12:47</code> Bash: Note the decision in the plan and in the saved notes</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
[1 lines about other projects on this computer removed]
assert s.count(a)==1
[1 lines about other projects on this computer removed]
open(p,'w').write(s)
d='~/.claude/projects/this-project/memory/'
[3 lines about other projects on this computer removed]
metadata:
  type: project
---

[1 lines about other projects on this computer removed]

[2 lines about other projects on this computer removed]
''')
m=d+'MEMORY.md'; t=open(m).read().rstrip('\n')
[1 lines about other projects on this computer removed]
EOF
cat ~/.claude/projects/this-project/memory/MEMORY.md
```
Result:

```
- [Refactoring plan](refactor-plan.md) — approved plan, progress file and decisions for the seat booking repo
[1 lines about other projects on this computer removed]
```

</details>

**AI, 12:47:**

Both are stopped, and the key stays where it is. Postgres and Redis of `other-project` shut down cleanly, their data is still in their Docker volumes, and nothing listens on ports 5432 and 6379 any more. A program of ours that runs outside Docker by mistake can't reach them now.

- **This project runs only in Docker:** the app and all server tests start in their own containers with their own Postgres and Redis. The agents already have this rule.
- **Still running:** `other-project`'s backend, worker and pgAdmin, because you only named Postgres and Redis. The backend and worker have no database now, so they won't work properly until you start it again. They use almost no CPU.
- **Not touched:** Supabase and `other-postgres`.

To start the two again when you need `other-project`:

```
docker start other-project-postgres-1 other-project-redis-1
```

The agents for phases 5 to 8 and for the web page are still working. When they finish, I'll merge their branches into `refactoring`, test everything together, and continue with phase 10 and the 12 fixes. You don't need to do anything now.

<details><summary><code>12:47</code> Report of an agent</summary>

```
**Task:** phase 9 (split the page into features), then ESLint in the web test image. Both are done and committed on `refactor-9-web`, and the worktree is clean.

| Commit | Subject | Server tests | Page tests | Load, 2 runs |
|---|---|---|---|---|
| `a172abf` | Split the page into features | 177 pass | 21 pass | 436 and 398 booked, 0 double bookings, p95 436 / 432 ms |
| `ae529b0` | Add ESLint to the web test image | 177 pass | 21 pass | 411 and 371 booked, 0 double bookings, p95 647 / 573 ms |

I confirmed that each check tested exactly the files I committed.

**Browser, old and new page side by side**
- **HTML:** identical in all 44 comparisons (11 states, English and Arabic, 1280 and 390 px wide), with countdown digits masked. The CSS is identical too.
- **Screenshots:** 11 of 44 pairs differ by a few pixels. I repeated three of the states 8 times per side, and the old page differs from itself in the same way, so this is rendering noise.
- **Flows:** all 10 pass on both pages in English, Arabic and English at phone width, with no page errors. I added two that also pass: changing name or language with seats selected, and an older answer arriving after a hold.
- **After the linter commit:** I didn't repeat the browser checks, because all 8 JavaScript and CSS chunks are byte for byte the same as in the build I tested.

**Linter**
- **Versions:** `eslint` 10.17.0, `@eslint/js` 10.0.1, `typescript-eslint` 8.77.0 and `eslint-plugin-react-hooks` 7.1.1. No package already in the lock file changed version.
- **It really stops the build:** a type error, a conditional hook and an un-awaited promise each made the test image fail.
- **Fixes in form only:** I removed two redundant `!` and added two disables with reasons, in `use-booking.ts` and `use-profile.ts`.
- **Rules relaxed:** the `no-unsafe-*` rules are off, as on the server. There are also exceptions for async `onClick` handlers, `node:test` and `next.config.ts`.

**Choices and differences from the plan**
- I added `web/shared/rules.ts` for the 6 seats and 50 characters, because the plan named no place for them. The comment in `server/src/config/rules.ts` points to the new files.
- `waitlist.tsx` imports a type from `booking/api`, because the plan puts all endpoints there.

**Unproven or worth knowing**
- p95 was higher in the second check. That commit changes no server code, but I didn't look for the cause.
- I didn't run the flows in Arabic at phone width, only the HTML and screenshot comparison.
- For the expiry flows I shortened holds to 4 seconds in my own test databases.

**Rule 13:** I ran no server, worker or Jest on the host. Beyond the allowed list I ran `npm install` in `web/`, `npm view`, and a few `node -e` one-liners that only read package files. My stacks and the browser are stopped, and I have no mistake to report for `AI_MISTAKES.md`.
```

</details>

**AI, 12:48:**

The web agent is done. I'll review the linter commit, merge the branch and check the combined code. The load runs were slower in its second check, so I'm measuring that too.

<details><summary><code>12:48</code> Bash: Review the web linter commit and merge the web branch locally</summary>

```
rtk proxy git diff a172abf..ae529b0 -- . ':!web/package-lock.json' | cat && git merge -q --no-ff refactor-9-web -m "Merge refactoring phase 9: web page split into features

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline --first-parent -3 && git status --short
```
Result:

```
diff --git a/web/Dockerfile b/web/Dockerfile
index ca3b15a..0d5325f 100644
--- a/web/Dockerfile
+++ b/web/Dockerfile
@@ -7,6 +7,9 @@ COPY . .
 
 # Used by "npm test".
 FROM source AS test
+# node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
+RUN npm run typecheck
+RUN npm run lint
 CMD ["npm", "test"]
 
 FROM source AS build
diff --git a/web/eslint.config.mjs b/web/eslint.config.mjs
new file mode 100644
index 0000000..679e308
--- /dev/null
+++ b/web/eslint.config.mjs
@@ -0,0 +1,32 @@
+import eslint from '@eslint/js';
+import reactHooks from 'eslint-plugin-react-hooks';
+import { defineConfig } from 'eslint/config';
+import tseslint from 'typescript-eslint';
+
+/** Rules that find mistakes, for example a promise that nobody waits for. Nothing here is about formatting. */
+export default defineConfig(
+  { ignores: ['.next/', 'next-env.d.ts'] },
+  {
+    files: ['**/*.ts', '**/*.tsx'],
+    extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked, reactHooks.configs.flat.recommended],
+    languageOptions: { parserOptions: { projectService: true } },
+    linterOptions: { reportUnusedDisableDirectives: 'error' },
+    rules: {
+      // Answers from the API are JSON and have no type, so these would report every place that reads one.
+      '@typescript-eslint/no-unsafe-argument': 'off',
+      '@typescript-eslint/no-unsafe-assignment': 'off',
+      '@typescript-eslint/no-unsafe-call': 'off',
+      '@typescript-eslint/no-unsafe-member-access': 'off',
+      '@typescript-eslint/no-unsafe-return': 'off',
+      // React doesn't look at what onClick returns, and our requests never throw (see shared/api-client.ts).
+      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
+      // node:test waits for its tests by itself.
+      '@typescript-eslint/no-floating-promises': [
+        'error',
+        { allowForKnownSafeCalls: [{ from: 'package', name: 'test', package: 'node:test' }] },
+      ],
+    },
+  },
+  // Next.js wants functions that return a promise here, also if they have nothing to wait for.
+  { files: ['next.config.ts'], rules: { '@typescript-eslint/require-await': 'off' } },
+);
diff --git a/web/features/booking/hooks/use-booking.ts b/web/features/booking/hooks/use-booking.ts
index 2e5c23a..e7ff823 100644
--- a/web/features/booking/hooks/use-booking.ts
+++ b/web/features/booking/hooks/use-booking.ts
@@ -52,6 +52,8 @@ export function useBooking(user: string) {
     document.addEventListener('visibilitychange', onVisible);
     return () => {
       stopped = true;
+      // The rule is about refs to elements. Here the newest number is the right one.
+      // eslint-disable-next-line react-hooks/exhaustive-deps
       lastSent.current++; // an answer for the old name must not arrive after the name changed
       document.removeEventListener('visibilitychange', onVisible);
       setBooking(null);
diff --git a/web/features/booking/model/ran-out.ts b/web/features/booking/model/ran-out.ts
index 12bc6c1..2b468da 100644
--- a/web/features/booking/model/ran-out.ts
+++ b/web/features/booking/model/ran-out.ts
@@ -4,6 +4,6 @@ import type { Me } from '../api/booking-api.ts';
[... 23 lines cut ...]
+++ b/web/package.json
@@ -3,6 +3,8 @@
   "private": true,
   "scripts": {
     "build": "next build",
+    "typecheck": "tsc --noEmit",
+    "lint": "eslint --max-warnings 0 .",
     "test": "node --test"
   },
   "dependencies": {
@@ -11,8 +13,12 @@
     "react-dom": "19.3.1"
   },
   "devDependencies": {
+    "@eslint/js": "10.0.1",
     "@types/node": "24.19.5",
     "@types/react": "19.3.4",
-    "typescript": "6.0.3"
+    "eslint": "10.17.0",
+    "eslint-plugin-react-hooks": "7.1.1",
+    "typescript": "6.0.3",
+    "typescript-eslint": "8.77.0"
   }
 }
diff --git a/web/shared/problems.ts b/web/shared/problems.ts
index f0c36fb..6387e74 100644
--- a/web/shared/problems.ts
+++ b/web/shared/problems.ts
@@ -53,6 +53,6 @@ const problems: Record<Language, Record<string, string | ((problem: Problem) =>
 
 /** A clear message for an error code. An unknown code gets the general message. */
 export function explain(language: Language, problem: Problem): string {
-  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR!;
+  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR;
   return typeof message === 'function' ? message(problem) : message;
 }
a751e8e Merge refactoring phase 9: web page split into features
8046283 Add mistake 16: a test run reached another project's Redis
a44ca54 Merge refactoring phase 4: checked settings
?? TASK.md
```

</details>

<details><summary><code>12:48</code> Bash: See how far the core agent is</summary>

```
rtk proxy git log --format='%h %ad %s' --date=format:%H:%M production..refactor-5-errors | head; for b in refactor-6-holds refactor-7-waitlist-and-reads refactor-8-worker; do git rev-parse -q --verify $b >/dev/null && { echo "--- $b"; rtk proxy git log --format='%h %ad %s' --date=format:%H:%M -4 $b; }; done; docker ps --format '{{.Names}} {{.Status}}' | grep '^sb-'; uptime
```
Result:

```
8aefed8 15:38 Separate refusals from HTTP
--- refactor-6-holds
1bac3a1 15:42 Split holds into use cases and repositories
8aefed8 15:38 Separate refusals from HTTP
4e6ec28 15:35 Merge refactoring phase 1: move the server files into modules
bf1a197 15:25 Add mistake 15: a guess reported as a cause
--- refactor-7-waitlist-and-reads
31b5e80 15:45 Merge refactoring into phase 7: settings, linter and load script
a44ca54 15:44 Merge refactoring phase 4: checked settings
3e98c23 15:44 Merge refactoring phase 3: linter
3cb7285 15:44 Merge refactoring phase 2: load script out of the production image
sb-core7-web-1 Up 1 second (healthy)
sb-core7-proxy-1 Up 2 seconds (healthy)
sb-core7-api-2-1 Up 4 seconds (healthy)
sb-core7-worker-2-1 Up 4 seconds
sb-core7-api-1-1 Up 4 seconds (healthy)
sb-core7-worker-1-1 Up 4 seconds
sb-core7-postgres-1 Up 6 seconds (healthy)
sb-core7-redis-1 Up 6 seconds (healthy)
 15:48:06 up  5:42,  1 user,  load average: 1.66, 2.66, 1.99
```

</details>

**AI, 12:48:**

The linter changes are only in form, and the merge was clean. The combined check runs in the background while I read the plan for the next round.

<details><summary><code>12:48</code> Bash: Test the merged phases 2, 3, 4 and 9 together, with load runs and speed check</summary>

```
LOAD=1 MEASURE=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: b0lr4xlgo. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>12:48</code> Read: ~/.claude/plans/main-session-drafts/plan-for-review.md</summary>

Result:

```
[367 lines of this file were read]
```

</details>

<details><summary><code>12:48</code> Bash: Add the rules for fixes and check that both working copies are clean</summary>

```
cat >> /scratch/AGENT_RULES.md <<'EOF'
14. Fixes (part 2 of the plan) DO change behaviour, but only what the plan names. For each fix, in this order:
    a) change SPEC.md where it describes the old behaviour, b) write the test the plan names and see it FAIL for the expected reason (keep the output for your report),
    c) the smallest change that makes it pass, d) the full check with LOAD=1, e) one commit per fix with the plan's subject.
    Branch name: fix-<number>-<short-name>, made from the local branch `refactoring` (or stacked on your previous fix).
15. DECISIONS.md and AI_MISTAKES.md: do not edit them. Put the exact text for a new decision (what, options, why, trade-off) in your report; the main session numbers and adds them.
    README.md and DESIGN.md: change only lines that your fix makes wrong.
16. No Postgres or Redis listens on this computer's ports 5432 and 6379 any more. Rule 13 stays: servers and server tests run only in containers. Never start or change containers of other projects.
EOF
cd /project && git worktree list | cut -c1-130; git -C /scratch/wt/tools status --short | head; git -C /scratch/wt/web status --short | head
```
Result:

```
/project          a751e8e [refactoring]
/scratch/wt/core   31b5e80 [refactor-7-waitlist-and-reads]
/scratch/wt/tools  71eb7a2 [refactor-4-settings]
/scratch/wt/web    ae529b0 [refactor-9-web]
```

</details>

<details><summary><code>12:48</code> SendMessage: Phase 9 merged, please do fix 5</summary>

```
Phase 9 is merged into `refactoring`. Next task: fix 5 of the plan (browsers reach the API through nginx).
Read the new rules 14 to 16 in AGENT_RULES.md first. In your worktree: `git switch -c fix-5-nginx refactoring`. Check name: web.

You own proxy/**, web/next.config.ts and the proxy/web services in docker-compose.yml. Another agent changes the DATABASE_URL lines and the migrate service in docker-compose.yml at the same time, so touch nothing else there.
- nginx also answers on port 3000: /api/ goes to the API (without /api), everything else to Next.js. The page's address stays http://localhost:3000, WEB_PORT still works, port 8080 keeps working as before, one command starts everything without .env.
- Failing test first: http://proxy:3000/api/health answers from an API. Also test that the page itself comes through port 3000.
- Remove the rewrite in next.config.ts only if nothing needs it any more, and say what happens to someone who runs the page without nginx.
- For fix 6 later, nginx must set the client's address in one header itself and overwrite whatever the client sends, on both ports. Do that part only if it is needed for fix 5; otherwise leave it and tell me.
- Risk from the plan: container addresses after a rebuild (mistakes 6 and 10 in AI_MISTAKES.md). Rebuild and recreate the api containers, then the web container, while the proxy keeps running, and show that both ports still answer. Use your own project sb-web, never the main one.
- Repeat the 10 browser flows through the new port 3000 path in English, and one in Arabic. Only you use the browser.
Then report as rule 12 says, with the text for a DECISIONS.md entry.
```
Result:

```
{"success":true,"message":"Resuming agent a65de8f","resumedAgentId":"agent-web","pin":{"id":"agent-web","name":"agent-web","ref":"22bbb4"}}
```

</details>

<details><summary><code>12:48</code> SendMessage: Phases 2-4 merged, please do database user</summary>

```
Phases 2 to 4 are merged into `refactoring`. Next task: only the "Database user" part of fix 12 in the plan (seats_app).
Read the new rules 14 to 16 in AGENT_RULES.md first. In your worktree: `git switch -c fix-12-database-user refactoring`. Check name: tools. The user decided that the Redis key stays where it is, so nothing is left to clean up.

You own a new migration, its line in database-options.ts, main.migrate.ts if needed, and the DATABASE_URL lines and the migrate service in docker-compose.yml. Another agent changes the proxy and web services in docker-compose.yml at the same time. The core agent is still changing infrastructure/database/** and the modules, so keep your lines there few.
- The API and the workers connect as seats_app, which can read and write rows but not change tables, and is not a superuser. Migrations and tests keep the owner, because T3 kills connections.
- It must work on a fresh start and also as an update of an existing volume (so a migration, not an init script), with one command and without .env. Later migrations can add tables or indexes: the rights must cover new tables too.
- The migration must be revertible. A role belongs to the whole server and not to one database, so think about running up twice and down.
- seats_app must not be able to write to the migrations table.
- Decide how the password gets there without a secret that looks real in the repository, consistent with how the current seats/seats works, and say what production should do.
- Failing test first: the API's connection is not a superuser (look at pg_stat_activity by application name, or ask as the same user), and it cannot create, alter or drop a table. See it fail.
- The load script may keep the owner or use seats_app: take the smaller change and say which.
Show the update of an old volume: start the commit before your change with its own project name, make a hold with a key, update to your version, and show that the same key gives the same bytes and the app works.
Then report as rule 12 says, with the text for a DECISIONS.md entry.
```
Result:

```
{"success":true,"message":"Resuming agent adfe7de","resumedAgentId":"agent-tools","pin":{"id":"agent-tools","name":"agent-tools","ref":"fefac1"}}
```

</details>

<details><summary><code>12:48</code> Bash: Update the plan's progress</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("- [ ] Running now: phases 5 to 8 (server core), phase 9 (web page)\n","- [x] Phase 9 (web page, and the linter for it): merged into `refactoring`. The page's HTML is the same in 44 comparisons, and all 10 browser flows pass. The test of everything merged so far is running.\n- [ ] Running now: phases 5 to 8 (server core), fix 5 (nginx in front of the page), the database user from fix 12\n")
sub("- [ ] Then: phase 10, and fixes 1 to 12 in four groups: 1-4 and 6, 5 and 12, 7-9, 10 and 11\n","- [ ] Then: phase 10, and the other fixes in three groups: 1-4 and 6, 7-9 with the NUL byte, 10 and 11. Fix 5 and the database user started early, because they don't touch the server core.\n")
open(p,'w').write(s)
EOF
sed -n 9,17p ~/.claude/plans/main-session-drafts/plan-for-review.md
```
Result:

```
- [x] Phase 0, branch `refactor-0-baseline`: 27 contract tests, now 177 server tests and 21 page tests, all pass. Merged into local `production`.
- [x] Phase 1, branch `refactor-1-move-files`: 30 files moved, only imports and start paths changed. All tests pass, median 95th percentile 294 ms, 0 double bookings. An update from the old version kept 5 of 5 saved answers and the waiting job. Merged into local `production`.
- [ ] You asked for several agents for everything that is left. `production` stays at phase 1. The result is collected on the local branch `refactoring`, for one review at the end.
- [x] Phases 2 to 4 (load script, linter, settings): merged into `refactoring`. 197 server tests and 21 page tests pass, 0 double bookings.
- [x] Phase 9 (web page, and the linter for it): merged into `refactoring`. The page's HTML is the same in 44 comparisons, and all 10 browser flows pass. The test of everything merged so far is running.
- [ ] Running now: phases 5 to 8 (server core), fix 5 (nginx in front of the page), the database user from fix 12
[1 lines about other projects on this computer removed]
- [ ] Then: phase 10, and the other fixes in three groups: 1-4 and 6, 7-9 with the NUL byte, 10 and 11. Fix 5 and the database user started early, because they don't touch the server core.
```

</details>

**AI, 12:48:**

Phase 9 is merged into `refactoring`, and two of the fixes have started early.

**The web page (phase 9)**
- It's now split into features: booking, waitlist and profile. A linter and a type check run before the page tests.
- The agent compared the old and new page side by side: the HTML was the same in all 44 comparisons (11 states, two languages, two screen widths).
- All 10 browser flows pass in English, in Arabic and in English at phone width. In Arabic at phone width, only the HTML and screenshots were compared.

**Running now**

| Work | Why now |
|---|---|
| Phases 5 to 8: server core | Phases 5 and 6 are committed on their own branches, phase 7 is in progress |
| Fix 5: browsers reach the API through nginx | Only touches the proxy and the page's setup |
| Fix 12, one part: the app's database user gets fewer rights | Mostly a new migration and the start settings |
| Full check of everything merged so far | See the next point |

**One thing I'm checking:** the load runs in the web agent's last check were slower, with a 95th percentile of 647 and 573 ms instead of about 430. That commit changed no server code, and other agents were working on the same computer. That's a possible reason but not a proven one, so I'm measuring the merged code again.

`★ Insight ─────────────────────────────────────`
- I moved these two fixes forward because they touch different files than the server core. Fixes 1 to 4 change the use cases that phases 6 to 8 are still building, so they have to wait.
- The new database user comes from a migration, not from a Postgres start script. Start scripts only run on an empty volume, so an existing installation would never get the user.
`─────────────────────────────────────────────────`

`production` is still at phase 1, and nothing was pushed. You don't need to do anything now.

<details><summary><code>12:49</code> Bash: Read the result of the combined check</summary>

```
cat /scratch/tasks; uptime; docker ps --format '{{.Names}}' | grep -c '^sb-'
```
Result:

```
T2: the confirm won 22 runs, the expiry won 28
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        18.231 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 403;Double bookings (from the database) 0;95th percentile response time 446 ms;
Seats booked 381;Double bookings (from the database) 0;95th percentile response time 414 ms;
warm-up booked 391, double 0, p95 405 ms, slowest 477 ms, 0.6 s, {"SEAT_UNAVAILABLE":786}
load 1 booked 434, double 0, p95 295 ms, slowest 333 ms, 0.4 s, {"SEAT_UNAVAILABLE":776}
load 2 booked 423, double 0, p95 283 ms, slowest 313 ms, 0.5 s, {"SEAT_UNAVAILABLE":776}
load 3 booked 439, double 0, p95 469 ms, slowest 520 ms, 0.6 s, {"SEAT_UNAVAILABLE":764}
load 4 booked 428, double 0, p95 475 ms, slowest 525 ms, 0.7 s, {"SEAT_UNAVAILABLE":777}
load 5 booked 426, double 0, p95 408 ms, slowest 466 ms, 0.6 s, {"SEAT_UNAVAILABLE":771}
median p95 of 5: 408 ms
250 overdue holds without jobs, 3 times: 1744, 1351, 2138 ms
100 waiting: join 1.2 ms, /me 1.9 ms, 20 offers 56 ms
30000 waiting: join 3.3 ms, /me 4.4 ms, 20 offers 381 ms
exit 0

[exited with code 0]
 15:49:19 up  5:43,  1 user,  load average: 4.26, 3.00, 2.15
0
```

</details>

<details><summary><code>12:49</code> Bash: Look at the measuring script</summary>

```
S=/scratch; grep -nE 'process\.(argv|env)|async function|^\(async|for \(let' $S/measure.js | head -30; wc -l $S/measure.js; sed -n 1,60p $S/measure.js
```
Result:

```
3:const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }); const P = 'http://proxy:8080';
5:async function event() { const id = 'measure-' + randomUUID(), S = ['A','B','C','D','E'];
8:let log = []; async function send(m, path, user, body) { const t = performance.now(); let a = null, code;
12:(async () => {
14:  for (let run = 0; run < 6; run++) { const e = await event(), id = randomUUID(); log = []; const t = performance.now();
23:  const sweeps = []; for (let k = 0; k < 3; k++) { const e = await event(); const ids = await Promise.all(Array.from({ length: 250 }, async (_, i) => (await send('POST', `/events/${e}/holds`, 'w' + randomUUID(), { seatIds: [seatIds[2 * i], seatIds[2 * i + 1]] })).holdId));
29:    const j = [], m = []; for (let i = 0; i < 21; i++) { let t = performance.now(); await send('POST', `/events/${e}/waitlist`, `j${i}${e}`, { section: 'B', count: 1 }); j.push(performance.now() - t); t = performance.now(); await send('GET', '/me', `j${i}${e}`); m.push(performance.now() - t); }
33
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
```

</details>

<details><summary><code>12:49</code> Bash: Prepare a copy of the old version for the comparison</summary>

```
S=/scratch; rm -rf $S/ab-old && mkdir -p $S/ab-old && git -C /project archive production | tar x -C $S/ab-old && ls $S/ab-old | head -20; docker images --format '{{.Repository}} {{.CreatedSince}}' | grep -E '^sb-merged' 
```
Result:

```
proxy/
server/
web/
.gitignore  60B
AI_MISTAKES.md  10.4K
DECISIONS.md  12.3K
DESIGN.md  4.7K
README.md  8.3K
SPEC.md  14.5K
docker-compose.yml  3.8K
package.json  315B
sb-merged-test About a minute ago
sb-merged-load About a minute ago
sb-merged-server About a minute ago
sb-merged-web 5 minutes ago
sb-merged-web-test 5 minutes ago
```

</details>

<details><summary><code>12:49</code> Bash: Run the old and new version alternately and compare their load times</summary>

```
S=/scratch; cd $S
sed "s|^  const sweeps = |  if (process.env.ONLY_LOAD) { await db.end(); return; }\n  const sweeps = |" measure.js > measure-load.js; grep -c ONLY_LOAD measure-load.js
(KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 ./check.sh abold $S/ab-old > ab-old.log 2>&1; echo "old: $(tail -1 ab-old.log)") & (KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 ./check.sh abnew /project > ab-new.log 2>&1; echo "new: $(tail -1 ab-new.log)") & wait
cat > ab.sh <<'EOF'
#!/bin/bash
# Runs the load part of measure.js on two running stacks, one after the other, and shows how busy the computer was just before.
S=/scratch; exec 9> $S/stack.lock; flock 9
busy() { read -r _ a b c i w r < /proc/stat; sleep 0.7; read -r _ a2 b2 c2 i2 w2 r2 < /proc/stat; echo $(( 100 - 100 * (i2 - i) / ( (a2+b2+c2+i2+w2) - (a+b+c+i+w) ) )); }
one() { b=$(busy); docker run --rm --network sb-$1_default -e ONLY_LOAD=1 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure-load.js:/app/measure.js:ro sb-$1-server node measure.js | awk -v n=$1 -v b=$b '/^load/ {match($0,/p95 [0-9]+/); p=p " " substr($0,RSTART+4,RLENGTH-4); if ($0 !~ /double 0/) bad=1} /^median/ {m=$5} END {printf "%s busy before %s%%: p95%s, median %s%s\n", n, b, p, m, bad?" DOUBLE BOOKING":""}'; }
for i in $(seq ${1:-6}); do if (( i % 2 )); then one abold; one abnew; else one abnew; one abold; fi; done
EOF
chmod +x ab.sh; ./ab.sh 6
```
Result:

```
1
old: exit 0
new: exit 0
abold busy before 35%: p95 386 465 394 465 337, median 394
abnew busy before 40%: p95 520 509 757 557 473, median 520
abnew busy before 91%: p95 620 511 595 551 560, median 560
abold busy before 88%: p95 608 588 317 317 316, median 317
abold busy before 10%: p95 288 332 317 298 295, median 298
abnew busy before 10%: p95 465 320 633 731 743, median 633
abnew busy before 10%: p95 304 315 340 302 307, median 307
abold busy before 9%: p95 346 334 291 325 472, median 334
abold busy before 10%: p95 286 324 293 302 297, median 297
abnew busy before 13%: p95 589 1117 346 424 292, median 424
abnew busy before 7%: p95 305 398 619 971 1355, median 619
abold busy before 5%: p95 1256 421 463 434 368, median 434
Shell cwd was reset to /project
```

</details>

<details><summary><code>12:52</code> Bash: Compare the code and packages inside the old and new production image</summary>

```
S=/scratch; cd /project
echo "--- code that runs in production: old and new image"; for n in abold abnew; do rm -rf $S/img-$n; mkdir $S/img-$n; c=$(docker create sb-$n-server); docker cp -q $c:/app/dist $S/img-$n/dist; docker cp -q $c:/app/node_modules/.package-lock.json $S/img-$n/lock.json; docker cp -q $c:/app/package.json $S/img-$n/package.json; docker rm $c > /dev/null; done
diff -q $S/img-abold/lock.json $S/img-abnew/lock.json && echo "same installed packages"; diff -rq $S/img-abold/dist $S/img-abnew/dist; echo "--- changed lines"; diff -r $S/img-abold/dist $S/img-abnew/dist -x 'load*' -x simulate-users.js -x config.js | grep -E '^[<>]' | grep -v sourceMapping | head -60
echo "--- compose settings"; rtk proxy git diff production refactoring -- docker-compose.yml proxy | cat; docker inspect -f '{{.Name}} {{.HostConfig.NanoCpus}} {{.HostConfig.Memory}}' sb-abold-api-1-1 sb-abnew-api-1-1
```
Result:

```
--- code that runs in production: old and new image
same installed packages
Only in /scratch/img-abnew/dist/config: config.js
Files /scratch/img-abold/dist/config/rules.js and /scratch/img-abnew/dist/config/rules.js differ
Files /scratch/img-abold/dist/infrastructure/connections.module.js and /scratch/img-abnew/dist/infrastructure/connections.module.js differ
Files /scratch/img-abold/dist/infrastructure/database/database-options.js and /scratch/img-abnew/dist/infrastructure/database/database-options.js differ
Files /scratch/img-abold/dist/infrastructure/queue/job-queue.js and /scratch/img-abnew/dist/infrastructure/queue/job-queue.js differ
Only in /scratch/img-abold/dist: load.js
Only in /scratch/img-abold/dist: load-report.js
Files /scratch/img-abold/dist/main.api.js and /scratch/img-abnew/dist/main.api.js differ
Files /scratch/img-abold/dist/main.migrate.js and /scratch/img-abnew/dist/main.migrate.js differ
Files /scratch/img-abold/dist/main.worker.js and /scratch/img-abnew/dist/main.worker.js differ
Files /scratch/img-abold/dist/modules/health/presentation/health.controller.js and /scratch/img-abnew/dist/modules/health/presentation/health.controller.js differ
Only in /scratch/img-abold/dist: simulate-users.js
Files /scratch/img-abold/dist/worker/background.js and /scratch/img-abnew/dist/worker/background.js differ
--- changed lines
<  * The page has its own copies: 6 seats and 50 characters in web/app/parts.tsx, and "6 seats" and
<  * "10 minutes" in web/lib/texts.ts.
>  * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
>  * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
> const config_1 = require("../config/config");
> function connectDatabase() {
>     const { instance, databaseUrl } = (0, config_1.readServiceConfig)();
>     return new typeorm_1.DataSource((0, database_options_1.databaseOptions)(instance, databaseUrl)).initialize();
> }
<     const redis = new ioredis_1.default(process.env.REDIS_URL, {
>     const redis = new ioredis_1.default((0, config_1.readServiceConfig)().redisUrl, {
<             { provide: typeorm_1.DataSource, useFactory: () => new typeorm_1.DataSource((0, database_options_1.databaseOptions)(process.env.INSTANCE)).initialize() },
>             { provide: typeorm_1.DataSource, useFactory: connectDatabase },
< function databaseOptions(applicationName) {
> function databaseOptions(applicationName, databaseUrl) {
<         url: process.env.DATABASE_URL,
>         url: databaseUrl,
> const config_1 = require("../../config/config");
<         connection: { url: process.env.REDIS_URL, enableOfflineQueue: false },
>         connection: { url: (0, config_1.readServiceConfig)().redisUrl, enableOfflineQueue: false },
> const config_1 = require("./config/config");
>     const { instance, port } = (0, config_1.readApiConfig)();
<     await app.listen(process.env.PORT ?? 3000);
<     new common_1.Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
>     await app.listen(port);
>     new common_1.Logger('Api').log(`API ready: ${instance}`);
> const config_1 = require("./config/config");
<     const db = await new typeorm_1.DataSource((0, database_options_1.databaseOptions)('migrate')).initialize();
>     const db = await new typeorm_1.DataSource((0, database_options_1.databaseOptions)('migrate', (0, config_1.readMigrateConfig)().databaseUrl)).initialize();
> const config_1 = require("./config/config");
>     const { instance } = (0, config_1.readServiceConfig)();
<     new common_1.Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
>     new common_1.Logger('Worker').log(`Worker ready: ${instance}`);
> const config_1 = require("../../../config/config");
>     instance = (0, config_1.readServiceConfig)().instance;
<         return { database, redis, instance: process.env.INSTANCE };
>         return { database, redis, instance: this.instance };
> const config_1 = require("../config/config");
<             connection: { url: process.env.REDIS_URL },
>             connection: { url: (0, config_1.readServiceConfig)().redisUrl },
--- compose settings
diff --git a/docker-compose.yml b/docker-compose.yml
index 560652d..bf57230 100644
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -137,10 +137,12 @@ services:
 
   # Not started by "docker compose up". Run it with "npm run load".
   load:
-    <<: *server
-    command: ["node", "dist/load.js"]
-    restart: "no"
+    build:
+      context: ./server
+      target: load
+    image: seat-booking-load
     profiles: ["load"]
+    init: true
     environment:
       <<: *server-env
       API_URL: http://proxy:8080
/sb-abold-api-1-1 0 0
/sb-abnew-api-1-1 0 0
```

</details>

<details><summary><code>12:52</code> Bash: Compare the CPU time of both versions for the same load</summary>

```
S=/scratch; cat > $S/cpu.sh <<'EOF'
#!/bin/bash
# CPU time that each stack uses for the same 6 load runs. Waiting for other programs doesn't count as CPU time.
S=/scratch; exec 9> $S/stack.lock; flock 9
use() { for c in "$@"; do docker exec $c awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat; done | awk '{s+=$1} END {printf "%d", s/1000}'; }
one() { A="sb-$1-api-1-1 sb-$1-api-2-1"; D=sb-$1-postgres-1; a=$(use $A); d=$(use $D)
  r=$(docker run --rm --network sb-$1_default -e ONLY_LOAD=1 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure-load.js:/app/measure.js:ro sb-$1-server node measure.js | awk '/^median/ {print $5}')
  echo "$1 CPU ms: both APIs $(( $(use $A) - a )), Postgres $(( $(use $D) - d )); median p95 $r ms"; }
for i in $(seq ${1:-4}); do if (( i % 2 )); then one abold; one abnew; else one abnew; one abold; fi; done
EOF
chmod +x $S/cpu.sh; $S/cpu.sh 4
```
Result:

```
abold CPU ms: both APIs 7041, Postgres 11903; median p95 972 ms
abnew CPU ms: both APIs 6923, Postgres 13291; median p95 1031 ms
abnew CPU ms: both APIs 6095, Postgres 14334; median p95 937 ms
abold CPU ms: both APIs 6745, Postgres 21068; median p95 527 ms
abold CPU ms: both APIs 5370, Postgres 13097; median p95 509 ms
abnew CPU ms: both APIs 6329, Postgres 30087; median p95 456 ms
abnew CPU ms: both APIs 5228, Postgres 18311; median p95 390 ms
abold CPU ms: both APIs 6071, Postgres 22376; median p95 407 ms
```

</details>

<details><summary><code>12:53</code> Bash: Remove the comparison stacks, note the result in the plan and see where the agents are</summary>

```
S=/scratch; for n in abold abnew; do docker compose -p sb-$n -f $S/run/$n/docker-compose.yml --profile test --profile load down -v > /dev/null 2>&1; done; docker ps -a --format '{{.Names}}' | grep '^sb-ab' || echo "comparison stacks removed"
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub(" The test of everything merged so far is running.\n"," Everything merged so far passes together: 197 server tests, 21 page tests, 0 double bookings.\n- Speed: the median 95th percentile was 408 ms in that check (baseline 297), so I looked for the cause. The compiled code for the seat map, holds and confirms is the same as before, and the old version gets just as slow while other agents work on this computer. So these numbers say nothing about the code. I measure again when no agent is running, before you review.\n")
open(p,'w').write(s)
EOF
for w in core tools web; do echo "== $w: $(git -C $S/wt/$w branch --show-current) $(git -C $S/wt/$w log -1 --format='%h %s')"; git -C $S/wt/$w status --short | wc -l; done
```
Result:

```
comparison stacks removed
== core: refactor-8-worker 35c0e1f Split the worker into jobs and sweep
0
== tools: fix-12-database-user a751e8e Merge refactoring phase 9: web page split into features
8
== web: fix-5-nginx a751e8e Merge refactoring phase 9: web page split into features
8
```

</details>

**AI, 12:53:**

The merged phases 2, 3, 4 and 9 pass together: 197 server tests, 21 page tests and 0 double bookings.

**The slow load runs:** in this check the median 95th percentile was 408 ms, against 297 ms in the baseline. My rule is to stop and look for the cause above 25%, so I did:

| | Old version | New version |
|---|---|---|
| Code for the seat map, holds and confirms | | identical |
| Installed packages | | identical |
| CPU time of both APIs per measurement | about 6.3 s | about 6.1 s |
| Slowest median while agents were working | 972 ms | 1,031 ms |

The slowdown doesn't come from our code. The old version gets just as slow while the agents build and test on the same computer. My first comparison did look bad for the new version, 5 of 6 pairs, which is why I compared the compiled code and the CPU time too.

**What this means for the rest:** speed numbers taken while agents are working don't count. I'll measure again with no agent running before you review.

**Still running:**
- **Server core:** phases 5 to 8 are all committed on their branches, and the agent hasn't sent its final report yet.
- **Fix 5 (nginx) and the new database user:** in progress.

`★ Insight ─────────────────────────────────────`
- The 95th percentile measures waiting, so everything else on the computer changes it. CPU time counts mostly the work itself, which makes it better for comparing two versions on a busy machine.
- It isn't perfect either: Postgres used between 12 and 30 s for the same load here, so I only relied on the APIs' numbers.
`─────────────────────────────────────────────────`

`production` is unchanged, and nothing was pushed. You don't need to do anything now.

<details><summary><code>12:58</code> Report of an agent</summary>

```
**Task:** phases 5 to 8 (refusals, holds, waitlist and reads, worker), with proof that the protections still bite. All four are finished, with no intended behaviour change apart from the log labels listed below.

## Branches
They are stacked, and `refactor-8-worker` merges into the current `refactoring` (`a751e8e`) without conflicts. I haven't tested that merged result.

| Branch | Last commit |
|---|---|
| `refactor-5-errors` | `8aefed8` |
| `refactor-6-holds` | `1bac3a1` |
| `refactor-7-waitlist-and-reads` | `2430c0d` (starts with merge `31b5e80` of `refactoring` at phase 4) |
| `refactor-8-worker` | `35c0e1f` |

## Checks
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

## Protections removed one at a time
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

## Choices and differences from the plan
- **No `hold.dto.ts` or `waitlist.dto.ts`:** the types sit next to their use case, so these files would have been unused.
- **Extra files:** `release-hold.ts` (shared by cancel and expire), `events/domain/section.ts`, and one `*.module.ts` for each feature except health.
- **Account:** the controller opens the snapshot, because the plan gives account no use case.
- **Health:** the controller still runs `SELECT 1` itself.
- **TypeORM:** `main.migrate.ts` still imports it, outside `infrastructure/database`.
- **A third cross-module read:** the seat map in `events` also reads the hold tables, as before. The plan names only two such exceptions, so I noted it in the code.
- **`tools/load/load-report.ts`:** I changed one type import, because `Db` is now `Tx`.
- **Log labels:** worker messages now say `Jobs` or `Sweep` instead of `Background`.

## Not proven
- I didn't run `upgrade.js` (saved answers and jobs surviving the update) or `measure.js`.
- Phase 6 on its own was never linted. The linter arrived with the merge, which also fixed the two errors it found.
- The phase 7 and 8 mutants ran before my last amend, which changed only a comment and a blank line.

## For you to know
- **Rule 13:** I ran no server, worker, Jest or test on the host, and none of my containers or volumes are left.
- **Local `production`:** it points to `4e6ec28`, 5 commits ahead of GitHub. I didn't touch it, but you wanted that branch left alone.
- **AI_MISTAKES.md:** I have nothing to add.
```

</details>

**AI, 12:58:**

The server core is finished, and every protection the agent removed on purpose was caught by the tests. Two things are left to prove: the merged result, and that saved answers and waiting jobs survive the update. I'll run both now and review the code meanwhile.

<details><summary><code>12:58</code> Bash: Merge phases 5 to 8 into the local collecting branch</summary>

```
T='Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>' && for x in "refactor-5-errors|phase 5: refusals without HTTP" "refactor-6-holds|phase 6: holds, idempotency and rate limiting" "refactor-7-waitlist-and-reads|phase 7: waitlist and reads" "refactor-8-worker|phase 8: worker"; do git merge -q --no-ff ${x%%|*} -m "Merge refactoring ${x##*|}

$T" || break; done; git status --short; rtk proxy git log --oneline --first-parent -6; echo "--- changed since production, tests only:"; rtk proxy git diff --stat production refactoring -- server/test | cat; find server/src -name '*.ts' | sort | xargs wc -l
```
Result:

```
merge: refactor-5-errors|phase 5: refusals without HTTP - not something we can merge
?? TASK.mda751e8e Merge refactoring phase 9: web page split into features
8046283 Add mistake 16: a test run reached another project's Redis
a44ca54 Merge refactoring phase 4: checked settings
3e98c23 Merge refactoring phase 3: linter
3cb7285 Merge refactoring phase 2: load script out of the production image
4e6ec28 Merge refactoring phase 1: move the server files into modules
--- changed since production, tests only:
 server/test/config.test.ts            | 71 +++++++++++++++++++++++++++++++++++
 server/test/load.test.ts              |  4 +-
 server/test/support/breakable-link.ts |  7 ++--
 server/test/waitlist.test.ts          |  8 ++--
 4 files changed, 81 insertions(+), 9 deletions(-)
   42 server/src/common/errors.ts
   30 server/src/common/http/current-user.decorator.ts
    2 server/src/common/is-uuid.ts
   52 server/src/config/config.ts
   12 server/src/config/rules.ts
   46 server/src/infrastructure/connections.module.ts
   21 server/src/infrastructure/database/database-options.ts
  100 server/src/infrastructure/database/migrations/1798243200000-create-schema.ts
   12 server/src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts
   12 server/src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts
    4 server/src/infrastructure/queue/job-names.ts
   42 server/src/infrastructure/queue/job-queue.ts
   26 server/src/main.api.ts
   25 server/src/main.migrate.ts
   19 server/src/main.worker.ts
   53 server/src/modules/account/presentation/account.controller.ts
   36 server/src/modules/events/infrastructure/create-event.ts
   38 server/src/modules/events/presentation/events.controller.ts
   35 server/src/modules/health/presentation/health.controller.ts
   72 server/src/modules/holds/application/create-hold.ts
  138 server/src/modules/holds/application/end-hold.ts
   34 server/src/modules/holds/infrastructure/insert-hold.ts
   72 server/src/modules/holds/presentation/holds.controller.ts
   94 server/src/modules/idempotency/application/idempotency.ts
   29 server/src/modules/rate-limiting/application/rate-limiter.ts
   28 server/src/modules/rate-limiting/infrastructure/sliding-window.ts
   82 server/src/modules/waitlist/application/serve-waitlist.ts
   63 server/src/modules/waitlist/application/waitlist.ts
   20 server/src/modules/waitlist/domain/pick-seats.ts
   20 server/src/modules/waitlist/presentation/waitlist.controller.ts
   81 server/src/worker/background.ts
 1340 total
```

</details>

<details><summary><code>12:58</code> Bash: Test the update of a running old version, then run the full check on the merged code</summary>

```
S=/scratch; cat > $S/upgrade.sh <<'EOF'
#!/bin/bash
# upgrade.sh OLD_DIR NEW_DIR   Starts the old version, saves answers, updates the running app to the new version, and asks again.
S=/scratch; P=sb-upgrade; rm -rf $S/up1 $S/up2 $S/updata; mkdir -p $S/up1 $S/up2 $S/updata; chmod 777 $S/updata
prep() { (cd "$1" && git ls-files -co --exclude-standard -z 2>/dev/null | grep -zv 'Booking_Task.md' | xargs -0 ls -d 2>/dev/null | tar cf - -T -) | tar xf - -C $2 2>/dev/null; [ -f $2/docker-compose.yml ] || cp -r "$1"/. $2/
  python3 - $2/docker-compose.yml $P-$3 <<'PY'
import re,sys
p,n=sys.argv[1:]; s=open(p).read().replace('seat-booking',n); s=re.sub(r'^    ports:\n(?:      (?:#|-).*\n)+','',s,flags=re.M); open(p,'w').write(s)
PY
}
prep $1 $S/up1 old; prep $2 $S/up2 new; dc1() { docker compose -p $P -f $S/up1/docker-compose.yml "$@"; }; dc2() { docker compose -p $P -f $S/up2/docker-compose.yml "$@"; }
(dc1 build > $S/up1.log 2>&1 || echo "OLD BUILD FAILED") & (dc2 build > $S/up2.log 2>&1 || echo "NEW BUILD FAILED") & wait
exec 9> $S/stack.lock; flock 9; trap 'dc2 down -v --remove-orphans > /dev/null 2>&1' EXIT
ask() { docker run --rm --network ${P}_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -e REDIS_URL=redis://redis:6379 -v $S/updata:/data -v $S/upgrade.js:/app/upgrade.js:ro $P-new-server node upgrade.js $1; }
dc1 up -d --wait --no-build >> $S/up1.log 2>&1; echo "old version started: exit $?"; ask before
dc2 up -d --wait --no-build >> $S/up2.log 2>&1; echo "updated to the new version: exit $?"; docker compose -p $P -f $S/up2/docker-compose.yml logs migrate --no-log-prefix 2>&1 | tail -1; ask after
EOF
chmod +x $S/upgrade.sh; $S/upgrade.sh $S/ab-old /project; echo "=== full check"; LOAD=1 $S/check.sh merged /project
```
Result:

```
Command running in background with ID: b6nwwdm5h. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>12:59</code> ToolSearch: select:TaskStop</summary>


</details>

<details><summary><code>12:59</code> Bash: Merge phases 5 to 8 into the local collecting branch</summary>

```
bash -c '
T="Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
m() { git merge -q --no-ff "$1" -m "Merge refactoring $2

$T"; }
m refactor-5-errors "phase 5: refusals without HTTP" && m refactor-6-holds "phase 6: holds, idempotency and rate limiting" && m refactor-7-waitlist-and-reads "phase 7: waitlist and reads" && m refactor-8-worker "phase 8: worker"; echo "merge exit $?"'
git status --short; rtk proxy git log --oneline --first-parent -5; echo "--- tests changed by phases 5 to 8:"; rtk proxy git diff --stat a751e8e refactoring -- server/test | cat; find server/src server/tools -name '*.ts' -not -path '*/migrations/*' | sort | xargs wc -l
```
Result:

```
Auto-merging server/src/main.api.ts
CONFLICT (content): Merge conflict in server/src/main.api.ts
Automatic merge failed; fix conflicts and then commit the result.
merge exit 1
A  server/src/common/domain-error.ts
D  server/src/common/errors.ts
M  server/src/common/http/current-user.decorator.ts
A  server/src/common/http/error-answer.ts
A  server/src/common/http/error.filter.ts
UU server/src/main.api.ts
M  server/src/modules/events/presentation/events.controller.ts
M  server/src/modules/holds/application/create-hold.ts
M  server/src/modules/holds/application/end-hold.ts
M  server/src/modules/holds/presentation/holds.controller.ts
M  server/src/modules/idempotency/application/idempotency.ts
M  server/src/modules/rate-limiting/application/rate-limiter.ts
M  server/src/modules/waitlist/application/waitlist.ts
?? TASK.md
a751e8e Merge refactoring phase 9: web page split into features
8046283 Add mistake 16: a test run reached another project's Redis
a44ca54 Merge refactoring phase 4: checked settings
3e98c23 Merge refactoring phase 3: linter
3cb7285 Merge refactoring phase 2: load script out of the production image
--- tests changed by phases 5 to 8:
   30 server/src/common/domain-error.ts
   30 server/src/common/http/current-user.decorator.ts
   46 server/src/common/http/error-answer.ts
   25 server/src/common/http/error.filter.ts
    2 server/src/common/is-uuid.ts
   52 server/src/config/config.ts
   12 server/src/config/rules.ts
   46 server/src/infrastructure/connections.module.ts
   21 server/src/infrastructure/database/database-options.ts
    4 server/src/infrastructure/queue/job-names.ts
   42 server/src/infrastructure/queue/job-queue.ts
   30 server/src/main.api.ts
   25 server/src/main.migrate.ts
   19 server/src/main.worker.ts
   53 server/src/modules/account/presentation/account.controller.ts
   36 server/src/modules/events/infrastructure/create-event.ts
   38 server/src/modules/events/presentation/events.controller.ts
   35 server/src/modules/health/presentation/health.controller.ts
   72 server/src/modules/holds/application/create-hold.ts
  138 server/src/modules/holds/application/end-hold.ts
   34 server/src/modules/holds/infrastructure/insert-hold.ts
   73 server/src/modules/holds/presentation/holds.controller.ts
   95 server/src/modules/idempotency/application/idempotency.ts
   28 server/src/modules/rate-limiting/application/rate-limiter.ts
   28 server/src/modules/rate-limiting/infrastructure/sliding-window.ts
   82 server/src/modules/waitlist/application/serve-waitlist.ts
   63 server/src/modules/waitlist/application/waitlist.ts
   20 server/src/modules/waitlist/domain/pick-seats.ts
   20 server/src/modules/waitlist/presentation/waitlist.controller.ts
   81 server/src/worker/background.ts
   27 server/tools/load/load-report.ts
   55 server/tools/load/load.ts
   67 server/tools/load/simulate-users.ts
 1429 total
```

</details>

<details><summary><code>12:59</code> TaskStop: </summary>

Result:

```
{"message":"Successfully stopped task: b6nwwdm5h (S=/scratch; cat > $S/upgrade.sh <<'EOF'\n#!/bin/bash\n# upgrade.sh OLD_DIR NEW_DIR   Starts the old version, saves answers, updates the running app to the new version, and asks again.\nS=/scratch; P=sb-upgrade; rm -rf $S/up1 $S/up2 $S/updata; mkdir -p $S/up1 $S/up2 $S/updata; chmod 777 $S/updata\nprep() { (cd \"$1\" && git ls-files -co --exclude-standard -z 2>/dev/null | grep -zv 'Booking_Task.md'\n\n... [1139 characters truncated] ...\n\n$?\"; docker compose -p $P -f $S/up2/docker-compose.yml logs migrate --no-log-prefix 2>&1 | tail -1; ask after\nEOF\nchmod +x $S/upgrade.sh; $S/upgrade.sh $S/ab-old /project; echo \"=== full check\"; LOAD=1 $S/check.sh merged /project)","task_id":"b6nwwdm5h","task_type":"local_bash","command":"S=/scratch; cat > $S/upgrade.sh <<'EOF'\n#!/bin/bash\n# upgrade.sh OLD_DIR NEW_DIR   Starts the old version, saves answers, updates the running app to the new version, and asks again.\nS=/scratch; P=sb-upgrade; rm -rf $S/up1 $S/up2 $S/updata; mkdir -p $S/up1 $S/up2 $S/updata; chmod 777 $S/updata\nprep() { (cd \"$1\" && git ls-files -co --exclude-standard -z 2>/dev/null | grep -zv 'Booking_Task.md' | xargs -0 ls -d 2>/dev/null | tar cf\n\n... [1100 characters truncated] ...\n\n $?\"; docker compose -p $P -f $S/up2/docker-compose.yml logs migrate --no-log-prefix 2>&1 | tail -1; ask after\nEOF\nchmod +x $S/upgrade.sh; $S/upgrade.sh $S/ab-old /project; echo \"=== full check\"; LOAD=1 $S/check.sh merged /pro [... 6 characters cut]
```

</details>

<details><summary><code>12:59</code> Bash: Undo the unfinished merge, merge the finished server core branch, and check for leftovers</summary>

```
git merge --abort && git status --short && git merge -q --no-ff refactor-8-worker -m "Merge refactoring phases 5 to 8: server core in layers

Phase 5: refusals without HTTP. Phase 6: holds, idempotency and rate limiting.
Phase 7: waitlist and reads. Phase 8: worker.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; echo "merge exit $?"; rtk proxy git log --oneline --first-parent -2; echo "--- tests changed by phases 5 to 8:"; rtk proxy git diff --stat a751e8e refactoring -- server/test | cat; sleep 3; docker ps -a --format '{{.Names}} {{.Status}}' | grep -E '^sb-(upgrade|merged)' || echo "no containers left from the stopped check"; docker volume ls -q | grep -E '^sb-(upgrade|merged)'; pgrep -af 'upgrade.sh|check.sh merged' || true
```
Result:

```
?? TASK.mdAuto-merging README.md
merge exit 0
491142c Merge refactoring phases 5 to 8: server core in layers
a751e8e Merge refactoring phase 9: web page split into features
--- tests changed by phases 5 to 8:
no containers left from the stopped check
2092934 /usr/bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-rmvoszfbrwgv.sh 2>/dev/null || true && \builtin setopt NO_EXTENDED_GLOB NO_BARE_GLOB_QUAL NO_BRACE_CCL NO_MAGIC_EQUAL_SUBST NO_RC_QUOTES NO_EQUALS 2>/dev/null || true && { \builtin unalias -- 'which'; \builtin unset -f -- 'which'; } >/dev/null 2>&1 || true && { \builtin unalias -- 'unsetenv'; \builtin unset -f -- 'unsetenv'; } >/dev/null 2>&1 || true && { 'eval' 'case ":${LD_LIBRARY_PATH:-/}:" in *[:\;[:cntrl:]][!/]*) __cc_lib_rest="${LD_LIBRARY_PATH}:"; __cc_lib_kept=; __cc_lib_drop=; while :; do case "$__cc_lib_rest" in '"'"''"'"') break;; esac; __cc_lib_size=${#__cc_lib_rest}; __cc_lib_entry="${__cc_lib_rest%%[:;[:cntrl:]]*}"; __cc_lib_rest="${__cc_lib_rest#"$__cc_lib_entry"?}"; case $((${#__cc_lib_rest} < __cc_lib_size)) in 0*) __cc_lib_drop=1; break;; esac; case "$__cc_lib_entry" in /*|'"'"'$ORIGIN'"'"'|'"'"'$ORIGIN/'"'"'*|'"'"'${ORIGIN}'"'"'|'"'"'${ORIGIN}/'"'"'*) __cc_lib_kept="${__cc_lib_kept:+${__cc_lib_kept}:}$__cc_lib_entry";; *) __cc_lib_drop=1;; esac; done; case "$__cc_lib_drop" in '"'"''"'"') ;; *) ( LD_LIBRARY_PATH= ) 2>/dev/null && LD_LIBRARY_PATH="${__cc_lib_kept:-/dev/null/none}";; esac; unset -v __cc_lib_rest __cc_lib_kept __cc_lib_entry __cc_lib_size __cc_lib_drop;; esac' 2>/dev/null || :; } && { { \builtin test -x ~/.claude/rm-guard/7ffe2cfe3fb2c4eb430c07e370156d07/rm && PATH="/bin:${PATH-}" ~/.claude/rm-guard/7ffe2cfe3fb2c4eb430c07e370156d07/rm -f >/dev/null && \builtin test -x /bin/sh [... 492 characters cut]
```

</details>

<details><summary><code>12:59</code> Bash: Test the update of a running old version, then run the full check on the merged code</summary>

```
S=/scratch; ls $S/upgrade.sh && git -C /project rev-parse --short HEAD && $S/upgrade.sh $S/ab-old /project; echo "=== full check"; LOAD=1 $S/check.sh merged /project
```
Result:

```
Command running in background with ID: blvw6d758. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>12:59</code> Bash: Read the new code for holds, idempotency and rate limiting</summary>

```
cd /project/server/src && for f in common/domain-error.ts common/http/*.ts infrastructure/database/database.ts infrastructure/database/database.module.ts infrastructure/redis/*.ts modules/idempotency/*/*.ts modules/rate-limiting/*/*.ts $(find modules/holds -name '*.ts' | sort) $(find modules/events -name '*.repository.ts'); do echo "=== $f"; cat $f; done
```
Result:

```
<persisted-output>
Output too large (43.9KB). Full output saved to: ~/.claude/projects/this-project/main-session/tool-results/bhrzjsjym.txt

Preview (first 2KB):
=== common/domain-error.ts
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
=== common/http/current-user.decorator.ts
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
...
</persisted-output>
```

</details>

<details><summary><code>12:59</code> Bash: Read the new code for waitlist, reads and worker</summary>

```
cd /project/server/src && for f in api.module.ts main.*.ts worker/*.ts infrastructure/queue/*.ts $(find modules/waitlist modules/account modules/health -name '*.ts' | sort) $(find modules/events -name '*.ts' -not -name '*.repository.ts' | sort); do echo "=== $f"; cat $f; done
```
Result:

```
<persisted-output>
Output too large (34.7KB). Full output saved to: ~/.claude/projects/this-project/main-session/tool-results/bipdp2i42.txt

Preview (first 2KB):
=== api.module.ts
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
=== main.api.ts
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApiModule } from './api.module';
import { ErrorFilter } from './common/http/error.filter';
import { readApiConfig } from './config/config';

async function start(): Promise<void> {
  const { instance, port } = readApiConfig();
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(port);
  new Logger('Api').log(`API ready: ${instance}`);
}

void start();
=== main.migrate.ts
...
</persisted-output>
```

</details>

<details><summary><code>12:59</code> Read: ~/.claude/projects/this-project/main-session/tool-results/bhrzjsjym.txt</summary>

Result:

```
[1010 lines of this file were read]
```

</details>

<details><summary><code>12:59</code> Read: ~/.claude/projects/this-project/main-session/tool-results/bipdp2i42.txt</summary>

Result:

```
[795 lines of this file were read]
```

</details>

<details><summary><code>12:59</code> Bash: Compare with the old order of steps and prepare a separate copy for phase 10</summary>

```
cd /project && S=/scratch; git show production:server/src/modules/holds/application/end-hold.ts | sed -n 20,138p; echo "=== old waitlist.ts"; git show production:server/src/modules/waitlist/application/waitlist.ts | sed -n 1,40p; git worktree add -q $S/wt/layers -b refactor-10-layers refactoring && cat $S/wt/layers/server/eslint.config.mjs | tail -12; grep -rn "from '" $S/wt/layers/server/src/modules $S/wt/layers/server/src/infrastructure $S/wt/layers/server/src/common | grep -oE "src/[^:]+:[0-9]+:.*from '(typeorm|express|ioredis|bullmq|@nestjs[^']*|[^']*(worker|modules)/[^']*)'" | grep -vE "@nestjs/common" 
```
Result:

```
  status: 'active' | 'confirmed' | 'expired' | 'cancelled';
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

/** Runs in the caller's transaction. Every check comes before the first write, as in createHold. */
export async function confirmHold(tx: EntityManager, holdId: string, userId: string) {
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
}

export function cancelHold(db: DataSource, holdId: string, userId: string): Promise<Section[]> {
  return db.transaction(async (tx) => {
    await lockSections(tx, holdId);
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
    return release(tx, hold, 'cancelled');
  });
}

/** Does nothing if the hold is not overdue or has already ended, so it is safe to run early or twice. */
export function expireHold(db: DataSource, holdId: string): Promise<Section[]> {
  return db.transaction(async (tx) => {
    await lockSections(tx, holdId);
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.status !== 'active' || !hold.overdue) return [];
    return release(tx, hold, 'expired');
  });
}

/** If the user's hold is overdue but no worker has noticed yet, expire it now. */
export async function expireOverdueHold(db: DataSource, eventId: string, userId: string): Promise<Section[]> {
  const [hold] = await db.query(
    `SELECT id FROM holds
     WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
    [eventId, userId],
  );
  return hold ? expireHold(db, hold.id) : [];
}

/**
 * Locks the sections of a hold that may be released, before any of its seats. A worker locks in the same order.
 * If we locked the seats first, a worker could hold the section and wait for our seat while we wait for
 * the section: a deadlock.
 */
async function lockSections(tx: EntityManager, holdId: string): Promise<void> {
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
async function lockHold(tx: EntityManager, holdId: string): Promise<LockedHold | null> {
[... 78 lines cut ...]
    const [waiting] = await tx.query(
      `SELECT count(*)::int AS people FROM waitlist_entries WHERE event_id = $1 AND section = $2 AND status = 'waiting'`,
      [eventId, section],
    );
    return { entryId: entry.id, section, count, status: 'waiting', position: waiting.people };
  });
}

export async function leaveWaitlist(db: DataSource, entryId: string, userId: string): Promise<void> {
  if (!isUuid(entryId)) throw entryNotFound();
  const [, left] = await db.query(
    `UPDATE waitlist_entries SET status = 'cancelled' WHERE id = $1 AND user_id = $2 AND status = 'waiting'`,
ok
      '@typescript-eslint/restrict-template-expressions': 'off',
    },
  },
  // Rules for single folders.
  {
    files: ['src/**/*.ts', 'tools/**/*.ts'],
    ignores: ['src/config/config.ts'],
    rules: { 'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read settings in src/config/config.ts.' }] },
  },
  // The tests and the load script read answers and rows of any shape.
  { files: ['test/**/*.ts', 'tools/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
src/modules/holds/presentation/holds.controller.ts:2:import type { Response } from 'express'
src/modules/health/presentation/health.controller.ts:3:import type Redis from 'ioredis'
src/modules/idempotency/presentation/idempotency-key.decorator.ts:2:import type { Request } from 'express'
src/modules/rate-limiting/infrastructure/sliding-window.ts:1:import type Redis from 'ioredis'
src/modules/rate-limiting/application/rate-limiter.ts:2:import type Redis from 'ioredis'
src/infrastructure/database/database.module.ts:2:import { DataSource } from 'typeorm'
src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts:1:import type { MigrationInterface, QueryRunner } from 'typeorm'
src/infrastructure/database/migrations/1798243200000-create-schema.ts:1:import type { MigrationInterface, QueryRunner } from 'typeorm'
src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts:1:import type { MigrationInterface, QueryRunner } from 'typeorm'
src/infrastructure/database/database-options.ts:1:import type { DataSourceOptions } from 'typeorm'
src/infrastructure/database/database.ts:2:import { DataSource } from 'typeorm'
src/infrastructure/queue/job-queue.ts:2:import { Queue } from 'bullmq'
src/infrastructure/redis/redis.module.ts:3:import Redis from 'ioredis'
src/common/http/error.filter.ts:2:import type { Response } from 'express'
src/common/http/current-user.decorator.ts:2:import type { Request } from 'express'
```

</details>

<details><summary><code>12:59</code> Bash: Find what the documents say about the structure</summary>

```
cd /scratch/wt/layers && sed -n 60,140p README.md; echo ======; grep -nE '\.ts|rules\.ts|src/|folder|module' SPEC.md DESIGN.md DECISIONS.md
```
Result:

````
Without npm: `docker compose run --rm --build load`. It creates its own event, so it can run again and again. This is a run on my computer:

```
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                414
Double bookings (from the database)           0
Failed requests, out of 2227                773
  SEAT_UNAVAILABLE                          773
95th percentile response time            476 ms
Total run time                            0.7 s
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
| All numbers from the rules, such as 10 minutes and 6 seats | `config/rules.ts` |
| R1, R2, R3: holding seats | `modules/holds/application/create-hold.use-case.ts`, `modules/holds/infrastructure/hold.repository.ts` |
| R4, R5, R6: confirm, cancel, expire | `confirm-hold`, `cancel-hold` and `expire-hold.use-case.ts` in `modules/holds/application/`, `modules/holds/domain/hold.ts` |
| R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.use-case.ts`, `modules/waitlist/domain/pick-seats.ts` |
| R8: rate limit | `modules/rate-limiting/` |
| R9: idempotency | `modules/idempotency/` |
| R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |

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

I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 16 mistakes. The most useful ones:

- **It checked before locking.** The first draft of the spec looked for the user's active hold and only then locked the seats. Two requests from one user could then give the wrong error. Found by reviewing the draft, then confirmed with two database sessions.
======
SPEC.md:63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
Shell cwd was reset to /project
````

</details>

**AI, 13:00:**

The locks, checks and writes come in exactly the same order as before. Now the layer rules: ESLint will refuse an import that goes the wrong way, and SQL outside the repositories.

<details><summary><code>13:00</code> Bash: Add the layer rules and lint the code with them</summary>

```
cd /scratch/wt/layers && python3 - <<'EOF'
p='server/eslint.config.mjs'; s=open(p).read()
a="/** Rules that find mistakes, for example a promise that nobody waits for. Nothing here is about formatting. */\n"
assert s.count(a)==1
s=s.replace(a,'''/** Which other modules a module may use. There are no cycles, so each one can be understood without the ones above it. */
const MODULES = {
  events: [],
  idempotency: [],
  'rate-limiting': [],
  account: [],
  health: [],
  holds: ['events', 'idempotency', 'rate-limiting'],
  waitlist: ['holds', 'events', 'rate-limiting'],
};

const TYPEORM = { regex: '^typeorm$', message: 'Only infrastructure/database knows TypeORM. Use Database or Tx.' };
const HTTP = { regex: '^express$|/http/', message: 'Only presentation knows HTTP. Throw a DomainError instead.' };
const layers = (names, message) => ({ regex: `/(${names})/`, message });

/** What each layer inside a module must not import. */
const LAYERS = {
  domain: [
    { regex: '^(@nestjs/|ioredis$|bullmq$)', message: 'The domain is plain TypeScript.' },
    layers('infrastructure|application|presentation', 'The domain does not know the other layers.'),
    HTTP,
  ],
  application: [layers('presentation', 'The controller calls the use case, not the other way round.'), HTTP],
  infrastructure: [layers('application|presentation', 'A repository only runs SQL. It is called by the layers above.'), HTTP],
  presentation: [],
};

const noImports = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns: [TYPEORM, ...patterns] }] });

const moduleRules = Object.entries(MODULES).flatMap(([name, allowed]) => {
  const others = Object.keys(MODULES).filter((other) => other !== name && !allowed.includes(other));
  const boundary = [
    { regex: `/(${others.join('|')})/`, message: `The ${name} module must not depend on this one (see MODULES in eslint.config.mjs).` },
    layers('worker', 'The worker uses the modules, not the other way round.'),
  ];
  return [
    { files: [`src/modules/${name}/**/*.ts`], rules: noImports(...boundary) },
    ...Object.entries(LAYERS).map(([layer, forbidden]) => ({
      files: [`src/modules/${name}/${layer}/**/*.ts`],
      rules: noImports(...boundary, ...forbidden),
    })),
  ];
});

'''+a)
b="  // The tests and the load script read answers and rows of any shape.\n"
assert s.count(b)==1
s=s.replace(b,'''  // The layers. If one of these rules is in the way, the code is probably in the wrong file.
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
'''+b)
open(p,'w').write(s)
EOF
ls ../tools/server/node_modules >/dev/null 2>&1 && cp -r ../core/server/node_modules server/ 2>/dev/null || (cd server && npm ci --silent); cd server && npx eslint --version && npx tsc --noEmit && npx eslint --max-warnings 0 . && echo "lint clean"
```
Result:

```
npm notice run npx
npm notice run 'eslint' --version
v10.17.0
npm notice run npx
npm notice run 'tsc' --noEmit
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
lint clean
Shell cwd was reset to /project
```

</details>

**AI, 13:00:**

The code already follows the rules. Clean output alone doesn't prove that the rules work, so I'm breaking each one on purpose.

<details><summary><code>13:00</code> Bash: Break each layer rule in memory and see whether the linter notices; read the check's output so far</summary>

```
cd /scratch/wt/layers/server && cat > /scratch/break.mjs <<'EOF'
// Adds one forbidden line to a real file (only in memory) and says whether ESLint reports it. The last three are allowed.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { ESLint } = createRequire(process.cwd() + '/package.json')('eslint');
const eslint = new ESLint(); const M = 'src/modules/';
const cases = [
  [M + 'holds/domain/hold.ts', "import { Injectable } from '@nestjs/common';", true],
  [M + 'holds/domain/hold.ts', "import type { DataSource } from 'typeorm';", true],
  [M + 'holds/domain/hold.ts', "import type { Response } from 'express';", true],
  [M + 'holds/domain/hold.ts', "import type { Tx } from '../../../infrastructure/database/database';", true],
  [M + 'holds/application/confirm-hold.use-case.ts', "import { jsonAnswer } from '../../../common/http/error-answer';", true],
  [M + 'holds/application/confirm-hold.use-case.ts', "import type { EntityManager } from 'typeorm';", true],
  [M + 'holds/application/confirm-hold.use-case.ts', "export const x = (db: { query(sql: string): void }) => db.query('SELECT 1');", true],
  [M + 'holds/application/confirm-hold.use-case.ts', "import { ServeWaitlistUseCase } from '../../waitlist/application/serve-waitlist.use-case';", true],
  [M + 'holds/infrastructure/hold.repository.ts', "import { ReleaseHold } from '../application/release-hold';", true],
  [M + 'holds/infrastructure/hold.repository.ts', "export const x = (db: { transaction(f: () => void): void }) => db.transaction(() => {});", true],
  [M + 'holds/presentation/holds.controller.ts', "export const x = (db: { query(sql: string): void }) => db.query('SELECT 1');", true],
  [M + 'events/infrastructure/seat.repository.ts', "import type { LockedHold } from '../../holds/domain/hold';", true],
  [M + 'holds/holds.module.ts', "import { WaitlistModule } from '../waitlist/waitlist.module';", true],
  [M + 'waitlist/application/serve-waitlist.use-case.ts', "import { Sweep } from '../../../worker/sweep';", true],
  ['src/worker/sweep.ts', "import { jsonAnswer } from '../common/http/error-answer';", true],
  ['src/infrastructure/queue/job-queue.ts', "import type { Section } from '../../modules/events/domain/section';", true],
  [M + 'waitlist/domain/pick-seats.ts', "import type { Section } from '../../events/domain/section';", false],
  [M + 'holds/application/confirm-hold.use-case.ts', "import type { Section } from '../../events/domain/section';", false],
  [M + 'health/presentation/health.controller.ts', "export const x = (db: { query(sql: string): void }) => db.query('SELECT 1');", false],
];
let wrong = 0;
for (const [file, line, forbidden] of cases) {
  const [{ messages }] = await eslint.lintText(readFileSync(file, 'utf8') + '\n' + line + '\n', { filePath: file });
  const found = messages.filter((m) => m.ruleId?.startsWith('no-restricted')).map((m) => m.message.replace(/^'.*?' import is restricted from being used by a pattern\. /, ''));
  if (found.length > 0 !== forbidden) wrong++;
  console.log(found.length > 0 === forbidden ? 'ok   ' : 'WRONG', file.replace(M, ''), '|', line.slice(0, 60), '|', found[0] ?? 'allowed');
}
console.log(wrong, 'wrong of', cases.length);
EOF
node /scratch/break.mjs; echo; cat /scratch/tasks
```
Result:

```
ok    holds/domain/hold.ts | import { Injectable } from '@nestjs/common'; | The domain is plain TypeScript.
ok    holds/domain/hold.ts | import type { DataSource } from 'typeorm'; | Only infrastructure/database knows TypeORM. Use Database or Tx.
ok    holds/domain/hold.ts | import type { Response } from 'express'; | Only presentation knows HTTP. Throw a DomainError instead.
ok    holds/domain/hold.ts | import type { Tx } from '../../../infrastructure/database/da | The domain does not know the other layers.
ok    holds/application/confirm-hold.use-case.ts | import { jsonAnswer } from '../../../common/http/error-answe | Only presentation knows HTTP. Throw a DomainError instead.
ok    holds/application/confirm-hold.use-case.ts | import type { EntityManager } from 'typeorm'; | Only infrastructure/database knows TypeORM. Use Database or Tx.
ok    holds/application/confirm-hold.use-case.ts | export const x = (db: { query(sql: string): void }) => db.qu | SQL belongs in a repository.
ok    holds/application/confirm-hold.use-case.ts | import { ServeWaitlistUseCase } from '../../waitlist/applica | The holds module must not depend on this one (see MODULES in eslint.config.mjs).
ok    holds/infrastructure/hold.repository.ts | import { ReleaseHold } from '../application/release-hold'; | A repository only runs SQL. It is called by the layers above.
ok    holds/infrastructure/hold.repository.ts | export const x = (db: { transaction(f: () => void): void })  | The use case opens the transaction and passes it in.
ok    holds/presentation/holds.controller.ts | export const x = (db: { query(sql: string): void }) => db.qu | SQL belongs in a repository.
ok    events/infrastructure/seat.repository.ts | import type { LockedHold } from '../../holds/domain/hold'; | The events module must not depend on this one (see MODULES in eslint.config.mjs).
ok    holds/holds.module.ts | import { WaitlistModule } from '../waitlist/waitlist.module' | The holds module must not depend on this one (see MODULES in eslint.config.mjs).
ok    waitlist/application/serve-waitlist.use-case.ts | import { Sweep } from '../../../worker/sweep'; | The worker uses the modules, not the other way round.
ok    src/worker/sweep.ts | import { jsonAnswer } from '../common/http/error-answer'; | Only presentation knows HTTP. Throw a DomainError instead.
ok    src/infrastructure/queue/job-queue.ts | import type { Section } from '../../modules/events/domain/se | This is used by every module, so it must not know any of them.
ok    waitlist/domain/pick-seats.ts | import type { Section } from '../../events/domain/section'; | allowed
ok    holds/application/confirm-hold.use-case.ts | import type { Section } from '../../events/domain/section'; | allowed
ok    health/presentation/health.controller.ts | export const x = (db: { query(sql: string): void }) => db.qu | allowed
0 wrong of 19

/scratch/upgrade.sh  1.6K
491142c
old version started: exit 0
/events/summer-concert/holds 201 {"holdId":"d9498aee-7c95-4e46-ad29-e9d7e73e01d6","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"2026-12-26T13:10:06.241Z"}
/events/summer-concert/holds 409 {"error":{"code":"SEAT_UNAVAILABLE","message":"Seat B-4-7 is not free","unavailable":["B-4-7"]}}
/events/summer-concert/holds 400 {"error":{"code":"INVALID_REQUEST","message":"Choose at least one seat"}}
/holds/not-an-id/confirm 404 {"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}
/holds/d9498aee-7c95-4e46-ad29 200 {"bookingId":"18d93134-81e2-4e61-b545-e91ee9fa5a1a","seatIds":["B-4-7","B-4-8"]}
updated to the new version: exit 0
Database ready (0 new migrations)
5 of 5 saved answers are the same in every byte
job of the old version is still there: true expire-hold
the new worker finished it: true
=== full check
Shell cwd was reset to /project
```

</details>

<details><summary><code>13:00</code> Bash: Document the structure, commit phase 10 and create working copies for the fixes</summary>

```
cd /scratch/wt/layers && python3 - <<'EOF'
def sub(p,a,b):
    s=open(p).read(); assert s.count(a)==1,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b))
sub('README.md',"**Live updates:** the page asks","""**How the server code is organised:** each feature has its own folder in `server/src/modules/`, with up to four layers:

- `presentation/`: controllers. They only translate HTTP.
- `application/`: use cases. Each one opens one transaction and decides the order of the steps.
- `domain/`: rules and types in plain TypeScript, without a database or HTTP.
- `infrastructure/`: repositories with the SQL. They get the transaction and never open one. A name like `lockSeatsForUpdate` says that it locks.

A module only has the layers it needs. The workers are in `server/src/worker/`, above the modules. ESLint checks which layer and which module may use which (`server/eslint.config.mjs`), and a mistake stops `npm test`.

**Live updates:** the page asks""")
sub('SPEC.md','live in one file, `rules.ts`,','live in one file, `server/src/config/rules.ts`,')
EOF
git add -A && git status --short && git commit -q -m "Enforce the layers and document the structure

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1; for w in fixes-a fixes-b fixes-c; do :; done; S=/scratch; git worktree add -q $S/wt/requests -b fix-1-timeouts refactor-10-layers && git worktree add -q $S/wt/background -b fix-7-old-keys refactor-10-layers && git worktree add -q $S/wt/reads -b fix-10-seat-map refactor-10-layers; git worktree list | sed 's|/scratch/||'; git -C ../tools log --oneline -2 | cat; git -C ../web log --oneline -2 | cat
```
Result:

```
M  README.md
M  SPEC.md
M  server/eslint.config.mjs
04e0c34 Enforce the layers and document the structure
/project               491142c [refactoring]
wt/background  04e0c34 [fix-7-old-keys]
wt/core        35c0e1f [refactor-8-worker]
wt/layers      04e0c34 [refactor-10-layers]
wt/reads       04e0c34 [fix-10-seat-map]
wt/requests    04e0c34 [fix-1-timeouts]
wt/tools       7f016c9 [fix-12-database-user]
wt/web         a751e8e [fix-5-nginx]
7f016c9 Give the API and the workers a database user that can't change tables
a751e8e Merge refactoring phase 9: web page split into features
a751e8e Merge refactoring phase 9: web page split into features
ae529b0 Add ESLint to the web test image
Shell cwd was reset to /project
```

</details>

<details><summary><code>13:00</code> Report of an agent</summary>

```
Task: the "Database user" part of fix 12. It's finished in one commit, `7f016c9` on `fix-12-database-user`, made from `refactoring`. Nothing is pushed or merged.

**What changed**
- **New user:** the API and the workers now connect as `seats_app`. It can read and write rows, but it isn't a superuser, can't change tables and has no rights on `migrations`.
- **Migration:** `1798502400000-create-app-user.ts` creates the user without a password. It also covers tables that later migrations add.
- **Password:** the `migrate` container sets it from a new optional setting, `APP_DATABASE_PASSWORD`. If that isn't set, the password stays as it is.
- **Owner:** migrations and tests still use `seats`. The load script uses `seats_app`, because that needed no change.
- **Documents:** two lines in `SPEC.md` section 2. Nothing in `README.md` or `DESIGN.md` became wrong.

**Checks**
- **Failing first:** 12 of the 13 new tests failed. The API's user was the superuser `seats`, and `DROP TABLE bookings` worked. The 13th, about later tables, can't fail for a superuser, so I tested it with a mutant.
- **Full check with `LOAD=1`:** exit 0, 212 server tests and 21 page tests passed. The load runs booked 413 and 372 seats, 0 double, p95 482 and 460 ms. After that run I only reworded one comment; types and lint pass.
- **Mutants:** I removed four parts of the migration, one at a time, and the new tests noticed each one.

**Update of an old volume** (from `a751e8e`)
- `docker compose up` applied 1 new migration, and 5 of 5 saved answers were the same in every byte. A new worker finished a job from the old version.
- All four programs changed from `seats` (superuser) to `seats_app`.
- A second `migrate` applied nothing, a wrong password was refused, and a changed password worked.
- The old version also runs on the new database.
- Undoing the migration removed the role and kept the holds, and going up again worked. If another database on the server still uses the role, only the rights in this one are removed.

**Good to know**
- **Later tables:** they need `GENERATED … AS IDENTITY` ids, as now. With `serial`, inserts by `seats_app` would be refused. The rights also only cover tables created by the same owner.
- **Test API:** `own-api.ts` still starts its API as `seats`, because you said tests keep the owner.
- **Production:** the owner needs the right to create roles, or an admin creates `seats_app` first. I didn't test an owner who isn't a superuser.
- **Merging:** the web agent has uncommitted changes in `docker-compose.yml` and `SPEC.md`, so I couldn't try that merge. If the core agent adds a migration, it should use a number other than `1798502400000`.

**Text for `DECISIONS.md`**

&gt; **The API's database user**
&gt; - **Decision:** The API and the workers connect as `seats_app`, which can read and write rows but can't change tables. Migrations and tests use the owner, `seats`. A migration creates `seats_app`, and the `migrate` container sets its password from `APP_DATABASE_PASSWORD`.
&gt; - **Options:** (a) one superuser for everything, as before, (b) a script that runs when Postgres starts for the first time, (c) a migration with the password in it, (d) a migration without a password.
&gt; - **Reason:** With (a), a bug or an attack through the API could drop tables or the indexes that prevent double booking. (b) never runs on an existing volume. (c) would give production a password that everyone can read.
&gt; - **Trade-off:** One more setting, and two passwords instead of one. `seats_app` can still change or delete every row. The passwords in `docker-compose.yml` are only for the local setup, where Postgres publishes no port. Production takes both from a secret store.
```

</details>

**AI, 13:00:**

Phase 10 is committed. Its rules only affect the linter, so the fix agents can start from it now while the check finishes. The core agent continues with the request path, which it knows best.

<details><summary><code>13:00</code> SendMessage: Phases 5-8 merged, do fixes 1 to 4</summary>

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
```
Result:

```
{"success":true,"message":"Resuming agent ae3aba3","resumedAgentId":"agent-core","pin":{"id":"agent-core","name":"agent-core","ref":"5bce86"}}
```

</details>

<details><summary><code>13:01</code> Agent: Fixes 7, 8, 9 and NUL byte</summary>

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
Result:

```
Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)
agentId: agent-background (internal ID - do not mention to user. Use SendMessage with to: 'agent-background', summary: '<5-10 word recap>' to continue this agent.)
The agent is working in the background. You will be notified automatically when it completes. You know nothing about its results until that notification arrives — do not report, assume, or predict them; continue other work or respond to the user in the meantime.
Do not duplicate this agent's work — avoid working with the same files or topics it is using.
output_file: /scratch/tasks
Do NOT Read or tail this file via the shell tool — it is the full subagent JSONL transcript and reading it will overflow your context. If the user asks for progress, say the agent is still running; you'll get a completion notification.
```

</details>

<details><summary><code>13:01</code> Agent: Fixes 10 and 11: reads</summary>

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
Result:

```
Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)
agentId: agent-reads (internal ID - do not mention to user. Use SendMessage with to: 'agent-reads', summary: '<5-10 word recap>' to continue this agent.)
The agent is working in the background. You will be notified automatically when it completes. You know nothing about its results until that notification arrives — do not report, assume, or predict them; continue other work or respond to the user in the meantime.
Do not duplicate this agent's work — avoid working with the same files or topics it is using.
output_file: /scratch/tasks
Do NOT Read or tail this file via the shell tool — it is the full subagent JSONL transcript and reading it will overflow your context. If the user asks for progress, say the agent is still running; you'll get a completion notification.
```

</details>

<details><summary><code>13:01</code> Bash: Read the check result and review the database user change</summary>

```
tail -9 /scratch/tasks; cd /project && rtk proxy git diff a751e8e..fix-12-database-user | cat
```
Result:

```
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        21.042 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 423;Double bookings (from the database) 0;95th percentile response time 466 ms;
Seats booked 384;Double bookings (from the database) 0;95th percentile response time 412 ms;
exit 0

[exited with code 0]
diff --git a/SPEC.md b/SPEC.md
index 69ddd0b..0df3845 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -62,6 +62,8 @@ stateDiagram-v2
 - `needs_check` means "seats were released here and the waitlist has not been fully served yet".
 - The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
 - TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
+- **Two database users.** Migrations run as `seats`, the owner of the tables. The API and the workers connect as `seats_app`, which can read and write rows but can't create, change or drop a table, and can't touch the `migrations` table.
+- A migration creates `seats_app` without a password. The `migrate` container then sets the one from `APP_DATABASE_PASSWORD`. The passwords in `docker-compose.yml` are only for this local setup, where Postgres publishes no port. In production, both come from a secret store.
 
 ## 3. Transactions
 
diff --git a/docker-compose.yml b/docker-compose.yml
index bf57230..da4d563 100644
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -9,7 +9,7 @@ x-server: &server
   restart: on-failure
 
 x-server-env: &server-env
-  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
+  DATABASE_URL: postgres://seats_app:seats_app@postgres:5432/seats # can't change tables
   REDIS_URL: redis://redis:6379
 
 services:
@@ -38,12 +38,13 @@ services:
       timeout: 3s
       retries: 60
 
-  # Creates the tables and the seed event, then exits.
+  # Creates the tables, the database user seats_app and the seed event, then exits.
   migrate:
     <<: *server
     command: ["node", "dist/main.migrate.js"]
     environment:
-      <<: *server-env
+      DATABASE_URL: &owner-url postgres://seats:seats@postgres:5432/seats
+      APP_DATABASE_PASSWORD: seats_app
     depends_on:
       postgres: { condition: service_healthy }
 
@@ -122,6 +123,7 @@ services:
     init: true
     environment:
       <<: *server-env
+      DATABASE_URL: *owner-url
     depends_on:
       proxy: { condition: service_healthy }
       worker-1: { condition: service_started }
diff --git a/server/src/config/config.ts b/server/src/config/config.ts
index 4410585..e530205 100644
--- a/server/src/config/config.ts
+++ b/server/src/config/config.ts
@@ -19,11 +19,15 @@ export function readApiConfig(env: Env = process.env) {
 }
 
 export function readMigrateConfig(env: Env = process.env) {
-  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']) };
+  return {
+    databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), // the owner of the tables
[... 192 lines cut ...]
+  });
+
+  test('can read and write rows in a table that a later migration adds', async () => {
+    await asApi(
+      `INSERT INTO later (name) VALUES ('a'); UPDATE later SET name = 'b'; SELECT * FROM later FOR UPDATE; DELETE FROM later`,
+      'CREATE TABLE later (id bigint GENERATED ALWAYS AS IDENTITY, name text)',
+    );
+  });
+
+  test('its migration can be undone and repeated, without taking the user away from another database', async () => {
+    const name = `seats_copy_${Date.now()}`;
+    await db.query(`CREATE DATABASE ${name}`);
+    const url = new URL(process.env.DATABASE_URL!);
+    url.pathname = name;
+    const copy = await new DataSource(databaseOptions('test', url.href)).initialize();
+    const migration = new CreateAppUser1798502400000();
+    const runner = copy.createQueryRunner();
+    const rights = async (from: { query(sql: string): Promise<any> }) => {
+      const answer = await from.query(
+        `SELECT has_table_privilege('seats_app', 'seats', 'UPDATE') AS rows,
+                (SELECT count(*)::int FROM pg_default_acl) AS "laterTables"`,
+      );
+      return (answer.rows ?? answer)[0];
+    };
+    try {
+      await copy.runMigrations(); // the user exists already, from the real database
+      expect(await rights(copy)).toEqual({ rows: true, laterTables: 1 });
+      await migration.down(runner);
+      expect(await rights(copy)).toEqual({ rows: false, laterTables: 0 });
+      expect(await rights(db)).toEqual({ rows: true, laterTables: 1 });
+      await migration.up(runner);
+      await migration.up(runner);
+      expect(await rights(copy)).toEqual({ rows: true, laterTables: 1 });
+    } finally {
+      await runner.release();
+      await copy.destroy();
+      await db.query(`DROP DATABASE ${name}`);
+    }
+  });
+});
```

</details>

<details><summary><code>13:01</code> Bash: Merge phase 10 and the database user into the local collecting branch</summary>

```
T='Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>' && git merge -q --no-ff refactor-10-layers -m "Merge refactoring phase 10: layer rules and structure in the documents

$T" && git merge -q --no-ff fix-12-database-user -m "Merge fix 12, part 1: a database user that can't change tables

$T"; git status --short; rtk proxy git log --oneline --first-parent -3; grep -n '"pg"' server/package.json; grep -nE '^#|^- \*\*|^\*\*|^\| ?D' DECISIONS.md | cut -c1-120 | tail -40
```
Result:

```
Auto-merging SPEC.md
?? TASK.md1f5afe9 Merge fix 12, part 1: a database user that can't change tables
2b62124 Merge refactoring phase 10: layer rules and structure in the documents
491142c Merge refactoring phases 5 to 8: server core in layers
1 matches in 1 files:

17:0:"8.23.1",
96:- **Source:** Mine.
98:## 9. Redis is down (R8)
100:- **Question:** The rate limit lives in Redis. Without it, do we refuse holds or allow them without a limit?
101:- **Decision:** Allow holds without the limit and log an error. This goes in the README as a known limit.
102:- **Reason:** Postgres still prevents double booking, and stopping all sales is worse than losing the limit for a wh
103:- **Rejected:**
106:- **Follows from this:** The Redis call needs a short timeout, so that a slow Redis can't block holds.
107:- **Source:** Mine.
109:## 10. Arabic names in the X-User-Id header
111:- **Question:** Browsers refuse to send Arabic text in a header. Percent-encoding works, but turns an 11-character n
112:- **Decision:** Encode the name in the browser, decode it in the API, and apply the 50-character limit to the decode
113:- **Reason:** Browsers refuse Arabic letters in headers, so the name must be encoded. The limit applies to the decod
114:- **Rejected:**
118:- **Source:** Mine.
120:## 11. How many offers can one release create? (R7)
122:- **Question:** R7 gives an offer to "the first waiting entry whose count fits". What happens to seats left over aft
123:- **Decision:** Keep going until nobody fits, using all the free seats in the section.
124:- **Reason:** Otherwise a seat goes on sale while someone who fits is still waiting. R7 also says "fits the free sea
125:- **Rejected:**
128:- **Source:** AI suggested, I accepted.
130:## 12. What happens after an offer expires? (R7)
132:- **Question:** An entry gets at most one offer. What happens to the person and the seats when that offer expires?
133:- **Decision:** The person rejoins at the back, and the next person who fits gets the seats. The entry's status stay
134:- **Reason:** The task lists only three entry statuses.
135:- **Rejected:**
138:- **Follows from this:** `/me` must keep showing the entry after its offer expires. Otherwise the page couldn't tell
139:- **Source:** Mine.
141:## 13. Order of checks for a hold with a key (R8 with R9)
143:- **Question:** Which comes first, the idempotency key or the rate limit?
144:- **Decision:** Claim the key inside the transaction, then check the rate limit. On a 429, roll back so the key is n
145:- **Reason:** Rolling back is what keeps a 429 from being saved. The timeout must be short because the database conn
146:- **Rejected:**
149:- **Source:** Mine.
151:## 14. Database library
153:- **Question:** Which ORM or query builder?
154:- **Decision:** TypeORM, with automatic table changes turned off.
155:- **Reason:** No specific reason.
156:- **Rejected:** Kysely, which the AI proposed.
157:- **Source:** Mine.
159:## Smaller choices
```

</details>

<details><summary><code>13:01</code> Bash: Run the full check on the merged code</summary>

```
LOAD=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: bpwqbc0gt. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>13:01</code> Bash: Record the decision and update the plan's progress</summary>

```
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read(); a='## Smaller choices'
assert s.count(a)==1
s=s.replace(a,'''## 15. The API's database user

- **Question:** The API and the workers connected as the owner of the tables, a superuser. Should they have fewer rights?
- **Decision:** Yes. They connect as `seats_app`, which can read and write rows but can't change tables. Migrations and tests keep the owner, `seats`. A migration creates `seats_app`, and the `migrate` container sets its password from `APP_DATABASE_PASSWORD`.
- **Reason:** With a superuser, a bug or an attack through the API could drop the indexes that prevent double booking.
- **Rejected:**
  - A script that runs when Postgres starts for the first time. It never runs on an existing volume.
  - A migration with the password in it. Production would get a password that everyone can read.
- **Trade-off:** Two passwords instead of one, and `seats_app` can still change or delete every row. The passwords in `docker-compose.yml` are only for the local setup. Production takes both from a secret store.
- **Source:** AI suggested, I accepted.

'''+a)
open(p,'w').write(s)
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("- [ ] Running now: phases 5 to 8 (server core), fix 5 (nginx in front of the page), the database user from fix 12\n","""- [x] Phases 5 to 8 (server core): merged into `refactoring` as one merge, because they build on each other. No test file changed. 197 server tests and 21 page tests pass, 0 double bookings. An update of a running old version kept 5 of 5 saved answers and the waiting job. With each protection behind T1 to T5 removed on purpose, the matching test fails.
- [x] Phase 10: merged into `refactoring`. ESLint checks the layers and which module may use which. I broke the rules in 16 ways, and all were noticed.
- [x] Fix 12, database user: merged into `refactoring`. The API and the workers can't change tables any more.
- [ ] Running now, one agent each: fix 5 (nginx); fixes 1 to 4 (request path); fixes 7, 9, the NUL byte and 8 (background work); fixes 10 and 11 (seat map, rule numbers)
""")
i=s.index("- [ ] Then: phase 10, and the other fixes"); j=s.index("\n",i)
s=s[:i]+"- [ ] Then: fix 6 (names per address, needs fix 5), the protections removed once more on the final code, speed with no agent running, and the last documents"+s[j:]
open(p,'w').write(s)
EOF
git add DECISIONS.md && git commit -q -m "Record the decision about the API's database user

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git log --oneline -1; git status --short
```
Result:

```
34960ae Record the decision about the API's database user
?? TASK.md
```

</details>

**AI, 13:01:**

The whole restructure, phases 2 to 10, is now merged into the local `refactoring` branch. The check with phase 10 and the first fix included is still running. The state before those two passed everything:

| Check | Result |
|---|---|
| Tests | 197 server tests and 21 page tests pass; phases 5 to 8 changed no test file |
| Load runs | 0 double bookings |
| Update of a running old version | 5 of 5 saved answers are the same in every byte, and a waiting job still ran |
| Protections behind T1 to T5, each removed on purpose | the matching test failed every time |

**New in this round**
- **Server core (phases 5 to 8):** each use case has its own file and opens the transaction. Repositories only hold SQL, with names like `lockSeatsForUpdate`. I read all of it, and in the holds and waitlist code I compared with the old version, the locks, checks and writes are still in the same order.
- **Layer rules (phase 10):** ESLint now refuses an import in the wrong direction and SQL outside a repository. I broke these rules in 16 ways, and it noticed all of them.
- **Database user (part of fix 12):** the API and the workers can't change tables any more. Before, a bug in the API could have dropped the index that prevents double booking.

**Running now**

| Agent | Fixes |
|---|---|
| Request path | 1 to 4: timeouts, 429 without a transaction, limit without Redis, limits for joining and confirming |
| Background work | 7, 8, 9 and the NUL byte: old keys, the sweep, long waitlists |
| Reads | 10 and 11: shared seat map, rule numbers from the API |
| Web | 5: nginx in front of the page |

`★ Insight ─────────────────────────────────────`
- For the interview, `create-hold.use-case.ts` is the best file to start with. Its `holdSeats` method shows the whole idea in three steps: lock, check, write.
- `HOLD_MINUTES` is now in `server/src/config/rules.ts`. After fix 11, the page takes that number from the API too.
`─────────────────────────────────────────────────`

After these come fix 6, a last round of removing the protections on the final code, and a speed measurement with no agent running. `production` is still at phase 1, nothing was pushed, and you don't need to do anything now.

<details><summary><code>13:02</code> Bash: Read the check result and see where the agents are</summary>

```
cat /scratch/tasks; S=/scratch; for w in web requests background reads; do echo "== $w: $(git -C $S/wt/$w branch --show-current) | $(git -C $S/wt/$w log -1 --format='%h %s') | $(git -C $S/wt/$w status --short | wc -l) files open"; done
```
Result:

```
T2: the confirm won 25 runs, the expiry won 25
Test Suites: 22 passed, 22 total
Tests:       212 passed, 212 total
Time:        23.95 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 419;Double bookings (from the database) 0;95th percentile response time 515 ms;
Seats booked 380;Double bookings (from the database) 0;95th percentile response time 488 ms;
exit 0

[exited with code 0]
== web: fix-5-nginx | a751e8e Merge refactoring phase 9: web page split into features | 8 files open
== requests: fix-1-timeouts | 04e0c34 Enforce the layers and document the structure | 0 files open
== background: fix-7-old-keys | 04e0c34 Enforce the layers and document the structure | 2 files open
== reads: fix-10-seat-map | 04e0c34 Enforce the layers and document the structure | 0 files open
```

</details>

**AI, 13:02:**

The check I was waiting for has passed: with the layer rules and the new database user included, all 212 server tests and 21 page tests pass, and both load runs had 0 double bookings.

So the restructure (phases 2 to 10) and the first fix are complete on the local `refactoring` branch. The four agents for the other fixes are still working, and none of them has committed a fix yet. I'll review and merge each one when it's done.

<details><summary><code>13:06</code> Message from an agent</summary>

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

</details>

**AI, 13:06:**

Fix 1 is ready. I'll review it, because fix 8 builds on it.

<details><summary><code>13:06</code> Bash: Review the timeout change</summary>

```
rtk proxy git diff 04e0c34..f5c284e | cat
```
Result:

```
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
 import type { Response } from 'express';
+import { isDatabaseBusy } from '../../infrastructure/database/is-database-busy';
 import { DomainError } from '../domain-error';
 import { errorBody, refusalAnswer, type ErrorAnswer } from './error-answer';
 
@@ -13,6 +14,8 @@ export class ErrorFilter implements ExceptionFilter {
   }
 }
 
+const RETRY_AFTER_SECONDS = 2;
+
 function toAnswer(error: unknown): ErrorAnswer {
   if (error instanceof DomainError) return refusalAnswer(error);
   const answer = (status: number, code: string, message: string) => ({ status, headers: {}, body: errorBody(code, message) });
@@ -21,5 +24,10 @@ function toAnswer(error: unknown): ErrorAnswer {
       ? answer(404, 'NOT_FOUND', 'This address does not exist')
       : answer(error.getStatus(), 'INVALID_REQUEST', error.message);
   }
+  // Not a DomainError, so it can never be saved under an Idempotency-Key.
+  if (isDatabaseBusy(error)) {
+    const busy = answer(503, 'SERVER_BUSY', 'The server is busy. Please try again');
+    return { ...busy, headers: { 'Retry-After': String(RETRY_AFTER_SECONDS) } };
+  }
   return answer(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again');
 }
diff --git a/server/src/infrastructure/database/database-options.ts b/server/src/infrastructure/database/database-options.ts
index ff33f0f..50716c2 100644
--- a/server/src/infrastructure/database/database-options.ts
[... 180 lines cut ...]
diff --git a/web/shared/problems.ts b/web/shared/problems.ts
index 6387e74..c1f499b 100644
--- a/web/shared/problems.ts
+++ b/web/shared/problems.ts
@@ -4,6 +4,7 @@ import { LOCALES, type Language } from './time.ts';
 export interface Problem {
   code: string;
   unavailable?: string[];
+  /** Only after a 429: how long until the user may try again. */
   waitSeconds?: number;
 }
 
@@ -30,6 +31,7 @@ const problems: Record<Language, Record<string, string | ((problem: Problem) =>
     EVENT_NOT_FOUND: 'This event does not exist.',
     ENTRY_NOT_FOUND: 'This place on the waitlist does not exist.',
     ENTRY_NOT_WAITING: 'You already got an offer for this place on the waitlist.',
+    SERVER_BUSY: 'The server is very busy right now. Nothing was changed. Please try again in a moment.',
     INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
     NO_ANSWER: 'No answer from the server. Check your connection and try again.',
   },
@@ -46,6 +48,7 @@ const problems: Record<Language, Record<string, string | ((problem: Problem) =>
     EVENT_NOT_FOUND: 'هذه الفعالية غير موجودة.',
     ENTRY_NOT_FOUND: 'هذا الدور في قائمة الانتظار غير موجود.',
     ENTRY_NOT_WAITING: 'حصلت بالفعل على عرض مقابل هذا الدور في قائمة الانتظار.',
+    SERVER_BUSY: 'الخادم مشغول جدًا الآن. لم يتغير شيء. حاول مرة أخرى بعد قليل.',
     INTERNAL_ERROR: 'حدث خطأ من جهتنا. حاول مرة أخرى.',
     NO_ANSWER: 'لا يوجد رد من الخادم. تحقق من اتصالك ثم حاول مرة أخرى.',
   },
diff --git a/web/test/texts.test.ts b/web/test/texts.test.ts
index fe9f82e..22f6c36 100644
--- a/web/test/texts.test.ts
+++ b/web/test/texts.test.ts
@@ -20,6 +20,7 @@ const CODES = [
   'EVENT_NOT_FOUND',
   'ENTRY_NOT_FOUND',
   'ENTRY_NOT_WAITING',
+  'SERVER_BUSY',
   'INTERNAL_ERROR',
   'NO_ANSWER',
 ];
```

</details>

<details><summary><code>13:06</code> SendMessage: Fix 1 is final, build fix 8 on it</summary>

```
Fix 1 (timeouts) is final and reviewed: f5c284e on fix-1-timeouts. Merge it into your stack before you start fix 8.
- SERVICE_LIMITS in infrastructure/database/database-options.ts: 5 s for a connection, 3 s for a lock, 5 s for a statement. The workers have them too. A timeout stays the original database error in the code.
- test/timeouts.test.ts already has a worker test that allows up to 10 s with both workers stuck on one section lock. Your 3 s test for fix 8 is stricter and still needed. Don't change the existing one.
- SPEC.md section 4 already says that a lock timeout counts as a failure. Change it only for what fix 8 adds.
- Your migration needs a later timestamp than 1798502400000 (the database user, merged into `refactoring`).
Keep every pool connection count in mind: with 5 sweeps and 5 jobs, waiting for a connection can now fail after 5 s instead of waiting for ever.
```
Result:

```
{"success":true,"message":"Message queued for delivery to agent-background at its next tool round. Moved 1 running tool call to the background without stopping it, so that round no longer waits for it. If it finishes first, it is resumed with the message and notifies again, so wait for that notification before resending.","pin":{"id":"agent-background","name":"agent-background","ref":"5b052a"}}
```

</details>

<details><summary><code>13:06</code> Bash: Merge fix 1 locally and run the full check on the merged code</summary>

```
git merge -q --no-ff fix-1-timeouts -m "Merge fix 1: limit how long a request can wait for the database

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git status --short; rtk proxy git log --oneline --first-parent -2; rtk proxy git log --format=%s -1 fix-1-timeouts; cat web/features/booking/model/attempt.ts | tail -18; LOAD=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: bjy6nl3fb. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

**AI, 13:06:**

The first of the four fix groups has delivered: **fix 1, the timeouts**, is reviewed and merged into the local `refactoring` branch. The full check on the merged code is running.

**What was wrong:** ten requests waiting for one stuck seat used every database connection of an API. It then answered nobody else, and `/health` said the database was down.

**What happens now**
- A request waits at most 5 s for a connection, 3 s for a lock and 5 s for a statement.
- After that, the API answers 503 `SERVER_BUSY` with `Retry-After: 2`, and the page shows a message for it in both languages.
- The 503 is not saved under the idempotency key, so the same request can simply be sent again.
- The workers have the same limits. A stuck hold no longer blocks them for ever: they give up after 3 s, go on with other work and try again in the next sweep.

On its own branch it passed 201 server tests and 21 page tests, with 0 double bookings.

`★ Insight ─────────────────────────────────────`
- The timeout stays a plain database error inside the code and only becomes a 503 at the very end, in the error filter. Only refusals (`DomainError`) are ever saved under a key, so a timeout can't be saved by accident.
- The three limits do different jobs. The lock limit ends the wait for a stuck seat, and that frees the connections. The connection limit covers the requests still queued inside the API.
`─────────────────────────────────────────────────`

Fixes 2 to 5 and 7 to 11 and the NUL byte are still with the agents. You don't need to do anything now.

<details><summary><code>13:07</code> Report of an agent</summary>

```
**Task:** fix 5, browsers reach the API through nginx. It's done and committed as `c5c9c4e` on `fix-5-nginx`, on top of the current `refactoring` (`34960ae`), and the worktree is clean.

**Failing tests first:** `http://proxy:3000/api/health` and the page on port 3000 both failed with `ECONNREFUSED proxy:3000`, while the 6 existing health tests passed. All 8 pass now.

**Full check on the combined version:** 214 server tests and 21 page tests pass. Two load runs booked 427 and 388 seats with 0 double bookings, p95 615 / 646 ms.

**What changed**
- **Ports:** nginx answers on 3000 (`/api/` to an API, the rest to Next.js). In the compose file, `WEB_PORT=3100` gives 3100, and 8080 works as before.
- **Compression:** Next.js was compressing the seat map from 34 KB to 3 KB, so I turned on gzip for JSON on port 3000.
- **Rewrite removed:** nothing needs it any more. Without nginx the page still loads, but every `/api/` call gets a 404 and it shows an error. It never worked outside Docker anyway, because it pointed to `proxy:8080`.
- **Small extras:** I corrected a comment in `web/shared/api-client.ts` and removed an ESLint exception that is no longer needed.

**Replacing containers while the proxy keeps running**
- **Result:** I rebuilt the APIs and then the page, then recreated them 9 more times. Every check afterwards got 40 of 40 answers on both ports.
- **Gap:** while containers are being replaced, an address answers 502 or 504 for up to about 1.7 seconds. Port 8080 has the same gap.
- **Problem found and fixed:** in my first version, swapped addresses sent API calls to Next.js and page requests to an API for up to 2 seconds. Inside Docker the page now listens on 3001, and 8 forced swaps gave 0 wrong answers. It was never committed, so you decide whether it belongs in `AI_MISTAKES.md`.

**Browser:** all 10 flows pass through port 3000 in English, and join, offer and confirm passes in Arabic. I ran them before moving onto the newest `refactoring`. On the combined version I only repeated hold, same key, confirm and 429, with a script.

**The user should know:** `npm test` and `npm run load` now need the same `WEB_PORT` as the running stack. Without it, Compose recreates nginx on port 3000, and if another program holds that port, the page and the API go down. The README now says to run `export WEB_PORT=3100` first.

**Client address for fix 6:** not needed here, so I left it out. nginx sets no address header yet, and the API reads none.

**Unproven**
- Once, right after both APIs were replaced, 40 requests in a row went to `api-1`. I couldn't reproduce it in 22 more replacements and don't know the cause.
- p95 is higher than the 436 / 432 ms from phase 9. The load script uses port 8080, and I didn't look into it.

**Text for DECISIONS.md** (it replaces the row "How the page reaches the API"):

&gt; **How the page reaches the API**
&gt;
&gt; **Decision:** nginx also answers on port 3000. It sends `/api/` straight to an API and everything else to Next.js.
&gt;
&gt; **Options:** (a) nginx in front of both, (b) the browser calls port 8080 with CORS, (c) more Next.js processes.
&gt;
&gt; **Why:** The addresses stay the same and no CORS is needed. API calls no longer pass through the one Next.js process, and nginx sees each browser's connection, which a limit per address needs. With 40 readers it served about 5,580 seat maps per second instead of 4,760.
&gt;
&gt; **Trade-off:** nginx is now the entrance for the page too, so the tests and the load script need the same `WEB_PORT`. nginx has to compress the seat map itself (3 KB instead of 34 KB). Inside Docker the page listens on 3001, so that an old address can't lead to the wrong program after a rebuild.
```

</details>

**AI, 13:07:**

Fix 5 is done. I'll review it with two questions: whether the setup got more fragile, and why the load runs were slower on this branch (615 and 646 ms).

<details><summary><code>13:07</code> Bash: Review the nginx change and read the last check's result</summary>

```
rtk proxy git diff 34960ae..c5c9c4e | cat; echo; echo "=== fix 1 merged:"; cat /scratch/tasks
```
Result:

````
diff --git a/README.md b/README.md
index 8748d0e..c8f3a3a 100644
--- a/README.md
+++ b/README.md
@@ -20,7 +20,7 @@ The first start builds the images and takes a few minutes. Then open:
 - the web page: http://localhost:3000
 - the API: http://localhost:8080
 
-If port 3000 is in use, start it with `WEB_PORT=3100 docker compose up`. To delete all data and start again, run `docker compose down -v`.
+If port 3000 is in use, run `export WEB_PORT=3100` first. The tests and the load script need the same setting, because they would otherwise start the proxy again on port 3000. To delete all data and start again, run `docker compose down -v`.
 
 ## Run the tests
 
@@ -78,9 +78,10 @@ Total run time                            0.7 s
 ## How it works
 
 ```
-browser ── web (Next.js, :3000) ── proxy (nginx, :8080) ──┬── api-1 ──┬── Postgres: the truth
-                                                          └── api-2 ──┼── Redis: rate limit, job queue
-                                              worker-1 and worker-2 ──┘
+browser ── proxy (nginx, :3000 and :8080) ──┬── web (Next.js): the page
+                                            ├── api-1 ──┬── Postgres: the truth
+                                            └── api-2 ──┼── Redis: rate limit, job queue
+                                worker-1 and worker-2 ──┘
 ```
 
 Where to find each rule in `server/src`:
diff --git a/SPEC.md b/SPEC.md
index a8d68be..6d96a35 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -169,7 +169,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 
 ## 6. The web page
 
-- **Reaching the API:** the browser calls `/api/...` on the page's own address, and Next.js passes it on to the proxy. No CORS is needed, and it works on any port.
+- **Reaching the API:** the browser calls `/api/...` on the page's own address. nginx answers there: it sends `/api/...` straight to an API, without the `/api`, and everything else to Next.js. No CORS is needed, and it works on any port.
 - **Updates:** one loop reads the seat map and `/me`, then waits 1 second. It also runs right after every action and when the tab becomes visible again. An answer is thrown away if a newer request was already sent, so the page never jumps back to an old state.
 - **Countdown:** each `/me` answer gives the server's time. The page counts from that and not from the computer's clock.
 - **Idempotency keys:** each press of Hold or Confirm gets a new key. If no answer came, or a 5xx or 429, pressing again for the same request sends the same key.
diff --git a/docker-compose.yml b/docker-compose.yml
index da4d563..00b8d53 100644
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -89,26 +89,29 @@ services:
       - ./proxy/default.conf:/etc/nginx/conf.d/default.conf:ro
     ports:
       - "8080:8080"
+      # The page. Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
+      - "${WEB_PORT:-3000}:3000"
     depends_on:
       api-1: { condition: service_healthy }
       api-2: { condition: service_healthy }
+      web: { condition: service_healthy }
     healthcheck:
-      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health"]
+      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health", "http://127.0.0.1:3000"]
       interval: 1s
       timeout: 3s
       retries: 60
 
+  # The page. Browsers reach it through the proxy.
   web:
     build: ./web
     image: seat-booking-web
     init: true
-    ports:
-      # Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
-      - "${WEB_PORT:-3000}:3000"
-    depends_on:
[... 100 lines cut ...]
 
 export default config;
diff --git a/web/shared/api-client.ts b/web/shared/api-client.ts
index cdd5dd9..a42f08f 100644
--- a/web/shared/api-client.ts
+++ b/web/shared/api-client.ts
@@ -7,7 +7,7 @@ export type Answer<T> =
 
 const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good
 
-/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
+/** Sends one request as this user. nginx sends /api/... to the API (see proxy/default.conf). */
 export async function call<T>(
   user: string,
   method: string,

=== fix 1 merged:
Auto-merging SPEC.md
Auto-merging server/src/infrastructure/database/database-options.ts
?? TASK.md29cd39f Merge fix 1: limit how long a request can wait for the database
34960ae Record the decision about the API's database user
Limit how long a request can wait for the database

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
````

</details>

<details><summary><code>13:07</code> Bash: Read the current proxy and compose settings</summary>

```
cat proxy/default.conf; cat package.json; cat docker-compose.yml | sed -n 48,175p
```
Result:

```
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
{
  "name": "seat-booking",
  "private": true,
  "description": "Shortcuts only. Everything runs in Docker, so there is nothing to install here.",
  "scripts": {
    "test": "docker compose run --rm --build web-test && docker compose run --rm --build test",
    "load": "docker compose run --rm --build load"
  }
}
    depends_on:
      postgres: { condition: service_healthy }

  api-1: &api
    <<: *server
    command: ["node", "dist/main.api.js"]
    environment:
      <<: *server-env
      INSTANCE: api-1
    depends_on: &server-needs
      migrate: { condition: service_completed_successfully }
      redis: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/health"]
      interval: 1s
      timeout: 3s
      retries: 60

  api-2:
    <<: *api
    environment:
      <<: *server-env
      INSTANCE: api-2

  worker-1: &worker
    <<: *server
    command: ["node", "dist/main.worker.js"]
    environment:
      <<: *server-env
      INSTANCE: worker-1
    depends_on: *server-needs

  worker-2:
    <<: *worker
    environment:
      <<: *server-env
      INSTANCE: worker-2

[... 32 lines cut ...]
    build:
      context: ./server
      target: test
    image: seat-booking-test
    profiles: ["test"]
    init: true
    environment:
      <<: *server-env
      DATABASE_URL: *owner-url
    depends_on:
      proxy: { condition: service_healthy }
      worker-1: { condition: service_started }
      worker-2: { condition: service_started }

  # The page's own tests. They need no other service. Also part of "npm test".
  web-test:
    build:
      context: ./web
      target: test
    image: seat-booking-web-test
    profiles: ["test"]

  # Not started by "docker compose up". Run it with "npm run load".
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
```

</details>

<details><summary><code>13:07</code> Bash: Merge fix 5 locally and test whether an .env file sets the port for every command</summary>

```
T='Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>'; git merge -q --no-ff fix-5-nginx -m "Merge fix 5: browsers reach the API through nginx

$T"; git status --short; S=/scratch; rm -rf $S/envtest && mkdir $S/envtest && cp docker-compose.yml $S/envtest/ && cd $S/envtest && show() { docker compose --profile load config --format json | python3 -c "import json,sys; print('$1', [p['published'] for p in json.load(sys.stdin)['services']['proxy']['ports']])"; }; (unset WEB_PORT; show "no setting:"; echo WEB_PORT=3100 > .env; show ".env file:"; WEB_PORT=3200 show ".env and a variable:"); cd - > /dev/null; rm -rf $S/envtest; git check-ignore .env; grep -n "How the page reaches" DECISIONS.md; grep -nE "WEB_PORT" -r README.md docker-compose.yml SPEC.md DESIGN.md
```
Result:

```
Auto-merging SPEC.md
Auto-merging web/shared/api-client.ts
?? TASK.mdno setting: ['8080', '3000']
.env file: ['8080', '3100']
.env and a variable: ['8080', '3200']
.env
1 matches in 1 files:

DECISIONS.md:186:| How the page reaches the API | Through the page's own address (`/api/...`), an...
README.md:23:If port 3000 is in use, run `export WEB_PORT=3100` first. The tests and the load script need the same setting, because they would otherwise start the proxy again on port 3000. To delete all data and start again, run `docker compose down -v`.
docker-compose.yml:92:      # The page. Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
docker-compose.yml:93:      - "${WEB_PORT:-3000}:3000"
```

</details>

<details><summary><code>13:07</code> Bash: Read the parts of the documents that change, and see which ports are in use</summary>

```
sed -n 170,200p DECISIONS.md; tail -12 AI_MISTAKES.md; ss -ltnpH | grep -E ':(3000|3100|8080) ' | awk '{print $4}'
```
Result:

```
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

## 15. A guess was reported as the cause of a slow measurement

- **What was wrong:** During the refactoring, the workers needed 3.5 seconds to release 250 overdue holds in one measurement and 1.3 to 2.0 in the next. The AI wrote that the first one was slow because the app had just started. It had not checked that.
- **How it was found:** After the next change, which only moved files, the slow result came back on an app that had been running for a while. So the AI measured how far apart the two workers do their checks. When both check at the same moment, the 250 holds take 2.7 to 3.0 seconds. When the checks are at least 0.14 seconds apart, they take 1.5 to 2.1.
- **Fix:** The baseline now gives both results with the real reason: each check takes at most 100 holds and then pauses for a second, so two workers in step do the same work and pause together. The code did not change yet. The planned change to this check now also removes the pause while there is more to do.

## 16. A test run reached the Redis of another project

- **What was wrong:** During the refactoring, an AI agent ran the first version of the settings test directly on the computer instead of in a container. That test starts the real programs without addresses. The settings check did not exist yet, so the programs used their default, `localhost`, where another project's Redis was listening. The queue library wrote one small key there.
- **How it was found:** The agent reported it. A look at that Redis, without changing anything, showed one key with two settings of the queue library and no data.
- **Fix:** Every program now stops before it connects to anything if an address is missing. The test also points at port 1, where nothing listens, in case that check is ever lost. Server tests now only run in containers.
0.0.0.0:3000
[::]:3000
```

</details>

<details><summary><code>13:08</code> Bash: Read the last check, update the documents for fix 5 and commit locally</summary>

```
tail -9 /scratch/tasks
python3 - <<'EOF'
def sub(p,a,b):
    s=open(p).read(); assert s.count(a)==1,(p,a,s.count(a)); open(p,'w').write(s.replace(a,b))
sub('README.md',"If port 3000 is in use, run `export WEB_PORT=3100` first. The tests and the load script need the same setting, because they would otherwise start the proxy again on port 3000. To delete","If port 3000 is in use, choose another one with `echo WEB_PORT=3100 > .env` and start again. Docker Compose reads this file for every command, and the tests and the load script need the same setting. To delete")
sub('docker-compose.yml',"# The page. Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up","# The page. Port 3000 already in use? Write WEB_PORT=3100 into a file named .env.")
sub('DECISIONS.md',"Through the page's own address (`/api/...`), and Next.js passes it on. No CORS setup, and it works on any port. Costs one extra step per request. Added in phase 8 |","Through the page's own address (`/api/...`). nginx answers there and sends API calls straight to an API and the rest to Next.js. No CORS setup, and it works on any port. Before, every call went through the one Next.js process. The price: nginx is the entrance for the page too, so the tests and the load script need the same `WEB_PORT` |")
s=open('AI_MISTAKES.md').read().rstrip('\n')
s+='''

## 17. After a rebuild, the page's requests went to the API

- **What was wrong:** nginx was put in front of the page and the API. Next.js and the APIs all listened on port 3000 inside Docker. Docker gives the address of a removed container to a new one, and nginx can use an old address for a second or two. So after a rebuild, API calls could reach Next.js, and requests for the page could reach an API.
- **How it was found:** The AI replaced the containers again and again while the proxy kept running, because mistakes 6 and 10 were about the same thing. It was found before the commit.
- **Fix:** Inside Docker, the page now listens on port 3001. At an old address nobody answers on that port, so a request can fail for a moment but never reaches the wrong program.
'''
open('AI_MISTAKES.md','w').write(s)
sub('README.md','has all 16 mistakes','has all 17 mistakes')
EOF
git add -A README.md docker-compose.yml DECISIONS.md AI_MISTAKES.md && git commit -q -m "Set the page's port in one place for every command

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git status --short && rtk proxy git log --oneline --first-parent -4
```
Result:

```
Test Suites: 23 passed, 23 total
Tests:       216 passed, 216 total
Time:        31.077 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 400;Double bookings (from the database) 0;95th percentile response time 564 ms;
Seats booked 392;Double bookings (from the database) 0;95th percentile response time 452 ms;
exit 0

[exited with code 0]
?? TASK.md
67e0a54 Set the page's port in one place for every command
eeb8b12 Merge fix 5: browsers reach the API through nginx
29cd39f Merge fix 1: limit how long a request can wait for the database
34960ae Record the decision about the API's database user
```

</details>

<details><summary><code>13:08</code> Bash: Run the full check with fixes 1, 5 and the database user together</summary>

```
LOAD=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: bpv5rv0wl. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>13:08</code> Bash: Update the plan's progress and see where the agents are</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("- [ ] Running now, one agent each: fix 5 (nginx); fixes 1 to 4 (request path); fixes 7, 9, the NUL byte and 8 (background work); fixes 10 and 11 (seat map, rule numbers)\n","""- [x] Fix 1 (timeouts): merged into `refactoring`. 216 server tests and 21 page tests pass, 0 double bookings.
- [x] Fix 5 (nginx in front of the page): merged into `refactoring`, the check of the merged code is running. If port 3000 is in use, `WEB_PORT=3100` now belongs in a file named `.env`, because the tests and the load script need it too.
- [ ] Running now, one agent each: fixes 2 to 4 (request path); fixes 7, 9, the NUL byte and 8 (background work); fixes 10 and 11 (seat map, rule numbers)
- [ ] To measure at the end, with no agent running: the load runs were slower in the check of fix 5 alone (615 and 646 ms). The load script doesn't use the new port, so I don't expect a link, but it is not proven.
""")
open(p,'w').write(s)
EOF
S=/scratch; for w in requests background reads; do echo "== $w: $(git -C $S/wt/$w branch --show-current) | $(git -C $S/wt/$w log -1 --format='%h %s')"; done
```
Result:

```
== requests: fix-2-limit-first | f5c284e Limit how long a request can wait for the database
== background: fix-7-old-keys | 04e0c34 Enforce the layers and document the structure
== reads: fix-10-seat-map | 04e0c34 Enforce the layers and document the structure
```

</details>

**AI, 13:08:**

Two more results are in, both on the local `refactoring` branch:

| Fix | State |
|---|---|
| 1: timeouts | Merged and checked: 216 server tests and 21 page tests pass, 0 double bookings |
| 5: nginx in front of the page | Merged, the check of the combined code is running |

**What fix 5 changes:** the browser still opens the same address, but nginx answers there now. It sends API calls straight to one of the two APIs, and only the page itself comes from Next.js. Before, every API call went through the one Next.js process.

**Important for your computer:** `other-project` uses port 3000, so start this project with its own port. Write it once into a file in the project folder:

```
echo WEB_PORT=3100 > .env
```

- **Why a file:** the tests and the load script now need the same port. Without it, `npm run load` in a new terminal would restart nginx on port 3000, and the API would go down, for example in the middle of the interview.
- **What I tested:** Compose picks the port up from the file. Git ignores the file, and a fresh clone still starts without it.
- **I haven't created the file:** it would change how your own commands behave, so that's up to you.

**Still open**
- **Speed:** the load runs in the check of fix 5 alone were slower (615 and 646 ms). The load script doesn't use the new port, so I don't expect a link, but I haven't proven it. I'll measure when no agent is running.
- **An oddity:** right after both APIs were replaced, 40 requests in a row once went to `api-1` only. The agent couldn't repeat it in 22 more tries, and the cause is unknown.

`★ Insight ─────────────────────────────────────`
- Next.js used to compress the seat map, from 34 KB to 3 KB. With nginx in front that would have been lost silently, so nginx compresses it now.
- Next.js and the APIs listen on different ports inside Docker on purpose. Docker reuses the addresses of old containers, and an old address with the same port could lead to the wrong program. That's mistake 17 in `AI_MISTAKES.md`, found before it was committed.
`─────────────────────────────────────────────────`

Three agents are still working on fixes 2 to 4, 7 to 9 with the NUL byte, and 10 and 11.

<details><summary><code>13:09</code> Bash: Read the result of the combined check</summary>

```
cat /scratch/tasks; uptime; sed -i 's/merged into `refactoring`, the check of the merged code is running\. If port 3000/merged into `refactoring`. 218 server tests and 21 page tests pass with everything merged so far. If port 3000/' ~/.claude/plans/main-session-drafts/plan-for-review.md; grep -n "Fix 5 (nginx" ~/.claude/plans/main-session-drafts/plan-for-review.md
```
Result:

```
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 23 passed, 23 total
Tests:       218 passed, 218 total
Time:        29.648 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 421;Double bookings (from the database) 0;95th percentile response time 551 ms;
Seats booked 411;Double bookings (from the database) 0;95th percentile response time 521 ms;
exit 0

[exited with code 0]
 16:09:44 up  6:03,  1 user,  load average: 3.28, 4.98, 5.22
1 matches in 1 files:

19:0:merged into `refactoring`. 218 server tests and 21 page tests pass with every...
[This command modified 1 file you've previously read: ../../../.claude/plans/main-session-drafts/plan-for-review.md. Call Read before editing.]
```

</details>

**AI, 13:09:**

The combined check passed: with fixes 1 and 5 and the new database user together, all 218 server tests and 21 page tests pass, and both load runs had 0 double bookings.

The 95th percentile was 551 and 521 ms. Other agents were using the computer at the same time, so I don't draw a conclusion from that. I'll compare it with the old version when no agent is running.

Three agents are still working on fixes 2 to 4, 7 to 9 with the NUL byte, and 10 and 11. I'll review and merge their work as it arrives.

<details><summary><code>13:26</code> Report of an agent</summary>

```
**Task:** fixes 1 to 4 (timeouts, limit before the transaction, limit without Redis, limits for joining and confirming). All four are done, each with a test that failed first. The last branch merges into the current `refactoring` (`67e0a54`) without conflicts, but I haven't tested that merged result.

## Branches and checks
These are full `check.sh` runs with `LOAD=1`. All had 21/21 page tests, 0 double bookings and exit 0.

| Branch | Commits | Server tests | p95 of the two load runs |
|---|---|---|---|
| `fix-1-timeouts` | `f5c284e` | 201/201 | 497 and 440 ms |
| `fix-2-limit-first` (b) | `d8fc4f0` | 202/202 | 525 and 445 ms |
| `fix-2-limit-first` (c) | `0d6053b` | 205/205 | 541 and 494 ms |
| `fix-3-memory-limit` | `ae6c85f` | 208/208 | 489 and 421 ms |
| `fix-4-join-confirm-limits` | `77cb517` (preparation, same behaviour), `8b1b6dd` | 211/211 | 526 and 456 ms |

After the last check I changed only two comments in `rules.ts` and one README line.

## Tests that failed first
- **Fix 1:** "no answer within 5 seconds" for the other user, and both workers stayed stuck for 10 s.
- **Fix 2:** "no answer within a second", for (b) and for (c).
- **Fix 3:** none of the 30 requests was refused, instead of 10.
- **Fix 4:** the 21st join and the 31st confirm got no 429.

## Protections removed in copies
I ran the 8 related test files for each, and all 8 removals were caught.
- **Earlier protections:** T1 (seat lock), T2 (hold lock), T4 (shared count) and T5 (key claim) still fail.
- **Fix 2:** both exceptions in (c) have a guard that fails without them: the twin of the 10th request, and an old saved answer.
- **Fix 4:** a count shared with holds, and counting repeated answers, both fail.
- **T3:** I didn't repeat it, because the offer code is unchanged.

## Choices
- **503:** a timeout stays a plain database error, and only the error filter turns it into `SERVER_BUSY`. So it can't be saved under a key.
- **Workers:** they have the same limits. After a lock timeout the sweep logs it, goes on, and tries again in the next sweep. A failed job is not retried.
- **Page:** it now counts down only after a 429. Otherwise the 503 message would vanish after 2 seconds, or never appear while the page is loading.
- **Joining and confirming without Redis:** each API counts alone with the normal numbers, 20 and 30. The worst case is double.
- **Failed joins and confirms count too,** as they do for holds.
- **`waitlist.test.ts`:** its 12 names are now new on each run. Its assertions are the same.

## Not proven, or worth knowing
- I haven't seen the new page message in a browser.
- "No free connection" and the statement limit are tested with real `pg` errors, not through the API. For migrations I only checked that the options contain no statement limit.
- Without Redis, only the hold limit is tested, and only with a cut connection.
- A 429 for a request **with** a key still needs one connection to look for a saved answer. If all are busy, it waits and can end as a 503.
- The limits apply to each step, so one request can take longer than 5 s in total.
- If an old and a new API run side by side, the old one can't read the new Redis entries. It would treat that as a Redis failure and stop limiting holds.
- The title of the old test in `rate-limit.test.ts` still says "without a limit", which is no longer true. I left it, as you asked.
- AI_MISTAKES.md: I have nothing to add.

## Texts for DECISIONS.md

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
```

</details>

**AI, 13:27:**

Fixes 1 to 4 are done. This is the riskiest part, because it changes the order of checks and the Redis script, so I'm reading it closely.

<details><summary><code>13:27</code> Bash: Review the code of fixes 2 to 4</summary>

```
rtk proxy git diff f5c284e..fix-4-join-confirm-limits -- server/src web | cat
```
Result:

```
diff --git a/server/src/config/rules.ts b/server/src/config/rules.ts
index 78a2a99..1cc997a 100644
--- a/server/src/config/rules.ts
+++ b/server/src/config/rules.ts
@@ -7,6 +7,9 @@ export const MAX_USER_ID_LENGTH = 50;
 export const MAX_SEATS_PER_HOLD = 6;
 export const HOLD_MINUTES = 10;
 export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
+export const MAX_HOLD_REQUESTS_WITHOUT_REDIS = 20; // the same, but each API counts alone
+export const MAX_JOIN_REQUESTS = 20; // per RATE_LIMIT_SECONDS, our own rule
+export const MAX_CONFIRM_REQUESTS = 30; // per RATE_LIMIT_SECONDS, our own rule
 export const RATE_LIMIT_SECONDS = 60;
 export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
 export const IDEMPOTENCY_KEY_HOURS = 24;
diff --git a/server/src/modules/holds/application/confirm-hold.use-case.ts b/server/src/modules/holds/application/confirm-hold.use-case.ts
index 0f2255c..b096808 100644
--- a/server/src/modules/holds/application/confirm-hold.use-case.ts
+++ b/server/src/modules/holds/application/confirm-hold.use-case.ts
@@ -3,9 +3,11 @@ import { Database, type Tx } from '../../../infrastructure/database/database';
 import { bySeatNumber } from '../../events/domain/seat';
 import { SeatRepository } from '../../events/infrastructure/seat.repository';
 import { IdempotencyService, type Answer, type ToAnswer } from '../../idempotency/application/idempotency.service';
+import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
 import { checkCanConfirm } from '../domain/hold';
 import { BookingRepository } from '../infrastructure/booking.repository';
 import { HoldRepository } from '../infrastructure/hold.repository';
+import { EarlyLimit } from './early-limit';
 
 export interface ConfirmHoldRequest {
   holdId: string;
@@ -20,19 +22,23 @@ export interface ConfirmHoldRequest {
 export class ConfirmHoldUseCase {
   constructor(
     @Inject(Database) private readonly db: Database,
+    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,
     @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
+    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
     @Inject(HoldRepository) private readonly holds: HoldRepository,
     @Inject(SeatRepository) private readonly seats: SeatRepository,
     @Inject(BookingRepository) private readonly bookings: BookingRepository,
   ) {}
 
-  execute({ holdId, userId, key, body }: ConfirmHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
+  async execute({ holdId, userId, key, body }: ConfirmHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
+    await this.earlyLimit.check('confirm', userId, key);
     return this.db.transaction((tx) =>
       this.idempotency.answerOnce(tx, {
         userId,
         key,
         request: ['confirm', holdId, body],
         toAnswer,
+        countRequest: () => this.rateLimiter.count('confirm', userId, key),
         run: () => this.book(tx, holdId, userId),
       }),
     );
diff --git a/server/src/modules/holds/application/create-hold.use-case.ts b/server/src/modules/holds/application/create-hold.use-case.ts
index d6d578a..307f3b6 100644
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
[... 324 lines cut ...]
 import { readWaitlistRequest } from '../domain/waitlist-request';
 import { alreadyOnWaitlist } from '../domain/waitlist.errors';
 import { WaitlistRepository } from '../infrastructure/waitlist.repository';
@@ -19,12 +20,14 @@ export interface JoinedWaitlist {
 export class JoinWaitlistUseCase {
   constructor(
     @Inject(Database) private readonly db: Database,
+    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
     @Inject(EventRepository) private readonly events: EventRepository,
     @Inject(SectionRepository) private readonly sections: SectionRepository,
     @Inject(WaitlistRepository) private readonly waitlist: WaitlistRepository,
   ) {}
 
-  execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {
+  async execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {
+    await this.rateLimiter.count('join', userId);
     return this.db.transaction(async (tx) => {
       const request = readWaitlistRequest(body);
       const { section, count } = request;
diff --git a/server/src/modules/waitlist/waitlist.module.ts b/server/src/modules/waitlist/waitlist.module.ts
index d25d9af..1eb08d5 100644
--- a/server/src/modules/waitlist/waitlist.module.ts
+++ b/server/src/modules/waitlist/waitlist.module.ts
@@ -1,6 +1,7 @@
 import { Module } from '@nestjs/common';
 import { EventsModule } from '../events/events.module';
 import { HoldsModule } from '../holds/holds.module';
+import { RateLimitingModule } from '../rate-limiting/rate-limiting.module';
 import { JoinWaitlistUseCase } from './application/join-waitlist.use-case';
 import { LeaveWaitlistUseCase } from './application/leave-waitlist.use-case';
 import { ServeWaitlistUseCase } from './application/serve-waitlist.use-case';
@@ -9,7 +10,7 @@ import { WaitlistRepository } from './infrastructure/waitlist.repository';
 const useCases = [JoinWaitlistUseCase, LeaveWaitlistUseCase, ServeWaitlistUseCase];
 
 @Module({
-  imports: [EventsModule, HoldsModule],
+  imports: [EventsModule, HoldsModule, RateLimitingModule],
   providers: [...useCases, WaitlistRepository],
   exports: useCases,
 })
```

</details>

<details><summary><code>13:27</code> Bash: Review the tests and documents of fixes 2 to 4</summary>

```
rtk proxy git diff f5c284e..fix-4-join-confirm-limits -- SPEC.md README.md DESIGN.md server/test | cat
```
Result:

```
diff --git a/DESIGN.md b/DESIGN.md
index 5f31c04..191df1f 100644
--- a/DESIGN.md
+++ b/DESIGN.md
@@ -48,7 +48,7 @@ More API servers alone would not help, because the first limit is the size of th
 | **A section waiting for its waitlist check for more than 10 seconds** | Released seats are not being offered or sold |
 | Share of 5xx answers, and slowest 5% of hold and confirm requests | What users notice first |
 | Requests waiting for a database connection, and time spent waiting for locks | The earliest sign of limit 2 above |
-| Redis down, or the log line that a request went on without the rate limit | R8 is not enforced during that time |
+| Redis down, or the log line that an API counts alone | A user can send up to 40 hold requests per minute during that time, not 10 (R8) |
 
 I would watch the share of 409s without an alert. Many of them are normal when a popular event opens.
 
diff --git a/README.md b/README.md
index 8748d0e..030335c 100644
--- a/README.md
+++ b/README.md
@@ -111,7 +111,7 @@ A module only has the layers it needs. The workers are in `server/src/worker/`,
 The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS.md).
 
 - **T4:** a user can only have one active hold, so ten requests can't all get a 201. "Accepted" means "not 429": one 201, nine 409s and five 429s.
-- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't.
+- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way.
 - **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
 - **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
 - **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
@@ -122,8 +122,8 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 
 ## Known limits
 
-- **Redis down:** holds still work, but without the rate limit. The API logs an error each time. Postgres still prevents double booking.
-- **Slow Redis:** each hold request waits up to 250 ms and then goes on without the limit.
+- **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
+- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone.
 - **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
 - **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.
 
diff --git a/SPEC.md b/SPEC.md
index fec489b..8b6888b 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -88,11 +88,11 @@ Input: a hold whose sections, row and seats are already locked.
 
 ### Create a hold
 
-0. If the user has an overdue hold, expire it first, in its own transaction.
+0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
 1. If there is a key, it must have 1 to 255 characters, otherwise 400. (Postgres can't index very long values, so without a limit a huge key would cause a 500.) Claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
    - Same request: return the saved response. Nothing else happens.
    - Different request: check the rate limit, then answer 422.
-2. Check the rate limit in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and continue (D9).
+2. With a key: check and count the rate limit here, after a saved response had its chance (D13). It is in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and count in the memory of this API instead, up to 20 per minute and user (D9). Joining and confirming keep their normal limits then, but also for each API alone.
 3. Invalid body: 400.
 4. Lock the seats. A seat id that doesn't exist: 400. Then check, in this order: the user has an active hold: 409 `ACTIVE_HOLD_EXISTS`. Any seat isn't `free`: 409 `SEAT_UNAVAILABLE`.
 5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means the same user won with other seats at the same moment: 409 `ACTIVE_HOLD_EXISTS`. `created_at` and `expires_at` come from one reading of the clock, exactly 10 minutes apart.
@@ -102,7 +102,7 @@ Input: a hold whose sections, row and seats are already locked.
 
 ### Confirm
 
-1. Claim the key, as above. There is no rate limit.
+1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.
 2. Lock the hold. Missing or someone else's: 404. `confirmed` or `cancelled`: `HOLD_NOT_ACTIVE`. `expired`: `HOLD_EXPIRED`.
 3. Lock the seats, then read the clock. Overdue: `HOLD_EXPIRED`.
 4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.
@@ -114,7 +114,7 @@ Input: a hold whose sections, row and seats are already locked.
 
 ### Join and leave the waitlist
 
-- **Join:** lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
+- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
[... 226 lines cut ...]
+    expect((await join(eventId, sara, 'B', 2)).status).toBe(201);
+    for (let i = 0; i < 19; i++) expect((await join(eventId, sara, 'B', 2)).status).toBe(409); // these count too
+    expectRefused(await join(eventId, sara, 'C', 2), 'waitlist requests');
+    expect((await join(eventId, uniqueId('omar'), 'C', 2)).status).toBe(201);
+    expect((await hold(eventId, sara, ['B-4-7'])).status).toBe(201);
+  });
+
+  test('429 for the 31st request to confirm in a minute. A repeated answer does not count', async () => {
+    const [{ body }, key] = [await hold(eventId, sara, ['B-4-7']), uniqueId('key')];
+    const first = await confirm(body.holdId, sara, PROXY, key);
+    expect(first.status).toBe(200);
+    for (let i = 0; i < 5; i++) expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
+    for (let i = 0; i < 29; i++) expect((await confirm(UNKNOWN_HOLD, sara)).status).toBe(404);
+    expectRefused(await confirm(UNKNOWN_HOLD, sara), 'confirm requests');
+    expectRefused(await confirm(UNKNOWN_HOLD, sara, PROXY, uniqueId('new')), 'confirm requests');
+    expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
+  });
+
+  test('a user without any hold requests left can still confirm', async () => {
+    const { body } = await hold(eventId, sara, ['B-4-7']);
+    for (let i = 0; i < 9; i++) await hold(eventId, sara, ['B-4-8']);
+    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(429);
+    expect((await confirm(body.holdId, sara)).status).toBe(200);
+  });
+});
diff --git a/server/test/waitlist.test.ts b/server/test/waitlist.test.ts
index cf17db8..f0105e0 100644
--- a/server/test/waitlist.test.ts
+++ b/server/test/waitlist.test.ts
@@ -365,8 +365,9 @@ describe('races with the waitlist', () => {
       ),
     );
     // Every section has the same 12 people in a different order.
+    const waiter = uniqueId('waiter');
     for (const [i, section] of sections.entries()) {
-      for (let n = 0; n < 12; n++) await join(eventId, `waiter-${(n * 5 + i) % 12}`, section, 1 + (n % 3));
+      for (let n = 0; n < 12; n++) await join(eventId, `${waiter}-${(n * 5 + i) % 12}`, section, 1 + (n % 3));
     }
     await Promise.all(holds.map(({ user, holdId }, i) => cancel(holdId, user, i % 2 === 0 ? API_1 : API_2)));
     await waitUntilServed(db, eventId);
```

</details>

<details><summary><code>13:27</code> Bash: Merge fixes 2, 3 and 4 locally and read the decisions that change</summary>

```
bash -c '
T="Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
m() { git merge -q --no-ff "$1" -m "Merge $2

$T" || exit 1; }
m fix-2-limit-first "fix 2: 429 without a transaction"; m fix-3-memory-limit "fix 3: a limit in memory while Redis is down"; m fix-4-join-confirm-limits "fix 4: limits for joining and confirming"; echo "merges done"'
git status --short; rtk proxy git log --oneline --first-parent -4; sed -n 98,108p DECISIONS.md; sed -n 141,150p DECISIONS.md; grep -n "without the limit\|without a limit\|no rate limit" README.md SPEC.md DESIGN.md DECISIONS.md
```
Result:

```
Auto-merging README.md
Auto-merging SPEC.md
Auto-merging README.md
Auto-merging SPEC.md
Auto-merging README.md
Auto-merging SPEC.md
merges done
?? TASK.md
4339439 Merge fix 4: limits for joining and confirming
93ef3b7 Merge fix 3: a limit in memory while Redis is down
87b7be3 Merge fix 2: 429 without a transaction
67e0a54 Set the page's port in one place for every command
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

3 matches in 2 files:

DECISIONS.md:100:- **Question:** The rate limit lives in Redis. Without it, do we refuse holds...
DECISIONS.md:101:- **Decision:** Allow holds without the limit and log an error. This goes in ...
SPEC.md:94:1. If there is a key, it must have 1 to 255 characters, otherwise 400. (Postg...
```

</details>

<details><summary><code>13:27</code> Bash: Record the decisions and prepare the branch for fix 6</summary>

```
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub('''- **Decision:** Allow holds without the limit and log an error. This goes in the README as a known limit.
- **Reason:** Postgres still prevents double booking, and stopping all sales is worse than losing the limit for a while.
- **Rejected:**
  - Refuse holds with a 503: a Redis failure would stop all sales.
  - Count in Postgres instead: a second rate limiter to build and explain.
- **Follows from this:** The Redis call needs a short timeout, so that a slow Redis can't block holds.
- **Source:** Mine.
''','''- **Decision:** Allow holds, but each API then counts in its own memory and allows 20 per minute and user. It logs an error each time. This goes in the README as a known limit.
- **Reason:** Postgres still prevents double booking, and stopping all sales is worse than a limit that is not exact for a while.
- **Rejected:**
  - Refuse holds with a 503: a Redis failure would stop all sales.
  - Count in Postgres instead: a second rate limiter to build and explain.
  - No limit at all. This was my first decision, but one user could then send any number of requests.
- **Trade-off:** A user can send up to 40 hold requests per minute while Redis is down, and a restart forgets the count.
- **Follows from this:** The Redis call needs a short timeout, so that a slow Redis can't block holds.
- **Source:** Mine. The limit in memory came later: AI suggested, I accepted.
''')
sub('''  - Claim the key in its own transaction: a crash would leave a claimed key with no response.
- **Source:** Mine.
''','''  - Claim the key in its own transaction: a crash would leave a claimed key with no response.
- **Added later:** A user over the limit gets the 429 before any transaction starts. Without a key there is no saved response, so the limit can come first. With a key, the API first looks at the limit without counting, and goes on only if the key has a saved response or was accepted within the last minute. The price is one more Redis call for each request with a key.
- **Source:** Mine. The early 429: AI suggested, I accepted.
''')
sub('## Smaller choices','''## 16. How long may a request wait for the database?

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

## Smaller choices''')
open(p,'w').write(s)
EOF
git add DECISIONS.md && git commit -q -m "Record the decisions about timeouts and limits

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -1; S=/scratch; git -C $S/wt/requests status --short; git -C $S/wt/requests switch -q -c fix-6-names-per-address refactoring && git -C $S/wt/requests log -1 --format='%h %s' | cat
```
Result:

```
0054c2d Record the decisions about timeouts and limits
0054c2d Record the decisions about timeouts and limits
```

</details>

<details><summary><code>13:27</code> Bash: Run the full check with fixes 1 to 5 together</summary>

```
LOAD=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: b49z6e91f. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>13:27</code> SendMessage: Fixes 1-4 merged, do fix 6</summary>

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
```
Result:

```
{"success":true,"message":"Resuming agent ae3aba3","resumedAgentId":"agent-core","pin":{"id":"agent-core","name":"agent-core","ref":"5bce86"}}
```

</details>

<details><summary><code>13:27</code> Bash: Update the plan's progress and see where the other agents are</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("- [ ] Running now, one agent each: fixes 2 to 4 (request path); fixes 7, 9, the NUL byte and 8 (background work); fixes 10 and 11 (seat map, rule numbers)\n","""- [x] Fixes 2 to 4 (429 without a transaction, limit in memory without Redis, limits for joining and confirming): merged into `refactoring`, the check of the merged code is running.
- [ ] Running now, one agent each: fix 6 (names per address); fixes 7, 9, the NUL byte and 8 (background work); fixes 10 and 11 (seat map, rule numbers)
- [ ] For your review: DECISIONS.md speaks in your name. Please read numbers 9, 13 and 15 to 17. In `waitlist.test.ts`, 12 fixed names became new names for each run, because of the new limit of 20 joins. The title of an old test in `rate-limit.test.ts` still says "without a limit", which is no longer true.
""")
sub("- [ ] Then: fix 6 (names per address, needs fix 5), the protections","- [ ] Then: the protections")
open(p,'w').write(s)
EOF
S=/scratch; for w in background reads; do echo "== $w: $(git -C $S/wt/$w branch --show-current)"; git -C $S/wt/$w log --oneline 04e0c34..HEAD | cat; done
```
Result:

```
== background: fix-8-sweep
0cc7ebe Test a reused key without the lock limit
31d5299 Merge the timeouts of fix 1 into the sweep's branch
569b3af Answer 404 for an event id with a NUL character
ad0c21e Read the waitlist in small groups
dcafd64 Delete idempotency keys after 24 hours
f5c284e Limit how long a request can wait for the database
== reads: fix-11-rules-endpoint
c34fea0 Give the page its rule numbers from the API
d5cc788 Share the seat map between requests
```

</details>

**AI, 13:27:**

Fixes 2, 3 and 4 are reviewed and merged into the local `refactoring` branch. On their own branches all tests passed, with 0 double bookings. The check of everything merged so far is running.

| Fix | Before | Now |
|---|---|---|
| 2: refusing a user over the limit | A 429 needed a database transaction, so on a busy API it could hang | The limit is checked before any transaction starts |
| 3: Redis is down | No limit at all | Each API counts by itself: 20 hold requests per minute and user |
| 4: joining and confirming | No limit | 20 joins and 30 confirms per minute, each with its own count |

Your decision about the order (number 13) still holds: a repeated request with a saved answer gets that answer, even when the user is over the limit.

**One small limit remains in fix 2:** a request **with** a key still needs a short look into the database when the user is over the limit. If every connection is busy at that moment, it can end as a 503 instead of a 429.

**For your review later**
- **`DECISIONS.md` speaks in your name:** I changed numbers 9 and 13 and added 15 to 17. Please read them before the interview.
- **One test changed more than imports:** in `waitlist.test.ts`, 12 fixed user names are now new in each run. With the limit of 20 joins, running the tests a few times within a minute would otherwise fail. The assertions are the same.
- **One old test title is now wrong:** in `rate-limit.test.ts` it still says holds work "without a limit" when Redis is down. I left it, because you said only imports and paths may change in tests.

`★ Insight ─────────────────────────────────────`
- The hard case in fix 2: the user's 10th request is still waiting for a seat when its repeat arrives. The user is now at the limit, and no answer is saved yet. So Redis also remembers the key of each accepted request, and the repeat waits for the first answer instead of getting a 429.
- Joining and confirming have their own counts for a reason: with one shared count, someone who tried many seats couldn't confirm the ones they finally got.
`─────────────────────────────────────────────────`

Still running: fix 6 has just started, and the other two agents have committed most of their fixes and are finishing.

<details><summary><code>13:27</code> Report of an agent</summary>

```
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

## Fix 10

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

## Fix 11

- **Failing first:** `GET /rules` gave 404, and the page's type check failed because `choose` was plain text.
- **No `X-User-Id` needed:** the answer has no user data and is the same for everyone. The page sends the header anyway.
- **If `/rules` fails** (seen in the browser): the page shows the normal error and no seats, tries again every second, and recovers by itself.
- **`HOLD_MINUTES` 10 to 15, one line changed** (seen in the browser): the countdown starts at 15:00. The text says "A hold lasts 15 minutes." and "مدة الحجز المؤقت 15 دقيقة."
- **For the interview:** after that change, 3 existing tests fail, in `holds`, `expiry` and `waitlist`. They check the task's 10 minutes, so I left them. My new tests don't depend on the number.

## Choices and differences from the plan
- The "expired" text has new wording in both languages, because "The 10 minutes are over" can't take any number.
- The page reads `/rules` once, so an open page keeps the old number until it is reloaded.
- The rules controller has its own module folder, so the layer rules cover it.
- I used the Playwright browser in separate, closed contexts. The web agent was no longer running, so I sent no message.

## Not proven
- If `seats` is blocked while a copy is still valid, the small own-seat queries could still use up the connections. Only a table lock does this; row locks don't block reads.
- A waitlist offer with an old copy has no test of its own. It uses the same query as a hold.
- The own-changes test proves that an old copy was in use at least once, not at every step.
- A native speaker should read the new Arabic sentences.
- DESIGN.md's "60 answers per second" for the seat map is from before this change and needs a new measurement.

## For the merge
- A dry run gives conflicts in `SPEC.md` with `refactoring` and most server branches. `fix-12-nul-byte` and `fix-8-sweep` also conflict in `events.controller.ts`. `fix-5-nginx` and `fix-12-database-user` merge cleanly.
- **Outside my task:** after Postgres kills a connection, the next request often gets a 500 too, because the pool hands out the dead connection (101 of 150 on the old code, 124 of 150 on mine).

**For AI_MISTAKES.md:** My test for "a failed query is not kept" killed the database connection. It passed alone but failed in the full check, for a different reason: the pool gave the dead connection to the next request. I found it by running the same steps 150 times on the old code. Now the test only cancels the query.

## Text for DECISIONS.md

&gt; **The seat map is shared for half a second**
&gt; **What:** each API keeps a copy of an event's seats for 0.5 seconds. Requests that arrive together wait for one query. The user's own seats are read fresh and laid over the copy.
&gt; **Options:** (a) a copy in each API, (b) a copy in Redis, (c) remove `mine` from the map, so that it is the same for everyone.
&gt; **Why (a):** it needs no extra part and keeps the API as the task describes it. (b) adds a network call for each map and fails together with Redis. (c) changes the API.
&gt; The copy is not cleared when a seat changes. The change can happen in the other API or in a worker, so clearing would need messages between them. Waiting half a second is simpler and can't be forgotten anywhere.
&gt; **Trade-off:** a seat can look free for up to 0.5 seconds after someone else took it. The hold request never uses the copy, so it still gives the right answer.

&gt; **The page gets the rule numbers from the API**
&gt; **What:** `GET /rules` returns the seat limit and the hold time from `config/rules.ts`. The page has no copy of them, also not in its texts.
&gt; **Options:** (a) a new endpoint, (b) more fields in `GET /events/:id`, (c) copies in the page.
&gt; **Why (a):** the numbers belong to the service, not to one event, and an existing test fixes the exact answer of `GET /events/:id`. With copies, a changed rule needs edits in several files, and a forgotten one shows a wrong number. It needs no `X-User-Id`, because the answer is the same for everyone.
&gt; **Trade-off:** one more request when the page opens, and no seats until it succeeds. An open page keeps the old numbers until it is loaded again. The longest name (50) is still a copy in the page.
```

</details>

**AI, 13:27:**

Fixes 10 and 11 are done. I'll review the seat map closely, because a copy that shows a user the wrong state would be easy to miss.

<details><summary><code>13:27</code> Bash: Review the server part of fixes 10 and 11</summary>

```
rtk proxy git diff 04e0c34..fix-11-rules-endpoint -- server/src server/eslint.config.mjs server/test | cat
```
Result:

```
diff --git a/server/eslint.config.mjs b/server/eslint.config.mjs
index 062f28f..6e2d69e 100644
--- a/server/eslint.config.mjs
+++ b/server/eslint.config.mjs
@@ -9,6 +9,7 @@ const MODULES = {
   'rate-limiting': [],
   account: [],
   health: [],
+  rules: [],
   holds: ['events', 'idempotency', 'rate-limiting'],
   waitlist: ['holds', 'events', 'rate-limiting'],
 };
diff --git a/server/src/api.module.ts b/server/src/api.module.ts
index 557bdfa..565fc89 100644
--- a/server/src/api.module.ts
+++ b/server/src/api.module.ts
@@ -9,12 +9,13 @@ import { EventsController } from './modules/events/presentation/events.controlle
 import { HealthController } from './modules/health/presentation/health.controller';
 import { HoldsModule } from './modules/holds/holds.module';
 import { HoldsController } from './modules/holds/presentation/holds.controller';
+import { RulesController } from './modules/rules/presentation/rules.controller';
 import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';
 import { WaitlistModule } from './modules/waitlist/waitlist.module';
 
 /** The controllers are listed here and not in their modules, because the worker uses the same modules without HTTP. */
 @Module({
   imports: [DatabaseModule, RedisModule, QueueModule, EventsModule, HoldsModule, WaitlistModule, AccountModule],
-  controllers: [HealthController, EventsController, HoldsController, AccountController, WaitlistController],
+  controllers: [HealthController, EventsController, HoldsController, AccountController, WaitlistController, RulesController],
 })
 export class ApiModule {}
diff --git a/server/src/config/rules.ts b/server/src/config/rules.ts
index 78a2a99..98fdf24 100644
--- a/server/src/config/rules.ts
+++ b/server/src/config/rules.ts
@@ -1,7 +1,7 @@
 /**
  * The numbers from the task's rules. Change a rule here.
- * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
- * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
+ * The page gets the seat limit and the hold time from GET /rules. Its only own copy is the length of a name,
+ * in web/shared/rules.ts.
  */
 export const MAX_USER_ID_LENGTH = 50;
 export const MAX_SEATS_PER_HOLD = 6;
diff --git a/server/src/modules/events/application/seat-map.service.ts b/server/src/modules/events/application/seat-map.service.ts
new file mode 100644
index 0000000..f53d657
--- /dev/null
+++ b/server/src/modules/events/application/seat-map.service.ts
@@ -0,0 +1,53 @@
+import { Inject, Injectable } from '@nestjs/common';
+import { eventNotFound } from '../../../common/domain-error';
+import { Database } from '../../../infrastructure/database/database';
+import type { SeatOnMap } from '../domain/seat';
+import { SeatRepository } from '../infrastructure/seat.repository';
+
+/** How old the shared part of a seat map can get. */
+const COPY_MS = 500;
+
+/**
+ * Every open page asks for the seat map every second, and it is almost the same for everyone. So each API reads
+ * it only once for all requests that come within half a second.
+ * Only for looking: holding a seat never uses this copy, it locks the seats and reads them again.
+ */
+@Injectable()
+export class SeatMapService {
+  /** A copy is in here from the moment its query starts, so requests that arrive meanwhile wait for the same one. */
+  private readonly copies = new Map<string, Promise<SeatOnMap[]>>();
+
[... 251 lines cut ...]
+test("someone else's change shows within 2 seconds", async () => {
+  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['free']);
+  await hold(eventId, uniqueId('omar'), ['B-4-7'], API_2);
+  const start = performance.now();
+  await waitUntil('the seat to look held', async () => {
+    const [status] = await seatsOf(sara, ['B-4-7']);
+    return { done: status === 'held', saw: status };
+  });
+  expect(performance.now() - start).toBeLessThan(2_000);
+});
+
+test('a query that failed is not kept', async () => {
+  const gate = await lockAllSeats();
+  try {
+    const failing = getMap(sara);
+    await waitUntilBlocked(db, { 'api-1': 1 });
+    // Only cancels the query. After a killed connection, the next request could fail for another reason: the
+    // connection pool can hand out the dead connection once more.
+    await db.query(
+      `SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
+    );
+    expect((await failing).status).toBeGreaterThanOrEqual(500);
+  } finally {
+    await gate.open();
+  }
+  expect((await getMap(sara)).status).toBe(200);
+});
+
+test('an event that does not exist is not kept either', async () => {
+  const existing = eventId;
+  eventId = uniqueId('later');
+  expect((await getMap(sara)).status).toBe(404);
+  await db.query(
+    `WITH event AS (INSERT INTO events (id, name, starts_at, timezone) SELECT $2, name, starts_at, timezone FROM events WHERE id = $1),
+          section AS (INSERT INTO sections (event_id, section) VALUES ($2, 'A'))
+     INSERT INTO seats (event_id, id, section, row, number) VALUES ($2, 'A-1-1', 'A', 1, 1)`,
+    [existing, eventId],
+  );
+  expect(await seatsOf(sara, ['A-1-1'])).toEqual(['free']);
+});
```

</details>

<details><summary><code>13:27</code> Bash: Review the page and documents of fixes 10 and 11, and read the last check</summary>

```
rtk proxy git diff 04e0c34..fix-11-rules-endpoint -- web SPEC.md README.md DESIGN.md | cat; echo "=== last check"; tail -8 /scratch/tasks
```
Result:

```
diff --git a/DESIGN.md b/DESIGN.md
index 5f31c04..00e8b25 100644
--- a/DESIGN.md
+++ b/DESIGN.md
@@ -33,7 +33,7 @@ I measured this with a 50,000-seat event on one 8-core computer that also ran th
 
 How I would fix them, in this order:
 
-1. **Seat map:** remove `mine` from it, because the page already knows the user's own seats from `/me`. Then the map is the same for everyone and can be cached for a second, for example in a CDN. After that, send only the changes, with server-sent events.
+1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user's own seats from `/me`. Then a CDN can send the same map to everyone. After that, send only the changes, with server-sent events.
 2. **Holds:** add a waiting room that lets people in only as fast as the database can serve them. Also look at the seat once without a lock, so a request for a seat that is already taken is refused before it has to wait.
 3. **Waitlist:** calculate places every few seconds instead of on every request, and show them as approximate.
 
diff --git a/README.md b/README.md
index 8748d0e..2a5a70e 100644
--- a/README.md
+++ b/README.md
@@ -117,7 +117,7 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 - **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
 - **After an offer expires,** the user can join again at the end of the line.
 - **Booked seats:** a user's own bookings show as booked in the seat map. `mine` means held by the user.
-- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` works without the header.
+- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` and `/rules` work without the header.
 - **`Idempotency-Key`:** 1 to 255 characters, otherwise 400.
 
 ## Known limits
@@ -136,7 +136,7 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 
 ## What I would do next
 
-1. Make the seat map the same for everyone, cache it, and send only the changes.
+1. Send only the changes of the seat map, instead of the whole map every second.
 2. Refuse a hold for a seat that is already taken before waiting for its lock.
 3. Add the alerts from DESIGN.md, first the one for double bookings.
 4. Add automated browser tests for hold, confirm, offers and Arabic.
diff --git a/SPEC.md b/SPEC.md
index 93fbb3d..26ca675 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -60,7 +60,7 @@ stateDiagram-v2
 
 - The locks give the right answer (a clean 409). The constraints are the safety net: if the code has a bug, Postgres refuses the write.
 - `needs_check` means "seats were released here and the waitlist has not been fully served yet".
-- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration.
+- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration. The page has no copy of the seat limit and the hold time: it gets both from `GET /rules`.
 - TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
 
 ## 3. Transactions
@@ -131,7 +131,9 @@ Choosing seats: the first run of neighbouring numbers in one row, otherwise the
 ### Reading
 
 - **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
+- **The map is shared:** an API reads the seats of an event at most about twice a second and gives this copy to everyone who asks. Requests that arrive together wait for the same query. After that it reads the seats of this user's own holds, old ones too, and lays them over the copy. So a user's own hold, confirm, cancel or expiry shows at once, and only other people's changes can be 0.5 seconds late. Holding a seat never looks at the copy.
 - **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
+- **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
 - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
 
 ## 4. How background work survives a crash
@@ -172,6 +174,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 - **Countdown:** each `/me` answer gives the server's time. The page counts from that and not from the computer's clock.
 - **Idempotency keys:** each press of Hold or Confirm gets a new key. If no answer came, or a 5xx or 429, pressing again for the same request sends the same key.
 - **Selection:** a selected seat that someone else takes leaves the selection by itself.
+- **Rules:** the page asks for `/rules` once, together with the event, and shows the seats only when it has both. If that fails, it shows the error and asks again a second later. It has no numbers of its own to fall back on. A page that is already open keeps its numbers until it is loaded again.
 - **Languages:** all texts are in one file, and TypeScript refuses a text that is missing in one language. Arabic sets `dir="rtl"` on the whole page. Seat ids are isolated as left to right.
 - **Expired holds:** a hold that runs out just disappears from `/me`. So the page remembers the last hold it saw and tells the user when it ran out.
 - **No answer:** after 10 seconds a request counts as failed, so one lost answer can't stop the updates.
@@ -185,4 +188,5 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 - **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
 - **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
 - **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
[... 370 lines cut ...]
   yourHold: 'حجزك المؤقت',
   offerTitle: 'خبر سار: توجد مقاعد لك من قائمة الانتظار!',
diff --git a/web/test/texts.test.ts b/web/test/texts.test.ts
index fe9f82e..3188326 100644
--- a/web/test/texts.test.ts
+++ b/web/test/texts.test.ts
@@ -61,3 +61,32 @@ test('every label is translated', () => {
     if (name !== 'otherLanguage') assert.match(show(label), ARABIC, name);
   }
 });
+
+test('the seat limit in the text comes from the API, with the right words for the number', () => {
+  assert.equal(texts.en.choose(6), 'Choose up to 6 free seats.');
+  assert.equal(texts.en.choose(1), 'Choose one free seat.');
+  assert.equal(texts.ar.choose(6), 'اختر حتى 6 مقاعد متاحة.');
+  assert.equal(texts.ar.choose(1), 'اختر مقعدًا واحدًا متاحًا.');
+  assert.equal(texts.ar.choose(2), 'اختر حتى مقعدين متاحين.');
+  assert.equal(texts.ar.choose(12), 'اختر حتى 12 مقعدًا متاحًا.');
+});
+
+test('the hold time in the text comes from the API too, and is left out if it is not known', () => {
+  const expired = (language: 'en' | 'ar', holdMinutes?: number) => explain(language, { code: 'HOLD_EXPIRED' }, holdMinutes);
+  assert.match(expired('en', 10), /A hold lasts 10 minutes\.$/);
+  assert.match(expired('en', 1), /A hold lasts 1 minute\.$/);
+  assert.match(expired('ar', 10), /مدة الحجز المؤقت 10 دقائق\.$/);
+  assert.match(expired('ar', 15), /مدة الحجز المؤقت 15 دقيقة\.$/);
+  assert.match(expired('ar', 2), /مدة الحجز المؤقت دقيقتان\.$/);
+  for (const language of ['en', 'ar'] as const) assert.doesNotMatch(expired(language), /\d|undefined/);
+});
+
+test('no text has a number of its own, so a changed rule can never be shown wrong', () => {
+  for (const language of ['en', 'ar'] as const) {
+    for (const [name, label] of Object.entries(texts[language])) {
+      if (typeof label === 'string') assert.doesNotMatch(label, /\d/, name);
+    }
+    const withoutNumbers = CODES.filter((code) => code !== 'RATE_LIMITED');
+    for (const code of withoutNumbers) assert.doesNotMatch(explain(language, { code }), /\d/, code);
+  }
+});
=== last check
```

</details>

*13:28: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

<details><summary><code>13:28</code> Bash: List the database indexes and the queries that search by user</summary>

```
grep -rnE "INDEX|PRIMARY KEY|UNIQUE" server/src --include=*.ts | cut -c1-260; echo "=== /me and other reads by user"; grep -rnE "user_id = \\$" server/src --include=*.ts | cut -c1-200
```
Result:

```
(eval):1: no matches found: --include=*.ts
=== /me and other reads by user
(eval):1: no matches found: --include=*.ts
```

</details>

<details><summary><code>13:28</code> Bash: See whether the running check has already copied the code</summary>

```
S=/scratch; cat $S/check.sh; echo "=== output so far"; cat /scratch/tasks | tail -20; echo "=== copy"; ls -la --time-sort=yes $S/run/merged 2>/dev/null | head -5 || ls -lat $S/run/merged | head -5; docker ps --format '{{.Names}} {{.Status}}' | grep '^sb-' | head -30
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
=== output so far
T2: the confirm won 22 runs, the expiry won 28
Test Suites: 24 passed, 24 total
Tests:       228 passed, 228 total
Time:        33.53 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 422;Double bookings (from the database) 0;95th percentile response time 511 ms;
Seats booked 423;Double bookings (from the database) 0;95th percentile response time 460 ms;
exit 0

[exited with code 0]
=== copy
sb-bgm-one-at-a-time-worker-1-1 Up 1 second
sb-bgm-one-at-a-time-worker-2-1 Up 1 second
sb-bgm-one-at-a-time-api-1-1 Up 1 second (healthy)
sb-bgm-one-at-a-time-api-2-1 Up 1 second (healthy)
sb-bgm-one-at-a-time-postgres-1 Up 3 seconds (healthy)
sb-bgm-one-at-a-time-redis-1 Up 3 seconds (healthy)
```

</details>

<details><summary><code>13:28</code> Bash: Preview the merge conflicts and read the end of the mistakes file</summary>

```
for b in fix-10-seat-map fix-11-rules-endpoint; do echo "== $b"; git merge-tree --write-tree --name-only refactoring $b | head -20; done; tail -30 AI_MISTAKES.md; grep -n "17 mistakes\|mistakes" README.md
```
Result:

```
== fix-10-seat-map
224cb0ebc301397a109662237fc86eff5a63960e
== fix-11-rules-endpoint
f621028798402fcd840fa191ad3a2c8a71b7b177
SPEC.md

Auto-merging DESIGN.md
Auto-merging README.md
Auto-merging SPEC.md
CONFLICT (content): Merge conflict in SPEC.md
Auto-merging server/src/config/rules.ts
Auto-merging web/shared/problems.ts
Auto-merging web/test/texts.test.ts

## 13. The spec said that all rule numbers were in one file, but two were not

- **What was wrong:** SPEC.md said that all numbers from the rules are in `rules.ts`. The 60 seconds of the rate limit and the 24 hours of the idempotency keys were written directly in other files. Someone changing a rule would have looked in the wrong place.
- **How it was found:** In phase 9, the AI wanted to repeat the sentence in the README and compared it with the code first.
- **Fix:** Both numbers are now in `rules.ts`. A comment there also says which numbers the page has its own copy of.

## 14. No test checked that the rate limit lasts a full minute

- **What was wrong:** The rate limit tests only wanted a `Retry-After` between 1 and 60 seconds. A limit of 10 requests per 30 seconds passed all of them, although R8 says one minute. In phase 5 the AI had checked a real minute by hand, but did not notice that no test covers it.
- **How it was found:** After moving the number to `rules.ts` in phase 9, the AI changed it to 30 in a copy of the project. All 9 rate limit tests still passed.
- **Fix:** The test now also checks that the wait is at least 60 seconds minus the time since the test started. With 30 seconds it fails.

## 15. A guess was reported as the cause of a slow measurement

- **What was wrong:** During the refactoring, the workers needed 3.5 seconds to release 250 overdue holds in one measurement and 1.3 to 2.0 in the next. The AI wrote that the first one was slow because the app had just started. It had not checked that.
- **How it was found:** After the next change, which only moved files, the slow result came back on an app that had been running for a while. So the AI measured how far apart the two workers do their checks. When both check at the same moment, the 250 holds take 2.7 to 3.0 seconds. When the checks are at least 0.14 seconds apart, they take 1.5 to 2.1.
- **Fix:** The baseline now gives both results with the real reason: each check takes at most 100 holds and then pauses for a second, so two workers in step do the same work and pause together. The code did not change yet. The planned change to this check now also removes the pause while there is more to do.

## 16. A test run reached the Redis of another project

- **What was wrong:** During the refactoring, an AI agent ran the first version of the settings test directly on the computer instead of in a container. That test starts the real programs without addresses. The settings check did not exist yet, so the programs used their default, `localhost`, where another project's Redis was listening. The queue library wrote one small key there.
- **How it was found:** The agent reported it. A look at that Redis, without changing anything, showed one key with two settings of the queue library and no data.
- **Fix:** Every program now stops before it connects to anything if an address is missing. The test also points at port 1, where nothing listens, in case that check is ever lost. Server tests now only run in containers.

## 17. After a rebuild, the page's requests went to the API

- **What was wrong:** nginx was put in front of the page and the API. Next.js and the APIs all listened on port 3000 inside Docker. Docker gives the address of a removed container to a new one, and nginx can use an old address for a second or two. So after a rebuild, API calls could reach Next.js, and requests for the page could reach an API.
- **How it was found:** The AI replaced the containers again and again while the proxy kept running, because mistakes 6 and 10 were about the same thing. It was found before the commit.
- **Fix:** Inside Docker, the page now listens on port 3001. At an old address nobody answers on that port, so a request can fail for a moment but never reaches the wrong program.
1 matches in 1 files:

148:0:
```

</details>

**AI, 13:28:**

Fixes 1 to 5 together pass: 228 server tests, 21 page tests, 0 double bookings. The index search failed because of zsh's globbing, so I'm repeating it.

<details><summary><code>13:28</code> Bash: List the database indexes and the queries that search by user</summary>

```
bash -c 'grep -rnE "INDEX|PRIMARY KEY|UNIQUE" server/src --include="*.ts" | cut -c1-280; echo "=== reads by user"; grep -rnE "user_id = " server/src --include="*.ts" | cut -c1-220'
```
Result:

```
server/src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts:6:    await db.query(`CREATE INDEX waitlist_entries_by_user ON waitlist_entries (user_id)`);
server/src/infrastructure/database/migrations/1798416000000-index-waitlist-by-user.ts:10:    await db.query(`DROP INDEX waitlist_entries_by_user`);
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:7:        id        text PRIMARY KEY,
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:19:        PRIMARY KEY (event_id, section)
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:29:        PRIMARY KEY (event_id, id),
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:35:        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:44:      CREATE UNIQUE INDEX one_waiting_entry_per_section
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:46:      CREATE INDEX waiting_entries_in_order
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:51:        id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:58:        CONSTRAINT one_offer_per_entry UNIQUE (waitlist_entry_id)
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:60:      CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHERE status = 'active';
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:61:      CREATE INDEX active_holds_by_expiry ON holds (expires_at) WHERE status = 'active';
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:69:        PRIMARY KEY (hold_id, seat_id),
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:72:      CREATE UNIQUE INDEX one_live_hold_per_seat ON hold_seats (event_id, seat_id) WHERE live;
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:75:        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:78:        CONSTRAINT one_booking_per_hold UNIQUE (hold_id)
server/src/infrastructure/database/migrations/1798243200000-create-schema.ts:90:        PRIMARY KEY (user_id, key)
server/src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts:6:    await db.query(`CREATE INDEX holds_by_user ON holds (user_id)`);
server/src/infrastructure/database/migrations/1798329600000-index-holds-by-user.ts:10:    await db.query(`DROP INDEX holds_by_user`);
server/src/modules/rate-limiting/infrastructure/sliding-window.ts:16:  local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
=== reads by user
server/src/modules/holds/infrastructure/hold.repository.ts:11:      `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
server/src/modules/holds/infrastructure/hold.repository.ts:51:       WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
server/src/modules/waitlist/infrastructure/waitlist.repository.ts:39:      `UPDATE waitlist_entries SET status = 'cancelled' WHERE id = $1 AND user_id = $2 AND status = 'waiting'`,
server/src/modules/waitlist/infrastructure/waitlist.repository.ts:47:    const [entry] = await tx.query(`SELECT status FROM waitlist_entries WHERE id = $1 AND user_id = $2`, [
server/src/modules/waitlist/infrastructure/waitlist.repository.ts:63:           SELECT 1 FROM holds h WHERE h.event_id = e.event_id AND h.user_id = e.user_id AND h.status = 'active')
server/src/modules/waitlist/infrastructure/waitlist.repository.ts:85:      `SELECT h.id FROM waitlist_entries e JOIN holds h ON h.event_id = e.event_id AND h.user_id = e.user_id
server/src/modules/idempotency/infrastructure/idempotency.repository.ts:30:      `SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
server/src/modules/idempotency/infrastructure/idempotency.repository.ts:37:    const saved = await tx.query(`SELECT 1 FROM idempotency_keys WHERE user_id = $1 AND key = $2`, [userId, key]);
server/src/modules/idempotency/infrastructure/idempotency.repository.ts:42:    await tx.query(`UPDATE idempotency_keys SET status_code = $3, body = $4 WHERE user_id = $1 AND key = $2`, [
server/src/modules/account/infrastructure/account.repository.ts:36:       FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
server/src/modules/account/infrastructure/account.repository.ts:46:       FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
server/src/modules/account/infrastructure/account.repository.ts:67:       WHERE e.user_id = $1 AND (e.status = 'waiting' OR (h.status IN ('active', 'expired') AND NOT EXISTS (
server/src/modules/account/infrastructure/account.repository.ts:69:         WHERE later.event_id = e.event_id AND later.user_id = e.user_id
server/src/modules/events/infrastructure/seat.repository.ts:13:              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
```

</details>

<details><summary><code>13:28</code> Bash: Look at the lines that conflict and the branch state</summary>

```
git show fix-11-rules-endpoint:SPEC.md | grep -n "The numbers (10 minutes" ; grep -n "The numbers (10 minutes\|config/rules.ts" SPEC.md README.md; sed -n 146,150p README.md; S=/scratch; git -C $S/wt/reads status --short; rtk proxy git log --oneline --first-parent -3
```
Result:

```
63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration. The page has no copy of the seat limit and the hold time: it gets both from `GET /rules`.
2 matches in 2 files:

README.md:91:| All numbers from the rules, such as 10 minutes and 6 seats | `config/rules....
SPEC.md:63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live i...
## Where the AI was wrong

I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 17 mistakes. The most useful ones:

- **It checked before locking.** The first draft of the spec looked for the user's active hold and only then locked the seats. Two requests from one user could then give the wrong error. Found by reviewing the draft, then confirmed with two database sessions.
ok0054c2d Record the decisions about timeouts and limits
4339439 Merge fix 4: limits for joining and confirming
93ef3b7 Merge fix 3: a limit in memory while Redis is down
```

</details>

**AI, 13:28:**

The index `holds_by_user` already exists, and `hold_seats` starts with `hold_id`, so the new query stays fast. I'll merge both fixes and resolve the one conflict in `SPEC.md`.

<details><summary><code>13:28</code> Bash: Merge fix 10 and start the merge of fix 11 on the local branch</summary>

```
git merge -q --no-ff fix-10-seat-map -m "Merge fix 10: one seat map query for everyone who asks at once

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && echo "fix 10 merged"; git merge --no-ff --no-commit fix-11-rules-endpoint 2>&1 | tail -3; echo "=== conflicts"; git diff --name-only --diff-filter=U | cat; rtk proxy git diff SPEC.md | cat
```
Result:

```
Auto-merging DESIGN.md
Auto-merging README.md
Auto-merging SPEC.md
fix 10 merged
Auto-merging web/shared/problems.ts
Auto-merging web/test/texts.test.ts
Automatic merge failed; fix conflicts and then commit the result.
=== conflicts
SPEC.md

--- Changes ---

diff --cc SPEC.md
index 8321119,26ca675..0000000
--- a/SPEC.md
+++ b/SPEC.md
@@@ -60,10 -60,8 +60,10 @@@ stateDiagram-v
  
  - The locks give the right answer (a clean 409). The constraints are the safety net: if the code has a bug, Postgres refuses the write.
  - `needs_check` means "seats were released here and the waitlist has not been fully served yet".
- - The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration.
+ - The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration. The page has no copy of the seat limit and the hold time: it gets both from `GET /rules`.
  - TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
 +- **Two database users.** Migrations run as `seats`, the owner of the tables. The API and the workers connect as `seats_app`, which can read and write rows but can't create, change or drop a table, and can't touch the `migrations` table.
 +- A migration creates `seats_app` without a password. The `migrate` container then sets the one from `APP_DATABASE_PASSWORD`. The passwords in `docker-compose.yml` are only for this local setup, where Postgres publishes no port. In production, both come from a secret store.
  
  ## 3. Transactions
  
@@@ -137,7 -133,8 +137,12 @@@ Choosing seats: the first run of neighb
  - **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
  - **The map is shared:** an API reads the seats of an event at most about twice a second and gives this copy to everyone who asks. Requests that arrive together wait for the same query. After that it reads the seats of this user's own holds, old ones too, and lays them over the copy. So a user's own hold, confirm, cancel or expiry shows at once, and only other people's changes can be 0.5 seconds late. Holding a seat never looks at the copy.
  - **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
++<<<<<<< HEAD
 +- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
++=======
+ - **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
+ - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
++>>>>>>> fix-11-rules-endpoint
  
  ## 4. How background work survives a crash
```

</details>

<details><summary><code>13:29</code> Bash: Finish the merge of fix 11 and record the decisions and the mistake</summary>

```
python3 - <<'EOF'
import re
p='SPEC.md'; s=open(p).read()
a=s.index('<<<<<<< HEAD\n'); b=s.index('>>>>>>> fix-11-rules-endpoint\n')+len('>>>>>>> fix-11-rules-endpoint\n')
block=s[a:b]
rules=[l for l in block.splitlines() if l.startswith('- **`GET /rules`:**')]; codes=[l for l in block.splitlines() if 'SERVER_BUSY' in l]
assert len(rules)==1 and len(codes)==1
s=s[:a]+rules[0]+'\n'+codes[0]+'\n'+s[b:]
open(p,'w').write(s)
EOF
bash -c 'grep -n "<<<<<<<\|=======\|>>>>>>>" SPEC.md; grep -n "GET /rules\|Extra error codes" SPEC.md | cut -c1-120
git add SPEC.md && git commit -q -m "Merge fix 11: the page gets its rule numbers from the API

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && echo merged'
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read(); m='## Smaller choices'
assert s.count(m)==1
s=s.replace(m,'''## 18. The seat map is shared for half a second

- **Question:** Every open page asks for the seat map every second, and each request read all seats of the event. How do we read them less often?
- **Decision:** Each API keeps a copy of an event's seats for 0.5 seconds, and requests that arrive together wait for one query. The user's own seats are read after that and laid over the copy.
- **Reason:** It needs no extra part and keeps the API as the task describes it, including `mine`.
- **Rejected:**
  - A copy in Redis: one more network call for each map, and it fails together with Redis.
  - Remove `mine`, so that the map is the same for everyone: this changes the API.
  - Clear the copy when a seat changes, for example when it becomes free: the change can happen in the other API or in a worker, so this needs messages between them. Waiting half a second is simpler and can't be forgotten anywhere.
- **Trade-off:** A seat can look free, or taken, for up to 0.5 seconds after someone else changed it. Holding a seat never uses the copy, so the answer is still right.
- **Source:** AI suggested, I accepted.

## 19. The page gets the rule numbers from the API

- **Question:** The page had its own copies of "6 seats" and "10 minutes". Where should it get them from?
- **Decision:** From a new endpoint, `GET /rules`, which returns the seat limit and the hold time from `config/rules.ts`. It needs no `X-User-Id`, because the answer is the same for everyone.
- **Reason:** Changing a rule is then one edit in one file. With copies, a forgotten one shows a wrong number.
- **Rejected:** More fields in `GET /events/:id`. The numbers belong to the service and not to one event, and the answer of that endpoint must stay the same.
- **Trade-off:** One more request when the page opens. An open page keeps the old numbers until it is loaded again.
- **Source:** AI suggested, I accepted.

'''+m)
open(p,'w').write(s)
p='AI_MISTAKES.md'; s=open(p).read().rstrip('\n')
s+='''

## 18. A new test failed for a reason it was not about

- **What was wrong:** The test "a query that failed is not kept" made the seat map query fail by closing its database connection. After that, the connection pool can hand the dead connection to the next request, which then fails too. So the test sometimes blamed the shared seat map for something else.
- **How it was found:** The test passed alone but failed in the full check. The AI repeated the same steps 150 times on the old code, without the shared map, and the next request often failed there too.
- **Fix:** The test now only cancels the query and keeps the connection. The pool's behaviour is older than this change and stays as it is: a request can fail once after Postgres closes a connection.
'''
open(p,'w').write(s)
p='README.md'; s=open(p).read(); assert s.count('has all 17 mistakes')==1
open(p,'w').write(s.replace('has all 17 mistakes','has all 18 mistakes'))
EOF
git add DECISIONS.md AI_MISTAKES.md README.md && git commit -q -m "Record the decisions about the seat map and the rule numbers, and mistake 18

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git status --short; rtk proxy git log --oneline --first-parent -4
```
Result:

```
63:- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`
140:- **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-
141:- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
merged
?? TASK.md
47c4721 Record the decisions about the seat map and the rule numbers, and mistake 18
8728a19 Merge fix 11: the page gets its rule numbers from the API
b28b3a7 Merge fix 10: one seat map query for everyone who asks at once
0054c2d Record the decisions about timeouts and limits
```

</details>

<details><summary><code>13:29</code> Bash: Run the full check with fixes 1 to 5, 10 and 11 together</summary>

```
LOAD=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: bdxqm1xdi. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>13:29</code> Bash: Update the plan's progress and check the page's error texts</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("merged into `refactoring`, the check of the merged code is running.\n","merged into `refactoring`. Fixes 1 to 5 together: 228 server and 21 page tests passed, load 422 and 423 booked, 0 double bookings, p95 511 and 460 ms (other agents were running).\n- [x] Fixes 10 and 11 (shared seat map, `GET /rules`): merged into `refactoring`, the check of the merged code is running.\n")
sub("fixes 7, 9, the NUL byte and 8 (background work); fixes 10 and 11 (seat map, rule numbers)\n","fixes 7, 9, the NUL byte and 8 (background work)\n")
sub("Please read numbers 9, 13 and 15 to 17.","Please read numbers 9, 13 and 15 to 19.")
sub("- [ ] Then: the protections","- [ ] For your review: a native speaker should read the new Arabic sentences (the seat limit and the hold time). If you change `HOLD_MINUTES` live, 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. After Postgres closes a connection, one more request can fail with a 500. This was so before the refactoring, and no fix is planned.\n- [ ] Then: the protections")
open(p,'w').write(s)
EOF
sed -n '/## Progress/,/^## [^P]/p' ~/.claude/plans/main-session-drafts/plan-for-review.md | head -40; cd /project && bash -c 'grep -n "SERVER_BUSY\|RATE_LIMITED" web/shared/problems.ts | cut -c1-200'
```
Result:

```
## Progress

- [x] Phase 0, branch `refactor-0-baseline`: 27 contract tests, now 177 server tests and 21 page tests, all pass. Merged into local `production`.
- [x] Phase 1, branch `refactor-1-move-files`: 30 files moved, only imports and start paths changed. All tests pass, median 95th percentile 294 ms, 0 double bookings. An update from the old version kept 5 of 5 saved answers and the waiting job. Merged into local `production`.
- [ ] You asked for several agents for everything that is left. `production` stays at phase 1. The result is collected on the local branch `refactoring`, for one review at the end.
- [x] Phases 2 to 4 (load script, linter, settings): merged into `refactoring`. 197 server tests and 21 page tests pass, 0 double bookings.
- [x] Phase 9 (web page, and the linter for it): merged into `refactoring`. The page's HTML is the same in 44 comparisons, and all 10 browser flows pass. Everything merged so far passes together: 197 server tests, 21 page tests, 0 double bookings.
- Speed: the median 95th percentile was 408 ms in that check (baseline 297), so I looked for the cause. The compiled code for the seat map, holds and confirms is the same as before, and the old version gets just as slow while other agents work on this computer. So these numbers say nothing about the code. I measure again when no agent is running, before you review.
- [x] Phases 5 to 8 (server core): merged into `refactoring` as one merge, because they build on each other. No test file changed. 197 server tests and 21 page tests pass, 0 double bookings. An update of a running old version kept 5 of 5 saved answers and the waiting job. With each protection behind T1 to T5 removed on purpose, the matching test fails.
- [x] Phase 10: merged into `refactoring`. ESLint checks the layers and which module may use which. I broke the rules in 16 ways, and all were noticed.
- [x] Fix 12, database user: merged into `refactoring`. The API and the workers can't change tables any more.
- [x] Fix 1 (timeouts): merged into `refactoring`. 216 server tests and 21 page tests pass, 0 double bookings.
- [x] Fix 5 (nginx in front of the page): merged into `refactoring`. 218 server tests and 21 page tests pass with everything merged so far. If port 3000 is in use, `WEB_PORT=3100` now belongs in a file named `.env`, because the tests and the load script need it too.
- [x] Fixes 2 to 4 (429 without a transaction, limit in memory without Redis, limits for joining and confirming): merged into `refactoring`. Fixes 1 to 5 together: 228 server and 21 page tests passed, load 422 and 423 booked, 0 double bookings, p95 511 and 460 ms (other agents were running).
- [x] Fixes 10 and 11 (shared seat map, `GET /rules`): merged into `refactoring`, the check of the merged code is running.
- [ ] Running now, one agent each: fix 6 (names per address); fixes 7, 9, the NUL byte and 8 (background work)
- [ ] For your review: DECISIONS.md speaks in your name. Please read numbers 9, 13 and 15 to 19. In `waitlist.test.ts`, 12 fixed names became new names for each run, because of the new limit of 20 joins. The title of an old test in `rate-limit.test.ts` still says "without a limit", which is no longer true.
- [ ] To measure at the end, with no agent running: the load runs were slower in the check of fix 5 alone (615 and 646 ms). The load script doesn't use the new port, so I don't expect a link, but it is not proven.
[1 lines about other projects on this computer removed]
- [ ] For your review: a native speaker should read the new Arabic sentences (the seat limit and the hold time). If you change `HOLD_MINUTES` live, 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. After Postgres closes a connection, one more request can fail with a 500. This was so before the refactoring, and no fix is planned.
- [ ] Then: the protections removed once more on the final code, speed with no agent running, and the last documents

**Baseline** (commit `fad69ee`, 8-core computer, `measure.js` in the scratchpad, after one warm-up run):
- 5 load runs: 425 to 454 seats booked, 0 double, median 95th percentile 297 ms (273 to 307), slowest answer 359 ms
- One `npm run load` in a new container: 484 booked, 0 double, 95th percentile 570 ms
- 250 overdue holds without jobs: 2.7 to 3.0 s when both workers sweep at the same moment, 1.5 to 2.1 s when they are at least 0.14 s apart (13 runs in phase 1). Which one you get is chance.
- 100 waiting: join 1.2 ms, `/me` 1.7 ms, 20 offers 57 ms. 30,000 waiting: 3.3 ms, 4.2 ms, 394 ms

## Decisions
26:    RATE_LIMITED: (problem) => `Too many tries. You can try again in ${wait('en', problem.waitSeconds)}.`,
35:    SERVER_BUSY: 'The server is very busy right now. Nothing was changed. Please try again in a moment.',
44:    RATE_LIMITED: (problem) => `محاولات كثيرة. يمكنك المحاولة مرة أخرى بعد ${wait('ar', problem.waitSeconds)}.`,
53:    SERVER_BUSY: 'الخادم مشغول جدًا الآن. لم يتغير شيء. حاول مرة أخرى بعد قليل.',
```

</details>

<details><summary><code>13:29</code> Bash: Read the places where the login note belongs</summary>

```
cat server/src/common/http/current-user.decorator.ts; bash -c 'grep -n "X-User-Id\|login\|log in\|authentic" README.md SPEC.md DESIGN.md DECISIONS.md | cut -c1-260'; grep -n -i -A12 "database user\|login" ~/.claude/plans/main-session-drafts/plan-for-review.md | sed -n 1,60p; sed -n 122,150p README.md
```
Result:

````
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
function decode(header: string): string {
  const bytes = Buffer.from(header, 'latin1');
  const text = bytes.toString('utf8');
  const typed = text.includes('\uFFFD') ? header : text;
  try {
    return decodeURIComponent(typed);
  } catch {
    return typed; // a stray %, for example "100%"
  }
}
README.md:121:- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` and `/rules` work without the header.
README.md:133:- **Payments, emails, real login and cloud deployment:** out of scope in the task.
SPEC.md:140:- **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
DECISIONS.md:111:## 10. Arabic names in the X-User-Id header
DECISIONS.md:208:- **Decision:** From a new endpoint, `GET /rules`, which returns the seat limit and the hold time from `config/rules.ts`. It needs no `X-User-Id`, because the answer is the same for everyone.
DECISIONS.md:227:| `X-User-Id` from curl | Raw Arabic also works and is the same user. A stray `%` is kept as typed |
17:- [x] Fix 12, database user: merged into `refactoring`. The API and the workers can't change tables any more.
18-- [x] Fix 1 (timeouts): merged into `refactoring`. 216 server tests and 21 page tests pass, 0 double bookings.
19-- [x] Fix 5 (nginx in front of the page): merged into `refactoring`. 218 server tests and 21 page tests pass with everything merged so far. If port 3000 is in use, `WEB_PORT=3100` now belongs in a file named `.env`, because the tests and the load script need it too.
20-- [x] Fixes 2 to 4 (429 without a transaction, limit in memory without Redis, limits for joining and confirming): merged into `refactoring`. Fixes 1 to 5 together: 228 server and 21 page tests passed, load 422 and 423 booked, 0 double bookings, p95 511 and 460 ms (other agents were running).
21-- [x] Fixes 10 and 11 (shared seat map, `GET /rules`): merged into `refactoring`, the check of the merged code is running.
22-- [ ] Running now, one agent each: fix 6 (names per address); fixes 7, 9, the NUL byte and 8 (background work)
23-- [ ] For your review: DECISIONS.md speaks in your name. Please read numbers 9, 13 and 15 to 19. In `waitlist.test.ts`, 12 fixed names became new names for each run, because of the new limit of 20 joins. The title of an old test in `rate-limit.test.ts` still says "without a limit", which is no longer true.
24-- [ ] To measure at the end, with no agent running: the load runs were slower in the check of fix 5 alone (615 and 646 ms). The load script doesn't use the new port, so I don't expect a link, but it is not proven.
[1 lines about other projects on this computer removed]
26-- [ ] For your review: a native speaker should read the new Arabic sentences (the seat limit and the hold time). If you change `HOLD_MINUTES` live, 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. After Postgres closes a connection, one more request can fail with a 500. This was so before the refactoring, and no fix is planned.
27-- [ ] Then: the protections removed once more on the final code, speed with no agent running, and the last documents
28-
29-**Baseline** (commit `fad69ee`, 8-core computer, `measure.js` in the scratchpad, after one warm-up run):
--
77:- **`X-User-Id` without login:** `user-id.ts:7` is already the only place that reads it.
78-
79-## Final folder tree
80-
81-```
82-server/src/
83-  main.api.ts  main.worker.ts  main.migrate.ts  api.module.ts
84-  config/          config.ts  rules.ts
85-  common/          domain-error.ts  is-uuid.ts
86-    http/          error.filter.ts  error-answer.ts  current-user.decorator.ts
87-  infrastructure/
88-    database/      database.module.ts  database.ts  database-options.ts  migrations/
89-    redis/         redis.module.ts
--
308:- Trade-off: it also hits offices and mobile networks that share one address. It doesn't replace a login. Off by default (question 1).
309-- Failing test: an API with the limit set to 3. The 4th name gets a 429, and the first 3 can go on.
310-- Files: `config.ts`, `rate-limiter.ts`, new `users-per-address.ts`, `proxy/default.conf`. Risk: a wrong value refuses real users.
311-- Commit: `Add an optional limit on names per address`
312-
313-**Fix 7. Delete old idempotency keys (issue 3)**
[... 11 lines cut ...]
357-
358-## Documents and setup
359-
360-- **README:** the rule-to-file table, known limits (Redis, slow Redis, database busy), "What I skipped" (old keys are deleted now), next steps, a new load output.
361-- **SPEC:** section 2 (path of `rules.ts`, `seats_app`), 3 (steps of create, confirm, join, serve), 4 (sweep), 5 (new tests), 6 (nginx instead of Next.js, seat map copy), 7 (limits that are gone).
362-- **DESIGN:** measure the "what breaks first" table again, and stay within 2 pages.
363-- **DECISIONS:** change D9 with its reason. New entries for the timeouts, names per address, limits for join and confirm, and the seat map copy.
364-- **AI_MISTAKES:** the stuck sweep is a real one. `SPEC.md:139` says the sweep goes on to the next item, but a stuck item never fails.
365-- **Dockerfile and compose:** new start paths, a `load` target, nginx on port 3000, the new settings, `seats_app`.
366-- **CI:** nothing to update, you asked for none. The linter and type check run inside `npm test`.
367-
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

1. Send only the changes of the seat map, instead of the whole map every second.
2. Refuse a hold for a seat that is already taken before waiting for its lock.
3. Add the alerts from DESIGN.md, first the one for double bookings.
4. Add automated browser tests for hold, confirm, offers and Arabic.
5. Delete old idempotency keys once a day.

## Where the AI was wrong

I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 18 mistakes. The most useful ones:

- **It checked before locking.** The first draft of the spec looked for the user's active hold and only then locked the seats. Two requests from one user could then give the wrong error. Found by reviewing the draft, then confirmed with two database sessions.
````

</details>

<details><summary><code>13:29</code> Bash: Add the login note and check that only one file reads the header</summary>

```
python3 - <<'EOF'
def edit(p,a,b):
    s=open(p).read(); assert s.count(a)==1,(p,s.count(a)); open(p,'w').write(s.replace(a,b))
edit('README.md','## Known limits\n\n','## Known limits\n\n- **No login:** the task uses `X-User-Id` as it is, so anyone can write any name in it and act as that user. A real login would replace one file, `server/src/common/http/current-user.decorator.ts`.\n')
edit('SPEC.md','- **Large groups** can wait','- **No login:** the API believes the `X-User-Id` header, as the task asks. Anyone can act as another user, and the limits per user only stop someone who keeps one name. All controllers get the user from `current-user.decorator.ts`, so that is the one place for a login.\n- **Large groups** can wait')
edit('server/src/common/http/current-user.decorator.ts',"/** The user's name from the X-User-Id header. */","/**\n * The user's name from the X-User-Id header. The task has no login, so anyone can send any name.\n * This is the only place that decides who the user is. A real login would go here.\n */")
EOF
bash -c 'echo "=== other readers of the header"; grep -rniE "x-user-id" server/src proxy | cut -c1-160'; rtk proxy git diff | cat; rtk proxy tail -5 /scratch/tasks
```
Result:

```
=== other readers of the header
server/src/modules/rules/presentation/rules.controller.ts:4:/** The rule numbers that the page shows. Needs no X-User-Id, because the answer is the same for eve
server/src/common/http/current-user.decorator.ts:7: * The user's name from the X-User-Id header. The task has no login, so anyone can send any name.
server/src/common/http/current-user.decorator.ts:11:  const userId = decode(context.switchToHttp().getRequest<Request>().header('x-user-id') ?? '').trim();
server/src/common/http/current-user.decorator.ts:14:  if (length === 0) throw invalidRequest('The X-User-Id header is required');
server/src/common/http/current-user.decorator.ts:15:  if (length > MAX_USER_ID_LENGTH) throw invalidRequest(`X-User-Id can have at most ${MAX_USER_ID_LENGTH} ch
server/src/common/http/current-user.decorator.ts:16:  if (/\p{Cc}/u.test(userId)) throw invalidRequest('X-User-Id contains a character that is not allowed');
diff --git a/README.md b/README.md
index 510d9c1..fef4ffb 100644
--- a/README.md
+++ b/README.md
@@ -123,6 +123,7 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 
 ## Known limits
 
+- **No login:** the task uses `X-User-Id` as it is, so anyone can write any name in it and act as that user. A real login would replace one file, `server/src/common/http/current-user.decorator.ts`.
 - **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
 - **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone.
 - **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
diff --git a/SPEC.md b/SPEC.md
index be2e7b9..006f554 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -190,6 +190,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 - **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
 - **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
 - **Slow Redis:** a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9).
+- **No login:** the API believes the `X-User-Id` header, as the task asks. Anyone can act as another user, and the limits per user only stop someone who keeps one name. All controllers get the user from `current-user.decorator.ts`, so that is the one place for a login.
 - **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
 - **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
 - **A seat can look free** for up to 0.5 seconds after someone else took it, because the map is shared. The hold request still gives the right answer.
diff --git a/server/src/common/http/current-user.decorator.ts b/server/src/common/http/current-user.decorator.ts
index a9ba062..0b25269 100644
--- a/server/src/common/http/current-user.decorator.ts
+++ b/server/src/common/http/current-user.decorator.ts
@@ -3,7 +3,10 @@ import type { Request } from 'express';
 import { invalidRequest } from '../domain-error';
 import { MAX_USER_ID_LENGTH } from '../../config/rules';
 
-/** The user's name from the X-User-Id header. */
+/**
+ * The user's name from the X-User-Id header. The task has no login, so anyone can send any name.
+ * This is the only place that decides who the user is. A real login would go here.
+ */
 export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
   const userId = decode(context.switchToHttp().getRequest<Request>().header('x-user-id') ?? '').trim();
   // [...text] counts letters. text.length would count some of them twice.
```

</details>

<details><summary><code>13:29</code> Bash: Commit the login note on the local branch</summary>

```
python3 - <<'EOF'
p='README.md'; s=open(p).read(); a='A real login would replace one file, `server/src/common/http/current-user.decorator.ts`.'
assert s.count(a)==1
open(p,'w').write(s.replace(a,'The API reads the header in one place only, `server/src/common/http/current-user.decorator.ts`. That is where a login would go.'))
EOF
git add README.md SPEC.md server/src/common/http/current-user.decorator.ts && git commit -q -m "Say that there is no login, and where one would go

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -1; git status --short
```
Result:

```
feb5c66 Say that there is no login, and where one would go
?? TASK.md
```

</details>

**AI, 13:29:**

Fixes 10 and 11 are reviewed and merged into the local `refactoring` branch, and the login note (the rest of fix 12) is written. The full check of the merged code is running now. On their own branches, both fixes passed all tests with 0 double bookings.

**Fixes 1 to 5 together** passed before this merge: 228 server tests, 21 page tests, and 0 double bookings in both load runs.

| Fix | Before | Now |
|---|---|---|
| 10: seat map | Every request read all seats of the event | Each API reads them about twice a second and shares the result. With 1,000 users at once, the APIs and Postgres each need 35 to 47% less processor time |
| 11: rule numbers | The page had its own "6 seats" and "10 minutes" | The page gets both from the new `GET /rules` |

**Your question about seats becoming free:** the shared copy is not cleared then, it expires after 0.5 seconds. A user's own changes show at once. Holding a seat never uses the copy, so a hold always gets the right answer.

**For your live change of `HOLD_MINUTES`:**
- It is now one edit in `server/src/config/rules.ts`. With 15 minutes, the countdown and the texts in both languages were right in a real browser.
- A page that is already open keeps the old number until you reload it.
- Three older tests then fail (in `holds`, `expiry` and `waitlist`), because they check the task's 10 minutes. That is expected, so mention it before someone asks.

**Also new**
- **Mistake 18** is in `AI_MISTAKES.md`: a new test closed a database connection and then sometimes failed for a reason it was not about.
- **An older weakness showed up there:** after Postgres closes a connection, one more request can fail with a 500. The plan has no fix for it, so I left it as it is.
- **Please have a native speaker read** the new Arabic sentences about the seat limit and the hold time.

`★ Insight ─────────────────────────────────────`
- The order of the two reads makes the shared map safe: first the copy, then the user's own seats. The other way round, an older copy could hide a hold the user has just made.
- The second read covers every seat the user has **ever** held, not only the current hold. Otherwise a seat they just cancelled would still look taken for half a second.
`─────────────────────────────────────────────────`

Two agents are still working: one on fix 6 (names per address), the other on fixes 7, 8, 9 and the NUL character. After that comes the final round with no agent running.

<details><summary><code>13:30</code> Bash: Read the check's result and see where the two agents are</summary>

```
cat /scratch/tasks; S=/scratch; for w in background requests; do echo "== $w: $(git -C $S/wt/$w branch --show-current)"; git -C $S/wt/$w log --oneline -3 | cat; git -C $S/wt/$w status --short | head; done
```
Result:

```
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 26 passed, 26 total
Tests:       235 passed, 235 total
Time:        29.662 s
ℹ tests 24 ℹ pass 24 ℹ fail 0 
Seats booked 373;Double bookings (from the database) 0;95th percentile response time 401 ms;
Seats booked 402;Double bookings (from the database) 0;95th percentile response time 425 ms;
exit 0

[exited with code 0]
== background: fix-8-sweep
cba3ce2 Correct the cost of the sweep in DESIGN.md
b865a9c Let the sweep continue past a stuck hold
0cc7ebe Test a reused key without the lock limit
ok== requests: fix-6-names-per-address
0054c2d Record the decisions about timeouts and limits
8b1b6dd Limit joining and confirming
77cb517 Prepare the rate limiter for more than one kind of request
ok
```

</details>

<details><summary><code>13:30</code> Bash: Update the plan's progress and preview the merge of the background fixes</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
a="(shared seat map, `GET /rules`): merged into `refactoring`, the check of the merged code is running.\n"
assert s.count(a)==1
s=s.replace(a,"(shared seat map, `GET /rules`): merged into `refactoring`. Everything merged so far passes together: 235 server and 24 page tests, load 373 and 402 booked, 0 double bookings, p95 401 and 425 ms (other agents were running).\n- [x] Fix 12, login note: README, SPEC and `current-user.decorator.ts` say that there is no login and where one would go.\n")
open(p,'w').write(s)
EOF
cd /project && rtk proxy git log --oneline 04e0c34..fix-8-sweep | cat; echo; git merge-tree --write-tree --name-only refactoring fix-8-sweep | head -20
```
Result:

```
cba3ce2 Correct the cost of the sweep in DESIGN.md
b865a9c Let the sweep continue past a stuck hold
0cc7ebe Test a reused key without the lock limit
31d5299 Merge the timeouts of fix 1 into the sweep's branch
569b3af Answer 404 for an event id with a NUL character
ad0c21e Read the waitlist in small groups
dcafd64 Delete idempotency keys after 24 hours
f5c284e Limit how long a request can wait for the database

7c3471659c98058f85cc8a9303e1694f9e9b7447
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
[This command modified 1 file you've previously read: ../../../.claude/plans/main-session-drafts/plan-for-review.md. Call Read before editing.]
```

</details>

**AI, 13:30:**

Everything merged so far passes together: 235 server tests, 24 page tests, and 0 double bookings in both load runs. The slowest 5% of answers took longer than 401 ms in one run and 425 ms in the other. Other agents were using the computer, so I'll measure the speed properly at the end.

- **Fixes 7, 8, 9 and the NUL character:** all committed on their own branches, but the agent hasn't sent its final report yet. I'll review them when it does. The merge has conflicts in three files (`SPEC.md`, `database-options.ts` and `events.controller.ts`), which I'll resolve by hand.
- **Fix 6 (names per address):** still in progress, nothing committed yet.

Nothing is needed from you right now.

<details><summary><code>13:32</code> Report of an agent</summary>

```
**Task:** fixes 7 and 9, the NUL byte part of fix 12, and fix 8, stacked on `refactor-10-layers`. All four are done and committed. The last full check passed on everything except the final docs-only commit.

## Branches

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

## Full checks with LOAD=1
All 21 page tests passed each time, with 0 double bookings.

| Fix | Server tests | Booked in two load runs | p95 |
|---|---|---|---|
| 7 | 199 | 410, 395 | 1067, 491 ms |
| 9 | 201 | 386, 380 | 467, 432 ms |
| NUL byte | 205 | 419, 387 | 485, 446 ms |
| 8 (with fix 1) | 210 | 430, 399 | 677, 476 ms |

## Failures seen before each fix
- **Fix 7:** `Waited 10 seconds for: the key "25:00" to be deleted. Last seen: ["23:59","24:00","25:00"]`
- **Fix 9:** the repository returned 980 people too many (1,000 instead of 20).
- **NUL byte:** `Expected: 404, Received: 500`, four times.
- **Fix 8:** `Expected: "ended", Received: "still active"` after 3 s.

I also broke the code in copies, and the matching test failed each time: without `SKIP LOCKED`, without the second waitlist group, and with one sweep item at a time.

## Measurements
- **100,000 old keys:** all gone after 50 s. Requests had a median of 1.0 ms and a p95 of 1.7 ms during the delete, against 1.1 and 2.3 ms with nothing to delete. One delete of 1,000 keys took 11 ms, or 3 ms in a table of 1 million. With nothing old it took 0.09 ms.
- **20 offers with 30,000 waiting:** 48 to 50 ms (394 ms in the plan's baseline).
- **250 overdue holds, before:** 2.8 to 3.1 s in 10 runs.
- **250 overdue holds, after:** 0.62 to 0.75 s in 11 of 12 runs, and 1.19 s once. The full check gave 0.66, 1.20 and 1.18 s.
- **Connections:** no item needs two at once. The code opens its transactions one after the other. With 30 stuck holds, each worker used at most 10 connections, and none timed out waiting for one.
- **Clean stop:** I stopped both workers with about 2,700 holds left. They took 83 and 77 ms and logged no errors. After a restart all 3,000 holds ended and no seat stayed held.

## Choices and differences from the plan
- **Fix 9** reads the first 20 again instead of continuing after the last `seq`. People who left or got a hold are no longer in the result, so nobody is skipped and no position has to be remembered.
- **Fix 7** needed `IdempotencyRepository` in the exports of `idempotency.module.ts`. That line is in the "requests" agent's area.
- **The reused-key test** first used a real request. With fix 1's 3 s lock limit that could get close on a busy computer, so `0cc7ebe` locks the key row directly. It no longer checks the replayed answer.
- **After 100 holds** the next sweep starts at once only if at least one hold worked. Otherwise a broken database would be asked without a pause.

## Not proven, or worth knowing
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

## Text for DECISIONS.md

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

## Text for AI_MISTAKES.md

**A stuck hold stopped both workers.** SPEC.md said that if one item fails, the sweep goes on to the next. The code did that for errors, but a locked row doesn't fail, it only waits, and the sweep handled one item at a time. So one stuck hold stopped the sweep in both workers, and another hold was still active 5 seconds after its expiry. The tests didn't notice, because none of them had a stuck item. Found during the analysis for the refactoring, by trying it on a temporary stack. Fixed with a 3-second limit for locks and five items at a time. A new test locks one hold and expects another one to end within 3 seconds.
```

</details>

**AI, 13:32:**

Fixes 7, 8, 9 and the NUL character are finished. Fix 8 changes how both workers use their database connections, so I'm reading that code before merging.

<details><summary><code>13:32</code> Bash: Review the code of fixes 7, 8, 9 and the NUL character</summary>

```
B=$(git merge-base refactoring fix-8-sweep); echo "base $B"; rtk proxy git diff f5c284e..fix-8-sweep -- server/src | cat; echo "=== whole files"; git show fix-8-sweep:server/src/worker/sweep.ts
```
Result:

```
base f5c284efe4518c5e6fe81008b733615bf8cfd68c
diff --git a/server/src/common/http/event-id.decorator.ts b/server/src/common/http/event-id.decorator.ts
new file mode 100644
index 0000000..2a5d15a
--- /dev/null
+++ b/server/src/common/http/event-id.decorator.ts
@@ -0,0 +1,10 @@
+import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
+import type { Request } from 'express';
+import { eventNotFound } from '../domain-error';
+
+/** The event id from the address. Postgres refuses text with a NUL character, so no event can have such an id. */
+export const EventId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
+  const { eventId } = context.switchToHttp().getRequest<Request<{ eventId: string }>>().params;
+  if (eventId.includes('\0')) throw eventNotFound();
+  return eventId;
+});
diff --git a/server/src/infrastructure/database/database-options.ts b/server/src/infrastructure/database/database-options.ts
index 50716c2..471a377 100644
--- a/server/src/infrastructure/database/database-options.ts
+++ b/server/src/infrastructure/database/database-options.ts
@@ -2,6 +2,7 @@ import type { DataSourceOptions } from 'typeorm';
 import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
 import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
 import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';
+import { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';
 
 /**
  * How long the API and the workers wait for the database, in milliseconds. Without this, a few requests for one
@@ -24,7 +25,12 @@ export function databaseOptions(
     url: databaseUrl,
     synchronize: false, // tables only change through migrations
     migrationsRun: false, // migrations only run in the "migrate" container
-    migrations: [CreateSchema1798243200000, IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000],
+    migrations: [
+      CreateSchema1798243200000,
+      IndexHoldsByUser1798329600000,
+      IndexWaitlistByUser1798416000000,
+      IndexIdempotencyKeysByAge1798588800000,
+    ],
     poolSize: 10,
     extra: {
       application_name: applicationName,
diff --git a/server/src/infrastructure/database/migrations/1798588800000-index-idempotency-keys-by-age.ts b/server/src/infrastructure/database/migrations/1798588800000-index-idempotency-keys-by-age.ts
new file mode 100644
index 0000000..525bde5
--- /dev/null
+++ b/server/src/infrastructure/database/migrations/1798588800000-index-idempotency-keys-by-age.ts
@@ -0,0 +1,12 @@
+import type { MigrationInterface, QueryRunner } from 'typeorm';
+
+/** The workers look for keys that are more than 24 hours old, every second. */
+export class IndexIdempotencyKeysByAge1798588800000 implements MigrationInterface {
+  async up(db: QueryRunner): Promise<void> {
+    await db.query(`CREATE INDEX idempotency_keys_by_age ON idempotency_keys (created_at)`);
+  }
+
+  async down(db: QueryRunner): Promise<void> {
+    await db.query(`DROP INDEX idempotency_keys_by_age`);
+  }
+}
diff --git a/server/src/modules/events/presentation/events.controller.ts b/server/src/modules/events/presentation/events.controller.ts
index 529c4e4..4bc4123 100644
--- a/server/src/modules/events/presentation/events.controller.ts
+++ b/server/src/modules/events/presentation/events.controller.ts
@@ -1,6 +1,7 @@
-import { Controller, Get, Inject, Param } from '@nestjs/common';
+import { Controller, Get, Inject } from '@nestjs/common';
 import { eventNotFound } from '../../../common/domain-error';
 import { UserId } from '../../../common/http/current-user.decorator';
[... 360 lines cut ...]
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
```

</details>

<details><summary><code>13:32</code> Bash: Review the tests and documents of these fixes</summary>

```
rtk proxy git diff f5c284e..fix-8-sweep -- server/test SPEC.md README.md DESIGN.md docker-compose.yml | cat
```
Result:

```
diff --git a/DESIGN.md b/DESIGN.md
index 5f31c04..6150169 100644
--- a/DESIGN.md
+++ b/DESIGN.md
@@ -58,4 +58,4 @@ BullMQ could have been the only thing that starts expiries and offers. It is sim
 
 So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker locks the row and checks its status before doing anything. That check is what makes each piece of work happen exactly once, not the queue.
 
-The cost is one small query per worker every second, and up to about a second of delay when a job is lost.
+The cost is three small queries per worker every second, and up to about a second of delay when a job is lost.
diff --git a/README.md b/README.md
index 8748d0e..fb82689 100644
--- a/README.md
+++ b/README.md
@@ -131,7 +131,6 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 
 - **Payments, emails, real login and cloud deployment:** out of scope in the task.
 - **Automated browser tests:** the page's logic has tests, but the page itself was checked by hand in a real browser. I spent the time on the race conditions, because those rules matter most.
-- **Deleting old idempotency keys:** they are ignored after 24 hours but stay in the table.
 - **Metrics and alerts:** described in DESIGN.md, but not built.
 
 ## What I would do next
@@ -140,7 +139,6 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 2. Refuse a hold for a seat that is already taken before waiting for its lock.
 3. Add the alerts from DESIGN.md, first the one for double bookings.
 4. Add automated browser tests for hold, confirm, offers and Arabic.
-5. Delete old idempotency keys once a day.
 
 ## Where the AI was wrong
 
diff --git a/SPEC.md b/SPEC.md
index fec489b..fcbdcb8 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -124,7 +124,7 @@ Each round is one transaction and makes **at most one offer**. Two workers that
 0. Expire any overdue holds of users waiting in this section, each in its own transaction. Otherwise a person could be skipped because of a hold that is already over.
 1. Lock the section. If `needs_check` is false, stop. The lock also makes a release wait until this round is over, so step 5 can't clear a `needs_check` that a release has just set.
 2. Lock the section's `free` and `releasing` seats.
-3. Go through the waiting entries by `seq`, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry.
+3. Go through the waiting entries by `seq`, 20 at a time, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry. If a whole group is gone, read the first 20 again: the people who left or got a hold are no longer among them.
 4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
 5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.
 
@@ -135,10 +135,17 @@ Choosing seats: the first run of neighbouring numbers in one row, otherwise the
 - **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
 - **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
 - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
+- **Event ids:** an id with a NUL character gets a 404 `EVENT_NOT_FOUND` before anything else happens, because Postgres can't store such a text. Through nginx it is a 400 from nginx itself.
 
 ## 4. How background work survives a crash
 
-Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next. A lock that it doesn't get within 3 s counts as a failure too, so a stuck row can't stop a worker. The next sweep tries again.
+Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds up to 100 overdue holds and all sections with `needs_check`, and runs the same functions as the jobs. If it found 100 holds, there are probably more, so the next sweep starts at once.
+
+- **Five at a time:** a sweep works on up to 5 items at once. With the 5 jobs that a worker can run, that is one database connection for each of its 10, because an item needs only one at a time.
+- **In random order,** so that two workers rarely wait for the same item. If they do, the second one stops at the status check.
+- **A failed item** is logged, and the others go on. The next sweep tries it again. A lock that it doesn't get within 3 s counts as a failure too. So a stuck item uses one of the five places for 3 s, and the other items go on in the other places. Only if more than five items are stuck do the others have to wait for a place.
+
+The sweep also deletes idempotency keys that are more than 24 hours old, at most 1,000 each time. The limit is the same as for reusing a key (section 3), so a key never disappears while it still protects a request. It skips a key that a request is using right now.
 
 | The crash happens | What Postgres holds | Who finishes the work |
 |---|---|---|
@@ -187,4 +194,3 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 - **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
 - **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
 - **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
-- **Old idempotency keys** are never deleted, only reused.
diff --git a/server/test/event-id.test.ts b/server/test/event-id.test.ts
new file mode 100644
index 0000000..d2c338d
[... 160 lines cut ...]
diff --git a/server/test/sweep.test.ts b/server/test/sweep.test.ts
new file mode 100644
index 0000000..ec2dad1
--- /dev/null
+++ b/server/test/sweep.test.ts
@@ -0,0 +1,34 @@
+import { setTimeout as pause } from 'node:timers/promises';
+import type { Pool } from 'pg';
+import { findProblems } from './support/consistency';
+import { connect, newEvent, uniqueId } from './support/db';
+import { closeGate } from './support/gate';
+import { hold, holdStatus, waitUntilEnded } from './support/holds';
+
+test('one stuck hold does not keep the sweep from the others', async () => {
+  const db: Pool = connect();
+  try {
+    const eventId = await newEvent(db);
+    const [stuck, other] = await Promise.all(
+      ['A-1-1', 'B-1-1'].map(async (seat) => (await hold(eventId, uniqueId('user'), [seat])).body.holdId as string),
+    );
+    // Whoever ends the hold on A-1-1 needs this lock first.
+    const gate = await closeGate(db, `SELECT 1 FROM sections WHERE event_id = $1 AND section = 'A' FOR UPDATE`, [eventId]);
+    try {
+      // Both are overdue from the same moment on, and the stuck one is older. Their jobs are still 10 minutes away.
+      await db.query(
+        `UPDATE holds SET expires_at = now() - CASE id WHEN $2::uuid THEN interval '2 s' ELSE interval '1 s' END WHERE event_id = $1`,
+        [eventId, stuck],
+      );
+      const ended = await Promise.race([waitUntilEnded(db, other!).then(() => 'ended'), pause(3_000, 'still active')]);
+      expect(ended).toBe('ended');
+      expect(await holdStatus(db, stuck!)).toBe('active');
+    } finally {
+      await gate.open();
+    }
+    await waitUntilEnded(db, stuck!);
+    expect(await findProblems(db, eventId)).toEqual([]);
+  } finally {
+    await db.end();
+  }
+});
```

</details>

<details><summary><code>13:33</code> Bash: Start merging fix 7 and show its conflicts</summary>

```
git merge --no-ff --no-commit fix-7-old-keys 2>&1 | grep -v "^Auto" ; git diff --name-only --diff-filter=U | cat; bash -c 'for f in $(git diff --name-only --diff-filter=U); do echo "##### $f"; grep -n -A40 "^<<<<<<<" $f | sed "/>>>>>>>/q"; done' | cut -c1-420
```
Result:

```
CONFLICT (content): Merge conflict in SPEC.md
CONFLICT (content): Merge conflict in server/src/infrastructure/database/database-options.ts
SPEC.md
server/src/infrastructure/database/database-options.ts

--- Changes ---

##### SPEC.md
198:<<<<<<< HEAD
199-- **A seat can look free** for up to 0.5 seconds after someone else took it, because the map is shared. The hold request still gives the right answer.
200-- **Old idempotency keys** are never deleted, only reused.
201-=======
202->>>>>>> fix-7-old-keys
##### server/src/infrastructure/database/database-options.ts
5:<<<<<<< HEAD
6-import { CreateAppUser1798502400000 } from './migrations/1798502400000-create-app-user';
7-
8-/**
9- * How long the API and the workers wait for the database, in milliseconds. Without this, a few requests for one
10- * stuck seat would use every connection and stop everyone else. Migrations have no limits, because they can take long.
11- */
12-export const SERVICE_LIMITS = {
13-  connectionTimeoutMillis: 5_000, // for a free connection
14-  lock_timeout: 3_000,
15-  statement_timeout: 5_000,
16-};
17-=======
18-import { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';
19->>>>>>> fix-7-old-keys
```

</details>

<details><summary><code>13:33</code> Bash: Resolve the two conflicts and check the result</summary>

```
python3 - <<'EOF'
p='server/src/infrastructure/database/database-options.ts'; s=open(p).read()
imp="import { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';\n"
s=s.replace("=======\n"+imp+">>>>>>> fix-7-old-keys\n","").replace("<<<<<<< HEAD\n","")
u="import { CreateAppUser1798502400000 } from './migrations/1798502400000-create-app-user';\n"
assert s.count(u)==1; s=s.replace(u,u+imp); open(p,'w').write(s)
p='SPEC.md'; s=open(p).read()
s=s.replace("<<<<<<< HEAD\n","").replace("- **Old idempotency keys** are never deleted, only reused.\n","").replace("=======\n>>>>>>> fix-7-old-keys\n","")
open(p,'w').write(s)
EOF
cat server/src/infrastructure/database/database-options.ts; bash -c 'grep -n "<<<<<<<\|=======\|>>>>>>>\|Old idempotency" SPEC.md server/src/infrastructure/database/database-options.ts; cat server/src/infrastructure/database/migrations/1798502400000*.ts | head -50'; sed -n 185,205p SPEC.md
```
Result:

```
import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';
import { CreateAppUser1798502400000 } from './migrations/1798502400000-create-app-user';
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
      CreateAppUser1798502400000,
=======
      IndexIdempotencyKeysByAge1798588800000,
>>>>>>> fix-7-old-keys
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
server/src/infrastructure/database/database-options.ts:34:=======
server/src/infrastructure/database/database-options.ts:36:>>>>>>> fix-7-old-keys
import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The API and the workers connect as seats_app. It can read and write rows, but not change tables.
 * It can't log in until main.migrate.ts gives it a password.
 */
export class CreateAppUser1798502400000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      -- A role belongs to the whole server, so another database may already have made it.
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'seats_app') THEN
          CREATE ROLE seats_app LOGIN;
        END IF;
      END $$;

      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO seats_app;
      REVOKE ALL ON migrations FROM seats_app;

      -- The same for the tables that later migrations create.
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seats_app;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM seats_app;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM seats_app;

      DO $$ BEGIN
        DROP ROLE seats_app;
      EXCEPTION WHEN dependent_objects_still_exist THEN
        RAISE NOTICE 'seats_app stays, because another database still uses it';
      END $$;
    `);
  }
}
- **Expired holds:** a hold that runs out just disappears from `/me`. So the page remembers the last hold it saw and tells the user when it ran out.
- **No answer:** after 10 seconds a request counts as failed, so one lost answer can't stop the updates.
- **Tests:** the time display, the countdown, the texts, the keys and the expiry notice have automatic tests. The page itself is checked by hand in a browser.

## 7. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9).
- **No login:** the API believes the `X-User-Id` header, as the task asks. Anyone can act as another user, and the limits per user only stop someone who keeps one name. All controllers get the user from `current-user.decorator.ts`, so that is the one place for a login.
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **A seat can look free** for up to 0.5 seconds after someone else took it, because the map is shared. The hold request still gives the right answer.
```

</details>

**AI, 13:33:**

`seats_app` may delete rows, so the workers can remove old keys. A second conflict in the list of migrations is still open, so I'm resolving that and merging the other three fixes.

<details><summary><code>13:33</code> Bash: Finish fix 7, merge fix 9 and start the merge of the NUL character fix</summary>

```
cat > /scratch/merge-bg.sh <<'EOF'
set -e
T="Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
f=server/src/infrastructure/database/database-options.ts
sed -i -e '/^=======$/d' -e '/^>>>>>>> fix-7-old-keys$/d' $f
! grep -nE '^(<<<<<<<|=======|>>>>>>>)' $f SPEC.md
git add $f SPEC.md && git commit -q -m "Merge fix 7: delete old idempotency keys

$T"
git merge -q --no-ff fix-9-small-groups -m "Merge fix 9: read the waitlist in small groups

$T" && echo "fix 9 merged"
git merge --no-ff --no-commit fix-12-nul-byte 2>&1 | grep -v '^Auto' || true
for c in $(git diff --name-only --diff-filter=U); do echo "##### $c"; awk '/^<<<<<<</{p=1} p{print FNR": "$0} /^>>>>>>>/{p=0}' $c | cut -c1-300; done
EOF
bash /scratch/merge-bg.sh
```
Result:

```
Auto-merging SPEC.md
fix 9 merged
CONFLICT (content): Merge conflict in SPEC.md
CONFLICT (content): Merge conflict in server/src/modules/events/presentation/events.controller.ts
##### SPEC.md
140: <<<<<<< HEAD
141: - **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
142: - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
143: =======
144: - **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.
145: - **Event ids:** an id with a NUL character gets a 404 `EVENT_NOT_FOUND` before anything else happens, because Postgres can't store such a text. Through nginx it is a 400 from nginx itself.
146: >>>>>>> fix-12-nul-byte
##### server/src/modules/events/presentation/events.controller.ts
26: <<<<<<< HEAD
27:   seatMap(@UserId() userId: string, @Param('eventId') eventId: string): Promise<SeatOnMap[]> {
28:     return this.seatMaps.getSeatMap(eventId, userId);
29: =======
30:   async seatMap(@UserId() userId: string, @EventId() eventId: string): Promise<SeatOnMap[]> {
31:     const seats = await this.seats.findSeatMap(this.db, eventId, userId);
32:     if (seats.length === 0) throw eventNotFound();
33:     return seats;
34: >>>>>>> fix-12-nul-byte
```

</details>

<details><summary><code>13:33</code> Bash: Finish the NUL character merge and start merging fix 8</summary>

```
python3 - <<'EOF'
import re
def resolve(p, pick):
    s=open(p).read()
    s,n=re.subn(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', lambda m: pick(m[1],m[2]), s, flags=re.S)
    assert n==1,(p,n); open(p,'w').write(s)
resolve('SPEC.md', lambda a,b: a+[l+'\n' for l in b.splitlines() if l.startswith('- **Event ids:**')][0])
resolve('server/src/modules/events/presentation/events.controller.ts', lambda a,b: a.replace("@Param('eventId')",'@EventId()'))
EOF
cat server/src/modules/events/presentation/events.controller.ts; cat > /scratch/merge-bg2.sh <<'EOF'
set -e
T="Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
! grep -rnE '^(<<<<<<<|=======$|>>>>>>>)' SPEC.md server/src
git add SPEC.md server/src && git commit -q -m "Merge the NUL character part of fix 12

$T"
git merge --no-ff --no-commit fix-8-sweep 2>&1 | grep -v '^Auto' || true
for c in $(git diff --name-only --diff-filter=U); do echo "##### $c"; awk '/^<<<<<<</{p=1} p{print FNR": "$0} /^>>>>>>>/{p=0}' $c; done
git diff --cached --stat | cat
EOF
bash /scratch/merge-bg2.sh
```
Result:

```
import { Controller, Get, Inject } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';
import { EventId } from '../../../common/http/event-id.decorator';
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
  async event(@UserId() _userId: string, @EventId() eventId: string): Promise<EventDetails> {
    const event = await this.events.findDetails(this.db, eventId);
    if (!event) throw eventNotFound();
    return event;
  }

  @Get('seats')
  seatMap(@UserId() userId: string, @EventId() eventId: string): Promise<SeatOnMap[]> {
    return this.seatMaps.getSeatMap(eventId, userId);
  }
}
CONFLICT (content): Merge conflict in SPEC.md
##### SPEC.md
140: <<<<<<< HEAD
141: - **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
142: =======
143: >>>>>>> fix-8-sweep
 DESIGN.md                                          |  2 +-
 SPEC.md                                            | Unmerged
 .../holds/infrastructure/hold.repository.ts        |  6 +-
 server/src/worker/sweep.ts                         | 68 ++++++++++++++++------
 server/test/old-keys.test.ts                       | 44 ++++----------
 server/test/sweep.test.ts                          | 34 +++++++++++
 5 files changed, 101 insertions(+), 53 deletions(-)
```

</details>

<details><summary><code>13:33</code> Bash: Finish the merge of fix 8, then read the merged spec and the facts about the stuck sweep</summary>

```
python3 - <<'EOF'
import re
p='SPEC.md'; s=open(p).read()
s,n=re.subn(r'<<<<<<< HEAD\n(.*?)=======\n>>>>>>> [^\n]*\n', lambda m: m[1], s, flags=re.S); assert n==1
open(p,'w').write(s)
EOF
bash -c '! grep -rnE "^(<<<<<<<|=======$|>>>>>>>)" SPEC.md server/src && git add SPEC.md && git commit -q -m "Merge fix 8: the sweep goes on past a stuck hold

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && echo merged'; git status --short; rtk proxy git log --oneline --first-parent -6; sed -n 128,170p SPEC.md; grep -n -i "stuck" ~/.claude/plans/main-session-drafts/plan-for-review.md | cut -c1-400
```
Result:

```
merged
?? TASK.md
c1db219 Merge fix 8: the sweep goes on past a stuck hold
88d8edc Merge the NUL character part of fix 12
72ef88a Merge fix 9: read the waitlist in small groups
ba7ce97 Merge fix 7: delete old idempotency keys
feb5c66 Say that there is no login, and where one would go
47c4721 Record the decisions about the seat map and the rule numbers, and mistake 18
2. Lock the section's `free` and `releasing` seats.
3. Go through the waiting entries by `seq`, 20 at a time, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry. If a whole group is gone, read the first 20 again: the people who left or got a hold are no longer among them.
4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.

Choosing seats: the first run of neighbouring numbers in one row, otherwise the first free seats in the section.

### Reading

- **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
- **The map is shared:** an API reads the seats of an event at most about twice a second and gives this copy to everyone who asks. Requests that arrive together wait for the same query. After that it reads the seats of this user's own holds, old ones too, and lays them over the copy. So a user's own hold, confirm, cancel or expiry shows at once, and only other people's changes can be 0.5 seconds late. Holding a seat never looks at the copy.
- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
- **`GET /rules`:** the seat limit and the hold time, `{"maxSeatsPerHold":6,"holdMinutes":10}`. It needs no `X-User-Id`, like `/health`, because the answer is the same for everyone.
- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
- **Event ids:** an id with a NUL character gets a 404 `EVENT_NOT_FOUND` before anything else happens, because Postgres can't store such a text. Through nginx it is a 400 from nginx itself.

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds up to 100 overdue holds and all sections with `needs_check`, and runs the same functions as the jobs. If it found 100 holds, there are probably more, so the next sweep starts at once.

- **Five at a time:** a sweep works on up to 5 items at once. With the 5 jobs that a worker can run, that is one database connection for each of its 10, because an item needs only one at a time.
- **In random order,** so that two workers rarely wait for the same item. If they do, the second one stops at the status check.
- **A failed item** is logged, and the others go on. The next sweep tries it again. A lock that it doesn't get within 3 s counts as a failure too. So a stuck item uses one of the five places for 3 s, and the other items go on in the other places. Only if more than five items are stuck do the others have to wait for a place.

The sweep also deletes idempotency keys that are more than 24 hours old, at most 1,000 each time. The limit is the same as for reusing a key (section 3), so a key never disappears while it still protects a request. It skips a key that a request is using right now.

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

71:8. **Sweep:** confirmed (`background.ts:58-70`), and worse than described. One stuck hold stopped both workers: another hold was still active 5 s after its expiry. 250 overdue holds took 3.5 s.
266:- Trade-off: one stuck seat can still slow an API down for a few seconds, and a very slow load run now shows errors.
324:- Recommend (a), with the 3 s lock limit from fix 1, and no pause after a sweep that found 100 holds (found in phase 1: two workers in step do the same work and then pause together). (b) needs its own recovery after a crash. In (c), one stuck worker stops everything.
326:- Failing test: hold A is stuck and hold B in another section is overdue. B must end within 3 s. Today it doesn't, I tried it.
328:- Commit: `Let the sweep continue past a stuck hold`
365:- **AI_MISTAKES:** the stuck sweep is a real one. `SPEC.md:139` says the sweep goes on to the next item, but a stuck item never fails.
```

</details>

<details><summary><code>13:33</code> Bash: Run the full check with all merged fixes together</summary>

```
LOAD=1 /scratch/check.sh merged /project
```
Result:

```
Command running in background with ID: b0qqxe308. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

**AI, 13:33:**

All four are merged and the full check is running. Now the decision texts and the mistake about the stuck sweep.

<details><summary><code>13:33</code> Bash: Write the decisions and the mistake, and show the table of smaller choices</summary>

```
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read(); m='## Smaller choices'
assert s.count(m)==1
s=s.replace(m,'''## 20. Who deletes old idempotency keys?

- **Question:** A key is ignored after 24 hours, but the table kept every key forever. Who cleans it up?
- **Decision:** The sweep in the workers. Each time, it deletes up to 1,000 keys that are more than 24 hours old, and skips a key that a request is using.
- **Reason:** The sweep already runs in both workers and survives a crash, so there is nothing new to start or watch. Small deletes don't slow down requests.
- **Rejected:** A daily job or a separate cleanup service. Each needs its own schedule and its own alert.
- **Trade-off:** One more index to update for each saved key, and one more small query per second. Creating the index blocks writes to this table for a moment.
- **Source:** AI suggested, I accepted.

## 21. One stuck hold must not stop the sweep (R10)

- **Question:** The sweep handled one item at a time. A locked row doesn't fail, it waits, so one stuck hold stopped both workers. How do the other items go on?
- **Decision:** A sweep works on up to 5 items at once, in random order, and gives up on a lock after 3 s. If it found 100 overdue holds, the next sweep starts without a pause.
- **Reason:** A stuck item then uses one of five places for 3 s, and the others go on. The 5 sweep items and the 5 jobs match a worker's 10 database connections. The order is random, because two workers with the same order would wait for each other.
- **Rejected:**
  - Still one at a time, only with the 3 s limit: a few stuck holds would still delay everyone else.
  - One queue job for each item: the sweep would then depend on Redis, and it exists for the case that Redis loses work.
- **Trade-off:** A worker can now use all its connections. If more than five items are stuck, the others wait for a place.
- **Source:** AI suggested, I accepted.

'''+m)
open(p,'w').write(s)
p='AI_MISTAKES.md'; s=open(p).read().rstrip('\n')
s+='''

## 19. One stuck hold stopped both workers

- **What was wrong:** SPEC.md said that if one item fails, the sweep goes on to the next one. The code did that for errors. But a locked row doesn't fail, it only waits, and the sweep handled one item at a time. So one stuck hold stopped the sweep in both workers. No test had a stuck item, so none of them noticed.
- **How it was found:** While planning the refactoring, the AI tried it on a temporary copy of the app. Another hold was still active 5 seconds after its expiry.
- **Fix:** The sweep now gives up on a lock after 3 seconds and works on five items at once. A new test locks one hold and expects another one to end within 3 seconds.
'''
open(p,'w').write(s)
p='README.md'; s=open(p).read(); assert s.count('has all 18 mistakes')==1
open(p,'w').write(s.replace('has all 18 mistakes','has all 19 mistakes'))
EOF
awk '/^## Smaller choices/{p=1} p' DECISIONS.md
```
Result:

```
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
| How the page reaches the API | Through the page's own address (`/api/...`). nginx answers there and sends API calls straight to an API and the rest to Next.js. No CORS setup, and it works on any port. Before, every call went through the one Next.js process. The price: nginx is the entrance for the page too, so the tests and the load script need the same `WEB_PORT` |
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

<details><summary><code>13:33</code> Bash: Commit the texts, update the plan and look at the progress of fix 6</summary>

```
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read()
a="| `/health` | Always 200"
assert s.count(a)==1
s=s.replace(a,"""| Event id with a NUL character | 404. Postgres can't store such a text, so no event can have that id. Before, it caused a 500. `@EventId()` checks it in one place, so a new route must use it instead of `@Param`. Added in the refactoring |
| Waitlist with many people | A worker reads the first 20 who fit, not everyone. If all 20 have just left, it reads the first 20 again. So it needs no remembered position, and nobody can be skipped. Added in the refactoring |
"""+a)
open(p,'w').write(s)
EOF
git add DECISIONS.md AI_MISTAKES.md README.md && git commit -q -m "Record the decisions about the background work, and mistake 19

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -1
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("- [ ] Running now, one agent each: fix 6 (names per address); fixes 7, 9, the NUL byte and 8 (background work)\n","- [x] Fixes 7, 9, the NUL character and 8 (old keys, waitlist in small groups, 404, sweep): merged into `refactoring`, the check of the merged code is running.\n- [ ] Running now: fix 6 (names per address)\n")
sub("Please read numbers 9, 13 and 15 to 19.","Please read numbers 9, 13 and 15 to 21, and two new lines in the table of smaller choices.")
sub("- [ ] To measure at the end, with no agent running:","- [ ] To measure at the end, with no agent running: after fix 8, the median 95th percentile of 5 load runs was 370 ms, against 293 ms after fix 9 (baseline 297). That is just under the 25% limit, and the cause is not known yet. Also,")
open(p,'w').write(s)
EOF
S=/scratch; git -C $S/wt/requests log --oneline refactoring..HEAD | cat; git -C $S/wt/requests status --short
```
Result:

```
698131e Record the decisions about the background work, and mistake 19
 M SPEC.md
 M docker-compose.yml
 M proxy/default.conf
 M server/src/config/config.ts
 M server/src/config/rules.ts
 M server/src/main.api.ts
 M server/src/modules/holds/application/create-hold.use-case.ts
 M server/src/modules/holds/application/early-limit.ts
 M server/src/modules/holds/presentation/holds.controller.ts
 M server/src/modules/rate-limiting/rate-limiting.module.ts
 M server/src/modules/waitlist/application/join-waitlist.use-case.ts
 M server/src/modules/waitlist/presentation/waitlist.controller.ts
 M server/test/support/own-api.ts
?? server/src/modules/rate-limiting/application/users-per-address.ts
?? server/src/modules/rate-limiting/infrastructure/address-names.ts
?? server/src/modules/rate-limiting/infrastructure/memory-address-names.ts
?? server/test/users-per-address.test.ts
```

</details>

<details><summary><code>13:33</code> ToolSearch: select:SendMessage</summary>


</details>

<details><summary><code>13:34</code> SendMessage: Merge the new refactoring into fix 6 before the last check</summary>

```
All other fixes are now merged into `refactoring` (698131e); please merge it into fix-6-names-per-address after you commit fix 6, and run your last full check on that merged result.
What changed near your files:
- holds.controller.ts and waitlist.controller.ts use the new `@EventId()` instead of `@Param('eventId')` (404 for an id with a NUL character). Keep it.
- events.controller.ts uses SeatMapService, and there is a new GET /rules without X-User-Id.
- idempotency.module.ts also exports IdempotencyRepository, because the workers delete old keys now.
- SPEC.md, README.md: new lines in the reading section, in section 4 and in the known limits. Keep both sides in a conflict.
Your fix itself stays one commit, before the merge commit. No other agent is running now, so you own every file. Don't start new work after this, just report as rule 12 says, with the DECISIONS.md text.
```
Result:

```
{"success":true,"message":"Message queued for delivery to agent-core at its next tool round. Sending this moved nothing it is running to the background just now, so the message waits for that round unless something moves sooner. If it finishes first, it is resumed with the message and notifies again, so wait for that notification before resending.","pin":{"id":"agent-core","name":"agent-core","ref":"5bce86"}}
```

</details>

**AI, 13:34:**

Fixes 7, 8, 9 and the NUL character are reviewed and merged into the local `refactoring` branch. Only fix 6 (names per network address) is still being written. On their own branches, all four passed all tests with 0 double bookings. The full check of everything merged so far is running.

| Fix | Before | Now |
|---|---|---|
| 7: old keys | Idempotency keys stayed in the table forever | The workers delete them after 24 hours |
| 8: stuck hold | One stuck hold stopped both workers | The workers handle five items at once and give up on a stuck one after 3 seconds |
| 9: long waitlist | Each offer read everyone who was waiting | It reads 20 people at a time. 20 offers with 30,000 waiting took about 50 ms, before 394 ms |
| NUL character | An event id with this character caused a 500 | 404 |

Fix 8 also made the workers faster: 250 overdue holds ended in 0.6 to 1.2 seconds, before it was about 3.

**Speed to check:** after fix 8, the median 95th percentile in the load script was 370 ms. The original version had 297 ms. That is just under the plan's limit of 25%, and I don't know the cause yet. I'll compare the old and new versions side by side once no agent is running, and look for the cause if the difference stays.

**One limit of fix 8:** if more than five holds are stuck at the same time, the others have to wait. In a test with 30 stuck holds, a hold in another section ended after 6.7 seconds.

**New texts for you to read:** decisions 20 and 21, two lines in the table of smaller choices, and mistake 19 about the stuck hold.

`★ Insight ─────────────────────────────────────`
- A locked row is not an error. The old code handled errors well, but a lock only makes you wait, so "go on to the next item" never happened. A time limit turns the waiting into an error that the code can handle.
- The five items are taken in random order. If both workers went through the same list in the same order, they would keep meeting at the same hold and wait for each other.
`─────────────────────────────────────────────────`

<details><summary><code>13:34</code> Bash: Read the full check's result and see what is still running</summary>

```
cat /scratch/tasks; S=/scratch; grep -E "^PASS|^FAIL" $S/run/merged/test.log | sort | head -40; git -C $S/wt/requests log --oneline -4 | cat; docker ps --format '{{.Names}}' | grep '^sb-' | sed 's/-[a-z]*-[0-9]*$//' | sort -u
```
Result:

```
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 30 passed, 30 total
Tests:       244 passed, 244 total
Time:        37.447 s
ℹ tests 24 ℹ pass 24 ℹ fail 0 
Seats booked 396;Double bookings (from the database) 0;95th percentile response time 511 ms;
Seats booked 382;Double bookings (from the database) 0;95th percentile response time 473 ms;
exit 0

[exited with code 0]
PASS test/config.test.ts
PASS test/confirm-cancel.test.ts
PASS test/consistency.test.ts
PASS test/contract.test.ts
PASS test/database-user.test.ts
PASS test/event-id.test.ts
PASS test/events.test.ts
PASS test/expiry.test.ts
PASS test/health.test.ts
PASS test/holds.test.ts
PASS test/idempotency.test.ts
PASS test/load.test.ts
PASS test/long-waitlist.test.ts
PASS test/memory-window.test.ts
PASS test/me.test.ts
PASS test/old-keys.test.ts
PASS test/pick-seats.test.ts
PASS test/rate-limit.test.ts
PASS test/rules.test.ts
PASS test/schema.test.ts
PASS test/seat-map.test.ts
PASS test/seed.test.ts
PASS test/sweep.test.ts
PASS test/t1-same-seat.test.ts
PASS test/t2-confirm-or-expire.test.ts
PASS test/t3-worker-crash.test.ts
PASS test/t4-rate-limit.test.ts
PASS test/t5-idempotency.test.ts
PASS test/timeouts.test.ts (10.091 s)
PASS test/waitlist.test.ts
0054c2d Record the decisions about timeouts and limits
8b1b6dd Limit joining and confirming
77cb517 Prepare the rate limiter for more than one kind of request
ae6c85f Keep a limit in memory while Redis is down
```

</details>

**AI, 13:34:**

Everything merged so far passes together: 244 server tests, 24 page tests, 0 double bookings. While fix 6 is being written, I'll prepare the final round, so it can start as soon as that is merged.

<details><summary><code>13:34</code> Bash: Update the plan and look at the helper scripts for the final round</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
a="(old keys, waitlist in small groups, 404, sweep): merged into `refactoring`, the check of the merged code is running.\n"
assert s.count(a)==1
s=s.replace(a,"(old keys, waitlist in small groups, 404, sweep): merged into `refactoring`. Everything except fix 6 passes together: 244 server and 24 page tests, load 396 and 382 booked, 0 double bookings, p95 511 and 473 ms (another agent was running).\n")
open(p,'w').write(s)
EOF
S=/scratch; ls -la $S | cut -c1-140; ls $S/run; cat $S/ab.sh; grep -n -i "remove each protection\|protection" -A14 ~/.claude/plans/main-session-drafts/plan-for-review.md | sed -n 1,60p
```
Result:

```
total 1200
drwx------ 18 user user   4096 Dec 26 16:33 .
drwx------  3 user user   4096 Dec 26 11:20 ..
-rw-rw-r--  1 user user      7 Dec 26 15:50 ab-new.log
drwxrwxr-x  5 user user   4096 Dec 26 15:49 ab-old
-rw-rw-r--  1 user user      7 Dec 26 15:50 ab-old.log
-rwxrwxr-x  1 user user    938 Dec 26 15:50 ab.sh
drwxrwxr-x  2 user user   4096 Dec 26 16:32 addr
-rw-rw-r--  1 user user   3577 Dec 26 15:48 AGENT_RULES.md
-rw-rw-r--  1 user user   1356 Dec 26 13:49 api-crash.sh
-rw-rw-r--  1 user user   9618 Dec 26 15:19 base-test.log
-rw-rw-r--  1 user user   2070 Dec 26 14:23 bench2.mjs
-rw-rw-r--  1 user user   2852 Dec 26 14:22 bench.mjs
-rw-rw-r--  1 user user   2891 Dec 26 16:22 bg-conn.js
-rw-rw-r--  1 user user   2753 Dec 26 16:05 bg-keys.js
-rw-rw-r--  1 user user   1713 Dec 26 16:23 bg-stop.js
-rwxrwxr-x  1 user user    389 Dec 26 16:18 bg-sweep.sh
-rw-rw-r--  1 user user   2669 Dec 26 12:35 b.log
-rw-rw-r--  1 user user   3174 Dec 26 16:00 break.mjs
-rw-rw-r--  1 user user  11783 Dec 26 12:25 build.log
-rw-rw-r--  1 user user   1494 Dec 26 12:52 bull.js
-rwxrwxr-x  1 user user   2589 Dec 26 15:35 check.sh
drwx------ 31 user user   4096 Dec 26 14:26 chrome-pages
-rw-rw-r--  1 user user    776 Dec 26 14:15 clean8.txt
-rw-rw-r--  1 user user   1558 Dec 26 14:31 clean-final.log
-rw-rw-r--  1 user user   1465 Dec 26 14:26 clean-machine.sh
-rw-rw-r--  1 user user   1400 Dec 26 12:39 conn.good
-rw-rw-r--  1 user user  12142 Dec 26 15:18 contract.log
drwxrwxr-x 10 user user   4096 Dec 26 15:52 core-mut
-rw-rw-r--  1 user user   2745 Dec 26 15:52 core-mutants.py
-rwxrwxr-x  1 user user    537 Dec 26 15:42 core-mutants.sh
-rwxrwxr-x  1 user user    645 Dec 26 15:50 core-stop.sh
-rwxrwxr-x  1 user user    864 Dec 26 15:52 cpu.sh
-rw-rw-r--  1 user user   7530 Dec 26 12:02 DECISIONS.before.md
-rw-rw-r--  1 user user  96494 Dec 26 14:26 design-1.png
-rw-rw-r--  1 user user  89647 Dec 26 14:26 design-2.png
-rw-rw-r--  1 user user 215167 Dec 26 14:26 design-both.png
-rw-rw-r--  1 user user   5741 Dec 26 14:26 design.html
-rw-rw-r--  1 user user  58675 Dec 26 14:26 design.pdf
-rw-rw-r--  1 user user    644 Dec 26 13:29 edit-and-test.sh
-rw-rw-r--  1 user user   3079 Dec 26 12:58 expiry.old.ts
-rw-rw-r--  1 user user  15190 Dec 26 14:27 final-test.log
-rw-rw-r--  1 user user     59 Dec 26 13:49 first.txt
-rw-rw-r--  1 user user  11058 Dec 26 15:52 fix12-red.log
-rw-rw-r--  1 user user   6476 Dec 26 16:33 fix6-red.log
-rw-rw-r--  1 user user   7435 Dec 26 14:16 flows.js
-rw-rw-r--  1 user user  12819 Dec 26 13:48 green.log
drwxrwxr-x  2 user user   4096 Dec 26 11:23 hdr
drwxrwxr-x  3 user user   4096 Dec 26 15:52 img-abnew
drwxrwxr-x  3 user user   4096 Dec 26 15:52 img-abold
-rw-rw-r--  1 user user   2407 Dec 26 13:20 kill-worker.sh
-rw-rw-r--  1 user user   5077 Dec 26 15:20 measure.js
-rw-rw-r--  1 user user   5134 Dec 26 15:49 measure-load.js
-rw-rw-r--  1 user user    460 Dec 26 16:33 merge-bg2.sh
-rw-rw-r--  1 user user    668 Dec 26 16:33 merge-bg.sh
-rw-rw-r--  1 user user   1098 Dec 26 13:57 mixed.sh
-rw-rw-r--  1 user user   3187 Dec 26 15:22 move.py
-rw-rw-r--  1 user user    547 Dec 26 13:57 mutant-load.sh
-rw-rw-r--  1 user user    768 Dec 26 12:58 mutant-old.sh
-rw-rw-r--  1 user user    999 Dec 26 13:38 mutant.sh
-rw-rw-r--  1 user user   1090 Dec 26 13:57 mutate.py
-rw-rw-r--  1 user user   9465 Dec 26 15:23 p1-test.log
-rw-rw-r--  1 user user   1497 Dec 26 14:26 pages.py
-rw-rw-r--  1 user user   1367 Dec 26 15:52 path-after.txt
-rw-rw-r--  1 user user   1323 Dec 26 15:51 path-before.txt
drwxrwxr-x  2 user user   4096 Dec 26 12:05 pg
drwxrwxr-x  2 user user   4096 Dec 26 15:03 plancheck
-rw-rw-r--  1 user user     92 Dec 26 15:55 ports.yml
drwxrwxr-x  3 user user   4096 Dec 26 12:19 probe
-rw-rw-r--  1 user user    756 Dec 26 12:39 probe.js
[... 147 lines cut ...]
20-- [x] Fixes 2 to 4 (429 without a transaction, limit in memory without Redis, limits for joining and confirming): merged into `refactoring`. Fixes 1 to 5 together: 228 server and 21 page tests passed, load 422 and 423 booked, 0 double bookings, p95 511 and 460 ms (other agents were running).
21-- [x] Fixes 10 and 11 (shared seat map, `GET /rules`): merged into `refactoring`. Everything merged so far passes together: 235 server and 24 page tests, load 373 and 402 booked, 0 double bookings, p95 401 and 425 ms (other agents were running).
22-- [x] Fix 12, login note: README, SPEC and `current-user.decorator.ts` say that there is no login and where one would go.
23-- [x] Fixes 7, 9, the NUL character and 8 (old keys, waitlist in small groups, 404, sweep): merged into `refactoring`. Everything except fix 6 passes together: 244 server and 24 page tests, load 396 and 382 booked, 0 double bookings, p95 511 and 473 ms (another agent was running).
24-- [ ] Running now: fix 6 (names per address)
25-- [ ] For your review: DECISIONS.md speaks in your name. Please read numbers 9, 13 and 15 to 21, and two new lines in the table of smaller choices. In `waitlist.test.ts`, 12 fixed names became new names for each run, because of the new limit of 20 joins. The title of an old test in `rate-limit.test.ts` still says "without a limit", which is no longer true.
26-- [ ] To measure at the end, with no agent running: after fix 8, the median 95th percentile of 5 load runs was 370 ms, against 293 ms after fix 9 (baseline 297). That is just under the 25% limit, and the cause is not known yet. Also, the load runs were slower in the check of fix 5 alone (615 and 646 ms). The load script doesn't use the new port, so I don't expect a link, but it is not proven.
[1 lines about other projects on this computer removed]
28-- [ ] For your review: a native speaker should read the new Arabic sentences (the seat limit and the hold time). If you change `HOLD_MINUTES` live, 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. After Postgres closes a connection, one more request can fail with a 500. This was so before the refactoring, and no fix is planned.
29:- [ ] Then: the protections removed once more on the final code, speed with no agent running, and the last documents
30-
31-**Baseline** (commit `fad69ee`, 8-core computer, `measure.js` in the scratchpad, after one warm-up run):
32-- 5 load runs: 425 to 454 seats booked, 0 double, median 95th percentile 297 ms (273 to 307), slowest answer 359 ms
33-- One `npm run load` in a new container: 484 booked, 0 double, 95th percentile 570 ms
34-- 250 overdue holds without jobs: 2.7 to 3.0 s when both workers sweep at the same moment, 1.5 to 2.1 s when they are at least 0.14 s apart (13 runs in phase 1). Which one you get is chance.
35-- 100 waiting: join 1.2 ms, `/me` 1.7 ms, 20 offers 57 ms. 30,000 waiting: 3.3 ms, 4.2 ms, 394 ms
36-
37-## Decisions
38-
39-1. **Limit per network address:** off in `docker-compose.yml`, 20 as the documented production value. You decided: do what I recommended.
40-   - 84 names from one address held all 500 seats when I tried it. The load script's 1,000 users look exactly the same as that attack.
41-   - Any limit that stops the attack also refuses the load script, or a reviewer's own test with 200 users.
42-2. **Redis is down (your decision D9):** I said I would use 20 per API unless you object, and you agreed to go on. That means 20 requests per minute, per user, in each API's memory.
43-   - `rate-limit.test.ts:109` sends 12 requests without Redis and expects no 429, so 20 keeps that assertion.
--
257:- Proof: remove each protection behind T1 to T5 in a copy again. The same tests must fail as before.
258-- Commit: `Enforce the layers and document the structure`
259-
260-## Part 2: the fixes
261-
262-In this order, because later ones build on earlier ones. Each starts with SPEC.md, then a test that fails.
263-
264-**Fix 1. Timeouts (issue 6)**
265-- Options: (a) only a limit on waiting for a connection, (b) limits in Postgres too, (c) refuse at once if a seat is locked. (c) breaks T1, because the losers need a 409.
266-- Recommend (b): 5 s for a connection, 3 s for a lock, 5 s for a statement. The API answers 503 `SERVER_BUSY` with `Retry-After: 2` and doesn't save it (D6), so the same key works again.
267-- Trade-off: one stuck seat can still slow an API down for a few seconds, and a very slow load run now shows errors.
268-- Keep: a killed connection stays a 500 (`idempotency.test.ts:180`). Migrations get no limits.
269-- Failing test: 10 requests wait for a locked seat on `api-1`. Another user holds another seat there and gets a 201 within 5 s, and the 10 get a 503. Today nobody gets an answer.
270-- Files: `database-options.ts`, `error-answer.ts`, `web/shared/problems.ts`. Risk: a very slow computer.
271-- Commit: `Limit how long a request can wait for the database`
```

</details>

<details><summary><code>13:34</code> Bash: Read the hold code to choose which protections to remove</summary>

```
cd /project/server && cat src/modules/holds/application/create-hold.use-case.ts src/modules/holds/application/confirm-hold.use-case.ts src/modules/holds/application/expire-hold.use-case.ts src/modules/holds/application/release-hold.ts src/modules/holds/infrastructure/hold.repository.ts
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
import { EarlyLimit } from './early-limit';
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
        request: ['hold', eventId, body],
        toAnswer,
        countRequest: () => this.rateLimiter.count('hold', userId, key),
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
[... 216 lines cut ...]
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
      userId: hold.user_id,
      status: hold.status,
      overdue: clock.overdue,
      seatIds: seats.map((seat) => seat.id),
    };
  }

  async markConfirmed(tx: Tx, holdId: string): Promise<void> {
    await tx.query(`UPDATE holds SET status = 'confirmed' WHERE id = $1`, [holdId]);
  }

  /** The seats don't belong to the hold any more. What happens to the seats themselves is up to the caller. */
  async markEnded(tx: Tx, holdId: string, status: Extract<HoldStatus, 'cancelled' | 'expired'>): Promise<void> {
    await tx.query(`UPDATE holds SET status = $2 WHERE id = $1`, [holdId, status]);
    await tx.query(`UPDATE hold_seats SET live = false WHERE hold_id = $1`, [holdId]);
  }
}
```

</details>

<details><summary><code>13:34</code> Bash: Read the waitlist, idempotency and seat code for the same reason</summary>

```
cd /project/server && cat src/modules/waitlist/application/serve-waitlist.use-case.ts src/modules/idempotency/application/idempotency.service.ts src/modules/idempotency/infrastructure/idempotency.repository.ts src/modules/events/infrastructure/seat.repository.ts src/worker/job.processor.ts; wc -l test/t*.test.ts
```
Result:

```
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
   */
  private makeOneOffer(section: Section): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      // 1. Lock. Only one worker at a time serves a section, and no seats can be released here until we commit.
      // Otherwise step 3 could finish the check just after a release had asked for a new one.
      if (!(await this.sections.lockNeedsCheckForUpdate(tx, section))) return null; // another worker finished it
      const seats = await this.seats.lockOfferableSeatsForUpdate(tx, section);

      // 2. Find the first person who fits. Almost always that is the first one we read. If a whole group left or got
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
[... 241 lines cut ...]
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
42 t1-same-seat.test.ts
87 t2-confirm-or-expire.test.ts
86 t3-worker-crash.test.ts
37 t4-rate-limit.test.ts
41 t5-idempotency.test.ts
92 timeouts.test.ts
Σ 385
```

</details>
