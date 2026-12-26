# Main session with commands and results, part 1 of 4

Times are UTC, on 26 December 2026.

*08:20: Command of the user:`/model`*

*08:21: Command of the user:`/effort`*

## User, 08:21

> Build the Event Seat Booking Service described in
> TASK.md. It is a job application task, so I must
> be able to explain every part of it and change one rule live in an interview.
>
> Read the whole task file first. It is the source of truth.
>
> WHAT MATTERS MOST
> Correctness under concurrency, above all R1, R5, R7, R8 and R10. A proven core
> with honest gaps is better than a complete app with one race condition. If time
> runs short, cut UI polish first and never T1 to T5.
>
> CONSTRAINTS
> - TypeScript, NestJS, PostgreSQL, Redis, Next.js and React.
> - Migrations only. The ORM must never create or change tables.
> - From a fresh clone, "docker compose up" starts everything with no .env file.
> - T1 to T5 run against the real docker compose services, with no mocks.
> - Tests and the load script must pass when run repeatedly, in any order.
> - Nothing from the task's "Out of scope" list, and no extra features.
>
> STAGE 1: DECISIONS (no code)
> 1. Find where the task is unclear, or where two rules pull against each other.
>    Check rules in pairs, not one at a time. Look closely at R2 with R7, R6 with
>    R7, R2 with T4, R9 with R8, what happens between an expiry time and the
>    worker noticing it, a crash between a database commit and queueing a job,
>    Redis being down, and Arabic names in the X-User-Id header.
> 2. Ask me about the ones that change behaviour a user or reviewer would notice,
>    one at a time. Give a concrete example, the options, their trade-offs and
>    your recommendation. Ask for my reason if I don't give one.
> 3. For small technical choices, propose defaults in one table for me to approve.
> 4. Record each answer in DECISIONS.md: the question, my decision, my reason and
>    the rejected options. Mark which ones you suggested and I accepted.
>
> STAGE 2: SPEC (no code)
> Write a short SPEC.md: state diagrams for seats, holds and waitlist entries;
> tables, with the constraints that enforce each rule; the steps and lock order
> of every transaction; how background work survives a crash; and how each of T1
> to T5 creates a real race. Then review it as a skeptical senior engineer, tell
> me what you found, and wait for my approval.
>
> STAGE 3: BUILD, ONE PHASE AT A TIME
> 1. Docker compose, migrations, seed, health check, CI
> 2. Holds (T1, R2, R3)
> 3. Confirm, cancel and expiry (T2)
> 4. Waitlist and offers (T3)
> 5. Rate limit (T4)
> 6. Idempotency (T5)
> 7. Load script
> 8. Web page, then Arabic and right-to-left
> 9. README, DESIGN.md, and a check from a fresh clone
>
> In each phase:
> - Where there is behaviour to test, write the failing test first, show me that
>   it fails for the right reason, and commit it. Then write the simplest code
>   that passes and commit it.
> - Use small commits with clear messages, on one branch per phase.
> - End by showing me the real test output, how the riskiest code works, and any
>   known gaps. Then stop and wait for my review.
> - If the spec turns out to be wrong, stop and tell me. Update SPEC.md before
>   the code.
>
> PROOF
> - Don't say something works unless you ran it in this session. Show the output.
> - Never fix a flaky test with a retry, a longer sleep or a weaker assertion.
>   Find the race.
> - For each concurrency test, show that it can fail: break the protection it
>   covers, watch the test fail, then restore it.
> - When either of us finds a real mistake you made, add it to AI_MISTAKES.md:
>   what was wrong, how it was found, and the fix. Never invent or exaggerate one.
>
> START NOW
> Check that Docker works and which required ports are already in use. Don't stop
> anything that is running without asking me. Then begin Stage 1 with a list of
> the unclear points you found, and ask me the first question.

**AI, 08:21:**

I'll read the task file and check Docker and the ports first. I'm also loading the brainstorming skill, since Stage 1 is design work. Where the skill and your staged process differ, yours wins.

<details><summary><code>08:21</code> Skill: superpowers:brainstorming</summary>

```
superpowers:brainstorming: Event Seat Booking Service, Stage 1 decisions only. The user has defined their own staged process, which takes precedence.
```

</details>

<details><summary><code>08:21</code> Bash: List the project folder and print the task file</summary>

```
ls -la && wc TASK.md && cat TASK.md
```
Result:

````
TASK.md  11.0K
186L 1959W 11245B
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
[... 19 lines cut ...]
It must start:

- PostgreSQL and Redis
[1 lines of the task file removed]
- 2 worker processes
[2 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[1 lines of the task file removed]

[5 lines of the task file removed]

[1 lines of the task file removed]

- seats booked
[3 lines of the task file removed]
- total run time

[1 lines of the task file removed]

[4 lines of the task file removed]

README:

[5 lines of the task file removed]

[1 lines of the task file removed]

[3 lines of the task file removed]

**How we review**

[4 lines of the task file removed]

[1 lines of the task file removed]
````

</details>

<details><summary><code>08:21</code> Bash: Check Docker, running containers, listening ports and tool versions</summary>

```
docker version 2>&1; echo "--- compose"; docker compose version 2>&1; echo "--- running containers"; docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Status}}' 2>&1; echo "--- listening ports"; ss -ltnp 2>&1; echo "--- tools"; node --version; npm --version; git --version; df -h /home | tail -1; free -h | head -2
```
Result:

```
Client: Docker Engine - Community
 Version:           29.10.2
 API version:       1.57
 Go version:        go1.27.5
 Git commit:        57d3ebd
 Built:             Thu Dec 10 20:26:16 2026
 OS/Arch:           linux/amd64
 Context:           default

Server: Docker Engine - Community
 Engine:
  Version:          29.10.2
  API version:      1.57 (minimum version 1.40)
  Go version:       go1.27.5
  Git commit:       d47b472
  Built:            Thu Dec 10 20:26:36 2026
  OS/Arch:          linux/amd64
  Experimental:     false
 containerd:
  Version:          v2.4.3
  GitCommit:        4c315d1b6e22360ebab31214e9e4302f503988df
 runc:
  Version:          1.5.3
  GitCommit:        v1.5.3-0-g46365c62
 docker-init:
  Version:          0.19.0
  GitCommit:        de40ad0
--- compose
Docker Compose version v5.8.1
--- running containers
NAMES                          IMAGE                                                   PORTS                                                                              STATUS
[19 lines about other projects on this computer removed]
--- listening ports
State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess                             
LISTEN 0      4096         0.0.0.0:5433       0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:5432       0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:54321      0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:54323      0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:54322      0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:54324      0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:54327      0.0.0.0:*                                       
LISTEN 0      4096       127.0.0.1:11434      0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:5050       0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:6379       0.0.0.0:*                                       
LISTEN 0      4096   127.0.0.53%lo:53         0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:3001       0.0.0.0:*                                       
LISTEN 0      4096         0.0.0.0:3000       0.0.0.0:*                                       
LISTEN 0      512        127.0.0.1:35985      0.0.0.0:*    users:(("claude",pid=176232,fd=20))
LISTEN 0      4096       127.0.0.1:631        0.0.0.0:*                                       
LISTEN 0      512        127.0.0.1:33657      0.0.0.0:*    users:(("claude",pid=58006,fd=62)) 
LISTEN 0      4096      127.0.0.54:53         0.0.0.0:*                                       
LISTEN 0      4096            [::]:5433          [::]:*                                       
LISTEN 0      4096            [::]:5432          [::]:*                                       
LISTEN 0      4096            [::]:54321         [::]:*                                       
LISTEN 0      4096            [::]:54323         [::]:*                                       
LISTEN 0      4096            [::]:54322         [::]:*                                       
LISTEN 0      4096            [::]:54324         [::]:*                                       
LISTEN 0      4096            [::]:54327         [::]:*                                       
LISTEN 0      4096           [::1]:631           [::]:*                                       
LISTEN 0      4096            [::]:5050          [::]:*                                       
LISTEN 0      4096            [::]:6379          [::]:*                                       
LISTEN 0      511                *:80               *:*                                       
LISTEN 0      4096            [::]:3001          [::]:*                                       
LISTEN 0      4096            [::]:3000          [::]:*                                       
--- tools
v22.22.3
12.0.2
git version 2.43.0
/dev/nvme1n1p5  627G  514G   82G  87% /
               total        used        free      shared  buff/cache   available
Mem:            30Gi        11Gi        15Gi       299Mi       6.7Gi        19Gi
```

</details>

**AI, 08:22:**

Docker works, and I've read the whole task. Some of the unclear points rest on facts I can check, so I'm testing those before I list them.

<details><summary><code>08:23</code> Bash: Test Arabic header behaviour, the event date across timezones, and the two required ports</summary>

```
mkdir -p /scratch/hdr && cd /scratch/hdr && cat > check.js <<'EOF'
const http = require('http');
const name = 'سامر العوري';
const srv = http.createServer((q, r) => {
  const raw = q.headers['x-user-id'];
  r.end(JSON.stringify({ rawLength: raw.length, rawEqualsName: raw === name,
    afterLatin1ToUtf8: Buffer.from(raw, 'latin1').toString('utf8') === name }));
}).listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${srv.address().port}/`;
  console.log('port', srv.address().port);
  try { await fetch(url, { headers: { 'X-User-Id': name } }); console.log('fetch raw Arabic: sent'); }
  catch (e) { console.log('fetch raw Arabic: THROWS', e.name, '-', e.message); }
  console.log('name length', [...name].length, '| percent-encoded length', encodeURIComponent(name).length);
  const { execFile } = require('child_process');
  execFile('curl', ['-s', '-H', `X-User-Id: ${name}`, url], (e, out) => { console.log('curl raw UTF-8 as Node sees it:', out); srv.close(); });
});
EOF
node check.js
echo "--- event date"; node -e "
const d=new Date('2027-06-20T20:00:00+03:00');
for (const z of ['Asia/Amman','Asia/Dubai','Australia/Sydney','UTC']) console.log(z, new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:z}).format(d))"
echo "--- port 8080 / 3000"; for p in 8080 3000; do (ss -ltnH "sport = :$p" | grep -q .) && echo "$p in use" || echo "$p free"; done
[1 lines about other projects on this computer removed]
```
Result:

```
port 40579
fetch raw Arabic: THROWS TypeError - Cannot convert argument to a ByteString because the character at index 0 has a value of 1587 which is greater than 255.
name length 11 | percent-encoded length 63
curl raw UTF-8 as Node sees it: {"rawLength":21,"rawEqualsName":false,"afterLatin1ToUtf8":true}
--- event date
Asia/Amman Sun 20 June at 20:00
Asia/Dubai Sun 20 June at 21:00
Australia/Sydney Mon 21 June at 03:00
UTC Sun 20 June at 17:00
--- port 8080 / 3000
8080 free
3000 in use
[1 lines about other projects on this computer removed]
Shell cwd was reset to /project
```

</details>

**AI, 08:23:**

Docker works and port 8080 is free, but **port 3000 is taken by `other-project-backend-1`**. I haven't touched it, and it doesn't matter until Phase 1, so I'll ask you then. Ports 5432 and 6379 are also in use, so our Postgres and Redis will need different host ports.

Your session log gets submitted. This one already contains your email and the names of your other projects' containers, so review it before you publish.

##### Unclear points

**I'll ask you about these, one at a time:**

| # | Where | Problem |
|---|---|---|
| 1 | R6 with R7 | Cancelled seats are released "at once", but the waitlist should get them first, and a worker does that slightly later. |
| 2 | R2 with R7 | The first person waiting may already have an active hold, so an offer would give them two. |
| 3 | R7 | The waitlist is only checked when seats are released. Someone can join while enough seats are already free, and nothing triggers an offer. |
| 4 | R4 with R7 | A hold has passed its 10 minutes, but no worker has noticed. What do the seat map, `/me` and a new hold request show? |
| 5 | R2 with T4 | "Exactly 10 are accepted" can't mean ten 201s, because R2 allows one active hold. Also, a limit that resets each minute lets all 15 through if they straddle the reset. |
| 6 | R9 with R8 | Does a repeated request use up the rate limit? If a 429 is saved under its key, retrying with that key fails for 24 hours. |
| 7 | R9 with R3 | Is a 409 also replayed for 24 hours, even after the seats become free? |
| 8 | R10 | If the API crashes after the database commit but before queueing the job, the job is lost. This decides whether we use BullMQ or let workers poll Postgres. |
| 9 | R8 with Redis down | Do we refuse holds, or allow them without a limit? |
| 10 | `X-User-Id` | I tested this: `fetch` throws an error on an Arabic name. Percent-encoding works, but turns an 11-character name into 63, over the 50 limit. |

**These affect the tests, so I'll cover them in the spec:**
- **T2 with R5:** if the hold has already expired, confirm must always lose. A simple T2 would pass 50 times without a real race.
- **T3:** the normal Docker workers could finish the job before the worker we crash gets to it.
- **Repeat runs:** the load script can use up all 500 seats, so a second run would have none left.

Smaller choices will go in the defaults table.

##### Question 1: who gets a cancelled seat first?

**Example:** Sara is first on the waitlist for section B and wants 1 seat. Omar cancels B-4-7. Before a worker runs, Lina clicks B-4-7 on the seat map.

| Option | Result | Trade-off |
|---|---|---|
| **A. Free immediately** | Lina can take it, and Sara keeps waiting. | Simplest, but people can jump the queue. The task says released seats go "first to people on the waitlist". |
| **B. Always wait for a worker** | Sara gets it. | Fair, but every cancelled seat stays "held" briefly, even with nobody waiting. If all workers are down, it stays stuck. |
| **C. Wait only if someone is waiting for that section** | Sara gets it. With nobody waiting, it's free immediately. | Fair and fast, but adds one more condition to explain. Seats can still get stuck if workers are down, but only in sections with a waitlist. |

**I recommend C.** It follows R7 when there is a queue and R6 when there isn't. A reviewer who cancels a hold and immediately holds the same seat again gets a 201, while B could return a 409.

With B or C, Omar's hold still ends immediately. The seat gets an internal `releasing` status, which users see as "held".

`★ Insight ─────────────────────────────────────`
- A release has two steps: the old hold ends, then the seat gets its next owner. T3 crashes the worker around that second step.
- Saving `releasing` in the database means that after a crash, any worker can see the unfinished work and complete it.
`─────────────────────────────────────────────────`

Which do you want, A, B or C, and what is your reason? I'll record it in your words in `DECISIONS.md`.

## User, 08:37

> Question 1: C. If someone is waiting for that section, the seat stays held until the waitlist is checked. If nobody is waiting, it becomes free right away. People in the queue are treated fairly, and nobody waits for no reason.
> 2. Skip that person for now. They stay waiting and keep their place, and the seats go to the next person who fits. That keeps R2 true, and seats don't sit unused.
>
> 3. Accept them as waiting, and consider them the next time seats are released in that section. R7 only talks about released seats, and they can still hold the free seats directly. The page should tell them that.
>
> 4. The hold ends at its expiry time, not when a worker notices. /me shows no active hold, confirm fails with HOLD_EXPIRED, and the user can make a new hold. The seat map shows those seats as held until they are released, so nobody jumps the waitlist.
>
> 5. "Accepted" means not 429. One request gets 201, nine get ACTIVE_HOLD_EXISTS and five get 429. Use a sliding 60-second window.
>
> 6. A replayed request doesn't use up the limit. Failed requests do count. Never save a 429 or a 5xx under a key.
>
> 7. Yes, replay the 409, because R9 says the same key returns the first response. The page should create a new key for each new attempt and reuse a key only when retrying the same request.
>
> 8. Use both. BullMQ makes things fast, and each worker also checks Postgres every second for missed work. Postgres is the truth, so a lost or repeated job does no harm.
>
> 9. Allow holds without the limit and log an error. Postgres still prevents double booking, and stopping all sales is worse than losing the limit for a while. Write this in the README as a known limit.
>
> 10. Encode the name in the browser, decode it in the API, and apply the 50-character limit to the decoded name.

**AI, 08:38:**

I'm recording your ten answers first. Then I'll cover what they imply and what's still open.

<details><summary><code>08:38</code> Write: /project/DECISIONS.md</summary>

```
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
- **Reason:** _Not given yet._
- **Rejected:**
  - A counter that resets every minute: 15 requests on both sides of a reset could all pass, which breaks R8 and makes T4 fail at random.
  - Cancel between requests in T4 so that all ten get 201: tests more than the rate limit.
- **Source:** Mine.

## 6. Repeated requests and the rate limit (R9 with R8)

- **Question:** Does a replayed request use up the limit? Which responses are saved under a key?
- **Decision:** A replayed request doesn't use up the limit. Failed requests do count. A 429 or a 5xx is never saved under a key.
- **Reason:** _Not given yet._
- **Rejected:**
  - Count replays: a client that retries safely could be blocked for it.
  - Save the 429: a client that waits and retries with the same key would get 429 for 24 hours.
- **Follows from this:** When two identical requests arrive together, the second must wait for the first before the limit is checked. Otherwise it could use up a place or get a 429 instead of the replay.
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

## 10. Arabic names in the X-User-Id header

- **Question:** Browsers refuse to send Arabic text in a header. Percent-encoding works, but turns an 11-character name into 63 characters, over the 50 limit.
- **Decision:** Encode the name in the browser, decode it in the API, and apply the 50-character limit to the decoded name.
- **Reason:** _Not given yet._
- **Rejected:**
  - Send the name as it is: `fetch` throws an error.
  - Apply the limit to the encoded name: Arabic names longer than 8 letters would be refused.
  - Send a hash of the name: the same name typed into curl would be a different user.
- **Source:** Mine.
```
Result:

```
File created successfully at: /project/DECISIONS.md (file state is current in your context — no need to Read it back)
```

</details>

**AI, 08:39:**

Your ten answers are in `DECISIONS.md`. Only the first is marked "AI suggested, I accepted". For the rest, you decided before I recommended anything. They don't contradict each other, but two consequences are worth knowing:

- **Answers 2 and 3:** if Sara is skipped because she has a hold, she isn't considered again when that hold ends. She waits for the next release in that section, even if seats are free meanwhile.
- **Answer 4:** when a user's hold is overdue, their next hold request must expire the old one, so the API can expire holds too, not just the workers.

`★ Insight ─────────────────────────────────────`
- "Exactly once" (R10) can't come from BullMQ, because a job can be lost or run twice. It comes from Postgres: `UPDATE ... WHERE status = 'active'` succeeds for only one caller.
- So with answer 8, you could remove BullMQ and the system would still be correct, only up to about a second slower.
`─────────────────────────────────────────────────`

##### Question 11: how many offers can one release create?

R7 says "the first waiting entry whose count fits" gets an offer, but not what happens to any seats left over.

**Example:** section B has 1 free seat. Sara (wants 2), Ali (1) and Huda (1) are waiting, in that order. Omar cancels 2 seats, so 3 are now available.

| Option | Result | Trade-off |
|---|---|---|
| **A. One offer per release** | Sara gets 2. The third seat goes on sale while Ali waits. | Simplest and most literal, but the public can take a seat Ali was waiting for. |
| **B. Repeat until nobody fits, using all free seats in the section** | Sara gets 2, Ali gets 1, Huda waits. | Fair, and no usable seat is left over. One small cancel can create several offers, including for seats already on sale. |
| **C. Repeat, but only with the released seats** | Sara gets 2. The third seat stays on sale. | Leaves seats on sale alone, but R7 says "fits the free seats in that section", not just the released ones. |

**I recommend B.** R7 also says "each released seat goes to at most one entry", which suggests one release can serve several people.

##### Defaults to approve

**A user or reviewer could notice these:**

| Topic | Default |
|---|---|
| Rate limit | 400s and 409s count, but 429s don't, so `Retry-After` stays accurate |
| Order of hold checks | Saved response, rate limit, valid request, active hold, then seats |
| Same key, different request | 422, including when one key is used to confirm two different holds |
| `unavailable` list | Inside the `error` object |
| Leaving the waitlist | 204 if waiting or already left, 404 if not yours, 409 `ENTRY_NOT_WAITING` if already offered |
| After an offer ends | The entry is finished and leaves `/me`; the user can rejoin at the back |
| Cancelling an expired hold | 409 `HOLD_NOT_ACTIVE`, the only code the task lists that fits |
| `X-User-Id` from curl | Raw Arabic also works and is the same user; a stray `%` is kept as typed |
| `/health` | Always 200, showing `up` or `down` for each service |
| Page updates | Polls every second; simple, and works with two API instances |
| Countdown | Uses server time, so a wrong computer clock doesn't matter |
| Arabic page | Uses the digits 0–9, to match the seat ids |

**Internal:**

| Topic | Default |
|---|---|
| Database access | Kysely: typed queries close to SQL, with its own migrations |
| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
| Tests | Jest, in a container; needs no Node install or extra ports, and can call each API instance directly |
| Repeat runs | Each test and load run creates its own 500-seat event; "Summer Concert" is never touched |
| Git | Start the repo when you approve this, with these documents as the first commit |

##### What I need from you

1. **Question 11:** A, B or C, and why?
2. **Your reasons for answers 5, 6 and 10.** You didn't give any, so they're marked "Not given yet". One line each is enough.
3. **The defaults:** do you approve both tables, or do you want to change any rows?

## User, 08:57

> Question 11: B. Keep going until nobody fits. Otherwise a seat goes on sale while someone who fits is still waiting. R7 also says "fits the free seats in that section", so C doesn't match the task.
>
> Fix these in DECISIONS.md:
> 5. R2 allows one active hold, so ten 201s are impossible. A sliding window means nobody can get more than ten through by sending requests around a reset.
>   6. A replay does no new work, so it shouldn't use up the limit. Failed requests count because R8 limits requests, not successful holds. A 429 is temporary, so saving it would block a valid retry.
>     10. Browsers refuse Arabic letters in headers, so the name must be encoded. The limit applies to the decoded name because that is what the user typed.
>     - Add my own decision about expired offers: the person rejoins at the back, and the next person who fits gets the seats. Keep the status as "offered" in the database, because the task lists only three statuses. The page should tell the user that the offer expired.
>     
>     - Order of checks for a hold with a key: claim the key inside the transaction, then check the rate limit. On a 429, roll back so the key is not saved. Keep the Redis timeout short, because the database connection stays open during that call.
> Update DECISIONS.md and show me the changes. Then make the first commit, write SPEC.md in the project folder, review it as a skeptical senior engineer, and stop so I can review it. Don't write any code yet.
>
> I agree with B for question 11 and with TypeORM.

**AI, 09:01:**

Before I touch anything, one correction: I proposed **Kysely**, not TypeORM. You named TypeORM, so I'm recording it as your own choice and building the spec on it.

I'm updating `DECISIONS.md` now.

<details><summary><code>09:02</code> Bash: Update the decisions file, show the diff and check the git identity</summary>

```
cp DECISIONS.md /scratch/DECISIONS.before.md && python3 - <<'EOF'
p='DECISIONS.md'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1,(s.count(old),old)
    s=s.replace(old,new)

pending="- **Reason:** _Not given yet._\n"
rep("The limit uses a sliding 60-second window.\n"+pending,
    "The limit uses a sliding 60-second window.\n- **Reason:** R2 allows one active hold, so ten 201s are impossible. A sliding window means nobody can get more than ten through by sending requests around a reset.\n")
rep("A 429 or a 5xx is never saved under a key.\n"+pending,
    "A 429 or a 5xx is never saved under a key.\n- **Reason:** A replay does no new work, so it shouldn't use up the limit. Failed requests count because R8 limits requests, not successful holds. A 429 is temporary, so saving it would block a valid retry.\n")
rep("apply the 50-character limit to the decoded name.\n"+pending,
    "apply the 50-character limit to the decoded name.\n- **Reason:** Browsers refuse Arabic letters in headers, so the name must be encoded. The limit applies to the decoded name because that is what the user typed.\n")
rep("Otherwise it could use up a place or get a 429 instead of the replay.\n",
    "Otherwise it could use up a place or get a 429 instead of the replay. Decision 13 settles how.\n")

s=s.rstrip('\n')+'''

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
- **Source:** Mine.

## 14. Database library

- **Question:** Which ORM or query builder?
- **Decision:** TypeORM, with automatic table changes turned off.
- **Reason:** _Not given yet._
- **Rejected:** Kysely, which the AI proposed.
- **Source:** Mine.

## Smaller choices

The AI suggested these defaults and I accepted them.

| Topic | Choice |
|---|---|
| Rate limit | 400s and 409s count, but 429s don't, so `Retry-After` stays accurate |
| Order of hold checks | Saved response, rate limit, valid request, active hold, then seats |
| Same key, different request | 422, including when one key is used to confirm two different holds |
| `unavailable` list | Inside the `error` object |
| Leaving the waitlist | 204 if waiting or already left, 404 if not yours, 409 `ENTRY_NOT_WAITING` if already offered |
| Cancelling an expired hold | 409 `HOLD_NOT_ACTIVE`, the only code the task lists that fits |
| `X-User-Id` from curl | Raw Arabic also works and is the same user. A stray `%` is kept as typed |
| `/health` | Always 200, showing `up` or `down` for each service |
| Page updates | Polls every second. Simple, and works with two API instances |
| Countdown | Uses server time, so a wrong computer clock doesn't matter |
| Arabic page | Uses the digits 0-9, to match the seat ids |
| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
| Tests | Jest, in a container. Needs no Node install or extra ports, and can call each API instance directly |
| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
'''
open(p,'w',encoding='utf-8').write(s)
EOF
diff -u /scratch/DECISIONS.before.md DECISIONS.md
echo "--- git identity"; git config --global user.name; git config --global user.email; git config --global init.defaultBranch
```
Result:

```
--- /scratch/DECISIONS.before.md	2026-12-26 12:02:10.195865101 +0300
+++ DECISIONS.md	2026-12-26 12:02:10.202487255 +0300
@@ -58,7 +58,7 @@
 
 - **Question:** T4 says exactly 10 of 15 requests are accepted, but R2 allows one active hold, so ten 201s are impossible.
 - **Decision:** "Accepted" means not 429. One request gets 201, nine get `ACTIVE_HOLD_EXISTS` and five get 429. The limit uses a sliding 60-second window.
-- **Reason:** _Not given yet._
+- **Reason:** R2 allows one active hold, so ten 201s are impossible. A sliding window means nobody can get more than ten through by sending requests around a reset.
 - **Rejected:**
   - A counter that resets every minute: 15 requests on both sides of a reset could all pass, which breaks R8 and makes T4 fail at random.
   - Cancel between requests in T4 so that all ten get 201: tests more than the rate limit.
@@ -68,11 +68,11 @@
 
 - **Question:** Does a replayed request use up the limit? Which responses are saved under a key?
 - **Decision:** A replayed request doesn't use up the limit. Failed requests do count. A 429 or a 5xx is never saved under a key.
-- **Reason:** _Not given yet._
+- **Reason:** A replay does no new work, so it shouldn't use up the limit. Failed requests count because R8 limits requests, not successful holds. A 429 is temporary, so saving it would block a valid retry.
 - **Rejected:**
   - Count replays: a client that retries safely could be blocked for it.
   - Save the 429: a client that waits and retries with the same key would get 429 for 24 hours.
-- **Follows from this:** When two identical requests arrive together, the second must wait for the first before the limit is checked. Otherwise it could use up a place or get a 429 instead of the replay.
+- **Follows from this:** When two identical requests arrive together, the second must wait for the first before the limit is checked. Otherwise it could use up a place or get a 429 instead of the replay. Decision 13 settles how.
 - **Source:** Mine.
 
 ## 7. Replaying a 409 (R9 with R3)
@@ -110,9 +110,71 @@
 
 - **Question:** Browsers refuse to send Arabic text in a header. Percent-encoding works, but turns an 11-character name into 63 characters, over the 50 limit.
 - **Decision:** Encode the name in the browser, decode it in the API, and apply the 50-character limit to the decoded name.
-- **Reason:** _Not given yet._
+- **Reason:** Browsers refuse Arabic letters in headers, so the name must be encoded. The limit applies to the decoded name because that is what the user typed.
 - **Rejected:**
   - Send the name as it is: `fetch` throws an error.
   - Apply the limit to the encoded name: Arabic names longer than 8 letters would be refused.
   - Send a hash of the name: the same name typed into curl would be a different user.
 - **Source:** Mine.
+
+## 11. How many offers can one release create? (R7)
+
+- **Question:** R7 gives an offer to "the first waiting entry whose count fits". What happens to seats left over after that offer?
+- **Decision:** Keep going until nobody fits, using all the free seats in the section.
+- **Reason:** Otherwise a seat goes on sale while someone who fits is still waiting. R7 also says "fits the free seats in that section", so using only the released seats doesn't match the task.
+- **Rejected:**
+  - One offer per release: the public can take a seat that someone was waiting for.
+  - Repeat with only the released seats: doesn't match R7's wording.
+- **Source:** AI suggested, I accepted.
+
+## 12. What happens after an offer expires? (R7)
+
+- **Question:** An entry gets at most one offer. What happens to the person and the seats when that offer expires?
+- **Decision:** The person rejoins at the back, and the next person who fits gets the seats. The entry's status stays `offered` in the database. The page tells the user that the offer expired.
+- **Reason:** The task lists only three entry statuses.
+- **Rejected:**
+  - Add an `expired` status for entries: not one of the task's three.
+  - Set the same entry back to `waiting`: it could then get a second offer, which R7 forbids.
+- **Follows from this:** `/me` must keep showing the entry after its offer expires. Otherwise the page couldn't tell the user after a reload.
+- **Source:** Mine.
+
+## 13. Order of checks for a hold with a key (R8 with R9)
+
+- **Question:** Which comes first, the idempotency key or the rate limit?
+- **Decision:** Claim the key inside the transaction, then check the rate limit. On a 429, roll back so the key is not saved. Keep the Redis timeout short.
+- **Reason:** Rolling back is what keeps a 429 from being saved. The timeout must be short because the database connection stays open during the Redis call.
+- **Rejected:**
+  - Check the limit first: a repeated request could use up the limit, or get a 429 instead of its saved response.
+  - Claim the key in its own transaction: a crash would leave a claimed key with no response.
+- **Source:** Mine.
+
+## 14. Database library
+
+- **Question:** Which ORM or query builder?
+- **Decision:** TypeORM, with automatic table changes turned off.
+- **Reason:** _Not given yet._
+- **Rejected:** Kysely, which the AI proposed.
+- **Source:** Mine.
+
+## Smaller choices
+
+The AI suggested these defaults and I accepted them.
+
+| Topic | Choice |
+|---|---|
+| Rate limit | 400s and 409s count, but 429s don't, so `Retry-After` stays accurate |
+| Order of hold checks | Saved response, rate limit, valid request, active hold, then seats |
+| Same key, different request | 422, including when one key is used to confirm two different holds |
+| `unavailable` list | Inside the `error` object |
+| Leaving the waitlist | 204 if waiting or already left, 404 if not yours, 409 `ENTRY_NOT_WAITING` if already offered |
+| Cancelling an expired hold | 409 `HOLD_NOT_ACTIVE`, the only code the task lists that fits |
+| `X-User-Id` from curl | Raw Arabic also works and is the same user. A stray `%` is kept as typed |
+| `/health` | Always 200, showing `up` or `down` for each service |
+| Page updates | Polls every second. Simple, and works with two API instances |
+| Countdown | Uses server time, so a wrong computer clock doesn't matter |
+| Arabic page | Uses the digits 0-9, to match the seat ids |
+| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
+| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
+| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
+| Tests | Jest, in a container. Needs no Node install or extra ports, and can call each API instance directly |
+| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
--- git identity
production
```

</details>

<details><summary><code>09:02</code> Bash: Check which Postgres and Redis images are already on this machine</summary>

```
docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^(postgres|redis):' ; docker ps -a --format '{{.Names}}' | grep -c seat-spec-check
```
Result:

```
postgres:16
postgres:16-alpine
redis:7-alpine
0
```

</details>

**AI, 09:02:**

The diff is as intended. The git check printed only one value, so I need to see which setting that is before I commit.

<details><summary><code>09:02</code> Bash: See which git identity settings exist and confirm the decisions file is intact</summary>

```
cd /project
for k in user.name user.email user.useconfigonly init.defaultbranch commit.gpgsign core.hookspath; do printf '%s = [%s]\n' "$k" "$(git config --global --get $k)"; done
echo "--- where settings come from"; git config --list --show-origin | grep -iE 'user\.|include|defaultbranch' 
echo "--- env"; env | grep -E '^GIT_' | sed 's/=.*/=<set>/'
echo "--- gh login"; gh auth status 2>&1 | grep -iE 'logged in|not logged' 
echo "--- file check"; grep -c '' DECISIONS.md; grep -n 'Not given yet' DECISIONS.md; tail -3 DECISIONS.md
```
Result:

```
user.name = []
user.email = []
user.useconfigonly = []
init.defaultbranch = [production]
commit.gpgsign = []
core.hookspath = []
--- where settings come from
file:~/.gitconfig	init.defaultbranch=production
--- env
GIT_EDITOR=<set>
--- gh login
[line about the GitHub login removed]
--- file check
180
1 matches in 1 files:

155:0:** _Not given yet._
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
| Tests | Jest, in a container. Needs no Node install or extra ports, and can call each API instance directly |
| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
```

</details>

<details><summary><code>09:02</code> Bash: Create the repository and commit the decisions file</summary>

```
cd /project
ID=$(gh api user --jq .id) && LOGIN=$(gh api user --jq .login) && echo "id=$ID login=$LOGIN" || exit 1
git init -q
git config --local user.name "$LOGIN"
git config --local user.email "${ID}+${LOGIN}@users.noreply.github.com"
git add DECISIONS.md
git commit -q -F - <<'EOF'
Record design decisions before writing the spec

Lists where the task was unclear or two rules pulled against each other,
what was decided, why, and which options were rejected.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
EOF
git log --stat --format='%h %an <%ae>%n%B' ; echo "--- branch"; git branch --show-current; echo "--- status"; git status --short
```
Result:

```
id=11778006 login=samerlol
5d05fb3 samerlol <11778006+samerlol@users.noreply.github.com>
Record design decisions before writing the spec

Lists where the task was unclear or two rules pulled against each other,
what was decided, why, and which options were rejected.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>


 DECISIONS.md | 180 +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
 1 file changed, 180 insertions(+)
--- branch
production
--- status
?? TASK.md
```

</details>

<details><summary><code>09:02</code> Bash: Start a throwaway Postgres, with no published ports, to test the spec's locking assumptions</summary>

```
docker run -d --rm --name seat-spec-check -e POSTGRES_PASSWORD=x postgres:16-alpine >/dev/null && for i in $(seq 1 40); do docker exec seat-spec-check pg_isready -h 127.0.0.1 -U postgres -q && break; sleep 0.5; done; docker exec seat-spec-check psql -U postgres -Atc 'select version()'
```
Result:

```
PostgreSQL 16.14 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit
```

</details>

<details><summary><code>09:02</code> Bash: Test the spec's clock, deadlock, crash and key-claim assumptions, then remove the temporary database</summary>

```
mkdir -p /scratch/pg && cd /scratch/pg && cat > run.sh <<'EOF'
Q() { docker exec -i seat-spec-check psql -U postgres -At -v ON_ERROR_STOP=0 "$@" 2>&1; }
reset() { Q -q <<'SQL'
SET client_min_messages=error;
DROP TABLE IF EXISTS sections, holds, entries, keys, seats CASCADE;
CREATE TABLE sections(section text primary key, needs_check boolean default false);
INSERT INTO sections VALUES ('A'),('B');
CREATE TABLE entries(id int primary key, usr text, status text default 'waiting');
CREATE TABLE holds(id int primary key, usr text, status text, entry_id int unique references entries);
CREATE UNIQUE INDEX one_active ON holds(usr) WHERE status='active';
CREATE TABLE keys(usr text, key text, resp text, primary key(usr,key));
SQL
}
echo "== 1. now() vs clock_timestamp() after waiting 1s inside a transaction"
Q -q <<'SQL'
BEGIN; SELECT pg_sleep(1); SELECT 'now() behind real time by '||round(extract(epoch from clock_timestamp()-now())::numeric,2)||'s'; COMMIT;
SQL
echo "== 2. does jsonb keep key order?"
Q -c "select '{\"holdId\":1,\"seatIds\":[],\"status\":\"active\",\"expiresAt\":2}'::jsonb"
echo "== 3a. release writes the hold BEFORE taking the section lock, while an offer is made to the same user"
reset; Q -qc "insert into holds values (1,'sara','active',null)"
(Q -q <<'SQL'
BEGIN; UPDATE holds SET status='expired' WHERE id=1; SELECT pg_sleep(1); SELECT 'release: got section '||section FROM sections WHERE section='B' FOR UPDATE; COMMIT;
SQL
) & (Q -q <<'SQL'
BEGIN; SELECT 'offer: got section '||section FROM sections WHERE section='B' FOR UPDATE; SELECT pg_sleep(0.5); INSERT INTO holds VALUES (2,'sara','active',null) ON CONFLICT DO NOTHING; COMMIT;
SQL
) & wait
echo "== 3b. same, but the release takes the section lock first"
reset; Q -qc "insert into holds values (1,'sara','active',null)"
(Q <<'SQL'
BEGIN; SELECT 'release: got section '||section FROM sections WHERE section='B' FOR UPDATE; UPDATE holds SET status='expired' WHERE id=1; SELECT pg_sleep(1); COMMIT;
SQL
) & (sleep 0.3; Q <<'SQL'
BEGIN; SELECT 'offer: got section '||section FROM sections WHERE section='B' FOR UPDATE; INSERT INTO holds VALUES (2,'sara','active',null) ON CONFLICT DO NOTHING; COMMIT;
SQL
) & wait
echo "== 4. two workers, sections A and B, each making SEVERAL offers in one transaction to the same two users"
reset
(Q -q <<'SQL'
BEGIN; INSERT INTO holds VALUES (1,'sara','active',null) ON CONFLICT DO NOTHING; SELECT pg_sleep(0.5); INSERT INTO holds VALUES (2,'ali','active',null) ON CONFLICT DO NOTHING; COMMIT;
SQL
) & (Q -q <<'SQL'
BEGIN; INSERT INTO holds VALUES (3,'ali','active',null) ON CONFLICT DO NOTHING; SELECT pg_sleep(0.5); INSERT INTO holds VALUES (4,'sara','active',null) ON CONFLICT DO NOTHING; COMMIT;
SQL
) & wait
echo "== 5. T3: freeze a worker after its first write, then kill its connection"
reset; Q -qc "insert into entries values (1,'sara')"
(Q -q <<'SQL'
BEGIN; LOCK TABLE entries IN SHARE MODE; SELECT pg_sleep(4); COMMIT;
SQL
) & sleep 0.5
(docker exec -i -e PGAPPNAME=worker-1 seat-spec-check psql -U postgres -At 2>&1 <<'SQL'
BEGIN;
SELECT 'worker: locked entry '||id FROM entries WHERE id=1 FOR UPDATE;
INSERT INTO holds VALUES (1,'sara','active',1) RETURNING 'worker: first write done, hold '||id;
UPDATE entries SET status='offered' WHERE id=1;
COMMIT;
SQL
) & sleep 1.5
Q -c "select 'frozen: '||application_name||' | '||wait_event_type||' | '||query from pg_stat_activity where application_name='worker-1'"
Q -c "select 'terminated: '||pg_terminate_backend(pid) from pg_stat_activity where application_name='worker-1'"
sleep 0.5; Q -c "select 'holds left after the crash: '||count(*) from holds"
wait
echo "== 6. two requests claim the same key; the first commits, then the first rolls back"
for end in COMMIT ROLLBACK; do reset
(Q -q <<SQL
BEGIN; INSERT INTO keys VALUES ('u','k','first'); SELECT pg_sleep(1); $end;
SQL
) & (sleep 0.3; Q <<'SQL'
\timing on
INSERT INTO keys VALUES ('u','k','second') ON CONFLICT DO NOTHING;
SQL
) & wait; Q -c "select 'after first $end, saved = '||resp from keys"; done
echo "== 7. first waiting entry is cancelled while a worker waits for it with LIMIT 1"
reset; Q -qc "insert into entries values (1,'sara'),(2,'ali')"
(Q -q <<'SQL'
BEGIN; UPDATE entries SET status='cancelled' WHERE id=1; SELECT pg_sleep(1); COMMIT;
SQL
) & (sleep 0.3; Q -c "SELECT 'worker picked entry '||id FROM entries WHERE status='waiting' ORDER BY id LIMIT 1 FOR UPDATE") & wait
EOF
bash run.sh; docker stop seat-spec-check >/dev/null && echo "temporary database removed"
```
Result:

```
== 1. now() vs clock_timestamp() after waiting 1s inside a transaction

now() behind real time by 1.01s
== 2. does jsonb keep key order?
{"holdId": 1, "status": "active", "seatIds": [], "expiresAt": 2}
== 3a. release writes the hold BEFORE taking the section lock, while an offer is made to the same user
offer: got section B


ERROR:  deadlock detected
DETAIL:  Process 125 waits for ShareLock on transaction 739; blocked by process 126.
Process 126 waits for ShareLock on transaction 738; blocked by process 125.
HINT:  See server log for query details.
CONTEXT:  while inserting index tuple (0,1) in relation "holds"
release: got section B
== 3b. same, but the release takes the section lock first
BEGIN
release: got section B
UPDATE 1
BEGIN

COMMIT
offer: got section B
INSERT 0 1
COMMIT
== 4. two workers, sections A and B, each making SEVERAL offers in one transaction to the same two users


ERROR:  deadlock detected
DETAIL:  Process 175 waits for ShareLock on transaction 758; blocked by process 176.
Process 176 waits for ShareLock on transaction 757; blocked by process 175.
HINT:  See server log for query details.
CONTEXT:  while inserting index tuple (0,2) in relation "holds"
== 5. T3: freeze a worker after its first write, then kill its connection
BEGIN
worker: locked entry 1
worker: first write done, hold 1
INSERT 0 1
frozen: worker-1 | Lock | UPDATE entries SET status='offered' WHERE id=1;
terminated: true
FATAL:  terminating connection due to administrator command
LINE 1: UPDATE entries SET status='offered' WHERE id=1;
               ^
server closed the connection unexpectedly
	This probably means the server terminated abnormally
	before or while processing the request.
connection to server was lost
holds left after the crash: 0

== 6. two requests claim the same key; the first commits, then the first rolls back
Timing is on.

INSERT 0 0
Time: 701.015 ms
after first COMMIT, saved = first
Timing is on.

INSERT 0 1
Time: 702.967 ms
after first ROLLBACK, saved = second
== 7. first waiting entry is cancelled while a worker waits for it with LIMIT 1

worker picked entry 2
temporary database removed
Shell cwd was reset to /project
```

</details>

**AI, 09:03:**

Every assumption is now tested, and two of my first ideas would have deadlocked (tests 3a and 4). The spec uses the safe versions. Writing it now.

<details><summary><code>09:04</code> Write: /project/SPEC.md</summary>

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
- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.

## 3. Transactions

**Lock order, the same everywhere:**

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold

Each transaction takes all its row locks before its first write (claiming the key is the one exception, and it comes before everything else). Isolation is READ COMMITTED. The clock is `clock_timestamp()`, read after the last lock, because `now()` stays frozen at the start of the transaction.

### Release (shared by cancel and expire)

Input: a hold whose sections, row and seats are already locked.

1. Set the hold to `cancelled` or `expired`, and its `hold_seats` to `live = false`.
2. For each section: if anyone is waiting, set the seats to `releasing` and `needs_check = true`. Otherwise set them to `free`.

### Expire a hold (worker, or the API before a new hold)

1. Lock the hold's sections, the hold, then its seats. The seats of a hold never change, so they can be read before locking.
2. Stop if the hold isn't `active` or `expires_at` is still ahead. This makes a repeated or early job harmless.
3. Release as `expired`. Commit, then queue a waitlist check for each section with `needs_check`.

### Create a hold

0. If the user has an overdue hold, expire it first, in its own transaction.
1. If there is a key, claim it: `INSERT ... ON CONFLICT DO NOTHING`. An identical request that arrives now waits here.
   - Already saved, same request: return the saved response. Nothing else happens.
   - Already saved, different request: check the rate limit, then answer 422.
   - Older than 24 hours: take it over as new.
2. Check the rate limit in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and continue (D9).
3. Invalid body: 400. The user has an active hold: 409 `ACTIVE_HOLD_EXISTS`.
4. Lock the seats. Any seat that isn't `free`: 409 `SEAT_UNAVAILABLE`.
5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means another request won: 409 `ACTIVE_HOLD_EXISTS`.
6. Insert `hold_seats` and set the seats to `held`.
7. Save the response under the key. Commit. 400s and 409s are committed too, so they can be replayed.
8. Queue the expiry job. The response doesn't wait for it.

### Confirm

1. Claim the key, as above. There is no rate limit.
2. Lock the hold. Missing or someone else's: 404. `confirmed` or `cancelled`: `HOLD_NOT_ACTIVE`. `expired`: `HOLD_EXPIRED`.
3. Lock the seats, then read the clock. Overdue: `HOLD_EXPIRED`.
4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.

### Cancel

1. Lock the sections, the hold, then the seats. Missing or someone else's: 404. Not active, or overdue: `HOLD_NOT_ACTIVE`.
2. Release as `cancelled`. Commit, then queue the waitlist checks.

### Join and leave the waitlist

- **Join:** lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock means that a release either sees this entry or happened before it.
- **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.

### Check the waitlist (worker)

Each round is one transaction and makes **at most one offer**. Two workers that each made several offers in one transaction could block each other (I reproduced that deadlock).

0. Expire any overdue holds of users waiting in this section, each in its own transaction. Otherwise a person could be skipped because of a hold that is already over.
1. Lock the section. If `needs_check` is false, stop.
2. Lock the section's `free` and `releasing` seats.
3. Go through the waiting entries by `seq`, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry.
4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.

Choosing seats: the first run of neighbouring numbers in one row, otherwise the first free seats in the section.

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep** every second, which finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs.

| The crash happens | What Postgres holds | Who finishes the work |
|---|---|---|
| During any transaction | Nothing changed, it rolls back | The sweep |
| After the commit, before the job is queued | An active hold with its `expires_at`, or `needs_check = true` | The sweep |
| Between two offers | `needs_check` is still true | The sweep, from the next entry |
| After the commit, before BullMQ marks the job done | The finished result | BullMQ runs it again, and it stops at the status check |
| Redis is down or loses its data | Everything | The sweep, up to about a second later |

"Exactly once" comes from the status check under a lock, not from the queue. A frozen worker is covered by `idle_in_transaction_session_timeout` (10 s): Postgres closes its connection and releases its locks.

## 5. How the tests create real races

Sending requests together doesn't prove that they overlapped. So the tests use a **gate**: the test holds a lock that the requests need, waits until `pg_stat_activity` shows them blocked on it, then lets go. No sleeps. Each service sets its `application_name`, so the test can see who is waiting.

Each test creates its own event and users, calls `api-1` and `api-2` directly, and uses the real workers. Test files run one at a time. Every test ends with the same consistency check on the whole event.

| Test | How the race is forced | What must be true | Break it by |
|---|---|---|---|
| **T1** | Gate on the seat row. 100 requests to each API. Release when both APIs have requests waiting | One 201, 199 `SEAT_UNAVAILABLE`, one live `hold_seats` row | Not locking the seats |
| **T2** | Gate on the hold row, which also sets `expires_at` a moment ahead. Send the confirm and queue the real expiry job. When both are blocked, let go before, around or after `expires_at`. 50 runs, alternating which is sent first | A booking with booked seats, or an expired hold with released seats. Both outcomes occur in the 50 runs | Not locking the hold in confirm |
| **T3** | Sold-out section, 2 seats released, 3 people waiting for 1 each. A table lock on `waitlist_entries` freezes the real worker just after its first write, the offer's hold. The test kills its database connection. The other worker takes over and is killed too. Then let go | First two people have one offer each, for different seats. The third is waiting. `needs_check` is false | Committing after the first write |
| **T4** | 8 requests to one API and 7 to the other, all at once. Each API alone is under 10, so a limit kept in memory would let all 15 through | One 201, nine `ACTIVE_HOLD_EXISTS`, five 429 with a valid `Retry-After` | Counting in memory, then reading and adding in two steps |
| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |

The consistency check: no seat has two live holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking.
````
Result:

```
File created successfully at: /project/SPEC.md (file state is current in your context — no need to Read it back)
```

</details>

**AI, 09:05:**

The draft is written. Now I'm reviewing it as a skeptic, looking for places where the spec breaks its own rules. Two spots look wrong to me, so I'm testing them in a temporary database.

<details><summary><code>09:05</code> Bash: Test two suspected mistakes in the draft spec, then remove the temporary database</summary>

```
cd /scratch/pg && docker run -d --rm --name seat-spec-check -e POSTGRES_PASSWORD=x postgres:16-alpine >/dev/null && for i in $(seq 1 60); do docker exec seat-spec-check pg_isready -h 127.0.0.1 -U postgres -q && break; sleep 0.5; done
cat > review.sh <<'EOF'
Q() { docker exec -i seat-spec-check psql -U postgres -At "$@" 2>&1; }
Q -q <<'SQL'
CREATE TABLE seats(id text primary key, status text);
CREATE TABLE holds(id int primary key, usr text, status text);
CREATE UNIQUE INDEX one_active ON holds(usr) WHERE status='active';
CREATE TABLE keys(usr text, key text, owner text, created_at timestamptz, primary key(usr,key));
SQL
first() { Q -q <<'SQL'
BEGIN; SELECT 1 FROM seats WHERE id='B-4-7' FOR UPDATE; INSERT INTO holds VALUES (1,'omar','active'); UPDATE seats SET status='held'; SELECT pg_sleep(1); COMMIT;
SQL
}
for order in draft fixed; do
Q -qc "truncate holds, seats; insert into seats values ('B-4-7','free')"
first >/dev/null & sleep 0.3
if [ $order = draft ]; then a="SELECT 'check active hold: '||count(*) FROM holds WHERE usr='omar' AND status='active';"; b="SELECT 'lock seat: '||status FROM seats WHERE id='B-4-7' FOR UPDATE;"
else a="SELECT 'lock seat: '||status FROM seats WHERE id='B-4-7' FOR UPDATE;"; b="SELECT 'check active hold: '||count(*) FROM holds WHERE usr='omar' AND status='active';"; fi
echo "== A ($order order): Omar's second request for the same seat, sent while the first is running"
Q -q <<SQL
BEGIN; $a $b COMMIT;
SQL
wait; done
for v in draft fixed; do
Q -qc "truncate keys; insert into keys values ('u','k','old', now()-interval '25 hours')"
echo "== B ($v): two requests reuse a key that is 25 hours old, at the same moment"
one() { if [ $v = draft ]; then Q -q <<SQL
BEGIN; INSERT INTO keys VALUES ('u','k','$1',now()) ON CONFLICT DO NOTHING; SELECT '$1 sees an old key: '||(created_at < now()-interval '24 hours') FROM keys; SELECT pg_sleep(0.5); UPDATE keys SET owner='$1', created_at=clock_timestamp() RETURNING '$1 took the key over'; COMMIT;
SQL
else Q -q <<SQL
BEGIN; INSERT INTO keys VALUES ('u','k','$1',clock_timestamp()) ON CONFLICT (usr,key) DO UPDATE SET owner='$1', created_at=clock_timestamp() WHERE keys.created_at <= clock_timestamp()-interval '24 hours' RETURNING '$1 took the key over'; SELECT pg_sleep(0.5); COMMIT;
SQL
fi; }
one r1 & one r2 & wait; done
EOF
bash review.sh | grep -v '^$'; docker stop seat-spec-check >/dev/null && echo "temporary database removed"
```
Result:

```
== A (draft order): Omar's second request for the same seat, sent while the first is running
check active hold: 0
lock seat: held
== A (fixed order): Omar's second request for the same seat, sent while the first is running
lock seat: held
check active hold: 1
== B (draft): two requests reuse a key that is 25 hours old, at the same moment
r1 sees an old key: true
r2 sees an old key: true
r1 took the key over
r2 took the key over
== B (fixed): two requests reuse a key that is 25 hours old, at the same moment
r2 took the key over
temporary database removed
Shell cwd was reset to /project
```

</details>

**AI, 09:05:**

Both are real mistakes in my draft. I'm fixing them, along with the smaller gaps the review turned up, and logging them in `AI_MISTAKES.md` as you asked.

<details><summary><code>09:05</code> Bash: Apply the review fixes to the spec, log the mistakes and re-read the changed sections</summary>

```
cp SPEC.md /scratch/SPEC.draft.md && python3 - <<'EOF'
p='SPEC.md'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1,(s.count(old),old)
    s=s.replace(old,new)

rep("""1. If there is a key, claim it: `INSERT ... ON CONFLICT DO NOTHING`. An identical request that arrives now waits here.
   - Already saved, same request: return the saved response. Nothing else happens.
   - Already saved, different request: check the rate limit, then answer 422.
   - Older than 24 hours: take it over as new.
""","""1. If there is a key, claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
   - Same request: return the saved response. Nothing else happens.
   - Different request: check the rate limit, then answer 422.
""")
rep("""3. Invalid body: 400. The user has an active hold: 409 `ACTIVE_HOLD_EXISTS`.
4. Lock the seats. Any seat that isn't `free`: 409 `SEAT_UNAVAILABLE`.
5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means another request won: 409 `ACTIVE_HOLD_EXISTS`.
""","""3. Invalid body: 400.
4. Lock the seats. A seat id that doesn't exist: 400. Then check, in this order: the user has an active hold: 409 `ACTIVE_HOLD_EXISTS`. Any seat isn't `free`: 409 `SEAT_UNAVAILABLE`.
5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means the same user won with other seats at the same moment: 409 `ACTIVE_HOLD_EXISTS`. `created_at` and `expires_at` come from one reading of the clock, exactly 10 minutes apart.
""")
rep("Two workers that each made several offers in one transaction could block each other (I reproduced that deadlock).",
    "Two workers that each make several offers in one transaction can block each other. That deadlock was reproduced in a test database.")
rep("""## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep** every second, which finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs.
""","""### Reading

- **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next.
""")
rep("""| Redis is down or loses its data | Everything | The sweep, up to about a second later |
""","""| Redis is down or loses its data | Everything | The sweep, up to about a second later |
| No crash, but a job runs slightly early | An active hold | The job stops, and the sweep finishes it |
""")
rep("A booking with booked seats, or an expired hold with released seats. Both outcomes occur in the 50 runs |",
    "Either a 200, a booking and booked seats, or a 409, an expired hold and released seats. If the gate opened after `expires_at`, the confirm must lose. Both outcomes occur in the 50 runs |")
rep("The other worker takes over and is killed too. Then let go |",
    "Whichever worker takes over is killed too. Then let go |")
rep("| **T4** | 8 requests to one API and 7 to the other, all at once.",
    "| **T4** | 15 different seats. 8 requests to one API and 7 to the other, all at once.")
rep("| Counting in memory, then reading and adding in two steps |","| Counting in memory. A limit that reads and adds in two steps may only fail sometimes |")
rep("The consistency check: no seat has two live holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking.",
    """The consistency check: no seat belongs to two active or confirmed holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking. It reads the hold statuses and not `live`, so it can also catch a mistake in `live`.

## 6. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **Old idempotency keys** are never deleted, only reused.""")
s=s.rstrip('\n')+'\n'
open(p,'w',encoding='utf-8').write(s)
EOF
cat > AI_MISTAKES.md <<'EOF'
# AI mistakes

Real mistakes the AI made on this project, how each was found, and the fix.

## 1. Checking for an active hold before locking the seats

- **What was wrong:** The first draft of SPEC.md looked for the user's active hold, then locked the seats. If a user sent two requests for the same seat at once, the second one saw no active hold, waited for the seat, and then answered `SEAT_UNAVAILABLE` because of the user's own hold. The correct answer is `ACTIVE_HOLD_EXISTS`. The draft also broke its own rule, "lock first, then check".
- **How it was found:** The AI's own review of the draft, then confirmed with two sessions in a temporary Postgres.
- **Fix:** Lock the seats first, then check for the active hold.

## 2. Two requests could both reuse an old idempotency key

- **What was wrong:** The first draft of SPEC.md read a key, saw that it was more than 24 hours old, then took it over in a second step. Two requests at the same moment could both take it over, and both would run.
- **How it was found:** The AI's own review of the draft, then confirmed with two sessions in a temporary Postgres.
- **Fix:** Claim or take over the key in one statement. The second request then waits and finds the key already taken.

## 3. T2 would have accepted a confirm after the expiry time

- **What was wrong:** The first draft of T2 only checked that the final state was consistent. A confirm that succeeded after `expires_at` leaves a consistent booking, so the test would have passed while R5 was broken.
- **How it was found:** The AI's own review of the draft, by asking what T2 would do with its lock removed. This was reasoned through, not run.
- **Fix:** T2 must also check that the confirm loses whenever the gate opened after `expires_at`.
EOF
wc -l -w SPEC.md AI_MISTAKES.md; echo "--- diff size"; diff -u /scratch/SPEC.draft.md SPEC.md | grep -cE '^[+-][^+-]'; sed -n '75,175p' SPEC.md; git status --short
```
Result:

```
  176  2222 SPEC.md
   21   321 AI_MISTAKES.md
  197  2543 total
--- diff size
28

Input: a hold whose sections, row and seats are already locked.

1. Set the hold to `cancelled` or `expired`, and its `hold_seats` to `live = false`.
2. For each section: if anyone is waiting, set the seats to `releasing` and `needs_check = true`. Otherwise set them to `free`.

### Expire a hold (worker, or the API before a new hold)

1. Lock the hold's sections, the hold, then its seats. The seats of a hold never change, so they can be read before locking.
2. Stop if the hold isn't `active` or `expires_at` is still ahead. This makes a repeated or early job harmless.
3. Release as `expired`. Commit, then queue a waitlist check for each section with `needs_check`.

### Create a hold

0. If the user has an overdue hold, expire it first, in its own transaction.
1. If there is a key, claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
   - Same request: return the saved response. Nothing else happens.
   - Different request: check the rate limit, then answer 422.
2. Check the rate limit in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and continue (D9).
3. Invalid body: 400.
4. Lock the seats. A seat id that doesn't exist: 400. Then check, in this order: the user has an active hold: 409 `ACTIVE_HOLD_EXISTS`. Any seat isn't `free`: 409 `SEAT_UNAVAILABLE`.
5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means the same user won with other seats at the same moment: 409 `ACTIVE_HOLD_EXISTS`. `created_at` and `expires_at` come from one reading of the clock, exactly 10 minutes apart.
6. Insert `hold_seats` and set the seats to `held`.
7. Save the response under the key. Commit. 400s and 409s are committed too, so they can be replayed.
8. Queue the expiry job. The response doesn't wait for it.

### Confirm

1. Claim the key, as above. There is no rate limit.
2. Lock the hold. Missing or someone else's: 404. `confirmed` or `cancelled`: `HOLD_NOT_ACTIVE`. `expired`: `HOLD_EXPIRED`.
3. Lock the seats, then read the clock. Overdue: `HOLD_EXPIRED`.
4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.

### Cancel

1. Lock the sections, the hold, then the seats. Missing or someone else's: 404. Not active, or overdue: `HOLD_NOT_ACTIVE`.
2. Release as `cancelled`. Commit, then queue the waitlist checks.

### Join and leave the waitlist

- **Join:** lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock means that a release either sees this entry or happened before it.
- **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.

### Check the waitlist (worker)

Each round is one transaction and makes **at most one offer**. Two workers that each make several offers in one transaction can block each other. That deadlock was reproduced in a test database.

0. Expire any overdue holds of users waiting in this section, each in its own transaction. Otherwise a person could be skipped because of a hold that is already over.
1. Lock the section. If `needs_check` is false, stop.
2. Lock the section's `free` and `releasing` seats.
3. Go through the waiting entries by `seq`, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry.
4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.

Choosing seats: the first run of neighbouring numbers in one row, otherwise the first free seats in the section.

### Reading

- **Seat map:** a held seat is `mine` only if the hold is the user's and not overdue. The user's own bookings show as `booked`.
- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that section again, so the page can say it expired. It also returns `serverTime` for the countdown.
- **Extra error codes:** `EVENT_NOT_FOUND`, `ENTRY_NOT_FOUND` and `ENTRY_NOT_WAITING`.

## 4. How background work survives a crash

Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next.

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
| **T4** | 15 different seats. 8 requests to one API and 7 to the other, all at once. Each API alone is under 10, so a limit kept in memory would let all 15 through | One 201, nine `ACTIVE_HOLD_EXISTS`, five 429 with a valid `Retry-After` | Counting in memory. A limit that reads and adds in two steps may only fail sometimes |
| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |

The consistency check: no seat belongs to two active or confirmed holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking. It reads the hold statuses and not `live`, so it can also catch a mistake in `live`.

## 6. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
?? AI_MISTAKES.md
?? SPEC.md
?? TASK.md
```

</details>

**AI, 09:06:**

`DECISIONS.md` is updated and committed (`5d05fb3`). `SPEC.md` is written and reviewed, but not committed until you approve it. There's no project code yet; I only ran throwaway SQL in a temporary Postgres, now deleted.

**I proposed Kysely, not TypeORM.** You named TypeORM, so I recorded it as your choice and built the spec on it.

##### Changes to DECISIONS.md

| Decision | Change |
|---|---|
| 5, 6, 10 | Added your reasons |
| 11 | New: keep making offers until nobody fits (I suggested it, you accepted) |
| 12 | New: expired offers (yours). I read "rejoins at the back" as the person joining again themselves, not automatically |
| 13 | New: claim the key, then check the rate limit (yours) |
| 14 | New: TypeORM (yours), reason still missing |
| Smaller choices | The defaults you didn't change; I took that as approval |

Run `git show 5d05fb3` to see the full text.

##### What the review found

**Mistakes in my first draft, now fixed and logged in `AI_MISTAKES.md`:**
1. **Wrong error:** I checked for an active hold before locking the seats. A user's second request for the same seat could get `SEAT_UNAVAILABLE` because of their own hold. I confirmed this in Postgres.
2. **Old keys:** two requests reusing a key more than 24 hours old could both run. I confirmed this too.
3. **Weak T2:** it would have passed even if a confirm succeeded after the expiry time. I found this by reasoning, not by running it.

**Weak points that remain:**
- **T1:** only as many requests as there are database connections can compete for the seat at once. The rest queue inside the API.
- **T3:** it kills the worker's database connection, not the worker process.
- **Popular seats:** one very popular seat can use up an API's database connections and slow everyone else down.
- **Slow Redis:** a call over 250 ms isn't counted, so more than 10 requests could get through.

`★ Insight ─────────────────────────────────────`
- Mistakes 1 and 2 are the same bug: reading something, then acting on it after it may have changed. Look for that pattern first when you change a rule live.
- Each worker transaction makes at most one offer. When I tried several per transaction, two workers deadlocked.
`─────────────────────────────────────────────────`

##### Before you publish
- **Commit identity:** this machine had no git name or email, so commits here use your GitHub login and its private noreply address.
- **Branch:** the main branch is `production`, your git default.
- **Task file:** I left it uncommitted because it's the company's document.

##### What I need from you
1. **Why TypeORM?** One line is enough.
2. **Is T3 acceptable as designed?** I recommend keeping it, because killing the process would mean giving the test container control of Docker. In Phase 4 I'd also kill a real worker container by hand and show you the result.
3. **How long should an expired offer stay visible?** I chose until the user joins that section again, so the message survives a page reload. The downside is that it never goes away if they don't rejoin.

Do you approve `SPEC.md`, so I can commit it with `AI_MISTAKES.md` and start Phase 1, or what should change?

## User, 09:17

> Approve SPEC.md, commit it and start Phase 1. Why TypeORM? No Specific reason.

**AI, 09:18:**

Committing the approved spec first, with your TypeORM answer recorded as you gave it. Then I'll start the Phase 1 branch and look up current package versions, so I don't rely on memory.

<details><summary><code>09:18</code> Bash: Commit the spec, create the Phase 1 branch, check ports and look up current package versions</summary>

```
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p,encoding='utf-8').read()
old="- **Reason:** _Not given yet._"; assert s.count(old)==1
open(p,'w',encoding='utf-8').write(s.replace(old,"- **Reason:** No specific reason."))
EOF
git add DECISIONS.md SPEC.md AI_MISTAKES.md && git commit -q -F - <<'EOF'
Add the spec and the first AI mistakes

The spec covers states, tables and constraints, the lock order of every
transaction, crash recovery, and how T1 to T5 force real races.
AI_MISTAKES.md lists three errors found while reviewing the first draft.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
EOF
git switch -q -c phase-1-setup && git log --oneline --all && git status --short
echo "--- ports"; for p in 8080 3000 3100; do (ss -ltnH "sport = :$p" | grep -q .) && echo "$p in use" || echo "$p free"; done
echo "--- npm versions"; for p in @nestjs/core @nestjs/common @nestjs/platform-express typeorm pg ioredis bullmq typescript jest ts-jest @types/jest @types/node @types/pg reflect-metadata rxjs next react react-dom @types/react; do printf '%-26s %s\n' $p "$(npm view $p version 2>/dev/null)"; done
echo "--- bullmq wants ioredis"; npm view bullmq dependencies.ioredis
echo "--- peers"; npm view typeorm peerDependencies --json; npm view ts-jest peerDependencies --json; npm view @nestjs/core peerDependencies --json
```
Result:

```
ac38c35 Add the spec and the first AI mistakes
5d05fb3 Record design decisions before writing the spec
?? TASK.md
--- ports
8080 free
3000 in use
3100 free
--- npm versions
@nestjs/core               12.7.6
@nestjs/common             12.7.6
@nestjs/platform-express   12.7.6
typeorm                    1.1.4
pg                         8.23.1
ioredis                    6.2.0
bullmq                     6.9.2
typescript                 7.1.2
jest                       30.5.2
ts-jest                    29.4.15
@types/jest                30.0.0
@types/node                26.6.12
@types/pg                  8.23.1
reflect-metadata           0.2.2
rxjs                       7.8.2
next                       16.5.3
react                      19.3.1
react-dom                  19.3.1
@types/react               19.3.4
--- bullmq wants ioredis
--- peers
[
  {
    "pg": "^8.5.1",
    "mssql": "^12.0.0",
    "redis": "^5.0.0 || ^6.0.0",
    "mysql2": "^3.15.3",
    "sql.js": "^1.4.0",
    "ioredis": "^5.0.4 || ^6.0.0",
    "mongodb": "^7.0.0",
    "ts-node": "^10.9.2",
    "oracledb": "^6.3.0 || ^7.0.0 || ^26.0.0",
    "pg-native": "^3.0.0",
    "better-sqlite3": "^12.0.0 || ^13.0.0",
    "pg-query-stream": "^4.0.0",
    "@sap/hana-client": "^2.14.22",
    "@google-cloud/spanner": "^8.0.0 || ^9.0.0",
    "typeorm-aurora-data-api-driver": "^3.0.0"
  }
]
[
  {
    "jest": "^29.0.0 || ^30.0.0",
    "jest-util": "^29.0.0 || ^30.0.0",
    "babel-jest": "^29.0.0 || ^30.0.0",
    "typescript": ">=4.3 <7",
    "@babel/core": ">=7.0.0-beta.0 <9",
    "@jest/types": "^29.0.0 || ^30.0.0",
    "@jest/transform": "^29.0.0 || ^30.0.0"
  }
]
[
  {
    "rxjs": "^7.1.0",
    "@nestjs/common": "^12.0.0",
    "reflect-metadata": "^0.1.12 || ^0.2.0",
    "@nestjs/websockets": "^12.0.0",
    "@nestjs/microservices": "^12.0.0",
    "@nestjs/platform-express": "^12.0.0"
  }
]
```

</details>

<details><summary><code>09:18</code> Skill: superpowers:test-driven-development</summary>

```
superpowers:test-driven-development: 
```

</details>

<details><summary><code>09:18</code> Bash: Download the base images and print their versions</summary>

```
for i in node:24-alpine nginx:1.29-alpine postgres:16-alpine redis:7-alpine; do docker pull -q $i >/dev/null 2>&1 && echo "$i ok" || echo "$i FAILED"; done; docker run --rm node:24-alpine node --version; docker run --rm nginx:1.29-alpine nginx -v
```
Result:

```
node:24-alpine ok
nginx:1.29-alpine ok
postgres:16-alpine ok
redis:7-alpine ok
v24.24.0
/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration
/docker-entrypoint.sh: Looking for shell scripts in /docker-entrypoint.d/
/docker-entrypoint.sh: Launching /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh
10-listen-on-ipv6-by-default.sh: info: Getting the checksum of /etc/nginx/conf.d/default.conf
10-listen-on-ipv6-by-default.sh: info: Enabled listen on IPv6 in /etc/nginx/conf.d/default.conf
/docker-entrypoint.sh: Sourcing /docker-entrypoint.d/15-local-resolvers.envsh
/docker-entrypoint.sh: Launching /docker-entrypoint.d/20-envsubst-on-templates.sh
/docker-entrypoint.sh: Launching /docker-entrypoint.d/30-tune-worker-processes.sh
/docker-entrypoint.sh: Configuration complete; ready for start up
nginx version: nginx/1.29.8
```

</details>

**AI, 09:19:**

Package versions matter here. `ts-jest` doesn't support TypeScript 7, and I need to know whether NestJS 12 ships as ES modules, since Jest struggles with those. Checking both before choosing.

<details><summary><code>09:19</code> Bash: Check module formats, engine requirements and compatible TypeScript versions</summary>

```
for p in @nestjs/core @nestjs/common @nestjs/platform-express typeorm pg ioredis bullmq next; do (printf '%-26s type=%s engines=%s\n' $p "$(npm view $p type 2>/dev/null)" "$(npm view $p engines.node 2>/dev/null)") & done; wait
echo "--- bullmq redis client"; npm view bullmq dependencies peerDependencies --json
echo "--- newest TypeScript before 7"; npm view 'typescript@<7' version --json | tail -3
echo "--- typeorm deps"; npm view typeorm dependencies --json
```
Result:

```
ioredis                    type= engines=>=20.0.0
bullmq                     type= engines=>=14.18.0
typeorm                    type= engines=^20.19.0 || ^22.13.0 || >=24.11.0
@nestjs/platform-express   type=module engines=
@nestjs/core               type=module engines=>= 20
pg                         type= engines=>= 16.0.0
next                       type= engines=>=20.9.0
@nestjs/common             type=module engines=
--- bullmq redis client
[
  {
    "dependencies": {
      "tslib": "2.9.1",
      "semver": "7.8.6",
      "msgpackr": "2.1.4",
      "cron-parser": "5.10.7",
      "node-abort-controller": "3.1.1"
    },
    "peerDependencies": {
      "pg": ">=8.0.0",
      "redis": ">=5.0.0",
      "ioredis": ">=5.0.0",
      "bullmq-otel": ">=2.0.0"
    }
  }
]
--- newest TypeScript before 7
  "6.0.2",
  "6.0.3"
]
--- typeorm deps
[
  {
    "ansis": "^4.5.0",
    "dayjs": "^1.11.23",
    "debug": "^4.4.3",
    "tslib": "^2.9.1",
    "yargs": "^18.2.0",
    "dedent": "^1.7.2",
    "tinyglobby": "^0.2.17",
    "sql-highlight": "^6.1.0",
    "reflect-metadata": "^0.2.2",
    "@sqltools/formatter": "^1.2.5"
  }
]
```

</details>

<details><summary><code>09:19</code> Bash: Install the packages in a scratch folder and test that they load together</summary>

```
cd /scratch && mkdir -p probe && cd probe && npm init -y >/dev/null && npm i --silent --no-audit --no-fund @nestjs/core@12 @nestjs/common@12 @nestjs/platform-express@12 reflect-metadata rxjs typeorm@1 pg ioredis bullmq typescript@6 2>&1 | tail -5
node -e "
for (const p of ['@nestjs/core','typeorm','pg','ioredis','bullmq']) { try { const m=require(p); console.log(p,'require ok', Object.keys(m).length,'exports') } catch(e) { console.log(p,'require FAILED',e.code||e.message) } }
const pk=require('./node_modules/@nestjs/core/package.json'); console.log('nest type:',pk.type,'exports:',JSON.stringify(pk.exports)?.slice(0,200))"
npm ls ioredis typescript 2>/dev/null | head -12
```
Result:

```
@nestjs/core require ok 31 exports
typeorm require ok 170 exports
pg require ok 13 exports
ioredis require ok 16 exports
bullmq require ok 115 exports
nest type: module exports: {".":"./index.js","./package.json":"./package.json","./internal":"./internal.js","./*.js":"./*.js","./*":"./*.js"}
probe@1.0.0 /scratch/probe
├─┬ bullmq@6.9.2
│ └── ioredis@6.2.0 deduped
├── ioredis@6.2.0
├─┬ typeorm@1.1.4
│ └── ioredis@6.2.0 deduped
└── typescript@6.0.3
Shell cwd was reset to /project
```

</details>

<details><summary><code>09:20</code> Bash: Create the skeleton files and install pinned server packages</summary>

```
mkdir -p server/src server/test/support
cat > .gitignore <<'EOF'
node_modules/
dist/
.next/
*.tsbuildinfo
next-env.d.ts
.env
EOF
cat > package.json <<'EOF'
{
  "name": "seat-booking",
  "private": true,
  "description": "Shortcuts only. Everything runs in Docker, so there is nothing to install here.",
  "scripts": {
    "test": "docker compose run --rm --build test"
  }
}
EOF
cat > docker-compose.yml <<'EOF'
name: seat-booking

x-server: &server
  build:
    context: ./server
    target: runtime
  image: seat-booking-server
  init: true
  restart: on-failure

x-server-env: &server-env
  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
  REDIS_URL: redis://redis:6379

services:
  # Postgres and Redis publish no ports, so they can't clash with others on this computer.
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: seats
      POSTGRES_PASSWORD: seats
      POSTGRES_DB: seats
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      # Over TCP on purpose: during its first start, Postgres runs a temporary
      # server on the local socket only, and would look ready too early.
      test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "seats"]
      interval: 1s
      timeout: 3s
      retries: 60

  redis:
    image: redis:7-alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 1s
      timeout: 3s
      retries: 60

  # Not started by "docker compose up". Run it with "npm test".
  test:
    build:
      context: ./server
      target: test
    image: seat-booking-test
    profiles: ["test"]
    init: true
    environment:
      <<: *server-env
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }

volumes:
  postgres-data:
EOF
cat > server/package.json <<'EOF'
{
  "name": "seat-booking-server",
  "private": true,
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "typecheck": "tsc --noEmit",
    "test": "jest --runInBand"
  }
}
EOF
cat > server/tsconfig.json <<'EOF'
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
  "include": ["src", "test"]
}
EOF
cat > server/tsconfig.build.json <<'EOF'
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src", "types": ["node"] },
  "include": ["src"]
}
EOF
cat > server/jest.config.js <<'EOF'
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
};
EOF
cat > server/.dockerignore <<'EOF'
node_modules
dist
EOF
cat > server/Dockerfile <<'EOF'
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json jest.config.js ./
COPY src ./src
RUN npm run build

# Has the test files and the dev tools. Used by "npm test".
FROM build AS test
COPY test ./test
CMD ["npm", "test"]

# What the API, the workers and the migrations run.
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/api.js"]
EOF
cd server && npm i --silent --no-audit --no-fund --save-exact @nestjs/core@12.7.6 @nestjs/common@12.7.6 @nestjs/platform-express@12.7.6 reflect-metadata@0.2.2 rxjs@7.8.2 typeorm@1.1.4 pg@8.23.1 ioredis@6.2.0 \
 && npm i --silent --no-audit --no-fund --save-exact -D typescript@6.0.3 jest@30.5.2 ts-jest@29.4.15 @types/jest@30.0.0 @types/node@24 @types/pg@8.23.1 @types/express@5
node -e "const p=require('./package.json');console.log(p.dependencies,p.devDependencies)"
grep -nE "applicationName|poolSize|connectTimeoutMS|extra\?" node_modules/typeorm/driver/postgres/PostgresDataSourceOptions.d.ts node_modules/typeorm/data-source/BaseDataSourceOptions.d.ts
```
Result:

```
{
  '@nestjs/common': '12.7.6',
  '@nestjs/core': '12.7.6',
  '@nestjs/platform-express': '12.7.6',
  ioredis: '6.2.0',
  pg: '8.23.1',
  'reflect-metadata': '0.2.2',
  rxjs: '7.8.2',
  typeorm: '1.1.4'
} {
  '@types/express': '5.0.6',
  '@types/jest': '30.0.0',
  '@types/node': '24.19.5',
  '@types/pg': '8.23.1',
  jest: '30.5.2',
  'ts-jest': '29.4.15',
  typescript: '6.0.3'
}
node_modules/typeorm/driver/postgres/PostgresDataSourceOptions.d.ts:53:    readonly connectTimeoutMS?: number;
node_modules/typeorm/data-source/BaseDataSourceOptions.d.ts:76:    readonly poolSize?: number;
node_modules/typeorm/data-source/BaseDataSourceOptions.d.ts:115:    readonly extra?: any;
```

</details>

**AI, 09:21:**

The packages are in. Next come the first failing tests: the constraints from the spec, and the seed.

<details><summary><code>09:21</code> Bash: Write the schema and seed tests, commit the skeleton, and watch the tests fail</summary>

```
cd /project/server
cat > src/database.ts <<'EOF'
import type { DataSourceOptions } from 'typeorm';

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(applicationName: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: process.env.DATABASE_URL,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
    },
  };
}
EOF
cat > test/support/db.ts <<'EOF'
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

export function connect(): Pool {
  return new Pool({ connectionString: process.env.DATABASE_URL, application_name: 'test' });
}

/** Unique on every run, so tests never depend on what an earlier run left behind. */
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}
EOF
cat > test/schema.test.ts <<'EOF'
import type { Pool } from 'pg';
import { connect, uniqueId } from './support/db';

// The code should never reach these limits. They are the safety net for when it has a bug.
describe('database constraints', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  beforeEach(async () => {
    eventId = uniqueId('schema');
    await db.query(`INSERT INTO events (id, name, starts_at, timezone) VALUES ($1, 'Test', now(), 'UTC')`, [eventId]);
    await db.query(`INSERT INTO sections (event_id, section) VALUES ($1, 'A')`, [eventId]);
    await db.query(
      `INSERT INTO seats (event_id, id, section, row, number) VALUES ($1, 'A-1-1', 'A', 1, 1), ($1, 'A-1-2', 'A', 1, 2)`,
      [eventId],
    );
  });

  async function insertHold(userId: string, status = 'active', entryId: string | null = null): Promise<string> {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
       VALUES ($1, $2, $3, now(), now() + interval '10 minutes', $4) RETURNING id`,
      [eventId, userId, status, entryId],
    );
    return rows[0].id;
  }

  function insertHoldSeat(holdId: string, seatId: string, live = true) {
    return db.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id, live) VALUES ($1, $2, $3, $4)`, [
      holdId,
      eventId,
      seatId,
      live,
    ]);
  }

  async function insertEntry(userId: string, status = 'waiting'): Promise<string> {
    const { rows } = await db.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count, status) VALUES ($1, $2, 'A', 1, $3) RETURNING id`,
      [eventId, userId, status],
    );
    return rows[0].id;
  }

  test('R1: a seat cannot belong to two live holds', async () => {
    await insertHoldSeat(await insertHold('sara'), 'A-1-1');
    const second = await insertHold('omar');
    await expect(insertHoldSeat(second, 'A-1-1')).rejects.toMatchObject({ constraint: 'one_live_hold_per_seat' });
  });

  test('R1: a released seat can be held again', async () => {
    await insertHoldSeat(await insertHold('sara', 'expired'), 'A-1-1', false);
    await expect(insertHoldSeat(await insertHold('omar'), 'A-1-1')).resolves.toBeDefined();
  });

  test('R2: a user cannot have two active holds for one event', async () => {
    await insertHold('sara');
    await expect(insertHold('sara')).rejects.toMatchObject({ constraint: 'one_active_hold_per_user' });
  });

  test('R2: a user can hold again after an earlier hold ended', async () => {
    await insertHold('sara', 'confirmed');
    await insertHold('sara', 'expired');
    await expect(insertHold('sara')).resolves.toBeDefined();
  });

  test('R5: a hold cannot become two bookings', async () => {
    const holdId = await insertHold('sara', 'confirmed');
    const book = () => db.query(`INSERT INTO bookings (hold_id) VALUES ($1)`, [holdId]);
    await book();
    await expect(book()).rejects.toMatchObject({ constraint: 'one_booking_per_hold' });
  });

  test('R7: a waitlist entry cannot get two offers, even after the first one expired', async () => {
    const entryId = await insertEntry('sara', 'offered');
    await insertHold('sara', 'expired', entryId);
    await expect(insertHold('sara', 'active', entryId)).rejects.toMatchObject({ constraint: 'one_offer_per_entry' });
  });

  test('a user cannot wait twice for one section, but can join again after an offer', async () => {
    await insertEntry('sara', 'offered');
    await insertEntry('sara');
    await expect(insertEntry('sara')).rejects.toMatchObject({ constraint: 'one_waiting_entry_per_section' });
  });

  test('R9: a user cannot save two responses under one key, but two users can use the same key', async () => {
    const key = uniqueId('key');
    const save = (userId: string) =>
      db.query(
        `INSERT INTO idempotency_keys (user_id, key, fingerprint, created_at) VALUES ($1, $2, 'x', now())`,
        [userId, key],
      );
    await save('sara');
    await save('omar');
    await expect(save('sara')).rejects.toMatchObject({ constraint: 'idempotency_keys_pkey' });
  });
});
EOF
cat > test/seed.test.ts <<'EOF'
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Pool } from 'pg';
import { connect } from './support/db';

const run = promisify(execFile);

describe('the seeded event', () => {
  let db: Pool;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('is "Summer Concert", 20 June 2027 at 20:00 in Amman', async () => {
    const { rows } = await db.query(
      `SELECT name, timezone, starts_at, to_char(starts_at AT TIME ZONE timezone, 'YYYY-MM-DD HH24:MI') AS local_start
       FROM events WHERE id = 'summer-concert'`,
    );
    expect(rows).toEqual([
[... 15 lines cut ...]
    expect(rows).toEqual(
      ['A', 'B', 'C', 'D', 'E'].map((section) => ({
        section,
        seats: 100,
        first_row: 1,
        last_row: 10,
        first_number: 1,
        last_number: 10,
      })),
    );
  });

  test('has seat ids that match their section, row and number', async () => {
    const { rows } = await db.query(
      `SELECT id FROM seats WHERE event_id = 'summer-concert' AND id <> section || '-' || row || '-' || number`,
    );
    expect(rows).toEqual([]);
  });

  test('is not changed when the migrations and the seed run again', async () => {
    const snapshot = async () =>
      (
        await db.query(
          `SELECT (SELECT count(*)::int FROM events WHERE id = 'summer-concert') AS events,
                  (SELECT count(*)::int FROM seats WHERE event_id = 'summer-concert') AS seats,
                  (SELECT count(*)::int FROM migrations) AS migrations`,
        )
      ).rows[0];
    const before = await snapshot();
    await run('node', ['dist/migrate.js']);
    expect(await snapshot()).toEqual(before);
    expect(before).toMatchObject({ events: 1, seats: 500 });
  });
});
EOF
cd .. && git add .gitignore package.json docker-compose.yml server/package.json server/package-lock.json server/tsconfig*.json server/jest.config.js server/.dockerignore server/Dockerfile server/src/database.ts server/test/support/db.ts && git commit -q -m "Add project skeleton with Postgres, Redis and a test container

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
(docker compose build -q test; docker compose up -d --wait postgres redis) 2>&1 | grep -vE '^\s*$' | tail -8
docker compose run --rm test 2>&1 | grep -vE 'Container|Network|Volume' | grep -E 'PASS|FAIL|✓|✕|error:|Cannot find|Tests:|Suites:' | sort | uniq -c | sort -rn | head -30
```
Result:

```
 Container seat-booking-redis-1 Starting 
 Container seat-booking-postgres-1 Starting 
 Container seat-booking-redis-1 Started 
 Container seat-booking-postgres-1 Started 
 Container seat-booking-postgres-1 Waiting 
 Container seat-booking-redis-1 Waiting 
 Container seat-booking-redis-1 Healthy 
 Container seat-booking-postgres-1 Healthy 
     10     error: relation "events" does not exist
      2     error: relation "seats" does not exist
      1 Test Suites: 2 failed, 2 total
      1 Tests:       12 failed, 12 total
      1 FAIL test/seed.test.ts
      1 FAIL test/schema.test.ts
```

</details>

**AI, 09:22:**

All 12 tests fail for the right reason: the tables don't exist yet. I'll commit them, then write the migration and seed.

<details><summary><code>09:22</code> Bash: Write the migration, seed and migrate container, then run the tests again</summary>

```
git add server/test && git commit -q -m "Add failing tests for the constraints and the seed

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
mkdir -p server/src/migrations
cat > server/src/migrations/1798243200000-create-schema.ts <<'EOF'
import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSchema1798243200000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE events (
        id        text PRIMARY KEY,
        name      text NOT NULL,
        starts_at timestamptz NOT NULL,
        timezone  text NOT NULL
      );

      -- One row per section. The row is also the lock for that section's waitlist.
      -- needs_check: seats were released here and the waitlist is not fully served yet.
      CREATE TABLE sections (
        event_id    text NOT NULL REFERENCES events (id),
        section     text NOT NULL,
        needs_check boolean NOT NULL DEFAULT false,
        PRIMARY KEY (event_id, section)
      );

      CREATE TABLE seats (
        event_id text NOT NULL,
        id       text NOT NULL,
        section  text NOT NULL,
        row      integer NOT NULL,
        number   integer NOT NULL,
        status   text NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'held', 'releasing', 'booked')),
        PRIMARY KEY (event_id, id),
        FOREIGN KEY (event_id, section) REFERENCES sections (event_id, section)
      );

      -- seq gives the order in which people joined.
      CREATE TABLE waitlist_entries (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        seq        bigint GENERATED ALWAYS AS IDENTITY,
        event_id   text NOT NULL,
        user_id    text NOT NULL,
        section    text NOT NULL,
        count      integer NOT NULL CHECK (count > 0),
        status     text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'cancelled')),
        FOREIGN KEY (event_id, section) REFERENCES sections (event_id, section)
      );
      CREATE UNIQUE INDEX one_waiting_entry_per_section
        ON waitlist_entries (event_id, user_id, section) WHERE status = 'waiting';
      CREATE INDEX waiting_entries_in_order
        ON waitlist_entries (event_id, section, seq) WHERE status = 'waiting';

      -- An offer is a hold with a waitlist_entry_id.
      CREATE TABLE holds (
        id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id          text NOT NULL REFERENCES events (id),
        user_id           text NOT NULL,
        status            text NOT NULL CHECK (status IN ('active', 'confirmed', 'expired', 'cancelled')),
        created_at        timestamptz NOT NULL,
        expires_at        timestamptz NOT NULL,
        waitlist_entry_id uuid REFERENCES waitlist_entries (id),
        CONSTRAINT one_offer_per_entry UNIQUE (waitlist_entry_id)
      );
      CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHERE status = 'active';
      CREATE INDEX active_holds_by_expiry ON holds (expires_at) WHERE status = 'active';

      -- live is true while the hold is active or confirmed.
      CREATE TABLE hold_seats (
        hold_id  uuid NOT NULL REFERENCES holds (id),
        event_id text NOT NULL,
        seat_id  text NOT NULL,
        live     boolean NOT NULL DEFAULT true,
        PRIMARY KEY (hold_id, seat_id),
        FOREIGN KEY (event_id, seat_id) REFERENCES seats (event_id, id)
      );
      CREATE UNIQUE INDEX one_live_hold_per_seat ON hold_seats (event_id, seat_id) WHERE live;

      CREATE TABLE bookings (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        hold_id    uuid NOT NULL REFERENCES holds (id),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT one_booking_per_hold UNIQUE (hold_id)
      );

      -- body is text because jsonb changes the order of the fields.
      -- status_code and body are only empty while the first request is still running.
      CREATE TABLE idempotency_keys (
        user_id     text NOT NULL,
        key         text NOT NULL,
        fingerprint text NOT NULL,
        status_code integer,
        body        text,
        created_at  timestamptz NOT NULL,
        PRIMARY KEY (user_id, key)
      );
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE idempotency_keys, bookings, hold_seats, holds, waitlist_entries, seats, sections, events;
    `);
  }
}
EOF
cat > server/src/create-event.ts <<'EOF'
import type { EntityManager } from 'typeorm';

export interface NewEvent {
  id: string;
  name: string;
  /** Local time at the venue, for example "2027-06-20 20:00". */
  localStart: string;
  timezone: string;
}

const SECTIONS = ['A', 'B', 'C', 'D', 'E'];
const ROWS = 10;
const SEATS_PER_ROW = 10;

/** Creates an event with 500 free seats. Does nothing if the event already exists. */
export async function createEvent(db: EntityManager, event: NewEvent): Promise<void> {
  const created = await db.query(
    `INSERT INTO events (id, name, starts_at, timezone)
     VALUES ($1, $2, $3::timestamp AT TIME ZONE $4, $4)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [event.id, event.name, event.localStart, event.timezone],
  );
  if (created.length === 0) return;

  await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest($2::text[])`, [event.id, SECTIONS]);
  await db.query(
    `INSERT INTO seats (event_id, id, section, row, number)
     SELECT $1, s || '-' || r || '-' || n, s, r, n
     FROM unnest($2::text[]) s, generate_series(1, $3::int) r, generate_series(1, $4::int) n`,
    [event.id, SECTIONS, ROWS, SEATS_PER_ROW],
  );
}
EOF
cat > server/src/migrate.ts <<'EOF'
import { DataSource } from 'typeorm';
import { createEvent } from './create-event';
import { databaseOptions } from './database';

/** Runs once in its own container, before the API and the workers start. Safe to run again. */
async function migrate(): Promise<void> {
  const db = await new DataSource(databaseOptions('migrate')).initialize();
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
EOF
python3 - <<'EOF'
p='server/src/database.ts'; s=open(p).read()
s=s.replace("import type { DataSourceOptions } from 'typeorm';\n","import type { DataSourceOptions } from 'typeorm';\nimport { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';\n").replace("migrations: [],","migrations: [CreateSchema1798243200000],")
open(p,'w').write(s)
p='docker-compose.yml'; s=open(p).read()
s=s.replace("""  # Not started by "docker compose up".""","""  # Creates the tables and the seed event, then exits.
  migrate:
    <<: *server
    command: ["node", "dist/migrate.js"]
    environment:
      <<: *server-env
    depends_on:
      postgres: { condition: service_healthy }

  # Not started by "docker compose up".""")
s=s.replace("""    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }
""","""    depends_on:
      migrate: { condition: service_completed_successfully }
      redis: { condition: service_healthy }
""")
open(p,'w').write(s)
EOF
(docker compose build -q migrate & docker compose build -q test & wait) 2>&1 | tail -20
docker compose run --rm test 2>&1 | grep -vE 'Container|Network|Volume' | tail -45; docker compose logs migrate --no-log-prefix | tail -5
```
Result:

```
 Image seat-booking-test Building 
 Image seat-booking-server Building 
 Image seat-booking-test Built 
 Image seat-booking-server Built 

> test
> jest --runInBand

PASS test/schema.test.ts
PASS test/seed.test.ts

Test Suites: 2 passed, 2 total
Tests:       12 passed, 12 total
Snapshots:   0 total
Time:        0.381 s
Ran all test suites.
Database ready (1 new migrations)
```

</details>

<details><summary><code>09:22</code> Bash: Prove the constraint tests can fail, then write the health tests and watch them fail</summary>

```
git add server docker-compose.yml && git commit -q -m "Create the tables and seed the event

Migrations are hand-written SQL and run in their own container.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
P() { docker compose exec -T postgres psql -U seats -v ON_ERROR_STOP=1 -q "$@"; }
P -d postgres -c "CREATE DATABASE broken TEMPLATE seats"
P -d broken -c "DROP INDEX one_live_hold_per_seat, one_active_hold_per_user, one_waiting_entry_per_section; ALTER TABLE holds DROP CONSTRAINT one_offer_per_entry; ALTER TABLE bookings DROP CONSTRAINT one_booking_per_hold; ALTER TABLE idempotency_keys DROP CONSTRAINT idempotency_keys_pkey"
docker compose run --rm -e DATABASE_URL=postgres://seats:seats@postgres:5432/broken test npx jest test/schema.test.ts --verbose 2>&1 | grep -E '✓|✕|Tests:'
P -d postgres -c "DROP DATABASE broken" && echo "copy dropped"
cat > server/test/support/breakable-link.ts <<'EOF'
import { createServer, connect, type AddressInfo, type Socket } from 'node:net';

/** A network link to a real service that a test can cut, to act out that service going down. */
export async function openLink(host: string, port: number) {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = connect(port, host);
    for (const [from, to] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      sockets.add(from);
      from.pipe(to);
      from.on('error', () => to.destroy());
      from.on('close', () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    port: (server.address() as AddressInfo).port,
    async cut() {
      if (!server.listening) return;
      const closed = new Promise((resolve) => server.close(resolve));
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}
EOF
cat > server/test/health.test.ts <<'EOF'
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { openLink } from './support/breakable-link';

async function health(baseUrl: string) {
  const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5_000) });
  return { status: response.status, body: await response.json() };
}

describe('GET /health through the proxy', () => {
  const proxy = 'http://proxy:8080';

  test('shows that the database and Redis are up', async () => {
    expect(await health(proxy)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('is answered by both API instances', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) seen.add((await health(proxy)).body.instance);
    expect([...seen].sort()).toEqual(['api-1', 'api-2']);
  });
});

describe('GET /health when a service goes down', () => {
  const url = 'http://127.0.0.1:4100';
  let api: ChildProcess;
  let postgres: Awaited<ReturnType<typeof openLink>>;
  let redis: Awaited<ReturnType<typeof openLink>>;

  beforeEach(async () => {
    postgres = await openLink('postgres', 5432);
    redis = await openLink('redis', 6379);
    api = spawn('node', ['dist/api.js'], {
      env: {
        ...process.env,
        PORT: '4100',
        INSTANCE: 'api-test',
        DATABASE_URL: `postgres://seats:seats@127.0.0.1:${postgres.port}/seats`,
        REDIS_URL: `redis://127.0.0.1:${redis.port}`,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    for await (const line of api.stdout!) if (String(line).includes('API ready')) break;
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  afterEach(async () => {
    if (api.exitCode === null && api.signalCode === null) {
      api.kill();
      await once(api, 'exit');
    }
    await Promise.all([postgres.cut(), redis.cut()]);
  });

  test('Redis down: still 200, and only Redis is down', async () => {
    await redis.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('Postgres down: still 200, and only the database is down', async () => {
    await postgres.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
EOF
docker compose build -q test 2>&1 | grep -i error; docker compose run --rm test npx jest test/health.test.ts 2>&1 | grep -E '✓|✕|●.*›|Error|ENOTFOUND|expect\(|Tests:' | sort | uniq -c | head -20
```
Result:

```
    ✕ R1: a seat cannot belong to two live holds (19 ms)
    ✓ R1: a released seat can be held again (5 ms)
    ✕ R2: a user cannot have two active holds for one event (3 ms)
    ✓ R2: a user can hold again after an earlier hold ended (3 ms)
    ✕ R5: a hold cannot become two bookings (4 ms)
    ✕ R7: a waitlist entry cannot get two offers, even after the first one expired (3 ms)
    ✕ a user cannot wait twice for one section, but can join again after an offer (3 ms)
    ✕ R9: a user cannot save two responses under one key, but two users can use the same key (3 ms)
Tests:       6 failed, 2 passed, 8 total
copy dropped
      1           14 |     expect(await health(proxy)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
      1           20 |     expect([...seen].sort()).toEqual(['api-1', 'api-2']);
      2       at _getError (node_modules/jest-circus/build/jestAdapterInit.js:1985:12)
      1   ● GET /health through the proxy › is answered by both API instances
      1   ● GET /health through the proxy › shows that the database and Redis are up
      1   ● GET /health when a service goes down › Postgres down: still 200, and only the database is down
      1   ● GET /health when a service goes down › Redis down: still 200, and only Redis is down
      1     ✕ is answered by both API instances (5000 ms)
      1     ✕ Postgres down: still 200, and only the database is down (16 ms)
      1     ✕ Redis down: still 200, and only Redis is down (19 ms)
      1     ✕ shows that the database and Redis are up (5002 ms)
      1 Tests:       4 failed, 4 total
      2     TypeError: fetch failed
```

</details>

<details><summary><code>09:23</code> Bash: Commit the failing health tests, build the API, workers and proxy, and run all tests</summary>

```
git add server/test && git commit -q -m "Add failing tests for the health check

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
mkdir -p proxy
cat > server/src/connections.module.ts <<'EOF'
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { databaseOptions } from './database';

export const REDIS = Symbol('REDIS');

function connectRedis(): Redis {
  const redis = new Redis(process.env.REDIS_URL!, {
    // Fail at once when Redis is down, instead of keeping requests waiting for it to come back.
    enableOfflineQueue: false,
    commandTimeout: 250,
  });
  redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
  return redis;
}

@Global()
@Module({
  providers: [
    { provide: DataSource, useFactory: () => new DataSource(databaseOptions(process.env.INSTANCE!)).initialize() },
    { provide: REDIS, useFactory: connectRedis },
  ],
  exports: [DataSource, REDIS],
})
export class ConnectionsModule implements OnApplicationShutdown {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    this.redis.disconnect();
    await this.db.destroy();
  }
}
EOF
cat > server/src/health.controller.ts <<'EOF'
import { setTimeout as wait } from 'node:timers/promises';
import { Controller, Get, Inject } from '@nestjs/common';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from './connections.module';

type Status = 'up' | 'down';

/** "down" means that the service failed or gave no answer within a second. */
function check(answer: Promise<unknown>): Promise<Status> {
  return Promise.race([
    answer.then(
      () => 'up' as const,
      () => 'down' as const,
    ),
    wait(1_000, 'down' as const, { ref: false }),
  ]);
}

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  async health() {
    const [database, redis] = await Promise.all([check(this.db.query('SELECT 1')), check(this.redis.ping())]);
    return { database, redis, instance: process.env.INSTANCE };
  }
}
EOF
cat > server/src/api.ts <<'EOF'
import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConnectionsModule } from './connections.module';
import { HealthController } from './health.controller';

@Module({ imports: [ConnectionsModule], controllers: [HealthController] })
class ApiModule {}

async function start(): Promise<void> {
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
}

void start();
EOF
cat > server/src/worker.ts <<'EOF'
import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConnectionsModule } from './connections.module';

@Module({ imports: [ConnectionsModule] })
class WorkerModule {}

async function start(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
}

void start();
EOF
cat > proxy/default.conf <<'EOF'
# Ask Docker's DNS again every 5 seconds, so a rebuilt API container is found at its new address.
resolver 127.0.0.11 valid=5s ipv6=off;

upstream api {
    zone api 64k;
    server api-1:3000 resolve;
    server api-2:3000 resolve;
}

server {
    listen 8080;

    location / {
        proxy_pass http://api;
        proxy_set_header Host $http_host;
    }
}
EOF
python3 - <<'EOF'
p='docker-compose.yml'; s=open(p).read()
s=s.replace("""  # Not started by "docker compose up".""","""  api-1: &api
    <<: *server
    command: ["node", "dist/api.js"]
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
    command: ["node", "dist/worker.js"]
    environment:
      <<: *server-env
      INSTANCE: worker-1
    depends_on: *server-needs

  worker-2:
    <<: *worker
    environment:
      <<: *server-env
      INSTANCE: worker-2

  proxy:
    image: nginx:1.29-alpine
    volumes:
      - ./proxy/default.conf:/etc/nginx/conf.d/default.conf:ro
    ports:
      - "8080:8080"
    depends_on:
      api-1: { condition: service_healthy }
      api-2: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health"]
      interval: 1s
      timeout: 3s
      retries: 60

  # Not started by "docker compose up".""")
s=s.replace("""    environment:
      <<: *server-env
    depends_on:
      migrate: { condition: service_completed_successfully }
      redis: { condition: service_healthy }

volumes:""","""    environment:
      <<: *server-env
    depends_on:
      proxy: { condition: service_healthy }
      worker-1: { condition: service_started }
      worker-2: { condition: service_started }

volumes:""")
open(p,'w').write(s)
EOF
(docker compose build -q migrate 2>&1 & docker compose build -q test 2>&1 & wait) | grep -iE 'error|TS[0-9]+' | head
docker compose up -d --wait 2>&1 | grep -E 'Healthy|Exited|Error|error|unhealthy'; echo "up exit code: ${PIPESTATUS[0]}"
docker compose run --rm test npx jest --runInBand --verbose 2>&1 | grep -vE 'Container|Network|Volume|^\s*$'
```
Result:

```
 Container seat-booking-redis-1 Healthy 
 Container seat-booking-postgres-1 Healthy 
 Container seat-booking-migrate-1 Exited 
 Container seat-booking-api-1-1 Healthy 
 Container seat-booking-api-2-1 Healthy 
 Container seat-booking-migrate-1 Exited 
 Container seat-booking-worker-2-1 Healthy 
 Container seat-booking-worker-1-1 Healthy 
 Container seat-booking-redis-1 Healthy 
 Container seat-booking-postgres-1 Healthy 
 Container seat-booking-api-1-1 Healthy 
 Container seat-booking-api-2-1 Healthy 
 Container seat-booking-proxy-1 Healthy 
up exit code: 
PASS test/schema.test.ts
  database constraints
    ✓ R1: a seat cannot belong to two live holds (15 ms)
    ✓ R1: a released seat can be held again (7 ms)
    ✓ R2: a user cannot have two active holds for one event (2 ms)
    ✓ R2: a user can hold again after an earlier hold ended (5 ms)
    ✓ R5: a hold cannot become two bookings (3 ms)
    ✓ R7: a waitlist entry cannot get two offers, even after the first one expired (6 ms)
    ✓ a user cannot wait twice for one section, but can join again after an offer (6 ms)
    ✓ R9: a user cannot save two responses under one key, but two users can use the same key (5 ms)
PASS test/health.test.ts
  GET /health through the proxy
    ✓ shows that the database and Redis are up (9 ms)
    ✓ is answered by both API instances (12 ms)
  GET /health when a service goes down
    ✓ Redis down: still 200, and only Redis is down (267 ms)
    ✓ Postgres down: still 200, and only the database is down (256 ms)
PASS test/seed.test.ts
  the seeded event
    ✓ is "Summer Concert", 20 June 2027 at 20:00 in Amman (5 ms)
    ✓ has sections A to E, each with 10 rows of 10 seats (1 ms)
    ✓ has seat ids that match their section, row and number (2 ms)
    ✓ is not changed when the migrations and the seed run again (96 ms)
Test Suites: 3 passed, 3 total
Tests:       16 passed, 16 total
Snapshots:   0 total
Time:        0.938 s
Ran all test suites.
```

</details>

**AI, 09:23:**

All 16 pass. My exit-code check printed nothing because this shell is zsh, so I'll re-check that on the clean run. Committing, then adding the minimal web container and CI.

<details><summary><code>09:23</code> Bash: Commit the API work, then create and build the minimal web page</summary>

```
git add server/src docker-compose.yml proxy && git commit -q -m "Run two APIs behind a proxy, two workers and a health check

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
gh api repos/actions/checkout/releases/latest --jq .tag_name
mkdir -p web/app .github/workflows
cat > web/package.json <<'EOF'
{
  "name": "seat-booking-web",
  "private": true,
  "scripts": {
    "build": "next build"
  }
}
EOF
cat > web/tsconfig.json <<'EOF'
{
  "compilerOptions": {
    "target": "es2023",
    "lib": ["dom", "dom.iterable", "esnext"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "incremental": true,
    "jsx": "react-jsx",
    "plugins": [{ "name": "next" }]
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
  "exclude": ["node_modules"]
}
EOF
cat > web/next.config.ts <<'EOF'
import type { NextConfig } from 'next';

const config: NextConfig = { output: 'standalone' };

export default config;
EOF
cat > web/app/layout.tsx <<'EOF'
import type { ReactNode } from 'react';

export const metadata = { title: 'Seat booking' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
EOF
cat > web/app/page.tsx <<'EOF'
export default function Page() {
  return <h1>Seat booking</h1>;
}
EOF
printf 'node_modules\n.next\n' > web/.dockerignore
cat > web/Dockerfile <<'EOF'
FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
CMD ["node", "server.js"]
EOF
python3 - <<'EOF'
p='docker-compose.yml'; s=open(p).read()
s=s.replace("""  # Not started by "docker compose up".""","""  web:
    build: ./web
    image: seat-booking-web
    init: true
    ports:
      # Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
      - "${WEB_PORT:-3000}:3000"
    depends_on:
      proxy: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000"]
      interval: 1s
      timeout: 3s
      retries: 60

  # Not started by "docker compose up".""")
open(p,'w').write(s)
EOF
(cd web && npm i --silent --no-audit --no-fund --save-exact next@16.5.3 react@19.3.1 react-dom@19.3.1 && npm i --silent --no-audit --no-fund --save-exact -D typescript@6.0.3 @types/react@19.3.4 @types/node@24)
docker compose build web 2>&1 | grep -iE 'error|warn|Compiled|failed' | head; docker image ls --format '{{.Repository}} {{.Size}}' | grep '^seat-booking'; git status --short
```
Result:

```
v7.0.1
#11 0.852 ✓ Compiled successfully in 547ms
seat-booking-web 292MB
seat-booking-server 332MB
seat-booking-test 479MB
 M docker-compose.yml
?? TASK.md
?? web/
```

</details>

<details><summary><code>09:23</code> Bash: Stop the real Redis, crash a worker, and check recovery and connection settings</summary>

```
dc() { docker compose "$@" 2>/dev/null; }
echo "== real Redis stopped"; docker compose stop redis >/dev/null 2>&1; curl -s -m 5 -w ' -> %{http_code} in %{time_total}s\n' localhost:8080/health; sleep 3
echo "redis error lines from api-1 in about 3s: $(dc logs api-1 --no-log-prefix | grep -c Redis)"; dc logs api-1 --no-log-prefix | grep Redis | tail -2
docker compose start redis >/dev/null 2>&1; until curl -s localhost:8080/health | grep -q '"redis":"up"'; do sleep 0.3; done; echo "redis back: $(curl -s localhost:8080/health)"
echo "== worker killed from inside (SIGKILL)"; dc exec worker-1 sh -c 'kill -9 $(pgrep -f "^node dist/worker.js")'; sleep 3; docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' seat-booking-worker-1-1
echo "== who is connected to Postgres"; dc exec -T postgres psql -U seats -Atc "select application_name, count(*) from pg_stat_activity where application_name ~ '^(api|worker)' group by 1 order by 1"
echo "== idle transaction limit reaches the server"; dc exec -T api-1 node -e "
const {DataSource}=require('typeorm');const {databaseOptions}=require('./dist/database');
new DataSource(databaseOptions('probe')).initialize().then(async d=>{console.log(await d.query('select current_setting(\'idle_in_transaction_session_timeout\') t, current_setting(\'application_name\') a'));await d.destroy()})"
```
Result:

```
== real Redis stopped
{"database":"up","redis":"down","instance":"api-2"} -> 200 in 0.001696s
redis error lines from api-1 in about 3s: 0
redis back: {"database":"up","redis":"up","instance":"api-1"}
== worker killed from inside (SIGKILL)
running restarts=1
== who is connected to Postgres
api-1|1
api-2|1
worker-1|1
== idle transaction limit reaches the server
[ { t: '10s', a: 'probe' } ]
```

</details>

<details><summary><code>09:24</code> Bash: Check outage logging and API address changes behind the proxy, and add the CI workflow</summary>

```
echo "== redis lines logged by api-1 during the outage"; docker compose logs api-1 --no-log-prefix 2>&1 | grep -c '\[.*Redis'; docker compose logs api-1 --no-log-prefix 2>&1 | grep 'Redis' | tail -2 | sed 's/\x1b\[[0-9;]*m//g'
echo "== both API containers rebuilt while a dummy container takes a freed address"
ip() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' seat-booking-api-$1-1; }
echo "before: $(ip 1) $(ip 2)"
docker compose rm -sf api-1 api-2 >/dev/null 2>&1
docker run -d --rm --name seat-ip-taker1 --network seat-booking_default redis:7-alpine >/dev/null; docker run -d --rm --name seat-ip-taker2 --network seat-booking_default redis:7-alpine >/dev/null
docker compose up -d --no-deps --wait api-1 api-2 >/dev/null 2>&1; echo "after:  $(ip 1) $(ip 2)"
sleep 6; for i in 1 2 3 4; do curl -s -m 5 -w ' %{http_code}\n' localhost:8080/health; done
docker stop seat-ip-taker1 seat-ip-taker2 >/dev/null
cat > .github/workflows/ci.yml <<'EOF'
name: CI

on: [push]

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - name: Start everything
        run: docker compose up -d --build --wait
      - name: Check types
        run: docker compose run --rm --build test npm run typecheck
      - name: Run the tests
        run: npm test
      - name: Run the tests again, in a random order
        run: docker compose run --rm test npm test -- --randomize
      - name: Show logs if something failed
        if: failure()
        run: docker compose logs
EOF
git add .github web docker-compose.yml && git status --short
```
Result:

```
== redis lines logged by api-1 during the outage
1
[Nest] 7  - 12/26/2026, 9:24:20 AM   ERROR [Redis] getaddrinfo EAI_AGAIN redis
== both API containers rebuilt while a dummy container takes a freed address
before: 172.24.0.6 172.24.0.7
after:  172.24.0.10 172.24.0.9
{"database":"up","redis":"up","instance":"api-1"} 200
{"database":"up","redis":"up","instance":"api-2"} 200
{"database":"up","redis":"up","instance":"api-1"} 200
{"database":"up","redis":"up","instance":"api-2"} 200
A  .github/workflows/ci.yml
M  docker-compose.yml
A  web/.dockerignore
A  web/Dockerfile
A  web/app/layout.tsx
A  web/app/page.tsx
A  web/next.config.ts
A  web/package-lock.json
A  web/package.json
A  web/tsconfig.json
?? TASK.md
```

</details>

<details><summary><code>09:24</code> Bash: Build and start everything from a fresh clone without cache or a .env file</summary>

```
git commit -q -m "Add the web container and CI

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
docker compose --profile test down -v --rmi local 2>&1 | grep -ciE 'removed' 
C=/scratch/fresh-clone; rm -rf $C; git clone -q . $C && cd $C && git log --oneline | head -3 && ls -a | tr '\n' ' '; echo
grep -c . .env 2>/dev/null || echo "no .env file"
s=$(date +%s); docker compose --profile test build --no-cache >/scratch/build.log 2>&1; echo "build exit $? in $(( $(date +%s)-s ))s"
s=$(date +%s); WEB_PORT=3100 docker compose up -d --wait >/scratch/up.log 2>&1; echo "up --wait exit $? in $(( $(date +%s)-s ))s"
docker compose ps -a --format 'table {{.Service}}\t{{.Status}}\t{{.Ports}}'
echo "health: $(curl -s localhost:8080/health)"; echo "web:    $(curl -s -o /dev/null -w '%{http_code}' localhost:3100) $(curl -s localhost:3100 | grep -o '<h1>[^<]*</h1>')"
echo "default web port: $(docker compose config web 2>/dev/null | grep -A1 'published' | head -1)"
```
Result:

```
13
7d6d5ee Add the web container and CI
a151271 Run two APIs behind a proxy, two workers and a health check
6040cc8 Add failing tests for the health check
. .. AI_MISTAKES.md DECISIONS.md docker-compose.yml .git .github .gitignore package.json proxy server SPEC.md web 
no .env file
build exit 0 in 12s
up --wait exit 0 in 7s
SERVICE    STATUS                     PORTS
api-1      Up 4 seconds (healthy)     
api-2      Up 4 seconds (healthy)     
migrate    Exited (0) 5 seconds ago   
postgres   Up 7 seconds (healthy)     5432/tcp
proxy      Up 3 seconds (healthy)     80/tcp, 0.0.0.0:8080->8080/tcp, [::]:8080->8080/tcp
redis      Up 6 seconds (healthy)     6379/tcp
web        Up 1 second (healthy)      0.0.0.0:3100->3000/tcp, [::]:3100->3000/tcp
worker-1   Up 4 seconds               
worker-2   Up 4 seconds               
health: {"database":"up","redis":"up","instance":"api-1"}
web:    200 <h1>Seat booking</h1>
default web port:         published: "8080"
Shell cwd was reset to /project
```

</details>

<details><summary><code>09:25</code> Bash: Run the CI steps from the fresh clone: type check, tests, and tests again in random order</summary>

```
cd /scratch/fresh-clone && echo "== published ports without WEB_PORT"; docker compose config --format json 2>/dev/null | node -e "const c=JSON.parse(require('fs').readFileSync(0));for(const [n,s] of Object.entries(c.services)) for(const p of s.ports??[]) console.log(n, p.published+'->'+p.target)"
L=/scratch
(docker compose run --rm test npm run typecheck >$L/types.log 2>&1; echo "typecheck exit $?" >>$L/types.log) &
npm test 2>&1 | grep -vE 'Container|Network|Volume|Image|^#|^\s*$'; wait
echo "== type check"; tail -2 $L/types.log
echo "== again, in random order"; docker compose run --rm test npm test -- --randomize --verbose 2>&1 | grep -E 'seed|Seed|✓|✕|Tests:|Suites:'
echo "== does the seed survive a second 'up'?"; WEB_PORT=3100 docker compose up -d --wait >/dev/null 2>&1; echo "exit $?"; docker compose logs migrate --no-log-prefix 2>/dev/null
echo "== other projects still running"; docker ps --format '{{.Names}}' | grep -vc '^seat-booking'
```
Result:

```
== published ports without WEB_PORT
proxy 8080->8080
web 3000->3000
npm notice run test
npm notice run docker compose run --rm --build test
> test
> jest --runInBand
PASS test/schema.test.ts
PASS test/health.test.ts
PASS test/seed.test.ts
Test Suites: 3 passed, 3 total
Tests:       16 passed, 16 total
Snapshots:   0 total
Time:        0.955 s
Ran all test suites.
== type check
Error response from daemon: No such container: 178a3432ba7ea51d3312cd3d8e99a71e9b66674937a60f0bc93eeafedac282ef
typecheck exit 1
== again, in random order
    ✓ R1: a seat cannot belong to two live holds (15 ms)
    ✓ R5: a hold cannot become two bookings (7 ms)
    ✓ R7: a waitlist entry cannot get two offers, even after the first one expired (6 ms)
    ✓ a user cannot wait twice for one section, but can join again after an offer (6 ms)
    ✓ R2: a user can hold again after an earlier hold ended (6 ms)
    ✓ R1: a released seat can be held again (4 ms)
    ✓ R9: a user cannot save two responses under one key, but two users can use the same key (2 ms)
    ✓ R2: a user cannot have two active holds for one event (6 ms)
    ✓ Redis down: still 200, and only Redis is down (282 ms)
    ✓ Postgres down: still 200, and only the database is down (261 ms)
    ✓ is answered by both API instances (9 ms)
    ✓ shows that the database and Redis are up (1 ms)
PASS test/seed.test.ts
  the seeded event
    ✓ is "Summer Concert", 20 June 2027 at 20:00 in Amman (5 ms)
    ✓ has sections A to E, each with 10 rows of 10 seats (3 ms)
    ✓ is not changed when the migrations and the seed run again (100 ms)
    ✓ has seat ids that match their section, row and number
Seed:        -1966215478
Test Suites: 3 passed, 3 total
Tests:       16 passed, 16 total
== does the seed survive a second 'up'?
exit 0
Database ready (0 new migrations)
Database ready (0 new migrations)
Database ready (0 new migrations)
== other projects still running
19
Shell cwd was reset to /project
```

</details>

<details><summary><code>09:25</code> Bash: Fix the CI type check, prove it can fail, lint the workflow, then commit and stop my containers</summary>

```
sed -i 's/docker compose run --rm --build test npm run typecheck/docker compose run --rm --build --no-deps test npm run typecheck/' .github/workflows/ci.yml && grep -n typecheck .github/workflows/ci.yml
docker compose --profile test down 2>&1 | grep -ci removed
docker compose run --rm --build --no-deps test npm run typecheck 2>&1 | grep -vE 'Container|Network|Image|^\s*$'; echo "typecheck exit ${pipestatus[1]}"
echo "== can the type check fail?"; docker compose run --rm --no-deps test sh -c 'echo "export const x: number = \"text\";" > src/wrong.ts && npx tsc --noEmit; echo "exit $?"' 2>&1 | grep -E 'TS|exit'
[1 lines about other projects on this computer removed]
git add .github && git commit -q -m "Run the type check in CI without starting the services

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
docker compose --profile test down -v 2>&1 | grep -ci removed; docker ps -a --format '{{.Names}}' | grep -c '^seat-' ; git status --short; git log --oneline
```
Result:

```
1 matches in 1 files:

14:0:docker compose run --rm --build --no-deps test npm run typecheck
10
#1 [internal] load local bake definitions
#1 reading from stdin 578B done
#1 DONE 0.0s
#2 [internal] load build definition from Dockerfile
#2 transferring dockerfile: 593B done
#2 DONE 0.0s
#3 [internal] load metadata for docker.io/library/node:24-alpine
#3 DONE 0.0s
#4 [internal] load .dockerignore
#4 transferring context: 58B done
#4 DONE 0.0s
#5 [internal] load build context
#5 transferring context: 258.69kB done
#5 DONE 0.0s
#6 [build 1/7] FROM docker.io/library/node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
#6 resolve docker.io/library/node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f 0.0s done
#6 DONE 0.0s
#7 [build 5/7] COPY tsconfig.json tsconfig.build.json jest.config.js ./
#7 CACHED
#8 [build 2/7] WORKDIR /app
#8 CACHED
#9 [build 6/7] COPY src ./src
#9 CACHED
#10 [build 7/7] RUN npm run build
#10 CACHED
#11 [build 3/7] COPY package.json package-lock.json ./
#11 CACHED
#12 [build 4/7] RUN npm ci
#12 CACHED
#13 [test 1/1] COPY test ./test
#13 CACHED
#14 exporting to image
#14 exporting layers done
#14 exporting manifest sha256:7b253bf7c2450de5bc7228813c978ee3141c0695866e4f30b244c7d3c2a0343f done
#14 exporting config sha256:39e656ca0ecdc6bcaa767494bd9e7e266aee20b4345c88e09d555d27a94b5cd4 done
#14 exporting attestation manifest sha256:c4d0c51cf19e2a08e5fa51f0f68f2aae14dc899d10f38ef24dd32bac87d55a8c done
#14 exporting manifest list sha256:2a958265428aa60eef904284a1c5bbdb5a27502d5bbc46361de067ae51ceb8eb done
#14 naming to docker.io/library/seat-booking-test:latest done
#14 unpacking to docker.io/library/seat-booking-test:latest done
#14 DONE 0.0s
#15 resolving provenance for metadata file
#15 DONE 0.0s
> typecheck
> tsc --noEmit
typecheck exit 0
== can the type check fail?
src/wrong.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
exit 2
workflow lint exit 0
ok
2
0
?? TASK.mdc45111e Run the type check in CI without starting the services
7d6d5ee Add the web container and CI
a151271 Run two APIs behind a proxy, two workers and a health check
6040cc8 Add failing tests for the health check
2ac2ef1 Create the tables and seed the event
257378c Add failing tests for the constraints and the seed
d4286d3 Add project skeleton with Postgres, Redis and a test container
ac38c35 Add the spec and the first AI mistakes
5d05fb3 Record design decisions before writing the spec
```

</details>

<details><summary><code>09:25</code> Bash: Get line numbers for the review summary</summary>

```
grep -nE 'one_live_hold_per_seat|one_active_hold_per_user ON|one_offer_per_entry' server/src/migrations/*.ts | cut -c1-150; grep -n 'pg_isready\|service_completed_successfully\|WEB_PORT' docker-compose.yml; grep -n 'enableOfflineQueue' server/src/connections.module.ts; grep -n 'idle_in_transaction' server/src/database.ts; grep -n 'wait(1_000' server/src/health.controller.ts
```
Result:

```
58:        CONSTRAINT one_offer_per_entry UNIQUE (waitlist_entry_id)
60:      CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHERE status = 'active';
72:      CREATE UNIQUE INDEX one_live_hold_per_seat ON hold_seats (event_id, seat_id) WHERE live;
4 matches in 4 files:

105:0:WEB_PORT=3100 docker compose up
106:0:-3000}:3000"
28:0:["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "seats"]
57:0:{ condition: service_completed_successfully }
1 matches in 1 files:

11:0:false,
1 matches in 1 files:

16:0:10_000,
1 matches in 1 files:

16:0:false }),
```

</details>

**AI, 09:26:**

**Phase 1 is done and waiting for your review.** It's on the `phase-1-setup` branch. From a fresh clone with no `.env` and no build cache, everything builds in 12 seconds and starts in 7.

##### Test output

```
PASS test/schema.test.ts
PASS test/health.test.ts
PASS test/seed.test.ts
Tests:       16 passed, 16 total
```

They passed again in random order, and the type check passes.

| Check | Result |
|---|---|
| Tests failed first | 12 failed because the tables didn't exist, then 4 because there was no API |
| Constraints removed in a copy of the database | Exactly the 6 tests that rely on them failed |
| Real Redis stopped | `/health` still returned 200, with `"redis":"down"` |
| Worker killed with SIGKILL | Docker restarted it |
| API containers recreated at new addresses | The proxy found them both |
| Migrations and seed run again | Nothing changed |

##### The riskiest parts

- **Double booking (R1):** `server/src/migrations/1798243200000-create-schema.ts:72` allows only one row per seat `WHERE live`. Old holds stay as history with `live = false`, so a released seat can be held again. Line 60 does the same for one active hold per user (R2).
- **Startup order:** the API and workers wait until the `migrate` container finishes successfully. The Postgres check uses TCP (`docker-compose.yml:28`), because on first start Postgres briefly runs a temporary server that would look ready too early.
- **Redis down:** commands fail immediately instead of queueing (`server/src/connections.module.ts:11`). Phase 5 needs this to let holds through without the limit.

`★ Insight ─────────────────────────────────────`
- The constraints only work as a safety net because they don't depend on our code. Phase 2 adds the locks that turn a refused write into a clean 409.
- If you're asked "why TypeORM?", you can say the choice matters little here: the important SQL is written by hand, and TypeORM only handles connections, transactions and migrations.
`─────────────────────────────────────────────────`

##### Known gaps

- **Port 3000:** `other-project-backend-1` still uses it, so I tested the web page on 3100. I added an optional `WEB_PORT` setting for this; the default is still 3000.
- **CI hasn't run on GitHub**, because nothing is pushed yet. I checked the workflow file with a linter and ran its steps here.
- **Workers and web page are only shells:** the workers connect but do nothing until Phase 3, and the page is just a title until Phase 8.
- **`/health` can say "down" when a service is only slow:** it waits one second for an answer.
- **`/health` doesn't need `X-User-Id`**, although the task says every request does, because Docker calls it too. I'll list this in the README.

To try it, run `WEB_PORT=3100 docker compose up`, then `npm test` in a second terminal. I've stopped my containers, and your other projects are still running.

Do you approve Phase 1, so I can merge `phase-1-setup` into `production` and start Phase 2 (holds, T1, R2 and R3)?

## User, 09:29

> Approve Phase 1, merge it and start Phase 2

**AI, 09:30:**

Approved. I'm merging Phase 1 and starting Phase 2. First come the failing tests for the parts that holds depend on: the user header, the event and the seat map.

<details><summary><code>09:30</code> Bash: Merge Phase 1, start the Phase 2 branch, write the event and header tests, and watch them fail</summary>

```
git switch -q production && git merge -q --no-ff phase-1-setup -m "Merge phase 1: Docker setup, migrations, seed, health check and CI" && git switch -q -c phase-2-holds && git log --oneline --graph | head -3
cat > server/test/support/api.ts <<'EOF'
export const API_1 = 'http://api-1:3000';
export const API_2 = 'http://api-2:3000';
export const PROXY = 'http://proxy:8080';

export interface Reply {
  status: number;
  body: any;
  headers: Headers;
}

/** Sends one request. `user` is encoded the way the web page does it. */
export async function send(
  method: string,
  url: string,
  options: { user?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<Reply> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.user !== undefined) headers['X-User-Id'] = encodeURIComponent(options.user);
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined, headers: response.headers };
}
EOF
cat > server/test/support/db.ts <<'EOF'
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createEvent } from '../../src/create-event';

export function connect(): Pool {
  return new Pool({ connectionString: process.env.DATABASE_URL, application_name: 'test' });
}

/** Unique on every run, so tests never depend on what an earlier run left behind. */
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

/** Creates a new event with 500 free seats and returns its id. */
export async function newEvent(db: Pool): Promise<string> {
  const id = uniqueId('test');
  await createEvent(
    { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows },
    { id, name: 'Test event', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' },
  );
  return id;
}
EOF
cat > server/test/events.test.ts <<'EOF'
import type { Pool } from 'pg';
import { PROXY, send } from './support/api';
import { connect, newEvent } from './support/db';

describe('GET /events/:eventId', () => {
  test('returns the seeded event', async () => {
    const reply = await send('GET', `${PROXY}/events/summer-concert`, { user: 'sara' });
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({
      id: 'summer-concert',
      name: 'Summer Concert',
      startsAt: '2027-06-20T17:00:00.000Z',
      timezone: 'Asia/Amman',
      sections: ['A', 'B', 'C', 'D', 'E'],
    });
  });

  test.each(['/events/no-such-event', '/events/no-such-event/seats'])('%s: 404 EVENT_NOT_FOUND', async (path) => {
    const reply = await send('GET', PROXY + path, { user: 'sara' });
    expect(reply.status).toBe(404);
    expect(reply.body).toEqual({ error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) } });
  });
});

describe('GET /events/:eventId/seats', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('returns all 500 seats in order', async () => {
    const eventId = await newEvent(db);
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'sara' });
    expect(reply.status).toBe(200);
    expect(reply.body).toHaveLength(500);
    expect(reply.body[0]).toEqual({ seatId: 'A-1-1', section: 'A', row: 1, number: 1, status: 'free' });
    expect(reply.body[10]).toEqual({ seatId: 'A-2-1', section: 'A', row: 2, number: 1, status: 'free' });
    expect(reply.body[499]).toEqual({ seatId: 'E-10-10', section: 'E', row: 10, number: 10, status: 'free' });
  });

  test('shows "releasing", which is internal, as held', async () => {
    const eventId = await newEvent(db);
    await db.query(`UPDATE seats SET status = 'releasing' WHERE event_id = $1 AND id = 'A-1-1'`, [eventId]);
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'sara' });
    expect(reply.body[0]).toMatchObject({ seatId: 'A-1-1', status: 'held' });
  });
});

describe('the X-User-Id header', () => {
  const url = `${PROXY}/events/summer-concert`;

  test.each([
    ['is missing', {}],
    ['is only spaces', { 'X-User-Id': '%20%20' }],
    ['has 51 letters', { 'X-User-Id': 'x'.repeat(51) }],
    ['has 51 Arabic letters', { 'X-User-Id': encodeURIComponent('س'.repeat(51)) }],
    ['contains a character that Postgres cannot store', { 'X-User-Id': 'sara%00' }],
  ])('400 INVALID_REQUEST when it %s', async (_, headers) => {
    const reply = await send('GET', url, { headers });
    expect(reply.status).toBe(400);
    expect(reply.body).toEqual({ error: { code: 'INVALID_REQUEST', message: expect.any(String) } });
  });

  test('accepts 50 Arabic letters, although they are 300 characters when encoded', async () => {
    expect((await send('GET', url, { user: 'س'.repeat(50) })).status).toBe(200);
  });

  test('accepts a name with a stray %', async () => {
    expect((await send('GET', url, { headers: { 'X-User-Id': '100%' } })).status).toBe(200);
  });
});

describe('errors that come from the framework', () => {
  test('an unknown address also uses our error format', async () => {
    const reply = await send('GET', `${PROXY}/nothing-here`, { user: 'sara' });
    expect(reply.status).toBe(404);
    expect(reply.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  });
});
EOF
python3 - <<'EOF'
p='server/src/create-event.ts'; s=open(p).read()
s=s.replace("export interface NewEvent {","/** Anything that can run SQL: a TypeORM transaction, or the plain connection the tests use. */\ntype Db = Pick<EntityManager, 'query'>;\n\nexport interface NewEvent {").replace("db: EntityManager, event","db: Db, event")
open(p,'w').write(s)
EOF
docker compose up -d --build --wait proxy worker-1 worker-2 >/scratch/up.log 2>&1; echo "up exit $?"
docker compose build -q test 2>&1 | grep -iE 'error' ; docker compose run --rm --no-deps test npx jest test/events.test.ts --verbose 2>&1 | grep -E '✓|✕|Tests:|Received: |Received has'|sort | uniq -c | sort -rn | head -24
```
Result:

```
*   7eef231 Merge phase 1: Docker setup, migrations, seed, health check and CI
|\  
| * c45111e Run the type check in CI without starting the services
up exit 0
      9     Received: 404
      1 Tests:       13 failed, 13 total
      1     ✕ shows "releasing", which is internal, as held (7 ms)
      1     ✕ returns the seeded event (17 ms)
      1     ✕ returns all 500 seats in order (16 ms)
      1     Received has value: undefined
      1     ✕ /events/no-such-event/seats: 404 EVENT_NOT_FOUND (2 ms)
      1     ✕ /events/no-such-event: 404 EVENT_NOT_FOUND (4 ms)
      1     ✕ an unknown address also uses our error format (1 ms)
      1     ✕ accepts a name with a stray %
      1     ✕ accepts 50 Arabic letters, although they are 300 characters when encoded (1 ms)
      1     ✕ 400 INVALID_REQUEST when it is only spaces (1 ms)
      1     ✕ 400 INVALID_REQUEST when it is missing (1 ms)
      1     ✕ 400 INVALID_REQUEST when it has 51 letters (1 ms)
      1     ✕ 400 INVALID_REQUEST when it has 51 Arabic letters (1 ms)
      1     ✕ 400 INVALID_REQUEST when it contains a character that Postgres cannot store (1 ms)
```

</details>

**AI, 09:30:**

All 13 fail because the routes don't exist yet. Committing, then writing the smallest code that makes them pass.

<details><summary><code>09:31</code> Bash: Commit the failing tests, write the event, seat map, header and error code, and run the tests</summary>

```
git add server && git commit -q -m "Add failing tests for the event, the seat map and the user header

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > server/src/rules.ts <<'EOF'
/** The numbers from the task's rules. Change a rule here. */
export const MAX_USER_ID_LENGTH = 50;
EOF
cat > server/src/errors.ts <<'EOF'
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';

/** A refusal that the client should see. `details` adds fields next to code and message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }

  get body() {
    return { error: { code: this.code, message: this.message, ...this.details } };
  }
}

export const invalidRequest = (message: string) => new ApiError(400, 'INVALID_REQUEST', message);
export const eventNotFound = () => new ApiError(404, 'EVENT_NOT_FOUND', 'This event does not exist');

/** Gives every error the same shape, including the framework's own. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const answer = toApiError(error);
    if (answer.status >= 500) new Logger('Api').error(error);
    host.switchToHttp().getResponse<Response>().status(answer.status).json(answer.body);
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof HttpException && error.getStatus() < 500) {
    return error.getStatus() === 404
      ? new ApiError(404, 'NOT_FOUND', 'This address does not exist')
      : new ApiError(error.getStatus(), 'INVALID_REQUEST', error.message);
  }
  return new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again');
}
EOF
cat > server/src/user-id.ts <<'EOF'
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { invalidRequest } from './errors';
import { MAX_USER_ID_LENGTH } from './rules';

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
EOF
cat > server/src/events.controller.ts <<'EOF'
import { Controller, Get, Inject, Param } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { eventNotFound } from './errors';
import { UserId } from './user-id';

@Controller('events/:eventId')
export class EventsController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Get()
  async event(@UserId() _userId: string, @Param('eventId') eventId: string) {
    const [event] = await this.db.query(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT section FROM sections WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
      [eventId],
    );
    if (!event) throw eventNotFound();
    return event;
  }

  @Get('seats')
  async seats(@UserId() _userId: string, @Param('eventId') eventId: string) {
    const seats = await this.db.query(
      `SELECT id AS "seatId", section, row, number,
              CASE status WHEN 'releasing' THEN 'held' ELSE status END AS status
       FROM seats WHERE event_id = $1 ORDER BY section, row, number`,
      [eventId],
    );
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
}
EOF
python3 - <<'EOF'
p='server/src/api.ts'; s=open(p).read()
s=s.replace("import { ConnectionsModule } from './connections.module';\n","import { ConnectionsModule } from './connections.module';\nimport { ErrorFilter } from './errors';\nimport { EventsController } from './events.controller';\n")
s=s.replace("controllers: [HealthController]","controllers: [HealthController, EventsController]")
s=s.replace("  app.enableShutdownHooks();\n","  app.enableShutdownHooks();\n  app.useGlobalFilters(new ErrorFilter());\n")
open(p,'w').write(s)
EOF
L=/scratch
docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"; grep -E 'TS[0-9]+' $L/up.log | sort -u | head
docker compose build -q test 2>&1 | grep -iE 'error|TS[0-9]' ; docker compose run --rm --no-deps test npx jest test/events.test.ts --verbose 2>&1 | grep -vE 'Container|Network|^\s*$' | head -60
```
Result:

```
up exit 0
PASS test/events.test.ts
  GET /events/:eventId
    ✓ returns the seeded event (16 ms)
    ✓ /events/no-such-event: 404 EVENT_NOT_FOUND (4 ms)
    ✓ /events/no-such-event/seats: 404 EVENT_NOT_FOUND (2 ms)
[1 lines of the task file removed]
    ✓ returns all 500 seats in order (19 ms)
    ✓ shows "releasing", which is internal, as held (9 ms)
  the X-User-Id header
    ✓ 400 INVALID_REQUEST when it is missing (1 ms)
    ✓ 400 INVALID_REQUEST when it is only spaces (1 ms)
    ✓ 400 INVALID_REQUEST when it has 51 letters (1 ms)
    ✓ 400 INVALID_REQUEST when it has 51 Arabic letters (1 ms)
    ✓ 400 INVALID_REQUEST when it contains a character that Postgres cannot store (1 ms)
    ✓ accepts 50 Arabic letters, although they are 300 characters when encoded (1 ms)
    ✓ accepts a name with a stray % (1 ms)
  errors that come from the framework
    ✓ an unknown address also uses our error format (1 ms)
Test Suites: 1 passed, 1 total
Tests:       13 passed, 13 total
Snapshots:   0 total
Time:        0.273 s
Ran all test suites matching test/events.test.ts.
```

</details>

<details><summary><code>09:32</code> Bash: Commit, then write the hold tests, the gate and the consistency check, and watch them fail</summary>

```
git add server && git commit -q -m "Add the event, the seat map, the user header and one error format

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > server/test/support/gate.ts <<'EOF'
import { setTimeout as pause } from 'node:timers/promises';
import type { Pool } from 'pg';

/**
 * Makes requests overlap for certain. The test takes a lock that the requests need, waits until
 * Postgres shows them blocked, and only then lets go. `sql` takes the lock.
 */
export async function closeGate(db: Pool, sql: string, values: unknown[]) {
  const client = await db.connect();
  await client.query('BEGIN');
  await client.query(sql, values);
  let open = false;
  return {
    async open() {
      if (open) return;
      open = true;
      await client.query('COMMIT');
      client.release();
    },
  };
}

/** Waits until each named service has at least this many transactions blocked on a lock. */
export async function waitUntilBlocked(db: Pool, expected: Record<string, number>): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const { rows } = await db.query(
      `SELECT application_name AS name, count(*)::int AS blocked
       FROM pg_stat_activity WHERE wait_event_type = 'Lock' GROUP BY application_name`,
    );
    const blocked = Object.fromEntries(rows.map((row) => [row.name, row.blocked]));
    if (Object.entries(expected).every(([name, count]) => (blocked[name] ?? 0) >= count)) return;
    if (Date.now() > deadline) {
      throw new Error(`Expected blocked: ${JSON.stringify(expected)}, but got: ${JSON.stringify(blocked)}`);
    }
    await pause(5); // between two looks at the condition
  }
}
EOF
cat > server/test/support/consistency.ts <<'EOF'
import type { Pool } from 'pg';

/**
 * Looks at a whole event and describes everything that breaks a rule. An empty list means all is well.
 * It trusts the status of each hold and compares everything else with it.
 */
export async function findProblems(db: Pool, eventId: string): Promise<string[]> {
  const { rows } = await db.query(
    `WITH event_holds AS (SELECT * FROM holds WHERE event_id = $1),
          taken AS (
            SELECT hs.seat_id, h.id AS hold_id, h.status
            FROM event_holds h JOIN hold_seats hs ON hs.hold_id = h.id
            WHERE h.status IN ('active', 'confirmed'))

     SELECT format('seat %s belongs to %s holds', seat_id, count(*)) AS problem
     FROM taken GROUP BY seat_id HAVING count(*) > 1

     UNION ALL
     SELECT format('seat %s is %s, but its hold is %s', s.id, s.status, coalesce(t.status, 'missing'))
     FROM seats s LEFT JOIN taken t ON t.seat_id = s.id
     WHERE s.event_id = $1 AND CASE t.status
       WHEN 'active' THEN s.status <> 'held'
       WHEN 'confirmed' THEN s.status <> 'booked'
       ELSE s.status IN ('held', 'booked') END

     UNION ALL
     SELECT format('seat %s of hold %s has live = %s, but the hold is %s', hs.seat_id, h.id, hs.live, h.status)
     FROM event_holds h JOIN hold_seats hs ON hs.hold_id = h.id
     WHERE hs.live <> (h.status IN ('active', 'confirmed'))

     UNION ALL
     SELECT format('hold %s has no seats', id) FROM event_holds h
     WHERE NOT EXISTS (SELECT 1 FROM hold_seats WHERE hold_id = h.id)

     UNION ALL
     SELECT format('user %s has %s active holds', user_id, count(*))
     FROM event_holds WHERE status = 'active' GROUP BY user_id HAVING count(*) > 1

     UNION ALL
     SELECT format('hold %s is %s and has %s bookings', h.id, h.status, count(b.id))
     FROM event_holds h LEFT JOIN bookings b ON b.hold_id = h.id
     GROUP BY h.id, h.status HAVING count(b.id) <> (h.status = 'confirmed')::int

     UNION ALL
     SELECT format('waitlist entry %s is %s and has %s offers', e.id, e.status, count(h.id))
     FROM waitlist_entries e LEFT JOIN holds h ON h.waitlist_entry_id = e.id
     WHERE e.event_id = $1
     GROUP BY e.id, e.status HAVING count(h.id) <> (e.status = 'offered')::int`,
    [eventId],
  );
  return rows.map((row) => row.problem);
}
EOF
cat > server/test/consistency.test.ts <<'EOF'
import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent } from './support/db';

// Every race test relies on this check, so it has to notice real damage.
describe('the consistency check', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });

  async function hold(user: string, status: string, seatId: string, live: boolean) {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       VALUES ($1, $2, $3, now(), now() + interval '10 minutes') RETURNING id`,
      [eventId, user, status],
    );
    await db.query(`INSERT INTO hold_seats VALUES ($1, $2, $3, $4)`, [rows[0].id, eventId, seatId, live]);
    return rows[0].id;
  }

  test('finds nothing wrong with a new event', async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('finds a double booking, even when "live" hides it from the database constraint', async () => {
    for (const user of ['sara', 'omar']) {
      const holdId = await hold(user, 'confirmed', 'B-4-7', user === 'sara');
      await db.query(`INSERT INTO bookings (hold_id) VALUES ($1)`, [holdId]);
    }
    await db.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = 'B-4-7'`, [eventId]);
    expect(await findProblems(db, eventId)).toContain('seat B-4-7 belongs to 2 holds');
  });

  test('finds a held seat that nobody holds', async () => {
    await db.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = 'B-4-7'`, [eventId]);
    expect(await findProblems(db, eventId)).toEqual(['seat B-4-7 is held, but its hold is missing']);
  });

  test('finds an active hold whose seat is still for sale', async () => {
    await hold('sara', 'active', 'B-4-7', true);
    expect(await findProblems(db, eventId)).toEqual(['seat B-4-7 is free, but its hold is active']);
  });

  test('finds a confirmed hold without a booking', async () => {
    const holdId = await hold('sara', 'confirmed', 'B-4-7', true);
    await db.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = 'B-4-7'`, [eventId]);
    expect(await findProblems(db, eventId)).toEqual([`hold ${holdId} is confirmed and has 0 bookings`]);
  });
});
EOF
cat > server/test/holds.test.ts <<'EOF'
import type { Pool } from 'pg';
import { API_1, API_2, PROXY, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent } from './support/db';
[... 161 lines cut ...]
import { closeGate, waitUntilBlocked } from './support/gate';

describe('T1: 200 users want the same seat at the same moment', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('exactly one gets 201 and the other 199 get 409', async () => {
    const eventId = await newEvent(db);
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const requests = Array.from({ length: 200 }, (_, i) =>
        send('POST', `${i % 2 === 0 ? API_1 : API_2}/events/${eventId}/holds`, {
          user: `user-${i}`,
          body: { seatIds: ['B-4-7'] },
        }),
      );
      // Each API has 10 database connections. All 20 now wait for this one seat.
      await waitUntilBlocked(db, { 'api-1': 10, 'api-2': 10 });
      await gate.open();

      const outcomes: Record<string, number> = {};
      for (const reply of await Promise.all(requests)) {
        const outcome = `${reply.status} ${reply.body.error?.code ?? 'held'}`;
        outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      }
      expect(outcomes).toEqual({ '201 held': 1, '409 SEAT_UNAVAILABLE': 199 });
    } finally {
      await gate.open();
    }

    const { rows } = await db.query(`SELECT count(*)::int AS holds FROM hold_seats WHERE event_id = $1`, [eventId]);
    expect(rows[0].holds).toBe(1);
    expect(await findProblems(db, eventId)).toEqual([]);
  });
});
EOF
docker compose build -q test 2>&1 | grep -iE 'error'; docker compose run --rm --no-deps test npx jest test/holds test/t1 test/consistency --runInBand --verbose 2>&1 | grep -E '✓|✕|Tests:|but got|Received: '|sed 's/([0-9.]* m\?s)//' | sort | uniq -c | sort -rn | head -44
```
Result:

```
     11     Received: 404
      1     ✕ the seat map shows the seat as mine to its owner and as held to everyone else 
      1 Tests:       18 failed, 6 passed, 24 total
      1     Received: undefined
      1     Received: "NOT_FOUND"
      1     Received: "free"
      1     ✕ R4: the hold expires exactly 10 minutes after it is created, by the database clock 
      1     ✕ R3: if any seat is taken, nothing is held and the taken seats are listed 
      1     ✕ R3: 60 users want overlapping seats, and nobody gets part of a request or a server error 
      1     ✕ R2: one user sends the same hold twice, and the user's own hold is not reported as someone else's 
      1     ✕ R2: one user holds 10 different seats at the same moment, and only one succeeds 
      1     ✕ R2: a second hold by the same user is refused 
      1     ✓ finds nothing wrong with a new event 
      1     ✓ finds an active hold whose seat is still for sale 
      1     ✓ finds a held seat that nobody holds 
      1     ✓ finds a double booking, even when "live" hides it from the database constraint 
      1     ✓ finds a confirmed hold without a booking 
      1     ✕ exactly one gets 201 and the other 199 get 409 
      1     ✕ 404 EVENT_NOT_FOUND for an unknown event 
      1     ✕ 400 INVALID_REQUEST for the same seat twice 
      1     ✕ 400 INVALID_REQUEST for something that is not a seat id 
      1     ✕ 400 INVALID_REQUEST for something that is not a list 
      1     ✕ 400 INVALID_REQUEST for nothing at all 
      1     ✕ 400 INVALID_REQUEST for no seats 
      1     ✕ 400 INVALID_REQUEST for more than 6 seats 
      1     ✕ 400 INVALID_REQUEST for a seat that does not exist 
      1     ✕ 400 INVALID_REQUEST for a character that Postgres cannot store 
      1     ✓ 400 INVALID_REQUEST for a body that is not JSON 
      1     ✕ 201: holds the seats
```

</details>

<details><summary><code>09:32</code> Bash: Write the hold transaction and endpoint, rebuild, and run the full test suite</summary>

```
python3 - <<'EOF'
p='server/test/holds.test.ts'; s=open(p,encoding='utf-8').read()
old=s[s.index("    const requests = Array.from({ length: 60 }"):s.index("    const replies = await Promise.all(requests);\n    expect(new Set")]
new="""    const requests = Array.from({ length: 60 }, (_, i) => {
      const seats = [0, 3, 6].map((step) => `A-1-${((i + step) % 10) + 1}`);
      return hold(`user-${i}`, i % 3 === 0 ? seats.reverse() : seats, i % 2 === 0 ? API_1 : API_2);
    });
"""
s=s.replace(old,new); open(p,'w',encoding='utf-8').write(s)
EOF
git add server/test && git commit -q -m "Add failing tests for holds: T1, R2, R3 and R4

Race tests use a gate: a lock that makes the requests overlap for certain.
They end with a consistency check, which has its own tests.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat >> server/src/rules.ts <<'EOF'
export const MAX_SEATS_PER_HOLD = 6;
export const HOLD_MINUTES = 10;
EOF
cat > server/src/create-hold.ts <<'EOF'
import type { DataSource } from 'typeorm';
import { ApiError, eventNotFound, invalidRequest } from './errors';
import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from './rules';

export interface Hold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

/**
 * Holds all the seats or none of them (R3). The order of the steps matters:
 * lock the seats, then check, then write. Every check comes before the first write.
 */
export function createHold(db: DataSource, eventId: string, userId: string, body: unknown): Promise<Hold> {
  return db.transaction(async (tx) => {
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

    // 3. Write. If the same user is getting other seats at this moment, this waits for that request
    //    and then inserts nothing (R2).
    const [hold] = await tx.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3)
       FROM (SELECT clock_timestamp() AS now) AS clock
       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
       RETURNING id, expires_at`,
      [eventId, userId, HOLD_MINUTES],
    );
    if (!hold) throw activeHoldExists();
    await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
      hold.id,
      eventId,
      seatIds,
    ]);
    await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);

    return { holdId: hold.id, seatIds, status: 'active', expiresAt: hold.expires_at };
  });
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
  new ApiError(409, 'ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first');

function seatUnavailable(seatIds: string[]): ApiError {
  const message =
    seatIds.length === 1
      ? `Seat ${seatIds[0]} is not free`
      : `Seats ${seatIds.slice(0, -1).join(', ')} and ${seatIds.at(-1)} are not free`;
  return new ApiError(409, 'SEAT_UNAVAILABLE', message, { unavailable: seatIds });
}
EOF
cat > server/src/holds.controller.ts <<'EOF'
import { Body, Controller, Inject, Param, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHold } from './create-hold';
import { UserId } from './user-id';

@Controller()
export class HoldsController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Post('events/:eventId/holds')
  create(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    return createHold(this.db, eventId, userId, body);
  }
}
EOF
python3 - <<'EOF'
p='server/src/api.ts'; s=open(p).read()
s=s.replace("import { HealthController } from './health.controller';\n","import { HealthController } from './health.controller';\nimport { HoldsController } from './holds.controller';\n").replace("[HealthController, EventsController]","[HealthController, EventsController, HoldsController]")
open(p,'w').write(s)
p='server/src/events.controller.ts'; s=open(p).read()
s=s.replace("seats(@UserId() _userId: string","seats(@UserId() userId: string")
old=s[s.index("      `SELECT id AS \"seatId\""):s.index("    if (seats.length === 0)")]
new='''      `SELECT s.id AS "seatId", s.section, s.row, s.number,
              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
                   WHEN s.status = 'releasing' THEN 'held'
                   ELSE s.status END AS status
       FROM seats s
       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
       LEFT JOIN holds h ON h.id = hs.hold_id
       WHERE s.event_id = $1 ORDER BY s.section, s.row, s.number`,
      [eventId, userId],
    );
'''
s=s.replace(old,new); open(p,'w').write(s)
EOF
L=/scratch
docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"; grep -E 'TS[0-9]+' $L/up.log | sort -u | head
docker compose build -q test 2>&1 | grep -iE 'error|TS[0-9]' ; docker compose run --rm --no-deps test npm test -- --verbose 2>&1 | grep -vE 'Container|Network|^\s*$|^>' | sed 's/\([0-9.]* m\?s\)//' | head -110
```
Result:

```
up exit 0
PASS test/holds.test.ts
[1 lines of the task file removed]
    ✓ 201: holds theeats (36 ms)
    ✓ R4: the hold expires exactly 10 minutes after it is created, by the database clock ()
    ✓ theeat map shows the seat as mine to its owner and as held to everyone else (19 ms)
    ✓ R3: if anyeat is taken, nothing is held and the taken seats are listed (14 ms)
    ✓ R2: aecond hold by the same user is refused (10 ms)
    ✓ R2: one user holds 10 differenteats at the same moment, and only one succeeds (29 ms)
    ✓ R2: one userends the same hold twice, and the user's own hold is not reported as someone else's (14 ms)
    ✓ R3: 60 users want overlappingeats, and nobody gets part of a request or a server error (40 ms)
    ✓ 400 INVALID_REQUEST for noeats (9 ms)
    ✓ 400 INVALID_REQUEST for more than eats (9 ms)
    ✓ 400 INVALID_REQUEST for aeat that does not exist (9 ms)
    ✓ 400 INVALID_REQUEST for theame seat twice (8 ms)
    ✓ 400 INVALID_REQUEST foromething that is not a list (8 ms)
    ✓ 400 INVALID_REQUEST foromething that is not a seat id (8 ms)
    ✓ 400 INVALID_REQUEST for nothing at all ()
    ✓ 400 INVALID_REQUEST for a character that Postgres cannottore (8 ms)
    ✓ 400 INVALID_REQUEST for a body that is not JSON ()
    ✓ 404 EVENT_NOT_FOUND for an unknown event ()
PASS test/schema.test.ts
  database constraints
    ✓ R1: aeat cannot belong to two live holds (8 ms)
    ✓ R1: a releasedeat can be held again (7 ms)
    ✓ R2: a user cannot have two active holds for one event ()
    ✓ R2: a user can hold again after an earlier hold ended ()
    ✓ R5: a hold cannot become two bookings ()
    ✓ R7: a waitlist entry cannot get two offers, even after the first one expired ()
    ✓ a user cannot wait twice for oneection, but can join again after an offer (6 ms)
    ✓ R9: a user cannotave two responses under one key, but two users can use the same key (5 ms)
PASS test/events.test.ts
  GET /events/:eventId
    ✓ returns theeeded event (2 ms)
    ✓ /events/no-such-event: 404 EVENT_NOT_FOUND ()
    ✓ /events/no-such-event/seats: 404 EVENT_NOT_FOUND ()
[1 lines of the task file removed]
    ✓ returns all eats in order (12 ms)
    ✓hows "releasing", which is internal, as held (9 ms)
  the X-User-Id header
    ✓ 400 INVALID_REQUEST when it is missing
    ✓ 400 INVALID_REQUEST when it is onlypaces (1 ms)
    ✓ 400 INVALID_REQUEST when it has 51 letters ()
    ✓ 400 INVALID_REQUEST when it has 51 Arabic letters
    ✓ 400 INVALID_REQUEST when it contains a character that Postgres cannottore (1 ms)
    ✓ accepts 50 Arabic letters, although they are 300 characters when encoded ()
    ✓ accepts a name with atray % (1 ms)
  errors that come from the framework
    ✓ an unknown address also uses our error format ()
PASS test/consistency.test.ts
  the consistency check
    ✓ finds nothing wrong with a new event ()
    ✓ finds a double booking, even when "live" hides it from the database constraint ()
    ✓ finds a heldeat that nobody holds (7 ms)
    ✓ finds an active hold whoseeat is still for sale (7 ms)
    ✓ finds a confirmed hold without a booking ()
PASS test/health.test.ts
  GET /health through the proxy
    ✓hows that the database and Redis are up (1 ms)
    ✓ is answered by both API instances ()
  GET /health when aervice goes down
    ✓ Redis down:till 200, and only Redis is down (277 ms)
    ✓ Postgres down:till 200, and only the database is down (245 ms)
PASS test/seed.test.ts
  theeeded event
    ✓ is "Summer Concert", 20 June 2027 at 20:00 in Amman ()
    ✓ hasections A to E, each with 10 rows of 10 seats (2 ms)
    ✓ haseat ids that match their section, row and number
    ✓ is not changed when the migrations and theeed run again (102 ms)
PASS test/t1-same-seat.test.ts
  T1: 200 users want theame seat at the same moment
    ✓ exactly one gets 201 and the other 199 get 409 ()
Test Suites: 7 passed, 7 total
Tests:       53 passed, 53 total
Snapshots:   0 total
Time:        
Ran all testuites.
```

</details>

<details><summary><code>09:33</code> Bash: Commit the hold code, then break one protection at a time in separate copies and run the race tests</summary>

```
git add server && git commit -q -m "Hold seats: all or nothing, one active hold per user

Locks the seats, then checks, then writes. The unique indexes stay as a
safety net behind the locks.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch; nproc; free -g | awk 'NR==2{print $7" GB free"}'
cat > $S/mutate.py <<'EOF'
import sys,re
name,root=sys.argv[1],sys.argv[2]
hold=f'{root}/server/src/create-hold.ts'; mig=f'{root}/server/src/migrations/1798243200000-create-schema.ts'
def sub(path,old,new):
    s=open(path,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(path,'w',encoding='utf-8').write(s.replace(old,new))
if name in('nolock','nolock-noindex'): sub(hold,"ORDER BY id FOR UPDATE`","ORDER BY id`")
if name=='nolock-noindex': sub(mig,"CREATE UNIQUE INDEX one_live_hold_per_seat","CREATE INDEX one_live_hold_per_seat")
if name=='noconflict': sub(hold,"       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING\n","")
if name=='checkfirst':
    s=open(hold,encoding='utf-8').read(); a=s.index("    const activeHold = await"); b=s.index("    const unavailable = "); block=s[a:b]
    s=s[:a]+s[b:]; k=s.index("    // 1. Lock."); open(hold,'w',encoding='utf-8').write(s[:k]+block+s[k:])
if name=='unordered':
    s=open(hold,encoding='utf-8').read(); a=s.index("    const seats: {"); b=s.index("    if (seats.length < seatIds.length)")
    s=s[:a]+"""    const seats: { id: string; status: string }[] = [];
    for (const id of seatIds) seats.push(...(await tx.query(`SELECT id, status FROM seats WHERE event_id = $1 AND id = $2 FOR UPDATE`, [eventId, id])));
"""+s[b:]; open(hold,'w',encoding='utf-8').write(s)
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
EOF
cat > $S/mutant.sh <<'EOF'
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
docker compose run --rm --no-deps test npx jest --runInBand test/holds test/t1 >test.log 2>&1
{ echo "=== $n"; grep -E '●.*›|^Tests:|^ +[-+] +("|Object|"?[0-9]|seat)' test.log | awk '!x[$0]++' | cut -c1-150 | head -24; } >out.log
docker compose --profile test down -v --rmi local >/dev/null 2>&1; cat out.log
EOF
(cd $S && for b in "nolock nolock-noindex noconflict" "checkfirst unordered"; do for n in ${=b}; do bash mutant.sh $n & done; wait; done)
```
Result:

```
8
17 GB free
=== nolock-noindex
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
    +   "seat A-1-6 belongs to 3 holds",
    +   "seat A-1-7 belongs to 3 holds",
    +   "seat A-1-9 belongs to 3 holds",
    +   "seat A-1-3 belongs to 3 holds",
    +   "seat A-1-10 belongs to 3 holds",
    +   "seat A-1-8 belongs to 3 holds",
    +   "seat A-1-1 belongs to 3 holds",
    +   "seat A-1-5 belongs to 3 holds",
    +   "seat A-1-4 belongs to 3 holds",
    +   "seat A-1-2 belongs to 3 holds",
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
    -   "201 held": 1,
    -   "409 SEAT_UNAVAILABLE": 199,
    +   "201 held": 20,
    +   "409 SEAT_UNAVAILABLE": 180,
Tests:       2 failed, 17 passed, 19 total
=== noconflict
  ● POST /events/:eventId/holds › R2: one user holds 10 different seats at the same moment, and only one succeeds
    -   "ACTIVE_HOLD_EXISTS",
    +   "INTERNAL_ERROR",
Tests:       1 failed, 18 passed, 19 total
=== nolock
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
  ● T1: 200 users want the same seat at the same moment › exactly one gets 201 and the other 199 get 409
    -   "409 SEAT_UNAVAILABLE": 199,
    +   "409 SEAT_UNAVAILABLE": 180,
    +   "500 INTERNAL_ERROR": 19,
Tests:       2 failed, 17 passed, 19 total
=== checkfirst
  ● POST /events/:eventId/holds › R2: one user sends the same hold twice, and the user's own hold is not reported as someone else's
    -   "ACTIVE_HOLD_EXISTS",
    +   "SEAT_UNAVAILABLE",
Tests:       1 failed, 18 passed, 19 total
=== unordered
  ● POST /events/:eventId/holds › R3: if any seat is taken, nothing is held and the taken seats are listed
    -     "message": "Seats B-4-7 and B-4-8 are not free",
    +     "message": "Seats B-4-8 and B-4-7 are not free",
    +       "B-4-8",
    -       "B-4-8",
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
  ● POST /events/:eventId/holds › 400 INVALID_REQUEST for no seats
Tests:       3 failed, 16 passed, 19 total
```

</details>

<details><summary><code>09:34</code> Bash: Read the log of the version without ordered locks</summary>

```
S=/scratch
echo "== why 'unordered' fails"; grep -nE '^  ● ' $S/mut-unordered/test.log | awk '!x[$0]++' | cut -c1-140; grep -A14 '● .*60 users' $S/mut-unordered/test.log | grep -E '^\s+[-+]' | head; grep -A16 '● .*for no seats' $S/mut-unordered/test.log | grep -vE '^\s*$' | head -14
```
Result:

```
== why 'unordered' fails
4:  ● POST /events/:eventId/holds › R3: if any seat is taken, nothing is held and the taken seats are listed
34:  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error
57:  ● POST /events/:eventId/holds › 400 INVALID_REQUEST for no seats
  ● POST /events/:eventId/holds › 400 INVALID_REQUEST for no seats
    thrown: "Exceeded timeout of 5000 ms for a test.
    Add a timeout value to this test to increase the timeout, if this is a long-running test. See https://jestjs.io/docs/api#testname-fn-timeout."
      at _getError (node_modules/jest-circus/build/jestAdapterInit.js:1985:12)
          at Array.map (<anonymous>)
    Cause:
        thrown: "Exceeded timeout of 5000 ms for a test.
        Add a timeout value to this test to increase the timeout, if this is a long-running test. See https://jestjs.io/docs/api#testname-fn-timeout."
          134 |     ['nothing at all', undefined],
          135 |     ['a character that Postgres cannot store', ['A-1-1\u0000']],
        > 136 |   ])('400 INVALID_REQUEST for %s', async (_, seatIds) => {
              |     ^
          137 |     const reply = await hold('sara', seatIds);
```

</details>

<details><summary><code>09:34</code> Bash: Run the hold and T1 tests 20 times in random order and look for hidden errors</summary>

```
since=$(date -u +%Y-%m-%dT%H:%M:%SZ); s=$(date +%s)
docker compose run --rm --no-deps test sh -c 'for i in $(seq 1 20); do npx jest --runInBand --randomize test/holds test/t1 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -vE 'Container|Network' | sort | uniq -c
echo "took $(( $(date +%s)-s ))s"
echo "== errors Postgres logged during those 20 runs"; docker compose logs postgres --since $since --no-log-prefix 2>&1 | grep -cE 'ERROR|FATAL|deadlock'
echo "== errors the APIs logged"; docker compose logs api-1 api-2 --since $since --no-log-prefix 2>&1 | grep -c ERROR
```
Result:

```
     20 Tests:       19 passed, 19 total
took 15s
== errors Postgres logged during those 20 runs
0
== errors the APIs logged
0
```

</details>

**AI, 09:34:**

20 out of 20 runs passed, with no errors logged by Postgres or the APIs. I still need the exact reason the "unordered" version failed.

<details><summary><code>09:34</code> Bash: Confirm that unordered locks deadlock, then remove my temporary copies</summary>

```
sed -n '34,46p' /scratch/mut-unordered/test.log; cd /scratch && docker run -d --rm --name seat-spec-check -e POSTGRES_PASSWORD=x postgres:16-alpine >/dev/null && for i in $(seq 1 60); do docker exec seat-spec-check pg_isready -h 127.0.0.1 -U postgres -q && break; sleep 0.3; done
Q() { docker exec -i seat-spec-check psql -U postgres -At "$@" 2>&1; }
Q -qc "create table s(id text primary key); insert into s values ('A-1-1'),('A-1-2')"
for mode in "one by one, in the user's order" "ordered by id"; do echo "== $mode"
t() { if [ "$mode" = "ordered by id" ]; then Q -q <<SQL
BEGIN; SELECT '$1 locked '||id FROM s WHERE id IN ('$2','$3') ORDER BY id FOR UPDATE; SELECT pg_sleep(0.4); COMMIT;
SQL
else Q -q <<SQL
BEGIN; SELECT '$1 locked '||id FROM s WHERE id='$2' FOR UPDATE; SELECT pg_sleep(0.4); SELECT '$1 locked '||id FROM s WHERE id='$3' FOR UPDATE; COMMIT;
SQL
fi; }
t sara A-1-1 A-1-2 & t omar A-1-2 A-1-1 & wait; done | grep -E '==|locked|deadlock detected'; docker stop seat-spec-check >/dev/null
rm -rf mut-* fresh-clone; docker ps -a --format '{{.Names}}' | grep -cE 'seat-broken|seat-spec'; docker volume ls -q | grep -c seat-broken
```
Result:

```
  ● POST /events/:eventId/holds › R3: 60 users want overlapping seats, and nobody gets part of a request or a server error

    thrown: "Exceeded timeout of 5000 ms for a test.
    Add a timeout value to this test to increase the timeout, if this is a long-running test. See https://jestjs.io/docs/api#testname-fn-timeout."

      at _getError (node_modules/jest-circus/build/jestAdapterInit.js:1985:12)
          at Array.map (<anonymous>)

    Cause:
        thrown: "Exceeded timeout of 5000 ms for a test.
        Add a timeout value to this test to increase the timeout, if this is a long-running test. See https://jestjs.io/docs/api#testname-fn-timeout."

          115 |   });
== one by one, in the user's order
omar locked A-1-2
sara locked A-1-1
ERROR:  deadlock detected
DETAIL:  Process 99 waits for ShareLock on transaction 733; blocked by process 98.
Process 98 waits for ShareLock on transaction 732; blocked by process 99.
sara locked A-1-2
== ordered by id
omar locked A-1-1
omar locked A-1-2
sara locked A-1-1
sara locked A-1-2
1
0
```

</details>

<details><summary><code>09:34</code> Bash: Run the full suite and type check on the committed code, then stop my containers</summary>

```
L=/scratch
docker ps -a --format '{{.Names}}' | grep -E 'seat-broken|seat-spec' || echo "no leftover temporary containers"
docker compose build -q test >/dev/null 2>&1
(docker compose run --rm --no-deps test npm run typecheck >$L/types.log 2>&1; echo "typecheck exit $?" >>$L/types.log) &
docker compose run --rm --no-deps test npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites|Tests):?'; wait; tail -1 $L/types.log
docker compose --profile test down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"
git status --short; git log --oneline production..HEAD; wc -l server/src/create-hold.ts | cut -d' ' -f1
grep -nE '// [123]\. |FOR UPDATE|ON CONFLICT|clock_timestamp' server/src/create-hold.ts | cut -c1-110; grep -n 'MAX_SEATS' server/src/rules.ts
```
Result:

```
no leftover temporary containers
PASS test/holds.test.ts
PASS test/schema.test.ts
PASS test/events.test.ts
PASS test/consistency.test.ts
PASS test/health.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
Test Suites: 7 passed, 7 total
Tests:       53 passed, 53 total
typecheck exit 2
my containers left: 0
?? TASK.md
55ca514 Hold seats: all or nothing, one active hold per user
7b82a40 Add failing tests for holds: T1, R2, R3 and R4
cf4b610 Add the event, the seat map, the user header and one error format
6d987ef Add failing tests for the event, the seat map and the user header
85
20:    // 1. Lock. Requests for the same seat now wait here, one behind the other.
23:      `SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`,
33:    // 2. Check. This must come after the lock. The same user may have taken these seats while we waited.
42:    // 3. Write. If the same user is getting other seats at this moment, this waits for that request
47:       FROM (SELECT clock_timestamp() AS now) AS clock
48:       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
1 matches in 1 files:

server/src/rules.ts:3:export const MAX_SEATS_PER_HOLD = 6;
```

</details>

**AI, 09:34:**

The type check fails, so CI would have failed too. The tests don't catch this because Jest only strips the types. Looking at the errors now.

<details><summary><code>09:34</code> Bash: Show the type errors and the code they point to</summary>

```
grep -E 'TS[0-9]+' /scratch/types.log; cd /project/server && sed -n '1,12p' src/create-event.ts && grep -n 'query<\|query(' node_modules/typeorm/entity-manager/EntityManager.d.ts && sed -n '15,28p' test/support/db.ts
```
Result:

```
test/support/db.ts(18,7): error TS2322: Type '(sql: string, values?: unknown[]) => Promise<any[]>' is not assignable to type '<T = any>(query: string, parameters?: any[] | ObjectLiteral | undefined) => Promise<T>'.
import type { EntityManager } from 'typeorm';

/** Anything that can run SQL: a TypeORM transaction, or the plain connection the tests use. */
type Db = Pick<EntityManager, 'query'>;

export interface NewEvent {
  id: string;
  name: string;
  /** Local time at the venue, for example "2027-06-20 20:00". */
  localStart: string;
  timezone: string;
}
1 matches in 1 files:

77:0:string, parameters?: any[] | ObjectLiteral): Promise<T>;
export async function newEvent(db: Pool): Promise<string> {
  const id = uniqueId('test');
  await createEvent(
    { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows },
    { id, name: 'Test event', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' },
  );
  return id;
}
```

</details>

<details><summary><code>09:35</code> Bash: Make the test image check types, confirm it catches the error, fix it, and rerun everything</summary>

```
cd /project && python3 - <<'EOF'
p='server/Dockerfile'; s=open(p).read()
old="""FROM build AS test
COPY test ./test
"""; assert s.count(old)==1
open(p,'w').write(s.replace(old,"""FROM build AS test
COPY test ./test
# Jest doesn't check types, so do it here. A type error then stops the tests from running.
RUN npm run typecheck
"""))
p='.github/workflows/ci.yml'; s=open(p).read()
old="""      - name: Check types
        run: docker compose run --rm --build --no-deps test npm run typecheck
"""; assert s.count(old)==1
open(p,'w').write(s.replace(old,"").replace("      - name: Run the tests\n","      - name: Check types and run the tests\n"))
EOF
echo "== before the fix"; docker compose build test >/scratch/b.log 2>&1; echo "build exit $?"; grep -oE 'error TS[0-9]+' /scratch/b.log | sort -u
python3 - <<'EOF'
p='server/src/create-event.ts'; s=open(p).read()
s=s.replace("import type { EntityManager } from 'typeorm';\n\n","").replace("type Db = Pick<EntityManager, 'query'>;","interface Db {\n  query(sql: string, values?: unknown[]): Promise<any[]>;\n}")
open(p,'w').write(s)
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 4. Code with a type error was committed

- **What was wrong:** In phase 2, the type of `createEvent`'s database parameter didn't match what the tests passed in. All tests passed, because Jest removes types without checking them. The error stayed in four commits, and CI would have failed.
- **How it was found:** The AI ran the separate type check at the end of the phase, after the tests had passed.
- **Fix:** Corrected the type. The type check now runs while the test image is built, so `npm test` can't start with a type error.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
echo "== after the fix"; docker compose up -d --build --wait proxy worker-1 worker-2 >/scratch/up.log 2>&1; echo "up exit $?"
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites|Tests):?|error TS'
git add -A server .github AI_MISTAKES.md && git commit -q -m "Fix a type error and check types before the tests run

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
docker compose --profile test down -v >/dev/null 2>&1; git status --short; git log --oneline | head -2; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"
```
Result:

```
== before the fix
build exit 1
error TS2322
== after the fix
up exit 0
PASS test/holds.test.ts
PASS test/schema.test.ts
PASS test/events.test.ts
PASS test/consistency.test.ts
PASS test/health.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
Test Suites: 7 passed, 7 total
Tests:       53 passed, 53 total
?? TASK.md
5d4d29b Fix a type error and check types before the tests run
55ca514 Hold seats: all or nothing, one active hold per user
my containers left: 0
```

</details>

<details><summary><code>09:35</code> Bash: Add the 6-seat test, prove it fails with a limit of 5, restore the limit, and rerun everything</summary>

```
python3 - <<'EOF'
p='server/test/holds.test.ts'; s=open(p,encoding='utf-8').read()
old="  test('R4: the hold expires exactly"; assert s.count(old)==1
s=s.replace(old,"""  test('201: accepts 6 seats, the most allowed', async () => {
    const reply = await hold('sara', ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6']);
    expect(reply.status).toBe(201);
    expect(reply.body.seatIds).toHaveLength(6);
  });

"""+old); open(p,'w',encoding='utf-8').write(s)
EOF
L=/scratch
sed -i 's/MAX_SEATS_PER_HOLD = 6/MAX_SEATS_PER_HOLD = 5/' server/src/rules.ts && docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1 && docker compose build -q test >/dev/null 2>&1; echo "== limit changed to 5"; docker compose run --rm --no-deps test npx jest test/holds 2>&1 | grep -E '●.*›|^Tests:' | sort -u
sed -i 's/MAX_SEATS_PER_HOLD = 5/MAX_SEATS_PER_HOLD = 6/' server/src/rules.ts && git diff --stat && docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "== limit back to 6"; npm test 2>&1 | grep -E '^(FAIL|Test Suites|Tests):?|error TS'
git commit -qam "Test that 6 seats are accepted

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; docker compose --profile test down -v >/dev/null 2>&1; git status --short; git log --oneline | head -1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"
```
Result:

```
== limit changed to 5
  ● POST /events/:eventId/holds › 201: accepts 6 seats, the most allowed
Tests:       1 failed, 18 passed, 19 total
 server/test/holds.test.ts | 6 ++++++
 1 file changed, 6 insertions(+)
== limit back to 6
FAIL test/health.test.ts
Test Suites: 1 failed, 6 passed, 7 total
Tests:       1 failed, 53 passed, 54 total
?? TASK.md
0d1a20d Test that 6 seats are accepted
my containers left: 0
```

</details>

<details><summary><code>09:35</code> Bash: Run the health tests 20 times on a settled stack, then test the proxy right after the APIs are recreated</summary>

```
L=/scratch
docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"
ip() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' seat-booking-api-$1-1; }
echo "== A. 20 runs of the health tests on a settled stack"
sleep 6; docker compose run --rm --no-deps test sh -c 'for i in $(seq 1 20); do npx jest test/health 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -E 'Tests|●' | sort | uniq -c
echo "== B. recreate the API containers, then ask the proxy at once, 5 times"
for n in 1 2 3 4 5; do
 b="$(ip 1) $(ip 2)"; docker compose up -d --no-deps --force-recreate --wait api-1 api-2 >/dev/null 2>&1
 r=$(for i in $(seq 1 8); do curl -s -m 5 -w ' %{http_code}' localhost:8080/health | sed -E 's/.*"instance":"([^"]+)".* ([0-9]+)$/\1:\2/; s/<.*//' | tr '\n' ' '; done)
 echo "[$b] -> [$(ip 1) $(ip 2)] $r"; done
docker compose logs proxy --no-log-prefix 2>&1 | grep -E '\[(error|warn)\]' | sed -E 's/.*(\[(error|warn)\])/\1/' | cut -c1-190 | sort | uniq -c | sort -rn | head -5
```
Result:

```
up exit 0
== A. 20 runs of the health tests on a settled stack
      2   ● GET /health when a service goes down › Redis down: still 200, and only Redis is down
      2 Tests:       1 failed, 3 passed, 4 total
     18 Tests:       4 passed, 4 total
== B. recreate the API containers, then ask the proxy at once, 5 times
[172.24.0.5 172.24.0.7] -> [172.24.0.7 172.24.0.5] api-1:200api-2:200api-1:200api-2:200api-1:200api-2:200api-1:200api-2:200
[172.24.0.7 172.24.0.5] -> [172.24.0.7 172.24.0.5]         502        502        502        502        502        502        502        502
[172.24.0.7 172.24.0.5] -> [172.24.0.7 172.24.0.5]         502        502        502        502        502        502        502        502
[172.24.0.7 172.24.0.5] -> [172.24.0.7 172.24.0.5]         502        502        502        502        502        502        502        502
[172.24.0.7 172.24.0.5] -> [172.24.0.7 172.24.0.5]         502        502        502        502        502        502        502        502
      1 [warn] 26#26: *101 upstream server temporarily disabled while connecting to upstream, client: 127.0.0.1, server: , request: "GET /health HTTP/1.1", upstream: "http://172.24.0.7:3000/health",
      1 [warn] 26#26: *101 upstream server temporarily disabled while connecting to upstream, client: 127.0.0.1, server: , request: "GET /health HTTP/1.1", upstream: "http://172.24.0.5:3000/health",
      1 [warn] 25#25: *85 upstream server temporarily disabled while connecting to upstream, client: 127.0.0.1, server: , request: "GET /health HTTP/1.1", upstream: "http://172.24.0.7:3000/health", 
      1 [warn] 25#25: *85 upstream server temporarily disabled while connecting to upstream, client: 127.0.0.1, server: , request: "GET /health HTTP/1.1", upstream: "http://172.24.0.5:3000/health", 
      1 [error] 28#28: *129 no live upstreams while connecting to upstream, client: 172.24.0.1, server: , request: "GET /health HTTP/1.1", upstream: "http://api/health", host: "localhost:8080"
```

</details>

<details><summary><code>09:36</code> Bash: Capture what the flaky test received, and measure whether the API answers before Redis is connected</summary>

```
docker compose run --rm --no-deps test sh -c 'for i in $(seq 1 40); do npx jest test/health -t "goes down" > /tmp/o 2>&1 || { grep -E "^\s+[-+] |> [0-9]+ \|" /tmp/o | head -6; echo ---; }; done' 2>&1 | grep -vE 'Container|Network' | sort | uniq -c
echo "== how long after 'API ready' does Redis become ready? (20 starts)"
docker compose exec -T -e PORT=4200 -e INSTANCE=probe api-1 node -e "
const {spawn}=require('child_process');
(async()=>{ const seen={};
for(let i=0;i<20;i++){ const p=spawn('node',['dist/api.js'],{stdio:['ignore','pipe','ignore']});
 for await (const l of p.stdout) if(String(l).includes('API ready')) break;
 const first=(await (await fetch('http://127.0.0.1:4200/health')).json()).redis; seen[first]=(seen[first]??0)+1;
 p.kill(); await new Promise(r=>p.once('exit',r)); }
console.log('first answer after API ready -> redis:',seen)})()"
```
Result:

```
      4 ---
      4     > 44 |     expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
      4     - Expected  - 1
      4     + Received  + 1
      4     +     "redis": "down",
      4     -     "redis": "up",
== how long after 'API ready' does Redis become ready? (20 starts)
first answer after API ready -> redis: { up: 20 }
```

</details>

<details><summary><code>09:38</code> Bash: Write a test that always shows the startup race, fix the API and the proxy, then run the health tests 60 times</summary>

```
python3 - <<'EOF'
p='server/test/support/breakable-link.ts'; s=open(p).read()
s=s.replace("""/** A network link to a real service that a test can cut, to act out that service going down. */
export async function openLink(host: string, port: number) {""","""/**
 * A network link to a real service that a test can cut, to act out that service going down.
 * `delay` makes connecting take longer, in milliseconds.
 */
export async function openLink(host: string, port: number, delay = 0) {""")
old=s[s.index("  const server = createServer((client) => {\n    const upstream = connect(port, host);\n"):s.index("    for (const [from, to] of [")]
s=s.replace(old,"""  const server = createServer(async (client) => {
    if (delay > 0) await pause(delay);
    const upstream = connect(port, host);
""").replace("from 'node:net';\n","from 'node:net';\nimport { setTimeout as pause } from 'node:timers/promises';\n")
open(p,'w').write(s)
p='server/test/health.test.ts'; s=open(p).read()
a=s.index("describe('GET /health when a service goes down'")
s=s[:a]+"""describe('an API with its own links to Postgres and Redis', () => {
  const url = 'http://127.0.0.1:4100';
  let api: ChildProcess;
  let postgres: Awaited<ReturnType<typeof openLink>>;
  let redis: Awaited<ReturnType<typeof openLink>>;

  async function open(redisDelay = 0) {
    postgres = await openLink('postgres', 5432);
    redis = await openLink('redis', 6379, redisDelay);
  }

  async function startApi() {
    api = spawn('node', ['dist/api.js'], {
      env: {
        ...process.env,
        PORT: '4100',
        INSTANCE: 'api-test',
        DATABASE_URL: `postgres://seats:seats@127.0.0.1:${postgres.port}/seats`,
        REDIS_URL: `redis://127.0.0.1:${redis.port}`,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    for await (const line of api.stdout!) if (String(line).includes('API ready')) break;
  }

  afterEach(async () => {
    if (api.exitCode === null && api.signalCode === null) {
      api.kill();
      await once(api, 'exit');
    }
    await Promise.all([postgres.cut(), redis.cut()]);
  });

  test('is only ready once Redis is connected, even when that is slow', async () => {
    await open(300);
    await startApi();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('starts without Redis', async () => {
    await open();
    await redis.cut();
    await startApi();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Redis goes down', async () => {
    await open();
    await startApi();
    await redis.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Postgres goes down', async () => {
    await open();
    await startApi();
    await postgres.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
"""
open(p,'w').write(s)
EOF
docker compose build -q test 2>&1 | grep -E 'TS[0-9]'
echo "== before the fix, 5 runs"; docker compose run --rm --no-deps test sh -c 'for i in 1 2 3 4 5; do npx jest test/health --verbose 2>&1 | grep -E "✓|✕"; done' 2>&1 | grep -E '✓|✕' | sed -E 's/ \([0-9.]+ m?s\)//' | sort | uniq -c
git add server && git commit -q -m "Add a failing test: the API is ready before Redis is connected

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
python3 - <<'EOF'
p='server/src/connections.module.ts'; s=open(p).read()
s=s.replace("import { Global,","import { once } from 'node:events';\nimport { Global,").replace("function connectRedis(): Redis {","async function connectRedis(): Promise<Redis> {")
old="  return redis;\n"; assert s.count(old)==1
s=s.replace(old,"""  // Wait for the first connection, so the first requests don't find Redis missing.
  // If Redis is down, start without it. It keeps trying to connect.
  await once(redis, 'ready').catch(() => {});
  return redis;
""")
open(p,'w').write(s)
p='proxy/default.conf'; s=open(p).read()
s=s.replace("""# Ask Docker's DNS again every 5 seconds, so a rebuilt API container is found at its new address.
resolver 127.0.0.11 valid=5s ipv6=off;""","""# Ask Docker's DNS again every second, so a rebuilt API container is found at its new address.
resolver 127.0.0.11 valid=1s ipv6=off;""")
s=s.replace("""    server api-1:3000 resolve;
    server api-2:3000 resolve;""","""    # max_fails=0: try both every time. By default nginx ignores a server for 10 seconds after
    # one failed connection, so restarting both APIs would leave nobody to answer.
    server api-1:3000 resolve max_fails=0;
    server api-2:3000 resolve max_fails=0;""").replace("        proxy_pass http://api;\n","        proxy_pass http://api;\n        proxy_connect_timeout 1s;\n")
open(p,'w').write(s)
EOF
docker compose up -d --build --wait proxy worker-1 worker-2 >/scratch/up.log 2>&1; docker compose up -d --force-recreate --no-deps --wait proxy >/dev/null 2>&1; docker compose build -q test 2>&1 | grep -E 'TS[0-9]'
echo "== after the fix, 60 runs (4 containers side by side)"; for c in 1 2 3 4; do docker compose run --rm --no-deps test sh -c 'for i in $(seq 1 15); do npx jest test/health 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -E 'Tests|●' & done | sort | uniq -c; wait
echo "== proxy right after both APIs are recreated, 5 times"
for n in 1 2 3 4 5; do docker compose up -d --no-deps --force-recreate --wait api-1 api-2 >/dev/null 2>&1; for i in $(seq 1 8); do curl -s -m 5 -o /dev/null -w '%{http_code} ' localhost:8080/health; done; echo; done
```
Result:

```
== before the fix, 5 runs
      5     ✓ is answered by both API instances
      5     ✕ is only ready once Redis is connected, even when that is slow
      5     ✓ shows that the database and Redis are up
      5     ✓ starts without Redis
      5     ✓ stays up when Postgres goes down
      5     ✓ stays up when Redis goes down
== after the fix, 60 runs (4 containers side by side)
     60   ● an API with its own links to Postgres and Redis › is only ready once Redis is connected, even when that is slow
     60 Tests:       1 failed, 5 passed, 6 total
== proxy right after both APIs are recreated, 5 times
200 200 200 200 200 200 200 200 
200 200 200 200 200 200 200 200 
200 200 200 200 200 200 200 200 
200 200 200 200 200 200 200 200 
200 200 200 200 200 200 200 200
```

</details>

<details><summary><code>09:39</code> Bash: Measure how ioredis reacts to slow connections with our 250 ms limit</summary>

```
cat > /scratch/probe.js <<'EOF'
const net=require('net'); const Redis=require('ioredis');
async function tryDelay(delay){ const srv=net.createServer(async c=>{ await new Promise(r=>setTimeout(r,delay)); const u=net.connect(6379,'redis'); c.pipe(u); u.pipe(c); c.on('error',()=>{}); u.on('error',()=>{}); });
 await new Promise(r=>srv.listen(0,r)); const t=Date.now(); const r=new Redis({port:srv.address().port,host:'127.0.0.1',enableOfflineQueue:false,commandTimeout:250});
 const first=await new Promise(res=>{r.once('ready',()=>res('ready'));r.once('error',e=>res('error: '+e.message))}); console.log(`delay ${delay} ms -> first event after ${Date.now()-t} ms: ${first}`); r.disconnect(); srv.close(); }
(async()=>{for(const d of [0,100,200,300]) await tryDelay(d); process.exit()})()
EOF
docker compose run --rm --no-deps -T test sh -c 'cat > probe.js && node probe.js' < /scratch/probe.js 2>&1 | grep delay
```
Result:

```
delay 0 ms -> first event after 7 ms: ready
delay 100 ms -> first event after 102 ms: ready
delay 200 ms -> first event after 201 ms: ready
delay 300 ms -> first event after 252 ms: error: Command timed out
```

</details>

<details><summary><code>09:39</code> Bash: Correct the test, prove it fails on the old code, then run the fixed version 100 times</summary>

```
python3 - <<'EOF'
p='server/test/health.test.ts'; s=open(p).read()
s=s.replace("    await open(300);\n","    await open(100); // slow, but under the 250 ms after which a Redis command counts as failed\n"); assert "open(100)" in s
open(p,'w').write(s)
p='server/src/connections.module.ts'; s=open(p).read(); line="  await once(redis, 'ready').catch(() => {});\n"; assert s.count(line)==1
open('/scratch/conn.good','w').write(s); open(p,'w').write(s.replace(line,"  void once;\n"))
EOF
docker compose build -q test 2>&1 | grep -E 'TS[0-9]'; echo "== old behaviour, 5 runs"; docker compose run --rm --no-deps test sh -c 'for i in 1 2 3 4 5; do npx jest test/health 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -E 'Tests|●' | sort | uniq -c
cp /scratch/conn.good server/src/connections.module.ts; docker compose build -q test 2>&1 | grep -E 'TS[0-9]'
echo "== fixed, 100 runs (4 containers side by side)"; for c in 1 2 3 4; do docker compose run --rm --no-deps test sh -c 'for i in $(seq 1 25); do npx jest test/health 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -E 'Tests|●' & done | sort | uniq -c; wait
git diff server/src proxy | grep -E '^[-+][^-+]'
```
Result:

```
== old behaviour, 5 runs
      5   ● an API with its own links to Postgres and Redis › is only ready once Redis is connected, even when that is slow
      1   ● an API with its own links to Postgres and Redis › stays up when Postgres goes down
      4 Tests:       1 failed, 5 passed, 6 total
      1 Tests:       2 failed, 4 passed, 6 total
== fixed, 100 runs (4 containers side by side)
    100 Tests:       6 passed, 6 total
-# Ask Docker's DNS again every 5 seconds, so a rebuilt API container is found at its new address.
-resolver 127.0.0.11 valid=5s ipv6=off;
+# Ask Docker's DNS again every second, so a rebuilt API container is found at its new address.
+resolver 127.0.0.11 valid=1s ipv6=off;
-    server api-1:3000 resolve;
-    server api-2:3000 resolve;
+    # max_fails=0: try both every time. By default nginx ignores a server for 10 seconds after
+    # one failed connection, so restarting both APIs would leave nobody to answer.
+    server api-1:3000 resolve max_fails=0;
+    server api-2:3000 resolve max_fails=0;
+        proxy_connect_timeout 1s;
+import { once } from 'node:events';
-function connectRedis(): Redis {
+async function connectRedis(): Promise<Redis> {
+  // Wait for the first connection, so the first requests don't find Redis missing.
+  // If Redis is down, start without it. It keeps trying to connect.
+  await once(redis, 'ready').catch(() => {});
```

</details>

**AI, 09:40:**

The new test fails 5 out of 5 times on the old code, and the fixed version passed 100 out of 100. I'm logging both mistakes, then running the full suite 10 times in random order on the final code.

<details><summary><code>09:40</code> Bash: Log the mistakes, commit, run the full suite 10 times in random order, then stop my containers</summary>

```
python3 - <<'EOF'
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 5. The API said it was ready before Redis was connected

- **What was wrong:** In phase 1, the API started answering requests while its Redis connection was still being made. For a moment, `/health` said Redis was down. Once the rate limit exists, the first requests after a restart would have skipped it.
- **How it was found:** A health test failed once at the end of phase 2, and the AI looked for the cause instead of running it again. It failed in about 1 of 10 runs, so phase 1 was reported as passing with this problem in it. The AI's first guess, the proxy, was wrong.
- **Fix:** The API waits for the first Redis connection, or starts without Redis if it is down. A new test slows the connection down, so it fails every time on the old code. The first version of that test was also wrong: its delay was longer than our own Redis time limit.

## 6. The proxy could answer 502 for several seconds after both APIs restarted

- **What was wrong:** The proxy kept nginx's default, which ignores a server for 10 seconds after one failed connection. After both APIs were recreated, every request could fail even though both were healthy again.
- **How it was found:** While looking for the cause of mistake 5, by recreating both APIs and asking the proxy right away.
- **Fix:** nginx now tries both servers every time (`max_fails=0`), gives up on a connection after 1 second, and looks up addresses every second. There is no automated test for this, only the manual check: 40 of 40 requests succeeded.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
git add server proxy AI_MISTAKES.md && git commit -q -m "Wait for Redis before the API is ready, and stop the proxy from ignoring healthy APIs

Found through a health test that failed about 1 run in 10.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
L=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"
docker compose run --rm --build test sh -c 'for i in $(seq 1 10); do npm test -- --randomize 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -E 'Tests:|●' | sort | uniq -c
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites|Tests):?|error TS'
docker compose --profile test down -v >/dev/null 2>&1; git status --short; git log --oneline production..HEAD; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"; grep -n "FOR UPDATE\|ON CONFLICT\|activeHold = " server/src/create-hold.ts | cut -c1-80; grep -n HOLD_MINUTES server/src/rules.ts
```
Result:

```
up exit 0
     10 Tests:       56 passed, 56 total
PASS test/holds.test.ts
PASS test/schema.test.ts
PASS test/events.test.ts
PASS test/health.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
Test Suites: 7 passed, 7 total
Tests:       56 passed, 56 total
?? TASK.md
99df876 Wait for Redis before the API is ready, and stop the proxy from ignoring healthy APIs
a8a9ce5 Add a failing test: the API is ready before Redis is connected
0d1a20d Test that 6 seats are accepted
5d4d29b Fix a type error and check types before the tests run
55ca514 Hold seats: all or nothing, one active hold per user
7b82a40 Add failing tests for holds: T1, R2, R3 and R4
cf4b610 Add the event, the seat map, the user header and one error format
6d987ef Add failing tests for the event, the seat map and the user header
my containers left: 0
23:      `SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDE
34:    const activeHold = await tx.query(
48:       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
4:export const HOLD_MINUTES = 10;
```

</details>

**AI, 09:41:**

**Phase 2 is done and waiting for your review**, on the `phase-2-holds` branch. Holds work and T1 passes. I also have to correct my Phase 1 report: one health test was flaky, and I'd missed it.

##### Test output

```
PASS test/holds.test.ts
PASS test/schema.test.ts
PASS test/events.test.ts
PASS test/health.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
Tests:       56 passed, 56 total
```

The full suite then passed 10 out of 10 times in random order.

**What you can call now:** `GET /events/:id`, `GET /events/:id/seats` and `POST /events/:id/holds`. Arabic names work from both the browser and curl.

##### The riskiest code: `server/src/create-hold.ts`

1. **Lock** the seats (line 23), always in id order. Everyone who wants the same seat now waits in line.
2. **Check** for an active hold (line 34), then whether every seat is free. Nothing has been written yet, so a refusal leaves nothing behind (R3).
3. **Write** the hold (line 48). If the same user is getting other seats at that moment, this inserts nothing (R2).

T1 locks the seat itself, waits until all 20 API database connections are stuck behind it, then lets go.

##### Proof that the tests can fail

I broke one protection at a time in separate copies:

| What I broke | What happened |
|---|---|
| No seat lock | 19 server errors; the unique index still stopped double booking |
| No seat lock and no unique index | **20 people got the same seat** |
| No `ON CONFLICT` | Server errors instead of `ACTIVE_HOLD_EXISTS` |
| Checking for a hold before locking | The user's own hold was reported as someone else's |
| Locking in the user's order | Deadlocks |

##### Mistakes I made, all fixed and in `AI_MISTAKES.md`

- **Flaky health test:** the API said it was ready before Redis was connected, so the test failed about 1 run in 10. In Phase 5, this would have let the first requests skip the rate limit. The fixed version passed 100 out of 100 runs.
- **Proxy:** after both APIs restarted, it could return 502s for several seconds. I checked this fix by hand; there's no automated test for it.
- **Type error:** it sat in four commits, because Jest doesn't check types. `npm test` now checks them first.

`★ Insight ─────────────────────────────────────`
- The locks give the right answer, and the unique index prevents the disaster. The first two rows of the table show why we need both.
- The flaky test turned out to be a real bug in the API. Rerunning it until it passed would have hidden that.
`─────────────────────────────────────────────────`

##### Known gaps

- **Holds never end yet.** Confirm, cancel and expiry come in Phase 3, along with `/me`. Until then, a user is stuck with their first hold.
- **No rate limit or `Idempotency-Key`** until Phases 5 and 6.
- **T1 overlap:** 20 requests compete inside Postgres at once; the other 180 wait inside the APIs.

**Practice for the interview (optional):** change `HOLD_MINUTES` to 5 in `server/src/rules.ts:4`. Before running `npm test`, predict which test will fail and why.

Do you approve Phase 2, so I can merge `phase-2-holds` into `production` and start Phase 3 (confirm, cancel, expiry and T2)?

## User, 09:44

> Approve Phase 2, merge it and start Phase 3

**AI, 09:45:**

Merged next. Phase 3 is where R5 is decided. I'm writing the failing tests first: confirm, cancel, expiry, `/me` and T2. T2 uses the real API and the real workers, and it runs the race before, around and after the expiry time.

<details><summary><code>09:46</code> Bash: Merge Phase 2, write the failing tests for confirm, cancel, expiry, /me and T2, and watch them fail</summary>

```
git switch -q production && git merge -q --no-ff phase-2-holds -m "Merge phase 2: hold seats (T1, R2, R3, R4)" && git switch -q -c phase-3-confirm-cancel-expire && git log --oneline --graph | head -2
(cd server && npm i --silent --no-audit --no-fund --save-exact bullmq@6.9.2 && node -e "console.log('bullmq', require('./package.json').dependencies.bullmq)")
cat > server/src/queue.ts <<'EOF'
/** The BullMQ queue. A job only carries an id. What has to happen is decided from Postgres. */
export const QUEUE = 'seats';
export const EXPIRE_HOLD = 'expire-hold';
EOF
cat > server/test/support/wait.ts <<'EOF'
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
EOF
python3 - <<'EOF'
p='server/test/support/gate.ts'; s=open(p).read()
i=s.index("/** Waits until each named service")
s=s[:i]+"""/**
 * Waits until services have at least this many transactions blocked on a lock.
 * A name also matches as a beginning: 'worker' counts worker-1 and worker-2 together.
 */
export async function waitUntilBlocked(db: Pool, expected: Record<string, number>): Promise<void> {
  await waitUntil(`blocked transactions ${JSON.stringify(expected)}`, async () => {
    const { rows } = await db.query(
      `SELECT application_name AS name FROM pg_stat_activity WHERE wait_event_type = 'Lock'`,
    );
    const blocked = rows.map((row) => row.name as string);
    const done = Object.entries(expected).every(
      ([name, count]) => blocked.filter((service) => service.startsWith(name)).length >= count,
    );
    return { done, saw: blocked };
  });
}
"""
s=s.replace("import { setTimeout as pause } from 'node:timers/promises';\nimport type { Pool } from 'pg';\n","import type { Pool } from 'pg';\nimport { waitUntil } from './wait';\n")
open(p,'w').write(s)
EOF
cat > server/test/support/holds.ts <<'EOF'
import type { Pool } from 'pg';
import { PROXY, send } from './api';
import { waitUntil } from './wait';

export const hold = (eventId: string, user: string, seatIds: string[], api = PROXY) =>
  send('POST', `${api}/events/${eventId}/holds`, { user, body: { seatIds } });
export const confirm = (holdId: string, user: string, api = PROXY) =>
  send('POST', `${api}/holds/${holdId}/confirm`, { user });
export const cancel = (holdId: string, user: string, api = PROXY) =>
  send('DELETE', `${api}/holds/${holdId}`, { user });
export const me = async (user: string) => (await send('GET', `${PROXY}/me`, { user })).body;

export async function seatStatus(eventId: string, seatId: string, user = 'somebody'): Promise<string> {
  const { body } = await send('GET', `${PROXY}/events/${eventId}/seats`, { user });
  return body.find((seat: any) => seat.seatId === seatId).status;
}

/** SQL that moves a hold in time, so that it expires `$2` milliseconds from now. */
export const MOVE_EXPIRY = `
  UPDATE holds SET expires_at = moved.at, created_at = moved.at - interval '10 minutes'
  FROM (SELECT clock_timestamp() + $2 * interval '1 millisecond' AS at) AS moved WHERE id = $1`;

export async function holdStatus(db: Pool, holdId: string): Promise<string> {
  return (await db.query(`SELECT status FROM holds WHERE id = $1`, [holdId])).rows[0].status;
}

export function waitUntilEnded(db: Pool, holdId: string): Promise<void> {
  return waitUntil('the hold to end', async () => {
    const status = await holdStatus(db, holdId);
    return { done: status !== 'active', saw: status };
  });
}
EOF
cat > server/test/confirm-cancel.test.ts <<'EOF'
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { API_1, API_2, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';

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
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

function expectError(reply: Reply, status: number, code: string) {
  expect({ status: reply.status, body: reply.body }).toEqual({
    status,
    body: { error: { code, message: expect.any(String) } },
  });
}

describe('POST /holds/:holdId/confirm', () => {
  test('200: turns the hold into a booking', async () => {
    const holdId = await holdSeats(sara, ['B-4-10', 'B-4-9']);
    const reply = await confirm(holdId, sara);
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ bookingId: expect.any(String), seatIds: ['B-4-9', 'B-4-10'] });
    expect(await seatStatus(eventId, 'B-4-9', sara)).toBe('booked');
    expect(await me(sara)).toMatchObject({
      activeHold: null,
      bookings: [{ bookingId: reply.body.bookingId, seatIds: ['B-4-9', 'B-4-10'] }],
    });
  });

  test('the user can hold other seats after confirming', async () => {
    await confirm(await holdSeats(sara, ['B-4-7']), sara);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(201);
  });

  test('409 HOLD_NOT_ACTIVE when it is already confirmed', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await confirm(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_NOT_ACTIVE when it was cancelled', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await cancel(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_EXPIRED after a worker expired it', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expectError(await confirm(holdId, sara), 409, 'HOLD_EXPIRED');
  });
});

describe('DELETE /holds/:holdId', () => {
  test('204: the seats are free at once, for anyone', async () => {
    const holdId = await holdSeats(sara, ['B-4-7', 'B-4-8']);
    const reply = await cancel(holdId, sara);
    expect(reply.status).toBe(204);
    expect(reply.body).toBeUndefined();
    expect((await hold(eventId, 'omar', ['B-4-7'])).status).toBe(201);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(201);
  });
[... 221 lines cut ...]
        await waitUntilBlocked(db, { api: 1, worker: 1 });

        // Both sides wait for the hold now. Let go at the chosen moment, by the database clock.
        await gate.query(
          `SELECT pg_sleep_until(expires_at + $2 * interval '1 millisecond') FROM holds WHERE id = $1`,
          [holdId, opening],
        );
        await gate.query('COMMIT');
        reply = (await Promise.all(started)).find((result: any) => 'status' in result && 'body' in result) as any;
      } finally {
        await gate.query('ROLLBACK');
        gate.release();
      }

      await waitUntilEnded(db, holdId);
      const { rows } = await db.query(
        `SELECT h.status AS hold, s.status AS seat, (SELECT count(*)::int FROM bookings WHERE hold_id = h.id) AS bookings
         FROM holds h JOIN seats s ON s.event_id = h.event_id AND s.id = $2 WHERE h.id = $1`,
        [holdId, seatId],
      );
      const result = { run, answer: reply.body.error?.code ?? reply.status, ...rows[0] };
      if (reply.status === 200) {
        wins.confirm++;
        expect(result).toEqual({ run, answer: 200, hold: 'confirmed', seat: 'booked', bookings: 1 });
        expect(opening).toBeLessThan(20); // a confirm after the expiry time breaks R5
      } else {
        wins.expiry++;
        expect(result).toEqual({ run, answer: 'HOLD_EXPIRED', hold: 'expired', seat: 'free', bookings: 0 });
      }
    }

    process.stdout.write(`T2: the confirm won ${wins.confirm} runs, the expiry won ${wins.expiry}\n`);
    expect(wins.confirm).toBeGreaterThan(0);
    expect(wins.expiry).toBeGreaterThan(0);
    expect(await findProblems(db, eventId)).toEqual([]);
  }, 60_000);
});
EOF
L=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"; docker compose build test 2>&1 | grep -E 'TS[0-9]'
docker compose run --rm --no-deps test npx jest --runInBand test/me test/confirm test/expiry test/t2 --verbose 2>&1 | grep -E '✓|✕|^Tests:|^  +Received: |Last seen' | sed -E 's/ \([0-9.]+ m?s\)//' | sort | uniq -c | sort -rn | head -40
```
Result:

```
*   afd8e3c Merge phase 2: hold seats (T1, R2, R3, R4)
|\  
bullmq 6.9.2
up exit 0
Command did not complete within its 300s timeout and was moved to the background (ID: baekddghf). Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
```

</details>

**AI, 09:51:**

The run is hanging instead of failing. Tests that hang when something is broken are a problem in themselves, so I'm looking at what it's stuck on.

<details><summary><code>09:51</code> Bash: Inspect the hanging test container, its database sessions and its Redis connections</summary>

```
cd /project; c=$(docker ps --filter name=seat-booking-test-run --format '{{.Names}} {{.Status}}'); echo "container: ${c:-none}"
docker compose exec -T postgres psql -U seats -Atc "select application_name, state, wait_event_type, wait_event, round(extract(epoch from clock_timestamp()-xact_start)) as xact_s, left(regexp_replace(query,'\s+',' ','g'),90) from pg_stat_activity where application_name ~ '^(test|api|worker)'"
echo "--- redis clients"; docker compose exec -T redis redis-cli client list | awk '{print $2,$5,$6,$18}' | head; docker top $(echo $c | cut -d' ' -f1) -eo pid,etime,args 2>/dev/null | grep -v PID | cut -c1-110
```
Result:

```
container: seat-booking-test-run-29dfef8dd93e Up 4 minutes
api-2|idle|Client|ClientRead||SELECT 1
api-1|idle|Client|ClientRead||SELECT 1
--- redis clients
addr=172.24.0.4:45820 name= age=290 multi-mem=0
addr=172.24.0.5:53600 name= age=290 multi-mem=0
addr=172.24.0.6:35936 name= age=290 multi-mem=0
addr=172.24.0.7:56876 name= age=290 multi-mem=0
addr=172.24.0.9:57172 name=bull:c2VhdHM=:qe age=262 multi-mem=0
addr=127.0.0.1:60746 name= age=0 multi-mem=0
501389              04:42               /sbin/docker-init -- docker-entrypoint.sh npx jest --runInBand test/me
501436              04:42               npm exec jest --runInBand test/me test/confirm test/expiry test/t2 --v
501467              04:41               node /app/node_modules/.bin/jest --runInBand test/me test/confirm test
```

</details>

<details><summary><code>09:52</code> Bash: Stop my hanging test container, read what it reported, fix the leak and check that Jest now exits</summary>

```
docker stop -t 1 $(docker ps -q --filter name=seat-booking-test-run) >/dev/null; sleep 1
cat /scratch/tasks | cut -c1-170
python3 - <<'EOF'
p='server/test/expiry.test.ts'; s=open(p).read()
old="""    await events.waitUntilReady();
    const job = await queue.add(EXPIRE_HOLD, { holdId });
    await job.waitUntilFinished(events, 10_000);
    await events.close();
"""; assert s.count(old)==1
s=s.replace(old,"""    try {
      await events.waitUntilReady();
      const job = await queue.add(EXPIRE_HOLD, { holdId });
      await job.waitUntilFinished(events, 4_000);
    } finally {
      await events.close();
    }
"""); open(p,'w').write(s)
EOF
docker compose build test 2>&1 | grep -E 'TS[0-9]'; s=$(date +%s); timeout 100 docker compose run --rm --no-deps test npx jest --runInBand test/expiry 2>&1 | grep -E '●.*›|^Tests:' | sort -u; echo "expiry tests alone: exits by itself after $(( $(date +%s)-s ))s"
```
Result:

```
*   afd8e3c Merge phase 2: hold seats (T1, R2, R3, R4)
|\  
bullmq 6.9.2
up exit 0
      2     Received: 404
      2     ✕ for the unknown id not-an-id
      2     ✕ for a hold that belongs to someone else, which stays active
      2     ✕ 409 HOLD_NOT_ACTIVE when it is already confirmed
      1     Waited 10 seconds for: blocked transactions {"api":1,"worker":1}. Last seen: []
      1     ✕ the workers expire a hold whose job was lost, and its seats are free again
      1     ✕ the user can hold other seats after confirming
      1 Tests:       23 failed, 23 total
      1     ✕ shows the active hold, with its seats in order
      1     Received: undefined
      1     Received:   NaN
      1     Received: 409
      1     ✕ is empty for a new user
      1     ✕ gives the time of the database, for the countdown
      1     ✕ for the unknown id 90699275-41ac-43f2-ba5d-afa109c3377e
      1     ✕ for the unknown id 5d359288-6ff5-44c8-97fa-60e9fa5f215e
      1   ✕ confirm and cancel at the same moment: exactly one of them wins
      1     ✕ between the expiry time and the release, the hold is over but its seats still look held
      1     ✕ a new hold gets a job that runs in 10 minutes
      1     ✕ a job that runs too early changes nothing
      1     >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
      1     ✕ 50 runs: always one winner, never both and never neither
      1     ✕ 409 HOLD_NOT_ACTIVE when it was cancelled
      1     ✕ 409 HOLD_NOT_ACTIVE when its time is over
      1     ✕ 409 HOLD_EXPIRED after a worker expired it
      1     ✕ 204: the seats are free at once, for anyone
      1     ✕ 200: turns the hold into a booking

[exited with code 0]
  ● expiry › a job that runs too early changes nothing
  ● expiry › a new hold gets a job that runs in 10 minutes
  ● expiry › between the expiry time and the release, the hold is over but its seats still look held
  ● expiry › the workers expire a hold whose job was lost, and its seats are free again
Tests:       4 failed, 4 total
expiry tests alone: exits by itself after 15s
```

</details>

<details><summary><code>09:52</code> Bash: Commit the failing tests, then measure how BullMQ's add behaves while Redis is down</summary>

```
sed -i "s/test.each(\[randomUUID(), 'not-an-id'\])/test.each(['00000000-0000-4000-8000-000000000000', 'not-an-id'])/; /^import { randomUUID } from 'node:crypto';$/d" server/test/confirm-cancel.test.ts && sed -i "s|  testMatch:|  testTimeout: 15_000, // longer than waitUntil, so a failure says what it was waiting for\n  testMatch:|" server/jest.config.js && grep -n "testTimeout" server/jest.config.js && git add server && git commit -q -m "Add failing tests for confirm, cancel, expiry, /me and T2

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > /scratch/bull.js <<'EOF'
const net=require('net'); const {Queue}=require('bullmq');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run(label,opts){ const socks=new Set(); let up=true;
 const srv=net.createServer(c=>{ if(!up) return c.destroy(); const u=net.connect(6379,'redis'); socks.add(c); c.pipe(u); u.pipe(c); c.on('error',()=>{}); u.on('error',()=>{}); });
 await new Promise(r=>srv.listen(0,r)); const q=new Queue('probe-'+Date.now(),{connection:{host:'127.0.0.1',port:srv.address().port,...opts}}); let errors=0; q.on('error',()=>errors++);
 await q.waitUntilReady(); const t0=Date.now(); await q.add('a',{}); console.log(`${label}: up   -> added in ${Date.now()-t0} ms`);
 up=false; for(const s of socks) s.destroy(); await wait(50);
 const t=Date.now(); const results=await Promise.all([1,2].map(()=>Promise.race([q.add('b',{}).then(()=>'added',e=>'rejected: '+e.message.slice(0,70)),wait(3000).then(()=>'still waiting')]).then(r=>`${r} (${Date.now()-t} ms)`)));
 console.log(`${label}: down -> ${results.join(' | ')}; error events: ${errors}`);
 up=true; await wait(2500); const t2=Date.now(); console.log(`${label}: back -> ${await Promise.race([q.add('c',{}).then(()=>'added',e=>'rejected: '+e.message),wait(3000).then(()=>'still waiting')])} (${Date.now()-t2} ms), jobs in queue: ${await Promise.race([q.getWaitingCount(),wait(1000)])}`); srv.close(); }
(async()=>{ await run('default options      ',{}); await run('enableOfflineQueue=no',{enableOfflineQueue:false}); process.exit()})()
EOF
docker compose build test 2>&1 | grep -E 'TS[0-9]'; docker compose run --rm --no-deps -T test sh -c 'cat > probe.js && node probe.js' < /scratch/bull.js 2>&1 | grep -E 'up  |down|back|Error'
grep -nE "waitUntilReady|maxRetriesPerRequest" server/node_modules/bullmq/dist/cjs/classes/redis-connection.js 2>/dev/null | head -8 || ls server/node_modules/bullmq/dist
```
Result:

```
3:  testTimeout: 15_000, // longer than waitUntil, so a failure says what it was waiting for
default options      : up   -> added in 42 ms
default options      : down -> still waiting (3000 ms) | still waiting (3000 ms); error events: 3
default options      : back -> added (0 ms), jobs in queue: 4
enableOfflineQueue=no: up   -> added in 41 ms
enableOfflineQueue=no: down -> rejected: Stream isn't writeable and enableOfflineQueue options is false (1 ms) | rejected: Stream isn't writeable and enableOfflineQueue options is false (1 ms); error events: 0
enableOfflineQueue=no: back -> added (1 ms), jobs in queue: 2
14:    'BullMQ: WARNING! Your redis options maxRetriesPerRequest must be null',
17:const deprecationMessage = 'BullMQ: Your redis options maxRetriesPerRequest must be null.';
120:                this.opts.maxRetriesPerRequest = null;
167:        if (this.extraOptions.blocking && options && options.maxRetriesPerRequest) {
180:    static async waitUntilReady(client) {
274:            await RedisConnection.waitUntilReady(this._client);
500:                await RedisConnection.waitUntilReady(client);
```

</details>

<details><summary><code>09:53</code> Bash: Write confirm, cancel, expiry, the workers and /me, then run the Phase 3 tests</summary>

```
cat > server/src/end-hold.ts <<'EOF'
import type { DataSource, EntityManager } from 'typeorm';
import { ApiError } from './errors';

/**
 * The three ways a hold can end: confirm, cancel and expire.
 * Each one locks the hold first, so they run one after the other and only the first can win (R5).
 */

interface LockedHold {
  id: string;
  eventId: string;
  userId: string;
  status: 'active' | 'confirmed' | 'expired' | 'cancelled';
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

export function confirmHold(db: DataSource, holdId: string, userId: string) {
  return db.transaction(async (tx) => {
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
  });
}

export async function cancelHold(db: DataSource, holdId: string, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
    await release(tx, hold, 'cancelled');
  });
}

/** Does nothing if the hold is not overdue or has already ended, so it is safe to run early or twice. */
export async function expireHold(db: DataSource, holdId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.status !== 'active' || !hold.overdue) return;
    await release(tx, hold, 'expired');
  });
}

/** If the user's hold is overdue but no worker has noticed yet, expire it now. */
export async function expireOverdueHold(db: DataSource, eventId: string, userId: string): Promise<void> {
  const [hold] = await db.query(
    `SELECT id FROM holds
     WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
    [eventId, userId],
  );
  if (hold) await expireHold(db, hold.id);
}

/** Locks the hold, then its seats in id order. Only then reads the clock, because waiting takes time. */
async function lockHold(tx: EntityManager, holdId: string): Promise<LockedHold | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(holdId)) return null;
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

async function release(tx: EntityManager, hold: LockedHold, status: 'cancelled' | 'expired'): Promise<void> {
  await tx.query(`UPDATE holds SET status = $2 WHERE id = $1`, [hold.id, status]);
  await tx.query(`UPDATE hold_seats SET live = false WHERE hold_id = $1`, [hold.id]);
  await tx.query(`UPDATE seats SET status = 'free' WHERE event_id = $1 AND id = ANY($2)`, [hold.eventId, hold.seatIds]);
}

/** B-4-9 comes before B-4-10. */
const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

const holdNotFound = () => new ApiError(404, 'HOLD_NOT_FOUND', 'This hold does not exist');
const holdExpired = () => new ApiError(409, 'HOLD_EXPIRED', 'This hold has expired and its seats were released');
const holdNotActive = () => new ApiError(409, 'HOLD_NOT_ACTIVE', 'This hold has already ended');
EOF
cat > server/src/jobs.ts <<'EOF'
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { EXPIRE_HOLD, QUEUE } from './queue';
import { HOLD_MINUTES } from './rules';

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
    this.queue
      .add(EXPIRE_HOLD, { holdId }, { delay: HOLD_MINUTES * 60_000 })
      .catch((error) => this.log.error(`No job for hold ${holdId}, the sweep will find it: ${error.message}`));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
EOF
cat > server/src/background.ts <<'EOF'
import { setTimeout as wait } from 'node:timers/promises';
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { expireHold } from './end-hold';
import { EXPIRE_HOLD, QUEUE } from './queue';

/**
 * Finds work in two ways. BullMQ jobs make it fast. The sweep makes it certain: every second it looks
 * in Postgres for work that has no job, for example after a crash or while Redis is down.
 */
@Injectable()
export class Background implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger('Background');
  private readonly stop = new AbortController();
  private jobs!: Worker;
  private sweeps!: Promise<void>;

  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  onApplicationBootstrap(): void {
    this.jobs = new Worker(QUEUE, (job) => this.runJob(job), {
      connection: { url: process.env.REDIS_URL },
      concurrency: 5,
    });
    this.jobs.on('error', (error) => this.log.error(error.message || String(error)));
[... 95 lines cut ...]
@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  @Post('events/:eventId/holds')
  async create(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    const hold = await createHold(this.db, eventId, userId, body);
    this.jobs.expireHoldLater(hold.holdId);
    return hold;
  }

  @Post('holds/:holdId/confirm')
  @HttpCode(200)
  confirm(@UserId() userId: string, @Param('holdId') holdId: string) {
    return confirmHold(this.db, holdId, userId);
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  cancel(@UserId() userId: string, @Param('holdId') holdId: string) {
    return cancelHold(this.db, holdId, userId);
  }
}
EOF
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w').write(s)
sub('server/src/database.ts',("import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';\n","import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';\nimport { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';\n"),("[CreateSchema1798243200000]","[CreateSchema1798243200000, IndexHoldsByUser1798329600000]"))
sub('server/src/api.ts',("import { HoldsController } from './holds.controller';\n","import { HoldsController } from './holds.controller';\nimport { Jobs } from './jobs';\nimport { MeController } from './me.controller';\n"),("controllers: [HealthController, EventsController, HoldsController]","controllers: [HealthController, EventsController, HoldsController, MeController], providers: [Jobs]"))
sub('server/src/worker.ts',("import { ConnectionsModule }","import { Background } from './background';\nimport { ConnectionsModule }"),("@Module({ imports: [ConnectionsModule] })","@Module({ imports: [ConnectionsModule], providers: [Background] })"))
sub('server/src/create-hold.ts',("import { ApiError, eventNotFound","import { expireOverdueHold } from './end-hold';\nimport { ApiError, eventNotFound"),("export function createHold(db: DataSource, eventId: string, userId: string, body: unknown): Promise<Hold> {\n","export async function createHold(db: DataSource, eventId: string, userId: string, body: unknown): Promise<Hold> {\n  await expireOverdueHold(db, eventId, userId);\n"))
EOF
L=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"; grep -oE '[a-z/.-]+\([0-9,]+\): error TS.*' $L/up.log | sort -u; docker compose build test 2>&1 | grep -E 'TS[0-9]'
timeout 200 docker compose run --rm --no-deps test npx jest --runInBand test/me test/confirm test/expiry test/t2 --verbose 2>&1 | grep -E '✓|✕|^Tests:|^T2|●.*›|^    [+-] |Last seen|rror:' | head -70
```
Result:

```
up exit 0
  ✓ confirm and cancel at the same moment: exactly one of them wins (116 ms)
    ✓ 200: turns the hold into a booking (52 ms)
    ✓ the user can hold other seats after confirming (14 ms)
    ✓ 409 HOLD_NOT_ACTIVE when it is already confirmed (13 ms)
    ✓ 409 HOLD_NOT_ACTIVE when it was cancelled (12 ms)
    ✓ 409 HOLD_EXPIRED after a worker expired it (137 ms)
    ✓ 204: the seats are free at once, for anyone (16 ms)
    ✓ 409 HOLD_NOT_ACTIVE when it is already confirmed (15 ms)
    ✓ 409 HOLD_NOT_ACTIVE when its time is over (38 ms)
    ✓ for a hold that belongs to someone else, which stays active (12 ms)
    ✓ for the unknown id 00000000-0000-4000-8000-000000000000 (8 ms)
    ✓ for the unknown id not-an-id (7 ms)
    ✓ for a hold that belongs to someone else, which stays active (11 ms)
    ✓ for the unknown id 00000000-0000-4000-8000-000000000000 (9 ms)
    ✓ for the unknown id not-an-id (8 ms)
T2: the confirm won 23 runs, the expiry won 27
    ✓ 50 runs: always one winner, never both and never neither (4976 ms)
    ✓ a new hold gets a job that runs in 10 minutes (25 ms)
    ✓ a job that runs too early changes nothing (18 ms)
    ✓ the workers expire a hold whose job was lost, and its seats are free again (637 ms)
    ✓ between the expiry time and the release, the hold is over but its seats still look held (87 ms)
    ✓ is empty for a new user (2 ms)
    ✓ shows the active hold, with its seats in order (18 ms)
    ✓ gives the time of the database, for the countdown (2 ms)
Tests:       23 passed, 23 total
```

</details>

<details><summary><code>09:54</code> Bash: Commit, add tests for old jobs and overdue holds, then break six protections one at a time in separate copies</summary>

```
git add server && git commit -q -m "Confirm, cancel and expire holds, with two workers and /me

All three ways to end a hold take the same lock first, so exactly one wins.
BullMQ jobs make expiry fast, and a sweep of Postgres makes it certain.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
python3 - <<'EOF'
p='server/test/expiry.test.ts'; s=open(p).read()
a=s.index("  test('a job that runs too early changes nothing'"); b=s.index("  test('the workers expire a hold whose job was lost")
s=s[:a]+"""  /** Runs the hold's expiry job now, on a real worker, and waits until it is finished. */
  async function runExpiryJob(): Promise<void> {
    const events = new QueueEvents(QUEUE, { connection });
    try {
      await events.waitUntilReady();
      const job = await queue.add(EXPIRE_HOLD, { holdId });
      await job.waitUntilFinished(events, 10_000);
    } finally {
      await events.close();
    }
  }

  test('a job that runs too early changes nothing', async () => {
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('active');
  });

  // Confirming or cancelling leaves the job in the queue, so these two happen every day.
  test('the job of a confirmed hold does not touch the booking', async () => {
    await confirm(holdId, sara);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('confirmed');
    expect(await seatStatus(eventId, 'B-4-7')).toBe('booked');
  });

  test('the job of a cancelled hold does not free the seat for a second time', async () => {
    await cancel(holdId, sara);
    await hold(eventId, 'omar', ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('cancelled');
    expect(await seatStatus(eventId, 'B-4-7', 'omar')).toBe('mine');
  });

"""+s[b:]
old="""      // Sara asks for the same seats again. The API and a worker now both try to expire her old hold.
      const again = hold(eventId, sara, ['B-4-7', 'B-4-8']);
"""; assert s.count(old)==1
s=s.replace(old,"""      // Sara wants a new hold, with one of her old seats. The API and a worker now both try to expire
      // her old hold. B-4-7 is not in the new hold, so the API can only be waiting because of the old one.
      const again = hold(eventId, sara, ['B-4-8', 'C-1-1']);
""").replace("import { hold, holdStatus,","import { cancel, confirm, hold, holdStatus,")
open(p,'w').write(s)
EOF
docker compose build test 2>&1 | grep -E 'TS[0-9]'; docker compose run --rm --no-deps test npx jest test/expiry --verbose 2>&1 | grep -E '✓|✕|^Tests:'
git add server && git commit -q -m "Test that old jobs and overdue holds do no harm

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
cat > $S/mutate.py <<'EOF'
import sys
name,root=sys.argv[1],sys.argv[2]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
{ 'nolock':     lambda: sub('end-hold.ts',"FROM holds WHERE id = $1 FOR UPDATE`","FROM holds WHERE id = $1`"),
  'noclock':    lambda: sub('end-hold.ts',"hold.status === 'expired' || (hold.status === 'active' && hold.overdue)","hold.status === 'expired'"),
  'frozenclock':lambda: sub('end-hold.ts',"SELECT expires_at <= clock_timestamp() AS overdue","SELECT expires_at <= now() AS overdue"),
  'nosweep':    lambda: sub('background.ts',"for (const { id } of overdue)","for (const { id } of overdue.slice(0, 0))"),
  'nostatus':   lambda: sub('end-hold.ts',"!hold || hold.status !== 'active' || !hold.overdue","!hold || !hold.overdue"),
  'nostep0':    lambda: sub('create-hold.ts',"  await expireOverdueHold(db, eventId, userId);\n","  void expireOverdueHold;\n"),
}[name]()
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
EOF
cat > $S/mutant.sh <<'EOF'
S=/scratch; n=$1; shift; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
timeout 100 docker compose run --rm --no-deps test npx jest --runInBand "$@" >test.log 2>&1
{ echo "=== $n"; grep -E '●.*›|● confirm|^Tests:|^ +[-+] +("|[a-z]+")|Last seen|Received: ' test.log | awk '!x[$0]++' | cut -c1-170 | head -16; } >out.log
docker compose --profile test down -v --rmi local >/dev/null 2>&1; cat out.log
EOF
(cd $S && for b in "nolock noclock frozenclock" "nosweep nostatus nostep0"; do for n in ${=b}; do bash mutant.sh $n test/confirm test/expiry test/t2 & done; wait; done)
```
Result:

```
    ✓ a new hold gets a job that runs in 10 minutes (49 ms)
    ✓ a job that runs too early changes nothing (18 ms)
    ✓ the job of a confirmed hold does not touch the booking (23 ms)
    ✓ the job of a cancelled hold does not free the seat for a second time (22 ms)
    ✓ the workers expire a hold whose job was lost, and its seats are free again (630 ms)
    ✓ between the expiry time and the release, the hold is over but its seats still look held (111 ms)
Tests:       6 passed, 6 total
=== noclock
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
    Received:   20
Tests:       1 failed, 21 passed, 22 total
=== frozenclock
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
    Received:   20
Tests:       1 failed, 21 passed, 22 total
=== nolock
  ● confirm and cancel at the same moment: exactly one of them wins
    +   "hold 3fb0306f-ff64-4b83-ae28-a830dcc478ba is cancelled and has 1 bookings",
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
    Waited 10 seconds for: blocked transactions {"api":1,"worker":1}. Last seen: ["api-2"]
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
Tests:       2 failed, 20 passed, 22 total
=== nostatus
  ● expiry › the job of a confirmed hold does not touch the booking
    Received: "expired"
    +   "hold 32d48ca6-1275-48f5-9beb-280811d22114 is expired and has 1 bookings",
  ● expiry › the job of a cancelled hold does not free the seat for a second time
    +   "seat B-4-7 is free, but its hold is active",
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
    +   "hold 00e680c0-d1e0-43b0-b72f-97fcf1e07d68 is expired and has 1 bookings",
    +   "hold 02520c00-ae03-4918-b5bf-5cbce4ddd040 is expired and has 1 bookings",
    +   "hold 22c741fc-a931-419b-a7bc-27f677db85fa is expired and has 1 bookings",
    +   "hold 2f85752b-8ec3-437a-a0c5-1783b06a3f05 is expired and has 1 bookings",
    +   "hold 8fc3992e-edf3-4fb4-b703-0787d63980f3 is expired and has 1 bookings",
    +   "hold c7f32ce0-1546-4495-a456-7bd4df882d49 is expired and has 1 bookings",
    +   "hold d6f1119d-f16b-435a-8479-ca137a71efe4 is expired and has 1 bookings",
    +   "hold eeb64fdc-354a-4df5-9d3c-7c6c40775348 is expired and has 1 bookings",
    +   "hold f6785bbd-e4f6-4bc2-a6c7-936647d3dcbd is expired and has 1 bookings",
Tests:       3 failed, 19 passed, 22 total
=== nostep0
  ● expiry › between the expiry time and the release, the hold is over but its seats still look held
    Waited 10 seconds for: blocked transactions {"worker":1,"api":1}. Last seen: ["worker-2","worker-1"]
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
Tests:       1 failed, 21 passed, 22 total
=== nosweep
  ● POST /holds/:holdId/confirm › 409 HOLD_EXPIRED after a worker expired it
    Waited 10 seconds for: the hold to end. Last seen: "active"
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
  ● DELETE /holds/:holdId › 409 HOLD_NOT_ACTIVE when its time is over
  ● expiry › the workers expire a hold whose job was lost, and its seats are free again
  ● expiry › between the expiry time and the release, the hold is over but its seats still look held
    Waited 10 seconds for: blocked transactions {"worker":1}. Last seen: []
Tests:       4 failed, 18 passed, 22 total
```

</details>

<details><summary><code>09:55</code> Bash: Break only the confirm's lock in a separate copy and run T2 against it</summary>

```
S=/scratch; python3 - <<'EOF'
p='/scratch/mutate.py'; s=open(p).read()
s=s.replace("  'noclock': ","""  'confirmnolock': lambda: (sub('end-hold.ts',"const hold = await lockHold(tx, holdId);\\n    if (!hold || hold.userId !== userId) throw holdNotFound();\\n    if (hold.status === 'expired'","const hold = await lockHold(tx, holdId, '');\\n    if (!hold || hold.userId !== userId) throw holdNotFound();\\n    if (hold.status === 'expired'"), sub('end-hold.ts',"async function lockHold(tx: EntityManager, holdId: string)","async function lockHold(tx: EntityManager, holdId: string, lock = 'FOR UPDATE')"), sub('end-hold.ts',"FROM holds WHERE id = $1 FOR UPDATE`","FROM holds WHERE id = $1 ${lock}`")),
  'noclock': """,1); open(p,'w').write(s)
EOF
cd $S && bash mutant.sh confirmnolock test/confirm test/t2
```
Result:

```
=== confirmnolock
  ● confirm and cancel at the same moment: exactly one of them wins
    -       "code": "HOLD_NOT_ACTIVE",
    +       "code": "INTERNAL_ERROR",
    -   "status": 409,
    +   "status": 500,
  ● T2: a confirm and an expiry at the same moment › 50 runs: always one winner, never both and never neither
    -   "answer": "HOLD_EXPIRED",
    +   "answer": "INTERNAL_ERROR",
Tests:       2 failed, 14 passed, 16 total
Shell cwd was reset to /project
```

</details>

<details><summary><code>09:56</code> Bash: Run the full suite 7 times in random order and look for hidden errors in every log</summary>

```
since=$(date -u +%Y-%m-%dT%H:%M:%SZ); s=$(date +%s)
docker compose run --rm --no-deps test sh -c 'for i in $(seq 1 7); do npm test -- --randomize 2>&1 | grep -E "^Tests:|●.*›|^T2"; done' 2>&1 | grep -E 'Tests:|●|^T2' | sort | uniq -c; echo "took $(( $(date +%s)-s ))s"
echo "== unexpected errors"; docker compose logs postgres --since $since --no-log-prefix 2>&1 | grep -E 'ERROR|FATAL|deadlock' | grep -vE 'one_|idempotency_keys_pkey' | sed -E 's/^[0-9: .-]+UTC \[[0-9]+\] //' | sort | uniq -c | head
docker compose logs api-1 api-2 worker-1 worker-2 --since $since --no-log-prefix 2>&1 | grep ERROR | sed -E 's/\x1b\[[0-9;]*m//g; s/.*ERROR//' | sort | uniq -c | head
```
Result:

```
      1 T2: the confirm won 20 runs, the expiry won 30
      1 T2: the confirm won 21 runs, the expiry won 29
      2 T2: the confirm won 22 runs, the expiry won 28
      1 T2: the confirm won 23 runs, the expiry won 27
      2 T2: the confirm won 24 runs, the expiry won 26
      7 Tests:       81 passed, 81 total
took 70s
== unexpected errors
```

</details>

*09:57: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

<details><summary><code>09:57</code> Bash: Test holds and expiry with Redis stopped, then kill a worker in the middle of its transaction</summary>

```
cd /project; B=localhost:8080; E=summer-concert; j() { node -pe "const b=JSON.parse(require('fs').readFileSync(0));$1"; }
P() { docker compose exec -T postgres psql -U seats -At "$@" 2>/dev/null; }
seat() { curl -s $B/events/$E/seats -H 'X-User-Id: x' | j "b.find(s=>s.seatId==='$1').status"; }
over() { P -qc "update holds set expires_at=clock_timestamp(), created_at=clock_timestamp()-interval '10 minutes' where id='$1'"; }
new() { curl -s -X POST $B/events/$E/holds -H "X-User-Id: $1" -H 'Content-Type: application/json' -d "{\"seatIds\":[\"$2\"]}"; }
until_status() { for i in $(seq 1 200); do [ "$(P -c "select status from holds where id='$1'")" = "$2" ] && return; sleep 0.05; done; echo "TIMED OUT waiting for $2"; }
echo "=== 1. Redis stopped"; docker compose stop -t 1 redis >/dev/null 2>&1
s=$(date +%s%N); r=$(new sara D-1-1); echo "hold: $(echo $r | j b.status) after $(( ($(date +%s%N)-s)/1000000 )) ms (includes starting curl and node)"; H=$(echo $r | j b.holdId)
over $H; s=$(date +%s%N); until_status $H expired; echo "expired by the sweep after about $(( ($(date +%s%N)-s)/1000000 )) ms, seat is $(seat D-1-1)"
r=$(new omar D-1-2); echo "confirm: $(curl -s -X POST $B/holds/$(echo $r | j b.holdId)/confirm -H 'X-User-Id: omar')"
docker compose logs api-1 api-2 --no-log-prefix 2>&1 | grep 'No job' | tail -1 | sed -E 's/\x1b\[[0-9;]*m//g; s/.*ERROR //' | cut -c1-150
docker compose start redis >/dev/null 2>&1; until curl -s $B/health | grep -q '"redis":"up"'; do sleep 0.2; done
jobs() { docker compose exec -T redis redis-cli zcard bull:seats:delayed; }; b=$(jobs); new lina D-1-3 >/dev/null; sleep 0.3; echo "Redis back: delayed jobs $b -> $(jobs)"
echo "=== 2. worker killed (SIGKILL) in the middle of expiring a hold"
H=$(new ali D-1-4 | j b.holdId)
docker compose exec -T postgres psql -U seats -q >/dev/null 2>&1 <<SQL &
BEGIN; LOCK TABLE hold_seats IN SHARE MODE; SELECT pg_sleep(4); COMMIT;
SQL
sleep 0.4; over $H; sleep 1.5
Q="select application_name, left(query,45) from pg_stat_activity where application_name like 'worker%' and wait_event_type='Lock' and query like 'UPDATE hold_seats%'"
W=$(P -c "$Q" | head -1); echo "frozen after its first write: $W"; W=${W%%|*}
docker compose exec -T $W sh -c 'kill -9 $(pgrep -f "^node dist/worker.js")'; sleep 0.3; echo "after the kill, the hold is still: $(P -c "select status from holds where id='$H'")"
wait; until_status $H expired; echo "finished by another worker: hold expired, seat is $(seat D-1-4), restarts of $W: $(docker inspect -f '{{.RestartCount}}' seat-booking-$W-1)"
docker compose logs worker-1 worker-2 --since 20s --no-log-prefix 2>&1 | grep -E 'ready|ERROR' | sed -E 's/\x1b\[[0-9;]*m//g; s/.*(LOG|ERROR) /\1 /' | sort | uniq -c | tail -4
```
Result:

```
=== 1. Redis stopped
hold: active after 23 ms (includes starting curl and node)
expired by the sweep after about 478 ms, seat is free
confirm: {"bookingId":"a52d3e47-837a-4825-8055-c00a6568fe0c","seatIds":["D-1-2"]}
[Jobs] No job for hold cf63360f-8994-4919-b00f-0308db74e329, the sweep will find it: Stream isn't writeable and enableOfflineQueue options is false
Redis back: delayed jobs 745 -> 746
=== 2. worker killed (SIGKILL) in the middle of expiring a hold
frozen after its first write: worker-2|UPDATE hold_seats SET live = false WHERE hold
after the kill, the hold is still: active
finished by another worker: hold expired, seat is free, restarts of worker-2: 1
      1 LOG [Worker] Worker ready: worker-2
```

</details>

<details><summary><code>09:57</code> Bash: Run the first version of the overdue-hold test against code without the protection</summary>

```
S=/scratch; cd /project; old=$(git log --format=%h --grep="Confirm, cancel and expire holds" -1)
sed "s#^cd \$d \&\& { docker#git -C /project show $old:server/test/expiry.test.ts > \$d/server/test/expiry.test.ts; cd \$d \&\& { docker#" $S/mutant.sh > $S/mutant-old.sh; cd $S && bash mutant-old.sh nostep0 test/expiry; grep -E '✓|✕|^Tests:' mut-nostep0/test.log | head; rm -rf $S/mut-*; docker ps -a --format '{{.Names}}' | grep -c seat-broken
```
Result:

```
fatal: ambiguous argument '22a40e5st/expiry.test.ts': unknown revision or path not in the working tree.
Use '--' to separate paths from revisions, like this:
'git <command> [<revision>...] -- [<file>...]'
=== nostep0
Tests:       0 total
Tests:       0 total
0
```

</details>

<details><summary><code>09:57</code> Bash: Run the full test command once more and collect line numbers for the review</summary>

```
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites|Tests):?|^T2|error TS'; grep -nE 'FOR UPDATE|clock_timestamp\(\) AS overdue|hold.overdue' server/src/end-hold.ts | cut -c1-120; grep -n 'sweepForever\|enableOfflineQueue' server/src/background.ts server/src/jobs.ts | head -5; wc -l server/src/end-hold.ts server/src/background.ts server/src/jobs.ts | head -3
```
Result:

```
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/schema.test.ts
PASS test/expiry.test.ts
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
T2: the confirm won 21 runs, the expiry won 29
PASS test/health.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
PASS test/me.test.ts
Test Suites: 11 passed, 11 total
Tests:       81 passed, 81 total
23:    if (hold.status === 'expired' || (hold.status === 'active' && hold.overdue)) throw holdExpired();
40:    if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
49:    if (!hold || hold.status !== 'active' || !hold.overdue) return;
67:  const [hold] = await tx.query(`SELECT event_id, user_id, status FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
71:     WHERE hs.hold_id = $1 ORDER BY s.id FOR UPDATE OF s`,
75:  const [clock] = await tx.query(`SELECT expires_at <= clock_timestamp() AS overdue FROM holds WHERE id = $1`, [holdI
3 matches in 2 files:

server/src/background.ts:28:this.sweeps = this.sweepForever();
server/src/background.ts:41:private async sweepForever(): Promise<void> {
server/src/jobs.ts:15:connection: { url: process.env.REDIS_URL, enableOfflineQueue: false },
97 end-hold.ts
63 background.ts
32 jobs.ts
```

</details>

**AI, 09:58:**

The suite passes, but that check didn't run: zsh misread `$old:server` in my command. Running it again properly.

<details><summary><code>09:58</code> Bash: Run the first version of the overdue-hold test against code without the protection, then stop my containers</summary>

```
S=/scratch; R=/project; cd $R; old=$(git log --format=%h --grep="Confirm, cancel and expire holds" -1); git show "${old}:server/test/expiry.test.ts" > $S/expiry.old.ts; grep -c "seatIds\|'B-4-7', 'B-4-8'" $S/expiry.old.ts
sed "s#^cd \$d \&\& { docker#cp \$S/expiry.old.ts \$d/server/test/expiry.test.ts; cd \$d \&\& { docker#" $S/mutant.sh > $S/mutant-old.sh; cd $S && bash mutant-old.sh nostep0 test/expiry --verbose >/dev/null; grep -E '✓|✕|^Tests:' mut-nostep0/test.log; rm -rf $S/mut-*
cd $R && docker compose --profile test down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"; git status --short; git log --oneline production..HEAD
```
Result:

```
2
    ✓ a new hold gets a job that runs in 10 minutes (44 ms)
    ✓ a job that runs too early changes nothing (26 ms)
    ✓ the workers expire a hold whose job was lost, and its seats are free again (348 ms)
    ✓ between the expiry time and the release, the hold is over but its seats still look held (177 ms)
Tests:       4 passed, 4 total
my containers left: 0
?? TASK.mdfb30625 Test that old jobs and overdue holds do no harm
22a40e5 Confirm, cancel and expire holds, with two workers and /me
ccd5e4f Add failing tests for confirm, cancel, expiry, /me and T2
```

</details>

**AI, 09:58:**

Confirmed: with the protection removed, my first version of that test still passed. That's a real mistake, so I'm logging it.

<details><summary><code>09:58</code> Bash: Log the mistake and commit</summary>

```
python3 - <<'EOF'
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 7. A test passed even without the code it was meant to check

- **What was wrong:** In phase 3, a user with an overdue hold must be able to make a new one, so the API expires the old hold first. The first test for this asked for the same seats again. Without that code, the request still waited behind the worker for the same seat, and the test passed anyway.
- **How it was found:** The AI looked for protections that no test covered, then removed this one in a copy of the project. The old test still passed.
- **Fix:** The test now asks for a mix of old and new seats, leaving out the seat that the worker is waiting for. Without the protection, it fails.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
git add AI_MISTAKES.md && git commit -q -m "Log a test that could not fail

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git log --oneline -1 && git status --short
```
Result:

```
16a5d72 Log a test that could not fail
?? TASK.md
```

</details>

**AI, 09:58:**

**Phase 3 is done and waiting for your review**, on the `phase-3-confirm-cancel-expire` branch. Confirm, cancel, expiry and `/me` work, both workers now do real work, and T2 passes.

##### Test output

```
T2: the confirm won 21 runs, the expiry won 29
Test Suites: 11 passed, 11 total
Tests:       81 passed, 81 total
```

The full suite also passed 7 out of 7 times in random order, with no unexpected errors in any log.

##### The riskiest code: `server/src/end-hold.ts`

- **One lock decides R5.** Confirm, cancel and expire all lock the hold first (line 67), so they run one after another. The first one wins, and the next sees that the hold has already ended.
- **The clock is read last** (line 75), because waiting for a lock takes time.
- **Work is found in two ways:** a BullMQ job at 10 minutes, and a check of Postgres every second for anything missed.

##### Proof that the tests can fail

I broke one protection at a time in separate copies:

| What I broke | What the tests caught |
|---|---|
| Confirm doesn't lock the hold | Server errors in T2 and in confirm against cancel |
| Nothing locks the hold | A cancelled hold with a booking |
| Confirm ignores the expiry time | A confirm won after the expiry time |
| Clock frozen at the start (`now()`) | A confirm won after the expiry time |
| Expiry ignores the hold's status | Booked seats released by an old job |
| No check of Postgres | Holds with a lost job never expired |
| API doesn't expire the user's overdue hold | The new hold didn't wait for the old one to end |

I also tested two real failures by hand:

| Failure | Result |
|---|---|
| **Redis stopped** | Holds and confirms still worked, and an overdue hold expired in about half a second |
| **Worker killed (SIGKILL) halfway through an expiry** | Its half-done change was undone, another worker finished the job, and Docker restarted the killed one |

##### Mistake I made
My first test for overdue holds passed even with the code it was meant to check removed. I fixed it and logged it in `AI_MISTAKES.md`.

`★ Insight ─────────────────────────────────────`
- Every confirmed or cancelled hold leaves a job behind that still runs 10 minutes later. Without the status check on line 49, it could release a booked seat, or a seat someone else now holds.
- That check is what makes repeated jobs harmless: "exactly once" comes from Postgres, not from the queue.
`─────────────────────────────────────────────────`

##### Known gaps

- **Released seats go straight back on sale.** Giving them to the waitlist first is Phase 4, and until then `/me` always shows an empty waitlist.
- **Many expiries while Redis is down:** each check handles up to 100 holds, so 500 at once would take several seconds.
- **CI still hasn't run on GitHub**, because nothing is pushed.

**Practice for the interview (optional):** suppose they ask you to let users extend a hold once. Which lock must that code take first, and what must it check after getting it?

Do you approve Phase 3, so I can merge `phase-3-confirm-cancel-expire` into `production` and start Phase 4 (waitlist, offers and T3)?

## User, 10:11

> Approve Phase 3, merge it and start Phase 4

**AI, 10:12:**

Merging, then Phase 4: the most complex part of the task. I'm writing the failing tests first, including two versions of T3: a worker that crashes right after its first write, and one that crashes between two offers.

<details><summary><code>10:13</code> Bash: Merge Phase 3, write the failing tests for the waitlist, offers and T3, and watch them fail</summary>

```
git switch -q production && git merge -q --no-ff phase-3-confirm-cancel-expire -m "Merge phase 3: confirm, cancel and expiry (T2)" && git switch -q -c phase-4-waitlist && git log --oneline --graph | head -2
cat >> server/src/queue.ts <<'EOF'
export const CHECK_WAITLIST = 'check-waitlist';
EOF
cat > server/test/support/waitlist.ts <<'EOF'
import type { Pool } from 'pg';
import { PROXY, send } from './api';
import { confirm, hold } from './holds';
import { waitUntil } from './wait';

export const join = (eventId: string, user: string, section: unknown, count: unknown, api = PROXY) =>
  send('POST', `${api}/events/${eventId}/waitlist`, { user, body: { section, count } });
export const leave = (entryId: string, user: string, api = PROXY) =>
  send('DELETE', `${api}/waitlist/${entryId}`, { user });

/** Books every seat of a section through the API, except the ones in `keep`. */
export async function sellOut(eventId: string, section: string, keep: string[]): Promise<void> {
  const seats = Array.from({ length: 100 }, (_, i) => `${section}-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`);
  const toSell = seats.filter((seat) => !keep.includes(seat));
  const buyers = Array.from({ length: Math.ceil(toSell.length / 6) }, (_, i) => toSell.slice(i * 6, i * 6 + 6));
  const replies = await Promise.all(
    buyers.map(async (seatIds, i) => {
      const { body } = await hold(eventId, `buyer-${section}-${i}`, seatIds);
      return confirm(body.holdId, `buyer-${section}-${i}`);
    }),
  );
  if (replies.some((reply) => reply.status !== 200)) throw new Error('Could not sell out the section');
}

/** Waits until the workers have finished with every section of the event. */
export function waitUntilServed(db: Pool, eventId: string): Promise<void> {
  return waitUntil('the waitlist to be served', async () => {
    const { rows } = await db.query(`SELECT section FROM sections WHERE event_id = $1 AND needs_check`, [eventId]);
    return { done: rows.length === 0, saw: rows };
  });
}

/** Everyone who ever got an offer, with its seats: { sara: ['B-1-1'] }. */
export async function offers(db: Pool, eventId: string): Promise<Record<string, string[]>> {
  const { rows } = await db.query(
    `SELECT h.user_id, array_agg(hs.seat_id ORDER BY hs.seat_id) AS seats
     FROM holds h JOIN hold_seats hs ON hs.hold_id = h.id
     WHERE h.event_id = $1 AND h.waitlist_entry_id IS NOT NULL GROUP BY h.id, h.user_id`,
    [eventId],
  );
  if (new Set(rows.map((row) => row.user_id)).size < rows.length) throw new Error('A user has two offers');
  return Object.fromEntries(rows.map((row) => [row.user_id, row.seats]));
}
EOF
cat > server/test/pick-seats.test.ts <<'EOF'
import { pickSeats } from '../src/pick-seats';

const seats = (...ids: string[]) =>
  ids.map((id) => {
    const [, row, number] = id.split('-');
    return { id, row: Number(row), number: Number(number) };
  });

describe('choosing the seats for an offer', () => {
  test('takes neighbours in one row, even when single seats come first', () => {
    expect(pickSeats(seats('B-1-1', 'B-1-3', 'B-2-5', 'B-2-6'), 2)).toEqual(['B-2-5', 'B-2-6']);
  });

  test('does not treat the end of one row and the start of the next as neighbours', () => {
    expect(pickSeats(seats('B-1-9', 'B-2-10', 'B-3-4', 'B-3-5'), 2)).toEqual(['B-3-4', 'B-3-5']);
  });

  test('knows that seat 10 comes after seat 9', () => {
    expect(pickSeats(seats('B-1-10', 'B-1-8', 'B-1-9'), 3)).toEqual(['B-1-8', 'B-1-9', 'B-1-10']);
  });

  test('takes the first free seats when there are not enough neighbours', () => {
    expect(pickSeats(seats('B-3-1', 'B-1-1', 'B-1-3', 'B-2-7'), 3)).toEqual(['B-1-1', 'B-1-3', 'B-2-7']);
  });
});
EOF
cat > server/test/waitlist.test.ts <<'EOF'
import { Queue, QueueEvents } from 'bullmq';
import type { Pool } from 'pg';
import { CHECK_WAITLIST, QUEUE } from '../src/queue';
import { API_1, API_2, PROXY, send } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';
import { join, leave, offers, sellOut, waitUntilServed } from './support/waitlist';

let db: Pool;
let eventId: string;
let sara: string;
let ali: string;
let huda: string;

beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, ali, huda] = [uniqueId('sara'), uniqueId('ali'), uniqueId('huda')];
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

describe('POST /events/:eventId/waitlist', () => {
  test('201: joins at the end', async () => {
    const first = await join(eventId, sara, 'B', 2);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      entryId: expect.any(String),
      section: 'B',
      count: 2,
      status: 'waiting',
      position: 1,
    });
    expect((await join(eventId, ali, 'B', 1)).body.position).toBe(2);
    expect((await join(eventId, ali, 'C', 1)).body.position).toBe(1);
  });

  test('409 ALREADY_ON_WAITLIST, but only for the same section', async () => {
    await join(eventId, sara, 'B', 2);
    const again = await join(eventId, sara, 'B', 1);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_ON_WAITLIST');
  });

  test.each([
    ['Z', 1],
    ['', 1],
    [undefined, 1],
    ['B', 0],
    ['B', 7],
    ['B', 1.5],
    ['B', '2'],
    ['B', undefined],
  ])('400 INVALID_REQUEST for section %p and count %p', async (section, count) => {
    const reply = await join(eventId, sara, section, count);
    expect(reply.status).toBe(400);
    expect(reply.body.error.code).toBe('INVALID_REQUEST');
  });

  test('404 EVENT_NOT_FOUND', async () => {
    expect((await join('nope', sara, 'B', 1)).body.error.code).toBe('EVENT_NOT_FOUND');
  });
});

describe('DELETE /waitlist/:entryId', () => {
  test('204, also the second time, and everyone behind moves up', async () => {
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, ali, 'B', 1);
    expect((await me(ali)).waitlist[0].position).toBe(2);
    expect((await leave(entryId, sara)).status).toBe(204);
    expect((await leave(entryId, sara)).status).toBe(204);
    expect((await me(sara)).waitlist).toEqual([]);
    expect((await me(ali)).waitlist[0].position).toBe(1);
  });
[... 310 lines cut ...]

  test('between the first offer and the second', async () => {
    const gate = await closeGate(db, `SELECT 1 FROM waitlist_entries WHERE id = $1 FOR UPDATE`, [entries.ali.entryId]);
    try {
      await cancel(holdId, 'omar');
      await crashWorkerDuring('SELECT 1 FROM waitlist_entries');
      expect(Object.keys(await offers(db, eventId))).toEqual([entries.sara.user]); // the first offer is safe
    } finally {
      await gate.open();
    }
    await expectTwoOffersAndOneWaiting();
  });
});
EOF
python3 - <<'EOF'
p='server/test/support/consistency.ts'; s=open(p).read()
old="""     UNION ALL
     SELECT format('waitlist entry"""; assert s.count(old)==1
s=s.replace(old,"""     UNION ALL
     SELECT format('section %s has seats waiting to be released, but nobody will check it', c.section)
     FROM sections c WHERE c.event_id = $1 AND NOT c.needs_check
       AND EXISTS (SELECT 1 FROM seats s WHERE s.event_id = $1 AND s.section = c.section AND s.status = 'releasing')

"""+old); open(p,'w').write(s)
p='server/test/events.test.ts'; s=open(p).read()
open(p,'w').write(s)
EOF
mkdir -p server/src && cat > server/src/pick-seats.ts <<'EOF'
export interface SeatPosition {
  id: string;
  row: number;
  number: number;
}

export function pickSeats(_seats: SeatPosition[], _count: number): string[] {
  throw new Error('Not written yet');
}
EOF
L=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"; docker compose build test 2>&1 | grep -E 'TS[0-9]'
timeout 200 docker compose run --rm --no-deps test npx jest --runInBand test/pick test/waitlist test/t3 test/consistency --verbose 2>&1 | grep -E '✓|✕|^Tests:|^    (Received|[+]) |rror: ' | sed -E 's/ \([0-9.]+ m?s\)//' | sort | uniq -c | sort -rn | head -50
```
Result:

```
*   aed3718 Merge phase 3: confirm, cancel and expiry (T2)
|\  
up exit 0
      4     + Received  + 1
      2     + Object {}
      1     ✕ until then nobody else can take the seat, and an overdue hold does not cost a place in the queue
      1     TypeError: Cannot read properties of undefined (reading 'position')
      1     TypeError: Cannot read properties of null (reading 'holdId')
      1 Tests:       31 failed, 6 passed, 37 total
      1     ✕ takes the first free seats when there are not enough neighbours
      1     ✕ takes neighbours in one row, even when single seats come first
      1     ✕ someone who joins just before a release gets the offer
      1     ✕ serve several people, in order, until nobody fits (decision 11)
      1     ✕ right after its first write, three times in a row
      1     ✕ releases in all sections at once, with the same people waiting everywhere
      1     Received length: 0
      1     Received has value: null
      1     Received array:  []
      1     ✕ pass over someone with an active hold, who keeps their place (decision 2)
      1     ✕ pass over someone who needs more seats than there are
      1     ✕ of an expired offer go to the next person, and the page can say that the offer expired (decision 12)
      1     Matcher error: received value must be a non-null object
      1     ✕ leaving and getting an offer at the same moment, the offer comes first
      1     ✕ leaving and getting an offer at the same moment, the leaving comes first
      1     ✕ knows that seat 10 comes after seat 9
      1     ✕ joining while seats are free brings no offer, and neither does a repeated job (decision 3)
      1     ✕ go to the first person waiting, as a new 10-minute hold
      1     ✓ go back on sale when nobody fits
      1     ✓ finds nothing wrong with a new event
      1     ✓ finds an active hold whose seat is still for sale
      1     ✓ finds a held seat that nobody holds
      1     ✓ finds a double booking, even when "live" hides it from the database constraint
      1     ✓ finds a confirmed hold without a booking
      1     ✕ does not treat the end of one row and the start of the next as neighbours
      1     +   "code": "NOT_FOUND",
      1     ✕ between the first offer and the second
      1     + Array []
      1     ✕ a release whose job was lost is found by the sweep
      1     ✕ 409 ALREADY_ON_WAITLIST, but only for the same section
      1     ✕ 404 EVENT_NOT_FOUND
      1     ✕ 404 ENTRY_NOT_FOUND for an unknown entry or one that belongs to someone else
      1     ✕ 400 INVALID_REQUEST for section "Z" and count 1
      1     ✕ 400 INVALID_REQUEST for section undefined and count 1
      1     ✕ 400 INVALID_REQUEST for section "B" and count undefined
      1     ✕ 400 INVALID_REQUEST for section "B" and count 7
      1     ✕ 400 INVALID_REQUEST for section "B" and count "2"
      1     ✕ 400 INVALID_REQUEST for section "B" and count 1.5
      1     ✕ 400 INVALID_REQUEST for section "B" and count 0
      1     ✕ 400 INVALID_REQUEST for section "" and count 1
      1     ✕ 204, also the second time, and everyone behind moves up
      1     ✕ 201: joins at the end
```

</details>

<details><summary><code>10:16</code> Bash: Write the waitlist, offers and /me changes, then run the full suite</summary>

```
git add server && git commit -q -m "Add failing tests for the waitlist, offers and T3

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > server/src/pick-seats.ts <<'EOF'
export interface SeatPosition {
  id: string;
  row: number;
  number: number;
}

/** Neighbours in one row if possible, otherwise the first seats of the section (R7). Expects at least `count` seats. */
export function pickSeats(available: SeatPosition[], count: number): string[] {
  const seats = [...available].sort((a, b) => a.row - b.row || a.number - b.number);
  for (let start = 0; start + count <= seats.length; start++) {
    const first = seats[start]!;
    const last = seats[start + count - 1]!;
    // Sorted and without repeats: if the last one is exactly count - 1 further, there is no gap in between.
    if (last.row === first.row && last.number === first.number + count - 1) return ids(seats, start, count);
  }
  return ids(seats, 0, count);
}

const ids = (seats: SeatPosition[], start: number, count: number) =>
  seats.slice(start, start + count).map((seat) => seat.id);
EOF
cat > server/src/insert-hold.ts <<'EOF'
import type { EntityManager } from 'typeorm';
import { HOLD_MINUTES } from './rules';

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
EOF
cat > server/src/waitlist.ts <<'EOF'
import type { DataSource } from 'typeorm';
import { ApiError, eventNotFound, invalidRequest } from './errors';
import { isUuid } from './is-uuid';
import { MAX_SEATS_PER_HOLD } from './rules';

export function joinWaitlist(db: DataSource, eventId: string, userId: string, body: unknown) {
  return db.transaction(async (tx) => {
    const { section, count } = readEntry(body);

    // The lock puts joins and releases in one order: a release either sees this entry, or happened before it.
    const [locked] = await tx.query(`SELECT 1 FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`, [
      eventId,
      section,
    ]);
    if (!locked) {
      const [event] = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
      throw event ? invalidRequest(`There is no section ${section}`) : eventNotFound();
    }

    const [entry] = await tx.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count) VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id, user_id, section) WHERE status = 'waiting' DO NOTHING RETURNING id`,
      [eventId, userId, section, count],
    );
    if (!entry) {
      throw new ApiError(409, 'ALREADY_ON_WAITLIST', `You are already on the waitlist for section ${section}`);
    }
    // This entry is the newest, so its position is the number of people waiting.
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
    [entryId, userId],
  );
  if (left === 1) return;
  const [entry] = await db.query(`SELECT status FROM waitlist_entries WHERE id = $1 AND user_id = $2`, [
    entryId,
    userId,
  ]);
  if (!entry) throw entryNotFound();
  if (entry.status === 'offered') {
    throw new ApiError(409, 'ENTRY_NOT_WAITING', 'You already got an offer for this entry');
  }
}

function readEntry(body: unknown): { section: string; count: number } {
  const { section, count } = (body ?? {}) as { section?: unknown; count?: unknown };
  if (typeof section !== 'string' || !/^[A-Z]$/.test(section)) throw invalidRequest('Choose a section, for example "B"');
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_SEATS_PER_HOLD) {
    throw invalidRequest(`Ask for 1 to ${MAX_SEATS_PER_HOLD} seats`);
  }
  return { section, count };
}

const entryNotFound = () => new ApiError(404, 'ENTRY_NOT_FOUND', 'This waitlist entry does not exist');
EOF
cat > server/src/is-uuid.ts <<'EOF'
/** Postgres raises an error for an id that isn't a UUID, so we look first. */
export const isUuid = (text: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text);
EOF
cat > server/src/serve-waitlist.ts <<'EOF'
import type { DataSource } from 'typeorm';
import { expireHold, type Section } from './end-hold';
import { insertHold, takeSeats } from './insert-hold';
import type { Jobs } from './jobs';
import { pickSeats, type SeatPosition } from './pick-seats';

/**
 * Gives a section's released seats to the people waiting for it, in the order they joined, until nobody
 * fits (R7). `needs_check` stays true until then. If a worker crashes halfway, another one continues.
 */
export async function serveWaitlist(db: DataSource, jobs: Jobs, section: Section): Promise<void> {
  for (;;) {
    await expireOverdueHoldsOfWaitingUsers(db, jobs, section);
    const holdId = await makeOneOffer(db, section);
    if (!holdId) return;
    jobs.expireHoldLater(holdId);
  }
}

/**
 * One transaction, one offer. With several offers in one transaction, two workers serving the same people
 * in different sections could block each other.
 * Returns the id of the new hold, or null when the section is done.
 */
function makeOneOffer(db: DataSource, { eventId, section }: Section): Promise<string | null> {
  return db.transaction(async (tx) => {
    // 1. Lock. Only one worker at a time serves a section.
    const [state] = await tx.query(
      `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
[... 177 lines cut ...]
"""))
sub('server/src/holds.controller.ts',
("import { cancelHold, confirmHold } from './end-hold';","import { cancelHold, confirmHold, expireOverdueHold } from './end-hold';"),
("    const hold = await createHold(","    // The user's last hold may be over without any worker having noticed yet.\n    this.jobs.serveWaitlistSoon(await expireOverdueHold(this.db, eventId, userId));\n    const hold = await createHold("),
("""  cancel(@UserId() userId: string, @Param('holdId') holdId: string) {
    return cancelHold(this.db, holdId, userId);""","""  async cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    this.jobs.serveWaitlistSoon(await cancelHold(this.db, holdId, userId));"""))
sub('server/src/background.ts',
("import { expireHold } from './end-hold';\nimport { EXPIRE_HOLD, QUEUE } from './queue';","import { expireHold, type Section } from './end-hold';\nimport { Jobs } from './jobs';\nimport { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE } from './queue';\nimport { serveWaitlist } from './serve-waitlist';"),
("  constructor(@Inject(DataSource) private readonly db: DataSource) {}","  constructor(\n    @Inject(DataSource) private readonly db: DataSource,\n    @Inject(Jobs) private readonly newJobs: Jobs,\n  ) {}"),
("    if (job.name === EXPIRE_HOLD) return expireHold(this.db, job.data.holdId);\n    throw","    if (job.name === EXPIRE_HOLD) return this.expire(job.data.holdId);\n    if (job.name === CHECK_WAITLIST) return serveWaitlist(this.db, this.newJobs, job.data);\n    throw"),
("  private async sweepForever()","  private async expire(holdId: string): Promise<void> {\n    this.newJobs.serveWaitlistSoon(await expireHold(this.db, holdId));\n  }\n\n  private async sweepForever()"),
("await this.attempt(`expire hold ${id}`, () => expireHold(this.db, id));\n","await this.attempt(`expire hold ${id}`, () => this.expire(id));\n\n    const sections: Section[] = await this.db.query(\n      `SELECT event_id AS \"eventId\", section FROM sections WHERE needs_check`,\n    );\n    for (const section of sections) {\n      await this.attempt(`serve section ${section.section}`, () => serveWaitlist(this.db, this.newJobs, section));\n    }\n"))
sub('server/src/worker.ts',("import { ConnectionsModule } from './connections.module';\n","import { ConnectionsModule } from './connections.module';\nimport { Jobs } from './jobs';\n"),("providers: [Background]","providers: [Jobs, Background]"))
sub('server/src/api.ts',("import { MeController } from './me.controller';\n","import { MeController } from './me.controller';\nimport { WaitlistController } from './waitlist.controller';\n"),("HoldsController, MeController]","HoldsController, MeController, WaitlistController]"))
sub('server/src/database.ts',("import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';\n","import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';\nimport { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';\n"),("IndexHoldsByUser1798329600000]","IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000]"))
sub('server/src/me.controller.ts',("      const [clock] =","""      // Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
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
      const [clock] ="""),("waitlist: [], serverTime","waitlist, serverTime"))
EOF
L=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$L/up.log 2>&1; echo "up exit $?"; grep -oE '[a-z/.-]+\([0-9,]+\): error TS.*' $L/up.log | sort -u; docker compose build test 2>&1 | grep -oE '[a-z/.-]+\([0-9,]+\): error TS.*'
timeout 200 docker compose run --rm --no-deps test npm test -- --verbose 2>&1 | grep -E '✕|^(PASS|FAIL)|^Tests:|^T2|●.*›|^    [+-] |rror: |Last seen' | head -60
```
Result:

```
up exit 0
PASS test/waitlist.test.ts
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/schema.test.ts
PASS test/expiry.test.ts
PASS test/t3-worker-crash.test.ts
T2: the confirm won 21 runs, the expiry won 29
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
PASS test/health.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Tests:       113 passed, 113 total
```

</details>

**AI, 10:16:**

All 113 pass, including both T3 crashes. Code this complex passing on the first try makes me suspicious, so I'm committing it and going straight to breaking it.

<details><summary><code>10:16</code> Bash: Commit the waitlist, then break six protections one at a time in separate copies</summary>

```
git add server && git commit -q -m "Give released seats to the waitlist first

Released seats wait in 'releasing' while somebody is on the section's
waitlist. A worker makes one offer per transaction until nobody fits.
needs_check stays set until then, so any worker can finish after a crash.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
cat > $S/mutate.py <<'EOF'
import sys
name,root=sys.argv[1],sys.argv[2]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
W='serve-waitlist.ts'
{ 'commitearly': lambda: sub(W,"      if (!hold) continue; // got another hold just now\n","      if (!hold) continue; // got another hold just now\n      await tx.query('COMMIT'); await tx.query('BEGIN');\n"),
  'flagearly':   lambda: sub(W,"return null; // another worker finished it\n","return null; // another worker finished it\n    await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section]); await tx.query('COMMIT'); await tx.query('BEGIN');\n"),
  'nosectionlock':lambda: sub(W,"`SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`","`SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2`"),
  'nostep0':     lambda: sub(W,"    await expireOverdueHoldsOfWaitingUsers(db, jobs, section);\n","    void expireOverdueHoldsOfWaitingUsers;\n"),
  'alwaysfree':  lambda: sub('end-hold.ts',"THEN 'releasing' ELSE 'free' END","THEN 'free' ELSE 'free' END"),
  'noflagcheck': lambda: sub(W,"if (!state?.needs_check) return null;","if (!state) return null;"),
}[name]()
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
EOF
(cd $S && for b in "commitearly flagearly nosectionlock" "nostep0 alwaysfree noflagcheck"; do for n in ${=b}; do bash mutant.sh $n test/waitlist test/t3 & done; wait; done)
```
Result:

```
=== nosectionlock
Tests:       28 passed, 28 total
=== commitearly
  ● when the waitlist is checked › until then nobody else can take the seat, and an overdue hold does not cost a place in the queue
    +   "hold 6c901f72-8c89-437a-8c8a-96f1c051de95 has no seats",
    +   "waitlist entry 851296f4-d7a2-4c7b-bda0-07815cf6fa92 is waiting and has 1 offers",
  ● races with the waitlist › leaving and getting an offer at the same moment, the offer comes first
  ● races with the waitlist › releases in all sections at once, with the same people waiting everywhere
    +   "hold 6bf4e925-349f-402b-b200-0a471c7d62cb has no seats",
    +   "hold bc258630-17dd-40da-abd8-65713909ad41 has no seats",
    +   "hold a50b3240-79cb-4710-b91a-4bf7081b6bb4 has no seats",
    +   "hold 320bf0ba-1eb6-4c0e-9fd1-53dabe1bda36 has no seats",
    +   "waitlist entry 1b0d79b8-2d93-490c-bbfd-1685138f919d is waiting and has 1 offers",
    +   "waitlist entry 2784415b-fd5f-493b-b100-efa9b17fa522 is waiting and has 1 offers",
    +   "waitlist entry b93615c5-8535-4f75-aeb0-b473a9bd0b3d is waiting and has 1 offers",
    +   "waitlist entry f1467eda-4dc0-477a-bd8b-24e6de6cf176 is waiting and has 1 offers",
  ● T3: a worker crashes while it gives released seats to the waitlist › right after its first write, three times in a row
    -   "ali-e9e1060d-e804-4e40-a555-0d1a2bc79991",
    -   "sara-e492c098-b5ee-457d-90b5-e22548cb202d",
=== flagearly
  ● released seats › go to the first person waiting, as a new 10-minute hold
  ● released seats › serve several people, in order, until nobody fits (decision 11)
    -   "ali-6b90554c-acc8-4e1f-b983-6e8c67f6ca14": Array [
    -     "B-9-1",
  ● released seats › pass over someone with an active hold, who keeps their place (decision 2)
    +   "section B has seats waiting to be released, but nobody will check it",
  ● released seats › of an expired offer go to the next person, and the page can say that the offer expired (decision 12)
  ● when the waitlist is checked › a release whose job was lost is found by the sweep
    -   "sara-ed61d59e-8bd6-4582-bc8f-ad686f9b2c70",
  ● when the waitlist is checked › until then nobody else can take the seat, and an overdue hold does not cost a place in the queue
    -   "sara-440fd208-5420-4092-b3aa-3a83db1eb68d": Array [
    -     "B-4-7",
  ● races with the waitlist › someone who joins just before a release gets the offer
  ● races with the waitlist › leaving and getting an offer at the same moment, the leaving comes first
    -   "ali-61ec04bb-770c-416b-86ce-6824b9d20443": Array [
  ● races with the waitlist › releases in all sections at once, with the same people waiting everywhere
=== noflagcheck
  ● when the waitlist is checked › joining while seats are free brings no offer, and neither does a repeated job (decision 3)
    -     "position": 1,
    -     "status": "waiting",
    +     "position": null,
    +     "status": "offered",
Tests:       1 failed, 27 passed, 28 total
=== nostep0
  ● when the waitlist is checked › until then nobody else can take the seat, and an overdue hold does not cost a place in the queue
    -   "sara-4dcb5059-f3e7-4b2c-ad89-431c5894e003": Array [
    +   "ali-086038e4-791f-4837-8315-519c7c8be9f8": Array [
Tests:       1 failed, 27 passed, 28 total
=== alwaysfree
  ● released seats › go to the first person waiting, as a new 10-minute hold
  ● released seats › serve several people, in order, until nobody fits (decision 11)
    -   "ali-c341e426-e415-42ec-b120-844657196c4a": Array [
    -     "B-9-1",
    -   "sara-e5b37453-bae1-4ab9-8114-96cd4b47269b": Array [
    -     "B-4-7",
    -     "B-4-8",
  ● released seats › pass over someone who needs more seats than there are
    -   "ali-1ada4362-f6aa-4ee2-9b8c-b9f611af5a85": Array [
  ● released seats › pass over someone with an active hold, who keeps their place (decision 2)
    -   "ali-a2dab128-e77e-41a3-b5b9-74ff7a9d4048",
  ● released seats › of an expired offer go to the next person, and the page can say that the offer expired (decision 12)
  ● when the waitlist is checked › until then nobody else can take the seat, and an overdue hold does not cost a place in the queue
    Received: "free"
  ● races with the waitlist › someone who joins just before a release gets the offer
    -   "sara-e4ef2d34-79b4-4b92-9a0c-b8f9b3af9c32",
```

</details>

<details><summary><code>10:18</code> Bash: Add a test for the untested race, then check that it passes with the section lock and fails without it</summary>

```
python3 - <<'EOF'
p='server/test/waitlist.test.ts'; s=open(p,encoding='utf-8').read()
old="  test('releases in all sections at once, with the same people waiting everywhere'"; assert s.count(old)==1
s=s.replace(old,"""  test('a release that arrives while a worker decides that nobody fits is not lost', async () => {
    const first = await holdSeats('omar', ['B-4-7']);
    const second = await holdSeats('lina', ['B-4-8']);
    await sellOut(eventId, 'B', ['B-4-7', 'B-4-8']);
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, ali, 'B', 2);

    // Sara is leaving, but that is not committed yet. The worker has to wait to see whether she still wants a seat.
    const gate = await closeGate(db, `UPDATE waitlist_entries SET status = 'cancelled' WHERE id = $1`, [entryId]);
    let cancelling;
    try {
      await cancel(first, 'omar');
      await waitUntilBlocked(db, { worker: 1 });
      // The worker only knows about B-4-7, which is not enough for Ali. Now B-4-8 is released too.
      // That must wait for the worker. If it does not, we go on anyway and Ali loses his turn below.
      cancelling = cancel(second, 'lina');
      await Promise.race([cancelling, waitUntilBlocked(db, { worker: 1, api: 1 })]);
    } finally {
      await gate.open();
    }
    expect((await cancelling!).status).toBe(204);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [ali]: ['B-4-7', 'B-4-8'] });
  });

"""+old); open(p,'w',encoding='utf-8').write(s)
EOF
docker compose build test 2>&1 | grep -oE 'error TS.*'; docker compose run --rm --no-deps test sh -c 'for i in 1 2 3 4 5; do npx jest test/waitlist -t "is not lost" 2>&1 | grep -E "^Tests:|●.*›"; done' 2>&1 | grep -E 'Tests|●' | sort | uniq -c
git add server && git commit -q -m "Test that a release is not lost while a worker finishes a section

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cd /scratch && bash mutant.sh nosectionlock test/waitlist test/t3; rm -rf mut-*
```
Result:

```
      5 Tests:       26 skipped, 1 passed, 27 total
=== nosectionlock
  ● races with the waitlist › a release that arrives while a worker decides that nobody fits is not lost
    -   "ali-d94d8045-8b6b-468f-9ae4-929701f29464": Array [
    -     "B-4-7",
    -     "B-4-8",
Tests:       1 failed, 28 passed, 29 total
Shell cwd was reset to /project
```

</details>

<details><summary><code>10:18</code> Bash: List every lock and flag use in the waitlist code for review</summary>

```
sleep 1; cd /project && grep -nE 'FOR UPDATE|needs_check' server/src/serve-waitlist.ts server/src/end-hold.ts server/src/waitlist.ts | cut -c1-150
```
Result:

```
server/src/serve-waitlist.ts:9: * fits (R7). `needs_check` stays true until then. If a worker crashes halfway, another one continues.
server/src/serve-waitlist.ts:29:      `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
server/src/serve-waitlist.ts:32:    if (!state?.needs_check) return null; // another worker finished it
server/src/serve-waitlist.ts:35:       WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UPDATE`,
server/src/serve-waitlist.ts:50:        `SELECT 1 FROM waitlist_entries WHERE id = $1 AND status = 'waiting' FOR UPDATE`,
server/src/serve-waitlist.ts:67:    await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section])
server/src/end-hold.ts:83:     ORDER BY section FOR UPDATE`,
server/src/end-hold.ts:91:  const [hold] = await tx.query(`SELECT event_id, user_id, status FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
server/src/end-hold.ts:95:     WHERE hs.hold_id = $1 ORDER BY s.id FOR UPDATE OF s`,
server/src/end-hold.ts:125:    `UPDATE sections SET needs_check = true WHERE event_id = $1 AND section IN (
server/src/waitlist.ts:11:    const [locked] = await tx.query(`SELECT 1 FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`, [
```

</details>

<details><summary><code>10:19</code> Bash: Show my copy script, the free capacity of this machine and the state of the project</summary>

```
cat /scratch/mutant.sh; echo; nproc; free -g | sed -n 2p; uptime; cd /project && git status --short && git log --oneline production..HEAD && docker compose ps --format '{{.Service}} {{.Status}}'
```
Result:

```
S=/scratch; n=$1; shift; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
timeout 100 docker compose run --rm --no-deps test npx jest --runInBand "$@" >test.log 2>&1
{ echo "=== $n"; grep -E '●.*›|● confirm|^Tests:|^ +[-+] +("|[a-z]+")|Last seen|Received: ' test.log | awk '!x[$0]++' | cut -c1-170 | head -16; } >out.log
docker compose --profile test down -v --rmi local >/dev/null 2>&1; cat out.log

8
Mem:              30          14           3           0          16          16
 13:19:26 up  3:13,  1 user,  load average: 0.88, 0.73, 0.58
?? TASK.md6cf4b45 Test that a release is not lost while a worker finishes a section
95c350a Give released seats to the waitlist first
dda1de3 Add failing tests for the waitlist, offers and T3
api-1 Up 3 minutes (healthy)
api-2 Up 3 minutes (healthy)
postgres Up 5 minutes (healthy)
proxy Up 5 minutes (healthy)
redis Up 5 minutes (healthy)
worker-1 Up 3 minutes
worker-2 Up 3 minutes
```

</details>

<details><summary><code>10:19</code> Bash: Read what the approved spec says about the waitlist, to compare it with the code</summary>

```
grep -nE -i 'releasing|needs_check|waitlist|T3|offer' SPEC.md | cut -c1-260
```
Result:

```
13:**Seat.** Users see `releasing` as `held`, and their own held seats as `mine`.
18:    free --> held: hold or offer
21:    held --> releasing: released, someone is waiting
22:    releasing --> held: offer
23:    releasing --> free: no waiting entry fits
27:**Hold.** An offer is a hold that has a `waitlist_entry_id`.
39:**Waitlist entry.** `offered` is final, even if the offer expires (D12).
44:    waiting --> offered: gets its one offer
53:| `sections` | event_id, section, **needs_check** | One row per section. It is also the lock for that section's waitlist |
55:| `holds` | id, event_id, user_id, status, created_at, expires_at, waitlist_entry_id | **R2:** unique (event_id, user_id) where status = 'active'. **R7:** unique (waitlist_entry_id), so an entry can never have two offers |
58:| `waitlist_entries` | id, seq, event_id, user_id, section, count, status | Unique (event_id, user_id, section) where status = 'waiting'. `seq` gives the join order |
62:- `needs_check` means "seats were released here and the waitlist has not been fully served yet".
70:> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold
79:2. For each section: if anyone is waiting, set the seats to `releasing` and `needs_check = true`. Otherwise set them to `free`.
85:3. Release as `expired`. Commit, then queue a waitlist check for each section with `needs_check`.
111:2. Release as `cancelled`. Commit, then queue the waitlist checks.
113:### Join and leave the waitlist
115:- **Join:** lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock means that a release either sees this entry or happened before it.
116:- **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.
118:### Check the waitlist (worker)
120:Each round is one transaction and makes **at most one offer**. Two workers that each make several offers in one transaction can block each other. That deadlock was reproduced in a test database.
123:1. Lock the section. If `needs_check` is false, stop.
124:2. Lock the section's `free` and `releasing` seats.
126:4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
127:5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.
134:- **`/me`:** `activeHold` ignores an overdue hold. `waitlist` lists waiting entries with their position, and offered entries with an extra `offer` field (`active` or `expired`, and `expiresAt`). An expired offer stays in the list until the user joins that 
139:Jobs carry only an id. Each worker also runs a **sweep**, one second after its last one ended. It finds overdue holds and sections with `needs_check`, and runs the same functions as the jobs. If one item fails, it logs the error and goes on to the next.
144:| After the commit, before the job is queued | An active hold with its `expires_at`, or `needs_check = true` | The sweep |
145:| Between two offers | `needs_check` is still true | The sweep, from the next entry |
162:| **T3** | Sold-out section, 2 seats released, 3 people waiting for 1 each. A table lock on `waitlist_entries` freezes the real worker just after its first write, the offer's hold. The test kills its database connection. Whichever worker takes over is kill
166:The consistency check: no seat belongs to two active or confirmed holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking. It reads the hold statuses and not `live`, so it can 
171:- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
175:- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
```

</details>

<details><summary><code>10:19</code> Read: /project/server/src/background.ts</summary>

Result:

```
[81 lines of this file were read]
```

</details>

<details><summary><code>10:20</code> Bash: Add a test for each of the two uncovered locks and run the waitlist tests</summary>

```
cat server/test/support/gate.ts | head -45 && python3 - <<'EOF'
p='server/test/waitlist.test.ts'; s=open(p,encoding='utf-8').read()
a="If it does not, we go on anyway and Ali loses his turn below."; assert s.count(a)==1
s=s.replace(a,"If it does not, we go on anyway and Ali gets no offer below.")
old="  test('releases in all sections at once, with the same people waiting everywhere'"; assert s.count(old)==1
s=s.replace(old,"""  test('20 people who join at the same moment get the places 1 to 20', async () => {
    const people = Array.from({ length: 20 }, (_, i) => `fan-${i}`);
    const replies = await Promise.all(people.map((user, i) => join(eventId, user, 'B', 1, i % 2 === 0 ? API_1 : API_2)));
    const places = replies.map((reply) => reply.body.position);
    expect([...places].sort((a, b) => a - b)).toEqual(people.map((_, i) => i + 1));
    // The place they were told is the place they really have.
    const now = await Promise.all(people.map(async (user) => (await me(user)).waitlist[0].position));
    expect(now).toEqual(places);
  });

  test('a cancel does not deadlock with a worker that is still locking the free seats', async () => {
    const holdId = await holdSeats('omar', ['B-4-7']);
    await join(eventId, sara, 'B', 1);
    // Workers lock the free seats in id order, so this stops them at the very first one.
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-1-1' FOR UPDATE`, [eventId]);
    let cancelling;
    try {
      await cancel(holdId, 'omar');
      await waitUntilBlocked(db, { worker: 1 });
      // The worker saw B-9-9 as free and still has to lock it. Meanwhile Lina takes it and cancels.
      const second = await holdSeats('lina', ['B-9-9']);
      cancelling = cancel(second, 'lina');
      await waitUntilBlocked(db, { worker: 1, api: 1 });
    } finally {
      await gate.open();
    }
    expect((await cancelling!).status).toBe(204);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [sara]: ['B-1-1'] });
    expect(await seatStatus(eventId, 'B-9-9')).toBe('free');
  });

"""+old); open(p,'w',encoding='utf-8').write(s)
EOF
docker compose build test 2>&1 | grep -oE '[a-z/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npx jest --runInBand test/waitlist --verbose 2>&1 | grep -E '✕|20 people|deadlock|^Tests:|^    [+-] |Last seen|rror: ' | head -30
```
Result:

```
import type { Pool } from 'pg';
import { waitUntil } from './wait';

/**
 * Makes requests overlap for certain. The test takes a lock that the requests need, waits until
 * Postgres shows them blocked, and only then lets go. `sql` takes the lock.
 */
export async function closeGate(db: Pool, sql: string, values: unknown[]) {
  const client = await db.connect();
  await client.query('BEGIN');
  await client.query(sql, values);
  let open = false;
  return {
    async open() {
      if (open) return;
      open = true;
      await client.query('COMMIT');
      client.release();
    },
  };
}

/**
 * Waits until services have at least this many transactions blocked on a lock.
 * A name also matches as a beginning: 'worker' counts worker-1 and worker-2 together.
 */
export async function waitUntilBlocked(db: Pool, expected: Record<string, number>): Promise<void> {
  await waitUntil(`blocked transactions ${JSON.stringify(expected)}`, async () => {
    const { rows } = await db.query(
      `SELECT application_name AS name FROM pg_stat_activity WHERE wait_event_type = 'Lock'`,
    );
    const blocked = rows.map((row) => row.name as string);
    const done = Object.entries(expected).every(
      ([name, count]) => blocked.filter((service) => service.startsWith(name)).length >= count,
    );
    return { done, saw: blocked };
  });
}
    ✓ 20 people who join at the same moment get the places 1 to 20 (45 ms)
    ✓ a cancel does not deadlock with a worker that is still locking the free seats (43 ms)
Tests:       29 passed, 29 total
```

</details>

<details><summary><code>10:20</code> Bash: Break four locks and checks in parallel copies while killing a real worker container on the main stack</summary>

```
git add server && git commit -q -m "Test the section locks of joining and cancelling

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
python3 - <<'EOF'
p='/scratch/mutate.py'; s=open(p).read()
s=s.replace("{ 'commitearly'","""L="`SELECT 1 FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`"
{ 'joinnolock':    lambda: sub('waitlist.ts',L,L.replace(' FOR UPDATE','')),
  'releasenolock': lambda: sub('end-hold.ts',"     ORDER BY section FOR UPDATE`,","     ORDER BY section`,"),
  'leavenocheck':  lambda: sub(W,"      if (!waiting) continue; // left the waitlist just now\\n","      void waiting;\\n"),
  'flagwithoffer': lambda: (sub(W,"if (!state?.needs_check) return null;","if (!state) return null;"), sub(W,"      return hold.id;\\n","      await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section]);\\n      return hold.id;\\n")),
  'commitearly'""",1); open(p,'w').write(s)
p='/scratch/mutant.sh'; s=open(p).read()
a=s.index("{ echo \"=== $n\""); b=s.index("docker compose --profile test down")
s=s[:a]+"""{ echo "=== $n"; grep -E '^Tests:' test.log; grep -E '^  ●' test.log | awk '!x[$0]++' | cut -c1-150; echo '  -- details'; grep -E '^    +[-+] +("|[a-z]+"|[0-9])|Last seen|Received: |rror: ' test.log | awk '!x[$0]++' | cut -c1-150 | head -8; docker compose logs postgres --no-log-prefix 2>&1 | grep -c 'deadlock detected' | sed 's/^/  deadlocks in Postgres: /'; } >out.log
"""+s[b:]; open(p,'w').write(s)
EOF
( cd $S; for n in joinnolock releasenolock leavenocheck flagwithoffer; do bash mutant.sh $n test/waitlist test/t3 > $S/res-$n.txt 2>&1 & done; wait ) &
bg=$!
# --- the real worker container, on the main stack
cat > $S/kill-worker.sh <<'EOF'
B=localhost:8080; ev=summer-concert
j() { node -pe "const b=JSON.parse(require('fs').readFileSync(0));$1"; }
P() { docker compose exec -T postgres psql -U seats -At "$@" 2>/dev/null; }
post() { curl -s -X POST "$B$2" -H "X-User-Id: $1" -H 'Content-Type: application/json' -d "$3"; }
run=$RANDOM
free=($(curl -s $B/events/$ev/seats -H 'X-User-Id: x' | j "b.filter(s=>s.section==='A'&&s.status==='free').map(s=>s.seatId).join(' ')"))
echo "free seats in A: ${#free[@]}"; last=("${free[@]:0:2}"); rest=("${free[@]:2}")
H=$(post omar-$run /events/$ev/holds "{\"seatIds\":[\"${last[0]}\",\"${last[1]}\"]}" | j b.holdId)
for ((i=0;i<${#rest[@]};i+=6)); do ids=$(printf '"%s",' "${rest[@]:i:6}"); h=$(post buyer-$run-$i /events/$ev/holds "{\"seatIds\":[${ids%,}]}" | j b.holdId); post buyer-$run-$i /holds/$h/confirm '' >/dev/null; done
echo "section A sold out, except ${last[*]} held by omar"
for u in sara ali huda; do post $u-$run /events/$ev/waitlist '{"section":"A","count":1}' | j "'$u waits at place '+b.position"; done
docker compose exec -T postgres psql -U seats -q >/dev/null 2>&1 <<SQL &
BEGIN; LOCK TABLE waitlist_entries IN SHARE MODE; SELECT pg_sleep(5); COMMIT;
SQL
sleep 0.4; curl -s -o /dev/null -w "omar cancels: %{http_code}\n" -X DELETE $B/holds/$H -H "X-User-Id: omar-$run"
W=; for i in $(seq 1 60); do W=$(P -c "select application_name from pg_stat_activity where application_name like 'worker%' and wait_event_type='Lock' and query like 'UPDATE waitlist_entries%'" | head -1); [ -n "$W" ] && break; sleep 0.05; done
[ -n "$W" ] || { echo "no worker was frozen"; exit 1; }
echo "frozen after inserting the offer's hold: $W"; docker compose kill -s KILL $W >/dev/null 2>&1; echo "container state of $W: $(docker inspect -f '{{.State.Status}}, exit code {{.State.ExitCode}}' seat-booking-$W-1)"
echo "offers right after the kill: $(P -c "select count(*) from holds where waitlist_entry_id is not null and user_id like '%-$run'")"
wait
for i in $(seq 1 100); do [ "$(P -c "select needs_check from sections where event_id='$ev' and section='A'")" = f ] && break; sleep 0.1; done
P -c "select e.user_id||': '||e.status||coalesce(', seat '||(select string_agg(hs.seat_id,',') from holds h join hold_seats hs on hs.hold_id=h.id where h.waitlist_entry_id=e.id),'') from waitlist_entries e where e.user_id like '%-$run' order by seq"
docker compose start $W >/dev/null 2>&1; echo "started $W again"
EOF
bash $S/kill-worker.sh; wait $bg; cat $S/res-*.txt; rm -rf $S/mut-*
```
Result:

```
free seats in A: 100
section A sold out, except A-1-1 A-1-2 held by omar
sara waits at place 1
ali waits at place 2
huda waits at place 3
omar cancels: 204
frozen after inserting the offer's hold: worker-2
container state of worker-2: exited, exit code 137
offers right after the kill: 0
sara-7214: offered, seat A-1-1
ali-7214: offered, seat A-1-2
huda-7214: waiting
started worker-2 again
=== flagwithoffer
Tests:       4 failed, 27 passed, 31 total
  ● when the waitlist is checked › joining while seats are free brings no offer, and neither does a repeated job (decision 3)
  ● races with the waitlist › someone who joins just before a release gets the offer
  ● races with the waitlist › releases in all sections at once, with the same people waiting everywhere
  ● T3: a worker crashes while it gives released seats to the waitlist › between the first offer and the second
  -- details
    -     "position": 1,
    -     "status": "waiting",
    +     "position": null,
    +     "status": "offered",
    +   "section B has seats waiting to be released, but nobody will check it",
    +   "section A has seats waiting to be released, but nobody will check it",
    +   "section C has seats waiting to be released, but nobody will check it",
    +   "section D has seats waiting to be released, but nobody will check it",
  deadlocks in Postgres: 0
=== joinnolock
Tests:       1 failed, 30 passed, 31 total
  ● races with the waitlist › 20 people who join at the same moment get the places 1 to 20
  -- details
    +   1,
    +   2,
    -   4,
    -   5,
    -   6,
    -   7,
    -   8,
    -   9,
  deadlocks in Postgres: 0
=== leavenocheck
Tests:       2 failed, 29 passed, 31 total
  ● races with the waitlist › leaving and getting an offer at the same moment, the leaving comes first
  ● races with the waitlist › a release that arrives while a worker decides that nobody fits is not lost
  -- details
    -   "ali-4f952d49-8ff4-46f6-be10-b910fe91b24a": Array [
    +   "sara-8f007e39-99e7-4008-a73f-2c35d2a75099": Array [
    -   "ali-418e886d-6498-4aab-908f-06ee0503a907": Array [
    +   "sara-b1cf74ec-b044-4503-9ac2-102553a4d59e": Array [
    -     "B-4-8",
  deadlocks in Postgres: 0
=== releasenolock
Tests:       2 failed, 29 passed, 31 total
  ● races with the waitlist › someone who joins just before a release gets the offer
  ● races with the waitlist › a cancel does not deadlock with a worker that is still locking the free seats
  -- details
    Waited 10 seconds for: blocked transactions {"api-1":1,"api-2":1}. Last seen: ["api-1"]
    >  9 |     if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
    Received: 500
  deadlocks in Postgres: 1
```

</details>

<details><summary><code>10:21</code> Bash: Show the parts of the spec, the mistakes log and the comments that explain the locks</summary>

```
sed -n '64,88p;106,130p;160,177p' SPEC.md; echo ------; tail -12 AI_MISTAKES.md; echo ------; grep -n -B1 -A6 'Locks the sections of a hold' server/src/end-hold.ts; grep -n 'lock puts joins' server/src/waitlist.ts
```
Result:

```
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.

## 3. Transactions

**Lock order, the same everywhere:**

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold

Each transaction takes all its row locks before its first write (claiming the key is the one exception, and it comes before everything else). Isolation is READ COMMITTED. The clock is `clock_timestamp()`, read after the last lock, because `now()` stays frozen at the start of the transaction.

### Release (shared by cancel and expire)

Input: a hold whose sections, row and seats are already locked.

1. Set the hold to `cancelled` or `expired`, and its `hold_seats` to `live = false`.
2. For each section: if anyone is waiting, set the seats to `releasing` and `needs_check = true`. Otherwise set them to `free`.

### Expire a hold (worker, or the API before a new hold)

1. Lock the hold's sections, the hold, then its seats. The seats of a hold never change, so they can be read before locking.
2. Stop if the hold isn't `active` or `expires_at` is still ahead. This makes a repeated or early job harmless.
3. Release as `expired`. Commit, then queue a waitlist check for each section with `needs_check`.

### Create a hold

4. Set the hold to `confirmed` and the seats to `booked`, insert the booking, save the response, commit.

### Cancel

1. Lock the sections, the hold, then the seats. Missing or someone else's: 404. Not active, or overdue: `HOLD_NOT_ACTIVE`.
2. Release as `cancelled`. Commit, then queue the waitlist checks.

### Join and leave the waitlist

- **Join:** lock the section, insert the entry with `ON CONFLICT DO NOTHING` (no row: `ALREADY_ON_WAITLIST`), count the position. The section lock means that a release either sees this entry or happened before it.
- **Leave:** one `UPDATE ... WHERE status = 'waiting'`. If an offer got there first, answer `ENTRY_NOT_WAITING`.

### Check the waitlist (worker)

Each round is one transaction and makes **at most one offer**. Two workers that each make several offers in one transaction can block each other. That deadlock was reproduced in a test database.

0. Expire any overdue holds of users waiting in this section, each in its own transaction. Otherwise a person could be skipped because of a hold that is already over.
1. Lock the section. If `needs_check` is false, stop.
2. Lock the section's `free` and `releasing` seats.
3. Go through the waiting entries by `seq`, skipping those that need too many seats or whose user has an active hold (D2). Lock the entry and insert the hold with `ON CONFLICT DO NOTHING`. If the user just got another hold, try the next entry.
4. **Offer made:** set the entry to `offered`, add `hold_seats`, set the seats to `held`. Commit, queue the expiry job, start the next round.
5. **Nobody fits:** set `releasing` seats to `free` and `needs_check = false`. Commit and stop.

Choosing seats: the first run of neighbouring numbers in one row, otherwise the first free seats in the section.

| **T1** | Gate on the seat row. 100 requests to each API. Release when both APIs have requests waiting | One 201, 199 `SEAT_UNAVAILABLE`, one live `hold_seats` row | Not locking the seats |
| **T2** | Gate on the hold row, which also sets `expires_at` a moment ahead. Send the confirm and queue the real expiry job. When both are blocked, let go before, around or after `expires_at`. 50 runs, alternating which is sent first | Either a 200, a booking and booked seats, or a 409, an expired hold and released seats. If the gate opened after `expires_at`, the confirm must lose. Both outcomes occur in the 50 runs | Not locking the hold in confirm |
| **T3** | Sold-out section, 2 seats released, 3 people waiting for 1 each. A table lock on `waitlist_entries` freezes the real worker just after its first write, the offer's hold. The test kills its database connection. Whichever worker takes over is killed too. Then let go | First two people have one offer each, for different seats. The third is waiting. `needs_check` is false | Committing after the first write |
| **T4** | 15 different seats. 8 requests to one API and 7 to the other, all at once. Each API alone is under 10, so a limit kept in memory would let all 15 through | One 201, nine `ACTIVE_HOLD_EXISTS`, five 429 with a valid `Retry-After` | Counting in memory. A limit that reads and adds in two steps may only fail sometimes |
| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |

The consistency check: no seat belongs to two active or confirmed holds, seat statuses match their holds, no user has two active holds, no entry has two offers, and every confirmed hold has one booking. It reads the hold statuses and not `live`, so it can also catch a mistake in `live`.

## 6. Known limits

- **T1 overlap:** only as many requests as there are database connections can wait on the seat at once. The rest queue inside the API.
- **T3 crash:** the test kills the worker's database connection, not its process. Postgres sees the same thing in both cases.
- **A very popular seat** can use up an API's database connections while requests wait for it. This belongs in DESIGN.md as one of the first things to break.
- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
- **Large groups** can wait a long time, because R7 lets smaller entries behind them go first.
- **An offer can surprise someone:** a user who gets an offer can't hold other seats until they confirm or cancel it (R2). The page must show the offer when this happens.
- **Old idempotency keys** are never deleted, only reused.
------

## 6. The proxy could answer 502 for several seconds after both APIs restarted

- **What was wrong:** The proxy kept nginx's default, which ignores a server for 10 seconds after one failed connection. After both APIs were recreated, every request could fail even though both were healthy again.
- **How it was found:** While looking for the cause of mistake 5, by recreating both APIs and asking the proxy right away.
- **Fix:** nginx now tries both servers every time (`max_fails=0`), gives up on a connection after 1 second, and looks up addresses every second. There is no automated test for this, only the manual check: 40 of 40 requests succeeded.

## 7. A test passed even without the code it was meant to check

- **What was wrong:** In phase 3, a user with an overdue hold must be able to make a new one, so the API expires the old hold first. The first test for this asked for the same seats again. Without that code, the request still waited behind the worker for the same seat, and the test passed anyway.
- **How it was found:** The AI looked for protections that no test covered, then removed this one in a copy of the project. The old test still passed.
- **Fix:** The test now asks for a mix of old and new seats, leaving out the seat that the worker is waiting for. Without the protection, it fails.
------
73-/**
74: * Locks the sections of a hold that may be released. This comes before every other lock.
75- * It keeps people from joining the waitlist while we look whether anybody is waiting.
76- */
77-async function lockSections(tx: EntityManager, holdId: string): Promise<void> {
78-  if (!isUuid(holdId)) return;
79-  await tx.query(
80-    `SELECT 1 FROM sections WHERE (event_id, section) IN (
1 matches in 1 files:

10:0:a release either sees this entry, or happened before it.
```

</details>

<details><summary><code>10:21</code> Bash: Correct the spec and comments, then run the full suite eight times in random order, split over two copies</summary>

```
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('server/src/end-hold.ts',(""" * Locks the sections of a hold that may be released. This comes before every other lock.
 * It keeps people from joining the waitlist while we look whether anybody is waiting.
""",""" * Locks the sections of a hold that may be released, before any of its seats. A worker locks in the same order.
 * If we locked the seats first, a worker could hold the section and wait for our seat while we wait for
 * the section: a deadlock.
"""))
sub('server/src/waitlist.ts',("    // The lock puts joins and releases in one order: a release either sees this entry, or happened before it.\n",
"    // People join one at a time, so seq follows the order of the commits and nobody is told the same position twice.\n"))
sub('server/src/serve-waitlist.ts',("    // 1. Lock. Only one worker at a time serves a section.\n",
"    // 1. Lock. Only one worker at a time serves a section, and no seats can be released here until we commit.\n    // Otherwise step 3 could clear needs_check just after a release had set it.\n"))
sub('SPEC.md',
("count the position. The section lock means that a release either sees this entry or happened before it.",
 "count the position. The section lock makes people join one at a time. Without it, two people could be told the same position, and `seq` might not follow the order of the commits."),
("1. Lock the sections, the hold, then the seats. Missing or someone else's: 404.",
 "1. Lock the sections, the hold, then the seats. The sections come first because the worker also locks a section before its seats. The other way round, the two can deadlock. Missing or someone else's: 404."),
("1. Lock the section. If `needs_check` is false, stop.",
 "1. Lock the section. If `needs_check` is false, stop. The lock also makes a release wait until this round is over, so step 5 can't clear a `needs_check` that a release has just set."))
s=open('AI_MISTAKES.md',encoding='utf-8').read().rstrip('\n')
s+="""

## 8. The locks were right, but the reason written for them was wrong

- **What was wrong:** SPEC.md and the code comments said that joining and releasing lock the section so that a release either sees a new entry or happens before it. That is true even without the locks. The real reasons were missing: joining needs the lock so that two people don't get the same position, and releasing needs it to avoid a deadlock with a worker. No test covered either reason. The first tests also passed without the worker's own section lock, which stops a release from being lost.
- **How it was found:** The AI removed protections one at a time in copies of the project. All 28 waitlist and T3 tests still passed without the worker's section lock, so it checked what each of the other section locks was really for.
- **Fix:** Three new tests. Without the locks they fail with an offer that never comes, two people at the same position, and a 500 caused by a deadlock. The spec and the comments now give the real reasons. The code itself did not change.
"""
open('AI_MISTAKES.md','w',encoding='utf-8').write(s)
EOF
git add -A SPEC.md AI_MISTAKES.md server && git commit -q -m "Correct the reasons given for the section locks

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git status --short
S=/scratch
sed -i "s/^{ 'joinnolock': /{ 'clean1': lambda: None, 'clean2': lambda: None,\n  'joinnolock': /" $S/mutate.py
cat > $S/repeat.sh <<'EOF'
# repeat.sh <copy name> <runs>: the full suite in random order, in its own copy of the project
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d && { docker compose build migrate test && docker compose up -d --wait --no-build proxy worker-1 worker-2; } >up.log 2>&1 || { echo "$n: STACK FAILED"; tail -5 up.log; }
s=$(date +%s); docker compose run --rm --no-deps test sh -c "for i in \$(seq 1 $2); do npm test -- --randomize; done" >test.log 2>&1
echo "=== $n: $2 full runs in $(( $(date +%s)-s ))s"; grep -E '^Tests:|●.*›|^T2|Last seen' test.log | sort | uniq -c
echo "  Postgres errors, except refused duplicates:"; docker compose logs postgres --no-log-prefix 2>&1 | grep -E 'ERROR|FATAL' | sed -E 's/^[0-9: .-]+UTC \[[0-9]+\] //' | sort | uniq -c
echo "  API and worker errors:"; docker compose logs api-1 api-2 worker-1 worker-2 --no-log-prefix 2>&1 | grep ERROR | sed -E 's/\x1b\[[0-9;]*m//g; s/.*ERROR //; s/[0-9a-f]{8}-[0-9a-f-]{27}/<id>/g; s/section [A-E]/section X/' | sort | uniq -c
docker compose --profile test down -v --rmi local >/dev/null 2>&1
EOF
(cd $S; bash repeat.sh clean1 4 > $S/res-clean1.txt 2>&1 & bash repeat.sh clean2 4 > $S/res-clean2.txt 2>&1 & wait) ; cat $S/res-clean*.txt; rm -rf $S/mut-*
```
Result:

```
?? TASK.md
=== clean1: 4 full runs in 68s
      3   ● races with the waitlist › 20 people who join at the same moment get the places 1 to 20
      1 T2: the confirm won 24 runs, the expiry won 26
      2 T2: the confirm won 25 runs, the expiry won 25
      1 T2: the confirm won 26 runs, the expiry won 24
      1 Tests:       116 passed, 116 total
      3 Tests:       1 failed, 115 passed, 116 total
  Postgres errors, except refused duplicates:
      4 ERROR:  duplicate key value violates unique constraint "idempotency_keys_pkey"
      4 ERROR:  duplicate key value violates unique constraint "one_active_hold_per_user"
      4 ERROR:  duplicate key value violates unique constraint "one_booking_per_hold"
      4 ERROR:  duplicate key value violates unique constraint "one_live_hold_per_seat"
      4 ERROR:  duplicate key value violates unique constraint "one_offer_per_entry"
      4 ERROR:  duplicate key value violates unique constraint "one_waiting_entry_per_section"
      4 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== clean2: 4 full runs in 60s
      3   ● races with the waitlist › 20 people who join at the same moment get the places 1 to 20
      1 T2: the confirm won 23 runs, the expiry won 27
      1 T2: the confirm won 24 runs, the expiry won 26
      1 T2: the confirm won 25 runs, the expiry won 25
      1 T2: the confirm won 27 runs, the expiry won 23
      1 Tests:       116 passed, 116 total
      3 Tests:       1 failed, 115 passed, 116 total
  Postgres errors, except refused duplicates:
      4 ERROR:  duplicate key value violates unique constraint "idempotency_keys_pkey"
      4 ERROR:  duplicate key value violates unique constraint "one_active_hold_per_user"
      4 ERROR:  duplicate key value violates unique constraint "one_booking_per_hold"
      4 ERROR:  duplicate key value violates unique constraint "one_live_hold_per_seat"
      4 ERROR:  duplicate key value violates unique constraint "one_offer_per_entry"
      4 ERROR:  duplicate key value violates unique constraint "one_waiting_entry_per_section"
      4 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
```

</details>

<details><summary><code>10:23</code> Bash: Reproduce the failing test and look at the stored waitlist entries of its users</summary>

```
T() { docker compose run --rm --no-deps test npx jest --runInBand test/waitlist -t '20 people' 2>&1 | grep -E '^Tests:|waitlist.test.ts:[0-9]+:|^    [+-] ' | head -${1:-14}; }
echo "== again on the main stack, where it already ran once"; T
echo "== the entries of one of the test's users"; docker compose exec -T postgres psql -U seats -c "select seq, event_id, status, (select count(*) from waitlist_entries w where w.event_id=e.event_id and w.section=e.section and w.status='waiting' and w.seq<=e.seq) as place from waitlist_entries e where user_id='fan-3' order by seq"
echo "== people with the same place in one event (should be none)"; docker compose exec -T postgres psql -U seats -At -c "select event_id, count(*), count(distinct seq) from waitlist_entries where user_id like 'fan-%' group by event_id"
```
Result:

```
== again on the main stack, where it already ran once
    - Expected  - 12
    + Received  + 12
    +   2,
    -   2,
    -   12,
    +   3,
    +   8,
    -   8,
    -   19,
    +   7,
    +   9,
    -   17,
    -   3,
    -   14,
== the entries of one of the test's users
 seq |                 event_id                  | status  | place 
-----+-------------------------------------------+---------+-------
 143 | test-cb84482d-1e79-4ec0-b8cd-9681b9ca79de | waiting |     3
 236 | test-7adba0d7-7907-41ac-add0-aa29da80f9d9 | waiting |    12
(2 rows)

== people with the same place in one event (should be none)
test-7adba0d7-7907-41ac-add0-aa29da80f9d9|20|20
test-cb84482d-1e79-4ec0-b8cd-9681b9ca79de|20|20
```

</details>

<details><summary><code>10:23</code> Bash: Fix the test, repeat the full suite in two copies, break the join lock again and test the waitlist without Redis</summary>

```
python3 - <<'EOF'
p='server/test/waitlist.test.ts'; s=open(p,encoding='utf-8').read()
a="(_, i) => `fan-${i}`);"; assert s.count(a)==1; s=s.replace(a,"() => uniqueId('fan'));"); open(p,'w',encoding='utf-8').write(s)
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 9. A new test only passed the first time

- **What was wrong:** The test for 20 people joining at once used the same 20 names in every run. `GET /me` lists a user's entries for all events, so the second run read the entries of the first one and failed.
- **How it was found:** By running the full suite 4 times on each of two fresh copies. In both, the test passed once and then failed 3 times. The database showed that the places themselves were right.
- **Fix:** The test now makes new names each time, like the other tests that read `/me`.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
docker compose build test 2>&1 | grep -oE 'error TS.*'
docker compose run --rm --no-deps test sh -c 'for i in 1 2 3 4 5; do npx jest --runInBand test/waitlist -t "20 people" 2>&1 | grep -E "^Tests:"; done' 2>/dev/null | sort | uniq -c
git add server AI_MISTAKES.md && git commit -q -m "Make the test for joining at once repeatable

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
cat > $S/redis-down.sh <<'EOF'
B=localhost:8080; ev=summer-concert; run=$RANDOM
j() { node -pe "const b=JSON.parse(require('fs').readFileSync(0));$1"; }
P() { docker compose exec -T postgres psql -U seats -At "$@" 2>/dev/null; }
post() { curl -s -X POST "$B$2" -H "X-User-Id: $1" -H 'Content-Type: application/json' -d "$3"; }
docker compose stop -t 1 redis >/dev/null 2>&1
H=$(post omar-$run /events/$ev/holds '{"seatIds":["C-5-5"]}' | j b.holdId)
echo "Redis stopped. sara joins at place $(post sara-$run /events/$ev/waitlist '{"section":"C","count":1}' | j b.position)"
s=$(date +%s%N); curl -s -o /dev/null -w "omar cancels: %{http_code} in %{time_total}s\n" -X DELETE $B/holds/$H -H "X-User-Id: omar-$run"
for i in $(seq 1 100); do r=$(P -c "select hs.seat_id from holds h join hold_seats hs on hs.hold_id=h.id where h.user_id='sara-$run'"); [ -n "$r" ] && break; sleep 0.05; done
echo "sara got ${r:-NOTHING} after about $(( ($(date +%s%N)-s)/1000000 )) ms"
docker compose start redis >/dev/null 2>&1; until curl -s $B/health | grep -q '"redis":"up"'; do sleep 0.2; done; echo "Redis is back"
EOF
(cd $S; bash repeat.sh clean1 4 > $S/res-clean1.txt 2>&1 & bash repeat.sh clean2 4 > $S/res-clean2.txt 2>&1 & bash mutant.sh joinnolock test/waitlist > $S/res-joinnolock.txt 2>&1 & wait) &
bg=$!; bash $S/redis-down.sh; wait $bg; grep -vE 'violates unique' $S/res-clean1.txt; grep -vE 'violates unique' $S/res-clean2.txt; cat $S/res-joinnolock.txt; rm -rf $S/mut-*
```
Result:

```
      5 Tests:       28 skipped, 1 passed, 29 total
Redis stopped. sara joins at place 1
omar cancels: 204 in 0.003335s
sara got C-1-1 after about 304 ms
Redis is back
=== clean1: 4 full runs in 52s
      1 T2: the confirm won 21 runs, the expiry won 29
      2 T2: the confirm won 23 runs, the expiry won 27
      1 T2: the confirm won 25 runs, the expiry won 25
      4 Tests:       116 passed, 116 total
  Postgres errors, except refused duplicates:
      4 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== clean2: 4 full runs in 67s
      1 T2: the confirm won 24 runs, the expiry won 26
      1 T2: the confirm won 25 runs, the expiry won 25
      2 T2: the confirm won 26 runs, the expiry won 24
      4 Tests:       116 passed, 116 total
  Postgres errors, except refused duplicates:
      4 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== joinnolock
Tests:       1 failed, 28 passed, 29 total
  ● races with the waitlist › 20 people who join at the same moment get the places 1 to 20
  -- details
    +   1,
    +   2,
    -   4,
    +   3,
    -   6,
    -   7,
    -   8,
    +   5,
  deadlocks in Postgres: 0
```

</details>

**AI, 10:25:**

All clean: 8 of 8 full runs passed, and the only errors in the logs are the four connections per run that T3 kills on purpose. Last step: the official `npm test`, then I shut down my own stack.

<details><summary><code>10:25</code> Bash: Run the official test command, then stop my own containers and check that nothing is left</summary>

```
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites:|Tests:)|^T2|error TS|●.*›'; grep -nE 'FOR UPDATE|needs_check = false|return hold.id|ON CONFLICT' server/src/serve-waitlist.ts server/src/insert-hold.ts | cut -c1-130; docker compose --profile test down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-')"; docker ps --format '{{.Names}}' | sort | tr '\n' ' '; echo; git status --short; git log --oneline production..HEAD; ls /scratch | grep -c '^mut-'
```
Result:

```
PASS test/waitlist.test.ts
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/schema.test.ts
PASS test/expiry.test.ts
PASS test/t3-worker-crash.test.ts
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
T2: the confirm won 22 runs, the expiry won 28
FAIL test/health.test.ts
  ● GET /health through the proxy › is answered by both API instances
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Test Suites: 1 failed, 13 passed, 14 total
Tests:       1 failed, 115 passed, 116 total
server/src/serve-waitlist.ts:30:      `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
server/src/serve-waitlist.ts:36:       WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UP
server/src/serve-waitlist.ts:51:        `SELECT 1 FROM waitlist_entries WHERE id = $1 AND status = 'waiting' FOR UPDATE`,
server/src/serve-waitlist.ts:60:      return hold.id;
server/src/serve-waitlist.ts:68:    await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`,
server/src/insert-hold.ts:19:     ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
my containers left: 0
other-container other-postgres other-container other-project-backend-1 other-project-pgadmin-1 other-project-postgres-1 other-project-redis-1 other-project-worker-1 other-container other-container other-container other-container other-container other-container other-container other-container other-container other-container other-container 
?? TASK.mdf515433 Make the test for joining at once repeatable
5afa270 Correct the reasons given for the section locks
c7eca22 Test the section locks of joining and cancelling
6cf4b45 Test that a release is not lost while a worker finishes a section
95c350a Give released seats to the waitlist first
dda1de3 Add failing tests for the waitlist, offers and T3
0
```

</details>

<details><summary><code>10:25</code> Skill: superpowers:systematic-debugging</summary>

```
superpowers:systematic-debugging: health.test.ts "is answered by both API instances" failed once in the final npm test on the main stack, after 16 full runs without this failure in fresh copies
```

</details>

<details><summary><code>10:25</code> Bash: Read the failing test, the proxy settings and how the test command starts the services</summary>

```
cat server/test/health.test.ts | head -60; echo -----; cat proxy/default.conf; echo -----; cat package.json; sed -n '/^  proxy:/,/^  [a-z].*:$/p;/^  test:/,$p' docker-compose.yml
```
Result:

```
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { openLink } from './support/breakable-link';

async function health(baseUrl: string) {
  const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5_000) });
  return { status: response.status, body: await response.json() };
}

describe('GET /health through the proxy', () => {
  const proxy = 'http://proxy:8080';

  test('shows that the database and Redis are up', async () => {
    expect(await health(proxy)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('is answered by both API instances', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) seen.add((await health(proxy)).body.instance);
    expect([...seen].sort()).toEqual(['api-1', 'api-2']);
  });
});

describe('an API with its own links to Postgres and Redis', () => {
  const url = 'http://127.0.0.1:4100';
  let api: ChildProcess;
  let postgres: Awaited<ReturnType<typeof openLink>>;
  let redis: Awaited<ReturnType<typeof openLink>>;

  async function open(redisDelay = 0) {
    postgres = await openLink('postgres', 5432);
    redis = await openLink('redis', 6379, redisDelay);
  }

  async function startApi() {
    api = spawn('node', ['dist/api.js'], {
      env: {
        ...process.env,
        PORT: '4100',
        INSTANCE: 'api-test',
        DATABASE_URL: `postgres://seats:seats@127.0.0.1:${postgres.port}/seats`,
        REDIS_URL: `redis://127.0.0.1:${redis.port}`,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    for await (const line of api.stdout!) if (String(line).includes('API ready')) break;
  }

  afterEach(async () => {
    if (api.exitCode === null && api.signalCode === null) {
      api.kill();
      await once(api, 'exit');
    }
    await Promise.all([postgres.cut(), redis.cut()]);
  });

  test('is only ready once Redis is connected, even when that is slow', async () => {
    await open(100); // slow, but under the 250 ms after which a Redis command counts as failed
    await startApi();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
-----
# Ask Docker's DNS again every second, so a rebuilt API container is found at its new address.
resolver 127.0.0.11 valid=1s ipv6=off;

upstream api {
    zone api 64k;
    # max_fails=0: try both every time. By default nginx ignores a server for 10 seconds after
    # one failed connection, so restarting both APIs would leave nobody to answer.
    server api-1:3000 resolve max_fails=0;
    server api-2:3000 resolve max_fails=0;
[... 12 lines cut ...]
{
  "name": "seat-booking",
  "private": true,
  "description": "Shortcuts only. Everything runs in Docker, so there is nothing to install here.",
  "scripts": {
    "test": "docker compose run --rm --build test"
  }
}
  proxy:
    image: nginx:1.29-alpine
    volumes:
      - ./proxy/default.conf:/etc/nginx/conf.d/default.conf:ro
    ports:
      - "8080:8080"
    depends_on:
      api-1: { condition: service_healthy }
      api-2: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health"]
      interval: 1s
      timeout: 3s
      retries: 60

  web:
  test:
    build:
      context: ./server
      target: test
    image: seat-booking-test
    profiles: ["test"]
    init: true
    environment:
      <<: *server-env
    depends_on:
      proxy: { condition: service_healthy }
      worker-1: { condition: service_started }
      worker-2: { condition: service_started }

volumes:
  postgres-data:
```

</details>

<details><summary><code>10:25</code> Bash: Recreate the API containers behind a running proxy nine times, in three copies, and record which APIs answer</summary>

```
S=/scratch
sed -i "s/^{ 'clean1': /{ 'px1': lambda: None, 'px2': lambda: None, 'px3': lambda: None,\n  'clean1': /" $S/mutate.py
cat > $S/recreate.sh <<'EOF'
# recreate.sh <copy> <rounds>: rebuild the API image behind a running proxy, then watch who answers through the proxy
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d; up() { docker compose up -d --build --wait proxy worker-1 worker-2 >up.log 2>&1 || { echo "UP FAILED"; tail -3 up.log; }; }
ips() { for a in api-1 api-2; do echo -n "$a=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' seat-broken-$n-$a-1) "; done; }
ask() { docker compose exec -T proxy sh -c 'for i in 1 2 3 4 5 6 7 8 9 10; do wget -qO- http://127.0.0.1:8080/health || echo "FAILED"; echo; done' 2>/dev/null | grep -oE 'api-[12]|FAILED' | sort | uniq -c | tr -s ' \n' ' '; }
up; echo "$n start: $(ips)| $(ask)"
for r in $(seq 1 $2); do
  echo "// round $r" >> server/src/api.ts; s0=$(date -u +%Y-%m-%dT%H:%M:%SZ); up; t=$(date +%s%N); line="$n round $r: $(ips)|"; bad=0
  for p in 1 2 3 4 5 6 7 8 9 10; do a=$(ask); at=$(( ($(date +%s%N)-t)/1000000 )); case "$a" in *api-1*api-2*) ok=ok;; *) ok=BAD; bad=1;; esac; line="$line ${at}ms:$ok"; [ $ok = BAD ] && line="$line($a)"; sleep 0.8; done
  echo "$line"
  if [ $bad = 1 ]; then
    echo "  what the proxy's DNS says:"; docker compose exec -T proxy sh -c 'for a in api-1 api-2; do nslookup $a 127.0.0.11 2>/dev/null | grep -A1 Name | tr "\n" " "; wget -qO- -T 2 http://$a:3000/health; echo; done' | sed 's/^/    /'
    echo "  proxy log:"; docker compose logs proxy --since $s0 --no-log-prefix 2>&1 | grep -vE '"GET /health' | tail -8 | cut -c1-220 | sed 's/^/    /'
  fi
done
docker compose --profile test down -v --rmi local >/dev/null 2>&1
EOF
(cd $S; for n in px1 px2 px3; do bash recreate.sh $n 3 > $S/res-$n.txt 2>&1 & done; wait); cat $S/res-px*.txt; rm -rf $S/mut-*
```
Result:

```
px1 start: api-1=172.26.0.7 api-2=172.26.0.4 |  5 api-1 5 api-2 
px1 round 1: api-1=172.26.0.7 api-2=172.26.0.6 | 109ms:BAD( 10 api-1 ) 989ms:BAD( 10 api-1 ) 1871ms:BAD( 10 api-1 ) 2753ms:BAD( 10 api-1 ) 3633ms:BAD( 10 api-1 ) 4512ms:BAD( 10 api-1 ) 5391ms:BAD( 10 api-1 ) 6284ms:BAD( 10 api-1 ) 7168ms:BAD( 10 api-1 ) 8050ms:BAD( 10 api-1 )
  what the proxy's DNS says:
    Name:	api-1 Address: 172.26.0.7 {"database":"up","redis":"up","instance":"api-1"}
    Name:	api-2 Address: 172.26.0.6 {"database":"up","redis":"up","instance":"api-2"}
  proxy log:
    2026/12/26 10:26:05 [error] 21#21: api-1 could not be resolved (2: Server failure)
    2026/12/26 10:26:05 [error] 21#21: api-2 could not be resolved (2: Server failure)
px1 round 2: api-1=172.26.0.7 api-2=172.26.0.6 | 80ms:BAD( 10 api-1 ) 943ms:BAD( 10 api-1 ) 1827ms:BAD( 10 api-1 ) 2701ms:BAD( 10 api-1 ) 3576ms:BAD( 10 api-1 ) 4450ms:BAD( 10 api-1 ) 5325ms:BAD( 10 api-1 ) 6186ms:BAD( 10 api-1 ) 7048ms:BAD( 10 api-1 ) 7914ms:BAD( 10 api-1 )
  what the proxy's DNS says:
    Name:	api-1 Address: 172.26.0.7 {"database":"up","redis":"up","instance":"api-1"}
    Name:	api-2 Address: 172.26.0.6 {"database":"up","redis":"up","instance":"api-2"}
  proxy log:
px1 round 3: api-1=172.26.0.7 api-2=172.26.0.5 | 96ms:ok 973ms:ok 1850ms:ok 2727ms:ok 3605ms:ok 4484ms:ok 5360ms:ok 6242ms:ok 7126ms:ok 8007ms:ok
px2 start: api-1=172.25.0.7 api-2=172.25.0.6 |  5 api-1 5 api-2 
px2 round 1: api-1=172.25.0.7 api-2=172.25.0.6 | 96ms:ok 973ms:ok 1849ms:ok 2726ms:ok 3603ms:ok 4478ms:ok 5356ms:ok 6234ms:ok 7111ms:ok 7997ms:ok
px2 round 2: api-1=172.25.0.7 api-2=172.25.0.6 | 105ms:ok 984ms:ok 1862ms:ok 2739ms:ok 3616ms:ok 4496ms:ok 5374ms:ok 6249ms:ok 7120ms:ok 7995ms:ok
px2 round 3: api-1=172.25.0.6 api-2=172.25.0.7 | 74ms:ok 948ms:ok 1825ms:ok 2709ms:ok 3583ms:ok 4451ms:ok 5320ms:ok 6183ms:ok 7053ms:ok 7933ms:ok
px3 start: api-1=172.24.0.4 api-2=172.24.0.6 |  5 api-1 5 api-2 
px3 round 1: api-1=172.24.0.6 api-2=172.24.0.7 | 106ms:BAD( 10 api-1 ) 982ms:BAD( 10 api-1 ) 1859ms:BAD( 10 api-1 ) 2740ms:BAD( 10 api-1 ) 3619ms:BAD( 10 api-1 ) 4499ms:BAD( 10 api-1 ) 5378ms:BAD( 10 api-1 ) 6270ms:BAD( 10 api-1 ) 7160ms:BAD( 10 api-1 ) 8039ms:BAD( 10 api-1 )
  what the proxy's DNS says:
    Name:	api-1 Address: 172.24.0.6 {"database":"up","redis":"up","instance":"api-1"}
    Name:	api-2 Address: 172.24.0.7 {"database":"up","redis":"up","instance":"api-2"}
  proxy log:
    2026/12/26 10:26:05 [error] 21#21: api-1 could not be resolved (2: Server failure)
    2026/12/26 10:26:05 [error] 21#21: api-2 could not be resolved (2: Server failure)
px3 round 2: api-1=172.24.0.6 api-2=172.24.0.7 | 88ms:BAD( 10 api-1 ) 965ms:BAD( 10 api-1 ) 1839ms:BAD( 10 api-1 ) 2712ms:BAD( 10 api-1 ) 3587ms:BAD( 10 api-1 ) 4465ms:BAD( 10 api-1 ) 5342ms:BAD( 10 api-1 ) 6208ms:BAD( 10 api-1 ) 7083ms:BAD( 10 api-1 ) 7954ms:BAD( 10 api-1 )
  what the proxy's DNS says:
    Name:	api-1 Address: 172.24.0.6 {"database":"up","redis":"up","instance":"api-1"}
    Name:	api-2 Address: 172.24.0.7 {"database":"up","redis":"up","instance":"api-2"}
  proxy log:
px3 round 3: api-1=172.24.0.6 api-2=172.24.0.5 | 85ms:BAD( 10 api-1 ) 961ms:BAD( 10 api-1 ) 1843ms:BAD( 10 api-1 ) 2722ms:BAD( 10 api-1 ) 3600ms:BAD( 10 api-1 ) 4476ms:BAD( 10 api-1 ) 5350ms:BAD( 10 api-1 ) 6223ms:BAD( 10 api-1 ) 7085ms:BAD( 10 api-1 ) 7965ms:BAD( 10 api-1 )
  what the proxy's DNS says:
    Name:	api-1 Address: 172.24.0.6 {"database":"up","redis":"up","instance":"api-1"}
    Name:	api-2 Address: 172.24.0.5 {"database":"up","redis":"up","instance":"api-2"}
  proxy log:
    2026/12/26 10:26:35 [error] 21#21: api-1 could not be resolved (2: Server failure)
    2026/12/26 10:26:35 [error] 21#21: api-2 could not be resolved (2: Server failure)
```

</details>

<details><summary><code>10:27</code> Bash: Compare the old and new proxy settings while replacing both API containers again and again</summary>

```
python3 - <<'EOF'
p='proxy/default.conf'; s=open(p).read()
a="resolver 127.0.0.11 valid=1s ipv6=off;\n"; assert s.count(a)==1
s=s.replace(a,a+"# After a failed lookup, nginx waits this long before it asks again. The default is 30 seconds. While\n# containers are being replaced a lookup can fail, and nginx would keep using the old addresses until then.\nresolver_timeout 1s;\n")
open(p,'w').write(s)
EOF
S=/scratch
cat > $S/recreate2.sh <<'EOF'
# recreate2.sh <copy> <old|new> <rounds>: replace both API containers behind a running proxy
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
[ $2 = new ] && cp /project/proxy/default.conf $d/proxy/default.conf
cd $d; docker compose up -d --build --wait proxy >up.log 2>&1 || { echo "UP FAILED"; tail -3 up.log; }
ask() { docker compose exec -T proxy sh -c 'for i in 1 2 3 4 5 6 7 8 9 10; do wget -qO- http://127.0.0.1:8080/health || echo "FAILED"; echo; done' 2>/dev/null | grep -oE 'api-[12]|FAILED' | sort | uniq -c | tr -s ' \n' ' '; }
good=0; bad=0; out=
for r in $(seq 1 $3); do
  docker compose up -d --no-build --force-recreate --wait api-1 api-2 >up.log 2>&1 || echo "UP FAILED"
  round=ok; for p in 1 2 3; do a=$(ask); [ "$a" = " 5 api-1 5 api-2 " ] || { case "$a" in *FAILED*) round="BAD($a)";; *api-1*api-2*) ;; *) round="BAD($a)";; esac; }; sleep 0.5; done
  [ "$round" = ok ] && good=$((good+1)) || { bad=$((bad+1)); out="$out$round "; }
done
echo "$n, $2 settings: $good rounds good, $bad bad $out| failed lookups in the proxy log: $(docker compose logs proxy --no-log-prefix 2>&1 | grep -c 'could not be resolved')"
docker compose --profile test down -v --rmi local >/dev/null 2>&1
EOF
(cd $S; bash recreate2.sh px1 old 8 > $S/res-px1.txt 2>&1 & bash recreate2.sh px2 new 8 > $S/res-px2.txt 2>&1 & bash recreate2.sh px3 new 8 > $S/res-px3.txt 2>&1 & wait); cat $S/res-px*.txt; rm -rf $S/mut-*
```
Result:

```
px1, old settings: 8 rounds good, 0 bad | failed lookups in the proxy log: 2
px2, new settings: 8 rounds good, 0 bad | failed lookups in the proxy log: 2
px3, new settings: 8 rounds good, 0 bad | failed lookups in the proxy log: 2
```

</details>

<details><summary><code>10:28</code> Bash: Compare the old and new proxy settings while rebuilding the server image, exactly as in the failed run</summary>

```
S=/scratch
python3 - <<'EOF'
p='/scratch/recreate2.sh'; s=open(p).read()
s=s.replace("docker compose up -d --build --wait proxy >up.log","docker compose up -d --build --wait proxy worker-1 worker-2 >up.log")
a="  docker compose up -d --no-build --force-recreate --wait api-1 api-2 >up.log 2>&1 || echo \"UP FAILED\"\n"; assert s.count(a)==1
s=s.replace(a,"  echo \"// round $r\" >> server/src/api.ts; docker compose up -d --build --wait proxy worker-1 worker-2 >up.log 2>&1 || echo \"UP FAILED\"\n"); open(p,'w').write(s)
EOF
(cd $S; bash recreate2.sh px1 old 9 > $S/res-px1.txt 2>&1 & bash recreate2.sh px2 new 9 > $S/res-px2.txt 2>&1 & bash recreate2.sh px3 new 9 > $S/res-px3.txt 2>&1 & wait); cat $S/res-px*.txt; rm -rf $S/mut-*
```
Result:

```
px1, old settings: 6 rounds good, 3 bad BAD( 10 api-1 ) BAD( 10 api-1 ) BAD( 10 api-1 ) | failed lookups in the proxy log: 2
px2, new settings: 9 rounds good, 0 bad | failed lookups in the proxy log: 12
px3, new settings: 9 rounds good, 0 bad | failed lookups in the proxy log: 4
```

</details>

<details><summary><code>10:29</code> Bash: Commit the proxy fix, run the official tests twice, and in two copies run them right after code changes</summary>

```
python3 - <<'EOF'
p='AI_MISTAKES.md'; s=open(p,encoding='utf-8').read().rstrip('\n')
s+="""

## 10. The fix for mistake 6 was not complete: one API could get no requests after a rebuild

- **What was wrong:** nginx looks up the API addresses every second, but only while the lookups work. If one fails, nginx keeps the old addresses and waits 30 seconds (the default) before it asks again. Lookups can fail while Docker replaces containers. After a code change and a rebuild, the proxy could send every request to `api-1` and none to `api-2`, although both were healthy.
- **How it was found:** The last `npm test` of phase 4 failed in "is answered by both API instances". It was the first run that also rebuilt the API image while the proxy kept running. The same rebuild in copies of the project went wrong in 8 of 18 tries, with failed lookups 30 seconds apart in the proxy log.
- **Fix:** `resolver_timeout 1s` in the proxy settings. After that, 18 of 18 rebuilds were fine, although lookups failed during 8 of them. This was checked by hand. The health test only notices it if the containers were replaced just before.
"""
open(p,'w',encoding='utf-8').write(s)
EOF
S=/scratch; git add proxy AI_MISTAKES.md && git commit -q -m "Look up the API addresses again soon after a failed lookup

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > $S/edit-and-test.sh <<'EOF'
# edit-and-test.sh <copy> <rounds>: change server code, then run the official test command, like in the interview
S=/scratch; n=$1; d=$S/mut-$n; rm -rf $d; mkdir $d
git -C /project archive HEAD | tar x -C $d && python3 $S/mutate.py $n $d || exit 1
cd $d; docker compose up -d --build --wait proxy worker-1 worker-2 >up.log 2>&1 || tail -3 up.log
for r in $(seq 1 $2); do echo "// edit $r" >> server/src/api.ts; npm test 2>&1 | grep -E '^Tests:|●.*›' | awk '!x[$0]++' | sed "s/^/$n after edit $r: /"; done
docker compose --profile test down -v --rmi local >/dev/null 2>&1
EOF
(cd $S; bash edit-and-test.sh px1 4 > $S/res-px1.txt 2>&1 & bash edit-and-test.sh px2 4 > $S/res-px2.txt 2>&1 & wait) & bg=$!
npm test 2>&1 | grep -E '^(PASS|FAIL|Test Suites:|Tests:)|^T2|error TS|●.*›'; echo "== second run, same stack"; npm test 2>&1 | grep -E '^(Test Suites:|Tests:)|●.*›'
wait $bg; cat $S/res-px*.txt; rm -rf $S/mut-*
```
Result:

```
PASS test/waitlist.test.ts
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/schema.test.ts
PASS test/expiry.test.ts
PASS test/t3-worker-crash.test.ts
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
T2: the confirm won 25 runs, the expiry won 25
PASS test/health.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/t1-same-seat.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Test Suites: 14 passed, 14 total
Tests:       116 passed, 116 total
== second run, same stack
Test Suites: 14 passed, 14 total
Tests:       116 passed, 116 total
px1 after edit 1: Tests:       116 passed, 116 total
px1 after edit 2: Tests:       116 passed, 116 total
px1 after edit 3: Tests:       116 passed, 116 total
px1 after edit 4: Tests:       116 passed, 116 total
px2 after edit 1: Tests:       116 passed, 116 total
px2 after edit 2: Tests:       116 passed, 116 total
px2 after edit 3: Tests:       116 passed, 116 total
px2 after edit 4: Tests:       116 passed, 116 total
px3, new settings: 9 rounds good, 0 bad | failed lookups in the proxy log: 4
```

</details>

**AI, 10:30:**

Everything passes, including 8 of 8 runs right after a code change. (The `px3` line at the end is left over from the earlier comparison.) Now I'll shut down my stack.

<details><summary><code>10:31</code> Bash: Stop my own containers, check nothing is left, and list the commits and line numbers for the review</summary>

```
docker compose --profile test down -v >/dev/null 2>&1; echo "my containers left: $(docker ps -a --format '{{.Names}}' | grep -c '^seat-'), my copies' images left: $(docker images --format '{{.Repository}}' | grep -c 'seat-broken')"; git status --short; echo; git log --oneline production..HEAD; git diff --stat production..HEAD | tail -1; grep -n 'export\|Lock\.\|needs_check\|// [0-9]\.' server/src/serve-waitlist.ts | cut -c1-140
```
Result:

```
my containers left: 0, my copies' images left: 0
?? TASK.md
ba60b53 Look up the API addresses again soon after a failed lookup
f515433 Make the test for joining at once repeatable
5afa270 Correct the reasons given for the section locks
c7eca22 Test the section locks of joining and cancelling
6cf4b45 Test that a release is not lost while a worker finishes a section
95c350a Give released seats to the waitlist first
dda1de3 Add failing tests for the waitlist, offers and T3
 25 files changed, 918 insertions(+), 50 deletions(-)
9 matches in 2 files:

11:0:DataSource, jobs: Jobs, section: Section): Promise<void> {
server/src/serve-waitlist.ts:9:* fits (R7). `needs_check` stays true until then. If a worker crashes halfway...
server/src/serve-waitlist.ts:27:// 1. Lock. Only one worker at a time serves a section, and no seats can be r...
server/src/serve-waitlist.ts:28:// Otherwise step 3 could clear needs_check just after a release had set it.
server/src/serve-waitlist.ts:30:`SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UP...
server/src/serve-waitlist.ts:33:if (!state?.needs_check) return null; // another worker finished it
server/src/serve-waitlist.ts:40:// 2. Find the first person who fits. People with an active hold keep their p...
server/src/serve-waitlist.ts:63:// 3. Nobody fits. The seats go back on sale and the section is done.
server/src/serve-waitlist.ts:68:await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 A...
```

</details>

**AI, 10:31:**

**Phase 4 is done and waiting for your review**, on the `phase-4-waitlist` branch. Released seats now go to the waitlist first, and T3 passes. The final `npm test` first failed because of a proxy bug from Phase 1, which is now fixed.

##### Test output

```
T2: the confirm won 25 runs, the expiry won 25
Test Suites: 14 passed, 14 total
Tests:       116 passed, 116 total
```

The final version passed 10 of 10 full runs, 8 of them right after a code change and rebuild. Before the proxy fix, it also passed 8 of 8 in random order.

##### The riskiest code: `server/src/serve-waitlist.ts`

- **One offer per transaction.** The worker locks the section, then its free seats, and gives seats to the first person who fits.
- **`needs_check` is the crash protection.** A release sets it, and it's only cleared when nobody else fits (line 68). If a worker dies, the next check finds the flag and continues.
- **Nobody can jump the queue.** Released seats look held to everyone else until the waitlist has been checked.

**Real crash, as promised:** I killed the `worker-2` container halfway through an offer. Nothing was left behind, the other worker made exactly two offers, and the third person kept waiting.

##### Proof that the tests can fail

| What I broke | What the tests caught |
|---|---|
| Commit after the first write | An offer without seats (T3) |
| Clear `needs_check` with the first offer | Seats stuck after a crash (T3) |
| Clear `needs_check` before serving | Seats stuck, offers never made |
| No section lock in the worker | A release was lost |
| No section lock when joining | Several people told the same place |
| No section lock when cancelling | A deadlock and a 500 |
| Don't check whether the person left | An offer to someone who had left |
| Don't expire overdue holds first | The first person lost their turn |
| Free the seats at once | The waitlist was skipped |
| Ignore `needs_check` | An offer without any release |

##### Mistakes I made (all in `AI_MISTAKES.md`)

1. **The proxy could stop using `api-2` after a rebuild.** This happened in 8 of 18 rebuilds, and in none of 18 after the fix. It could have hit you in the interview when you change a rule and rerun the tests.
2. **I gave the wrong reasons for two locks.** The code was right, but I corrected the comments and **three lines in `SPEC.md`, which you had approved**. Please check those (commit `5afa270`).
3. **One new test only passed the first time**, because it reused the same user names.

`★ Insight ─────────────────────────────────────`
- With the worker's section lock removed, all 28 waitlist and T3 tests still passed. Only a test written for that exact race caught it.
- Locks must be taken in the same order everywhere. Cancel locks the section before the seats because the worker does.
`─────────────────────────────────────────────────`

##### Known gaps

- **Busy sections:** joins, cancels and offers for one section run one at a time. That is a good point for `DESIGN.md`.
- **The offered seat may not be the released one**, because offers use any free seat in the section (decision 11).
- **The proxy fix has no automated test** that replaces the containers. I checked it by hand.
- **Not built yet:** the rate limit, idempotency and the web page. CI still hasn't run on GitHub.

**Practice for the interview (optional):** suppose they ask for offers that last 5 minutes instead of 10. Which places must change? Hint: `insert-hold.ts` is only one of them.

Do you approve Phase 4, including the `SPEC.md` corrections, so I can merge `phase-4-waitlist` into `production` and start Phase 5 (rate limit and T4)?

## User, 10:34

> Approve Phase 4, merge it and start Phase 5

**AI, 10:34:**

Merging Phase 4, then Phase 5. First I'm rereading the exact rules for the rate limit and the code it has to fit into.

<details><summary><code>10:34</code> Bash: Merge Phase 4 and reread every rule about the rate limit in the task, the spec and the decisions</summary>

```
git switch -q production && git merge -q --no-ff phase-4-waitlist -m "Merge phase 4: waitlist and offers (T3)" && git switch -q -c phase-5-rate-limit && git log --oneline --graph | head -2
echo "=== TASK"; grep -n -i -E 'R8|R10|rate|429|Retry-After|T4|15 ' TASK.md | cut -c1-500
echo "=== SPEC"; grep -n -i -E 'rate|429|limit|Retry-After|redis|sliding|T4' SPEC.md | cut -c1-600
echo "=== DECISIONS"; grep -n -E '^## ' DECISIONS.md; awk '/^## .*(5|6|9|13)[.: ]/{p=1} /^## /&&!/(5|6|9|13)[.: ]/{p=0} p' DECISIONS.md | cut -c1-900
```
Result:

```
* ba60b53 Look up the API addresses again soon after a failed lookup
* f515433 Make the test for joining at once repeatable
=== TASK
[6 lines of the task file removed]
=== SPEC
7:1. **Postgres is the truth.** Redis only counts requests and makes background work start sooner.
64:- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.
92:   - Different request: check the rate limit, then answer 422.
93:2. Check the rate limit in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and continue (D9).
103:1. Claim the key, as above. There is no rate limit.
147:| Redis is down or loses its data | Everything | The sweep, up to about a second later |
163:| **T4** | 15 different seats. 8 requests to one API and 7 to the other, all at once. Each API alone is under 10, so a limit kept in memory would let all 15 through | One 201, nine `ACTIVE_HOLD_EXISTS`, five 429 with a valid `Retry-After` | Counting in memory. A limit that reads and adds in two steps may only fail sometimes |
164:| **T5** | Gate on the seat row. Send the same request and key to both APIs. One waits for the seat, the other for the key. Let go | Two 201s with identical bytes, one hold, one request counted by the limit | Not claiming the key first |
168:## 6. Known limits
173:- **Slow Redis:** a call over 250 ms lets the request through without counting it (D9).
=== DECISIONS
13:## 1. Who gets a cancelled seat first? (R6 with R7)
24:## 2. The next person on the waitlist already has an active hold (R2 with R7)
36:## 3. Joining the waitlist while enough seats are already free (R7)
46:## 4. The time between a hold's expiry and a worker noticing it (R4 with R7)
57:## 5. What "accepted" means in T4 (R2 with T4)
67:## 6. Repeated requests and the rate limit (R9 with R8)
78:## 7. Replaying a 409 (R9 with R3)
86:## 8. A crash between the database commit and queueing the job (R10)
98:## 9. Redis is down (R8)
109:## 10. Arabic names in the X-User-Id header
120:## 11. How many offers can one release create? (R7)
130:## 12. What happens after an offer expires? (R7)
141:## 13. Order of checks for a hold with a key (R8 with R9)
151:## 14. Database library
159:## Smaller choices
## 1. Who gets a cancelled seat first? (R6 with R7)

- **Question:** R6 says cancelled seats are released at once. R7 says the waitlist gets them first, but a worker does that slightly later. Who can take the seat in between?
- **Decision:** If someone is waiting for that section, the seat stays held until the waitlist is checked. If nobody is waiting, it becomes free right away.
- **Reason:** People in the queue are treated fairly, and nobody waits for no reason.
- **Rejected:**
  - Free immediately, always: anyone watching the seat map can jump the queue.
  - Always wait for a worker: every cancelled seat stays held for a moment, even with no queue.
- **Follows from this:** Seats need an internal `releasing` status, shown to users as `held`. The cancelled hold itself ends at once in every case.
- **Source:** AI suggested, I accepted.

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
```

</details>

<details><summary><code>10:34</code> Bash: Read the hold endpoint, the Redis connection and the error code</summary>

```
cd /project/server && for f in src/holds.controller.ts src/create-hold.ts src/connections.module.ts src/errors.ts src/rules.ts src/user-id.ts src/jobs.ts src/api.ts src/health.controller.ts; do echo "=== $f"; cat $f; done
```
Result:

```
=== src/holds.controller.ts
import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHold } from './create-hold';
import { cancelHold, confirmHold, expireOverdueHold } from './end-hold';
import { Jobs } from './jobs';
import { UserId } from './user-id';

@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  @Post('events/:eventId/holds')
  async create(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    // The user's last hold may be over without any worker having noticed yet.
    this.jobs.serveWaitlistSoon(await expireOverdueHold(this.db, eventId, userId));
    const hold = await createHold(this.db, eventId, userId, body);
    this.jobs.expireHoldLater(hold.holdId);
    return hold;
  }

  @Post('holds/:holdId/confirm')
  @HttpCode(200)
  confirm(@UserId() userId: string, @Param('holdId') holdId: string) {
    return confirmHold(this.db, holdId, userId);
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  async cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    this.jobs.serveWaitlistSoon(await cancelHold(this.db, holdId, userId));
  }
}
=== src/create-hold.ts
import type { DataSource } from 'typeorm';
import { ApiError, eventNotFound, invalidRequest } from './errors';
import { insertHold, takeSeats } from './insert-hold';
import { MAX_SEATS_PER_HOLD } from './rules';

export interface Hold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

/**
 * Holds all the seats or none of them (R3). The order of the steps matters:
 * lock the seats, then check, then write. Every check comes before the first write.
 */
export function createHold(db: DataSource, eventId: string, userId: string, body: unknown): Promise<Hold> {
  return db.transaction(async (tx) => {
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

[... 219 lines cut ...]
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
}

void start();
=== src/health.controller.ts
import { setTimeout as wait } from 'node:timers/promises';
import { Controller, Get, Inject } from '@nestjs/common';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from './connections.module';

type Status = 'up' | 'down';

/** "down" means that the service failed or gave no answer within a second. */
function check(answer: Promise<unknown>): Promise<Status> {
  return Promise.race([
    answer.then(
      () => 'up' as const,
      () => 'down' as const,
    ),
    wait(1_000, 'down' as const, { ref: false }),
  ]);
}

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  async health() {
    const [database, redis] = await Promise.all([check(this.db.query('SELECT 1')), check(this.redis.ping())]);
    return { database, redis, instance: process.env.INSTANCE };
  }
}
```

</details>

<details><summary><code>10:34</code> Bash: Read the hold tests and helpers that the rate limit could affect</summary>

```
cd /project/server && for f in test/holds.test.ts test/t1-same-seat.test.ts test/support/api.ts test/support/holds.ts test/support/breakable-link.ts test/support/db.ts; do echo "=== $f"; cat $f; done; sed -n '60,130p' test/health.test.ts; grep -rn "hold(" test/*.ts | grep -v support | wc -l
```
Result:

```
=== test/holds.test.ts
import type { Pool } from 'pg';
import { API_1, API_2, PROXY, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';

describe('POST /events/:eventId/holds', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });

  const hold = (user: string, seatIds: unknown, api = PROXY) =>
    send('POST', `${api}/events/${eventId}/holds`, { user, body: { seatIds } });

  async function seatStatus(seatId: string, headers: Record<string, string>): Promise<string> {
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { headers });
    return reply.body.find((seat: any) => seat.seatId === seatId).status;
  }

  /** Sends the requests to both APIs in turn, and lets none finish before all of them wait for a seat. */
  async function race(seatsToLock: string[], requests: ((api: string) => Promise<Reply>)[]): Promise<Reply[]> {
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = ANY($2) FOR UPDATE`, [
      eventId,
      seatsToLock,
    ]);
    try {
      const replies = requests.map((request, i) => request(i % 2 === 0 ? API_1 : API_2));
      const half = Math.floor(requests.length / 2);
      await waitUntilBlocked(db, { 'api-1': requests.length - half, 'api-2': half });
      await gate.open();
      return await Promise.all(replies);
    } finally {
      await gate.open();
    }
  }

  const outcomes = (replies: Reply[]) => replies.map((r) => (r.status === 201 ? '201' : r.body.error.code)).sort();

  test('201: holds the seats', async () => {
    const reply = await hold('sara', ['B-4-8', 'B-4-7']);
    expect(reply.status).toBe(201);
    expect(reply.body).toEqual({
      holdId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      seatIds: ['B-4-8', 'B-4-7'],
      status: 'active',
      expiresAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    });
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('201: accepts 6 seats, the most allowed', async () => {
    const reply = await hold('sara', ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6']);
    expect(reply.status).toBe(201);
    expect(reply.body.seatIds).toHaveLength(6);
  });

  test('R4: the hold expires exactly 10 minutes after it is created, by the database clock', async () => {
    const { rows: before } = await db.query('SELECT clock_timestamp() AS now');
    const { body } = await hold('sara', ['B-4-7']);
    const { rows } = await db.query(
      `SELECT expires_at - created_at = interval '10 minutes' AS exact, expires_at,
              created_at BETWEEN $2 AND clock_timestamp() AS database_clock
[... 245 lines cut ...]

/** Unique on every run, so tests never depend on what an earlier run left behind. */
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

/** Creates a new event with 500 free seats and returns its id. */
export async function newEvent(db: Pool): Promise<string> {
  const id = uniqueId('test');
  await createEvent(
    { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows },
    { id, name: 'Test event', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' },
  );
  return id;
}
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('starts without Redis', async () => {
    await open();
    await redis.cut();
    await startApi();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Redis goes down', async () => {
    await open();
    await startApi();
    await redis.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Postgres goes down', async () => {
    await open();
    await startApi();
    await postgres.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
28
```

</details>

<details><summary><code>10:35</code> Bash: Read the spec for creating a hold and list every test that reuses a fixed user name</summary>

```
cd /project && sed -n 86,101p SPEC.md; sed -n 70,82p TASK.md; echo "=== fixed names that send hold requests"; rg -n "hold\(|holdSeats\(|'(sara|omar|lina|ali|huda)'|user-\\$|buyer-|owner-|waiter-" server/test -g '*.ts' | rg -v "^server/test/(holds|waitlist)\.test" | cut -c1-170; echo "=== waitlist.test"; rg -n "'(omar|lina|sara|ali|huda)'|owner-|waiter-" server/test/waitlist.test.ts | cut -c1-140; cat server/package.json | sed -n '1,20p'; cat server/jest.config.js
```
Result:

```
### Create a hold

0. If the user has an overdue hold, expire it first, in its own transaction.
1. If there is a key, claim it in one statement: insert it, or take it over if the saved one is more than 24 hours old (`ON CONFLICT DO UPDATE ... WHERE` it is old). An identical request that arrives now waits here. If the claim returns nothing, a saved response exists:
   - Same request: return the saved response. Nothing else happens.
   - Different request: check the rate limit, then answer 422.
2. Check the rate limit in Redis, with a 250 ms timeout. Over the limit: roll back and answer 429. Redis fails: log an error and continue (D9).
3. Invalid body: 400.
4. Lock the seats. A seat id that doesn't exist: 400. Then check, in this order: the user has an active hold: 409 `ACTIVE_HOLD_EXISTS`. Any seat isn't `free`: 409 `SEAT_UNAVAILABLE`.
5. Insert the hold with `ON CONFLICT DO NOTHING` on the R2 index. No row inserted means the same user won with other seats at the same moment: 409 `ACTIVE_HOLD_EXISTS`. `created_at` and `expires_at` come from one reading of the clock, exactly 10 minutes apart.
6. Insert `hold_seats` and set the seats to `held`.
7. Save the response under the key. Commit. 400s and 409s are committed too, so they can be replayed.
8. Queue the expiry job. The response doesn't wait for it.

### Confirm
[9 lines of the task file removed]

[3 lines of the task file removed]
=== fixed names that send hold requests
/usr/bin/grep: invalid option -- 'g'
Usage: grep [OPTION]... PATTERNS [FILE]...
Try 'grep --help' for more information.
0 matches for 'hold\(|holdSeats\(|'(sara|omar|lina|ali|huda)'|user-\$|buyer-|owner-|waiter-'
=== waitlist.test
0 matches for ''(omar|lina|sara|ali|huda)'|owner-|waiter-'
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
module.exports = {
  testEnvironment: 'node',
  testTimeout: 15_000, // longer than waitUntil, so a failure says what it was waiting for
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
};
```

</details>

<details><summary><code>10:35</code> Bash: Read the other tests that make holds</summary>

```
cd /project/server/test && for f in confirm-cancel expiry me t2-confirm-or-expire; do echo "=== $f"; cat $f.test.ts; done; sed -n 1,36p health.test.ts
```
Result:

```
=== confirm-cancel
import type { Pool } from 'pg';
import { API_1, API_2, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';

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
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

function expectError(reply: Reply, status: number, code: string) {
  expect({ status: reply.status, body: reply.body }).toEqual({
    status,
    body: { error: { code, message: expect.any(String) } },
  });
}

describe('POST /holds/:holdId/confirm', () => {
  test('200: turns the hold into a booking', async () => {
    const holdId = await holdSeats(sara, ['B-4-10', 'B-4-9']);
    const reply = await confirm(holdId, sara);
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ bookingId: expect.any(String), seatIds: ['B-4-9', 'B-4-10'] });
    expect(await seatStatus(eventId, 'B-4-9', sara)).toBe('booked');
    expect(await me(sara)).toMatchObject({
      activeHold: null,
      bookings: [{ bookingId: reply.body.bookingId, seatIds: ['B-4-9', 'B-4-10'] }],
    });
  });

  test('the user can hold other seats after confirming', async () => {
    await confirm(await holdSeats(sara, ['B-4-7']), sara);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(201);
  });

  test('409 HOLD_NOT_ACTIVE when it is already confirmed', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await confirm(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_NOT_ACTIVE when it was cancelled', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await cancel(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_EXPIRED after a worker expired it', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expectError(await confirm(holdId, sara), 409, 'HOLD_EXPIRED');
  });
[... 289 lines cut ...]
    expect(wins.expiry).toBeGreaterThan(0);
    expect(await findProblems(db, eventId)).toEqual([]);
  }, 60_000);
});
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { openLink } from './support/breakable-link';

async function health(baseUrl: string) {
  const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5_000) });
  return { status: response.status, body: await response.json() };
}

describe('GET /health through the proxy', () => {
  const proxy = 'http://proxy:8080';

  test('shows that the database and Redis are up', async () => {
    expect(await health(proxy)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('is answered by both API instances', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) seen.add((await health(proxy)).body.instance);
    expect([...seen].sort()).toEqual(['api-1', 'api-2']);
  });
});

describe('an API with its own links to Postgres and Redis', () => {
  const url = 'http://127.0.0.1:4100';
  let api: ChildProcess;
  let postgres: Awaited<ReturnType<typeof openLink>>;
  let redis: Awaited<ReturnType<typeof openLink>>;

  async function open(redisDelay = 0) {
    postgres = await openLink('postgres', 5432);
    redis = await openLink('redis', 6379, redisDelay);
  }

  async function startApi() {
    api = spawn('node', ['dist/api.js'], {
```

</details>

<details><summary><code>10:36</code> Bash: Give every test its own users, write the failing rate limit tests and T4, and run the full suite</summary>

```
cd /project && python3 - <<'EOF'
import re
def rd(p): return open(p,encoding='utf-8').read()
def wr(p,s): open(p,'w',encoding='utf-8').write(s)
def sub(s,*pairs):
    for a,b in pairs:
        assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
    return s
T='server/test/'
# --- every test gets its own users
s=rd(T+'holds.test.ts'); s=s.replace("'sara'","sara").replace("'omar'","omar")
s=sub(s,("import { connect, newEvent } from","import { connect, newEvent, uniqueId } from"),
("  let eventId: string;\n","  let eventId: string;\n  let sara: string;\n  let omar: string;\n"),
("    eventId = await newEvent(db);\n","    eventId = await newEvent(db);\n    [sara, omar] = [uniqueId('sara'), uniqueId('omar')];\n"),
("    await hold('سامر', ['B-4-7']);\n","    const samer = uniqueId('سامر');\n    await hold(samer, ['B-4-7']);\n"),
("encodeURIComponent('سامر')","encodeURIComponent(samer)"),("Buffer.from('سامر', 'utf8')","Buffer.from(samer, 'utf8')"),
("hold(`user-${i}`,","hold(uniqueId('user'),")); wr(T+'holds.test.ts',s)
s=rd(T+'waitlist.test.ts'); s=s.replace("'omar'","omar").replace("'lina'","lina")
s=sub(s,("let huda: string;\n","let huda: string;\nlet omar: string;\nlet lina: string;\n"),
("  [sara, ali, huda] = [uniqueId('sara'), uniqueId('ali'), uniqueId('huda')];\n","  [sara, ali, huda, omar, lina] = ['sara', 'ali', 'huda', 'omar', 'lina'].map(uniqueId) as [string, string, string, string, string];\n"),
("const user = `owner-${section}-${row}`;","const user = uniqueId(`owner-${section}-${row}`);")); wr(T+'waitlist.test.ts',s)
s=rd(T+'t3-worker-crash.test.ts'); s=s.replace("'omar'","omar")
s=sub(s,("  let holdId: string;\n","  let holdId: string;\n  let omar: string;\n"),("    eventId = await newEvent(db);\n","    eventId = await newEvent(db);\n    omar = uniqueId('omar');\n")); wr(T+'t3-worker-crash.test.ts',s)
for f in ('confirm-cancel','expiry'):
    s=rd(T+f+'.test.ts'); s=s.replace("'omar'","omar"); ind='' if f=='confirm-cancel' else '  '
    s=sub(s,(ind+"let sara: string;\n",ind+"let sara: string;\n"+ind+"let omar: string;\n"),(ind+"  sara = uniqueId('sara');\n",ind+"  [sara, omar] = [uniqueId('sara'), uniqueId('omar')];\n")); wr(T+f+'.test.ts',s)
s=rd(T+'t2-confirm-or-expire.test.ts'); s=sub(s,("newEvent } from './support/db'","newEvent, uniqueId } from './support/db'"),("const user = `user-${run}`;","const user = uniqueId('user');")); wr(T+'t2-confirm-or-expire.test.ts',s)
s=rd(T+'t1-same-seat.test.ts'); s=sub(s,("newEvent } from './support/db'","newEvent, uniqueId } from './support/db'"),("user: `user-${i}`,","user: uniqueId('user'),")); wr(T+'t1-same-seat.test.ts',s)
s=rd(T+'support/waitlist.ts'); s=sub(s,("import { confirm, hold } from './holds';\n","import { uniqueId } from './db';\nimport { confirm, hold } from './holds';\n"),
("    buyers.map(async (seatIds, i) => {\n      const { body } = await hold(eventId, `buyer-${section}-${i}`, seatIds);\n      return confirm(body.holdId, `buyer-${section}-${i}`);","    buyers.map(async (seatIds) => {\n      const buyer = uniqueId('buyer');\n      const { body } = await hold(eventId, buyer, seatIds);\n      return confirm(body.holdId, buyer);")); wr(T+'support/waitlist.ts',s)
# --- a separate API with links that can be cut or frozen, now shared by two test files
s=rd(T+'support/breakable-link.ts'); s=sub(s,(" * A network link to a real service that a test can cut, to act out that service going down.\n"," * A network link to a real service. A test can cut it, as if the service went down, or freeze it, as if\n * the service hangs: the connection stays open, but no answer comes back.\n"),
("    async cut() {","    async freeze() {\n      for (const socket of sockets) socket.unpipe();\n    },\n    async cut() {")); wr(T+'support/breakable-link.ts',s)
s=rd(T+'health.test.ts'); a=s.index("describe('an API with its own links"); b=s.index("  test('is only ready once Redis is connected")
rest=s[b:]
rest=re.sub(r"await open\((\d*)\);",lambda m:f"own = await openOwnApi({m.group(1)});",rest).replace("await startApi();","await own.start();").replace("await redis.cut();","await own.redis.cut();").replace("await postgres.cut();","await own.postgres.cut();").replace("health(url)","health(own.url)")
s=s[:a]+"""describe('an API with its own links to Postgres and Redis', () => {
  let own: OwnApi;
  afterEach(() => own.close());

"""+rest
s=s.replace("import { spawn, type ChildProcess } from 'node:child_process';\nimport { once } from 'node:events';\nimport { openLink } from './support/breakable-link';\n","import { openOwnApi, type OwnApi } from './support/own-api';\n"); wr(T+'health.test.ts',s)
EOF
cat > server/test/support/own-api.ts <<'EOF'
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { openLink } from './breakable-link';

export type OwnApi = Awaited<ReturnType<typeof openOwnApi>>;

/** Prepares a separate API process with its own links to Postgres and Redis, so a test can break them. */
export async function openOwnApi(redisDelay = 0) {
  const postgres = await openLink('postgres', 5432);
  const redis = await openLink('redis', 6379, redisDelay);
  let api: ChildProcess | undefined;

  return {
    url: 'http://127.0.0.1:4100',
    postgres,
    redis,
    async start() {
      api = spawn('node', ['dist/api.js'], {
        env: {
          ...process.env,
          PORT: '4100',
          INSTANCE: 'api-test',
          DATABASE_URL: `postgres://seats:seats@127.0.0.1:${postgres.port}/seats`,
          REDIS_URL: `redis://127.0.0.1:${redis.port}`,
        },
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for await (const line of api.stdout!) if (String(line).includes('API ready')) break;
    },
    async close() {
      await redis.cut(); // first, because an API with a frozen Redis would wait for it before it exits
      if (api && api.exitCode === null && api.signalCode === null) {
        api.kill();
        await once(api, 'exit');
      }
      await postgres.cut();
    },
  };
}
EOF
cat > server/src/take-turn.ts <<'EOF'
import type Redis from 'ioredis';

export async function takeTurn(_redis: Redis, _userId: string, _limit: number, _windowMs: number): Promise<number> {
  throw new Error('Not written yet');
}
EOF
cat > server/test/t4-rate-limit.test.ts <<'EOF'
import type { Pool } from 'pg';
import { API_1, API_2 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { hold } from './support/holds';

describe('T4: one user sends 15 hold requests at once, spread over both APIs', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('exactly 10 are accepted and the other 5 get 429', async () => {
    const eventId = await newEvent(db);
    const sara = uniqueId('sara');
    // 8 go to one API and 7 to the other. Each API alone sees fewer than 10, so only a shared count can work.
    const replies = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        hold(eventId, sara, [`A-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`], i % 2 === 0 ? API_1 : API_2),
      ),
    );

    // "Accepted" means not refused by the limit. A user can only have one active hold (R2, decision 5).
    const outcomes: Record<string, number> = {};
    for (const reply of replies) {
      const outcome = `${reply.status} ${reply.body.error?.code ?? 'held'}`;
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    }
    expect(outcomes).toEqual({ '201 held': 1, '409 ACTIVE_HOLD_EXISTS': 9, '429 RATE_LIMITED': 5 });

    for (const reply of replies.filter(({ status }) => status === 429)) {
      expect(reply.headers.get('Retry-After')).toMatch(/^([1-9]|[1-5]\d|60)$/); // whole seconds, 1 to 60
    }
    expect(await findProblems(db, eventId)).toEqual([]);
  });
});
EOF
cat > server/test/rate-limit.test.ts <<'EOF'
import { setTimeout as pause } from 'node:timers/promises';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { takeTurn } from '../src/take-turn';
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
[... 47 lines cut ...]
  test('429 RATE_LIMITED: counts only hold requests, for each user, over all events', async () => {
    for (let i = 0; i < 10; i++) {
      const reply = await hold(eventId, sara, ['B-4-7']);
      expect(reply.status).toBe(201);
      await cancel(reply.body.holdId, sara); // does not count
    }
    for (const event of [eventId, await newEvent(db)]) {
      const reply = await hold(event, sara, ['B-4-7']);
      const seconds = Number(reply.headers.get('Retry-After'));
      expect(reply.status).toBe(429);
      expect(reply.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.stringContaining(`${seconds} second`) } });
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(60);
    }
    expect((await hold(eventId, uniqueId('omar'), ['B-4-7'])).status).toBe(201);
  });

  test('requests that fail count too (decision 6)', async () => {
    for (let i = 0; i < 10; i++) expect((await hold(eventId, sara, [])).status).toBe(400);
    expect((await hold(eventId, sara, ['B-4-7'])).status).toBe(429);
  });

  test.each(['cut', 'freeze'] as const)('holds still work without Redis, but without a limit (%s, decision 9)', async (failure) => {
    const own = await openOwnApi();
    try {
      await own.start();
      await own.redis[failure]();
      const replies = await Promise.all(
        Array.from({ length: 12 }, (_, i) => hold(eventId, sara, [`A-1-${(i % 10) + 1}`], own.url)),
      );
      expect(replies.map((reply) => reply.status).sort()).toEqual([201, ...Array(11).fill(409)]);
    } finally {
      await own.close();
    }
  });
});
EOF
grep -rnE "hold\((eventId|event), '|holdSeats\('|user-\\$" server/test | cut -c1-140; grep -n "hold(" server/test/events.test.ts server/test/health.test.ts
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npm test -- --verbose 2>&1 | grep -E '✕|●.*›|^(FAIL)|^Tests:|^    [+-] |rror: |Received' | awk '!x[$0]++' | head -50
```
Result:

```
up exit 0
FAIL test/rate-limit.test.ts
    ✕ allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wait
    ✕ a refused request does not count, so trying again does not make the wait longer
    ✕ leaves nothing behind in Redis for users who stopped
    ✕ 429 RATE_LIMITED: counts only hold requests, for each user, over all events (67 ms)
    ✕ requests that fail count too (decision 6) (24 ms)
  ● the limit itself, with a short window and the real Redis › allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wait
  ● the limit itself, with a short window and the real Redis › a refused request does not count, so trying again does not make the wait longer
  ● the limit itself, with a short window and the real Redis › leaves nothing behind in Redis for users who stopped
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
    Received: 201
      87 |       expect(reply.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.stringContaining(`${seconds} second`) } });
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
FAIL test/t4-rate-limit.test.ts
    ✕ exactly 10 are accepted and the other 5 get 429 (20 ms)
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
    - Expected  - 2
    + Received  + 1
    -   "409 ACTIVE_HOLD_EXISTS": 9,
    -   "429 RATE_LIMITED": 5,
    +   "409 ACTIVE_HOLD_EXISTS": 14,
Tests:       6 failed, 118 passed, 124 total
```

</details>

<details><summary><code>10:37</code> Bash: Write the rate limit and run the full suite</summary>

```
git add server && git commit -q -m "Add failing tests for the rate limit and T4

Every test now uses its own users, because the limit counts a user's
requests across all events and test runs.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
cat > server/src/take-turn.ts <<'EOF'
import type Redis from 'ioredis';

/**
 * Redis runs a script as one step, so two APIs can never both take the last place.
 * It keeps the times of the user's last accepted requests, newest first. A new one is allowed if the
 * 10th newest is at least a minute old. Then no 60 seconds can ever contain more than 10.
 * The time comes from Redis, so it doesn't matter if the clocks of the APIs differ.
 */
const SCRIPT = `
  local limit, window = tonumber(ARGV[1]), tonumber(ARGV[2])
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
  if oldest and now - oldest < window then
    return oldest + window - now
  end

  redis.call('LPUSH', KEYS[1], now)
  redis.call('LTRIM', KEYS[1], 0, limit - 1)
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
`;

/** Counts one request of the user. Returns 0 if it is allowed, or how many milliseconds the user must wait. */
export async function takeTurn(redis: Redis, userId: string, limit: number, windowMs: number): Promise<number> {
  return Number(await redis.eval(SCRIPT, 1, `hold-requests:${userId}`, limit, windowMs));
}
EOF
cat > server/src/rate-limit.ts <<'EOF'
import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { ApiError } from './errors';
import { HOLD_REQUESTS_PER_MINUTE } from './rules';
import { takeTurn } from './take-turn';

const log = new Logger('RateLimit');

/** Refuses the request if the user has already sent 10 in the last minute (R8). */
export async function checkRateLimit(redis: Redis, userId: string): Promise<void> {
  let waitMs: number;
  try {
    waitMs = await takeTurn(redis, userId, HOLD_REQUESTS_PER_MINUTE, 60_000);
  } catch (error) {
    // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
    log.error(`Redis did not answer, so a hold request was not counted: ${error instanceof Error ? error.message : error}`);
    return;
  }
  if (waitMs > 0) throw rateLimited(Math.ceil(waitMs / 1000));
}

const rateLimited = (seconds: number) =>
  new ApiError(
    429,
    'RATE_LIMITED',
    `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`,
    {},
    { 'Retry-After': String(seconds) },
  );
EOF
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('server/src/rules.ts',("export const HOLD_MINUTES = 10;","export const HOLD_MINUTES = 10;\nexport const HOLD_REQUESTS_PER_MINUTE = 10;"))
sub('server/src/errors.ts',
("    readonly details: Record<string, unknown> = {},\n","    readonly details: Record<string, unknown> = {},\n    readonly headers: Record<string, string> = {},\n"),
(".status(answer.status).json(answer.body);",".status(answer.status).set(answer.headers).json(answer.body);"))
sub('server/src/create-hold.ts',
("import type { DataSource } from 'typeorm';\n","import type Redis from 'ioredis';\nimport type { DataSource } from 'typeorm';\n"),
("import { MAX_SEATS_PER_HOLD } from './rules';","import { checkRateLimit } from './rate-limit';\nimport { MAX_SEATS_PER_HOLD } from './rules';"),
("export function createHold(db: DataSource, eventId: string, userId: string, body: unknown): Promise<Hold> {\n  return db.transaction(async (tx) => {\n","export function createHold(\n  db: DataSource,\n  redis: Redis,\n  eventId: string,\n  userId: string,\n  body: unknown,\n): Promise<Hold> {\n  return db.transaction(async (tx) => {\n    await checkRateLimit(redis, userId); // before the other checks, because requests that fail count too\n"))
sub('server/src/holds.controller.ts',
("import { DataSource } from 'typeorm';\n","import type Redis from 'ioredis';\nimport { DataSource } from 'typeorm';\nimport { REDIS } from './connections.module';\n"),
("    @Inject(Jobs) private readonly jobs: Jobs,\n","    @Inject(REDIS) private readonly redis: Redis,\n    @Inject(Jobs) private readonly jobs: Jobs,\n"),
("createHold(this.db, eventId, userId, body)","createHold(this.db, this.redis, eventId, userId, body)"))
EOF
S=/scratch; docker compose up -d --build --wait proxy worker-1 worker-2 >$S/up.log 2>&1; echo "up exit $?"; grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*' $S/up.log | sort -u; docker compose build test 2>&1 | grep -oE '[a-z0-9/.-]+\([0-9,]+\): error TS.*'
docker compose run --rm --no-deps test npm test -- --verbose 2>&1 | grep -E '✕|●.*›|^(PASS|FAIL)|^Tests:|^T2|^    [+-] |rror: |Received|Redis \(|400 ms|does not count|leaves nothing' | awk '!x[$0]++' | head -50
```
Result:

```
up exit 0
PASS test/waitlist.test.ts
PASS test/holds.test.ts
PASS test/confirm-cancel.test.ts
PASS test/rate-limit.test.ts
    ✓ allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wait (1212 ms)
    ✓ a refused request does not count, so trying again does not make the wait longer (51 ms)
    ✓ leaves nothing behind in Redis for users who stopped (251 ms)
PASS test/expiry.test.ts
PASS test/schema.test.ts
PASS test/t3-worker-crash.test.ts
T2: the confirm won 22 runs, the expiry won 28
PASS test/t2-confirm-or-expire.test.ts
PASS test/events.test.ts
PASS test/consistency.test.ts
PASS test/seed.test.ts
PASS test/health.test.ts
    ✓ starts without Redis (311 ms)
PASS test/t1-same-seat.test.ts
PASS test/t4-rate-limit.test.ts
PASS test/me.test.ts
PASS test/pick-seats.test.ts
Tests:       124 passed, 124 total
```

</details>

<details><summary><code>10:38</code> Bash: Break the rate limit in four ways in parallel copies, while testing a real minute on the main stack</summary>

```
git add server && git commit -q -m "Limit each user to 10 hold requests per minute

One Redis script counts for all APIs, so they can't both take the last
place. Without Redis, holds go on without the limit.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
cat > $S/mutate.py <<'EOF'
import sys
name,root=sys.argv[1],sys.argv[2]; src=f'{root}/server/src/'
def sub(f,old,new):
    s=open(src+f,encoding='utf-8').read(); assert s.count(old)==1,(name,s.count(old),old); open(src+f,'w',encoding='utf-8').write(s.replace(old,new))
def script(new):
    s=open(src+'take-turn.ts',encoding='utf-8').read(); a=s.index('const SCRIPT = `')+16; b=s.index('`;',a); open(src+'take-turn.ts','w',encoding='utf-8').write(s[:a]+new+s[b:])
EVAL="  return Number(await redis.eval(SCRIPT, 1, `hold-requests:${userId}`, limit, windowMs));\n"
CALL="    waitMs = await takeTurn(redis, userId, HOLD_REQUESTS_PER_MINUTE, 60_000);\n"
CHECK="    await checkRateLimit(redis, userId); // before the other checks, because requests that fail count too\n"
none=lambda: None
{ 'clean1': none, 'clean2': none, 'px1': none, 'px2': none,
  'inmemory': lambda: (sub('rate-limit.ts',"const log = ","const memory = new Map<string, number[]>();\nconst log = "), sub('rate-limit.ts',CALL,"    void takeTurn; void redis;\n    const times = (memory.get(userId) ?? []).filter((time) => time > Date.now() - 60_000);\n    memory.set(userId, times);\n    if (times.length >= HOLD_REQUESTS_PER_MINUTE) waitMs = times[0]! + 60_000 - Date.now();\n    else { times.push(Date.now()); waitMs = 0; }\n")),
  'twostep': lambda: sub('take-turn.ts',EVAL,"  void SCRIPT;\n  const key = `hold-requests:${userId}`, now = Date.now();\n  const oldest = await redis.lindex(key, limit - 1);\n  if (oldest && now - Number(oldest) < windowMs) return Number(oldest) + windowMs - now;\n  await redis.lpush(key, now); await redis.ltrim(key, 0, limit - 1); await redis.pexpire(key, windowMs);\n  return 0;\n"),
  'fixedwindow': lambda: script("\n  local n = redis.call('INCR', KEYS[1])\n  if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end\n  if n > tonumber(ARGV[1]) then return math.max(redis.call('PTTL', KEYS[1]), 1) end\n  return 0\n"),
  'countrefused': lambda: sub('take-turn.ts',"    return oldest + window - now\n","    redis.call('LPUSH', KEYS[1], now)\n    redis.call('LTRIM', KEYS[1], 0, limit - 1)\n    return oldest + window - now\n"),
  'noexpire': lambda: sub('take-turn.ts',"  redis.call('PEXPIRE', KEYS[1], window)\n",""),
  'limitlater': lambda: (sub('create-hold.ts',CHECK,""), sub('create-hold.ts',"    const seatIds = readSeatIds(body);\n","    const seatIds = readSeatIds(body);\n"+CHECK)),
  'notimeout': lambda: sub('connections.module.ts',"    commandTimeout: 250,\n",""),
  'nocatch': lambda: sub('rate-limit.ts',"    return;\n","    throw error;\n"),
}[name]()
c=f'{root}/docker-compose.yml'; s=open(c).read().replace('seat-booking',f'seat-broken-{name}').replace('      - "8080:8080"\n','').replace('    ports:\n    depends_on','    depends_on'); open(c,'w').write(s)
EOF
sed -i 's#test npx jest --runInBand "$@" >test.log#test sh -c "for i in $(seq -s " " 1 ${RUNS:-1}); do npx jest --runInBand $*; done" >test.log#; s#grep -E .^Tests:. test.log;#grep -E "^Tests:" test.log | sort | uniq -c;#' $S/mutant.sh; grep -n 'RUNS\|uniq -c' $S/mutant.sh | cut -c1-150
cat > $S/real-minute.sh <<'EOF'
B=localhost:8080; ev=summer-concert; u=minute-$RANDOM
try() { curl -s -o /dev/null -D - -X POST $B/events/$ev/holds -H "X-User-Id: $u" -H 'Content-Type: application/json' -d '{"seatIds":["E-9-9"]}' | tr -d '\r' | awk '/^HTTP/{s=$2} tolower($1)=="retry-after:"{r=" Retry-After: "$2} END{print s r}'; }
echo "requests 1 to 11, one every 0.3 s:"; for i in $(seq 1 11); do r=$(try); echo -n "[$r] "; sleep 0.3; done; echo
wait=${r##* }; t=$(date +%s%N); sleep $((wait-3)); echo "2 to 3 s too early: $(try)"
left=$(( wait*1000 - ($(date +%s%N)-t)/1000000 )); sleep $(printf '%d.%03d' $((left/1000)) $((left%1000))); echo "after the promised $wait s: $(try)"; echo "again at once: $(try)"
EOF
(cd $S; bash mutant.sh inmemory test/t4 test/rate-limit > res-inmemory.txt 2>&1 & RUNS=8 bash mutant.sh twostep test/t4 > res-twostep.txt 2>&1 & bash mutant.sh fixedwindow test/t4 test/rate-limit > res-fixedwindow.txt 2>&1 & bash mutant.sh countrefused test/t4 test/rate-limit > res-countrefused.txt 2>&1 & wait) & bg=$!
bash $S/real-minute.sh; wait $bg; cd $S; cat res-inmemory.txt res-twostep.txt res-fixedwindow.txt res-countrefused.txt; rm -rf mut-*
```
Result:

```
4:timeout 100 docker compose run --rm --no-deps test sh -c "for i in $(seq -s " " 1 ${RUNS:-1}); do npx jest --runInBand $*; done" >test.log 2>&1
5:{ echo "=== $n"; grep -E "^Tests:" test.log | sort | uniq -c; grep -E '^  ●' test.log | awk '!x[$0]++' | cut -c1-150; echo '  -- details'; grep -E
requests 1 to 11, one every 0.3 s:
[201] [409] [409] [409] [409] [409] [409] [409] [409] [409] [429 Retry-After: 57] 
2 to 3 s too early: 429 Retry-After: 3
after the promised 57 s: 409
again at once: 409
=== inmemory
      1 Tests:       5 failed, 3 passed, 8 total
  ● POST /events/:eventId/holds, more than 10 times a minute › 429 RATE_LIMITED: counts only hold requests, for each user, over all events
  ● POST /events/:eventId/holds, more than 10 times a minute › requests that fail count too (decision 6)
  ● POST /events/:eventId/holds, more than 10 times a minute › holds still work without Redis, but without a limit (cut, decision 9)
  ● POST /events/:eventId/holds, more than 10 times a minute › holds still work without Redis, but without a limit (freeze, decision 9)
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
  -- details
    Received: 201
      87 |       expect(reply.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.stringContaining(`${seconds} second`) } });
    -   409,
    +   429,
    -   "409 ACTIVE_HOLD_EXISTS": 9,
    -   "429 RATE_LIMITED": 5,
    +   "409 ACTIVE_HOLD_EXISTS": 14,
  deadlocks in Postgres: 0
=== twostep
      6 Tests:       1 failed, 1 total
      2 Tests:       1 passed, 1 total
  ● T4: one user sends 15 hold requests at once, spread over both APIs › exactly 10 are accepted and the other 5 get 429
  -- details
    -   "409 ACTIVE_HOLD_EXISTS": 9,
    -   "429 RATE_LIMITED": 5,
    +   "409 ACTIVE_HOLD_EXISTS": 14,
    +   "409 ACTIVE_HOLD_EXISTS": 13,
    +   "429 RATE_LIMITED": 1,
    +   "409 ACTIVE_HOLD_EXISTS": 11,
    +   "429 RATE_LIMITED": 3,
    +   "409 ACTIVE_HOLD_EXISTS": 10,
  deadlocks in Postgres: 0
=== fixedwindow
      1 Tests:       1 failed, 7 passed, 8 total
  ● the limit itself, with a short window and the real Redis › allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wai
  -- details
    Received:   153.39660100000003
  deadlocks in Postgres: 0
=== countrefused
      1 Tests:       2 failed, 6 passed, 8 total
  ● the limit itself, with a short window and the real Redis › allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wai
  ● the limit itself, with a short window and the real Redis › a refused request does not count, so trying again does not make the wait longer
  -- details
    Received: 250
    Received:    60000
  deadlocks in Postgres: 0
Shell cwd was reset to /project
```

</details>

<details><summary><code>10:39</code> Bash: Add the certain test, then repeat the full suite, break two more parts and stop the real Redis, all in parallel</summary>

```
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('server/test/rate-limit.test.ts',("  test('a refused request does not count, so","""  test('allows exactly 10 of 50 at the same moment', async () => {
    // All 50 are sent before the first answer comes back. If the limit read the count in one step and
    // added to it in another, all 50 would read "0 so far".
    const waits = await Promise.all(Array.from({ length: 50 }, () => takeTurn(redis, user, 10, 60_000)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(10);
  });

  test('a refused request does not count, so"""))
sub('SPEC.md',("A limit that reads and adds in two steps may only fail sometimes","A limit that reads and adds in two steps may only fail sometimes, so a separate test sends 50 calls to the limit at once, which always catches it"))
EOF
docker compose build test 2>&1 | grep -oE 'error TS.*'; docker compose run --rm --no-deps test npx jest --runInBand test/rate-limit test/t4 2>&1 | grep -E '^Tests:|●.*›'
git add server SPEC.md && git commit -q -m "Test that the limit counts and adds in one step

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
S=/scratch
cat > $S/redis-fail.sh <<'EOF'
B=localhost:8080; ev=summer-concert; r=$RANDOM
burst() { for i in $(seq 1 12); do curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -X POST $B/events/$ev/holds -H "X-User-Id: $1" -H 'Content-Type: application/json' -d "{\"seatIds\":[\"$2\"]}"; done | awk '{c[$1]++; if($2>m)m=$2} END{for(k in c) printf "%s x%d  ",k,c[k]; printf "slowest %.0f ms\n",m*1000}'; }
echo "Redis running: $(burst ok-$r D-7-1)"
docker compose pause redis >/dev/null 2>&1; echo "Redis frozen:  $(burst frozen-$r D-7-2)"; docker compose unpause redis >/dev/null 2>&1; sleep 1
docker compose stop -t 1 redis >/dev/null 2>&1; echo "Redis stopped: $(burst stopped-$r D-7-3)"; docker compose start redis >/dev/null 2>&1
until curl -s $B/health | grep -q '"redis":"up"'; do sleep 0.2; done; sleep 1; echo "Redis is back: $(burst back-$r D-7-4)"
docker compose logs api-1 api-2 --no-log-prefix 2>&1 | grep RateLimit | sed -E 's/\x1b\[[0-9;]*m//g; s/.*ERROR //' | sort | uniq -c
EOF
(cd $S; for n in clean1 clean2; do bash repeat.sh $n 4 > res-$n.txt 2>&1 & done; bash mutant.sh noexpire test/t4 test/rate-limit > res-noexpire.txt 2>&1 & sed 's/^    X//' /dev/null; RUNS=5 bash mutant.sh twostep test/rate-limit > res-twostep.txt 2>&1 & wait) & bg=$!
bash $S/redis-fail.sh; wait $bg; cd $S; grep -v 'violates unique' res-clean1.txt; grep -v 'violates unique' res-clean2.txt; cat res-noexpire.txt res-twostep.txt; rm -rf mut-*
```
Result:

```
Tests:       9 passed, 9 total
Redis running: 201 x1  429 x2  409 x9  slowest 7 ms
Redis frozen:  201 x1  409 x11  slowest 255 ms
Redis stopped: 201 x1  409 x11  slowest 10 ms
Redis is back: 201 x1  429 x2  409 x9  slowest 3 ms
     12 [RateLimit] Redis did not answer, so a hold request was not counted: Command timed out
     12 [RateLimit] Redis did not answer, so a hold request was not counted: Stream isn't writeable and enableOfflineQueue options is false
=== clean1: 4 full runs in 64s
      1 T2: the confirm won 23 runs, the expiry won 27
      1 T2: the confirm won 24 runs, the expiry won 26
      1 T2: the confirm won 25 runs, the expiry won 25
      1 T2: the confirm won 26 runs, the expiry won 24
      4 Tests:       125 passed, 125 total
  Postgres errors, except refused duplicates:
      4 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== clean2: 4 full runs in 72s
      1 T2: the confirm won 22 runs, the expiry won 28
      1 T2: the confirm won 23 runs, the expiry won 27
      1 T2: the confirm won 25 runs, the expiry won 25
      1 T2: the confirm won 27 runs, the expiry won 23
      4 Tests:       125 passed, 125 total
  Postgres errors, except refused duplicates:
      4 FATAL:  terminating connection due to administrator command
     12 FATAL:  terminating connection due to administrator command at character 8
  API and worker errors:
      8 [Background] Could not serve section X: terminating connection due to administrator command
      8 [Background] Job check-waitlist failed: terminating connection due to administrator command
=== noexpire
      1 Tests:       1 failed, 8 passed, 9 total
  ● the limit itself, with a short window and the real Redis › leaves nothing behind in Redis for users who stopped
  -- details
    +   "hold-requests:sara-8a162ae8-b65f-41c6-9a4f-547571fc25cc",
  deadlocks in Postgres: 0
=== twostep
      5 Tests:       1 failed, 7 passed, 8 total
  ● the limit itself, with a short window and the real Redis › allows exactly 10 of 50 at the same moment
  -- details
  deadlocks in Postgres: 0
Shell cwd was reset to /project
```

</details>
