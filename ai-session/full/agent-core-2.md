# Agent "core": server core (phases 5 to 8, fixes 1 to 4 and 6), part 2 of 2

Times are UTC, on 26 December 2026.

<details><summary><code>13:36</code> Bash: Update the README, show the whole change and start the full check with load runs</summary>

```
cd /scratch/wt/requests; python3 - <<'P'
def edit(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
edit('README.md',
 ("have limits of their own, counted in the same way.\n","have limits of their own, counted in the same way.\n- **Many names from one address:** without a login, one person can hold seats under many names. `MAX_USERS_PER_ADDRESS` limits the different names per network address within 10 minutes, for holds and waitlists. It is off by default, because the tests and the load script send every name from one address. In production, set it to 20.\n"),
 ("and is then counted by its API alone.\n","and is then counted by its API alone. With `MAX_USERS_PER_ADDRESS`, holding and joining can wait 250 ms more.\n- **`MAX_USERS_PER_ADDRESS`** also refuses real users if more than 20 of them share one address, as in an office or a mobile network. It doesn't replace a login.\n"))
edit('SPEC.md',
 ("or Docker passes the connection on itself (as it does for this computer and for IPv6), all users have the same address.","or Docker passes the connection on itself (as it does for requests from this computer), all users have the same address."),
 ("In production: 20.\n\n- Redis keeps","In production: 20, so hold requests from one address can keep at most 20 × 6 = 120 seats held at once.\n\n- Redis keeps"))
P
rtk proxy git diff SPEC.md README.md proxy docker-compose.yml server/src | grep '^[+-]' ; S=/scratch; (LOAD=1 $S/check.sh requests $PWD > $S/fix6-full.log 2>&1 &) ; timeout 170 bash -c "until grep -q '^exit\|FAILED (' $S/fix6-full.log; do sleep 3; done"; cat $S/fix6-full.log
```
Result:

