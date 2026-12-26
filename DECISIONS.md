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
- **Decision:** Allow holds, but each API then counts in its own memory and allows 20 per minute and user. It logs an error each time. This goes in the README as a known limit.
- **Reason:** Postgres still prevents double booking, and stopping all sales is worse than a limit that is not exact for a while.
- **Rejected:**
  - Refuse holds with a 503: a Redis failure would stop all sales.
  - Count in Postgres instead: a second rate limiter to build and explain.
  - No limit at all. This was my first decision, but one user could then send any number of requests.
- **Trade-off:** A user can send up to 40 hold requests per minute while Redis is down, and a restart forgets the count.
- **Follows from this:** The Redis call needs a short timeout, so that a slow Redis can't block holds.
- **Source:** Mine. The limit in memory came later: AI suggested, I accepted.

## 10. Arabic names in the X-User-Id header

- **Question:** Browsers refuse to send Arabic text in a header. Percent-encoding works, but turns an 11-character name into 63 characters, over the 50 limit.
- **Decision:** Encode the name in the browser, decode it in the API, and apply the 50-character limit to the decoded name.
- **Reason:** Browsers refuse Arabic letters in headers, so the name must be encoded. The limit applies to the decoded name because that is what the user typed.
- **Rejected:**
  - Send the name as it is: `fetch` throws an error.
  - Apply the limit to the encoded name: Arabic names longer than 8 letters would be refused.
  - Send a hash of the name: the same name typed into curl would be a different user.
- **Source:** Mine.

## 11. How many offers can one release create? (R7)

- **Question:** R7 gives an offer to "the first waiting entry whose count fits". What happens to seats left over after that offer?
- **Decision:** Keep going until nobody fits, using all the free seats in the section.
- **Reason:** Otherwise a seat goes on sale while someone who fits is still waiting. R7 also says "fits the free seats in that section", so using only the released seats doesn't match the task.
- **Rejected:**
  - One offer per release: the public can take a seat that someone was waiting for.
  - Repeat with only the released seats: doesn't match R7's wording.
- **Source:** AI suggested, I accepted.

## 12. What happens after an offer expires? (R7)

- **Question:** An entry gets at most one offer. What happens to the person and the seats when that offer expires?
- **Decision:** The person rejoins at the back, and the next person who fits gets the seats. The entry's status stays `offered` in the database. The page tells the user that the offer expired.
- **Reason:** The task lists only three entry statuses.
- **Rejected:**
  - Add an `expired` status for entries: not one of the task's three.
  - Set the same entry back to `waiting`: it could then get a second offer, which R7 forbids.
- **Follows from this:** `/me` must keep showing the entry after its offer expires. Otherwise the page couldn't tell the user after a reload.
- **Source:** Mine.

## 13. Order of checks for a hold with a key (R8 with R9)

- **Question:** Which comes first, the idempotency key or the rate limit?
- **Decision:** Claim the key inside the transaction, then check the rate limit. On a 429, roll back so the key is not saved. Keep the Redis timeout short.
- **Reason:** Rolling back is what keeps a 429 from being saved. The timeout must be short because the database connection stays open during the Redis call.
- **Rejected:**
  - Check the limit first: a repeated request could use up the limit, or get a 429 instead of its saved response.
  - Claim the key in its own transaction: a crash would leave a claimed key with no response.
- **Added later:** A user over the limit gets the 429 before any transaction starts. Without a key there is no saved response, so the limit can come first. With a key, the API first looks at the limit without counting, and goes on only if the key has a saved response or was accepted within the last minute. The price is one more Redis call for each request with a key.
- **Source:** Mine. The early 429: AI suggested, I accepted.

## 14. Database library

- **Question:** Which ORM or query builder?
- **Decision:** TypeORM, with automatic table changes turned off.
- **Reason:** No specific reason.
- **Rejected:** Kysely, which the AI proposed.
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

## 18. The seat map is shared for half a second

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

## 20. Who deletes old idempotency keys?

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

## 22. Many names from one network address

- **Question:** There is no login, and 84 names are enough to hold all 500 seats. Limits per user don't stop that. Should there be a limit per network address?
- **Decision:** Yes, as a setting that is off by default. `MAX_USERS_PER_ADDRESS` is the number of different names that one address can use within 10 minutes to hold seats or join a waitlist. A name that is already counted can always go on, and confirming is never limited. The value for production is 20.
- **Reason:** With 20 names, hold requests from one address can keep at most 120 seats held at once. It is off by default, because the tests and the load script send every name from one address.
- **Rejected:**
  - A limit on requests per address: 84 requests are already enough to hold every seat.
  - A limit on seats per address: it needs one more lock in every hold.
  - Believing the address that the client sends: anyone could make one up. nginx sets it and replaces what the client sent.
- **Trade-off:** An office or a mobile network can share one address, so real users can be refused. It doesn't replace a login: confirmed seats and offers from the waitlist are not counted.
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
| Event id with a NUL character | 404. Postgres can't store such a text, so no event can have that id. Before, it caused a 500. `@EventId()` checks it in one place, so a new route must use it instead of `@Param`. Added in the refactoring |
| Waitlist with many people | A worker reads the first 20 who fit, not everyone. If all 20 have just left, it reads the first 20 again. So it needs no remembered position, and nobody can be skipped. Added in the refactoring |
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
