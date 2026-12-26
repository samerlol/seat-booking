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
