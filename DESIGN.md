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
| 1 | **Seat map** | 180 answers per second, 3.5 MB each | Every open page asks for the whole map every second. 200,000 pages need 200,000 answers per second |
| 2 | **The rush of hold requests** | 3,500 per second for different seats, 1,500 for one seat | 200,000 requests would take about a minute, and the page gives up after 10 seconds. Requests for a popular seat also wait while using one of only 20 database connections, which slows down everyone else. After 3 to 5 seconds they get a 503 |
| 3 | **Waitlist** | 1,100 joins per second when empty, 380 with 30,000 people waiting. There, 150 to 800 of 2,000 joins at the same moment got a 503 | People join a section one at a time, and each place in line is counted again on every join and every `/me` |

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