```
--- a/README.md
+++ b/README.md
+- **Many names from one address:** without a login, one person can hold seats under many names. `MAX_USERS_PER_ADDRESS` limits the different names per network address within 10 minutes, for holds and waitlists. It is off by default, because the tests and the load script send every name from one address. In production, set it to 20.
-- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone.
+- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone. With `MAX_USERS_PER_ADDRESS`, holding and joining can wait 250 ms more.
+- **`MAX_USERS_PER_ADDRESS`** also refuses real users if more than 20 of them share one address, as in an office or a mobile network. It doesn't replace a login.
--- a/SPEC.md
+++ b/SPEC.md
-0. Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
+0. If `MAX_USERS_PER_ADDRESS` is set, check the number of names from this network address first (see below). Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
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
-- **Join:** check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
+- **Join:** check the number of names from this address, if that is switched on. Then check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
+- **Names per address:** an office or a mobile network can share one address, so real users can be refused. The limit slows one person down, but it doesn't replace a login: confirmed seats and offers from the waitlist are not counted. All containers of this project are in a private network, so the API believes each of them. Its port must stay unpublished.
+- **IPv6 and other proxies:** nginx only listens on IPv4. Before it listens on IPv6, addresses must be cut to their first 64 bits, because one home has that many addresses. If another proxy stands in front of nginx, or Docker passes the connection on itself (as it does for requests from this computer), all users have the same address.
--- a/docker-compose.yml
+++ b/docker-compose.yml
+x-api-env: &api-env
+  <<: *server-env
+  # How many different names one network address can use within 10 minutes. Empty: no limit, because the tests and
+  # the load script send every name from one address. In production: 20.
+  MAX_USERS_PER_ADDRESS: ${MAX_USERS_PER_ADDRESS:-}
+
-      <<: *server-env
+      <<: *api-env
-      <<: *server-env
+      <<: *api-env
--- a/proxy/default.conf
+++ b/proxy/default.conf
+        # Replaces what the client sent. $proxy_add_x_forwarded_for would keep it, and anyone could make up an address.
+        proxy_set_header X-Forwarded-For $remote_addr;
+    proxy_set_header X-Forwarded-For $remote_addr; # as above
--- a/server/src/config/config.ts
+++ b/server/src/config/config.ts
-  return { ...readServiceConfig(env), port: port(env, 'PORT', 3000) };
+  return {
+    ...readServiceConfig(env),
+    port: port(env, 'PORT', 3000),
+    // Different names from one network address within 10 minutes. Not set or empty: no limit.
+    maxUsersPerAddress: optionalCount(env, 'MAX_USERS_PER_ADDRESS'),
+  };
+
+/** Empty means not set, because docker-compose.yml passes the setting on even if nobody has set it. */
+function optionalCount(env: Env, name: string): number | undefined {
+  const value = env[name];
+  if (!value) return undefined;
+  if (!/^[1-9]\d{0,5}$/.test(value)) throw new Error(`The setting ${name} must be a whole number from 1 to 999999, or empty`);
+  return Number(value);
+}
--- a/server/src/config/rules.ts
+++ b/server/src/config/rules.ts
+export const USERS_PER_ADDRESS_MINUTES = HOLD_MINUTES; // a name counts for as long as its hold can live
--- a/server/src/main.api.ts
+++ b/server/src/main.api.ts
+import type { NestExpressApplication } from '@nestjs/platform-express';
-  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
+  const app = await NestFactory.create<NestExpressApplication>(ApiModule, { logger: ['log', 'warn', 'error'] });
+  // The user's address is in X-Forwarded-For, written by nginx. Believe it only from a caller in a private network.
+  app.set('trust proxy', 'uniquelocal');
--- a/server/src/modules/holds/application/create-hold.use-case.ts
+++ b/server/src/modules/holds/application/create-hold.use-case.ts
[... 16 lines cut ...]
+++ b/server/src/modules/holds/presentation/holds.controller.ts
-import { Body, Controller, Delete, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
+import { Body, Controller, Delete, HttpCode, Inject, Ip, Param, Post, Res } from '@nestjs/common';
+    @Ip() address: string,
-    send(response, await this.createHold.execute({ eventId, userId, key, body }, jsonAnswer(201)));
+    send(response, await this.createHold.execute({ eventId, userId, address, key, body }, jsonAnswer(201)));
--- a/server/src/modules/rate-limiting/rate-limiting.module.ts
+++ b/server/src/modules/rate-limiting/rate-limiting.module.ts
+import { UsersPerAddress } from './application/users-per-address';
-@Module({ providers: [RateLimiter], exports: [RateLimiter] })
+@Module({ providers: [RateLimiter, UsersPerAddress], exports: [RateLimiter, UsersPerAddress] })
--- a/server/src/modules/waitlist/application/join-waitlist.use-case.ts
+++ b/server/src/modules/waitlist/application/join-waitlist.use-case.ts
+import { UsersPerAddress } from '../../rate-limiting/application/users-per-address';
+    @Inject(UsersPerAddress) private readonly usersPerAddress: UsersPerAddress,
-  async execute(eventId: string, userId: string, body: unknown): Promise<JoinedWaitlist> {
+  async execute(eventId: string, userId: string, address: string, body: unknown): Promise<JoinedWaitlist> {
+    const refusal = await this.usersPerAddress.admit(address, userId);
+    if (refusal) throw refusal;
--- a/server/src/modules/waitlist/presentation/waitlist.controller.ts
+++ b/server/src/modules/waitlist/presentation/waitlist.controller.ts
-import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
+import { Body, Controller, Delete, HttpCode, Inject, Ip, Param, Post } from '@nestjs/common';
-  join(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown): Promise<JoinedWaitlist> {
-    return this.joinWaitlist.execute(eventId, userId, body);
+  join(
+    @UserId() userId: string,
+    @Ip() address: string,
+    @Param('eventId') eventId: string,
+    @Body() body: unknown,
+  ): Promise<JoinedWaitlist> {
+    return this.joinWaitlist.execute(eventId, userId, address, body);
T2: the confirm won 21 runs, the expiry won 29
Test Suites: 25 passed, 25 total
Tests:       245 passed, 245 total
Time:        34.174 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 425;Double bookings (from the database) 0;95th percentile response time 522 ms;
Seats booked 397;Double bookings (from the database) 0;95th percentile response time 442 ms;
exit 0
```

