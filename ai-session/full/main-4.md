# Main session with commands and results, part 4 of 4

Times are UTC, on 26 December 2026.

<details><summary><code>13:34</code> Bash: Read the existing scripts that remove protections and compare versions</summary>

```
S=/scratch; cat $S/core-mutants.py; echo ======; cat $S/core-mutants.sh; echo ======; cat $S/req-mutants.py; echo ======; cat $S/req-mutants.sh; echo =====; cat $S/upgrade.sh; echo =====; cat $S/cpu.sh
```
Result:

```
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
 'ownlimit': lambda: (sub('modules/rate-limiting/infrastructure/sliding-window.ts',"`hold-requests:${userId}`","`hold-requests:${readServiceConfig().instance}:${userId}`"),sub('modules/rate-limiting/infrastructure/sliding-window.ts',"import type Redis from 'ioredis';\n","import type Redis from 'ioredis';\nimport { readServiceConfig } from '../../../config/config';\n")),
 'offercommit': lambda: sub('modules/waitlist/application/serve-waitlist.use-case.ts',"      await this.waitlist.markOffered(","      await tx.query('COMMIT');\n      await tx.query('BEGIN');\n      await this.waitlist.markOffered("),
}[name]()
======
#!/bin/bash
# core-mutants.sh NAME...  One copy outside git for each mutant, and the whole server suite on each.
S=/scratch
for n in "$@"; do ( d=$S/core-mut/$n; rm -rf "$d"; mkdir -p "$d"; cd $S/wt/core && git archive HEAD | tar x -C "$d" && python3 $S/core-mutants.py "$n" "$d" || exit 1
  SKIP_WEB=1 $S/check.sh "mut-$n" "$d" > "$S/core-mut/$n.out" 2>&1; docker image rm $(docker images -q "sb-mut-$n*") > /dev/null 2>&1 ) & done; wait
for n in "$@"; do echo "=== $n"; cat "$S/core-mut/$n.out"; done
======
"""req-mutants.py NAME ROOT  Removes one protection of fixes 1 to 4 in a copy."""
import sys
name,root=sys.argv[1:]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,f,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
W='modules/rate-limiting/infrastructure/sliding-window.ts'; C='modules/holds/application/early-limit.ts'; I='modules/idempotency/application/idempotency.service.ts'; L='modules/rate-limiting/application/rate-limiter.ts'
M={
 'norunning': lambda: sub(W,"if string.match(entry, '^%d+ (.*)$') == key then return 0 end","if entry == key then return 0 end"),
 'nosaved': lambda: sub(C,"if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;","if (refusal) throw refusal;"),
 'onecount': lambda: sub(L,"name: 'confirm-requests', max: MAX_CONFIRM_REQUESTS","name: 'hold-requests', max: MAX_HOLD_REQUESTS"),
 'countreplay': lambda: (sub(I,"    if (key !== undefined) await work.countRequest();\n",""),sub(I,"    if (saved?.fingerprint === fingerprint)","    if (key !== undefined) await work.countRequest();\n    if (saved?.fingerprint === fingerprint)")),
 'seatlock': lambda: sub('modules/events/infrastructure/seat.repository.ts',"AND id = ANY($2) ORDER BY id FOR UPDATE`","AND id = ANY($2) ORDER BY id`"),
 'holdlock': lambda: sub('modules/holds/infrastructure/hold.repository.ts',"status FROM holds WHERE id = $1 FOR UPDATE`","status FROM holds WHERE id = $1`"),
 'noclaim': lambda: sub(I,"key === undefined ? null : await this.keys.claim(tx, userId, key, fingerprint)","key === undefined || key ? null : await this.keys.claim(tx, userId, key, fingerprint)"),
 'ownlimit': lambda: (sub(L,"waitMs = await takeTurn(this.redis, `${name}:${userId}`","waitMs = await takeTurn(this.redis, `${name}:${readServiceConfig().instance}:${userId}`"),sub(L,"import { REDIS }","import { readServiceConfig } from '../../../config/config';\nimport { REDIS }")),
}
if __name__=='__main__': M[name]()
======
#!/bin/bash
# req-mutants.sh "NAME FILTER..." ...  One copy of HEAD for each mutant, and the named tests on it.
S=/scratch
for spec in "$@"; do set -- $spec; n=$1; shift; ( d=$S/req-mut/$n; rm -rf "$d"; mkdir -p "$d"; git -C $S/wt/requests archive HEAD | tar x -C "$d" && python3 $S/req-mutants.py "$n" "$d" || exit 1
  SKIP_WEB=1 $S/check.sh "rmut-$n" "$d" "$@" > "$S/req-mut/$n.out" 2>&1; docker image rm $(docker images -q "sb-rmut-$n*") > /dev/null 2>&1; echo "=== $n"; cat "$S/req-mut/$n.out" ) & done; wait
=====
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
=====
#!/bin/bash
# CPU time that each stack uses for the same 6 load runs. Waiting for other programs doesn't count as CPU time.
S=/scratch; exec 9> $S/stack.lock; flock 9
use() { for c in "$@"; do docker exec $c awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat; done | awk '{s+=$1} END {printf "%d", s/1000}'; }
one() { A="sb-$1-api-1-1 sb-$1-api-2-1"; D=sb-$1-postgres-1; a=$(use $A); d=$(use $D)
  r=$(docker run --rm --network sb-$1_default -e ONLY_LOAD=1 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure-load.js:/app/measure.js:ro sb-$1-server node measure.js | awk '/^median/ {print $5}')
  echo "$1 CPU ms: both APIs $(( $(use $A) - a )), Postgres $(( $(use $D) - d )); median p95 $r ms"; }
for i in $(seq ${1:-4}); do if (( i % 2 )); then one abold; one abnew; else one abnew; one abold; fi; done
```

</details>

**AI, 13:34:**

The old scripts work on single branches. I'm writing one for the final code: it removes each of the seven protections behind T1 to T5, one per copy, and only runs T1 to T5.

<details><summary><code>13:35</code> Bash: Write the script that removes protections and try it without running tests</summary>

```
S=/scratch; cat > $S/final-mutants.py <<'EOF'
"""final-mutants.py NAME ROOT  Removes one protection behind T1 to T5 in a copy of the final code."""
import sys, re
name,root=sys.argv[1:]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,f,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
def edit(f,fn):
    s=open(src+f,encoding='utf-8').read(); t=fn(s); assert t!=s,(name,f); open(src+f,'w',encoding='utf-8').write(t)
HOLD='modules/holds/infrastructure/hold.repository.ts'; KEYS='modules/idempotency/infrastructure/idempotency.repository.ts'
SERVICE='modules/idempotency/application/idempotency.service.ts'; LIMIT='modules/rate-limiting/application/rate-limiter.ts'
def confirmlock():
    sub(HOLD,"async lockHoldAndSeatsForUpdate(tx: Tx, holdId: string)","async lockHoldAndSeatsForUpdate(tx: Tx, holdId: string, lock = 'FOR UPDATE')")
    sub(HOLD,"status FROM holds WHERE id = $1 FOR UPDATE`","status FROM holds WHERE id = $1 ${lock}`")
    sub('modules/holds/application/confirm-hold.use-case.ts','lockHoldAndSeatsForUpdate(tx, holdId)',"lockHoldAndSeatsForUpdate(tx, holdId, '')")
def claimrace():
    def f(s):
        a=s.index("    const claimed = await"); b=s.index("    const [saved] = await"); c=s.index("    return { fingerprint: saved.fingerprint")
        return s[:a]+s[b:c]+"    if (!saved) {\n      await tx.query(`INSERT INTO idempotency_keys (user_id, key, fingerprint, created_at) VALUES ($1, $2, $3, clock_timestamp()) ON CONFLICT DO NOTHING`, [userId, key, fingerprint]);\n      return null;\n    }\n"+s[c:]
    edit(KEYS,f)
M={
 'seatlock': lambda: sub('modules/events/infrastructure/seat.repository.ts',"AND id = ANY($2) ORDER BY id FOR UPDATE`","AND id = ANY($2) ORDER BY id`"),
 'holdlock': lambda: sub(HOLD,"status FROM holds WHERE id = $1 FOR UPDATE`","status FROM holds WHERE id = $1`"),
 'confirmlock': confirmlock,
 'noclaim': lambda: sub(SERVICE,"key === undefined ? null : await this.keys.claim(tx, userId, key, fingerprint)","key === undefined || key ? null : await this.keys.claim(tx, userId, key, fingerprint)"),
 'claimrace': claimrace,
 'ownlimit': lambda: (sub(LIMIT,"waitMs = await takeTurn(this.redis, `${name}:${userId}`","waitMs = await takeTurn(this.redis, `${name}:${readServiceConfig().instance}:${userId}`"),sub(LIMIT,"import { REDIS }","import { readServiceConfig } from '../../../config/config';\nimport { REDIS }")),
 'offercommit': lambda: sub('modules/waitlist/application/serve-waitlist.use-case.ts',"          await this.waitlist.markOffered(","          await tx.query('COMMIT');\n          await tx.query('BEGIN');\n          await this.waitlist.markOffered("),
}
M[name]()
EOF
cat > $S/final-mutants.sh <<'EOF'
#!/bin/bash
# final-mutants.sh REPO NAME...  One copy of REPO's HEAD for each protection, and T1 to T5 on it. Three builds at a time.
S=/scratch; repo=$1; shift
one() { S=$1 repo=$2 n=$3; d=$S/final-mut/$n; rm -rf "$d"; mkdir -p "$d"; git -C $repo archive HEAD | tar x -C "$d"; python3 $S/final-mutants.py "$n" "$d" || { echo "NOT APPLIED" > $S/final-mut/$n.out; exit; }
  [ "${DRY:-}" ] && { echo applied > $S/final-mut/$n.out; exit; }
  SKIP_WEB=1 $S/check.sh "fin-$n" "$d" 'test/t[1-5]-' > "$S/final-mut/$n.out" 2>&1; docker image rm $(docker images -q "sb-fin-$n*") > /dev/null 2>&1; }
export -f one; mkdir -p $S/final-mut; printf '%s\n' "$@" | xargs -P3 -I{} bash -c 'one "$@"' _ $S $repo {}
for n in "$@"; do echo "=== $n"; cat "$S/final-mut/$n.out"; done
EOF
chmod +x $S/final-mutants.sh; DRY=1 $S/final-mutants.sh /project seatlock holdlock confirmlock noclaim claimrace ownlimit offercommit; docker ps --format '{{.Names}} {{.Status}} {{.Ports}}' | cut -c1-120
```
Result:

```
=== seatlock
applied
=== holdlock
applied
=== confirmlock
applied
=== noclaim
applied
=== claimrace
applied
=== ownlimit
applied
=== offercommit
applied
[18 lines about other projects on this computer removed]
```

</details>

<details><summary><code>13:35</code> Bash: Identify the unnamed containers and see what uses the processor</summary>

```
[1 lines about other projects on this computer removed]
```
Result:

```
[3 lines about other projects on this computer removed]
sb-requests-postgres-1 4.81% 24.02MiB / 30.49GiB
sb-requests-api-1-1 2.75% 87.38MiB / 30.49GiB
sb-requests-api-2-1 2.57% 87.47MiB / 30.49GiB
sb-requests-web-1 2.29% 45.52MiB / 30.49GiB
sb-requests-redis-1 2.14% 5.109MiB / 30.49GiB
[5 lines about other projects on this computer removed]
sb-requests-worker-2-1 0.09% 71.23MiB / 30.49GiB
sb-requests-worker-1-1 0.09% 71.47MiB / 30.49GiB
 16:35:21 up  6:29,  1 user,  load average: 1.94, 2.00, 2.99
Sat Dec 26 04:35:21 PM +03 2026
```

</details>

<details><summary><code>13:35</code> Bash: Read the README and the design document</summary>

```
cd /project && cat README.md; echo; echo "################ DESIGN"; cat DESIGN.md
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

If port 3000 is in use, choose another one with `echo WEB_PORT=3100 > .env` and start again. Docker Compose reads this file for every command, and the tests and the load script need the same setting. To delete all data and start again, run `docker compose down -v`.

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
[... 107 lines cut ...]
| The lock and the index | **11** | Only clean 409s, so nobody would have noticed |

## What breaks first with 50,000 seats and 200,000 people

I measured this with a 50,000-seat event on one 8-core computer that also ran the database and the simulated users. The order matters more than the exact numbers.

| Order | What breaks | Measured | Why |
|---|---|---|---|
| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
| 2 | **The rush of hold requests** | 3,800 per second for different seats, 1,600 for one seat | 200,000 requests would take about 50 seconds, and the page gives up after 10. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else |
| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |

How I would fix them, in this order:

1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user's own seats from `/me`. Then a CDN can send the same map to everyone. After that, send only the changes, with server-sent events.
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
| Redis down, or the log line that an API counts alone | A user can send up to 40 hold requests per minute during that time, not 10 (R8) |

I would watch the share of 409s without an alert. Many of them are normal when a popular event opens.

## An approach I rejected: trusting the queue

BullMQ could have been the only thing that starts expiries and offers. It is simpler and fast. But the API saves a hold in Postgres and then adds a job in Redis, and it can crash between the two. Redis can also lose its data. Then nobody would ever release those seats.

So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker locks the row and checks its status before doing anything. That check is what makes each piece of work happen exactly once, not the queue.

The cost is three small queries per worker every second, and up to about a second of delay when a job is lost.
````

</details>

<details><summary><code>13:35</code> Bash: Read the rest of the spec and the final list of files</summary>

```
cd /project && sed -n 1,127p SPEC.md; echo ...; sed -n 160,200p SPEC.md; git ls-files server/src web proxy | grep -v migrations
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
- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `server/src/config/rules.ts`, not in constraints. Changing a rule then needs no migration. The page has no copy of the seat limit and the hold time: it gets both from `GET /rules`.
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
- **Two database users.** Migrations run as `seats`, the owner of the tables. The API and the workers connect as `seats_app`, which can read and write rows but can't create, change or drop a table, and can't touch the `migrations` table.
- A migration creates `seats_app` without a password. The `migrate` container then sets the one from `APP_DATABASE_PASSWORD`. The passwords in `docker-compose.yml` are only for this local setup, where Postgres publishes no port. In production, both come from a secret store.

## 3. Transactions

**Lock order, the same everywhere:**
[... 162 lines cut ...]
server/src/modules/waitlist/presentation/waitlist.controller.ts
server/src/modules/waitlist/waitlist.module.ts
server/src/worker/job.processor.ts
server/src/worker/sweep.ts
server/src/worker/worker.module.ts
web/.dockerignore
web/Dockerfile
web/app/layout.tsx
web/app/page.tsx
web/app/style.css
web/eslint.config.mjs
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
web/package-lock.json
web/package.json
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
````

</details>

<details><summary><code>13:35</code> Bash: Read the task's words on live updates and the old measuring scripts</summary>

```
bash -c 'grep -n -i "live\|second\|real.time\|refresh" TASK.md | cut -c1-300'; S=/scratch; echo "=== bench.mjs"; cat $S/bench.mjs; echo "=== bench2.mjs"; cat $S/bench2.mjs; echo "=== reads-measure"; cat $S/reads-measure.js $S/reads-cpu.sh; git -C $S/wt/requests log --oneline -3 | cat
```
Result:

```
[5 lines of the task file removed]
=== bench.mjs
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
=== bench2.mjs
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
=== reads-measure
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
#!/bin/bash
S=/scratch; exec 9> $S/stack.lock; flock 9
use() { for c in "$@"; do docker exec $c awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat; done | awk '{s+=$1} END {printf "%d", s/1000}'; }
one() { A="sb-$1-api-1-1 sb-$1-api-2-1"; D=sb-$1-postgres-1; a=$(use $A); d=$(use $D)
  r=$(docker run --rm --network sb-$1_default -e USERS=$2 -e ROUNDS=$3 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/reads-measure.js:/app/m.js:ro sb-$1-server node m.js)
  echo "$2 users, $1: APIs $(( $(use $A) - a )) ms CPU, Postgres $(( $(use $D) - d )) ms CPU; $r"; }
for n in "50 6" "1000 4"; do one rbefore $n; one reads $n; one reads $n; one rbefore $n; done
0054c2d Record the decisions about timeouts and limits
8b1b6dd Limit joining and confirming
77cb517 Prepare the rate limiter for more than one kind of request
```

</details>

**AI, 13:35:**

Everything merged so far passes together: **244 server tests, 24 page tests, and 0 double bookings** in both load runs. Only fix 6 is left, and its agent is still working on it.

**Ready for the final round**
- **Protections behind T1 to T5:** a script removes each of the seven, one per copy, and then runs T1 to T5. All seven could be removed from the current code. The tests themselves run after fix 6 is merged.
- **Speed:** the old measuring scripts still exist, so I can compare the old and the new version side by side.

**Documents to correct:** I read `README.md` and `DESIGN.md` in full and most of `SPEC.md`. These points are out of date, and I'll fix them with new measurements:
- `README.md` says other people's changes show up in under a second. The page asks every second and the shared map can be 0.5 seconds old, so it can take about 1.5 seconds. The task allows 2.
- `README.md` doesn't mention the 503 when the database is busy, or that a seat can look free for up to 0.5 seconds.
- `DESIGN.md` still has the old speed of the seat map and of hold requests.
- `SPEC.md` still says there are 14 decisions.

Next I review and merge fix 6 and run the final round. After that you get one report and the question whether to merge `refactoring` into your local `production`.

<details><summary><code>13:41</code> Report of an agent</summary>

````
Task: fix 6, an optional limit on names per network address, merged with `refactoring` and checked.

**Branch** `fix-6-names-per-address` in `/scratch/wt/requests`
- `b2fcaf0` Add an optional limit on names per address (the fix, one commit)
- `704710f` Merge of `refactoring` 698131e. There was one conflict, in `waitlist.controller.ts`. I kept `@EventId()` and added `@Ip()`.

**Checks**

| Run | Server tests | Page tests | Double bookings | 95th percentile |
|---|---|---|---|---|
| Fix alone, LOAD=1 | 245/245 | 21/21 | 0 and 0 | 522 / 442 ms |
| Merged files, LOAD=1 | 261/261 | 24/24 | 0 and 0 | 416 / 397 ms |

- **Failing first:** 7 of the 8 first tests failed on the old code. The 4th name got a 201, or a 409 or 500 where the request went on into the database. The 8th test, "switched off", passes before and after, as it should.
- **Made-up header, real nginx, limit 3:** 4 names with 4 made-up addresses gave `201 201 201 429` on both ports, with one address in Redis and none of the made-up ones. I repeated this on the merged commit. As a control, `$proxy_add_x_forwarded_for` in nginx let all 4 through.
- **Protections removed one at a time:** all 7 were caught: header trust, saved answer, renewed time, counting a name twice, shared count, no Redis call when off, and refusal before the database. Two of these mutants were wrong at first; I corrected and repeated them.

**Choices**
- **Address:** nginx overwrites `X-Forwarded-For` on both ports. The API reads it with Express's own `trust proxy: uniquelocal` and Nest's `@Ip()`.
- **Without nginx:** a caller from a public address or 127.0.0.1 has the header ignored, and the address of the connection counts. A caller in a private network is believed, so any of our own containers could make up an address. The API's port must stay unpublished.
- **Order:** address, then the user's own limit, then the transaction. A refused request uses up nothing. A saved answer is still repeated. Confirming is not limited.
- **A returning name** gets a new time. The window is `HOLD_MINUTES`, so it follows a live change of that rule.
- **Without Redis:** each API counts alone in memory, so one address can use up to twice the number.
- **Off:** unset or empty. `0` or text stops the API at start. In compose it can be set through `.env`, but then the tests and the load script fail.
- **Error:** `RATE_LIMITED` with the message "Too many different names from this network address. Try again in N seconds". The page shows its usual "Too many tries. You can try again in N seconds.", with N up to 600.
- **IPv6:** a known limit. nginx listens only on IPv4, so code for a /64 would never run.

**Different from the plan, or unproven**
- "Never more than N × 6 seats at once" is true only for hold requests. Offers from the waitlist and confirmed seats are not counted. A hold can also outlive its place by a few seconds, because the name is counted before the transaction.
- Requests from this computer, over IPv4 and IPv6, reach nginx as Docker's gateway, so they all share one address. I did not test from another computer.
- The nginx proof was run by hand and is not part of `npm test`, because the limit is off there.
- I read the page's text in the code and did not see it in a browser.
- `Retry-After` is the earliest time. If the oldest name is used again, the wait gets longer.
- I also changed `main.api.ts`, the two controllers, the hold and join use cases, `early-limit.ts` and `own-api.ts` (optional settings). No existing assertion changed.
- No mistake for AI_MISTAKES.md. None of my containers or volumes are left.

**Text for DECISIONS.md**

```
## N. Many names from one network address

- **Question:** There is no login, and 84 names are enough to hold all 500 seats. Limits per user don't stop that. Should there be a limit per network address?
- **Decision:** Yes, as a setting that is off by default. `MAX_USERS_PER_ADDRESS` is the number of different names one address can use within 10 minutes to hold seats or join a waitlist. A name that is already counted can always go on, and confirming is never limited. The value for production is 20. nginx sets the address and replaces what the client sent.
- **Reason:** With 20 names, hold requests from one address can keep at most 120 seats held at once. It is off by default because the tests and the load script send every name from one address.
- **Rejected:**
  - A limit on requests per address: 84 requests are already enough to hold every seat.
  - A limit on seats per address: it needs one more lock in every hold.
  - Believing the address that the client sends: anyone could make one up.
- **Trade-off:** An office or a mobile network can share one address, so real users can be refused. It doesn't replace a login: confirmed seats and offers from the waitlist are not counted. Without Redis, each API counts alone. Before nginx listens on IPv6, addresses must be cut to their first 64 bits, because one home has that many.
- **Source:** AI suggested, I accepted.
```
````

</details>

**AI, 13:41:**

Fix 6 is finished and already merged with everything else on its branch. I'm reading the code before I merge it, above all which address the API believes and what happens when the setting is off.

<details><summary><code>13:41</code> Bash: Review the code of fix 6</summary>

```
rtk proxy git diff refactoring..fix-6-names-per-address -- server/src proxy docker-compose.yml web | cat; rtk proxy git log --oneline refactoring..fix-6-names-per-address | cat
```
Result:

```
diff --git a/docker-compose.yml b/docker-compose.yml
index 93d5a6c..346459f 100644
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -12,6 +12,12 @@ x-server-env: &server-env
   DATABASE_URL: postgres://seats_app:seats_app@postgres:5432/seats # can't change tables
   REDIS_URL: redis://redis:6379
 
+x-api-env: &api-env
+  <<: *server-env
+  # How many different names one network address can use within 10 minutes. Empty: no limit, because the tests and
+  # the load script send every name from one address. In production: 20.
+  MAX_USERS_PER_ADDRESS: ${MAX_USERS_PER_ADDRESS:-}
+
 services:
   # Postgres and Redis publish no ports, so they can't clash with others on this computer.
   postgres:
@@ -52,7 +58,7 @@ services:
     <<: *server
     command: ["node", "dist/main.api.js"]
     environment:
-      <<: *server-env
+      <<: *api-env
       INSTANCE: api-1
     depends_on: &server-needs
       migrate: { condition: service_completed_successfully }
@@ -66,7 +72,7 @@ services:
   api-2:
     <<: *api
     environment:
-      <<: *server-env
+      <<: *api-env
       INSTANCE: api-2
 
   worker-1: &worker
diff --git a/proxy/default.conf b/proxy/default.conf
index 41770c4..f737bd0 100644
--- a/proxy/default.conf
+++ b/proxy/default.conf
@@ -25,6 +25,8 @@ server {
         proxy_pass http://api;
         proxy_connect_timeout 1s;
         proxy_set_header Host $http_host;
+        # Replaces what the client sent. $proxy_add_x_forwarded_for would keep it, and anyone could make up an address.
+        proxy_set_header X-Forwarded-For $remote_addr;
     }
 }
 
@@ -33,6 +35,7 @@ server {
     listen 3000;
     proxy_connect_timeout 1s;
     proxy_set_header Host $http_host;
+    proxy_set_header X-Forwarded-For $remote_addr; # as above
 
     # Each open page reads the seat map every second. This makes it 3 KB instead of 34 KB.
     gzip on;
diff --git a/server/src/config/config.ts b/server/src/config/config.ts
index e530205..bbe372a 100644
--- a/server/src/config/config.ts
+++ b/server/src/config/config.ts
@@ -15,7 +15,12 @@ export function readServiceConfig(env: Env = process.env) {
 }
 
 export function readApiConfig(env: Env = process.env) {
-  return { ...readServiceConfig(env), port: port(env, 'PORT', 3000) };
+  return {
+    ...readServiceConfig(env),
+    port: port(env, 'PORT', 3000),
+    // Different names from one network address within 10 minutes. Not set or empty: no limit.
+    maxUsersPerAddress: optionalCount(env, 'MAX_USERS_PER_ADDRESS'),
[... 275 lines cut ...]
     @Inject(EventRepository) private readonly events: EventRepository,
     @Inject(SectionRepository) private readonly sections: SectionRepository,
     @Inject(WaitlistRepository) private readonly waitlist: WaitlistRepository,
   ) {}
 
-  async execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {
+  async execute(eventId: string, userId: string, address: string, body: unknown): Promise<JoinedWaitlist> {
+    const refusal = await this.usersPerAddress.admit(address, userId);
+    if (refusal) throw refusal;
     await this.rateLimiter.count('join', userId);
     return this.db.transaction(async (tx) => {
       const request = readWaitlistRequest(body);
diff --git a/server/src/modules/waitlist/presentation/waitlist.controller.ts b/server/src/modules/waitlist/presentation/waitlist.controller.ts
index 52345f2..ad792bd 100644
--- a/server/src/modules/waitlist/presentation/waitlist.controller.ts
+++ b/server/src/modules/waitlist/presentation/waitlist.controller.ts
@@ -1,4 +1,4 @@
-import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
+import { Body, Controller, Delete, HttpCode, Inject, Ip, Param, Post } from '@nestjs/common';
 import { UserId } from '../../../common/http/current-user.decorator';
 import { EventId } from '../../../common/http/event-id.decorator';
 import { JoinWaitlistUseCase, type JoinedWaitlist } from '../application/join-waitlist.use-case';
@@ -12,8 +12,13 @@ export class WaitlistController {
   ) {}
 
   @Post('events/:eventId/waitlist')
-  join(@UserId() userId: string, @EventId() eventId: string, @Body() body: unknown): Promise<JoinedWaitlist> {
-    return this.joinWaitlist.execute(eventId, userId, body);
+  join(
+    @UserId() userId: string,
+    @Ip() address: string,
+    @EventId() eventId: string,
+    @Body() body: unknown,
+  ): Promise<JoinedWaitlist> {
+    return this.joinWaitlist.execute(eventId, userId, address, body);
   }
 
   @Delete('waitlist/:entryId')
704710f Merge refactoring (fixes 7 to 12) into fix 6
b2fcaf0 Add an optional limit on names per address
```

