# The separate review session

Times are UTC, on 26 December 2026.

## User, 11:44

> Act as a senior software engineer read the task and find any critical or high issues related to security, performance bottlenecks, scalibility issues, write them in bullet points, and after that provide a professional prompt to change the code structure, it doesn't follow SOLID principles, Clean code, OOP, and enterprise  structure/ architure grade in folders and naming, point these issues and write a prompt to prepare a plan to solve them.

**AI, 11:44:**

I'll start with the task spec and the codebase, so that each finding points to real code.

- `11:44` Skill: engineering:code-review
- `11:44` Bash: Read the task spec and list tracked files with sizes
- `11:44` Bash: Read API-side server source
- `11:44` Bash: Read worker, waitlist, load and migration source
- `11:44` Bash: Read infrastructure and web source
- `11:44` Bash: Read design, decisions, README and spec docs
- `11:44` Read: ~/.claude/projects/this-project/review-session/tool-results/bv4f5yztk.txt
- `11:44` Read: ~/.claude/projects/this-project/review-session/tool-results/bosc158go.txt
- `11:44` Read: ~/.claude/projects/this-project/review-session/tool-results/b558vioy9.txt
- `11:44` Read: ~/.claude/projects/this-project/review-session/tool-results/buvcbg75p.txt

**AI, 11:45:**

The code is small and well documented, so I won't rely on reading alone. I'll check whether I can run it in isolation and test the suspicious parts.

- `11:45` Bash: Check Docker state, images and machine resources
- `11:45` Bash: Map which source files tests import, and view history
- `11:46` Bash: Build and start an isolated copy of the stack without published ports
- `11:46` Bash: Probe the isolated copy for abuse and validation problems

**AI, 11:46:**

Several suspicions are confirmed. Next: does the rate limit (R8) hold under load, does one hot seat slow everyone else, and how do the workers handle a mass expiry?

- `11:47` Bash: Probe rate limit under load and connection pool starvation
- `11:47` Bash: Measure mass expiry and waitlist cost while auditing dependencies in parallel

**AI, 11:48:**

All the measurements are in. I'll remove the throwaway stack and collect exact counts for the structure findings at the same time.

- `11:48` Bash: Remove the review stack and count structure facts in the source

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