</details>

**AI, 13:37:**

245 of 245 tests pass, 21 of 21 page tests, 0 double bookings in both load runs. I'll commit, then merge `refactoring`.

<details><summary><code>13:37</code> Bash: Commit fix 6 and merge the refactoring branch</summary>

```
cd /scratch/wt/requests; rtk proxy git add -A && rtk proxy git status --short && rtk proxy git commit -q -F - <<'M'
Add an optional limit on names per address

There is no login, so one person could hold every seat under many names.
MAX_USERS_PER_ADDRESS limits the different names one network address can use
within 10 minutes, for holds and waitlists. It is off by default. nginx sets
the address and replaces what the client sent.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
M
rtk proxy git log --oneline -1; rtk proxy git rev-parse --short refactoring; rtk proxy git merge --no-edit refactoring 2>&1 | tail -8; rtk proxy git diff --name-only --diff-filter=U
```
Result:

```
M  README.md
M  SPEC.md
M  docker-compose.yml
M  proxy/default.conf
M  server/src/config/config.ts
M  server/src/config/rules.ts
M  server/src/main.api.ts
M  server/src/modules/holds/application/create-hold.use-case.ts
M  server/src/modules/holds/application/early-limit.ts
M  server/src/modules/holds/presentation/holds.controller.ts
A  server/src/modules/rate-limiting/application/users-per-address.ts
A  server/src/modules/rate-limiting/infrastructure/address-names.ts
A  server/src/modules/rate-limiting/infrastructure/memory-address-names.ts
M  server/src/modules/rate-limiting/rate-limiting.module.ts
M  server/src/modules/waitlist/application/join-waitlist.use-case.ts
M  server/src/modules/waitlist/presentation/waitlist.controller.ts
M  server/test/config.test.ts
M  server/test/support/own-api.ts
A  server/test/users-per-address.test.ts
b2fcaf0 Add an optional limit on names per address
698131e
Auto-merging README.md
Auto-merging SPEC.md
Auto-merging server/src/config/rules.ts
Auto-merging server/src/modules/holds/presentation/holds.controller.ts
Auto-merging server/src/modules/waitlist/presentation/waitlist.controller.ts
CONFLICT (content): Merge conflict in server/src/modules/waitlist/presentation/waitlist.controller.ts
Automatic merge failed; fix conflicts and then commit the result.
server/src/modules/waitlist/presentation/waitlist.controller.ts
```

</details>

<details><summary><code>13:37</code> Bash: Look at the one conflict</summary>

```
cd /scratch/wt/requests; python3 - <<'P'
import re
p='server/src/modules/waitlist/presentation/waitlist.controller.ts'; s=open(p).read()
print(s)
P
rtk proxy git log --oneline b2fcaf0..refactoring | head -20
```
Result:

