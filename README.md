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

Seats booked                                390
Double bookings (from the database)           0
Failed requests, out of 2215                785
  SEAT_UNAVAILABLE                          785
95th percentile response time            454 ms
Total run time                            0.6 s
```

- `SEAT_UNAVAILABLE` means that someone else was faster. That is normal here, because all 1,000 users start at the same moment.
- Not every seat is sold, because each user tries only once.
- The script fails if it finds a double booking, a missing booking, or any other error.
- The first run after a start or a rebuild is slower. Run it twice for a fair number.

## How it works

```
browser ── proxy (nginx, :3000 and :8080) ──┬── web (Next.js): the page
                                            ├── api-1 ──┬── Postgres: the truth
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
| R8: rate limit | `modules/rate-limiting/`, `modules/holds/application/early-limit.ts` |
| R9: idempotency | `modules/idempotency/` |
| R10: jobs, and the check for missed work | `worker/job.processor.ts`, `worker/sweep.ts`, `infrastructure/queue/` |
| The seat map | `modules/events/application/seat-map.service.ts` |

**How the server code is organised:** each feature has its own folder in `server/src/modules/`, with up to four layers:

- `presentation/`: controllers. They only translate HTTP.
- `application/`: use cases. Each one opens one transaction and decides the order of the steps.
- `domain/`: rules and types in plain TypeScript, without a database or HTTP.
- `infrastructure/`: repositories with the SQL. They get the transaction and never open one. A name like `lockSeatsForUpdate` says that it locks.

A module only has the layers it needs. The workers are in `server/src/worker/`, above the modules. ESLint checks which layer and which module may use which (`server/eslint.config.mjs`), and a mistake stops `npm test`.

**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a lost connection. Other people's changes showed up after at most 1.2 seconds in 64 measurements. The cost is many requests, and that is the first thing that would break at a larger size (see DESIGN.md).

## Assumptions

The most important ones. The rest, with reasons, are in [DECISIONS.md](DECISIONS.md).

- **T4:** a user can only have one active hold, so ten requests can't all get a 201. "Accepted" means "not 429": one 201, nine 409s and five 429s.
- **Rate limit:** it covers the last 60 seconds, not a fixed minute. Requests that fail with 400, 409 or 422 count. A 429 and a repeated answer for the same key don't. Joining a waitlist (20 per minute) and confirming (30 per minute) have limits of their own, counted in the same way.
- **Many names from one address:** without a login, one person can hold seats under many names. `MAX_USERS_PER_ADDRESS` limits the different names per network address within 10 minutes, for holds and waitlists. It is off by default, because the tests and the load script send every name from one address. In production, set it to 20.
- **Cancelled seats:** if someone is waiting for that section, the seats stay held for a moment until a worker has checked the waitlist. Otherwise they are free at once.
- **Waitlist and holds:** someone who already has an active hold is skipped, but keeps their place.
- **Free seats:** joining a waitlist while seats are free is allowed. The page says that the user can hold them directly.
- **After an offer expires,** the user can join again at the end of the line.
- **Booked seats:** a user's own bookings show as booked in the seat map. `mine` means held by the user.
- **`X-User-Id`:** browsers can't send Arabic letters in a header, so the page encodes the name and the API decodes it. The limit of 50 characters applies to the real name. `/health` and `/rules` work without the header.
- **`Idempotency-Key`:** 1 to 255 characters, otherwise 400.

## Known limits

- **No login:** the task uses `X-User-Id` as it is, so anyone can write any name in it and act as that user. The API reads the header in one place only, `server/src/common/http/current-user.decorator.ts`. That is where a login would go.
- **Redis down:** holds still work, but each API then counts alone and allows 20 requests per minute, so a user can send up to 40. The API logs an error each time. Postgres still prevents double booking.
- **Slow Redis:** each request to hold, join or confirm waits up to 250 ms, or twice that with an `Idempotency-Key`, and is then counted by its API alone. With `MAX_USERS_PER_ADDRESS`, holding and joining can wait 250 ms more.
- **`MAX_USERS_PER_ADDRESS`** also refuses real users if more than 20 of them share one address, as in an office or a mobile network. It doesn't replace a login.
- **A very popular seat:** requests for it wait for each other. If one has to wait for more than 3 seconds, it gets a 503 `SERVER_BUSY` with `Retry-After: 2`. Nothing is saved then, so the same `Idempotency-Key` works again.
- **A seat can look free** for up to 0.5 seconds after someone else took it, because each API reads the seat map only about twice a second. A user's own changes show at once, and holding a seat always checks the real state.
- **Large groups** can wait a long time on the waitlist, because R7 lets smaller groups behind them go first.

## What I skipped, and why

- **Payments, emails, real login and cloud deployment:** out of scope in the task.
- **Automated browser tests:** the page's logic has tests, but the page itself was checked by hand in a real browser. I spent the time on the race conditions, because those rules matter most.
- **Metrics and alerts:** described in DESIGN.md, but not built.

## What I would do next

1. Send only the changes of the seat map, instead of the whole map every second.
2. Refuse a hold for a seat that is already taken before waiting for its lock.
3. Add the alerts from DESIGN.md, first the one for double bookings.
4. Add automated browser tests for hold, confirm, offers and Arabic.

## Where the AI was wrong

I used Claude Code for this project. The whole conversation is in [ai-session/](ai-session/), and [AI_MISTAKES.md](AI_MISTAKES.md) has all 20 mistakes. The most useful ones:

- **It checked before locking.** The first draft of the spec looked for the user's active hold and only then locked the seats. Two requests from one user could then give the wrong error. Found by reviewing the draft, then confirmed with two database sessions.
- **A test that could not fail.** The first test for overdue holds passed even without the code it was meant to check. Found by removing that code in a copy of the project and running the test again.
- **The right locks for the wrong reasons.** The code locked the section correctly, but the spec explained it wrongly, and no test covered the real reasons. Found by removing the locks one at a time while all 28 waitlist tests still passed.
- **A fix that was only half a fix.** After a rebuild, the proxy could send every request to one API. The AI had already "fixed" restarts once. Found because one health test failed once, and the cause was investigated instead of running the test again.
- **Success in spite of errors.** The first load script ended with success although 22 users got a server error. Found by running it against a copy without the seat lock.
- **Committed code with a type error.** All tests passed, because the test runner doesn't check types. Found by running the type check separately. It now runs before every `npm test`.
