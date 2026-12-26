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

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold

Each transaction takes all its row locks before its first write (claiming the key is the one exception, and it comes before everything else). Isolation is READ COMMITTED. The clock is `clock_timestamp()`, read after the last lock, because `now()` stays frozen at the start of the transaction.

**No request waits for ever.** The API and the workers wait at most 5 s for a free database connection, 3 s for a lock and 5 s for a statement. After that the transaction rolls back and the API answers 503 `SERVER_BUSY` with `Retry-After: 2`. Like every 5xx, this answer is not saved, so the same key works again (D6). Migrations have no such limits.

### Release (shared by cancel and expire)

Input: a hold whose sections, row and seats are already locked.

1. Set the hold to `cancelled` or `expired`, and its `hold_seats` to `live = false`.
2. For each section: if anyone is waiting, set the seats to `releasing` and `needs_check = true`. Otherwise set them to `free`.

### Expire a hold (worker, or the API before a new hold)

1. Lock the hold's sections, the hold, then its seats. The seats of a hold never change, so they can be read before locking.
2. Stop if the hold isn't `active` or `expires_at` is still ahead. This makes a repeated or early job harmless.
3. Release as `expired`. Commit, then queue a waitlist check for each section with `needs_check`.

### Create a hold

0. If `MAX_USERS_PER_ADDRESS` is set, check the number of names from this network address first (see below). Without a key: check the rate limit now (as in step 2), so a refused request never needs a database connection. With a key: look at the limit without counting. If the user is over it, answer 429 here too, unless the key has a saved response or was accepted within the last minute. In those two cases an answer exists or is on its way, and the steps below find it. Then, if the user has an overdue hold, expire it first, in its own transaction.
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

### Names per network address (optional)

There is no login, so one person can send hold requests under many names. `MAX_USERS_PER_ADDRESS` limits how many different names one address can use within 10 minutes to hold seats or join a waitlist. It is off by default, because the tests and the load script send every name from one address. In production: 20, so hold requests from one address can keep at most 20 × 6 = 120 seats held at once.

- Redis keeps the names of each address with the time of their last request. A name that is already there may always go on, and its time is renewed. A new name gets a 429 `RATE_LIMITED` if the address is full. `Retry-After` says when the oldest name leaves the list, if it isn't used again.
- The check comes before the user's own limit and before any transaction, so a refused request uses up nothing. A saved response is still repeated.
- Confirming is not limited, so nobody can lose the seats they already hold.
- Redis fails: each API counts alone in its memory, as with the other limits.
- nginx writes the address into `X-Forwarded-For` and replaces whatever the client sent. The API reads this header only from a caller in a private network. For anyone else it uses the address of the connection.

### Confirm

1. Check the rate limit and claim the key, as above. Confirming has its own count, 30 per minute and user, so too many hold requests can't stop someone from confirming their seats.
2. Lock the hold. Missing or someone else's: 404. `confirmed` or `cancelled`: `HOLD_NOT_ACTIVE`. `expired`: `HOLD_EXPIRED`.
3. Lock the seats, then read the clock. Overdue: `HOLD_EXPIRED`.
4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.

### Cancel

1. Lock the sections, the hold, then the seats. The sections come first because the worker also locks a section before its seats. The other way round, the two can deadlock. Missing or someone else's: 404. Not active, or overdue: `HOLD_NOT_ACTIVE`.
2. Release as `cancelled`. Commit, then queue the waitlist checks.

### Join and leave the waitlist

- **Join:** check the number of names from this address, if that is switched on. Then check the rate limit, with its own count of 20 per minute and user. Then lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits.
- **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.

### Check the waitlist (worker)

Each round is one transaction and makes **at most one offer**. Two workers that each make several offers in one transaction can block each other. That deadlock was reproduced in a test database.

0. Expire any overdue holds of users waiting in this section, each in its own transaction. Otherwise a person could be skipped because of a hold that is already over.
1. Lock the section. If `needs_check` is false, stop. The lock also makes a release wait until this round is over, so step 5 can't clear a `needs_check` that a release has just set.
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
- **Rules:** the page asks for `/rules` once, together with the event, and shows the seats only when it has both. If that fails, it shows the error and asks again a second later. It has no numbers of its own to fall back on. A page that is already open keeps its numbers until it is loaded again.
- **Languages:** all texts are in one file, and TypeScript refuses a text that is missing in one language. Arabic sets `dir="rtl"` on the whole page. Seat ids are isolated as left to right.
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
- **Names per address:** an office or a mobile network can share one address, so real users can be refused. The limit slows one person down, but it doesn't replace a login: confirmed seats and offers from the waitlist are not counted. All containers of this project are in a private network, so the API believes each of them. Its port must stay unpublished.
- **IPv6 and other proxies:** nginx only listens on IPv4. Before it listens on IPv6, addresses must be cut to their first 64 bits, because one home has that many addresses. If another proxy stands in front of nginx, or Docker passes the connection on itself (as it does for requests from this computer), all users have the same address.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **A seat can look free** for up to 0.5 seconds after someone else took it, because the map is shared. The hold request still gives the right answer.