```
import { Body, Controller, Delete, HttpCode, Inject, Ip, Param, Post } from '@nestjs/common';
import { UserId } from '../../../common/http/current-user.decorator';
import { EventId } from '../../../common/http/event-id.decorator';
import { JoinWaitlistUseCase, type JoinedWaitlist } from '../application/join-waitlist.use-case';
import { LeaveWaitlistUseCase } from '../application/leave-waitlist.use-case';

@Controller()
export class WaitlistController {
  constructor(
    @Inject(JoinWaitlistUseCase) private readonly joinWaitlist: JoinWaitlistUseCase,
    @Inject(LeaveWaitlistUseCase) private readonly leaveWaitlist: LeaveWaitlistUseCase,
  ) {}

  @Post('events/:eventId/waitlist')
<<<<<<< HEAD
  join(
    @UserId() userId: string,
    @Ip() address: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ): Promise<JoinedWaitlist> {
    return this.joinWaitlist.execute(eventId, userId, address, body);
=======
  join(@UserId() userId: string, @EventId() eventId: string, @Body() body: unknown): Promise<JoinedWaitlist> {
    return this.joinWaitlist.execute(eventId, userId, body);
>>>>>>> refactoring
  }

  @Delete('waitlist/:entryId')
  @HttpCode(204)
  leave(@UserId() userId: string, @Param('entryId') entryId: string): Promise<void> {
    return this.leaveWaitlist.execute(entryId, userId);
  }
}

698131e Record the decisions about the background work, and mistake 19
c1db219 Merge fix 8: the sweep goes on past a stuck hold
88d8edc Merge the NUL character part of fix 12
72ef88a Merge fix 9: read the waitlist in small groups
ba7ce97 Merge fix 7: delete old idempotency keys
cba3ce2 Correct the cost of the sweep in DESIGN.md
feb5c66 Say that there is no login, and where one would go
b865a9c Let the sweep continue past a stuck hold
47c4721 Record the decisions about the seat map and the rule numbers, and mistake 18
8728a19 Merge fix 11: the page gets its rule numbers from the API
b28b3a7 Merge fix 10: one seat map query for everyone who asks at once
c34fea0 Give the page its rule numbers from the API
0cc7ebe Test a reused key without the lock limit
31d5299 Merge the timeouts of fix 1 into the sweep's branch
569b3af Answer 404 for an event id with a NUL character
d5cc788 Share the seat map between requests
ad0c21e Read the waitlist in small groups
dcafd64 Delete idempotency keys after 24 hours
```

</details>

**AI, 13:37:**

Keep `@EventId()` and add `@Ip()`. I'll also check that the merged documents still agree, since another branch wrote about the missing login.

<details><summary><code>13:37</code> Bash: Resolve the conflict, check the documents for contradictions, type check and lint</summary>

```
cd /scratch/wt/requests; python3 - <<'P'
import re
p='server/src/modules/waitlist/presentation/waitlist.controller.ts'; s=open(p).read()
s=re.sub(r"<<<<<<< HEAD\n(.*?)=======\n.*?>>>>>>> refactoring\n",lambda m:m.group(1).replace("@Param('eventId') eventId","@EventId() eventId"),s,flags=re.S)
open(p,'w').write(s)
P
sed -n 13,24p server/src/modules/waitlist/presentation/waitlist.controller.ts; rtk proxy grep -rn "<<<<<<<\|>>>>>>>" SPEC.md README.md DESIGN.md server/src | head; rtk proxy grep -n -i "login\|names per\|MAX_USERS" README.md SPEC.md DESIGN.md DECISIONS.md | cut -c1-420; grep -rn "openOwnApi(" server/test | grep -v "openOwnApi()" ; (cd server && npm ci --no-audit --no-fund >/dev/null 2>&1; npx tsc --noEmit -p . ; npx eslint --max-warnings 0 .)
```
Result:

```
  @Post('events/:eventId/waitlist')
  join(
    @UserId() userId: string,
    @Ip() address: string,
    @EventId() eventId: string,
    @Body() body: unknown,
  ): Promise<JoinedWaitlist> {
    return this.joinWaitlist.execute(eventId, userId, address, body);
  }

  @Delete('waitlist/:entryId')
README.md:116:- **Many names from one address:** without a login, one person can hold seats under many names. `MAX_USERS_PER_ADDRESS` limits the different names per network address within 10 minutes, for holds and waitlists. It is off by default, because the tests and the load script send every name from one address. In production, set it to 20.
README.md:127:- **No login:** the task uses `X-User-Id` as it is, so anyone can write any name in it and act as that user. The API reads the header in one place only, `server/src/common/http/current-user.decorator.ts`. That is where a login would go.
README.md:129:- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone. With `MAX_USERS_PER_ADDRESS`, holding and joining can wait 250 ms more.
README.md:130:- **`MAX_USERS_PER_ADDRESS`** also refuses real users if more than 20 of them share one address, as in an office or a mobile network. It doesn't replace a login.
README.md:136:- **Payments, emails, real login and cloud deployment:** out of scope in the task.
SPEC.md:93:0. If `MAX_USERS_PER_ADDRESS` is set, check the number of names from this network address first (see below). Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases 
SPEC.md:105:### Names per network address (optional)
SPEC.md:107:There is no login, so one person can send hold requests under many names. `MAX_USERS_PER_ADDRESS` limits how many different names one address can use within 10 minutes to hold seats or join a waitlist. It is off by default, because the tests and the load script send every name from one address. In production: 20, so hold requests from one address can keep at most 20 × 6 = 120 seats held at once.
SPEC.md:210:- **No login:** the API believes the `X-User-Id` header, as the task asks. Anyone can act as another user, and the limits per user only stop someone who keeps one name. All controllers get the user from `current-user.decorator.ts`, so that is the one place for a login.
SPEC.md:212:- **Names per address:** an office or a mobile network can share one address, so real users can be refused. The limit slows one person down, but it doesn't replace a login: confirmed seats and offers from the waitlist are not counted. All containers of this project are in a private network, so the API believes each of them. Its port must stay unpublished.
server/test/health.test.ts:42:    own = await openOwnApi(100); // slow, but under the 250 ms after which a Redis command counts as failed
server/test/support/own-api.ts:8:export async function openOwnApi(redisDelay = 0, settings: { PORT?: string; MAX_USERS_PER_ADDRESS?: string } = {}) {
server/test/users-per-address.test.ts:80:    own = await openOwnApi(0, { MAX_USERS_PER_ADDRESS: '3' });
server/test/users-per-address.test.ts:138:    const other = await openOwnApi(0, { MAX_USERS_PER_ADDRESS: '3', PORT: '4101' });
npm notice run npx
npm notice run 'tsc' --noEmit -p .
npm notice run npx
npm notice run 'eslint' --max-warnings 0 .
```

</details>

**AI, 13:37:**

The documents agree: "No login" and "Names per address" complete each other. Now the last full check on the merged files, then the merge commit.

<details><summary><code>13:37</code> Bash: Run the full check with load runs on the merged files</summary>

```
cd /scratch/wt/requests; S=/scratch; rtk proxy git add -A; (LOAD=1 $S/check.sh requests $PWD > $S/fix6-merged.log 2>&1 &) ; timeout 175 bash -c "until grep -q '^exit\|FAILED (' $S/fix6-merged.log; do sleep 3; done"; cat $S/fix6-merged.log
```
Result:

```
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 31 passed, 31 total
Tests:       261 passed, 261 total
Time:        35.486 s
ℹ tests 24 ℹ pass 24 ℹ fail 0 
Seats booked 377;Double bookings (from the database) 0;95th percentile response time 416 ms;
Seats booked 387;Double bookings (from the database) 0;95th percentile response time 397 ms;
exit 0
```

</details>

<details><summary><code>13:37</code> Bash: Look at my script that removes one protection at a time</summary>

```
S=/scratch; cat $S/req-mutants.sh; sed -n 1,30p $S/req-mutants.py
```
Result:

```
#!/bin/bash
# req-mutants.sh "NAME FILTER..." ...  One copy of HEAD for each mutant, and the named tests on it.
S=/scratch
for spec in "$@"; do set -- $spec; n=$1; shift; ( d=$S/req-mut/$n; rm -rf "$d"; mkdir -p "$d"; git -C $S/wt/requests archive HEAD | tar x -C "$d" && python3 $S/req-mutants.py "$n" "$d" || exit 1
  SKIP_WEB=1 $S/check.sh "rmut-$n" "$d" "$@" > "$S/req-mut/$n.out" 2>&1; docker image rm $(docker images -q "sb-rmut-$n*") > /dev/null 2>&1; echo "=== $n"; cat "$S/req-mut/$n.out" ) & done; wait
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
```