</details>

<details><summary><code>13:41</code> Bash: Review the tests and documents of fix 6</summary>

```
rtk proxy git diff refactoring..fix-6-names-per-address -- server/test SPEC.md README.md DESIGN.md | cat
```
Result:

```
diff --git a/README.md b/README.md
index e357f52..c1c5879 100644
--- a/README.md
+++ b/README.md
@@ -113,6 +113,7 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 
 - **T4:** a user can only have one active hold, so ten requests can't all get a 201. "Accepted" means "not 429": one 201, nine 409s and five 429s.
 - **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way.
+- **Many names from one address:** without a login, one person can hold seats under many names. `MAX_USERS_PER_ADDRESS` limits the different names per network address within 10 minutes, for holds and waitlists. It is off by default, because the tests and the load script send every name from one address. In production, set it to 20.
 - **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
 - **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
 - **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
@@ -125,7 +126,8 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 
 - **No login:** the task uses `X-User-Id` as it is, so anyone can write any name in it and act as that user. The API reads the header in one place only, `server/src/common/http/current-user.decorator.ts`. That is where a login would go.
 - **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
-- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone.
+- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone. With `MAX_USERS_PER_ADDRESS`, holding and joining can wait 250 ms more.
+- **`MAX_USERS_PER_ADDRESS`** also refuses real users if more than 20 of them share one address, as in an office or a mobile network. It doesn't replace a login.
 - **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
 - **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.
 
diff --git a/SPEC.md b/SPEC.md
index 0bdbd0c..f3a8548 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -90,7 +90,7 @@ Input: a hold whose sections, row and seats are already locked.
 
 ### Create a hold
 
-0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
+0. If `MAX_USERS_PER_ADDRESS` is set, check the number of names from this network address first (see below). Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
 1. If there is a key, it must have 1 to 255 characters, otherwise 400. (Postgres can't index very long values, so without a limit a huge key would cause a 500.) Claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
    - Same request: return the saved response. Nothing else happens.
    - Different request: check the rate limit, then answer 422.
@@ -102,6 +102,16 @@ Input: a hold whose sections, row and seats are already locked.
 7. Save the response under the key. Commit. 400s and 409s are committed too, so they can be replayed.
 8. Queue the expiry job. The response doesn't wait for it.
 
+### Names per network address (optional)
+
+There is no login, so one person can send hold requests under many names. `MAX_USERS_PER_ADDRESS` limits how many different names one address can use within 10 minutes to hold seats or join a waitlist. It is off by default, because the tests and the load script send every name from one address. In production: 20, so hold requests from one address can keep at most 20 × 6 = 120 seats held at once.
+
+- Redis keeps the names of each address with the time of their last request. A name that is already there may always go on, and its time is renewed. A new name gets a 429 `RATE_LIMITED` if the address is full. `Retry-After` says when the oldest name leaves the list, if it isn't used again.
+- The check comes before the user's own limit and before any transaction, so a refused request uses up nothing. A saved response is still repeated.
+- Confirming is not limited, so nobody can lose the seats they already hold.
+- Redis fails: each API counts alone in its memory, as with the other limits.
+- nginx writes the address into `X-Forwarded-For` and replaces whatever the client sent. The API reads this header only from a caller in a private network. For anyone else it uses the address of the connection.
+
 ### Confirm
 
 1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.
@@ -116,7 +126,7 @@ Input: a hold whose sections, row and seats are already locked.
 
 ### Join and leave the waitlist
 
-- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
+- **Join:** check the number of names from this address, if that is switched on. Then check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
 - **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.
 
 ### Check the waitlist (worker)
@@ -199,5 +209,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 - **Slow Redis:** a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9).
 - **No login:** the API believes the `X-User-Id` header, as the task asks. Anyone can act as another user, and the limits per user only stop someone who keeps one name. All controllers get the user from `current-user.decorator.ts`, so that is the one place for a login.
 - **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
+- **Names per address:** an office or a mobile network can share one address, so real users can be refused. The limit slows one person down, but it doesn't replace a login: confirmed seats and offers from the waitlist are not counted. All containers of this project are in a private network, so the API believes each of them. Its port must stay unpublished.
+- **IPv6 and other proxies:** nginx only listens on IPv4. Before it listens on IPv6, addresses must be cut to their first 64 bits, because one home has that many addresses. If another proxy stands in front of nginx, or Docker passes the connection on itself (as it does for requests from this computer), all users have the same address.
 - **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
 - **A seat can look free** for up to 0.5 seconds after someone else took it, because the map is shared. The hold request still gives the right answer.
diff --git a/server/test/config.test.ts b/server/test/config.test.ts
[... 224 lines cut ...]
+    await own.postgres.cut();
+    expectRefused(await hold(home, names[3]!, 'A-2-1'));
+  });
+
+  test('without Redis, the API counts alone', async () => {
+    await own.redis.cut();
+    await useAllNames();
+    expectRefused(await hold(home, names[3]!, 'A-2-1'));
+    expect((await join(home, names[0]!)).status).toBe(201);
+  });
+
+  test('a made-up address is ignored if the request does not come from a private network', async () => {
+    // Over 127.0.0.1 every request has the same real address. The names of an earlier run may still count.
+    const replies: Reply[] = [];
+    for (const [i, name] of names.entries()) replies.push(await hold(newAddress(), name, `A-1-${i + 1}`, own.url));
+    expectRefused(replies.at(-1)!);
+  });
+});
+
+test('switched off, as in docker-compose.yml, it never asks Redis', async () => {
+  const db = connect();
+  const redis = new Redis(process.env.REDIS_URL!);
+  const monitor = await redis.monitor();
+  try {
+    const sara = uniqueId('sara');
+    const scripts: string[][] = [];
+    monitor.on('monitor', (_time: string, command: string[]) => {
+      if (command[0]?.toLowerCase() === 'eval' && command.some((part) => part.includes(sara))) scripts.push(command);
+    });
+    const body = { seatIds: ['A-1-1'] };
+    expect((await send('POST', `${API_1}/events/${await newEvent(db)}/holds`, { user: sara, body })).status).toBe(201);
+    // The address comes before the user's own limit. So once that one is here, nothing else can follow.
+    await waitUntil('the limit of the user', () => Promise.resolve({ done: scripts.length > 0, saw: scripts }));
+    expect(scripts.map((command) => command[3])).toEqual([`hold-requests:${sara}`]);
+  } finally {
+    monitor.disconnect();
+    await redis.quit();
+    await db.end();
+  }
+});
```

</details>

<details><summary><code>13:41</code> Bash: Merge fix 6 locally, record its decision and update the plan</summary>

```
cat > /scratch/merge6.sh <<'EOF'
set -e
T="Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
git merge -q --no-ff fix-6-names-per-address -m "Merge fix 6: an optional limit on names per address

$T"
python3 - <<'PY'
p='DECISIONS.md'; s=open(p).read(); m='## Smaller choices'; assert s.count(m)==1
s=s.replace(m,'''## 22. Many names from one network address

- **Question:** There is no login, and 84 names are enough to hold all 500 seats. Limits per user don't stop that. Should there be a limit per network address?
- **Decision:** Yes, as a setting that is off by default. `MAX_USERS_PER_ADDRESS` is the number of different names that one address can use within 10 minutes to hold seats or join a waitlist. A name that is already counted can always go on, and confirming is never limited. The value for production is 20.
- **Reason:** With 20 names, hold requests from one address can keep at most 120 seats held at once. It is off by default, because the tests and the load script send every name from one address.
- **Rejected:**
  - A limit on requests per address: 84 requests are already enough to hold every seat.
  - A limit on seats per address: it needs one more lock in every hold.
  - Believing the address that the client sends: anyone could make one up. nginx sets it and replaces what the client sent.
- **Trade-off:** An office or a mobile network can share one address, so real users can be refused. It doesn't replace a login: confirmed seats and offers from the waitlist are not counted.
- **Source:** AI suggested, I accepted.

'''+m)
open(p,'w').write(s)
p='SPEC.md'; s=open(p).read(); assert s.count('(D1 to D14)')==1
open(p,'w').write(s.replace('(D1 to D14)','(D1 to D22)'))
PY
git add DECISIONS.md SPEC.md; git commit -q -m "Record the decision about names per address

$T"
git log --oneline --first-parent -3 | cat; git status --short; git diff --stat fix-6-names-per-address HEAD | cat
EOF
bash /scratch/merge6.sh
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'
s=open(p).read()
def sub(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
sub("- [ ] Running now: fix 6 (names per address)\n","- [x] Fix 6 (optional limit on names per address): merged into `refactoring`. All fixes together, checked on its branch: 261 server and 24 page tests, 0 double bookings, p95 416 and 397 ms. All agents are finished.\n- [ ] Running now: the final round, with no agent running\n")
sub("Please read numbers 9, 13 and 15 to 21,","Please read numbers 9, 13 and 15 to 22,")
open(p,'w').write(s)
EOF
```
Result:

```
ddf7bc9 Record the decision about names per address
b6deb67 Merge fix 6: an optional limit on names per address
698131e Record the decisions about the background work, and mistake 19
?? TASK.md
 DECISIONS.md | 12 ++++++++++++
 SPEC.md      |  2 +-
 2 files changed, 13 insertions(+), 1 deletion(-)
```

</details>

<details><summary><code>13:41</code> Bash: Remove each protection behind T1 to T5 in a copy and run those tests</summary>

```
S=/scratch; time $S/final-mutants.sh /project seatlock holdlock confirmlock noclaim claimrace ownlimit offercommit
```
Result:

```
Command running in background with ID: bddb5lay6. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>13:41</code> Bash: Update two running old versions to the new one and compare the answers</summary>

```
S=/scratch; R=/project; for v in fad69ee production; do rm -rf $S/old-$v; mkdir -p $S/old-$v; git -C $R archive $v | tar x -C $S/old-$v; echo "##### from $v"; $S/upgrade.sh $S/old-$v $R; done
```
Result:

```
Command running in background with ID: bro4f1n5h. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

**AI, 13:41:**

While those run, I'll check one of your fixed rules: in the tests that already existed, only imports and paths may differ.

<details><summary><code>13:41</code> Bash: List every old test line that the refactoring changed or removed</summary>

```
rtk proxy git diff --stat fad69ee..refactoring -M -- server/test web/test | cat; echo "=== changed or removed lines in tests that already existed (without imports)"; bash -c 'for f in $(git diff --name-only --diff-filter=MR -M fad69ee..refactoring -- server/test web/test); do out=$(git diff -M -U0 fad69ee..refactoring -- $f | grep -E "^-[^-]" | grep -vE "^-(import|} from)"); [ -n "$out" ] && echo "## $f" && echo "$out"; done'
```
Failed or refused:

```
Exit code 1
 server/test/config.test.ts               |  86 +++++++++++
 server/test/contract.test.ts             | 250 +++++++++++++++++++++++++++++++
 server/test/database-user.test.ts        | 108 +++++++++++++
 server/test/event-id.test.ts             |  15 ++
 server/test/expiry.test.ts               |   2 +-
 server/test/health.test.ts               |  15 ++
 server/test/idempotency.test.ts          |  57 ++++++-
 server/test/load.test.ts                 |   4 +-
 server/test/long-waitlist.test.ts        |  72 +++++++++
 server/test/memory-window.test.ts        |  29 ++++
 server/test/old-keys.test.ts             |  58 +++++++
 server/test/pick-seats.test.ts           |   2 +-
 server/test/rate-limit.test.ts           |  90 ++++++++++-
 server/test/rules.test.ts                |   8 +
 server/test/seat-map.test.ts             | 129 ++++++++++++++++
 server/test/seed.test.ts                 |   2 +-
 server/test/support/breakable-link.ts    |   7 +-
 server/test/support/db.ts                |   2 +-
 server/test/support/own-api.ts           |  10 +-
 server/test/sweep.test.ts                |  34 +++++
 server/test/t2-confirm-or-expire.test.ts |   2 +-
 server/test/timeouts.test.ts             |  92 ++++++++++++
 server/test/users-per-address.test.ts    | 201 +++++++++++++++++++++++++
 server/test/waitlist.test.ts             |  13 +-
 web/test/attempt.test.ts                 |   2 +-
 web/test/ran-out.test.ts                 |   4 +-
 web/test/texts.test.ts                   |  33 +++-
 web/test/time.test.ts                    |   2 +-
 28 files changed, 1295 insertions(+), 34 deletions(-)
=== changed or removed lines in tests that already existed (without imports)
## server/test/idempotency.test.ts
-    const redis = new Redis(process.env.REDIS_URL!);
-    try {
-      await redis.del(await redis.keys(`*${sara}*`)); // as if a minute had passed
-    } finally {
-      await redis.quit();
-    }
## server/test/seed.test.ts
-    await run('node', ['dist/migrate.js']);
## server/test/support/breakable-link.ts
-  const server = createServer(async (client) => {
-  });
-    async freeze() {
## server/test/support/own-api.ts
-export async function openOwnApi(redisDelay = 0) {
-    url: 'http://127.0.0.1:4100',
-      api = spawn('node', ['dist/api.js'], {
-          PORT: '4100',
## server/test/waitlist.test.ts
-    let leaving;
-    expect((await cancelling!).status).toBe(204);
-    expect((await cancelling!).status).toBe(204);
-      for (let n = 0; n < 12; n++) await join(eventId, `waiter-${(n * 5 + i) % 12}`, section, 1 + (n % 3));
```

</details>

<details><summary><code>13:41</code> Bash: Find the script for the browser flows</summary>

```
S=/scratch; ls -la $S/wt/web 2>/dev/null | head -5; bash -c "ls -la --time-style=+%H:%M $S/*.js $S/*.mjs $S/addr $S/chrome-pages | cut -c30-140 | head -60"; grep -n "SERVER_BUSY\|Arabic\|flows" $S/web-fix5.txt $S/web-phase9.txt; cat $S/web-fix5.txt; sed -n 1,200p $S/flows.js
```
Result:

```
proxy/
server/
web/
.git  71B
.gitignore  72B
 2070 14:23 /scratch/bench2.mjs
 2852 14:22 /scratch/bench.mjs
 2891 16:22 /scratch/bg-conn.js
 2753 16:05 /scratch/bg-keys.js
 1713 16:23 /scratch/bg-stop.js
 3174 16:00 /scratch/break.mjs
 1494 12:52 /scratch/bull.js
 7435 14:16 /scratch/flows.js
 1347 16:35 /scratch/forge.js
 5077 15:20 /scratch/measure.js
 5134 15:49 /scratch/measure-load.js
  756 12:39 /scratch/probe.js
 1337 16:08 /scratch/reads-kill.js
 1530 16:14 /scratch/reads-measure.js
 2246 16:19 /scratch/sweepphase.js
 2499 15:22 /scratch/upgrade.js

71/scratchpad/addr:

 4096 16:32 .
 4096 16:41 ..
   76 16:32 default.conf

71/scratchpad/chrome-pages:

 4096 14:26 .
 4096 16:41 ..
 4096 14:26 ActorSafetyLists
 4096 14:26 AmountExtractionHeuristicRegexes
 4096 14:26 CaptchaProviders
 4096 14:26 CertificateRevocation
 4096 14:26 component_crx_cache
 4096 14:26 Crowd Deny
 4096 14:26 Default
 4096 14:26 Dictionaries
 4096 14:26 extensions_crx_cache
 4096 14:26 FileTypePolicies
 4096 14:26 GPUPersistentCache
 4096 14:26 hyphen-data
   13 14:26 Last Version
 2587 14:26 Local State
 4096 14:26 MEIPreload
 4096 14:26 NativeMessagingHosts
 4096 14:26 OnDeviceHeadSuggestModel
 4096 14:26 OptGuidePredictionModels
 4096 14:26 OptimizationGuideModelsManifest
 4096 14:26 OptimizationHints
 4096 14:26 OriginTrials
 4096 14:26 PKIMetadata
 4096 14:26 Safe Browsing
 4096 14:26 SafetyTips
 4096 14:26 segmentation_platform
 4096 14:26 SSLErrorAssistant
 4096 14:26 Subresource Filter
 4096 14:26 TrustTokenKeyCommitments
   85 14:26 Variations
   19 14:26 VariationsSafeSeedV2
   11 14:26 VariationsSeedV2
 4096 14:26 WasmTtsEngine
 4096 14:26 WidevineCdm
0 matches for 'SERVER_BUSY\|Arabic\|flows'
T2: the confirm won 25 runs, the expiry won 25
Test Suites: 22 passed, 22 total
Tests:       214 passed, 214 total
Time:        19.691 s
[... 87 lines cut ...]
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
      const text = await flat(box), message = await problem(p); await box.getByRole('button').click(); await box.locator('strong').waitFor();
      return `${text} || message: ${message} || joined again: ${await flat(box)}`;
    },
  };
  const results = await Promise.all(Object.entries(flows).map(async ([name, flow]) => {
    try { return `## ${name}\n${await flow()}`; } catch (e) { return `## ${name}\nFAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`; }
  }));
  await Promise.all(contexts.map((c) => c.close()));
  return results.join('\n');
}
```

</details>

**AI, 13:41:**

One thing needs a closer look: in `waitlist.test.ts`, two lines with an `expect` were changed. I want to see exactly how.

<details><summary><code>13:41</code> Bash: Look at the changed test lines and count the assertions before and after</summary>

```
rtk proxy git diff -M fad69ee..refactoring -- server/test/waitlist.test.ts server/test/support/breakable-link.ts server/test/support/own-api.ts server/test/support/db.ts server/test/seed.test.ts server/test/health.test.ts server/test/expiry.test.ts | cat; echo "=== commits that touched the waitlist test"; rtk proxy git log --oneline fad69ee..refactoring -- server/test/waitlist.test.ts | cat; echo "=== number of expect calls in old test files: before, after"; bash -c 'for f in $(git ls-tree -r --name-only fad69ee server/test web/test | grep "test.ts$"); do a=$(git show fad69ee:$f | grep -c "expect\|assert\."); b=$(git show refactoring:$f | grep -c "expect\|assert\."); [ $a != $b ] && echo "$f $a -> $b"; done; true'; cat /scratch/tasks
```
Result:

```
diff --git a/server/test/expiry.test.ts b/server/test/expiry.test.ts
index e0828c5..af00b9d 100644
--- a/server/test/expiry.test.ts
+++ b/server/test/expiry.test.ts
@@ -1,6 +1,6 @@
 import { Queue, QueueEvents } from 'bullmq';
 import type { Pool } from 'pg';
-import { EXPIRE_HOLD, QUEUE } from '../src/queue';
+import { EXPIRE_HOLD, QUEUE } from '../src/infrastructure/queue/job-names';
 import { findProblems } from './support/consistency';
 import { connect, newEvent, uniqueId } from './support/db';
 import { closeGate, waitUntilBlocked } from './support/gate';
diff --git a/server/test/health.test.ts b/server/test/health.test.ts
index 31d34d4..f48b8e1 100644
--- a/server/test/health.test.ts
+++ b/server/test/health.test.ts
@@ -19,6 +19,21 @@ describe('GET /health through the proxy', () => {
   });
 });
 
+describe('port 3000, the address of the page', () => {
+  test('sends /api/ to an API', async () => {
+    expect(await health('http://proxy:3000/api')).toMatchObject({
+      status: 200,
+      body: { instance: expect.stringMatching(/^api-[12]$/), database: 'up', redis: 'up' },
+    });
+  });
+
+  test('sends everything else to Next.js', async () => {
+    const response = await fetch('http://proxy:3000/', { signal: AbortSignal.timeout(5_000) });
+    expect(response.status).toBe(200);
+    expect(await response.text()).toContain('/_next/static/');
+  });
+});
+
 describe('an API with its own links to Postgres and Redis', () => {
   let own: OwnApi;
   afterEach(() => own.close());
diff --git a/server/test/seed.test.ts b/server/test/seed.test.ts
index 8574f9e..623c9d2 100644
--- a/server/test/seed.test.ts
+++ b/server/test/seed.test.ts
@@ -63,7 +63,7 @@ describe('the seeded event', () => {
         )
       ).rows[0];
     const before = await snapshot();
-    await run('node', ['dist/migrate.js']);
+    await run('node', ['dist/main.migrate.js']);
     expect(await snapshot()).toEqual(before);
     expect(before).toMatchObject({ events: 1, seats: 500 });
   });
