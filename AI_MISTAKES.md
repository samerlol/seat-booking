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

## 4. Code with a type error was committed

- **What was wrong:** In phase 2, the type of `createEvent`'s database parameter didn't match what the tests passed in. All tests passed, because Jest removes types without checking them. The error stayed in four commits, and CI would have failed.
- **How it was found:** The AI ran the separate type check at the end of the phase, after the tests had passed.
- **Fix:** Corrected the type. The type check now runs while the test image is built, so `npm test` can't start with a type error.

## 5. The API said it was ready before Redis was connected

- **What was wrong:** In phase 1, the API started answering requests while its Redis connection was still being made. For a moment, `/health` said Redis was down. Once the rate limit exists, the first requests after a restart would have skipped it.
- **How it was found:** A health test failed once at the end of phase 2, and the AI looked for the cause instead of running it again. It failed in about 1 of 10 runs, so phase 1 was reported as passing with this problem in it. The AI's first guess, the proxy, was wrong.
- **Fix:** The API waits for the first Redis connection, or starts without Redis if it is down. A new test slows the connection down, so it fails every time on the old code. The first version of that test was also wrong: its delay was longer than our own Redis time limit.

## 6. The proxy could answer 502 for several seconds after both APIs restarted

- **What was wrong:** The proxy kept nginx's default, which ignores a server for 10 seconds after one failed connection. After both APIs were recreated, every request could fail even though both were healthy again.
- **How it was found:** While looking for the cause of mistake 5, by recreating both APIs and asking the proxy right away.
- **Fix:** nginx now tries both servers every time (`max_fails=0`), gives up on a connection after 1 second, and looks up addresses every second. There is no automated test for this, only the manual check: 40 of 40 requests succeeded.

## 7. A test passed even without the code it was meant to check

- **What was wrong:** In phase 3, a user with an overdue hold must be able to make a new one, so the API expires the old hold first. The first test for this asked for the same seats again. Without that code, the request still waited behind the worker for the same seat, and the test passed anyway.
- **How it was found:** The AI looked for protections that no test covered, then removed this one in a copy of the project. The old test still passed.
- **Fix:** The test now asks for a mix of old and new seats, leaving out the seat that the worker is waiting for. Without the protection, it fails.

## 8. The locks were right, but the reason written for them was wrong

- **What was wrong:** SPEC.md and the code comments said that joining and releasing lock the section so that a release either sees a new entry or happens before it. That is true even without the locks. The real reasons were missing: joining needs the lock so that two people don't get the same position, and releasing needs it to avoid a deadlock with a worker. No test covered either reason. The first tests also passed without the worker's own section lock, which stops a release from being lost.
- **How it was found:** The AI removed protections one at a time in copies of the project. All 28 waitlist and T3 tests still passed without the worker's section lock, so it checked what each of the other section locks was really for.
- **Fix:** Three new tests. Without the locks they fail with an offer that never comes, two people at the same position, and a 500 caused by a deadlock. The spec and the comments now give the real reasons. The code itself did not change.

## 9. A new test only passed the first time

- **What was wrong:** The test for 20 people joining at once used the same 20 names in every run. `GET /me` lists a user's entries for all events, so the second run read the entries of the first one and failed.
- **How it was found:** By running the full suite 4 times on each of two fresh copies. In both, the test passed once and then failed 3 times. The database showed that the places themselves were right.
- **Fix:** The test now makes new names each time, like the other tests that read `/me`.

## 10. The fix for mistake 6 was not complete: one API could get no requests after a rebuild

- **What was wrong:** nginx looks up the API addresses every second, but only while the lookups work. If one fails, nginx keeps the old addresses and waits 30 seconds (the default) before it asks again. Lookups can fail while Docker replaces containers. After a code change and a rebuild, the proxy could send every request to `api-1` and none to `api-2`, although both were healthy.
- **How it was found:** The last `npm test` of phase 4 failed in "is answered by both API instances". It was the first run that also rebuilt the API image while the proxy kept running. The same rebuild in copies of the project went wrong in 8 of 18 tries, with failed lookups 30 seconds apart in the proxy log.
- **Fix:** `resolver_timeout 1s` in the proxy settings. After that, 18 of 18 rebuilds were fine, although lookups failed during 8 of them. This was checked by hand. The health test only notices it if the containers were replaced just before.

## 11. The load script reported success although the server had failed

- **What was wrong:** The first version of the load script only failed if it found a double booking or a missing one. Server errors were printed, but the script still ended with success, so CI would not have noticed them.
- **How it was found:** By running it against a copy of the project without the seat lock. The database index prevented double bookings, 22 users got an `INTERNAL_ERROR`, and the script ended with exit code 0.
- **Fix:** Every error except `SEAT_UNAVAILABLE`, which only means losing a race, now makes the script fail. It does fail on the broken copy.

## 12. The page didn't always say that a hold ran out

- **What was wrong:** The page marked a hold as "ended by the user" as soon as Confirm was pressed, even if the confirm then failed. If that hold ran out later, the user was not told. The notice was also skipped if a waitlist offer arrived at the same moment.
- **How it was found:** The AI suspected the first case while reading its code again, then reproduced it in a browser: the confirm got a 500, the hold ran out, and the page still only said "Something went wrong". It found the second case while fixing the first.
- **Fix:** One small function, `ranOut`, now compares the last hold with the new state. It has its own tests, and the browser check now shows the notice.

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

## 18. A new test failed for a reason it was not about

- **What was wrong:** The test "a query that failed is not kept" made the seat map query fail by closing its database connection. After that, the connection pool can hand the dead connection to the next request, which then fails too. So the test sometimes blamed the shared seat map for something else.
- **How it was found:** The test passed alone but failed in the full check. The AI repeated the same steps 150 times on the old code, without the shared map, and the next request often failed there too.
- **Fix:** The test now only cancels the query and keeps the connection. The pool's behaviour is older than this change and stays as it is: a request can fail once after Postgres closes a connection.

## 19. One stuck hold stopped both workers

- **What was wrong:** SPEC.md said that if one item fails, the sweep goes on to the next one. The code did that for errors. But a locked row doesn't fail, it only waits, and the sweep handled one item at a time. So one stuck hold stopped the sweep in both workers. No test had a stuck item, so none of them noticed.
- **How it was found:** While planning the refactoring, the AI tried it on a temporary copy of the app. Another hold was still active 5 seconds after its expiry.
- **Fix:** The sweep now gives up on a lock after 3 seconds and works on five items at once. A new test locks one hold and expects another one to end within 3 seconds.

## 20. The seat map was sometimes very slow for a new event

- **What was wrong:** The seat map query joined the seats with their holds. Postgres has no statistics yet for an event that was just created, so it expected one seat instead of 500. It then sometimes read all holds of the event again for each seat, which took up to 104 ms per request. The load script creates a new event each time, so some runs were much slower than others. The AI had only tried a busy processor and a busy disk, and wrote in the README that it couldn't explain the slow runs.
- **How it was found:** At the end of the refactoring, the old and the new version were measured side by side. The old one sometimes needed three times as much processor time in Postgres. The AI then logged the plans of slow queries in a copy of the old version. The slow rounds had 46 to 517 slow seat map queries, and the fast rounds had none.
- **Fix:** The shared seat map, made for another reason, reads only the seats and has no join. In 45 load runs of the new version, the 95th percentile was never above 432 ms. The query for a user's own seats had a small form of the same problem, and now reads the user's holds only once.