</details>

<details><summary><code>13:38</code> Bash: Commit the merge and run the tests with one protection removed at a time</summary>

```
cd /scratch/wt/requests; S=/scratch
rtk proxy git commit -q -F - <<'M'
Merge refactoring (fixes 7 to 12) into fix 6

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
M
rtk proxy git log --oneline --graph -4; rtk proxy git status --short | head
python3 - <<'P'
p='/scratch/req-mutants.py'; s=open(p).read()
s=s.replace("M={\n","""A='modules/rate-limiting/infrastructure/address-names.ts'; U='modules/rate-limiting/application/users-per-address.ts'; K='modules/holds/application/create-hold.use-case.ts'
M={
 'trustall': lambda: sub('main.api.ts',"app.set('trust proxy', 'uniquelocal')","app.set('trust proxy', true)"),
 'addrnosaved': lambda: sub(C,"if (refusal && !(key !== undefined && (await this.idempotency.hasSavedAnswer(this.db, userId, key)))) throw refusal;","if (refusal) throw refusal;"),
 'norenew': lambda: sub(A,"redis.call('ZADD', KEYS[1], now, name)","redis.call('ZADD', KEYS[1], 'NX', now, name)"),
 'countagain': lambda: sub(A,"redis.call('ZADD', KEYS[1], now, name)","redis.call('ZADD', KEYS[1], now, name .. now)"),
 'addrown': lambda: sub(U,"waitMs = await takePlace(this.redis, address,","waitMs = await takePlace(this.redis, `${readApiConfig().instance} ${address}`,"),
 'offasks': lambda: (sub(U,"    if (this.max === undefined) return null;\\n",""),sub(U,"readApiConfig().maxUsersPerAddress;","readApiConfig().maxUsersPerAddress ?? 999_999;")),
 'late': lambda: (sub(K,"    await this.earlyLimit.checkAddress(address, userId, key);\\n",""),sub(K,"    let newHold: NewHold | undefined;","    await this.earlyLimit.checkAddress(address, userId, key);\\n    let newHold: NewHold | undefined;")),
""",1); open(p,'w').write(s)
P
(( $S/req-mutants.sh "trustall users-per-address" "addrnosaved users-per-address" "norenew users-per-address" "countagain users-per-address" "addrown users-per-address" "offasks users-per-address" "late users-per-address"; echo ALLDONE ) > $S/fix6-mut.log 2>&1 &); timeout 175 bash -c "until grep -q ALLDONE $S/fix6-mut.log; do sleep 3; done"; grep -E "===|Tests:|●|BUILD|exit" $S/fix6-mut.log
```
Result:

```
*   704710f Merge refactoring (fixes 7 to 12) into fix 6
|\  
| * 698131e Record the decisions about the background work, and mistake 19
| *   c1db219 Merge fix 8: the sweep goes on past a stuck hold
| |\  
| | * cba3ce2 Correct the cost of the sweep in DESIGN.md
=== addrnosaved
BUILD FAILED (/scratch/run/rmut-addrnosaved/build.log)
#51 ERROR: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
target test: failed to solve: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
=== countagain
Tests:       3 failed, 9 passed, 12 total
  ● MAX_USERS_PER_ADDRESS=3 › a name that comes back is not counted twice
  ● MAX_USERS_PER_ADDRESS=3 › the 4th name from one address gets a 429, and the first 3 can go on
  ● the list of names, with the real Redis › a name that comes back gets a new time, so the one that was quiet the longest leaves first
exit 1
=== addrown
Tests:       12 passed, 12 total
exit 0
=== offasks
Tests:       1 failed, 11 passed, 12 total
  ● switched off, as in docker-compose.yml, it never asks Redis
exit 1
=== trustall
Tests:       1 failed, 11 passed, 12 total
  ● MAX_USERS_PER_ADDRESS=3 › a made-up address is ignored if the request does not come from a private network
exit 1
=== late
Tests:       1 failed, 11 passed, 12 total
  ● MAX_USERS_PER_ADDRESS=3 › a refused request never needs the database
exit 1
=== norenew
Tests:       1 failed, 11 passed, 12 total
  ● the list of names, with the real Redis › a name that comes back gets a new time, so the one that was quiet the longest leaves first
exit 1
```