diff --git a/server/test/support/breakable-link.ts b/server/test/support/breakable-link.ts
index ddacb73..decfd6f 100644
--- a/server/test/support/breakable-link.ts
+++ b/server/test/support/breakable-link.ts
@@ -8,7 +8,8 @@ import { setTimeout as pause } from 'node:timers/promises';
  */
 export async function openLink(host: string, port: number, delay = 0) {
   const sockets = new Set<Socket>();
-  const server = createServer(async (client) => {
+  const server = createServer((client) => void link(client));
+  async function link(client: Socket) {
     if (delay > 0) await pause(delay);
     const upstream = connect(port, host);
     for (const [from, to] of [
@@ -23,12 +24,12 @@ export async function openLink(host: string, port: number, delay = 0) {
         to.destroy();
       });
     }
-  });
[... 81 lines cut ...]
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
=== commits that touched the waitlist test
8b1b6dd Limit joining and confirming
5a281c2 Add ESLint to the test images
348b744 Move the server files into modules
=== number of expect calls in old test files: before, after
server/test/health.test.ts 6 -> 10
server/test/idempotency.test.ts 51 -> 57
server/test/rate-limit.test.ts 19 -> 41
web/test/texts.test.ts 12 -> 26
##### from fad69ee
old version started: exit 0
/events/summer-concert/holds 201 {"holdId":"4d507a48-c79f-46c5-8c27-8d16b6fb958d","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"2026-12-26T13:51:50.001Z"}
/events/summer-concert/holds 409 {"error":{"code":"SEAT_UNAVAILABLE","message":"Seat B-4-7 is not free","unavailable":["B-4-7"]}}
/events/summer-concert/holds 400 {"error":{"code":"INVALID_REQUEST","message":"Choose at least one seat"}}
/holds/not-an-id/confirm 404 {"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}
/holds/4d507a48-c79f-46c5-8c27 200 {"bookingId":"73b0b052-c2a5-47e0-9c11-b71257b5a37e","seatIds":["B-4-7","B-4-8"]}
```

</details>

<details><summary><code>13:42</code> Bash: Look at the browser helpers, first results and what Docker still holds of this project</summary>

```
S=/scratch; cat $S/shorten.sh $S/shorten-clean.sh $S/clean-machine.sh; cat $S/webports.sh $S/ports.yml; cat $S/final-mut/*.out 2>/dev/null | head -40; ls -a /project; docker volume ls -q | grep -i "seat\|^sb-"; docker image ls --format '{{.Repository}} {{.Size}}' | grep -i "seat\|^sb-"
```
Result:

```
# Gives every new hold of a user named "Short ..." only 5 seconds. Ends by itself.
cd /project
docker compose exec -T postgres sh -c 'end=$(( $(date +%s) + ${1:-100} )); while [ $(date +%s) -lt $end ]; do
 psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE holds SET expires_at = clock_timestamp() + interval '"'5 seconds'"' WHERE status = '"'active'"' AND user_id LIKE '"'Short %'"' AND expires_at > clock_timestamp() + interval '"'1 minute'"'"; sleep 0.2; done' sh "$1"
end=$(( $(date +%s) + 60 )); while [ $(date +%s) -lt $end ]; do
psql -q -U seats -d seats -c "UPDATE holds SET expires_at = clock_timestamp() + interval '5 seconds' WHERE status = 'active' AND user_id LIKE 'Short %' AND expires_at > clock_timestamp() + interval '1 minute'"; sleep 0.2; done
# An empty Docker inside a container: no images, no cache, free ports. As close to a new computer as I can get here.
P=/project
docker rm -fv seat-clean-machine >/dev/null 2>&1
docker run -d --privileged --name seat-clean-machine -v $P:/repo:ro docker:dind >/dev/null 2>&1 || exit 1
box() { docker exec seat-clean-machine sh -c "$1"; }
until box 'docker info >/dev/null 2>&1'; do sleep 1; done
box 'apk add -q git npm curl && git config --global safe.directory "*" && git clone -q /repo /work && cd /work && git log --oneline -1 && docker images -q | wc -l && docker compose version'
s=$(date +%s); box 'cd /work && nohup docker compose up >/up.log 2>&1 &'
until box 'curl -sf localhost:3000 >/dev/null && curl -sf localhost:8080/health'; do sleep 1; [ $(( $(date +%s)-s )) -gt 600 ] && { echo TIMEOUT; box 'tail -30 /up.log'; exit 1; }; done
echo; echo "docker compose up: page and API answer after $(( $(date +%s)-s )) s"
box 'curl -s localhost:3000/api/events/summer-concert -H "X-User-Id: x"; echo; cd /work; docker compose ps --format "{{.Service}} {{.Status}}"'
box 'cd /work && npm test 2>&1 | grep -E "^(ℹ (tests|pass|fail)|Tests:|Test Suites:)|●.*›|rror TS"'
box 'cd /work && docker compose run --rm test npm test -- --randomize 2>&1 | grep -E "^(Tests:|Test Suites:|Seed)|●.*›"'
box 'cd /work && npm run load 2>&1 | sed -n "/users want/,\$p"; npm run load 2>&1 | sed -n "/users want/,\$p"; git status --short'
#!/bin/bash
# webports.sh PROJECT WEBPORT APIPORT: gives a running copy ports on 127.0.0.1, and lets the holds of users called "Short ..." end after 4 seconds.
P=$1; docker rm -f $P-ports $P-short >/dev/null 2>&1
docker run -d --rm --init --name $P-ports --network ${P}_default -p 127.0.0.1:$2:3000 -p 127.0.0.1:$3:8080 $P-server node -e "const n=require('net');for(const [p,h] of [[3000,'web'],[8080,'proxy']])n.createServer(c=>{const u=n.connect(p,h);c.pipe(u).pipe(c);c.on('error',()=>u.destroy());u.on('error',()=>c.destroy())}).listen(p)" >/dev/null
docker run -d --rm --init --name $P-short --network ${P}_default $P-server node -e "const {Client}=require('/app/node_modules/pg');(async()=>{const d=new Client('postgres://seats:seats@postgres:5432/seats');await d.connect();for(;;){await d.query(\"UPDATE holds SET expires_at=clock_timestamp()+interval '4 s' WHERE status='active' AND user_id LIKE 'Short%' AND expires_at>clock_timestamp()+interval '1 min'\");await new Promise(r=>setTimeout(r,50))}})()" >/dev/null
sleep 1; curl -s -o /dev/null -w "page %{http_code}\n" http://127.0.0.1:$2; curl -s -o /dev/null -w "api %{http_code}\n" http://127.0.0.1:$3/health
services:
  proxy:
    ports: ["127.0.0.1:18080:8080", "127.0.0.1:${WEB_PORT:-13109}:3000"]
applied
applied
applied
applied
.git/
proxy/
server/
web/
.gitignore  72B
AI_MISTAKES.md  13.4K
DECISIONS.md  21.0K
DESIGN.md  4.8K
README.md  10.1K
SPEC.md  21.0K
TASK.md  11.0K
docker-compose.yml  4.5K
package.json  315B
sb-fin-seatlock_postgres-data
sb-fin-confirmlock-test 550MB
sb-fin-seatlock-test 550MB
sb-fin-holdlock-test 550MB
sb-fin-confirmlock-load 540MB
sb-fin-holdlock-load 540MB
sb-fin-seatlock-load 540MB
sb-fin-confirmlock-server 354MB
sb-fin-seatlock-server 354MB
sb-fin-holdlock-server 354MB
sb-requests-test 550MB
sb-requests-load 540MB
sb-upgrade-new-server 354MB
sb-requests-server 354MB
sb-merged-test 549MB
sb-merged-load 540MB
sb-merged-server 354MB
sb-requests-web 292MB
sb-fin-holdlock-web 292MB
sb-fin-confirmlock-web 292MB
sb-upgrade-new-web 292MB
sb-fin-holdlock-web-test 1.05GB
sb-merged-web 292MB
sb-fin-seatlock-web 292MB
[... 23 lines cut ...]
sb-web-load 540MB
sb-web-server 354MB
sb-core8-test 549MB
sb-tools-test 549MB
sb-core8-load 540MB
sb-core8-server 354MB
sb-tools-load 540MB
sb-tools-server 354MB
sb-web-web-test 1.05GB
sb-web-web 292MB
sb-abnew-test 549MB
sb-abnew-load 540MB
sb-abnew-server 354MB
sb-core-test 549MB
sb-core-load 540MB
sb-core-server 354MB
sb-abnew-web 292MB
sb-tools-web 292MB
sb-background-m-web 292MB
sb-tools-web-test 1.05GB
sb-abnew-web-test 1.05GB
sb-background-m-web-test 1.05GB
seat-booking-test 502MB
sb-try-test 502MB
sb-abold-test 502MB
sb-try-server 354MB
sb-abold-server 354MB
seat-booking-server 354MB
sb-upgrade-old-server 354MB
seat-booking-web 292MB
sb-core8-web 292MB
sb-try-web 292MB
sb-upgrade-old-web 292MB
sb-core-web 292MB
sb-abold-web 292MB
sb-core8-web-test 955MB
sb-try-web-test 955MB
sb-abold-web-test 955MB
sb-core-web-test 955MB
seat-booking-web-test 955MB
```

</details>

**AI, 13:42:**

I have everything for the browser check. Now I wait for the two background checks. After them come the speed measurement on a quiet computer, the browser flows and the last documents.

<details><summary><code>13:43</code> Bash: Read the results of the update test and the first removed protections</summary>

```
cat /scratch/tasks; S=/scratch; for f in $S/final-mut/*.out; do echo "=== $(basename $f .out)"; cat $f; done; cat $S/upgrade.js | head -40
```
Result:

```
##### from fad69ee
old version started: exit 0
/events/summer-concert/holds 201 {"holdId":"4d507a48-c79f-46c5-8c27-8d16b6fb958d","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"2026-12-26T13:51:50.001Z"}
/events/summer-concert/holds 409 {"error":{"code":"SEAT_UNAVAILABLE","message":"Seat B-4-7 is not free","unavailable":["B-4-7"]}}
/events/summer-concert/holds 400 {"error":{"code":"INVALID_REQUEST","message":"Choose at least one seat"}}
/holds/not-an-id/confirm 404 {"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}
/holds/4d507a48-c79f-46c5-8c27 200 {"bookingId":"73b0b052-c2a5-47e0-9c11-b71257b5a37e","seatIds":["B-4-7","B-4-8"]}
updated to the new version: exit 0
Database ready (2 new migrations)
5 of 5 saved answers are the same in every byte
job of the old version is still there: true expire-hold
the new worker finished it: true
##### from production
old version started: exit 0
/events/summer-concert/holds 201 {"holdId":"5cbee0bb-dd50-4368-bb02-320f2bb9a122","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"2026-12-26T13:52:55.151Z"}
/events/summer-concert/holds 409 {"error":{"code":"SEAT_UNAVAILABLE","message":"Seat B-4-7 is not free","unavailable":["B-4-7"]}}
/events/summer-concert/holds 400 {"error":{"code":"INVALID_REQUEST","message":"Choose at least one seat"}}
/holds/not-an-id/confirm 404 {"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}
/holds/5cbee0bb-dd50-4368-bb02 200 {"bookingId":"ae9c6551-0460-4433-b86f-b0f990e5300e","seatIds":["B-4-7","B-4-8"]}
updated to the new version: exit 0
Database ready (2 new migrations)
5 of 5 saved answers are the same in every byte
job of the old version is still there: true expire-hold
the new worker finished it: true

[exited with code 0]
=== claimrace
=== confirmlock
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 1 failed, 4 passed, 5 total
Tests:       1 failed, 5 passed, 6 total
Time:        5.711 s
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
SERVER TESTS FAILED (/scratch/run/fin-confirmlock/test.log)
exit 1
=== holdlock
FAIL test/t2-confirm-or-expire.test.ts (12.159 s)
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Test Suites: 1 failed, 4 passed, 5 total
Tests:       1 failed, 5 passed, 6 total
Time:        14.764 s
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
SERVER TESTS FAILED (/scratch/run/fin-holdlock/test.log)
exit 1
=== noclaim
=== offercommit
applied
=== ownlimit
=== seatlock
T2: the confirm won 22 runs, the expiry won 28
FAIL test/t1-same-seat.test.ts
Test Suites: 1 failed, 4 passed, 5 total
Tests:       1 failed, 5 passed, 6 total
Time:        7.716 s
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
SERVER TESTS FAILED (/scratch/run/fin-seatlock/test.log)
exit 1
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
```

</details>

<details><summary><code>13:43</code> Bash: Add the missing limits and files to the README</summary>

```
python3 - <<'EOF'
def edit(p,pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a[:80]); s=s.replace(a,b)
    open(p,'w').write(s)
edit('README.md',[
 ("- **Large groups** can wait a long time on the waitlist,","- **A very popular seat:** requests for it wait for each other. If one has to wait for more than 3 seconds, it gets a 503 `SERVER_BUSY` with `Retry-After: 2`. Nothing is saved then, so the same `Idempotency-Key` works again.\n- **A seat can look free** for up to 0.5 seconds after someone else took it, because each API reads the seat map only about twice a second. A user's own changes show at once, and holding a seat always checks the real state.\n- **Large groups** can wait a long time on the waitlist,"),
 ("| R8: rate limit | `modules/rate-limiting/` |","| R8: rate limit | `modules/rate-limiting/`, `modules/holds/application/early-limit.ts` |"),
 ("| R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |","| R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |\n| The seat map | `modules/events/application/seat-map.service.ts` |"),
])
edit('SPEC.md',[("they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.","they get a 503 and the connections are free again. DESIGN.md names it as one of the first things to break.")])
EOF
rtk proxy git diff --stat | cat; bash -c 'grep -n "3 to 5 s\|3 s\|SERVER_BUSY" SPEC.md README.md DESIGN.md | cut -c1-220'
```
Result:

```
 README.md | 5 ++++-
 SPEC.md   | 2 +-
 2 files changed, 5 insertions(+), 2 deletions(-)
SPEC.md:76:**No request waits for ever.** The API and the workers wait at most 5 s for a free database connection, 3 s for a lock and 5 s for a statement. After that the transaction rolls back and the API answers 503 `SE
SPEC.md:151:- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND`, `ENTRY_NOT_WAITING` and `SERVER_BUSY`.
SPEC.md:160:- **A failed item** is logged, and the others go on. The next sweep tries it again. A lock that it doesn't get within 3 s counts as a failure too. So a stuck item uses one of the five places for 3 s, and the 
SPEC.md:208:- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. DESIGN.md names it a
README.md:132:- **A very popular seat:** requests for it wait for each other. If one has to wait for more than 3 seconds, it gets a 503 `SERVER_BUSY` with `Retry-After: 2`. Nothing is saved then, so the same `Idempotency
README.md:135:- **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by rep
```

</details>

**AI, 13:43:**

Those corrections are in place but not committed yet, because the new numbers belong in the same files. I'm waiting for the last four protections. Speed comes after that, with nothing else running.

<details><summary><code>13:43</code> Bash: Check that each removed protection made the right test fail</summary>

```
S=/scratch; grep -E "^===|FAIL|^Tests:|exit|●" /scratch/tasks | sort -u -s -k1,1000 >/dev/null; for f in $S/final-mut/*.out; do echo "=== $(basename $f .out)"; grep -E "^FAIL|^Tests:|●|NOT APPLIED|START FAILED|BUILD FAILED" $f | sort -u; done; sed -n '/●.*›/,/at Object/p' $S/run/fin-offercommit/test.log | head -40
```
Result:

```
=== claimrace
FAIL test/t5-idempotency.test.ts
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
Tests:       1 failed, 5 passed, 6 total
=== confirmlock
FAIL test/t2-confirm-or-expire.test.ts
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Tests:       1 failed, 5 passed, 6 total
=== holdlock
FAIL test/t2-confirm-or-expire.test.ts (12.159 s)
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
Tests:       1 failed, 5 passed, 6 total
=== noclaim
FAIL test/t5-idempotency.test.ts
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
Tests:       1 failed, 5 passed, 6 total
=== offercommit
BUILD FAILED (/scratch/run/fin-offercommit/build.log)
=== ownlimit
FAIL test/t4-rate-limit.test.ts
FAIL test/t5-idempotency.test.ts
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
  ● T5: the same hold request is sent twice with the same key, at the same moment › one hold exists, and both responses are identical
Tests:       2 failed, 4 passed, 6 total
=== seatlock
FAIL test/t1-same-seat.test.ts
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
Tests:       1 failed, 5 passed, 6 total
sed: can't read /scratch/run/fin-offercommit/test.log: No such file or directory
```

</details>

<details><summary><code>13:43</code> Bash: Check that the computer is quiet and read the measuring scripts</summary>

```
docker ps --format '{{.Names}}' | grep '^sb-'; docker stats --no-stream --format '{{.Name}} {{.CPUPerc}}' | sort -k2 -rn | head -5; uptime; S=/scratch; cat $S/measure-load.js | head -30; ls $S/ab-old $S/ab-new 2>&1 | head; cat $S/measure.js | sed -n 1,60p
```
Result:

```
[5 lines about other projects on this computer removed]
 16:43:59 up  6:38,  1 user,  load average: 2.88, 3.10, 3.15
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
  if (process.env.ONLY_LOAD) { await db.end(); return; }
  const sweeps = []; for (let k = 0; k < 3; k++) { const e = await event(); const ids = await Promise.all(Array.from({ length: 250 }, async (_, i) => (await send('POST', `/events/${e}/holds`, 'w' + randomUUID(), { seatIds: [seatIds[2 * i], seatIds[2 * i + 1]] })).holdId));
    await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE id = ANY($1)`, [ids]); const t = performance.now(); while ((await db.query(`SELECT 1 FROM holds WHERE id = ANY($1) AND status = 'active' LIMIT 1`, [ids])).rowCount) await pause(20); sweeps.push(Math.round(performance.now() - t)); }
  console.log('250 overdue holds without jobs, 3 times:', sweeps.join(', '), 'ms');
  for (const people of [100, 30000]) { const e = await event(); const holds = await Promise.all([1,2,3,4,5].map(async (r) => { const u = 'h' + randomUUID(); return [u, (await send('POST', `/events/${e}/holds`, u, { seatIds: [1,2,3,4].map((n) => `B-${r}-${n}`) })).holdId]; }));
    await db.query(`UPDATE seats SET status='booked' WHERE event_id=$1 AND section='B' AND status='free'`, [e]);
    await db.query(`INSERT INTO waitlist_entries (event_id,user_id,section,count) SELECT $1,'p'||g||'-'||$1,'B',1 FROM generate_series(1,$2::int) g`, [e, people]); await db.query('ANALYZE waitlist_entries');
    const j = [], m = []; for (let i = 0; i < 21; i++) { let t = performance.now(); await send('POST', `/events/${e}/waitlist`, `j${i}${e}`, { section: 'B', count: 1 }); j.push(performance.now() - t); t = performance.now(); await send('GET', '/me', `j${i}${e}`); m.push(performance.now() - t); }
/scratch/ab-old:
total 96
drwxrwxr-x  5 user user  4096 Dec 26 15:49 .
drwx------ 22 user user  4096 Dec 26 16:41 ..
-rw-rw-r--  1 user user    60 Dec 26 15:35 .gitignore
-rw-rw-r--  1 user user 10674 Dec 26 15:35 AI_MISTAKES.md
-rw-rw-r--  1 user user 12626 Dec 26 15:35 DECISIONS.md
-rw-rw-r--  1 user user  4815 Dec 26 15:35 DESIGN.md
-rw-rw-r--  1 user user  8471 Dec 26 15:35 README.md
-rw-rw-r--  1 user user 14869 Dec 26 15:35 SPEC.md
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

**AI, 13:44:**

Six of the seven are caught by the right test. The seventh, for T3, proves nothing yet: that copy didn't even build. I need to see why.

<details><summary><code>13:44</code> Bash: Read why the T3 copy did not build</summary>

```
S=/scratch; grep -vE '^#[0-9]+ (CACHED|DONE|sha256|extracting|\[)' $S/run/fin-offercommit/build.log | tail -30; sed -n 55,80p $S/run/fin-offercommit/server/src/modules/waitlist/application/serve-waitlist.use-case.ts; sed -n 1,86p /project/server/test/t3-worker-crash.test.ts
```
Result:

```
 > [test test 5/5] RUN npm run lint:
0.143 > lint
0.143 > eslint --max-warnings 0 .
0.143 
2.464 
2.464 /app/src/modules/waitlist/application/serve-waitlist.use-case.ts
2.464   65:17  error  SQL belongs in a repository  no-restricted-syntax
2.464   66:17  error  SQL belongs in a repository  no-restricted-syntax
2.464 
2.464 ✖ 2 problems (2 errors, 0 warnings)
2.464 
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

      // 2. Find the first person who fits. Almost always that is the first one we read. If a whole group left or got
      // another hold just now, reading again finds the people behind them.
      for (;;) {
        const entries = await this.waitlist.findEntriesThatFit(tx, section, seats.length);
        if (entries.length === 0) break;
        for (const entry of entries) {
          if (!(await this.waitlist.lockWaitingEntryForUpdate(tx, entry.id))) continue; // left the waitlist just now
          const hold = await this.holds.insertActiveHold(tx, section.eventId, entry.userId, entry.id);
          if (!hold) continue; // got another hold just now

          await tx.query('COMMIT');
          await tx.query('BEGIN');
          await this.waitlist.markOffered(tx, entry.id);
          const seatIds = pickSeats(seats, entry.count);
          await this.holds.insertHoldSeats(tx, hold.id, section.eventId, seatIds);
          await this.seats.markHeld(tx, section.eventId, seatIds);
          return hold.id;
        }
      }

      // 3. Nobody fits. The seats go back on sale and the section is done.
      await this.seats.putReleasingSeatsOnSale(tx, section);
      await this.sections.finishWaitlistCheck(tx, section);
      return null;
    });
  }
import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate } from './support/gate';
import { cancel, hold, me, seatStatus } from './support/holds';
import { join, offers, sellOut, waitUntilServed } from './support/waitlist';
import { waitUntil } from './support/wait';

describe('T3: a worker crashes while it gives released seats to the waitlist', () => {
  let db: Pool;
  let eventId: string;
  let holdId: string;
  let omar: string;
  let entries: Record<'sara' | 'ali' | 'huda', { user: string; entryId: string }>;
[... 32 lines cut ...]
      const { rows } = await db.query(`SELECT 1 FROM pg_stat_activity WHERE pid = $1`, [pid]);
      return { done: rows.length === 0, saw: pid };
    });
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

**AI, 13:44:**

The linter stopped it: my change put SQL into a use case, which the new layer rules forbid. That is the rule doing its job. I'm moving the same break into the repository, where it is allowed.

<details><summary><code>13:44</code> Bash: Commit after the first write of an offer, in a copy, and run T1 to T5</summary>

```
S=/scratch; cd /project; grep -n -A8 "markOffered" server/src/modules/waitlist/infrastructure/waitlist.repository.ts; python3 - <<'EOF'
p='/scratch/final-mutants.py'; s=open(p).read()
i=s.index(" 'offercommit':"); j=s.index("\n}",i)
s=s[:i]+""" 'offercommit': lambda: edit('modules/waitlist/infrastructure/waitlist.repository.ts', lambda s: s.replace("await tx.query(`UPDATE waitlist_entries SET status = 'offered'","await tx.query('COMMIT');\\n    await tx.query('BEGIN');\\n    await tx.query(`UPDATE waitlist_entries SET status = 'offered'")),"""+s[j:]
open(p,'w').write(s)
EOF
$S/final-mutants.sh /project offercommit; grep -A6 "async markOffered" $S/final-mut/offercommit/server/src/modules/waitlist/infrastructure/waitlist.repository.ts; sed -n '/● T3/,/at /p' $S/run/fin-offercommit/test.log | head -30
```
Result:

```
79:  async markOffered(tx: Tx, entryId: string): Promise<void> {
80-    await tx.query(`UPDATE waitlist_entries SET status = 'offered' WHERE id = $1`, [entryId]);
81-  }
82-
83-  async findOverdueHoldIdsOfWaitingUsers(tx: Tx, { eventId, section }: Section): Promise<string[]> {
84-    const holds: { id: string }[] = await tx.query(
85-      `SELECT h.id FROM waitlist_entries e JOIN holds h ON h.event_id = e.event_id AND h.user_id = e.user_id
86-       WHERE e.event_id = $1 AND e.section = $2 AND e.status = 'waiting'
87-         AND h.status = 'active' AND h.expires_at <= clock_timestamp()`,
=== offercommit
FAIL test/t3-worker-crash.test.ts
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 1 failed, 4 passed, 5 total
Tests:       1 failed, 5 passed, 6 total
Time:        8.329 s
  ● T3: a worker crashes while it gives released seats to the waitlist › right after its first write, three times in a row
SERVER TESTS FAILED (/scratch/run/fin-offercommit/test.log)
exit 1
  async markOffered(tx: Tx, entryId: string): Promise<void> {
    await tx.query('COMMIT');
    await tx.query('BEGIN');
    await tx.query(`UPDATE waitlist_entries SET status = 'offered' WHERE id = $1`, [entryId]);
  }

  async findOverdueHoldIdsOfWaitingUsers(tx: Tx, { eventId, section }: Section): Promise<string[]> {
  ● T3: a worker crashes while it gives released seats to the waitlist › right after its first write, three times in a row

    expect(received).toEqual(expected) // deep equality

    - Expected  - 4
    + Received  + 1

    - Array [
    -   "ali-d3352ed3-99de-4dcc-b1e6-c01a2885bd65",
    -   "sara-a8380a8f-3d31-42e8-afca-be3428ab257b",
    - ]
    + Array []

      53 |     await waitUntilServed(db, eventId);
      54 |     const result = await offers(db, eventId); // also fails if someone has two offers
    > 55 |     expect(Object.keys(result).sort()).toEqual([entries.sara.user, entries.ali.user].sort());
         |                                        ^
      56 |     expect(Object.values(result).flat().sort()).toEqual(['B-10-10', 'B-10-9']);
      57 |     expect((await me(entries.huda.user)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
      58 |     expect(await findProblems(db, eventId)).toEqual([]);

      at expectTwoOffersAndOneWaiting (test/t3-worker-crash.test.ts:55:40)
```

</details>

<details><summary><code>13:44</code> Bash: Compare the speed of the original and the new version in turns</summary>

```
S=/scratch; R=/project; rm -rf $S/ab-new; mkdir -p $S/ab-new; git -C $R archive refactoring | tar x -C $S/ab-new
(KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh abold $S/old-fad69ee) & (KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh abnew $S/ab-new) & wait
docker ps --format '{{.Names}} {{.Status}}' | grep '^sb-'; sleep 5; $S/ab.sh 6; $S/cpu.sh 4
```
Result:

```
exit 0
exit 0
sb-abnew-proxy-1 Up 1 second (healthy)
sb-abnew-worker-1-1 Up 3 seconds
sb-abnew-api-2-1 Up 3 seconds (healthy)
sb-abnew-api-1-1 Up 3 seconds (healthy)
sb-abnew-worker-2-1 Up 3 seconds
sb-abnew-postgres-1 Up 5 seconds (healthy)
sb-abnew-redis-1 Up 5 seconds (healthy)
sb-abnew-web-1 Up 5 seconds (healthy)
sb-abold-web-1 Up 7 seconds (healthy)
sb-abold-proxy-1 Up 8 seconds (healthy)
sb-abold-api-2-1 Up 10 seconds (healthy)
sb-abold-worker-2-1 Up 10 seconds
sb-abold-api-1-1 Up 10 seconds (healthy)
sb-abold-worker-1-1 Up 10 seconds
sb-abold-postgres-1 Up 12 seconds (healthy)
sb-abold-redis-1 Up 12 seconds (healthy)
abold busy before 8%: p95 343 384 312 285 313, median 313
abnew busy before 7%: p95 263 254 270 234 237, median 254
abnew busy before 3%: p95 288 244 231 255 233, median 244
abold busy before 8%: p95 763 911 1178 319 291, median 763
abold busy before 5%: p95 279 339 314 300 331, median 314
abnew busy before 5%: p95 262 266 255 287 263, median 263
abnew busy before 8%: p95 269 288 267 248 281, median 269
abold busy before 9%: p95 1206 336 292 286 279, median 292
abold busy before 5%: p95 312 322 305 286 310, median 310
abnew busy before 5%: p95 314 268 266 260 338, median 268
abnew busy before 4%: p95 399 404 385 412 401, median 401
abold busy before 6%: p95 406 293 354 593 1204, median 406
abold CPU ms: both APIs 5467, Postgres 38784; median p95 1106 ms
abnew CPU ms: both APIs 4193, Postgres 8134; median p95 387 ms
abnew CPU ms: both APIs 3035, Postgres 7850; median p95 287 ms
abold CPU ms: both APIs 5744, Postgres 14912; median p95 346 ms
abold CPU ms: both APIs 5082, Postgres 18235; median p95 452 ms
abnew CPU ms: both APIs 3932, Postgres 10313; median p95 271 ms
abnew CPU ms: both APIs 3158, Postgres 10178; median p95 308 ms
abold CPU ms: both APIs 4700, Postgres 14933; median p95 318 ms
```

</details>

*13:45: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

<details><summary><code>13:46</code> Bash: Log slow query plans on the temporary copy of the original version</summary>

```
S=/scratch; cat > $S/slowplans.sh <<'EOF'
#!/bin/bash
# slowplans.sh NAME ROUNDS: logs the plan of every statement over 60 ms on a running copy, and shows CPU and p95 of each round.
S=/scratch; n=$1; pg() { docker exec -i sb-$n-postgres-1 psql -q -U seats -d seats "$@"; }
pg <<'SQL'
ALTER SYSTEM SET session_preload_libraries = 'auto_explain';
ALTER SYSTEM SET auto_explain.log_min_duration = '60ms';
ALTER SYSTEM SET log_autovacuum_min_duration = 0;
SELECT pg_reload_conf();
SQL
docker restart sb-$n-api-1-1 sb-$n-api-2-1 > /dev/null; sleep 6
for i in $(seq $2); do from=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ); a=$(docker exec sb-$n-postgres-1 awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat)
  r=$(docker run --rm --network sb-${n}_default -e ONLY_LOAD=1 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure-load.js:/app/measure.js:ro sb-$n-server node measure.js | awk '/^load/ {match($0,/p95 [0-9]+/); p=p " " substr($0,RSTART+4,RLENGTH-4)} END {print p}')
  b=$(docker exec sb-$n-postgres-1 awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat); docker logs --since $from sb-$n-postgres-1 > $S/plans-$n-$i.log 2>&1
  echo "round $i: Postgres CPU $(( (b - a) / 1000 )) ms, p95$r, plans over 60 ms: $(grep -c 'plan:' $S/plans-$n-$i.log), autoanalyze: $(grep -c 'automatic analyze' $S/plans-$n-$i.log)"; done
EOF
chmod +x $S/slowplans.sh; $S/slowplans.sh abold 10
```
Result:

```
ERROR:  unrecognized configuration parameter "auto_explain.log_min_duration"
 pg_reload_conf 
----------------
 t
(1 row)

round 1: Postgres CPU 29864 ms, p95 390 552 303 307 298, plans over 60 ms: 0, autoanalyze: 0
round 2: Postgres CPU 10895 ms, p95 305 360 321 295 287, plans over 60 ms: 0, autoanalyze: 0
round 3: Postgres CPU 11408 ms, p95 334 330 306 318 406, plans over 60 ms: 0, autoanalyze: 0
round 4: Postgres CPU 27046 ms, p95 761 665 313 515 1554, plans over 60 ms: 0, autoanalyze: 0
round 5: Postgres CPU 13473 ms, p95 333 294 312 298 288, plans over 60 ms: 0, autoanalyze: 0
round 6: Postgres CPU 24891 ms, p95 320 914 605 575 1105, plans over 60 ms: 0, autoanalyze: 0
round 7: Postgres CPU 29707 ms, p95 593 1385 323 780 1018, plans over 60 ms: 0, autoanalyze: 6
round 8: Postgres CPU 10207 ms, p95 312 351 323 294 385, plans over 60 ms: 0, autoanalyze: 0
round 9: Postgres CPU 27940 ms, p95 660 969 802 577 1123, plans over 60 ms: 0, autoanalyze: 0
round 10: Postgres CPU 29947 ms, p95 552 948 416 760 2006, plans over 60 ms: 0, autoanalyze: 0
```

</details>

<details><summary><code>13:47</code> Bash: Log the slow plans again and group them</summary>

```
S=/scratch; python3 - <<'EOF'
p='/scratch/slowplans.sh'; s=open(p).read()
s=s.replace("ALTER SYSTEM SET session_preload_libraries = 'auto_explain';\n","LOAD 'auto_explain';\nALTER SYSTEM SET session_preload_libraries = 'auto_explain';\n",1)
s=s.replace("'60ms'","'30ms'").replace("over 60 ms","over 30 ms"); open(p,'w').write(s)
EOF
$S/slowplans.sh abold 7; cd $S; python3 - <<'EOF'
import re,glob,collections
for f in sorted(glob.glob('/scratch/plans-abold-*.log')):
    t=open(f).read(); c=collections.Counter()
    for m in re.finditer(r'duration: ([\d.]+) ms  plan:\n(.*?)(?=\n\d{4}-\d\d-\d\d |\Z)',t,re.S):
        q=re.search(r'Query Text: (.*)',m[2])[1][:60]; nodes=' > '.join(re.findall(r'(Nested Loop|Hash Join|Hash Right Join|Hash Left Join|Merge \w+ Join|Merge Join|Seq Scan on \w+|Index Scan using \w+|Index Only Scan using \w+|Bitmap Heap Scan on \w+)',m[2]))
        c[(q,nodes)]+=1
    print(f.split('/')[-1]); [print('  ',n,k) for k,n in c.most_common(4)]
EOF
```
Result:

```
 pg_reload_conf 
----------------
 t
(1 row)

round 1: Postgres CPU 20760 ms, p95 778 579 489 506 416, plans over 30 ms: 172, autoanalyze: 0
round 2: Postgres CPU 9980 ms, p95 310 306 307 290 273, plans over 30 ms: 0, autoanalyze: 0
round 3: Postgres CPU 10082 ms, p95 309 306 288 294 306, plans over 30 ms: 0, autoanalyze: 0
round 4: Postgres CPU 19629 ms, p95 291 349 979 932 354, plans over 30 ms: 368, autoanalyze: 0
round 5: Postgres CPU 12082 ms, p95 323 331 300 324 590, plans over 30 ms: 46, autoanalyze: 0
round 6: Postgres CPU 29858 ms, p95 788 1005 1082 572 754, plans over 30 ms: 518, autoanalyze: 0
round 7: Postgres CPU 22439 ms, p95 320 352 501 984 1250, plans over 30 ms: 501, autoanalyze: 6
plans-abold-1.log
   170 ('SELECT s.id AS "seatId", s.section, s.row, s.number,', 'Nested Loop > Nested Loop > Index Scan using seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   2 ('INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $', '')
plans-abold-10.log
plans-abold-2.log
plans-abold-3.log
plans-abold-4.log
   368 ('SELECT s.id AS "seatId", s.section, s.row, s.number,', 'Nested Loop > Nested Loop > Index Scan using seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
plans-abold-5.log
   46 ('SELECT s.id AS "seatId", s.section, s.row, s.number,', 'Nested Loop > Nested Loop > Index Scan using seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
plans-abold-6.log
   517 ('SELECT s.id AS "seatId", s.section, s.row, s.number,', 'Nested Loop > Nested Loop > Index Scan using seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   1 ('INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $', '')
plans-abold-7.log
   498 ('SELECT s.id AS "seatId", s.section, s.row, s.number,', 'Nested Loop > Nested Loop > Index Scan using seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   3 ('INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $', '')
plans-abold-8.log
plans-abold-9.log
Shell cwd was reset to /project
```

</details>

<details><summary><code>13:48</code> Bash: Compare the slow plan with the fast one in detail</summary>

```
S=/scratch; python3 - <<'EOF'
import re
t=open('/scratch/plans-abold-6.log').read()
m=next(re.finditer(r'duration: ([\d.]+) ms  plan:\n(.*?)(?=\n\d{4}-\d\d-\d\d )',t,re.S)); print(m[1],'ms'); print(m[2])
EOF
cat > $S/explain-map.sql <<'EOF'
SET client_min_messages = warning;
SELECT event_id AS ev FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE event_id LIKE 'measure-%' ORDER BY b.created_at DESC LIMIT 1 \gset
SELECT count(*) AS live_seats_of_this_event FROM hold_seats WHERE event_id = :'ev' AND live;
PREPARE m(text, text) AS SELECT s.id AS "seatId", s.section, s.row, s.number,
  CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine' WHEN s.status = 'releasing' THEN 'held' ELSE s.status END AS status
  FROM seats s LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live LEFT JOIN holds h ON h.id = hs.hold_id
  WHERE s.event_id = $1 ORDER BY s.section, s.row, s.number;
\echo === as Postgres plans it now
EXPLAIN (ANALYZE, BUFFERS) EXECUTE m(:'ev', 'x');
ANALYZE seats, holds, hold_seats;
\echo === with fresh statistics
EXPLAIN (ANALYZE, BUFFERS) EXECUTE m(:'ev', 'x');
SELECT relname, n_live_tup, n_mod_since_analyze, last_autoanalyze, last_analyze FROM pg_stat_user_tables WHERE relname IN ('seats','holds','hold_seats');
EOF
docker exec -i sb-abold-postgres-1 psql -q -U seats -d seats < $S/explain-map.sql
```
Result:

```
31.899 ms
	Query Text: SELECT s.id AS "seatId", s.section, s.row, s.number,
	              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
	                   WHEN s.status = 'releasing' THEN 'held'
	                   ELSE s.status END AS status
	       FROM seats s
	       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
	       LEFT JOIN holds h ON h.id = hs.hold_id
	       WHERE s.event_id = $1 ORDER BY s.section, s.row, s.number
	Query Parameters: $1 = 'measure-3be7bebb-10ee-45f8-ab73-74aa145ba511', $2 = 'u805-b43d9396-84e3-40c6-bec5-9bfb12431576'
	Result  (cost=25.20..25.22 rows=1 width=48)
	  ->  Sort  (cost=25.20..25.20 rows=1 width=71)
	        Sort Key: s.section, s."row", s.number
	        ->  Nested Loop Left Join  (cost=1.12..25.19 rows=1 width=71)
	              ->  Nested Loop Left Join  (cost=0.83..16.88 rows=1 width=38)
	                    Join Filter: (hs.seat_id = s.id)
	                    ->  Index Scan using seats_pkey on seats s  (cost=0.42..8.44 rows=1 width=66)
	                          Index Cond: (event_id = 'measure-3be7bebb-10ee-45f8-ab73-74aa145ba511'::text)
	                    ->  Index Scan using one_live_hold_per_seat on hold_seats hs  (cost=0.41..8.43 rows=1 width=67)
	                          Index Cond: (event_id = 'measure-3be7bebb-10ee-45f8-ab73-74aa145ba511'::text)
	              ->  Index Scan using holds_pkey on holds h  (cost=0.29..8.30 rows=1 width=65)
	                    Index Cond: (id = hs.hold_id)
 live_seats_of_this_event 
--------------------------
                      431
(1 row)

=== as Postgres plans it now
                                                                            QUERY PLAN                                                                            
------------------------------------------------------------------------------------------------------------------------------------------------------------------
 Result  (cost=2992.72..3005.19 rows=499 width=48) (actual time=4.412..4.472 rows=500 loops=1)
   Buffers: shared hit=1017
   ->  Sort  (cost=2992.72..2993.96 rows=499 width=71) (actual time=4.410..4.425 rows=500 loops=1)
         Sort Key: s.section, s."row", s.number
         Sort Method: quicksort  Memory: 71kB
         Buffers: shared hit=1017
         ->  Hash Right Join  (cost=1698.82..2970.35 rows=499 width=71) (actual time=0.856..4.155 rows=500 loops=1)
               Hash Cond: (hs.seat_id = s.id)
               Buffers: shared hit=1011
               ->  Hash Right Join  (cost=758.55..2028.87 rows=457 width=100) (actual time=0.148..3.379 rows=431 loops=1)
                     Hash Cond: (h.id = hs.hold_id)
                     Buffers: shared hit=784
                     ->  Seq Scan on holds h  (cost=0.00..1092.50 rows=34650 width=65) (actual time=0.003..1.541 rows=34735 loops=1)
                           Buffers: shared hit=746
                     ->  Hash  (cost=752.83..752.83 rows=457 width=67) (actual time=0.113..0.114 rows=431 loops=1)
                           Buckets: 1024  Batches: 1  Memory Usage: 50kB
                           Buffers: shared hit=38
                           ->  Bitmap Heap Scan on hold_seats hs  (cost=27.96..752.83 rows=457 width=67) (actual time=0.029..0.072 rows=431 loops=1)
                                 Recheck Cond: ((event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text) AND live)
                                 Heap Blocks: exact=30
                                 Buffers: shared hit=38
                                 ->  Bitmap Index Scan on one_live_hold_per_seat  (cost=0.00..27.84 rows=457 width=0) (actual time=0.025..0.025 rows=431 loops=1)
                                       Index Cond: (event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text)
                                       Buffers: shared hit=8
               ->  Hash  (cost=934.04..934.04 rows=499 width=66) (actual time=0.702..0.702 rows=500 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 58kB
                     Buffers: shared hit=227
                     ->  Bitmap Heap Scan on seats s  (cost=32.28..934.04 rows=499 width=66) (actual time=0.086..0.628 rows=500 loops=1)
                           Recheck Cond: (event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text)
                           Heap Blocks: exact=218
                           Buffers: shared hit=227
                           ->  Bitmap Index Scan on seats_pkey  (cost=0.00..32.16 rows=499 width=0) (actual time=0.058..0.058 rows=687 loops=1)
                                 Index Cond: (event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text)
                                 Buffers: shared hit=9
 Planning:
   Buffers: shared hit=110
 Planning Time: 0.482 ms
 Execution Time: 4.556 ms
(38 rows)

[... 9 lines cut ...]
         ->  Hash Right Join  (cost=1702.79..2975.68 rows=498 width=71) (actual time=0.310..2.968 rows=500 loops=1)
               Hash Cond: (hs.seat_id = s.id)
               Buffers: shared hit=1011
               ->  Hash Right Join  (cost=763.83..2035.50 rows=464 width=100) (actual time=0.106..2.708 rows=431 loops=1)
                     Hash Cond: (h.id = hs.hold_id)
                     Buffers: shared hit=784
                     ->  Seq Scan on holds h  (cost=0.00..1093.35 rows=34735 width=65) (actual time=0.001..1.235 rows=34735 loops=1)
                           Buffers: shared hit=746
                     ->  Hash  (cost=758.03..758.03 rows=464 width=67) (actual time=0.084..0.084 rows=431 loops=1)
                           Buckets: 1024  Batches: 1  Memory Usage: 50kB
                           Buffers: shared hit=38
                           ->  Bitmap Heap Scan on hold_seats hs  (cost=28.01..758.03 rows=464 width=67) (actual time=0.023..0.050 rows=431 loops=1)
                                 Recheck Cond: ((event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text) AND live)
                                 Heap Blocks: exact=30
                                 Buffers: shared hit=38
                                 ->  Bitmap Index Scan on one_live_hold_per_seat  (cost=0.00..27.89 rows=464 width=0) (actual time=0.020..0.020 rows=431 loops=1)
                                       Index Cond: (event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text)
                                       Buffers: shared hit=8
               ->  Hash  (cost=932.73..932.73 rows=498 width=66) (actual time=0.201..0.201 rows=500 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 58kB
                     Buffers: shared hit=227
                     ->  Bitmap Heap Scan on seats s  (cost=32.28..932.73 rows=498 width=66) (actual time=0.054..0.154 rows=500 loops=1)
                           Recheck Cond: (event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text)
                           Heap Blocks: exact=218
                           Buffers: shared hit=227
                           ->  Bitmap Index Scan on seats_pkey  (cost=0.00..32.15 rows=498 width=0) (actual time=0.041..0.041 rows=687 loops=1)
                                 Index Cond: (event_id = 'measure-646be77c-2596-415a-acc6-ba4f937f2f44'::text)
                                 Buffers: shared hit=9
 Planning:
   Buffers: shared hit=193
 Planning Time: 0.593 ms
 Execution Time: 3.272 ms
(38 rows)

  relname   | n_live_tup | n_mod_since_analyze |       last_autoanalyze        |         last_analyze          
------------+------------+---------------------+-------------------------------+-------------------------------
 seats      |      81500 |                   0 | 2026-12-26 13:48:38.396539+00 | 2026-12-26 13:48:48.829978+00
 holds      |      34735 |                   0 | 2026-12-26 13:48:38.618121+00 | 2026-12-26 13:48:48.880383+00
 hold_seats |      64418 |                   0 | 2026-12-26 13:48:38.672309+00 | 2026-12-26 13:48:48.913749+00
(3 rows)
```

</details>

<details><summary><code>13:49</code> Bash: Look for slow query plans in the new version</summary>

```
S=/scratch; sed -i "s/'30ms'/'8ms'/; s/over 30 ms/over 8 ms/" $S/slowplans.sh; $S/slowplans.sh abnew 9; python3 - <<'EOF'
import re,glob,collections
seen={}; 
for f in sorted(glob.glob('/scratch/plans-abnew-*.log')):
    t=open(f).read(); c=collections.Counter()
    for m in re.finditer(r'duration: ([\d.]+) ms  plan:\n(.*?)(?=\n\d{4}-\d\d-\d\d |\Z)',t,re.S):
        q=re.sub(r'\s+',' ',re.search(r'Query Text: (.*?)(?=Query Parameters|\n\t\S)',m[2],re.S)[1])[:70]; nodes=' > '.join(re.findall(r'(Nested Loop[ \w]*|Hash [\w ]*Join|Merge [\w ]*Join|Seq Scan on \w+|Index Scan using \w+|Index Only Scan using \w+|Bitmap Heap Scan on \w+)',m[2]))
        c[(q,nodes)]+=1; seen.setdefault((q,nodes),(float(m[1]),m[2]))
    print(f.split('/')[-1]); [print('  ',n,k) for k,n in c.most_common(5)]
for k,(ms,p) in list(seen.items())[:3]: print('-----',ms,'ms'); print(p[:2600])
EOF
```
Result:

```
 pg_reload_conf 
----------------
 t
(1 row)

round 1: Postgres CPU 8693 ms, p95 312 286 267 297 249, plans over 8 ms: 15, autoanalyze: 0
round 2: Postgres CPU 8744 ms, p95 309 301 265 277 270, plans over 8 ms: 13, autoanalyze: 0
round 3: Postgres CPU 8772 ms, p95 311 263 275 289 297, plans over 8 ms: 16, autoanalyze: 0
round 4: Postgres CPU 8811 ms, p95 329 295 279 280 275, plans over 8 ms: 15, autoanalyze: 0
round 5: Postgres CPU 8908 ms, p95 302 288 258 261 282, plans over 8 ms: 15, autoanalyze: 5
round 6: Postgres CPU 8900 ms, p95 380 407 400 380 402, plans over 8 ms: 28, autoanalyze: 0
round 7: Postgres CPU 8919 ms, p95 409 432 358 427 392, plans over 8 ms: 42, autoanalyze: 0
round 8: Postgres CPU 8901 ms, p95 395 419 362 414 385, plans over 8 ms: 32, autoanalyze: 0
round 9: Postgres CPU 8925 ms, p95 415 397 381 366 371, plans over 8 ms: 27, autoanalyze: 0
plans-abnew-1.log
   12 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   2 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
   1 ("INSERT INTO seats (event_id,id,section,row,number) SELECT $1, s||'-'||", 'Nested Loop   > Nested Loop  ')
plans-abnew-2.log
   11 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   2 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
plans-abnew-3.log
   15 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   1 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
plans-abnew-4.log
   10 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   5 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
plans-abnew-5.log
   11 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   4 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
plans-abnew-6.log
   21 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   6 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
   1 ("UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)", 'Index Scan using seats_pkey')
plans-abnew-7.log
   29 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   13 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
plans-abnew-8.log
   25 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   7 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
plans-abnew-9.log
   17 ('SELECT s.id AS "seatId", CASE WHEN s.status = \'held\' AND h.user_id = $', 'Nested Loop Left Join   > Nested Loop Left Join   > Nested Loop Semi Join   > Index Scan using seats_pkey > Nested Loop   > Index Scan using holds_by_user > Index Only Scan using hold_seats_pkey > Index Scan using one_live_hold_per_seat > Index Scan using holds_pkey')
   10 ('SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE', 'Index Scan using seats_pkey')
----- 9.001 ms
	Query Text: INSERT INTO seats (event_id,id,section,row,number) SELECT $1, s||'-'||r||'-'||n, s, r, n FROM unnest($2::text[]) s, generate_series(1,10) r, generate_series(1,10) n
	Query Parameters: $1 = 'measure-f1b9eacf-fa0d-4c9b-be9c-7b04a0e563a0', $2 = '{A,B,C,D,E}'
	Insert on seats  (cost=0.01..17.53 rows=0 width=0)
	  ->  Nested Loop  (cost=0.01..17.53 rows=500 width=136)
	        ->  Function Scan on generate_series n  (cost=0.00..0.10 rows=10 width=4)
	        ->  Materialize  (cost=0.01..1.30 rows=50 width=36)
	              ->  Nested Loop  (cost=0.01..1.05 rows=50 width=36)
	                    ->  Function Scan on unnest s  (cost=0.00..0.05 rows=5 width=32)
	                    ->  Function Scan on generate_series r  (cost=0.00..0.10 rows=10 width=4)
----- 9.093 ms
	Query Text: SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE
	Query Parameters: $1 = 'measure-783736ab-8359-4897-877a-4165b3a108b7', $2 = '{C-2-3,C-3-4,A-6-10}'
	LockRows  (cost=0.41..8.44 rows=1 width=18)
	  ->  Index Scan using seats_pkey on seats  (cost=0.41..8.43 rows=1 width=18)
	        Index Cond: (event_id = 'measure-783736ab-8359-4897-877a-4165b3a108b7'::text)
	        Filter: (id = ANY ('{C-2-3,C-3-4,A-6-10}'::text[]))
----- 8.18 ms
	Query Text: SELECT s.id AS "seatId",
	              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
	                   WHEN s.status = 'releasing' THEN 'held'
	                   ELSE s.status END AS status
	       FROM seats s
	       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
	       LEFT JOIN holds h ON h.id = hs.hold_id
	       WHERE s.event_id = $1 AND s.id IN (
	         SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
	         WHERE holds.event_id = $1 AND holds.user_id = $2)
	Query Parameters: $1 = 'measure-a5626080-1592-461c-b843-208f110b17c8', $2 = 'u151-02d63f74-9c83-4649-b836-2019d712b338'
	Nested Loop Left Join  (cost=1.68..37.82 rows=1 width=38)
	  ->  Nested Loop Left Join  (cost=1.40..29.50 rows=1 width=28)
	        Join Filter: (hs.seat_id = s.id)
	        ->  Nested Loop Semi Join  (cost=0.98..21.06 rows=1 width=56)
	              ->  Index Scan using seats_pkey on seats s  (cost=0.41..8.43 rows=1 width=56)
	                    Index Cond: (event_id = 'measure-a5626080-1592-461c-b843-208f110b17c8'::text)
	              ->  Nested Loop  (cost=0.57..12.62 rows=1 width=6)
	                    ->  Index Scan using holds_by_user on holds  (cost=0.29..8.30 rows=1 width=16)
	                          Index Cond: (user_id = 'u151-02d63f74-9c83-4649-b836-2019d712b338'::text)
	                          Filter: (event_id = 'measure-a5626080-1592-461c-b843-208f110b17c8'::text)
	                    ->  Index Only Scan using hold_seats_pkey on hold_seats own  (cost=0.29..4.31 rows=1 width=22)
	                          Index Cond: ((hold_id = holds.id) AND (seat_id = s.id))
	        ->  Index Scan using one_live_hold_per_seat on hold_seats hs  (cost=0.41..8.43 rows=1 width=67)
	              Index Cond: (event_id = 'measure-a5626080-1592-461c-b843-208f110b17c8'::text)
	  ->  Index Scan using holds_pkey on holds h  (cost=0.29..8.30 rows=1 width=65)
	        Index Cond: (id = hs.hold_id)
```

</details>

<details><summary><code>13:50</code> Bash: Compare two forms of the query for a user's own seats on a new event</summary>

```
S=/scratch; cat > $S/own.sql <<'EOF'
SET client_min_messages = warning;
SELECT 'fresh-' || gen_random_uuid() AS ev \gset
INSERT INTO events VALUES (:'ev','x',now(),'UTC');
INSERT INTO sections (event_id, section) SELECT :'ev', unnest('{A,B,C,D,E}'::text[]);
INSERT INTO seats (event_id,id,section,row,number,status) SELECT :'ev', s||'-'||r||'-'||n, s, r, n, CASE WHEN r<=8 THEN 'held' ELSE 'free' END FROM unnest('{A,B,C,D,E}'::text[]) s, generate_series(1,10) r, generate_series(1,10) n;
WITH h AS (INSERT INTO holds (event_id,user_id,status,created_at,expires_at) SELECT :'ev','u'||g,'active',now(),now()+interval '1 hour' FROM generate_series(1,100) g RETURNING id, user_id)
INSERT INTO hold_seats (hold_id,event_id,seat_id) SELECT h.id, :'ev', s.id FROM (SELECT id, row_number() over () rn FROM h) h JOIN (SELECT id, row_number() over (ORDER BY id) rn FROM seats WHERE event_id=:'ev' AND status='held') s ON (s.rn-1)/4+1=h.rn;
PREPARE a(text,text) AS SELECT s.id, CASE WHEN s.status='held' AND h.user_id=$2 AND h.expires_at>clock_timestamp() THEN 'mine' WHEN s.status='releasing' THEN 'held' ELSE s.status END AS status
 FROM seats s LEFT JOIN hold_seats hs ON hs.event_id=s.event_id AND hs.seat_id=s.id AND hs.live LEFT JOIN holds h ON h.id=hs.hold_id
 WHERE s.event_id=$1 AND s.id IN (SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id=holds.id WHERE holds.event_id=$1 AND holds.user_id=$2);
PREPARE b(text,text) AS SELECT s.id, CASE WHEN s.status='held' AND h.user_id=$2 AND h.expires_at>clock_timestamp() THEN 'mine' WHEN s.status='releasing' THEN 'held' ELSE s.status END AS status
 FROM seats s LEFT JOIN hold_seats hs ON hs.event_id=s.event_id AND hs.seat_id=s.id AND hs.live LEFT JOIN holds h ON h.id=hs.hold_id
 WHERE s.event_id=$1 AND s.id = ANY (ARRAY(SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id=holds.id WHERE holds.event_id=$1 AND holds.user_id=$2));
\echo ---- IN, user without a hold
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE a(:'ev','nobody');
\echo ---- ARRAY, user without a hold
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE b(:'ev','nobody');
\echo ---- IN, user with 4 seats
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE a(:'ev','u7');
\echo ---- ARRAY, user with 4 seats
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE b(:'ev','u7');
\echo ---- same rows
EXECUTE a(:'ev','u7'); EXECUTE b(:'ev','u7');
ANALYZE seats, holds, hold_seats;
\echo ==== with statistics: IN, then ARRAY, user without a hold
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE a(:'ev','nobody');
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE b(:'ev','nobody');
EOF
docker exec -i sb-abnew-postgres-1 psql -q -U seats -d seats < $S/own.sql
```
Result:

```
---- IN, user without a hold
                                                 QUERY PLAN                                                  
-------------------------------------------------------------------------------------------------------------
 Nested Loop Left Join (actual time=0.540..0.541 rows=0 loops=1)
   Buffers: shared hit=1885
   ->  Nested Loop Left Join (actual time=0.540..0.540 rows=0 loops=1)
         Join Filter: (hs.seat_id = s.id)
         Buffers: shared hit=1885
         ->  Nested Loop Semi Join (actual time=0.540..0.540 rows=0 loops=1)
               Buffers: shared hit=1885
               ->  Index Scan using seats_pkey on seats s (actual time=0.007..0.085 rows=500 loops=1)
                     Index Cond: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
                     Buffers: shared hit=385
               ->  Nested Loop (actual time=0.001..0.001 rows=0 loops=500)
                     Buffers: shared hit=1500
                     ->  Index Scan using holds_by_user on holds (actual time=0.001..0.001 rows=0 loops=500)
                           Index Cond: (user_id = 'nobody'::text)
                           Filter: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
                           Buffers: shared hit=1500
                     ->  Index Only Scan using hold_seats_pkey on hold_seats own (never executed)
                           Index Cond: ((hold_id = holds.id) AND (seat_id = s.id))
                           Heap Fetches: 0
         ->  Index Scan using one_live_hold_per_seat on hold_seats hs (never executed)
               Index Cond: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
   ->  Index Scan using holds_pkey on holds h (never executed)
         Index Cond: (id = hs.hold_id)
 Planning:
   Buffers: shared hit=186
 Planning Time: 0.790 ms
 Execution Time: 0.580 ms
(27 rows)

---- ARRAY, user without a hold
                                           QUERY PLAN                                            
-------------------------------------------------------------------------------------------------
 Nested Loop Left Join (actual time=0.079..0.080 rows=0 loops=1)
   Buffers: shared hit=388
   InitPlan 1 (returns $1)
     ->  Nested Loop (actual time=0.005..0.005 rows=0 loops=1)
           Buffers: shared hit=3
           ->  Index Scan using holds_by_user on holds (actual time=0.004..0.005 rows=0 loops=1)
                 Index Cond: (user_id = 'nobody'::text)
                 Filter: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
                 Buffers: shared hit=3
           ->  Index Only Scan using hold_seats_pkey on hold_seats own (never executed)
                 Index Cond: (hold_id = holds.id)
                 Heap Fetches: 0
   ->  Nested Loop Left Join (actual time=0.079..0.079 rows=0 loops=1)
         Join Filter: (hs.seat_id = s.id)
         Buffers: shared hit=388
         ->  Index Scan using seats_pkey on seats s (actual time=0.079..0.079 rows=0 loops=1)
               Index Cond: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
               Filter: (id = ANY ($1))
               Rows Removed by Filter: 500
               Buffers: shared hit=388
         ->  Index Scan using one_live_hold_per_seat on hold_seats hs (never executed)
               Index Cond: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
   ->  Index Scan using holds_pkey on holds h (never executed)
         Index Cond: (id = hs.hold_id)
 Planning:
   Buffers: shared hit=38
 Planning Time: 0.398 ms
 Execution Time: 0.121 ms
(28 rows)

---- IN, user with 4 seats
                                                         QUERY PLAN                                                          
-----------------------------------------------------------------------------------------------------------------------------
 Nested Loop Left Join (actual time=0.101..1.183 rows=4 loops=1)
   Buffers: shared hit=3478
[... 115 lines cut ...]
               Index Cond: ((event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text) AND (seat_id = s.id))
   ->  Index Scan using holds_pkey on holds h (never executed)
         Index Cond: (id = hs.hold_id)
 Planning:
   Buffers: shared hit=212
 Planning Time: 0.655 ms
 Execution Time: 0.045 ms
(34 rows)

                                                      QUERY PLAN                                                       
-----------------------------------------------------------------------------------------------------------------------
 Nested Loop Left Join (actual time=0.006..0.007 rows=0 loops=1)
   Buffers: shared hit=3
   InitPlan 1 (returns $1)
     ->  Nested Loop (actual time=0.004..0.004 rows=0 loops=1)
           Buffers: shared hit=3
           ->  Index Scan using holds_by_user on holds (actual time=0.003..0.003 rows=0 loops=1)
                 Index Cond: (user_id = 'nobody'::text)
                 Filter: (event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text)
                 Buffers: shared hit=3
           ->  Index Only Scan using hold_seats_pkey on hold_seats own (never executed)
                 Index Cond: (hold_id = holds.id)
                 Heap Fetches: 0
   ->  Nested Loop Left Join (actual time=0.006..0.006 rows=0 loops=1)
         Buffers: shared hit=3
         ->  Bitmap Heap Scan on seats s (actual time=0.006..0.006 rows=0 loops=1)
               Recheck Cond: ((event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text) AND (id = ANY ($1)))
               Buffers: shared hit=3
               ->  Bitmap Index Scan on seats_pkey (actual time=0.005..0.005 rows=0 loops=1)
                     Index Cond: ((event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text) AND (id = ANY ($1)))
                     Buffers: shared hit=3
         ->  Index Scan using one_live_hold_per_seat on hold_seats hs (never executed)
               Index Cond: ((event_id = 'fresh-7a7ee57b-3bb5-431d-b334-c0a350c3106d'::text) AND (seat_id = s.id))
   ->  Index Scan using holds_pkey on holds h (never executed)
         Index Cond: (id = hs.hold_id)
 Planning:
   Buffers: shared hit=38
 Planning Time: 0.265 ms
 Execution Time: 0.037 ms
(28 rows)
```

</details>

<details><summary><code>13:50</code> Bash: Measure each kind of request with the processor time, both versions in turns</summary>

```
S=/scratch; python3 - <<'EOF'
S='/scratch/'
s=open(S+'measure-load.js').read()
def sub(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
sub("log.push({ ms: performance.now() - t, code });","log.push({ ms: performance.now() - t, code, kind: path.endsWith('/seats') ? 'map' : path.endsWith('/confirm') ? 'confirm' : 'hold' });")
sub("console.log(run ? `load ${run}` : 'warm-up',","const q95 = (k) => { const x = log.filter((l) => l.kind === k).map((l) => l.ms).sort((a, b) => a - b); return Math.round(x[Math.ceil(x.length * 0.95) - 1]); }; kinds.push([p95, q95('map'), q95('hold'), q95('confirm'), Math.round(1000 * sec)]);\n    if (0) console.log(run ? `load ${run}` : 'warm-up',")
sub("const p95s = [];","const p95s = [], kinds = [];")
sub("console.log('median p95 of 5:', med(p95s), 'ms');","const c = (i) => med(kinds.slice(1).map((k) => k[i])); console.log(`p95 all ${c(0)}, map ${c(1)}, hold ${c(2)}, confirm ${c(3)} ms, run ${c(4)} ms`);")
open(S+'measure-kinds.js','w').write(s)
EOF
cat > $S/kinds.sh <<'EOF'
#!/bin/bash
# kinds.sh ROUNDS NAME...  p95 for each kind of request, with the CPU time of the APIs, Postgres, Redis and nginx, and the processor's speed.
S=/scratch; rounds=$1; shift
use() { for c in "$@"; do docker exec $c awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat; done | awk '{s+=$1} END {printf "%d", s/1000}'; }
one() { A="sb-$1-api-1-1 sb-$1-api-2-1"; a=$(use $A); d=$(use sb-$1-postgres-1); x=$(use sb-$1-proxy-1)
  r=$(docker run --rm --network sb-$1_default -e ONLY_LOAD=1 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure-kinds.js:/app/measure.js:ro sb-$1-server node measure.js)
  echo "$1: $r; CPU ms APIs $(( $(use $A) - a )), Postgres $(( $(use sb-$1-postgres-1) - d )), nginx $(( $(use sb-$1-proxy-1) - x )); $(awk '/MHz/ {s+=$4; n++} END {printf "%d MHz", s/n}' /proc/cpuinfo), $(cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | sort -n | tail -1 | cut -c1-2) C"; }
for i in $(seq $rounds); do for n in "$@"; do one $n; done; done
EOF
chmod +x $S/kinds.sh; docker restart sb-abnew-api-1-1 sb-abnew-api-2-1 sb-abold-api-1-1 sb-abold-api-2-1 > /dev/null; sleep 6; $S/kinds.sh 8 abnew abold
```
Result:

```
abnew: p95 all 258, map 262, hold 232, confirm 150 ms, run 400 ms; CPU ms APIs 4226, Postgres 5564, nginx 750; 5219 MHz, 16 C
abold: p95 all 356, map 372, hold 369, confirm 280 ms, run 600 ms; CPU ms APIs 6119, Postgres 12541, nginx 774; 5220 MHz, 16 C
abnew: p95 all 248, map 252, hold 240, confirm 100 ms, run 400 ms; CPU ms APIs 3349, Postgres 5325, nginx 743; 5218 MHz, 16 C
abold: p95 all 368, map 372, hold 376, confirm 290 ms, run 600 ms; CPU ms APIs 5179, Postgres 12360, nginx 742; 5217 MHz, 16 C
abnew: p95 all 257, map 259, hold 241, confirm 87 ms, run 400 ms; CPU ms APIs 3031, Postgres 5275, nginx 734; 5055 MHz, 16 C
abold: p95 all 352, map 361, hold 345, confirm 285 ms, run 500 ms; CPU ms APIs 4831, Postgres 12186, nginx 733; 4766 MHz, 16 C
abnew: p95 all 264, map 265, hold 249, confirm 51 ms, run 400 ms; CPU ms APIs 2988, Postgres 5284, nginx 738; 5221 MHz, 16 C
abold: p95 all 366, map 365, hold 367, confirm 293 ms, run 500 ms; CPU ms APIs 4802, Postgres 12266, nginx 736; 5218 MHz, 16 C
abnew: p95 all 263, map 272, hold 254, confirm 93 ms, run 400 ms; CPU ms APIs 2886, Postgres 5321, nginx 2876; 5217 MHz, 16 C
abold: p95 all 364, map 371, hold 360, confirm 287 ms, run 600 ms; CPU ms APIs 4793, Postgres 12642, nginx 741; 5218 MHz, 16 C
abnew: p95 all 364, map 376, hold 248, confirm 189 ms, run 500 ms; CPU ms APIs 2905, Postgres 5265, nginx 7144; 5215 MHz, 16 C
abold: p95 all 403, map 437, hold 380, confirm 264 ms, run 600 ms; CPU ms APIs 4743, Postgres 12258, nginx 3089; 5219 MHz, 16 C
abnew: p95 all 358, map 365, hold 270, confirm 187 ms, run 500 ms; CPU ms APIs 3091, Postgres 5338, nginx 7445; 5217 MHz, 16 C
abold: p95 all 464, map 503, hold 396, confirm 264 ms, run 700 ms; CPU ms APIs 4869, Postgres 11512, nginx 5759; 4859 MHz, 16 C
abnew: p95 all 373, map 386, hold 273, confirm 219 ms, run 500 ms; CPU ms APIs 2945, Postgres 5536, nginx 7242; 5178 MHz, 16 C
abold: p95 all 432, map 473, hold 387, confirm 255 ms, run 700 ms; CPU ms APIs 4855, Postgres 11381, nginx 6166; 5219 MHz, 16 C
```

</details>

<details><summary><code>13:51</code> Bash: Count the blocked ports in nginx while the load repeats, then after a pause</summary>

```
S=/scratch; tw() { docker exec sb-$1-proxy-1 awk '/^TCP:/ {print "waiting ports " $7}' /proc/net/sockstat; }
docker exec sb-abnew-proxy-1 cat /proc/sys/net/ipv4/ip_local_port_range /proc/sys/net/ipv4/tcp_tw_reuse; cat /project/proxy/default.conf
echo "--- before (idle for a while)"; tw abnew
for i in 1 2 3 4 5 6; do $S/kinds.sh 1 abnew | sed 's/;.*nginx/; nginx/;s/;[^;]*MHz.*//'; tw abnew; done
echo "--- wait 65 s without requests, nothing restarted"; sleep 65; tw abnew; $S/kinds.sh 1 abnew | sed 's/;.*nginx/; nginx/;s/;[^;]*MHz.*//'; tw abnew
```
Result:

```
32768	60999
2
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
        # Replaces what the client sent. $proxy_add_x_forwarded_for would keep it, and anyone could make up an address.
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}

# The page's address. It also leads to the API, so the browser needs no other address and no CORS.
server {
    listen 3000;
    proxy_connect_timeout 1s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $remote_addr; # as above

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
--- before (idle for a while)
waiting ports 29354
abnew: p95 all 236, map 247, hold 227, confirm 121 ms, run 400 ms; nginx 761
waiting ports 32324
abnew: p95 all 255, map 262, hold 231, confirm 81 ms, run 400 ms; nginx 739
waiting ports 33267
abnew: p95 all 230, map 238, hold 226, confirm 59 ms, run 400 ms; nginx 740
waiting ports 39182
abnew: p95 all 258, map 264, hold 241, confirm 60 ms, run 400 ms; nginx 744
waiting ports 43909
abnew: p95 all 264, map 280, hold 243, confirm 68 ms, run 400 ms; nginx 2463
waiting ports 44341
abnew: p95 all 339, map 352, hold 242, confirm 176 ms, run 500 ms; nginx 5544
waiting ports 48908
--- wait 65 s without requests, nothing restarted
waiting ports 168
abnew: p95 all 245, map 262, hold 232, confirm 116 ms, run 400 ms; nginx 764
waiting ports 6285
```

</details>

<details><summary><code>13:53</code> Bash: See what happens when the ports run out, and try kept connections in a copy</summary>

```
S=/scratch; rm -rf $S/ab-keep; cp -r $S/ab-new $S/ab-keep; python3 - <<'EOF'
p='/scratch/ab-keep/proxy/default.conf'; s=open(p).read()
def sub(a,b,n=1):
    global s
    assert s.count(a)==n,(a,s.count(a)); s=s.replace(a,b)
sub("    server api-2:3000 resolve max_fails=0;\n","    server api-2:3000 resolve max_fails=0;\n    keepalive 32;\n    keepalive_timeout 4s;\n")
sub("upstream api {","proxy_http_version 1.1;\nproxy_set_header Connection \"\";\n\nupstream api {")
sub("        proxy_set_header X-Forwarded-For $remote_addr;\n","        proxy_set_header X-Forwarded-For $remote_addr;\n        proxy_set_header Connection \"\";\n")
sub("    proxy_set_header X-Forwarded-For $remote_addr; # as above\n","    proxy_set_header X-Forwarded-For $remote_addr; # as above\n    proxy_set_header Connection \"\";\n")
open(p,'w').write(s)
EOF
docker exec sb-abnew-proxy-1 nginx -v; KEEP=1 SKIP_WEB=1 SKIP_SERVER=1 $S/check.sh abkeep $S/ab-keep; docker exec sb-abkeep-proxy-1 nginx -t 2>&1 | tail -1
load() { docker run --rm --network sb-$1_default -e ONLY_LOAD=1 -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure-load.js:/app/measure.js:ro sb-$1-server node measure.js; }
tw() { docker exec sb-$1-proxy-1 awk '/^TCP:/ {print "waiting ports " $7}' /proc/net/sockstat; }
echo "=== without kept connections"; for i in 1 2 3 4 5 6 7 8; do load abnew | grep -vE "warm-up" | cut -c1-260 | tail -2 | head -1; tw abnew; done; docker logs --since 5m sb-abnew-proxy-1 2>&1 | grep -oE "\([0-9]+: [A-Za-z ]+\)|no live upstreams|timed out" | sort | uniq -c
echo "=== with kept connections"; for i in 1 2 3 4 5 6 7 8; do $S/kinds.sh 1 abkeep | sed 's/;.*nginx/; nginx/;s/;[^;]*MHz.*//'; done; tw abkeep; docker logs sb-abkeep-proxy-1 2>&1 | grep -oE "\([0-9]+: [A-Za-z ]+\)|prematurely closed|timed out" | sort | uniq -c
```
Result:

```
nginx version: nginx/1.29.8
exit 0
nginx: configuration file /etc/nginx/nginx.conf test is successful
=== without kept connections
load 5 booked 375, double 0, p95 214 ms, slowest 238 ms, 0.3 s, {"SEAT_UNAVAILABLE":795}
waiting ports 12123
load 5 booked 390, double 0, p95 250 ms, slowest 272 ms, 0.4 s, {"SEAT_UNAVAILABLE":800}
waiting ports 18119
load 5 booked 392, double 0, p95 236 ms, slowest 257 ms, 0.4 s, {"SEAT_UNAVAILABLE":790}
waiting ports 24129
load 5 booked 400, double 0, p95 360 ms, slowest 374 ms, 0.5 s, {"SEAT_UNAVAILABLE":783}
waiting ports 29751
load 5 booked 401, double 0, p95 370 ms, slowest 394 ms, 0.5 s, {"SEAT_UNAVAILABLE":787}
waiting ports 35340
load 5 booked 391, double 0, p95 364 ms, slowest 387 ms, 0.5 s, {"SEAT_UNAVAILABLE":802}
waiting ports 41434
load 5 booked 390, double 0, p95 379 ms, slowest 403 ms, 0.5 s, {"SEAT_UNAVAILABLE":796}
waiting ports 47234
load 5 booked 387, double 0, p95 361 ms, slowest 393 ms, 0.5 s, {"SEAT_UNAVAILABLE":792}
waiting ports 53545
      2 (111: Connection refused)
=== with kept connections
abkeep: p95 all 309, map 317, hold 275, confirm 104 ms, run 500 ms; nginx 763
abkeep: p95 all 304, map 314, hold 291, confirm 70 ms, run 500 ms; nginx 728
abkeep: p95 all 301, map 318, hold 286, confirm 75 ms, run 400 ms; nginx 735
abkeep: p95 all 300, map 315, hold 282, confirm 72 ms, run 400 ms; nginx 751
abkeep: p95 all 298, map 311, hold 293, confirm 62 ms, run 400 ms; nginx 722
abkeep: p95 all 401, map 414, hold 284, confirm 197 ms, run 600 ms; nginx 5195
abkeep: p95 all 388, map 410, hold 291, confirm 205 ms, run 500 ms; nginx 5542
abkeep: p95 all 392, map 408, hold 278, confirm 206 ms, run 500 ms; nginx 5419
waiting ports 46032
```

</details>

<details><summary><code>13:54</code> Bash: Simulate 800 open pages for 75 seconds without and with kept connections</summary>

```
S=/scratch; cat > $S/open-pages.js <<'EOF'
// Like PAGES open pages: each asks for the seat map and /me, waits a second, and asks again. Prints every 15 seconds.
const http = require('http'); const { randomUUID } = require('crypto'); const pages = Number(process.env.PAGES), end = Date.now() + 1000 * Number(process.env.SECONDS); const tag = randomUUID().slice(0, 8);
const agent = new http.Agent({ keepAlive: true, maxSockets: Infinity }); let ms = [], codes = {};
const get = (path, user) => new Promise((done) => { const t = performance.now(); const finish = (c) => { codes[c] = (codes[c] ?? 0) + 1; ms.push(performance.now() - t); done(); };
  http.get({ host: 'proxy', port: 3000, path: '/api' + path, agent, headers: { 'X-User-Id': user } }, (r) => { r.resume(); r.on('end', () => finish(r.statusCode)); r.on('error', () => finish('broken')); }).on('error', (e) => finish(e.code)); });
const wait = (n) => new Promise((r) => setTimeout(r, n));
const print = () => { ms.sort((a, b) => a - b); console.log(`${Math.round(ms.length / 15)} answers/s, 95% within ${Math.round(ms[Math.floor(ms.length * 0.95)] ?? 0)} ms, ${JSON.stringify(codes)}`); ms = []; codes = {}; };
const timer = setInterval(print, 15000);
Promise.all(Array.from({ length: pages }, async (_, i) => { await wait(Math.random() * 1000); while (Date.now() < end) { await Promise.all([get('/events/summer-concert/seats', `p${i}-${tag}`), get('/me', `p${i}-${tag}`)]); await wait(1000); } })).then(() => { clearInterval(timer); process.exit(0); });
EOF
sleep 60
for n in abnew abkeep; do echo "=== $n"; a=$(docker exec sb-$n-proxy-1 awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat); docker run --rm --network sb-${n}_default -e PAGES=800 -e SECONDS=76 -v $S/open-pages.js:/app/m.js:ro sb-$n-server node m.js; docker exec sb-$n-proxy-1 awk '/^TCP:/ {print "waiting ports " $7}' /proc/net/sockstat; b=$(docker exec sb-$n-proxy-1 awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat); echo "nginx CPU $(( (b-a)/1000 )) ms"; docker logs --since 80s sb-$n-proxy-1 2>&1 | grep -oE "\([0-9]+: [A-Za-z ]+\)|prematurely closed|no live upstreams|timed out" | sort | uniq -c; done
```
Result:

```
=== abnew
1597 answers/s, 95% within 3 ms, {"200":23954}
1597 answers/s, 95% within 3 ms, {"200":23950}
1596 answers/s, 95% within 4 ms, {"200":23938}
1599 answers/s, 95% within 3 ms, {"200":23988}
1597 answers/s, 95% within 4 ms, {"200":23948}
waiting ports 293
nginx CPU 7202 ms
=== abkeep
1596 answers/s, 95% within 4 ms, {"200":23939}
1597 answers/s, 95% within 4 ms, {"200":23950}
1596 answers/s, 95% within 4 ms, {"200":23945}
1595 answers/s, 95% within 5 ms, {"200":23928}
1594 answers/s, 95% within 5 ms, {"200":23910}
waiting ports 402
nginx CPU 7248 ms
```

</details>

<details><summary><code>13:58</code> Bash: Read the user's holds only once, test it and compare the speed</summary>

```
S=/scratch; cd /project; docker compose -p sb-abkeep -f $S/run/abkeep/docker-compose.yml --profile test --profile load down -v > /dev/null 2>&1
python3 - <<'EOF'
p='server/src/modules/events/infrastructure/seat.repository.ts'; s=open(p).read()
a="""       WHERE s.event_id = $1 AND s.id IN (
         SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
         WHERE holds.event_id = $1 AND holds.user_id = $2)`,"""
b="""       WHERE s.event_id = $1 AND s.id = ANY (ARRAY(
         SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
         WHERE holds.event_id = $1 AND holds.user_id = $2))`,"""
assert s.count(a)==1; s=s.replace(a,b)
c="""their seats have changed because of this user. Reads the tables of the holds module, to find "mine".
"""
assert s.count(c)==1; s=s.replace(c,c+"""   * ARRAY makes Postgres read the user's holds once. With IN, it did so for each seat of an event it has no statistics for.
""")
open(p,'w').write(s)
EOF
rtk proxy git diff server | cat
rm -rf $S/ab-own; mkdir -p $S/ab-own; (git ls-files -co --exclude-standard -z | grep -zv Booking_Task.md | xargs -0 tar cf -) | tar xf - -C $S/ab-own
KEEP=1 SKIP_WEB=1 $S/check.sh abown $S/ab-own contract seat-map events me.test; docker restart sb-abnew-api-1-1 sb-abnew-api-2-1 > /dev/null; sleep 60; $S/kinds.sh 3 abown abnew
```
Result:

```
diff --git a/server/src/modules/events/infrastructure/seat.repository.ts b/server/src/modules/events/infrastructure/seat.repository.ts
index 7fca75f..e08f7da 100644
--- a/server/src/modules/events/infrastructure/seat.repository.ts
+++ b/server/src/modules/events/infrastructure/seat.repository.ts
@@ -18,6 +18,7 @@ export class SeatRepository {
   /**
    * Every seat that a hold of this user has ever had, as the user sees it now. The holds that are over matter too:
    * their seats have changed because of this user. Reads the tables of the holds module, to find "mine".
+   * ARRAY makes Postgres read the user's holds once. With IN, it did so for each seat of an event it has no statistics for.
    */
   findSeatsOfUser(tx: Tx, eventId: string, userId: string): Promise<Pick<SeatOnMap, 'seatId' | 'status'>[]> {
     return tx.query(
@@ -28,9 +29,9 @@ export class SeatRepository {
        FROM seats s
        LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
        LEFT JOIN holds h ON h.id = hs.hold_id
-       WHERE s.event_id = $1 AND s.id IN (
+       WHERE s.event_id = $1 AND s.id = ANY (ARRAY(
          SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
-         WHERE holds.event_id = $1 AND holds.user_id = $2)`,
+         WHERE holds.event_id = $1 AND holds.user_id = $2))`,
       [eventId, userId],
     );
   }
Test Suites: 4 passed, 4 total
Tests:       49 passed, 49 total
Time:        3.37 s
exit 0
abown: p95 all 263, map 284, hold 236, confirm 172 ms, run 400 ms; CPU ms APIs 4553, Postgres 5827, nginx 761; 5220 MHz, 16 C
abnew: p95 all 256, map 268, hold 245, confirm 126 ms, run 400 ms; CPU ms APIs 4444, Postgres 5698, nginx 773; 4911 MHz, 16 C
abown: p95 all 268, map 283, hold 244, confirm 128 ms, run 400 ms; CPU ms APIs 3497, Postgres 5665, nginx 746; 5217 MHz, 16 C
abnew: p95 all 257, map 268, hold 248, confirm 83 ms, run 400 ms; CPU ms APIs 3346, Postgres 5438, nginx 770; 5218 MHz, 16 C
abown: p95 all 267, map 273, hold 245, confirm 112 ms, run 400 ms; CPU ms APIs 3184, Postgres 5421, nginx 752; 5217 MHz, 16 C
abnew: p95 all 289, map 298, hold 261, confirm 105 ms, run 400 ms; CPU ms APIs 3201, Postgres 5521, nginx 795; 5218 MHz, 16 C
```

</details>

<details><summary><code>14:00</code> Bash: Commit, then measure the 50,000-seat event with the new and the original version</summary>

```
S=/scratch; cd /project; git add server && git commit -q -m "Read the user's holds once for the seat map

Without statistics for a new event, Postgres looked them up again for each of its seats.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -1
docker compose -p sb-abnew -f $S/run/abnew/docker-compose.yml --profile test --profile load down -v > /dev/null 2>&1
b() { docker run --rm --network sb-$1_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/$2:/app/$2:ro sb-$1-server node $2; }
docker restart sb-abold-api-1-1 sb-abold-api-2-1 sb-abown-api-1-1 sb-abown-api-2-1 >/dev/null; sleep 8
for n in abown abold; do echo "##### $n"; b $n bench.mjs; b $n bench2.mjs; done
```
Failed or refused:

```
Exit code 1
ok 1 file changed, 3 insertions(+), 2 deletions(-)
ok
0ba614a Read the user's holds once for the seat map
##### abown
node:internal/modules/cjs/loader:1580
  throw err;
  ^

Error: Cannot find module '/app/bench.mjs'
    at Module._resolveFilename (node:internal/modules/cjs/loader:1576:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1118:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1142:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1169:12)
    at Module._load (node:internal/modules/cjs/loader:1343:5)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  code: 'MODULE_NOT_FOUND',
  requireStack: []
}

Node.js v24.24.0
node:internal/modules/cjs/loader:1580
  throw err;
  ^

Error: Cannot find module '/app/bench2.mjs'
    at Module._resolveFilename (node:internal/modules/cjs/loader:1576:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1118:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1142:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1169:12)
    at Module._load (node:internal/modules/cjs/loader:1343:5)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  code: 'MODULE_NOT_FOUND',
  requireStack: []
}

Node.js v24.24.0
##### abold
node:internal/modules/cjs/loader:1580
  throw err;
  ^

Error: Cannot find module '/app/bench.mjs'
    at Module._resolveFilename (node:internal/modules/cjs/loader:1576:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1118:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1142:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1169:12)
    at Module._load (node:internal/modules/cjs/loader:1343:5)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  code: 'MODULE_NOT_FOUND',
  requireStack: []
}

Node.js v24.24.0
node:internal/modules/cjs/loader:1580
  throw err;
  ^

Error: Cannot find module '/app/bench2.mjs'
    at Module._resolveFilename (node:internal/modules/cjs/loader:1576:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1118:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1142:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1169:12)
    at Module._load (node:internal/modules/cjs/loader:1343:5)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  code: 'MODULE_NOT_FOUND',
  requireStack: []
}

Node.js v24.24.0
```

</details>

**AI, 14:01:**

The mount path broke, not the scripts: zsh reads `$2:ro` as "remove the file ending", so the files were mounted under the wrong name. I'm running the same measurement through bash.

<details><summary><code>14:01</code> Bash: Measure capacity of the new and the original version, one after the other</summary>

```
cat > /scratch/capacity.sh <<'EOF'
#!/bin/bash
# capacity.sh NAME...  runs both capacity scripts against running copies, one after the other.
S=/scratch
for n in "$@"; do echo "##### $n"; for f in bench.mjs bench2.mjs; do
  docker run --rm --network "sb-${n}_default" -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v "$S/$f:/app/$f:ro" "sb-$n-server" node "$f" 2>&1 | tail -40
done; done
EOF
chmod +x /scratch/capacity.sh; docker ps --format '{{.Names}} {{.Status}}' | grep '^sb-'; uptime; /scratch/capacity.sh abown abold
```
Result:

```
sb-abown-proxy-1 Up About a minute (healthy)
sb-abown-worker-2-1 Up 2 minutes
sb-abown-worker-1-1 Up 2 minutes
sb-abown-api-1-1 Up 18 seconds (healthy)
sb-abown-api-2-1 Up 18 seconds (healthy)
sb-abown-postgres-1 Up 2 minutes (healthy)
sb-abown-redis-1 Up 2 minutes (healthy)
sb-abown-web-1 Up 2 minutes (healthy)
sb-abold-web-1 Up 16 minutes (healthy)
sb-abold-proxy-1 Up 16 minutes (healthy)
sb-abold-api-2-1 Up 18 seconds (healthy)
sb-abold-worker-2-1 Up 16 minutes
sb-abold-api-1-1 Up 18 seconds (healthy)
sb-abold-worker-1-1 Up 16 minutes
sb-abold-postgres-1 Up 16 minutes (healthy)
sb-abold-redis-1 Up 16 minutes (healthy)
 17:01:05 up  6:55,  1 user,  load average: 4.24, 5.25, 5.67
##### abown
warm-up: 6168 answers/s, 33 KB each, p50 7 ms, p95 15 ms, failed 0
seat map,    500 seats: 7946 answers/s, 33 KB each, p50 6 ms, p95 11 ms, failed 0
seat map, 50,000 seats: 179 answers/s, 3500 KB each, p50 106 ms, p95 178 ms, failed 0
/me: 4620 answers/s, 0 KB each, p50 11 ms, p95 18 ms, failed 0
warm-up holds: 2705 requests/s, p50 122 ms, p95 169 ms, {"201":495,"400":5}
3,000 holds, different seats: 3346 requests/s, p50 582 ms, p95 734 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1478 requests/s, p50 1112 ms, p95 1824 ms, {"201":1,"409":2999}
/me, not waiting: 4550 answers/s, p95 18 ms
2,000 joins, empty waitlist: 1157 joins/s, p95 1596 ms, {"201":2000}
/me, last of 30,000 waiting: 1970 answers/s, p95 39 ms
2,000 joins, 30,000 waiting already: 383 joins/s, p95 5100 ms, {"201":1659,"503":341}
##### abold
warm-up: 4098 answers/s, 33 KB each, p50 11 ms, p95 22 ms, failed 0
seat map,    500 seats: 4666 answers/s, 33 KB each, p50 10 ms, p95 19 ms, failed 0
seat map, 50,000 seats: 89 answers/s, 3500 KB each, p50 177 ms, p95 607 ms, failed 294
/me: 5940 answers/s, 0 KB each, p50 8 ms, p95 14 ms, failed 0
warm-up holds: 3497 requests/s, p50 95 ms, p95 129 ms, {"201":495,"400":5}
3,000 holds, different seats: 3660 requests/s, p50 521 ms, p95 656 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1559 requests/s, p50 987 ms, p95 1693 ms, {"201":1,"409":2999}
/me, not waiting: 5778 answers/s, p95 14 ms
2,000 joins, empty waitlist: 1166 joins/s, p95 1568 ms, {"201":2000}
/me, last of 30,000 waiting: 2139 answers/s, p95 36 ms
2,000 joins, 30,000 waiting already: 316 joins/s, p95 5963 ms, {"201":2000}
```

</details>

<details><summary><code>14:01</code> Bash: Show uncommitted files and the design document</summary>

```
cd /project; rtk proxy git status --short; cat DESIGN.md; grep -n -i "under a second\|0.5 second\|npm run load" README.md
```
Result:

```
 M README.md
 M SPEC.md
?? TASK.md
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
| 2 | **The rush of hold requests** | 3,800 per second for different seats, 1,600 for one seat | 200,000 requests would take about 50 seconds, and the page gives up after 10. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else |
| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |

How I would fix them, in this order:

1. **Seat map:** each API already reads it only about twice a second and shares it between all users. The next step is to remove `mine` from it, because the page already knows the user's own seats from `/me`. Then a CDN can send the same map to everyone. After that, send only the changes, with server-sent events.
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
| Redis down, or the log line that an API counts alone | A user can send up to 40 hold requests per minute during that time, not 10 (R8) |

I would watch the share of 409s without an alert. Many of them are normal when a popular event opens.

## An approach I rejected: trusting the queue

BullMQ could have been the only thing that starts expiries and offers. It is simpler and fast. But the API saves a hold in Postgres and then adds a job in Redis, and it can crash between the two. Redis can also lose its data. Then nobody would ever release those seats.

So the queue only makes things fast. Each worker also looks in Postgres every second for expired holds and unfinished waitlist checks. A job that is lost, repeated or early does no harm, because the worker locks the row and checks its status before doing anything. That check is what makes each piece of work happen exactly once, not the queue.

The cost is three small queries per worker every second, and up to about a second of delay when a job is lost.
57:npm run load
109:**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a lost connection. Other people's changes showed up in under a second when I measured it. The cost is many requests, and that is the first thing that would break at a larger size (see DESIGN.md).
133:- **A seat can look free** for up to 0.5 seconds after someone else took it, because each API reads the seat map only about twice a second. A user's own changes show at once, and holding a seat always checks the real state.
```

</details>

<details><summary><code>14:02</code> Bash: Repeat the capacity measurement in both orders with pauses</summary>

```
S=/scratch; (sleep 65; $S/capacity.sh abold; sleep 20; $S/capacity.sh abown; sleep 65; $S/capacity.sh abown; sleep 20; $S/capacity.sh abold) 2>&1 | grep -v warm-up
```
Result:

```
##### abold
seat map,    500 seats: 4552 answers/s, 33 KB each, p50 10 ms, p95 20 ms, failed 0
seat map, 50,000 seats: 88 answers/s, 3500 KB each, p50 188 ms, p95 600 ms, failed 317
/me: 5930 answers/s, 0 KB each, p50 8 ms, p95 15 ms, failed 0
3,000 holds, different seats: 3946 requests/s, p50 459 ms, p95 603 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1579 requests/s, p50 973 ms, p95 1679 ms, {"201":1,"409":2999}
/me, not waiting: 5820 answers/s, p95 15 ms
2,000 joins, empty waitlist: 1131 joins/s, p95 1626 ms, {"201":2000}
/me, last of 30,000 waiting: 2123 answers/s, p95 39 ms
2,000 joins, 30,000 waiting already: 230 joins/s, p95 8182 ms, {"201":2000}
##### abown
seat map,    500 seats: 7747 answers/s, 33 KB each, p50 6 ms, p95 12 ms, failed 0
seat map, 50,000 seats: 179 answers/s, 3500 KB each, p50 106 ms, p95 186 ms, failed 0
/me: 4796 answers/s, 0 KB each, p50 10 ms, p95 18 ms, failed 0
3,000 holds, different seats: 3499 requests/s, p50 544 ms, p95 672 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1524 requests/s, p50 1011 ms, p95 1738 ms, {"201":1,"409":2999}
/me, not waiting: 4663 answers/s, p95 18 ms
2,000 joins, empty waitlist: 1113 joins/s, p95 1652 ms, {"201":2000}
/me, last of 30,000 waiting: 1831 answers/s, p95 47 ms
2,000 joins, 30,000 waiting already: 378 joins/s, p95 5147 ms, {"201":1196,"503":804}
##### abown
seat map,    500 seats: 7337 answers/s, 33 KB each, p50 6 ms, p95 13 ms, failed 0
seat map, 50,000 seats: 179 answers/s, 3500 KB each, p50 105 ms, p95 191 ms, failed 0
/me: 4672 answers/s, 0 KB each, p50 11 ms, p95 18 ms, failed 0
3,000 holds, different seats: 3692 requests/s, p50 506 ms, p95 646 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1568 requests/s, p50 1007 ms, p95 1695 ms, {"201":1,"409":2999}
/me, not waiting: 4542 answers/s, p95 19 ms
2,000 joins, empty waitlist: 1121 joins/s, p95 1652 ms, {"201":2000}
/me, last of 30,000 waiting: 1878 answers/s, p95 43 ms
2,000 joins, 30,000 waiting already: 382 joins/s, p95 5104 ms, {"201":1847,"503":153}
##### abold
seat map,    500 seats: 4301 answers/s, 33 KB each, p50 11 ms, p95 21 ms, failed 0
seat map, 50,000 seats: 74 answers/s, 3500 KB each, p50 233 ms, p95 671 ms, failed 217
/me: 5680 answers/s, 0 KB each, p50 9 ms, p95 15 ms, failed 0
3,000 holds, different seats: 3726 requests/s, p50 499 ms, p95 621 ms, {"201":2970,"400":30}
3,000 holds, the same seat: 1581 requests/s, p50 1012 ms, p95 1672 ms, {"201":1,"409":2999}
/me, not waiting: 5439 answers/s, p95 17 ms
2,000 joins, empty waitlist: 1103 joins/s, p95 1672 ms, {"201":2000}
/me, last of 30,000 waiting: 1997 answers/s, p95 43 ms
2,000 joins, 30,000 waiting already: 350 joins/s, p95 5353 ms, {"201":2000}
```

</details>

<details><summary><code>14:02</code> Bash: Look at how /me reads its data before and after</summary>

```
cd /project; bash -c 'diff <(git show fad69ee:server/src/me/me.service.ts 2>/dev/null || git ls-tree -r --name-only fad69ee server/src | grep -i me) /dev/null | head -80'; ls server/src/modules server/src/modules/*/application; bash -c 'cat server/src/modules/*/application/*me*.ts' | head -80
```
Result:

```
1d0
< server/src/me.controller.ts
account/
events/
health/
holds/
idempotency/
rate-limiting/
rules/
waitlist/
seat-map.service.ts  2.3K
cancel-hold.use-case.ts  1.1K
confirm-hold.use-case.ts  2.4K
create-hold.use-case.ts  4.4K
early-limit.ts  1.7K
expire-hold.use-case.ts  1.4K
release-hold.ts  1.3K
idempotency.service.ts  2.7K
rate-limiter.ts  3.0K
users-per-address.ts  1.8K
join-waitlist.use-case.ts  2.4K
leave-waitlist.use-case.ts  904B
serve-waitlist.use-case.ts  4.0K
cat: 'server/src/modules/*/application/*me*.ts': No such file or directory
```

</details>

## User, 14:08

> How much time remaining for this task?

<details><summary><code>14:08</code> Bash: Compare how /me reads its data now and in the original version</summary>

```
cd /project; ls server/src/modules/account server/src/modules/account/*; bash -c 'cat $(find server/src/modules/account -name "*.ts" | grep -v module.ts)'; echo "=================== ORIGINAL"; rtk proxy git show fad69ee:server/src/me.controller.ts; echo "=================== snapshot now / before"; grep -rn -A22 "snapshot" server/src/database/*.ts server/src/shared 2>/dev/null | head -70; rtk proxy git grep -n -A14 "snapshot\|REPEATABLE READ" fad69ee -- server/src | head -60
```
Result:

```
infrastructure/
presentation/
server/src/modules/account/account.module.ts  219B
account.module.ts  219B
account.repository.ts  3.1K
account.controller.ts  935B
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

const SEAT_IDS = `ARRAY(
  SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
  WHERE hs.hold_id = h.id ORDER BY s.section, s.row, s.number) AS "seatIds"`;

export interface ActiveHold {
  holdId: string;
  seatIds: string[];
  expiresAt: Date;
  fromWaitlist: boolean;
}

export interface Booking {
  bookingId: string;
  seatIds: string[];
}

export interface WaitlistPlace {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting' | 'offered';
  position: number | null;
  offer: { status: 'active' | 'expired'; expiresAt: string } | null;
}

/** Everything about one user. It reads the tables of the holds and waitlist modules, but never writes to them. */
@Injectable()
export class AccountRepository {
  async findActiveHold(tx: Tx, userId: string): Promise<ActiveHold | null> {
    const [activeHold = null] = await tx.query(
      `SELECT h.id AS "holdId", ${SEAT_IDS}, h.expires_at AS "expiresAt",
              h.waitlist_entry_id IS NOT NULL AS "fromWaitlist"
       FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
       ORDER BY h.created_at DESC LIMIT 1`,
      [userId],
    );
    return activeHold;
  }

  findBookings(tx: Tx, userId: string): Promise<Booking[]> {
    return tx.query(
      `SELECT b.id AS "bookingId", ${SEAT_IDS}
       FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
      [userId],
    );
  }

  /**
   * Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
   * user joins that section again, so the page can say that it expired.
   */
  findWaitlist(tx: Tx, userId: string): Promise<WaitlistPlace[]> {
    return tx.query(
      `SELECT e.id AS "entryId", e.section, e.count, e.status,
              CASE e.status WHEN 'waiting' THEN (
                SELECT count(*)::int FROM waitlist_entries w
                WHERE w.event_id = e.event_id AND w.section = e.section AND w.status = 'waiting' AND w.seq <= e.seq
              ) END AS position,
              CASE e.status WHEN 'offered' THEN json_build_object(
                'status', CASE WHEN h.status = 'active' AND h.expires_at > clock_timestamp() THEN 'active' ELSE 'expired' END,
                'expiresAt', to_char(h.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
[... 72 lines cut ...]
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
=================== snapshot now / before
(eval):1: no matches found: server/src/database/*.ts
fad69ee:server/src/me.controller.ts:15:    // One snapshot for all the queries. Otherwise a hold confirmed in between could be missing from both lists.
fad69ee:server/src/me.controller.ts:16:    return this.db.transaction('REPEATABLE READ', async (tx) => {
fad69ee:server/src/me.controller.ts-17-      const [activeHold = null] = await tx.query(
fad69ee:server/src/me.controller.ts-18-        `SELECT h.id AS "holdId", ${SEAT_IDS}, h.expires_at AS "expiresAt",
fad69ee:server/src/me.controller.ts-19-                h.waitlist_entry_id IS NOT NULL AS "fromWaitlist"
fad69ee:server/src/me.controller.ts-20-         FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
fad69ee:server/src/me.controller.ts-21-         ORDER BY h.created_at DESC LIMIT 1`,
fad69ee:server/src/me.controller.ts-22-        [userId],
fad69ee:server/src/me.controller.ts-23-      );
fad69ee:server/src/me.controller.ts-24-      const bookings = await tx.query(
fad69ee:server/src/me.controller.ts-25-        `SELECT b.id AS "bookingId", ${SEAT_IDS}
fad69ee:server/src/me.controller.ts-26-         FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
fad69ee:server/src/me.controller.ts-27-        [userId],
fad69ee:server/src/me.controller.ts-28-      );
fad69ee:server/src/me.controller.ts-29-      // Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
fad69ee:server/src/me.controller.ts-30-      // user joins that section again, so the page can say that it expired.
```

</details>

<details><summary><code>14:08</code> Bash: Measure the processor time per /me answer in both versions</summary>

```
cat > /scratch/me-cpu.sh <<'EOF'
#!/bin/bash
# me-cpu.sh NAME...  /me only: answers per second and CPU time per answer of the APIs, Postgres and Redis.
S=/scratch
cat > $S/me-only.js <<'JS'
const http = require('http'); const agent = new http.Agent({ keepAlive: true, maxSockets: 50 }); let n = 0, bad = 0; const end = Date.now() + 5000;
const one = (i) => new Promise((d) => http.get({ host: 'proxy', port: 8080, path: '/me', agent, headers: { 'X-User-Id': 'me-' + i } }, (r) => { r.resume(); r.on('end', () => { n++; if (r.statusCode !== 200) bad++; d(); }); }).on('error', () => { bad++; d(); }));
Promise.all(Array.from({ length: 50 }, async (_, i) => { while (Date.now() < end) await one(i); })).then(() => { console.log(n, bad); process.exit(0); });
JS
use() { docker exec "$1" awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/cpu.stat; }
for n in "$@"; do a=$(( $(use sb-$n-api-1-1) + $(use sb-$n-api-2-1) )); p=$(use sb-$n-postgres-1); r=$(use sb-$n-redis-1)
  read count bad <<< "$(docker run --rm --network sb-${n}_default -v $S/me-only.js:/app/m.js:ro sb-$n-server node m.js)"
  a=$(( $(use sb-$n-api-1-1) + $(use sb-$n-api-2-1) - a )); p=$(( $(use sb-$n-postgres-1) - p )); r=$(( $(use sb-$n-redis-1) - r ))
  echo "$n: $(( count / 5 )) answers/s, failed $bad; CPU per answer: APIs $(( a / count )) us, Postgres $(( p / count )) us, Redis $(( r / count )) us"; done
EOF
chmod +x /scratch/me-cpu.sh; sleep 45; /scratch/me-cpu.sh abold abown abown abold
```
Result:

```
abold: 4669 answers/s, failed 0; CPU per answer: APIs 208 us, Postgres 1180 us, Redis 5 us
abown: 4875 answers/s, failed 0; CPU per answer: APIs 208 us, Postgres 1098 us, Redis 4 us
abown: 5065 answers/s, failed 0; CPU per answer: APIs 175 us, Postgres 1099 us, Redis 5 us
abold: 4815 answers/s, failed 0; CPU per answer: APIs 182 us, Postgres 1173 us, Redis 5 us
```

</details>

<details><summary><code>14:10</code> Bash: Measure /me and the waitlist again, with free ports in both nginx copies</summary>

```
S=/scratch; grep -n "keepAlive\|Connection\|fetch(\|maxSockets\|ONLY\|Array.from" $S/bench2.mjs | head; sed 's/capacity/capacity2/; s/for f in bench.mjs bench2.mjs/for f in bench2.mjs/' $S/capacity.sh > $S/capacity2.sh; chmod +x $S/capacity2.sh
tw() { docker exec sb-$1-proxy-1 awk '/^TCP:/ {print $7}' /proc/net/sockstat; }
sleep 62; echo "blocked ports before: old $(tw abold), new $(tw abown)"; $S/capacity2.sh abown abold | grep -v warm-up
```
Result:

```
2 matches in 2 files:

10:0:50 }, async (_, i) => { while (Date.now() < end) { const t = performance.now(...
15:0:2000 }, async (_, i) => { const t = performance.now(); const r = await fetch(...
blocked ports before: old 98, new 175
##### abown
/me, not waiting: 4759 answers/s, p95 18 ms
2,000 joins, empty waitlist: 1108 joins/s, p95 1658 ms, {"201":2000}
/me, last of 30,000 waiting: 1946 answers/s, p95 41 ms
2,000 joins, 30,000 waiting already: 381 joins/s, p95 5118 ms, {"201":1852,"503":148}
##### abold
/me, not waiting: 3887 answers/s, p95 23 ms
2,000 joins, empty waitlist: 1033 joins/s, p95 1784 ms, {"201":2000}
/me, last of 30,000 waiting: 1722 answers/s, p95 51 ms
2,000 joins, 30,000 waiting already: 344 joins/s, p95 5456 ms, {"201":2000}
```

</details>

<details><summary><code>14:10</code> Bash: Read the documents that still need the new numbers</summary>

```
cd /project; rtk proxy git diff README.md SPEC.md | cat; sed -n 40,140p README.md; tail -60 ~/.claude/plans/main-session-drafts/plan-for-review.md; cat ~/.claude/projects/this-project/memory/refactor-plan.md
```
Result:

````
diff --git a/README.md b/README.md
index c1c5879..410beaf 100644
--- a/README.md
+++ b/README.md
@@ -92,9 +92,10 @@ Where to find each rule in `server/src`:
 | R1, R2, R3: holding seats | `modules/holds/application/create-hold.use-case.ts`, `modules/holds/infrastructure/hold.repository.ts` |
 | R4, R5, R6: confirm, cancel, expire | `confirm-hold`, `cancel-hold` and `expire-hold.use-case.ts` in `modules/holds/application/`, `modules/holds/domain/hold.ts` |
 | R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.use-case.ts`, `modules/waitlist/domain/pick-seats.ts` |
-| R8: rate limit | `modules/rate-limiting/` |
+| R8: rate limit | `modules/rate-limiting/`, `modules/holds/application/early-limit.ts` |
 | R9: idempotency | `modules/idempotency/` |
 | R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |
+| The seat map | `modules/events/application/seat-map.service.ts` |
 
 **How the server code is organised:** each feature has its own folder in `server/src/modules/`, with up to four layers:
 
@@ -128,6 +129,8 @@ The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS
 - **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
 - **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone. With `MAX_USERS_PER_ADDRESS`, holding and joining can wait 250 ms more.
 - **`MAX_USERS_PER_ADDRESS`** also refuses real users if more than 20 of them share one address, as in an office or a mobile network. It doesn't replace a login.
+- **A very popular seat:** requests for it wait for each other. If one has to wait for more than 3 seconds, it gets a 503 `SERVER_BUSY` with `Retry-After: 2`. Nothing is saved then, so the same `Idempotency-Key` works again.
+- **A seat can look free** for up to 0.5 seconds after someone else took it, because each API reads the seat map only about twice a second. A user's own changes show at once, and holding a seat always checks the real state.
 - **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.
 - **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.
 
diff --git a/SPEC.md b/SPEC.md
index 76da395..e1f3455 100644
--- a/SPEC.md
+++ b/SPEC.md
@@ -205,7 +205,7 @@ The consistency check: no seat belongs to two active or confirmed holds, seat st
 
 - **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
 - **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
-- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. This belongs in DESIGN.md as one of the first things to break.
+- **A very popular seat** can use up an API's database connections while requests wait for it. If that takes longer than 3 to 5 seconds, they get a 503 and the connections are free again. DESIGN.md names it as one of the first things to break.
 - **Slow Redis:** a call over 250 ms counts as failed, and the request is counted in the memory of its API instead (D9).
 - **No login:** the API believes the `X-User-Id` header, as the task asks. Anyone can act as another user, and the limits per user only stop someone who keeps one name. All controllers get the user from `current-user.decorator.ts`, so that is the one place for a login.
 - **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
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
```
[... 103 lines cut ...]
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
---
name: refactor-plan
description: Approved refactoring of the seat booking repo - where the plan and progress are, and the user's decisions
metadata:
  type: project
---

On 2026-12-26 the user approved a refactoring in phases 0 to 10 (structure, same behaviour), then fixes 1 to 12.
Plan, progress and baseline numbers: `~/.claude/plans/main-session-drafts/plan-for-review.md`.

User's decisions: the limit per network address is off by default in compose (20 documented for production); new 429 (join, confirm) and 503 SERVER_BUSY answers are allowed. Fallback limit while Redis is down: 20 per API in memory (recommended, not objected to).

**Why:** The repo is a job application for an interview, where the user explains the code and changes one rule live.
**How to apply:** On 2026-12-26 the user asked for multiple agents to finish all remaining phases. Work is collected on the local branch `refactoring`; merge it into `production` only when the user says so. Push to GitHub only after asking. No CI on GitHub.
````

</details>

<details><summary><code>14:12</code> Bash: Start the real project fresh, run all tests and the load script twice</summary>

```
cat > /scratch/real-up.sh <<'EOF'
#!/bin/bash
# Takes down my two comparison copies, then starts the real project from nothing on port 3100.
S=/scratch; R=/project
for n in abold abown; do docker compose -p sb-$n -f $S/run/$n/docker-compose.yml --profile test --profile load down -v > /dev/null 2>&1; done
echo "my copies still running: $(docker ps -q --filter name=^sb- | wc -l)"
cd $R; export WEB_PORT=3100
echo "volumes of the project before: $(docker volume ls -q | grep -c '^seat-booking')"; ss -ltn | grep -E ':(3000|3100|8080|5432|6379) '
s=$(date +%s); docker compose up -d --build > $S/real-up.log 2>&1; echo "up: exit $?, $(( $(date +%s) - s )) s"; docker compose ps --format '{{.Service}} {{.Status}}'
curl -s -o /dev/null -w 'page %{http_code}\n' http://localhost:3100/; curl -s http://localhost:8080/health; echo; curl -s http://localhost:3100/api/rules; echo
s=$(date +%s); npm test > $S/real-test.log 2>&1; echo "npm test: exit $?, $(( $(date +%s) - s )) s"; grep -E '^(Test Suites|Tests):|✕|●|^. (tests|pass|fail) ' $S/real-test.log
npm run load > $S/real-load1.log 2>&1; echo "load 1: exit $?"; sed -n '/users want/,$p' $S/real-load1.log
npm run load > $S/real-load2.log 2>&1; echo "load 2: exit $?"; sed -n '/users want/,$p' $S/real-load2.log
EOF
chmod +x /scratch/real-up.sh; /scratch/real-up.sh
```
Result:

```
my copies still running: 0
volumes of the project before: 0
LISTEN 0      4096              0.0.0.0:3000       0.0.0.0:*          
LISTEN 0      4096                 [::]:3000          [::]:*          
up: exit 0, 5 s
api-1 Up 1 second (healthy)
api-2 Up 1 second (healthy)
postgres Up 4 seconds (healthy)
proxy Up Less than a second (health: starting)
redis Up 3 seconds (healthy)
web Up 3 seconds (healthy)
worker-1 Up 1 second
worker-2 Up 1 second
page 200
{"database":"up","redis":"up","instance":"api-1"}
{"maxSeatsPerHold":6,"holdMinutes":10}
npm test: exit 0, 46 s
ℹ tests 24
ℹ pass 24
ℹ fail 0
Test Suites: 31 passed, 31 total
Tests:       261 passed, 261 total
load 1: exit 0
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                391
Double bookings (from the database)           0
Failed requests, out of 2211                789
  SEAT_UNAVAILABLE                          789
95th percentile response time            457 ms
Total run time                            0.6 s
load 2: exit 0
1000 users want 1 to 4 of 500 seats, all at the same moment ...

Seats booked                                390
Double bookings (from the database)           0
Failed requests, out of 2215                785
  SEAT_UNAVAILABLE                          785
95th percentile response time            454 ms
Total run time                            0.6 s
```

</details>

<details><summary><code>14:12</code> ToolSearch: select:mcp__plugin_playwright_playwright__browser_run_code_unsafe,mcp__plugin_playwright_playwright__browser_navigate,mcp__plugin_playwright_playwright__browser</summary>


</details>

<details><summary><code>14:12</code> Bash: Read the browser flows and the sweep</summary>

```
S=/scratch; cat $S/flows.js; echo ------; cat $S/shorten.sh; echo ------; cat /project/server/src/worker/sweep.ts
```
Result:

```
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
    async 'server never answers, then it does'() {
      const p = await open('Frozen');
      await p.route('**/seats', () => {}); const t = Date.now();
      const message = await problem(p); const ms = Date.now() - t;
      await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' });
      return `${message} (after ${ms} ms) || message gone again: true`;
    },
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
[... 112 lines cut ...]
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

<details><summary><code>14:13</code> Bash: Find how the page switches language and shows errors</summary>

```
cd /project; bash -c 'grep -rnE "SERVER_BUSY|TOO_MANY|USERS_PER|\"ar\"|'"'ar'"'|dir=|lang=" web --include="*.ts" --include="*.tsx" --exclude-dir=node_modules --exclude-dir=.next | head -40'; cat web/shared/texts.ts
```
Result:

```
web/shared/texts.ts:41:  switch (new Intl.PluralRules('ar').select(maxSeats)) {
web/shared/time.ts:1:export type Language = 'en' | 'ar';
web/shared/time.ts:23:  const comma = language === 'ar' ? '،' : ',';
web/shared/problems.ts:35:    SERVER_BUSY: 'The server is very busy right now. Nothing was changed. Please try again in a moment.',
web/shared/problems.ts:44:    RATE_LIMITED: (problem) => `محاولات كثيرة. يمكنك المحاولة مرة أخرى بعد ${wait('ar', problem.waitSeconds)}.`,
web/shared/problems.ts:47:      `انتهى الوقت. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.${holdMinutes ? ` مدة الحجز المؤقت ${wait('ar', holdMinutes, 'minute')}.` : ''}`,
web/shared/problems.ts:53:    SERVER_BUSY: 'الخادم مشغول جدًا الآن. لم يتغير شيء. حاول مرة أخرى بعد قليل.',
web/app/layout.tsx:10:    <html lang="en" dir="ltr">
web/app/page.tsx:18:        <button className="quiet" onClick={() => setProfile({ name, language: language === 'en' ? 'ar' : 'en' })}>
web/features/booking/components/seat-ids.tsx:7:      <bdi dir="ltr" className="seat-id">
web/features/profile/components/name-form.tsx:16:        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_NAME_LENGTH} dir="auto" required />
web/features/profile/hooks/use-profile.ts:14:    const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
web/features/profile/hooks/use-profile.ts:24:    document.documentElement.dir = profile.language === 'ar' ? 'rtl' : 'ltr';
web/test/texts.test.ts:23:  'SERVER_BUSY',
web/test/texts.test.ts:29:  for (const language of ['en', 'ar'] as const) {
web/test/texts.test.ts:32:    for (const message of messages) assert.match(message, language === 'ar' ? ARABIC : LATIN);
web/test/texts.test.ts:37:  for (const language of ['en', 'ar'] as const) {
web/test/texts.test.ts:44:  const wait = (language: 'en' | 'ar', waitSeconds: number) => explain(language, { code: 'RATE_LIMITED', waitSeconds });
web/test/texts.test.ts:47:  assert.match(wait('ar', 57), /57 ثانية/);
web/test/texts.test.ts:48:  assert.match(wait('ar', 5), /5 ثوان/);
web/test/texts.test.ts:53:  assert.match(explain('ar', { code: 'SOMETHING_NEW' }), ARABIC);
web/test/texts.test.ts:76:  const expired = (language: 'en' | 'ar', holdMinutes?: number) => explain(language, { code: 'HOLD_EXPIRED' }, holdMinutes);
web/test/texts.test.ts:79:  assert.match(expired('ar', 10), /مدة الحجز المؤقت 10 دقائق\.$/);
web/test/texts.test.ts:80:  assert.match(expired('ar', 15), /مدة الحجز المؤقت 15 دقيقة\.$/);
web/test/texts.test.ts:81:  assert.match(expired('ar', 2), /مدة الحجز المؤقت دقيقتان\.$/);
web/test/texts.test.ts:82:  for (const language of ['en', 'ar'] as const) assert.doesNotMatch(expired(language), /\d|undefined/);
web/test/texts.test.ts:86:  for (const language of ['en', 'ar'] as const) {
web/test/time.test.ts:19:  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Dubai', 'ar'), 'الأحد 20 حزيران، 21:00 (Asia/Amman 20:00)');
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
  choose: (maxSeats: number) => (maxSeats === 1 ? 'Choose one free seat.' : `Choose up to ${maxSeats} free seats.`),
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

/** Arabic has different words for 1, 2, 3 to 10, and 11 to 99 seats. */
function chooseInArabic(maxSeats: number): string {
  switch (new Intl.PluralRules('ar').select(maxSeats)) {
    case 'one':
[... 7 lines cut ...]
    default:
      return `اختر حتى ${maxSeats} مقعد متاح.`;
  }
}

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
  choose: chooseInArabic,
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
```

</details>

<details><summary><code>14:13</code> Bash: Shorten holds of my test users while the browser flows run</summary>

```
bash /scratch/shorten.sh 110
```
Result:

```
Command running in background with ID: b2svd5d1n. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>14:13</code> Browser: http://localhost:3100</summary>

Result:

````
### Ran Playwright code
```js
await page.goto('http://localhost:3100');
```
### Page
- Page URL: http://localhost:3100/
- Page Title: Seat booking
### Snapshot r1
- [Snapshot](.playwright-mcp/page-2026-12-26T14-13-24-721Z.yml)
````

</details>

**AI, 14:13:**

The main flows and the extra ones can run at the same time, because each uses its own users.

<details><summary><code>14:13</code> Bash: Write the extra browser flows and check the event's seats</summary>

```
S=/scratch; cat > $S/flows2.js <<'EOF'
async (page) => {
  const browser = page.context().browser(); const run = Date.now().toString(36); const contexts = [];
  const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  async function open(name) { const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1100, height: 900 } }); contexts.push(ctx); const p = await ctx.newPage(); p.setDefaultTimeout(20000); await p.goto('http://localhost:3100'); await p.locator('form input').fill(name + ' ' + run); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); return p; }
  const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
  const api = (user, method, path, data) => page.request.fetch('http://localhost:8080' + path, { method, data, headers: { 'X-User-Id': user } });
  const until = async (p, id, want) => { await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); };
  const flows = {
    async 'live updates'() {
      const held = [], free = [];
      await Promise.all(['A-9-1', 'A-9-2', 'A-9-3', 'A-9-4'].map(async (id, w) => { const p = await open('Eyes ' + w);
        for (let i = 0; i < 8; i++) { const user = `live-${run}-${w}-${i}`; await p.waitForTimeout(Math.random() * 1000);
          const { holdId } = await (await api(user, 'POST', '/events/summer-concert/holds', { seatIds: [id] })).json(); let t = Date.now(); await until(p, id, 'held'); held.push(Date.now() - t);
          await api(user, 'DELETE', '/holds/' + holdId); t = Date.now(); await until(p, id, 'free'); free.push(Date.now() - t); } }));
      const show = (x) => { x.sort((a, b) => a - b); return `${x.length} times, middle ${x[x.length >> 1]} ms, slowest ${x.at(-1)} ms`; };
      return `held: ${show(held)} || free: ${show(free)}`;
    },
    async 'server busy, then the same key'() {
      const p = await open('Patient'); const keys = [], codes = [];
      p.on('response', (r) => { if (r.url().endsWith('/holds')) { codes.push(r.status()); keys.push(r.request().headers()['idempotency-key']); } });
      await seat(p, 'A-10-10').click(); const t = Date.now(); await p.locator('.now button').first().click(); await p.locator('.problem').waitFor();
      const message = await flat(p.locator('.problem')), ms = Date.now() - t;
      while (!(await seat(p, 'A-10-10').getAttribute('class')).includes('mine') && Date.now() - t < 40000) { await p.locator('.now button').first().click().catch(() => {}); await p.waitForTimeout(1500); }
      return `${message} (after ${ms} ms) || codes ${codes.join(' ')}, one key: ${new Set(keys).size === 1}, seat: ${await seat(p, 'A-10-10').getAttribute('class')}`;
    },
    async 'Arabic'() {
      const p = await open('سامر'); await p.locator('button.quiet').first().click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl');
      await seat(p, 'E-9-1').click(); await seat(p, 'E-9-2').click(); await p.locator('.now button').first().click(); await until(p, 'E-9-1', 'mine');
      const panel = await flat(p.locator('.now')); await p.screenshot({ path: '/scratch/arabic.png' });
      await p.locator('.now button').first().click(); await p.locator('ul li').first().waitFor();
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      return `dir ${await p.evaluate(() => document.documentElement.dir)} || ${await flat(p.locator('main > p').first())} || ${panel} || ${await flat(p.locator('ul'))} || scrolls sideways: ${wide}`;
    },
  };
  const results = await Promise.all(Object.entries(flows).map(async ([name, flow]) => { try { return `## ${name}\n${await flow()}`; } catch (e) { return `## ${name}\nFAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`; } }));
  await Promise.all(contexts.map((c) => c.close())); return results.join('\n');
}
EOF
cp $S/flows.js $S/flows2.js /project/.playwright-mcp/ 2>/dev/null; cd /project; git check-ignore .playwright-mcp; docker compose exec -T postgres sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT count(*) AS seats, count(*) FILTER (WHERE status = '"'free'"') AS free FROM seats WHERE event_id = '"'summer-concert'"'"'
```
Result:

```
 seats | free 
-------+------
   500 |  500
(1 row)
```

</details>

<details><summary><code>14:13</code> Browser: /scratch/flows.js</summary>

Failed or refused:

```
### Error
Error: File access denied: /scratch/flows.js is outside allowed roots. Allowed roots: /project/.playwright-mcp, /project
```

</details>

**AI, 14:13:**

The browser tool only reads files inside the project folder, so I'm using copies in its own temporary folder there. I'll delete them afterwards, because git doesn't ignore that folder.

<details><summary><code>14:13</code> Bash: Shorten holds of my test users during the flows</summary>

```
bash /scratch/shorten.sh 75
```
Result:

```
Command running in background with ID: biyd1zge5. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>14:13</code> Browser: /project/.playwright-mcp/flows.js</summary>

Result:

````
### Result
"## 429\nToo many tries. You can try again in 60 seconds. || 3 s later: Too many tries. You can try again in 57 seconds.\n## server never answers, then it does\nNo answer from the server. Check your connection and try again. (after 11322 ms) || message gone again: true\n## fresh profile\nSeat booking العربية Your name Use this name Enter your name to see the seats.\n## cancel seen by others\nheld after 840 ms, free after 986 ms, event: Sun 20 June, 21:00 (Asia/Amman 20:00)\n## lost a race\nSomeone was faster. Not free any more: ⁦B-1-1⁩. Nothing was held, so choose again. || Selected (2/6): B-1-1 B-1-2 Hold\n## no answer, then the same key\nNo answer from the server. Check your connection and try again. || same key: true, requests: 2\n## hold runs out\nThe time is over. Your hold expired and the seats were released. A hold lasts 10 minutes. || seat free again: true\n## confirm fails, then the hold runs out\nSomething went wrong on our side. Please try again. || after it ran out: The time is over. Your hold expired and the seats were released. A hold lasts 10 minutes.\n## waitlist, offer, confirm\nYour place in line: 1 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. / Your place in line: 2 (Number of seats: 2) Leave waitlist There are free seats here now. You can hold them yourself. || after 772 ms: Good news: there are seats for you from the waitlist! Seats: D-1-1 D-1-2 Time left to confirm: 10:00 Confirm Cancel || section: You ha [... 480 characters cut]
### Ran Playwright code
```js
// Run code from /project/.playwright-mcp/flows.js
```
````

</details>

<details><summary><code>14:13</code> Bash: Lock one seat for 14 seconds so the page meets a busy server</summary>

```
cd /project; docker compose exec -T postgres sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "BEGIN; SELECT id FROM seats WHERE event_id = '"'summer-concert'"' AND id = '"'A-10-10'"' FOR UPDATE; SELECT pg_sleep(14); COMMIT"'
```
Result:

```
Command running in background with ID: bk22kjg4c. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>14:13</code> Browser: /project/.playwright-mcp/flows2.js</summary>

Result:

````
### Result
"## live updates\nheld: 32 times, middle 443 ms, slowest 1206 ms || free: 32 times, middle 1005 ms, slowest 1006 ms\n## server busy, then the same key\nThe server is very busy right now. Nothing was changed. Please try again in a moment. (after 3304 ms) || codes 503 503 503 503 201, one key: true, seat: seat mine\n## Arabic\ndir rtl || الأحد 20 حزيران، 21:00 (Asia/Amman 20:00) || حجزك المؤقت المقاعد: E-9-1 E-9-2 الوقت المتبقي للتأكيد: 10:00 تأكيد الحجز إلغاء || E-9-1 E-9-2 || scrolls sideways: false"
### Ran Playwright code
```js
// Run code from /project/.playwright-mcp/flows2.js
```
````

</details>

<details><summary><code>14:14</code> Read: /scratch/arabic.png</summary>

Result:

```
[1 lines of this file were read]
```

</details>

<details><summary><code>14:14</code> Bash: Delete my flow copies, check the seat map query and find old numbers in the documents</summary>

```
cd /project; rm -f .playwright-mcp/flows.js .playwright-mcp/flows2.js; ls -la .playwright-mcp; rtk proxy git status --short; sed -n 1,75p server/src/modules/events/infrastructure/seat.repository.ts; echo ----; tail -30 AI_MISTAKES.md; echo ----; bash -c 'grep -nE "explain|1\.5 and 3|under a second|3,800|1,600|1,200|60 answers|19 mistakes|all 19|per second" README.md SPEC.md DESIGN.md DECISIONS.md AI_MISTAKES.md'
```
Result:

```
.gitignore  2B
page-2026-12-26T14-13-24-721Z.yml  38.6K
 M README.md
 M SPEC.md
?? TASK.md
import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { SeatOnMap, SeatPosition, SeatStatus } from '../domain/seat';
import type { Section } from '../domain/section';

/** Every status is written out in the SQL, because the partial indexes and the reader need to see it. */
@Injectable()
export class SeatRepository {
  /** All seats of the event, the same for every user. Nobody's own seats are marked in here. */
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
   * ARRAY makes Postgres read the user's holds once. With IN, it did so for each seat of an event it has no statistics for.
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
       WHERE s.event_id = $1 AND s.id = ANY (ARRAY(
         SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
         WHERE holds.event_id = $1 AND holds.user_id = $2))`,
      [eventId, userId],
    );
  }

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

  /** Locks every seat of the section that can be offered to somebody on the waitlist. */
  lockOfferableSeatsForUpdate(tx: Tx, { eventId, section }: Section): Promise<SeatPosition[]> {
    return tx.query(
      `SELECT id, row, number FROM seats
       WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UPDATE`,
      [eventId, section],
    );
  }

  async markHeld(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
  }

  async markBooked(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
  }
[... 12 lines cut ...]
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

## 18. A new test failed for a reason it was not about

- **What was wrong:** The test "a query that failed is not kept" made the seat map query fail by closing its database connection. After that, the connection pool can hand the dead connection to the next request, which then fails too. So the test sometimes blamed the shared seat map for something else.
- **How it was found:** The test passed alone but failed in the full check. The AI repeated the same steps 150 times on the old code, without the shared map, and the next request often failed there too.
- **Fix:** The test now only cancels the query and keeps the connection. The pool's behaviour is older than this change and stays as it is: a request can fail once after Postgres closes a connection.

## 19. One stuck hold stopped both workers

- **What was wrong:** SPEC.md said that if one item fails, the sweep goes on to the next one. The code did that for errors. But a locked row doesn't fail, it only waits, and the sweep handled one item at a time. So one stuck hold stopped the sweep in both workers. No test had a stuck item, so none of them noticed.
- **How it was found:** While planning the refactoring, the AI tried it on a temporary copy of the app. Another hold was still active 5 seconds after its expiry.
- **Fix:** The sweep now gives up on a lock after 3 seconds and works on five items at once. A new test locks one hold and expects another one to end within 3 seconds.
----
README.md:109:**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a lost connection. Other people's changes showed up in under a second when I measured it. The cost is many requests, and that is the first thing that would break at a larger size (see DESIGN.md).
README.md:135:- **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.
README.md:152:I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 19 mistakes. The most useful ones:
README.md:156:- **The right locks for the wrong reasons.** The code locked the section correctly, but the spec explained it wrongly, and no test covered the real reasons. Found by removing the locks one at a time while all 28 waitlist tests still passed.
DESIGN.md:3:The full rules, tables and lock order are in [SPEC.md](SPEC.md). This page explains the main choice, its limits, and what I would watch.
DESIGN.md:30:| 1 | **Seat map** | 60 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
DESIGN.md:31:| 2 | **The rush of hold requests** | 3,800 per second for different seats, 1,600 for one seat | 200,000 requests would take about 50 seconds, and the page gives up after 10. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else |
DESIGN.md:32:| 3 | **Waitlist** | 1,200 joins per second when empty, 320 with 30,000 people waiting | People join a section one at a time, and each place in line is counted again on every join and every `/me` |
DECISIONS.md:105:  - Count in Postgres instead: a second rate limiter to build and explain.
DECISIONS.md:220:- **Trade-off:** One more index to update for each saved key, and one more small query per second. Creating the index blocks writes to this table for a moment.
```

</details>

<details><summary><code>14:14</code> Bash: Sum up the slow seat map plans of each measured round</summary>

```
python3 - <<'EOF'
import re,glob
S='/scratch/'
for n in ('abold','abnew'):
    for f in sorted(glob.glob(S+f'plans-{n}-*.log'), key=lambda x:int(re.findall(r'(\d+)\.log',x)[0])):
        t=open(f).read(); d=[float(m[1]) for m in re.finditer(r'duration: ([\d.]+) ms  plan:\n(.*?)(?=\n\d{4}-\d\d-\d\d |\Z)',t,re.S) if 'seatId' in m[2]]
        print(n,f.split('-')[-1],'slow seat map plans:',len(d),'longest',round(max(d,default=0)),'ms, total',round(sum(d)),'ms')
EOF
```
Result:

```
abold 1.log slow seat map plans: 170 longest 98 ms, total 7391 ms
abold 2.log slow seat map plans: 0 longest 0 ms, total 0 ms
abold 3.log slow seat map plans: 0 longest 0 ms, total 0 ms
abold 4.log slow seat map plans: 368 longest 104 ms, total 16254 ms
abold 5.log slow seat map plans: 46 longest 63 ms, total 1749 ms
abold 6.log slow seat map plans: 517 longest 99 ms, total 20959 ms
abold 7.log slow seat map plans: 498 longest 89 ms, total 23164 ms
abold 8.log slow seat map plans: 0 longest 0 ms, total 0 ms
abold 9.log slow seat map plans: 0 longest 0 ms, total 0 ms
abold 10.log slow seat map plans: 0 longest 0 ms, total 0 ms
abnew 1.log slow seat map plans: 12 longest 21 ms, total 131 ms
abnew 2.log slow seat map plans: 11 longest 16 ms, total 123 ms
abnew 3.log slow seat map plans: 15 longest 23 ms, total 172 ms
abnew 4.log slow seat map plans: 10 longest 14 ms, total 102 ms
abnew 5.log slow seat map plans: 11 longest 14 ms, total 108 ms
abnew 6.log slow seat map plans: 21 longest 17 ms, total 209 ms
abnew 7.log slow seat map plans: 29 longest 20 ms, total 292 ms
abnew 8.log slow seat map plans: 25 longest 14 ms, total 236 ms
abnew 9.log slow seat map plans: 17 longest 23 ms, total 187 ms
```

</details>

<details><summary><code>14:15</code> Bash: Correct the documents, commit them and list branches and worktrees</summary>

```
cd /project; python3 - <<'EOF'
def edit(path, *pairs):
    s=open(path).read()
    for a,b in pairs:
        assert s.count(a)==1,(path,a[:60],s.count(a)); s=s.replace(a,b)
    open(path,'w').write(s)
edit('README.md',
 ("Other people's changes showed up in under a second when I measured it.","Other people's changes showed up after at most 1.2 seconds in 64 measurements."),
 ("- **One slow result I can't explain:** in a few load runs, the 95th percentile was between 1.5 and 3 seconds instead of about 0.5. There were no double bookings in those runs. I couldn't reproduce it by repeating the same steps or by keeping the processor or the disk busy.\n",""),
 ("has all 19 mistakes","has all 20 mistakes"),
 ("Seats booked                                414","Seats booked                                390"),
 ("Failed requests, out of 2227                773","Failed requests, out of 2215                785"),
 ("  SEAT_UNAVAILABLE                          773","  SEAT_UNAVAILABLE                          785"),
 ("95th percentile response time            476 ms","95th percentile response time            454 ms"),
 ("Total run time                            0.7 s","Total run time                            0.6 s"))
edit('DESIGN.md',
 ("| 60 answers per second, 3.5 MB each |","| 180 answers per second, 3.5 MB each |"),
 ("| 3,800 per second for different seats, 1,600 for one seat | 200,000 requests would take about 50 seconds, and the page gives up after 10. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else |",
  "| 3,500 per second for different seats, 1,500 for one seat | 200,000 requests would take about a minute, and the page gives up after 10 seconds. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else. After 3 to 5 seconds they get a 503 |"),
 ("| 1,200 joins per second when empty, 320 with 30,000 people waiting |","| 1,100 joins per second when empty, 380 with 30,000 people waiting. There, 150 to 800 of 2,000 joins at the same moment got a 503 |"))
s=open('AI_MISTAKES.md').read().rstrip('\n')
s+="""

## 20. The seat map was sometimes very slow for a new event

- **What was wrong:** The seat map query joined the seats with their holds. Postgres has no statistics yet for an event that was just created, so it expected one seat instead of 500. It then sometimes read all holds of the event again for each seat, which took up to 104 ms per request. The load script creates a new event each time, so some runs were much slower than others. The AI had only tried a busy processor and a busy disk, and wrote in the README that it couldn't explain the slow runs.
- **How it was found:** At the end of the refactoring, the old and the new version were measured side by side. The old one sometimes needed three times as much processor time in Postgres. The AI then logged the plans of slow queries in a copy of the old version. The slow rounds had 46 to 517 slow seat map queries, and the fast rounds had none.
- **Fix:** The shared seat map, made for another reason, reads only the seats and has no join. In 45 load runs of the new version, the 95th percentile was never above 432 ms. The query for a user's own seats had a small form of the same problem, and now reads the user's holds only once.
"""
open('AI_MISTAKES.md','w').write(s)
EOF
rtk proxy git diff --stat | cat; wc -w DESIGN.md; bash -c 'grep -rn "20 mistakes\|19 mistakes" *.md; grep -c "^## [0-9]" AI_MISTAKES.md; head -12 AI_MISTAKES.md; grep -n "three small queries" DESIGN.md'
git add README.md SPEC.md DESIGN.md AI_MISTAKES.md && git commit -q -m "Update the documents with the final measurements

The slow load runs are explained now: a bad query plan for new events.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git log --oneline -3 | cat; rtk proxy git status --short; echo ---; git worktree list; git branch -vv --no-color | cut -c1-110; git log production..refactoring --oneline | wc -l; git merge-base --is-ancestor production refactoring && echo "production can be fast-forwarded"
```
Result:

```
 AI_MISTAKES.md |  6 ++++++
 DESIGN.md      |  6 +++---
 README.md      | 20 +++++++++++---------
 SPEC.md        |  2 +-
 4 files changed, 21 insertions(+), 13 deletions(-)
959 DESIGN.md
README.md:151:I used Claude Code for this project. [AI_MISTAKES.md](AI_MISTAKES.md) has all 20 mistakes. The most useful ones:
20
# AI mistakes

Real mistakes the AI made on this project, how each was found, and the fix.

## 1. Checking for an active hold before locking the seats

- **What was wrong:** The first draft of SPEC.md looked for the user's active hold, then locked the seats. If a user sent two requests for the same seat at once, the second one saw no active hold, waited for the seat, and then answered `SEAT_UNAVAILABLE` because of the user's own hold. The correct answer is `ACTIVE_HOLD_EXISTS`. The draft also broke its own rule, "lock first, then check".
- **How it was found:** The AI's own review of the draft, then confirmed with two sessions in a temporary Postgres.
- **Fix:** Lock the seats first, then check for the active hold.

## 2. Two requests could both reuse an old idempotency key

61:The cost is three small queries per worker every second, and up to about a second of delay when a job is lost.
0257412 Update the documents with the final measurements
0ba614a Read the user's holds once for the seat map
ddf7bc9 Record the decision about names per address
?? TASK.md
---
/project               0257412 [refactoring]
/scratch/wt/background  cba3ce2 [fix-8-sweep]
/scratch/wt/core        35c0e1f [refactor-8-worker]
/scratch/wt/layers      04e0c34 [refactor-10-layers]
/scratch/wt/reads       c34fea0 [fix-11-rules-endpoint]
/scratch/wt/requests    704710f [fix-6-names-per-address]
/scratch/wt/tools       7f016c9 [fix-12-database-user]
/scratch/wt/web         c5c9c4e [fix-5-nginx]
  fix-1-timeouts                f5c284e Limit how long a request can wait for the database
  fix-10-seat-map               d5cc788 Share the seat map between requests
+ fix-11-rules-endpoint         c34fea0 (/scratch/wt/reads) Give the page it
+ fix-12-database-user          7f016c9 (/scratch/wt/tools) Give the API and
  fix-12-nul-byte               569b3af Answer 404 for an event id with a NUL character
  fix-2-limit-first             0d6053b Refuse a repeated key without a transaction
  fix-3-memory-limit            ae6c85f Keep a limit in memory while Redis is down
  fix-4-join-confirm-limits     8b1b6dd Limit joining and confirming
+ fix-5-nginx                   c5c9c4e (/scratch/wt/web) Send the page's AP
+ fix-6-names-per-address       704710f (/scratch/wt/requests) Merge refacto
  fix-7-old-keys                dcafd64 Delete idempotency keys after 24 hours
+ fix-8-sweep                   cba3ce2 (/scratch/wt/background) Correct the
  fix-9-small-groups            ad0c21e Read the waitlist in small groups
  phase-1-setup                 c45111e Run the type check in CI without starting the services
  phase-2-holds                 99df876 Wait for Redis before the API is ready, and stop the proxy from ignori
  phase-3-confirm-cancel-expire 16a5d72 Log a test that could not fail
  phase-4-waitlist              ba60b53 Look up the API addresses again soon after a failed lookup
  phase-5-rate-limit            f892eb2 Say exactly what happens to a hold request when Redis does not answer
  phase-6-idempotency           7681d6f Record the rule for the length of an Idempotency-Key
  phase-7-load-script           c13715b Log that the load script ignored server errors
  phase-8-web-page              ccb1ecf Record how the page reaches the API and when it gives up
  phase-9-docs                  bef74b5 Add the README and DESIGN.md
  production                    4e6ec28 [origin/production: ahead 5] Merge refactoring phase 1: move the serve
  refactor-0-baseline           a2d37f9 Add a test for the exact API answers
  refactor-1-move-files         bf1a197 Add mistake 15: a guess reported as a cause
+ refactor-10-layers            04e0c34 (/scratch/wt/layers) Enforce the lay
  refactor-2-load-tools         5888dfd Move the load script out of the production image
  refactor-3-linter             5a281c2 Add ESLint to the test images
  refactor-4-settings           71eb7a2 Read and check the settings in one place
  refactor-5-errors             8aefed8 Separate refusals from HTTP
  refactor-6-holds              1bac3a1 Split holds into use cases and repositories
  refactor-7-waitlist-and-reads 2430c0d Split the waitlist and the reads into layers
+ refactor-8-worker             35c0e1f (/scratch/wt/core) Split the worker 
  refactor-9-web                ae529b0 Add ESLint to the web test image
* refactoring                   0257412 Update the documents with the final measurements
59
production can be fast-forwarded
```

</details>

<details><summary><code>14:15</code> Browser: Close the browser</summary>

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

**AI, 14:15:**

Documents committed. Now I'm cleaning up what I created. The worktrees go only if they contain nothing unsaved and their branches are fully merged.

<details><summary><code>14:15</code> Bash: Remove my worktrees, images and containers, and show the plan's progress section</summary>

```
cat > /scratch/cleanup.sh <<'EOF'
#!/bin/bash
S=/scratch; R=/project; cd $R
echo "branches not in refactoring: $(git branch --no-merged refactoring | wc -l)"; git branch --no-merged refactoring
for w in $S/wt/*/; do n=$(git -C $w status --porcelain | grep -v node_modules | wc -l); if [ $n = 0 ]; then git worktree remove $w && echo "removed worktree $(basename $w)"; else echo "KEPT $w:"; git -C $w status --short | head; fi; done
docker compose --profile test --profile load down -v 2>&1 | tail -3
for p in $(docker ps -a --filter name=^sb- --format '{{.Names}}'); do echo "still there: $p"; done
docker images --format '{{.Repository}}' | grep '^sb-' | sort -u | xargs -r docker rmi -f > /dev/null 2>&1
echo "my images left: $(docker images --format '{{.Repository}}' | grep -c '^sb-'), my volumes left: $(docker volume ls -q | grep -c '^sb-'), project volumes left: $(docker volume ls -q | grep -c '^seat-booking')"
ls -A .playwright-mcp; rm -f .playwright-mcp/page-2026-12-26T14-13-24-721Z.yml
git status --short; docker ps --format '{{.Names}} {{.Status}}'
EOF
bash /scratch/cleanup.sh; grep -n "^## \|^\*\*Running now\|For your review" ~/.claude/plans/main-session-drafts/plan-for-review.md; awk '/^## Progress/{p=1;print;next} /^## /{p=0} p' ~/.claude/plans/main-session-drafts/plan-for-review.md
```
Result:

```
branches not in refactoring: 0
removed worktree background
removed worktree core
removed worktree layers
removed worktree reads
removed worktree requests
removed worktree tools
removed worktree web
 Network seat-booking_default Removing 
 Volume seat-booking_postgres-data Removed 
 Network seat-booking_default Removed 
my images left: 0, my volumes left: 0, project volumes left: 0
.gitignore
page-2026-12-26T14-13-24-721Z.yml
?? TASK.md
[18 lines about other projects on this computer removed]
7:## Progress
26:- [ ] For your review: DECISIONS.md speaks in your name. Please read numbers 9, 13 and 15 to 22, and two new lines in the table of smaller choices. In `waitlist.test.ts`, 12 fixed names became new names for each run, because of the new limit of 20 joins. The title of an old test in `rate-limit.test.ts` still says "without a limit", which is no longer true.
29:- [ ] For your review: a native speaker should read the new Arabic sentences (the seat limit and the hold time). If you change `HOLD_MINUTES` live, 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. After Postgres closes a connection, one more request can fail with a 500. This was so before the refactoring, and no fix is planned.
38:## Decisions
49:## Verdict: structure
64:## Verdict: high issues
82:## Final folder tree
130:## Old file to new file
169:## Module dependencies
178:## Who owns the transaction
190:## The full check, after every phase and fix
200:## Part 1: structure, with the same behaviour
261:## Part 2: the fixes
361:## Documents and setup
371:## What I recommend not doing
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
- [x] Fixes 10 and 11 (shared seat map, `GET /rules`): merged into `refactoring`. Everything merged so far passes together: 235 server and 24 page tests, load 373 and 402 booked, 0 double bookings, p95 401 and 425 ms (other agents were running).
- [x] Fix 12, login note: README, SPEC and `current-user.decorator.ts` say that there is no login and where one would go.
- [x] Fixes 7, 9, the NUL character and 8 (old keys, waitlist in small groups, 404, sweep): merged into `refactoring`. Everything except fix 6 passes together: 244 server and 24 page tests, load 396 and 382 booked, 0 double bookings, p95 511 and 473 ms (another agent was running).
- [x] Fix 6 (optional limit on names per address): merged into `refactoring`. All fixes together, checked on its branch: 261 server and 24 page tests, 0 double bookings, p95 416 and 397 ms. All agents are finished.
- [ ] Running now: the final round, with no agent running
- [ ] For your review: DECISIONS.md speaks in your name. Please read numbers 9, 13 and 15 to 22, and two new lines in the table of smaller choices. In `waitlist.test.ts`, 12 fixed names became new names for each run, because of the new limit of 20 joins. The title of an old test in `rate-limit.test.ts` still says "without a limit", which is no longer true.
- [ ] To measure at the end, with no agent running: after fix 8, the median 95th percentile of 5 load runs was 370 ms, against 293 ms after fix 9 (baseline 297). That is just under the 25% limit, and the cause is not known yet. Also, the load runs were slower in the check of fix 5 alone (615 and 646 ms). The load script doesn't use the new port, so I don't expect a link, but it is not proven.
[1 lines about other projects on this computer removed]
- [ ] For your review: a native speaker should read the new Arabic sentences (the seat limit and the hold time). If you change `HOLD_MINUTES` live, 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. After Postgres closes a connection, one more request can fail with a 500. This was so before the refactoring, and no fix is planned.
- [ ] Then: the protections removed once more on the final code, speed with no agent running, and the last documents

**Baseline** (commit `fad69ee`, 8-core computer, `measure.js` in the scratchpad, after one warm-up run):
- 5 load runs: 425 to 454 seats booked, 0 double, median 95th percentile 297 ms (273 to 307), slowest answer 359 ms
- One `npm run load` in a new container: 484 booked, 0 double, 95th percentile 570 ms
- 250 overdue holds without jobs: 2.7 to 3.0 s when both workers sweep at the same moment, 1.5 to 2.1 s when they are at least 0.14 s apart (13 runs in phase 1). Which one you get is chance.
- 100 waiting: join 1.2 ms, `/me` 1.7 ms, 20 offers 57 ms. 30,000 waiting: 3.3 ms, 4.2 ms, 394 ms
```

</details>

**AI, 14:15:**

Everything temporary is gone, and only your own containers are running. Last step: record the result in the plan and in my notes.

<details><summary><code>14:15</code> Bash: Record the final state in the plan and in my notes</summary>

```
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'; s=open(p).read()
def line(start,new):
    global s
    rows=s.split('\n'); hit=[i for i,r in enumerate(rows) if r.startswith(start)]; assert len(hit)==1,(start,len(hit)); rows[hit[0]]=new; s='\n'.join(rows)
line("- [ ] Running now: the final round","- [x] Final round on the finished code, started from nothing with `docker compose up`: 261 server and 24 page tests pass. `npm run load` twice: 391 and 390 booked, 0 double bookings, p95 457 and 454 ms. 13 browser flows pass, also Arabic and the \"server busy\" message.")
line("- [ ] To measure at the end","- [x] Speed, old and new side by side with nothing else running: median p95 was 292 to 763 ms for the old version and 244 to 401 ms for the new one, and Postgres needs less than half the processor time. The 370 ms after fix 8 came from repeated runs: nginx fills up with closing connections, and the old version slows down in the same way. 800 simulated open pages were not affected. The 615 and 646 ms after fix 5 alone were not looked at again.")
line("- [ ] Then: the protections removed","- [x] The 7 protections behind T1 to T5 were removed one at a time in copies. Each time the matching test failed.\n- [x] Found in the final round: Postgres sometimes chose a very slow plan for the seat map of a new event. That explains the slow load runs in the README. It is mistake 20, and gone with the shared seat map.\n- [ ] Waiting for you: approval to merge `refactoring` (`0257412`) into local `production`. Pushing to GitHub is a separate question.")
open(p,'w').write(s)
m='~/.claude/projects/this-project/memory/refactor-plan.md'; t=open(m).read().rstrip('\n')
[1 lines about other projects on this computer removed]
open(m,'w').write(t)
EOF
grep -c "^- \[x\]" ~/.claude/plans/main-session-drafts/plan-for-review.md; cd /project; rtk proxy git status --short; rtk proxy git log --oneline -1 | cat; grep -nE '^## (9|13|15|16|17|18|19|20|21|22)\.' DECISIONS.md
```
Result:

```
18
?? TASK.md
0257412 Update the documents with the final measurements
98:## 9. Redis is down (R8)
143:## 13. Order of checks for a hold with a key (R8 with R9)
162:## 15. The API's database user
173:## 16. How long may a request wait for the database?
184:## 17. Limits for joining a waitlist and confirming
193:## 18. The seat map is shared for half a second
205:## 19. The page gets the rule numbers from the API
214:## 20. Who deletes old idempotency keys?
223:## 21. One stuck hold must not stop the sweep (R10)
234:## 22. Many names from one network address
```

</details>

**AI, 14:15:**

The refactoring is finished: phases 2–10 and all 12 fixes are on the local branch `refactoring`, ready for your review. `production` is still at phase 1, and nothing has been pushed.

##### Final checks
I started the real project from nothing with `docker compose up`.

| Check | Result |
|---|---|
| Tests | 261 server and 24 page tests pass |
| `npm run load`, twice | 391 and 390 seats booked, **0 double bookings** |
| Protections behind T1–T5 removed one at a time (7) | the matching test failed each time |
| Update from the version on GitHub | saved answers identical in every byte, waiting job finished |
| Browser | 13 flows pass, including Arabic and the "server busy" message |
| Speed next to the old version | typical p95 about 265 ms, was about 315 |

I made one small seat map query change after the protection and update checks. The tests, load runs and browser flows include it.

`★ Insight ─────────────────────────────────────`
- The README had a "slow result I can't explain". Postgres has no statistics for a brand-new event, so it sometimes read all of that event's holds again for each seat.
- The shared seat map removed that join, so the problem is gone. It is now mistake 20 in `AI_MISTAKES.md`.
`─────────────────────────────────────────────────`

##### Please review
1. **`DECISIONS.md` 9, 13 and 15–22**, and the last two lines under "Smaller choices": they speak in your name.
2. **`AI_MISTAKES.md` 15–20**: these are new.
3. **The new Arabic sentences** (seat limit, hold time, server busy): a native speaker should read them.
4. **Two test details:** `waitlist.test.ts` now uses new names in each run, because of the new limit of 20 joins. One old title in `rate-limit.test.ts` still says "without a limit", which is no longer true.

##### For the interview
- **Changing `HOLD_MINUTES`** in `server/src/config/rules.ts` makes 3 older tests fail (`holds`, `expiry`, `waitlist`), because they check the task's 10 minutes. The page gets the new number after a reload.
- **Known and not fixed:** after Postgres closes a connection, one more request can fail with a 500. The old version did this too.

##### On your computer
I removed my temporary containers, images and worktrees, and the project is stopped. Port 3000 is used by other-project, so start the project with `WEB_PORT=3100 docker compose up`. other-project's databases are still stopped; `docker start other-project-postgres-1 other-project-redis-1` brings them back.

Do you approve merging the branch `refactoring` into your local `production` branch? I would not push anything to GitHub; I'll ask you about that separately.

## User, 14:30

> approved, merge

<details><summary><code>14:30</code> Bash: Merge refactoring into local production and check the result</summary>

```
cd /project; git status --short; git switch -q production && git merge --no-ff -q refactoring -m "Merge the refactoring: feature modules with clear layers, and 12 fixes

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; echo "merge exit $?"
rtk proxy git log --first-parent --oneline -4 | cat; echo "differences to refactoring: $(git diff refactoring production --stat | wc -l)"; git branch --show-current; git status --short; rtk proxy git status -sb | head -1; git log origin/production..production --oneline | wc -l; git log origin/production..production --format='%an <%ae>' | sort | uniq -c
```
Result:

```
?? TASK.mdmerge exit 0
8b8c21a Merge the refactoring: feature modules with clear layers, and 12 fixes
4e6ec28 Merge refactoring phase 1: move the server files into modules
826c7b7 Merge refactoring phase 0: baseline and contract test
fad69ee Remove the GitHub CI workflow
differences to refactoring: 0
production
?? TASK.md## production...origin/production [ahead 65]
40
     40 samerlol <11778006+samerlol@users.noreply.github.com>
```

</details>

**AI, 14:30:**

The merge is clean. The two commit counts differ (65 and 40), probably because `rtk` shortens long output, so I'm checking that and updating my notes.

<details><summary><code>14:30</code> Bash: Count the commits that are not on GitHub and update my notes</summary>

```
cd /project; echo "commits not on GitHub: $(rtk proxy git rev-list --count origin/production..production)"; rtk proxy git log origin/production..production --format='%an <%ae> | %cn <%ce>' | sort | uniq -c
python3 - <<'EOF'
p='~/.claude/plans/main-session-drafts/plan-for-review.md'; s=open(p).read()
i=s.index("- [ ] Waiting for you: approval to merge"); j=s.index("\n",i)
s=s[:i]+"- [x] You approved the merge. `refactoring` is merged into local `production` (`8b8c21a`), with the same content as the checked branch. Not pushed to GitHub."+s[j:]; open(p,'w').write(s)
m='~/.claude/projects/this-project/memory/refactor-plan.md'; t=open(m).read()
[1 lines about other projects on this computer removed]
t=t.replace("Work is collected on the local branch `refactoring`; merge it into `production` only when the user says so. Push to GitHub only after asking.","Push to GitHub only after asking.")
open(m,'w').write(t)
EOF
tail -5 ~/.claude/projects/this-project/memory/refactor-plan.md
```
Result:

```
commits not on GitHub: 65
     65 samerlol <11778006+samerlol@users.noreply.github.com> | samerlol <11778006+samerlol@users.noreply.github.com>

**Why:** The repo is a job application for an interview, where the user explains the code and changes one rule live.
**How to apply:** On 2026-12-26 the user asked for multiple agents to finish all remaining phases. Push to GitHub only after asking. No CI on GitHub.

[1 lines about other projects on this computer removed]
```

</details>

**AI, 14:30:**

The refactoring is merged into your local `production` branch (`8b8c21a`). Its content is identical to the `refactoring` branch I tested, so those results still apply and I didn't run the tests again.

GitHub still shows the old version. Your local `production` is 65 commits ahead, all under your GitHub noreply address, so pushing would not publish your email. The task file is still untracked and would not be uploaded.

**Before you push**, read the parts that speak in your name, because the repository is public:
- `DECISIONS.md` 9, 13 and 15–22, and the last two lines under "Smaller choices"
- `AI_MISTAKES.md` 15–20
- the new Arabic sentences

**Still open on your side for the application:**
- Read the README once from start to finish.
- Clean the AI session log before you share it. It contains your email and the names of other projects. I can prepare a cleaned copy for you to check.
- Fill in the form.

The old `phase-*`, `refactor-*` and `fix-*` branches are still on your computer. They are all merged and do no harm, and a push of `production` doesn't upload them as branches.

Do you want me to push your local `production` branch to the public GitHub repository `samerlol/seat-booking` now, or wait until you have read those parts?