</details>

<details><summary><code>13:40</code> Bash: Repeat two removals and the nginx proof, then check that nothing of mine is left running</summary>

```
cd /scratch/wt/requests; S=/scratch; python3 - <<'P'
p='/scratch/req-mutants.py'; s=open(p).read()
for a,b in [("`${readApiConfig().instance} ${address}`","`${readApiConfig().port} ${address}`"),
 ("(this.db, userId, key)))) throw refusal;\",\"if (refusal) throw refusal;\"),\n 'norenew'","(this.db, userId, key)))) throw refusal;\",\"if (refusal && !(key === '' && (await this.idempotency.hasSavedAnswer(this.db, userId, key)))) throw refusal;\"),\n 'norenew'")]:
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
open(p,'w').write(s)
P
(( $S/req-mutants.sh "addrnosaved users-per-address" "addrown users-per-address"; echo "== nginx, merged commit"; $S/forge.sh requests $PWD; echo ALLDONE ) > $S/fix6-mut2.log 2>&1 &); timeout 175 bash -c "until grep -q ALLDONE $S/fix6-mut2.log; do sleep 3; done"; grep -E "===|Tests:|●|BUILD|answers|^exit" $S/fix6-mut2.log
rtk proxy docker ps -a --format '{{.Names}}' | grep -E "sb-(requests|rmut)" ; rtk proxy docker volume ls -q | grep -E "sb-(requests|rmut)"; rtk proxy docker images --format '{{.Repository}}' | grep rmut; rtk proxy git status --short --branch; rtk proxy git log --oneline -2; rtk proxy git diff --stat 698131e HEAD | tail -22
```
Result:

```
=== addrown
Tests:       1 failed, 11 passed, 12 total
  ● MAX_USERS_PER_ADDRESS=3 › two APIs share the count
exit 1
=== addrnosaved
Tests:       1 failed, 11 passed, 12 total
  ● MAX_USERS_PER_ADDRESS=3 › a saved answer is still repeated, but the same name can do nothing new
exit 1
exit 0
http://proxy:8080 answers 201 201 201 429 | addresses in Redis: 1 | made-up ones: 0
http://proxy:3000/api answers 201 201 201 429 | addresses in Redis: 1 | made-up ones: 0
sb-rmut-forge-test
sb-rmut-forge-load
sb-rmut-forge-server
sb-rmut-forge-web-test
sb-rmut-forge-web
## fix-6-names-per-address
704710f Merge refactoring (fixes 7 to 12) into fix 6
b2fcaf0 Add an optional limit on names per address
 README.md                                          |   4 +-
 SPEC.md                                            |  16 +-
 docker-compose.yml                                 |  10 +-
 proxy/default.conf                                 |   3 +
 server/src/config/config.ts                        |  15 +-
 server/src/config/rules.ts                         |   1 +
 server/src/main.api.ts                             |   5 +-
 .../holds/application/create-hold.use-case.ts      |   5 +-
 .../src/modules/holds/application/early-limit.ts   |   8 +
 .../modules/holds/presentation/holds.controller.ts |   5 +-
 .../rate-limiting/application/users-per-address.ts |  37 ++++
 .../rate-limiting/infrastructure/address-names.ts  |  26 +++
 .../infrastructure/memory-address-names.ts         |  39 ++++
 .../modules/rate-limiting/rate-limiting.module.ts  |   3 +-
 .../waitlist/application/join-waitlist.use-case.ts |   6 +-
 .../waitlist/presentation/waitlist.controller.ts   |  11 +-
 server/test/config.test.ts                         |  10 +
 server/test/support/own-api.ts                     |   8 +-
 server/test/users-per-address.test.ts              | 201 +++++++++++++++++++++
 19 files changed, 395 insertions(+), 18 deletions(-)
```

</details>

<details><summary><code>13:40</code> Bash: Remove the images I built for the control run and read how the page writes the wait</summary>

```
cd /scratch/wt/requests; rtk proxy docker image rm sb-rmut-forge-test sb-rmut-forge-load sb-rmut-forge-server sb-rmut-forge-web-test sb-rmut-forge-web 2>&1 | grep -c Untagged; rtk proxy grep -n "wait\b\|wait =\|function wait" -A6 web/shared/problems.ts | sed -n 1,30p; rtk proxy docker ps -a --format '{{.Names}}' | grep -cE "sb-(requests|rmut)"
```
Result:

```
5
16:function wait(language: Language, time = 60, unit: 'second' | 'minute' = 'second'): string {
17-  return new Intl.NumberFormat(LOCALES[language], { style: 'unit', unit, unitDisplay: 'long' }).format(time);
18-}
19-
20-const problems: Record<Language, Record<string, string | ((problem: Problem, holdMinutes?: number) => string)>> = {
21-  en: {
22-    INVALID_REQUEST: 'This request is not valid. Check your name and your choice, then try again.',
--
26:    RATE_LIMITED: (problem) => `Too many tries. You can try again in ${wait('en', problem.waitSeconds)}.`,
27-    HOLD_NOT_FOUND: 'This hold does not exist, or it belongs to someone else.',
28-    HOLD_EXPIRED: (_, holdMinutes) =>
29:      `The time is over. Your hold expired and the seats were released.${holdMinutes ? ` A hold lasts ${wait('en', holdMinutes, 'minute')}.` : ''}`,
30-    HOLD_NOT_ACTIVE: 'This hold was already confirmed or cancelled, or its time is over.',
31-    ALREADY_ON_WAITLIST: 'You are already on the waitlist for this section.',
32-    EVENT_NOT_FOUND: 'This event does not exist.',
33-    ENTRY_NOT_FOUND: 'This place on the waitlist does not exist.',
34-    ENTRY_NOT_WAITING: 'You already got an offer for this place on the waitlist.',
35-    SERVER_BUSY: 'The server is very busy right now. Nothing was changed. Please try again in a moment.',
--
44:    RATE_LIMITED: (problem) => `محاولات كثيرة. يمكنك المحاولة مرة أخرى بعد ${wait('ar', problem.waitSeconds)}.`,
45-    HOLD_NOT_FOUND: 'هذا الحجز المؤقت غير موجود، أو يخص شخصًا آخر.',
46-    HOLD_EXPIRED: (_, holdMinutes) =>
47:      `انتهى الوقت. انتهى حجزك المؤقت وأصبحت المقاعد متاحة لغيرك.${holdMinutes ? ` مدة الحجز المؤقت ${wait('ar', holdMinutes, 'minute')}.` : ''}`,
48-    HOLD_NOT_ACTIVE: 'هذا الحجز المؤقت مؤكد أو ملغى بالفعل، أو انتهت مدته.',
49-    ALREADY_ON_WAITLIST: 'أنت بالفعل في قائمة الانتظار لهذا القسم.',
50-    EVENT_NOT_FOUND: 'هذه الفعالية غير موجودة.',
51-    ENTRY_NOT_FOUND: 'هذا الدور في قائمة الانتظار غير موجود.',
52-    ENTRY_NOT_WAITING: 'حصلت بالفعل على عرض مقابل هذا الدور في قائمة الانتظار.',
53-    SERVER_BUSY: 'الخادم مشغول جدًا الآن. لم يتغير شيء. حاول مرة أخرى بعد قليل.',
0
```

</details>

**AI, 13:41:**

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
##### N. Many names from one network address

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
