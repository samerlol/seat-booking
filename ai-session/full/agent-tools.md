# Agent "tools": load script, linter, settings, database user

Times are UTC, on 26 December 2026.

<details><summary><code>12:36</code> Message from main session</summary>

```
You are the "tools" agent. First read /scratch/AGENT_RULES.md and follow it. Worktree: /scratch/wt/tools, branch refactor-2-load-tools already checked out. Check name: tools.

Do phases 2, 3 (server only) and 4 of the plan, stacked on the branches refactor-2-load-tools, refactor-3-linter, refactor-4-settings, with the plan's commit messages.

Phase 2: load.ts, simulate-users.ts and load-report.ts go to server/tools/load/, with tsconfig.tools.json and a `load` target in server/Dockerfile and docker-compose.yml. The runtime image must contain no load files: show it. Keep `npm run load` working from the repository root and `docker compose run --rm --build load` too. Note that load.ts uses createEvent and the database options from src. If the compose image name for load changes, keep the prefix seat-booking so check.sh can rename it. The type check must also cover tools/.
Phase 3: ESLint 10 with typescript-eslint 8.77 (flat config, exact versions, updated package-lock.json), run in the server test image next to the type check, so `npm test` cannot start with a lint error. Choose a small rule set that finds real mistakes (unhandled promises, unused code, explicit any only where it already exists for query results). No formatting rules. Fix findings only in form, never in behaviour. The layer rules come in phase 10, but leave a clear place. The "web" agent does the web linter itself.
Phase 4: server/src/config/config.ts, no new library, typed. Each program (api, worker, migrate, load) checks only what it uses: migrate has no INSTANCE in seed.test.ts, own-api.ts sets PORT, INSTANCE, DATABASE_URL, REDIS_URL, and the "API ready" log line must stay. A missing or wrong setting stops the start with a clear message that names the setting. Unit tests for missing and wrong values, written first and seen failing. No process.env outside config.ts in server/src and tools.

The "core" agent works at the same time on common/, modules/, worker/ and splits infrastructure/connections.module.ts. Change as few lines as possible in those files (only the process.env reads), so that merging stays easy. Then report as rule 12 says.
```

</details>

<details><summary><code>12:36</code> Bash: Read the shared agent rules</summary>

```
cat /scratch/AGENT_RULES.md; cd /scratch/wt/tools && rtk proxy git status --short --branch
```
Result:

```
# Rules for every agent on this refactoring
Plan: ~/.claude/plans/main-session-drafts/plan-for-review.md (approved; do not edit it, the main session does)
1. Work ONLY in your own worktree. Never touch /project, other worktrees, or the branches production / refactoring.
2. Never push, never publish, never start agents. Never stop or change containers that you did not start. No docker prune.
3. Tests: `S=/scratch; $S/check.sh <your-name> <worktree> [jest filters]` (about 30 s plus waiting for your turn; use a 600000 ms timeout).
   LOAD=1 adds two load runs, SKIP_WEB=1 / SKIP_SERVER=1 leave a part out. Never run `docker compose` in the worktree itself: its names and ports belong to the main session.
   For fast type checks you may run `npm ci` and `npx tsc --noEmit` inside the worktree (node_modules is git-ignored).
4. Before each commit that ends a phase or fix: the full check passes with LOAD=1, 0 double bookings.
5. Existing test assertions stay the same. Only imports and paths may change. New tests are welcome where the plan names them.
   A flaky test is a finding: find the race. No retry, no longer sleep, no weaker assertion.
6. Phases 2 to 10 do not change behaviour. contract.test.ts must pass unchanged. SQL text moves unchanged, in the same order.
7. Moving code and changing behaviour are separate commits.
8. Style: like the existing code. Short comments that say why, simple English, no banner comments. No extra features, no speculative interfaces.
9. Commits: small, git identity is already set (never change it, never write a real e-mail address). Subject as in the plan. End every message with a blank line and
   Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
10. One branch per phase or fix, stacked: `git switch -c <next>` from the finished one.
11. If the plan is wrong or a decision is missing: take the smallest choice that keeps SPEC.md true, and report it. If you made a real mistake that a reader should know (AI_MISTAKES.md), report it; do not edit AI_MISTAKES.md.
12. Final report, short: branches with last commit, what the checks printed (real numbers), choices you made, everything that is unproven or different from the plan.
## refactor-2-load-tools
```

</details>

**AI, 12:36:**

Phase 2: I'm moving the three load files.

<details><summary><code>12:36</code> Bash: Move the load files and give them their own image target</summary>

```
cd /scratch/wt/tools/server && mkdir -p tools/load && git mv src/load.ts src/simulate-users.ts src/load-report.ts tools/load/
python3 - <<'EOF'
def sub(f,*pairs):
    s=open(f,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
sub('tools/load/load.ts',("from './modules/","from '../../src/modules/"),("from './infrastructure/","from '../../src/infrastructure/"))
sub('tools/load/load-report.ts',("from './modules/","from '../../src/modules/"))
sub('test/load.test.ts',("'../src/load-report'","'../tools/load/load-report'"),("'../src/simulate-users'","'../tools/load/simulate-users'"))
sub('tsconfig.json',('"include": ["src", "test"]','"include": ["src", "tools", "test"]'))
open('tsconfig.tools.json','w').write('''{
  "extends": "./tsconfig.json",
  "compilerOptions": { "outDir": "dist-tools", "rootDir": ".", "types": ["node"] },
  "include": ["tools"]
}
''')
sub('package.json',('    "typecheck"','    "build:tools": "tsc -p tsconfig.tools.json",\n    "typecheck"'))
sub('Dockerfile',('''COPY tsconfig.json tsconfig.build.json jest.config.js ./
COPY src ./src
RUN npm run build
''','''COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build
'''),('''FROM build AS test
COPY test ./test
''','''FROM build AS test
COPY jest.config.js ./
COPY tools ./tools
COPY test ./test
'''),('''# What the API, the workers and the migrations run.
''','''# The load script. It is not part of the image below. Used by "npm run load".
FROM build AS load
COPY tsconfig.tools.json ./
COPY tools ./tools
RUN npm run build:tools
USER node
CMD ["node", "dist-tools/tools/load/load.js"]

# What the API, the workers and the migrations run.
'''))
sub('../docker-compose.yml',('''  load:
    <<: *server
    command: ["node", "dist/load.js"]
    restart: "no"
    profiles: ["load"]
''','''  load:
    build:
      context: ./server
      target: load
    image: seat-booking-load
    profiles: ["load"]
    init: true
'''))
EOF
printf 'node_modules\ndist\ndist-tools\n' > .dockerignore; sed -i 's#^dist/$#dist/\ndist-tools/#' ../.gitignore
rtk proxy git diff HEAD -M -- . ../docker-compose.yml ../.gitignore | grep -E '^[-+]' ; (npm ci > /scratch/tools-ci.log 2>&1; tail -3 /scratch/tools-ci.log) && npx tsc --noEmit && echo typecheck ok; grep -rn "load-report\|simulate-users\|load\.ts" .. --include=*.md --include=*.yml --exclude-dir=node_modules
```
Result:

```
--- a/.gitignore
+++ b/.gitignore
+dist-tools/
--- a/docker-compose.yml
+++ b/docker-compose.yml
-    <<: *server
-    command: ["node", "dist/load.js"]
-    restart: "no"
+    build:
+      context: ./server
+      target: load
+    image: seat-booking-load
+    init: true
--- a/server/.dockerignore
+++ b/server/.dockerignore
+dist-tools
--- a/server/Dockerfile
+++ b/server/Dockerfile
-COPY tsconfig.json tsconfig.build.json jest.config.js ./
+COPY tsconfig.json tsconfig.build.json ./
+COPY jest.config.js ./
+COPY tools ./tools
+# The load script. It is not part of the image below. Used by "npm run load".
+FROM build AS load
+COPY tsconfig.tools.json ./
+COPY tools ./tools
+RUN npm run build:tools
+USER node
+CMD ["node", "dist-tools/tools/load/load.js"]
+
--- a/server/package.json
+++ b/server/package.json
+    "build:tools": "tsc -p tsconfig.tools.json",
--- a/server/test/load.test.ts
+++ b/server/test/load.test.ts
-import { countSeats, percentile95 } from '../src/load-report';
-import { simulateUsers } from '../src/simulate-users';
+import { countSeats, percentile95 } from '../tools/load/load-report';
+import { simulateUsers } from '../tools/load/simulate-users';
--- a/server/src/load-report.ts
+++ b/server/tools/load/load-report.ts
-import type { Db } from './modules/events/infrastructure/create-event';
+import type { Db } from '../../src/modules/events/infrastructure/create-event';
--- a/server/src/load.ts
+++ b/server/tools/load/load.ts
-import { createEvent } from './modules/events/infrastructure/create-event';
-import { databaseOptions } from './infrastructure/database/database-options';
+import { createEvent } from '../../src/modules/events/infrastructure/create-event';
+import { databaseOptions } from '../../src/infrastructure/database/database-options';
--- a/server/tsconfig.json
+++ b/server/tsconfig.json
-  "include": ["src", "test"]
+  "include": ["src", "tools", "test"]
npm warn install-scripts   msgpackr-extract@3.0.7 (install: node-gyp-build-optional-packages)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
npm notice run npx
npm notice run 'tsc' --noEmit
typecheck ok
(eval):57: no matches found: --include=*.md
```

</details>

<details><summary><code>12:37</code> Bash: Full check of phase 2, look for load files in the production image, and run the load script</summary>

```
S=/scratch; LOAD=1 $S/check.sh tools $S/wt/tools; echo "--- files with load/simulate in the runtime image:"; docker run --rm sb-tools-server sh -c "find /app -path /app/node_modules -prune -o -type f -print | grep -iE 'load|simulate' ; echo count: \$(find /app -path /app/node_modules -prune -o -type f -print | grep -ciE 'load|simulate'); ls /app /app/dist"; echo "--- npm run load from the project root, nothing running before:"; cd $S/run/tools && (flock 9; npm run load 2>&1 | grep -E 'users want|booked|Double|95th|Total|FAIL|ERR'; docker compose --profile load down -v > /dev/null 2>&1) 9> $S/stack.lock; docker image ls --format '{{.Repository}} {{.Size}}' | grep sb-tools
```
Result:

```
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        18.499 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 417;Double bookings (from the database) 0;95th percentile response time 445 ms;
Seats booked 376;Double bookings (from the database) 0;95th percentile response time 491 ms;
exit 0
--- files with load/simulate in the runtime image:
count: 0
/app:
dist
node_modules
package-lock.json
package.json

/app/dist:
common
config
infrastructure
main.api.js
main.migrate.js
main.worker.js
modules
worker
--- npm run load from the project root, nothing running before:
1000 users want 1 to 4 of 500 seats, all at the same moment ...
Seats booked                                453
Double bookings (from the database)           0
95th percentile response time            972 ms
Total run time                            1.3 s
sb-tools-test 502MB
sb-tools-server 354MB
sb-tools-load 502MB
sb-tools-web 292MB
sb-tools-web-test 955MB
```

</details>

*12:37: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

**AI, 12:38:**

Phase 2 passes, so I'll commit it and set up the linter.

<details><summary><code>12:38</code> Bash: Commit phase 2, install the linter and see what it finds</summary>

```
cd /scratch/wt/tools && git add -A && git commit -q -m "Move the load script out of the production image

It now has its own image target, and the production image has no load files.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && rtk proxy git show --stat --format='%h %an <%ae> %s' HEAD && git switch -q -c refactor-3-linter
cd server && npm install --save-dev --save-exact eslint@10.17.0 @eslint/js typescript-eslint@8.77.0 2>&1 | tail -4; grep -nE 'eslint' package.json
cat > eslint.config.mjs <<'EOF'
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

// Rules that find mistakes. Nothing here is about formatting.
export default tseslint.config(
  { ignores: ['dist/', 'dist-tools/'] },
  { files: ['**/*.ts'], extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked], languageOptions: { parserOptions: { projectService: true } } },
);
EOF
npx eslint . 2>&1 | grep -oE '@?[a-z-]+(/[a-z-]+)?$' | sort | uniq -c | sort -rn; npx eslint . 2>&1 | grep -vE 'no-unsafe' | head -60
```
Result:

```
5888dfd samerlol <11778006+samerlol@users.noreply.github.com> Move the load script out of the production image

 .gitignore                                   |  1 +
 docker-compose.yml                           |  8 +++++---
 server/.dockerignore                         |  1 +
 server/Dockerfile                            | 12 +++++++++++-
 server/package.json                          |  1 +
 server/test/load.test.ts                     |  4 ++--
 server/{src => tools/load}/load-report.ts    |  2 +-
 server/{src => tools/load}/load.ts           |  4 ++--
 server/{src => tools/load}/simulate-users.ts |  0
 server/tsconfig.json                         |  2 +-
 server/tsconfig.tools.json                   |  5 +++++
 11 files changed, 30 insertions(+), 10 deletions(-)
npm warn install-scripts   @parcel/watcher@2.6.0 (install: node-gyp rebuild)
npm warn install-scripts   msgpackr-extract@3.0.7 (install: node-gyp rebuild)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
22:    "@eslint/js": "10.0.1",
27:    "eslint": "10.17.0",
31:    "typescript-eslint": "8.77.0"
    136 @typescript-eslint/no-unsafe-member-access
     99 @typescript-eslint/no-unsafe-assignment
     40 ts
     39 @typescript-eslint/no-unsafe-argument
     28 @typescript-eslint/no-unsafe-return
      9 @typescript-eslint/no-explicit-any
      5 @typescript-eslint/no-unsafe-call
      3 @typescript-eslint/no-unnecessary-type-assertion
      2 @typescript-eslint/restrict-template-expressions
      1 @typescript-eslint/require-await
      1 @typescript-eslint/no-misused-promises
      1 npx
npm notice run npx
npm notice run 'eslint' .

/scratch/wt/tools/server/src/infrastructure/queue/job-queue.ts

/scratch/wt/tools/server/src/modules/account/presentation/account.controller.ts

/scratch/wt/tools/server/src/modules/events/infrastructure/create-event.ts
  3:51  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

/scratch/wt/tools/server/src/modules/events/presentation/events.controller.ts

/scratch/wt/tools/server/src/modules/holds/application/create-hold.ts

/scratch/wt/tools/server/src/modules/holds/application/end-hold.ts

/scratch/wt/tools/server/src/modules/holds/infrastructure/insert-hold.ts

/scratch/wt/tools/server/src/modules/idempotency/application/idempotency.ts

/scratch/wt/tools/server/src/modules/rate-limiting/application/rate-limiter.ts
  16:85  error  Invalid type "unknown" of template literal expression  @typescript-eslint/restrict-template-expressions

/scratch/wt/tools/server/src/modules/waitlist/application/serve-waitlist.ts

/scratch/wt/tools/server/src/modules/waitlist/application/waitlist.ts

/scratch/wt/tools/server/src/worker/background.ts
  77:44  error  Invalid type "unknown" of template literal expression                    @typescript-eslint/restrict-template-expressions

/scratch/wt/tools/server/test/confirm-cancel.test.ts

/scratch/wt/tools/server/test/consistency.test.ts

/scratch/wt/tools/server/test/contract.test.ts

/scratch/wt/tools/server/test/events.test.ts

/scratch/wt/tools/server/test/expiry.test.ts

/scratch/wt/tools/server/test/health.test.ts

/scratch/wt/tools/server/test/holds.test.ts
   27:35  error  Unexpected any. Specify a different type                                                @typescript-eslint/no-explicit-any

/scratch/wt/tools/server/test/idempotency.test.ts

/scratch/wt/tools/server/test/load.test.ts

/scratch/wt/tools/server/test/me.test.ts

/scratch/wt/tools/server/test/rate-limit.test.ts

/scratch/wt/tools/server/test/schema.test.ts

/scratch/wt/tools/server/test/seed.test.ts

/scratch/wt/tools/server/test/support/api.ts
   7:9   error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
```

</details>

<details><summary><code>12:38</code> Bash: Choose the rules and list what is left</summary>

```
cd /scratch/wt/tools/server && cat > eslint.config.mjs <<'EOF'
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Rules that find mistakes, for example a promise that nobody waits for. Nothing here is about formatting. */
export default defineConfig(
  { ignores: ['dist/', 'dist-tools/'] },
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Rows from SQL have no type, so these would report almost every query.
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  // Tests read answers and rows of any shape.
  { files: ['test/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
EOF
npx eslint . --format unix 2>/dev/null || npx eslint . | sed 's#/tmp.*/server/##'; grep -n '"overrides"\|peer' package.json; sed -n 45,60p test/load.test.ts; sed -n 70,80p src/worker/background.ts; sed -n 9,20p src/modules/rate-limiting/application/rate-limiter.ts
```
Result:

```
npm notice run npx
npm notice run 'eslint' .

src/modules/events/infrastructure/create-event.ts
  3:51  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

src/modules/rate-limiting/application/rate-limiter.ts
  16:85  error  Invalid type "unknown" of template literal expression  @typescript-eslint/restrict-template-expressions

src/worker/background.ts
  77:44  error  Invalid type "unknown" of template literal expression  @typescript-eslint/restrict-template-expressions

test/support/breakable-link.ts
  11:31  error  Promise returned in function argument where a void return was expected  @typescript-eslint/no-misused-promises
  31:5   error  Async method 'freeze' has no 'await' expression                         @typescript-eslint/require-await

test/waitlist.test.ts
  289:25  error  This assertion is unnecessary since it does not change the type of the expression  @typescript-eslint/no-unnecessary-type-assertion
  320:19  error  This assertion is unnecessary since it does not change the type of the expression  @typescript-eslint/no-unnecessary-type-assertion
  351:19  error  This assertion is unnecessary since it does not change the type of the expression  @typescript-eslint/no-unnecessary-type-assertion

tools/load/simulate-users.ts
  36:79  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  38:19  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

✖ 10 problems (10 errors, 0 warnings)
  3 errors and 0 warnings potentially fixable with the `--fix` option.


  test('finds a booked seat that someone else holds (R1 covers holds too)', async () => {
    await forceBooking(['B-4-7'], false);
    expect((await hold(eventId, uniqueId('sara'), ['B-4-7'])).status).toBe(201);
    expect(await seats()).toEqual({ booked: 1, doubleBooked: 1 });
  });

  test('gives the 95th percentile: 95 of 100 requests were at least this fast', () => {
    const upTo = (n: number) => Array.from({ length: n }, (_, i) => n - i); // not sorted
    expect(percentile95(upTo(100))).toBe(95);
    expect(percentile95(upTo(20))).toBe(19);
    expect(percentile95([7])).toBe(7);
    expect(percentile95([9, 10, 100])).toBe(100); // by size, not alphabetically
  });

  test('100 users: the database agrees with what the users were told', async () => {
  }

  /** One failure must not stop the rest. The work is still in Postgres, so the next sweep tries again. */
  private async attempt(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.log.error(`Could not ${what}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
/** Refuses the request if the user has already sent 10 in the last minute (R8). */
export async function checkRateLimit(redis: Redis, userId: string): Promise<void> {
  let waitMs: number;
  try {
    waitMs = await takeTurn(redis, userId, MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS * 1000);
  } catch (error) {
    // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
    log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
    return;
  }
  if (waitMs > 0) throw rateLimited(Math.ceil(waitMs / 1000));
}
```

</details>

<details><summary><code>12:38</code> Bash: Fix the findings in form only, and show that the linter catches real mistakes</summary>

```
cd /scratch/wt/tools/server && python3 - <<'EOF'
def sub(f,*pairs):
    s=open(f,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
sub('eslint.config.mjs',("""      '@typescript-eslint/no-unsafe-return': 'off',
""","""      '@typescript-eslint/no-unsafe-return': 'off',
      // A caught error is unknown, and our log lines print it as it is.
      '@typescript-eslint/restrict-template-expressions': 'off',
"""),("""  // Tests read answers and rows of any shape.
  { files: ['test/**/*.ts'],""","""  // The tests and the load script read answers and rows of any shape.
  { files: ['test/**/*.ts', 'tools/**/*.ts'],"""))
sub('src/modules/events/infrastructure/create-event.ts',("  query(sql: string","  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows have no type\n  query(sql: string"))
sub('test/support/breakable-link.ts',("  const server = createServer(async (client) => {\n","  const server = createServer((client) => void link(client));\n  async function link(client: Socket) {\n"),("      });\n    }\n  });\n  await new","      });\n    }\n  }\n  await new"),("    async freeze()","    freeze()"))
sub('package.json',('    "typecheck": "tsc --noEmit",','    "typecheck": "tsc --noEmit",\n    "lint": "eslint --max-warnings 0 .",'))
sub('Dockerfile',("COPY jest.config.js ./\n","COPY jest.config.js eslint.config.mjs ./\n"),("""# Jest doesn't check types, so do it here. A type error then stops the tests from running.
RUN npm run typecheck
""","""# Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
RUN npm run typecheck
RUN npm run lint
"""))
EOF
npx eslint --fix . 2>/dev/null; npx tsc --noEmit && npm run -s lint && echo "clean"; rtk proxy git diff -- src test tools | grep -E '^[-+]'; rtk proxy git diff --stat
# does it find real mistakes?
cat > src/try.ts <<'EOF'
import { DataSource } from 'typeorm';
export function lost(db: DataSource) { db.query('SELECT 1'); const unused = 1; if (db.query('SELECT 1')) return; }
EOF
npm run -s lint 2>&1 | sed 's#/tmp.*/server/##'; rm src/try.ts
```
Result:

```
npm notice run npx
npm notice run 'tsc' --noEmit
test/waitlist.test.ts(292,14): error TS18048: 'reply' is possibly 'undefined'.
test/waitlist.test.ts(295,14): error TS18048: 'reply' is possibly 'undefined'.
--- a/server/src/modules/events/infrastructure/create-event.ts
+++ b/server/src/modules/events/infrastructure/create-event.ts
+  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows have no type
--- a/server/test/support/breakable-link.ts
+++ b/server/test/support/breakable-link.ts
-  const server = createServer(async (client) => {
+  const server = createServer((client) => void link(client));
+  async function link(client: Socket) {
-  });
+  }
-    async freeze() {
+    freeze() {
--- a/server/test/waitlist.test.ts
+++ b/server/test/waitlist.test.ts
-    const reply = await leaving!;
+    const reply = await leaving;
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
 server/Dockerfile                                  |    5 +-
 server/package-lock.json                           | 1227 +++++++++++++++++++-
 server/package.json                                |    6 +-
 .../modules/events/infrastructure/create-event.ts  |    1 +
 server/test/support/breakable-link.ts              |    7 +-
 server/test/waitlist.test.ts                       |    6 +-
 6 files changed, 1180 insertions(+), 72 deletions(-)

src/try.ts
  2:40  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  2:68  error  'unused' is assigned a value but never used                                                                                                                         @typescript-eslint/no-unused-vars
  2:84  error  Expected non-Promise value in a boolean conditional                                                                                                                 @typescript-eslint/no-misused-promises

✖ 3 problems (3 errors, 0 warnings)
```

</details>

**AI, 12:39:**

The automatic fix broke one line in `waitlist.test.ts`, where the type check still needs the `!`. I'll put it back and give the variable a type.

<details><summary><code>12:39</code> Bash: Run the full check of phase 3, and show that a lint error stops the tests</summary>

```
cd /scratch/wt/tools/server && python3 - <<'EOF'
def sub(f,*pairs):
    s=open(f,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
sub('test/waitlist.test.ts',("await leaving;","await leaving!;"),("    let leaving;\n","    let leaving: Promise<Reply> | undefined;\n"),("import { API_1, API_2, PROXY, send } from","import { API_1, API_2, PROXY, send, type Reply } from"))
EOF
npx tsc --noEmit 2>/dev/null && npm run -s lint && echo clean; rtk proxy git diff -- test/waitlist.test.ts | grep -E '^[-+]'
S=/scratch; LOAD=1 $S/check.sh tools $S/wt/tools
echo '--- with a promise nobody waits for:'; cp -r $S/run/tools $S/run/tools-bad 2>/dev/null; echo "export const lost = (db: { query(sql: string): Promise<unknown> }) => { db.query('SELECT 1'); };" > $S/run/tools-bad/server/src/lost.ts; cd $S/run/tools-bad/server && docker build -q --target test . 2>&1 | grep -E 'no-floating|ERROR: failed' | head -3; rm -rf $S/run/tools-bad
```
Result:

```
clean
--- a/server/test/waitlist.test.ts
+++ b/server/test/waitlist.test.ts
-import { API_1, API_2, PROXY, send } from './support/api';
+import { API_1, API_2, PROXY, send, type Reply } from './support/api';
-    let leaving;
+    let leaving: Promise<Reply> | undefined;
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        18.402 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 438;Double bookings (from the database) 0;95th percentile response time 441 ms;
Seats booked 388;Double bookings (from the database) 0;95th percentile response time 452 ms;
exit 0
--- with a promise nobody waits for:
ERROR: failed to build: failed to solve: process "/bin/sh -c npm run lint" did not complete successfully: exit code: 1
```

</details>

<details><summary><code>12:40</code> Bash: Commit phase 3, then write the settings tests and see them fail</summary>

```
cd /scratch/wt/tools && git add -A && git commit -q -m "Add ESLint to the test images

It runs next to the type check, so \"npm test\" can't start with a lint error.
The findings are fixed in form only.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" && git switch -q -c refactor-4-settings && cd server
cat > test/config.test.ts <<'EOF'
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readApiConfig, readLoadConfig, readMigrateConfig, readServiceConfig } from '../src/config/config';

const run = promisify(execFile);

const ALL = {
  INSTANCE: 'api-1',
  PORT: '4100',
  DATABASE_URL: 'postgres://seats:secret@postgres:5432/seats',
  REDIS_URL: 'redis://redis:6379',
  API_URL: 'http://proxy:8080',
};

describe('the settings of each program', () => {
  test('are read from the environment', () => {
    const service = { instance: 'api-1', databaseUrl: ALL.DATABASE_URL, redisUrl: ALL.REDIS_URL };
    expect(readServiceConfig(ALL)).toEqual(service);
    expect(readApiConfig(ALL)).toEqual({ ...service, port: 4100 });
    expect(readMigrateConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL });
    expect(readLoadConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL, apiUrl: ALL.API_URL });
  });

  test('the port is 3000 if nothing else is set', () => {
    expect(readApiConfig({ ...ALL, PORT: undefined }).port).toBe(3000);
  });

  test('a program does not ask for settings that it never uses', () => {
    expect(() => readMigrateConfig({ DATABASE_URL: ALL.DATABASE_URL })).not.toThrow();
    expect(() => readLoadConfig({ DATABASE_URL: ALL.DATABASE_URL, API_URL: ALL.API_URL })).not.toThrow();
  });

  test.each([
    [readServiceConfig, 'INSTANCE'],
    [readServiceConfig, 'DATABASE_URL'],
    [readServiceConfig, 'REDIS_URL'],
    [readMigrateConfig, 'DATABASE_URL'],
    [readLoadConfig, 'API_URL'],
  ])('%p: a missing or empty %s is refused by name', (read, name) => {
    for (const value of [undefined, '', '  ']) {
      expect(() => read({ ...ALL, [name]: value })).toThrow(`The setting ${name} is missing`);
    }
  });

  test.each([
    ['DATABASE_URL', 'postgres:5432/seats'],
    ['DATABASE_URL', 'mysql://seats:secret@postgres/seats'],
    ['REDIS_URL', 'redis:6379'],
    ['REDIS_URL', 'http://redis:6379'],
    ['PORT', '0'],
    ['PORT', '70000'],
    ['PORT', '80a'],
    ['PORT', ''],
  ])('a wrong %s is refused by name: %s', (name, value) => {
    expect(() => readApiConfig({ ...ALL, [name]: value })).toThrow(`The setting ${name} must be`);
  });

  test('the message does not contain the value, because it can hold a password', () => {
    expect(() => readApiConfig({ ...ALL, DATABASE_URL: 'mysql://seats:secret@postgres/seats' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('secret') }),
    );
  });
});

test.each(['main.api', 'main.worker', 'main.migrate'])('%s stops at once and says which setting is missing', async (program) => {
  const env = { ...process.env, INSTANCE: 'config-test', DATABASE_URL: undefined };
  const failed = await run('node', [`dist/${program}.js`], { env, timeout: 10_000 }).catch((error) => error);
  expect(failed).toMatchObject({ code: 1 });
  expect(failed.stdout + failed.stderr).toContain('The setting DATABASE_URL is missing');
});
EOF
cat > src/config/config.ts <<'EOF'
type Env = Record<string, string | undefined>;

export const readServiceConfig = (env: Env = process.env) => ({
  instance: env.INSTANCE!,
  databaseUrl: env.DATABASE_URL!,
  redisUrl: env.REDIS_URL!,
});
export const readApiConfig = (env: Env = process.env) => ({ ...readServiceConfig(env), port: Number(env.PORT ?? 3000) });
export const readMigrateConfig = (env: Env = process.env) => ({ databaseUrl: env.DATABASE_URL! });
export const readLoadConfig = (env: Env = process.env) => ({ databaseUrl: env.DATABASE_URL!, apiUrl: env.API_URL! });
EOF
npm run -s build && npx jest test/config.test.ts 2>&1 | grep -E '✓|✕|^Tests:'; npx jest test/config.test.ts 2>&1 | grep -E 'Received|Expected' | sort | uniq -c | head
```
Result:

```
Tests:       17 failed, 3 passed, 20 total
      1     Expected asymmetric matcher: ObjectContaining {"message": StringNotContaining "secret"}
      1     Expected substring: "The setting API_URL is missing"
      5     Expected substring: "The setting DATABASE_URL is missing"
      2     Expected substring: "The setting DATABASE_URL must be"
      1     Expected substring: "The setting INSTANCE is missing"
      4     Expected substring: "The setting PORT must be"
      1     Expected substring: "The setting REDIS_URL is missing"
      2     Expected substring: "The setting REDIS_URL must be"
     14     Received function did not throw
      1     Received string:    "[Nest] 1797001  - 12/26/2026, 3:40:52 PM     LOG [NestFactory] Starting Nest application...
```

</details>

<details><summary><code>12:41</code> Bash: Check, read-only, if the test run on the host touched the other project's database or Redis</summary>

```
echo "PG/REDIS variables on the host: $(env | grep -cE '^(PG|REDIS_URL|DATABASE_URL)')"
docker ps --format '{{.Names}}\t{{.Ports}}' | grep -E ':(5432|6379)->'
PGC=$(docker ps --format '{{.Names}} {{.Ports}}' | grep ':5432->' | cut -d' ' -f1 | head -1); RC=$(docker ps --format '{{.Names}} {{.Ports}}' | grep ':6379->' | cut -d' ' -f1 | head -1)
echo "--- postgres log of $PGC, last 30 minutes"; rtk proxy docker logs --since 30m "$PGC" 2>&1 | grep -iE 'user|fatal|migrat|seat' | tail -15
echo "--- seat booking keys in $RC (read only)"; docker exec "$RC" redis-cli --scan --pattern 'bull:seats*' 2>&1 | head; docker exec "$RC" redis-cli --scan --pattern 'hold-requests:*' 2>&1 | head -3; echo "end of keys"
ps aux | grep -E 'dist/main\.(api|worker|migrate)' | grep -v grep | grep -v ' /app' | head
```
Result:

```
PG/REDIS variables on the host: 0
[2 lines about other projects on this computer removed]
unknown flag: --format

Usage:  docker [OPTIONS] COMMAND [ARG...]

Run 'docker --help' for more information
[1 lines about other projects on this computer removed]
--- seat booking keys in  (read only)
invalid container name or ID: value is empty
invalid container name or ID: value is empty
end of keys
user     2924  0.0  0.4 819536 129088 ?       SNsl 10:06   0:02 node dist/main.api.js
user     3064  0.0  0.4 820896 133392 ?       SNsl 10:06   0:06 node dist/main.worker.js
user  1725539  0.0  0.0   1064   728 ?        SNs  15:36   0:00 /sbin/docker-init -- docker-entrypoint.sh node dist/main.worker.js
user  1725589  0.2  0.3 1159036 108360 ?      SNl  15:36   0:00 node dist/main.worker.js
user  1725627  0.0  0.0   1064   728 ?        SNs  15:36   0:00 /sbin/docker-init -- docker-entrypoint.sh node dist/main.api.js
user  1725663  0.3  0.3 1167924 120648 ?      SNl  15:36   0:00 node dist/main.api.js
user  1725702  0.0  0.0   1064   728 ?        SNs  15:36   0:00 /sbin/docker-init -- docker-entrypoint.sh node dist/main.worker.js
user  1725736  0.2  0.3 1158848 108216 ?      SNl  15:36   0:00 node dist/main.worker.js
user  1725782  0.0  0.0   1064   724 ?        SNs  15:36   0:00 /sbin/docker-init -- docker-entrypoint.sh node dist/main.api.js
user  1725815  0.3  0.3 1167932 120104 ?      SNl  15:36   0:00 node dist/main.api.js
```

</details>

<details><summary><code>12:41</code> Bash: Read the files that use the environment</summary>

```
cd /scratch/wt/tools/server && for f in src/main.api.ts src/main.worker.ts src/main.migrate.ts src/worker/background.ts src/infrastructure/connections.module.ts src/infrastructure/database/database-options.ts src/infrastructure/queue/job-queue.ts src/modules/health/presentation/health.controller.ts tools/load/load.ts src/config/rules.ts test/support/own-api.ts; do echo "=== $f"; command cat "$f"; done; grep -rn "databaseOptions\|process\.env" src tools test | grep -v '^src/config'; grep -n -A12 'server-env' ../docker-compose.yml | head -40
```
Result:

```
=== src/main.api.ts
import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConnectionsModule } from './infrastructure/connections.module';
import { ErrorFilter } from './common/errors';
import { EventsController } from './modules/events/presentation/events.controller';
import { HealthController } from './modules/health/presentation/health.controller';
import { HoldsController } from './modules/holds/presentation/holds.controller';
import { Jobs } from './infrastructure/queue/job-queue';
import { MeController } from './modules/account/presentation/account.controller';
import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';

@Module({ imports: [ConnectionsModule], controllers: [HealthController, EventsController, HoldsController, MeController, WaitlistController], providers: [Jobs] })
class ApiModule {}

async function start(): Promise<void> {
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
}

void start();
=== src/main.worker.ts
import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Background } from './worker/background';
import { ConnectionsModule } from './infrastructure/connections.module';
import { Jobs } from './infrastructure/queue/job-queue';

@Module({ imports: [ConnectionsModule], providers: [Jobs, Background] })
class WorkerModule {}

async function start(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
}

void start();
=== src/main.migrate.ts
import { DataSource } from 'typeorm';
import { createEvent } from './modules/events/infrastructure/create-event';
import { databaseOptions } from './infrastructure/database/database-options';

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
=== src/worker/background.ts
import { setTimeout as wait } from 'node:timers/promises';
[... 349 lines cut ...]
11:x-server-env: &server-env
12-  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
13-  REDIS_URL: redis://redis:6379
14-
15-services:
16-  # Postgres and Redis publish no ports, so they can't clash with others on this computer.
17-  postgres:
18-    image: postgres:16-alpine
19-    environment:
20-      POSTGRES_USER: seats
21-      POSTGRES_PASSWORD: seats
22-      POSTGRES_DB: seats
23-    volumes:
--
46:      <<: *server-env
47-    depends_on:
48-      postgres: { condition: service_healthy }
49-
50-  api-1: &api
51-    <<: *server
52-    command: ["node", "dist/main.api.js"]
53-    environment:
54:      <<: *server-env
55-      INSTANCE: api-1
56-    depends_on: &server-needs
57-      migrate: { condition: service_completed_successfully }
58-      redis: { condition: service_healthy }
59-    healthcheck:
60-      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/health"]
61-      interval: 1s
62-      timeout: 3s
63-      retries: 60
64-
65-  api-2:
66-    <<: *api
--
68:      <<: *server-env
69-      INSTANCE: api-2
70-
71-  worker-1: &worker
```

</details>

**AI, 12:41:**

The Redis half of that check didn't run because a hook rewrote the container lookup. I'll repeat it with the container name, still read-only.

<details><summary><code>12:41</code> Bash: Look, read-only, for our keys in the other project's Redis</summary>

```
[3 lines about other projects on this computer removed]
echo "--- leftover programs of the test run"; pgrep -af 'node dist/main' | head; for p in $(pgrep -f '^node dist/main'); do echo "$p cwd=$(readlink /proc/$p/cwd 2>/dev/null) started=$(ps -o lstart= -p $p)"; done
```
Result:

```
Sat Dec 26 03:41:29 PM +03 2026
--- keys of ours
bull:seats:meta
--- hold-requests
--- all key prefixes
  11139 bull:cleanup
    105 bull:notify
      1 bull:seats
     16 bull:verify
bull:seats:meta type=hash idle=37s
opts.maxLenEvents
10000
version
bullmq:6.9.2
--- postgres log
--- leftover programs of the test run
2924 node dist/main.api.js
3064 node dist/main.worker.js
1725539 /sbin/docker-init -- docker-entrypoint.sh node dist/main.worker.js
1725589 node dist/main.worker.js
1725627 /sbin/docker-init -- docker-entrypoint.sh node dist/main.api.js
1725663 node dist/main.api.js
1725702 /sbin/docker-init -- docker-entrypoint.sh node dist/main.worker.js
1725736 node dist/main.worker.js
1725782 /sbin/docker-init -- docker-entrypoint.sh node dist/main.api.js
1725815 node dist/main.api.js
2924 cwd=/repo/apps/backend started=Sat Dec 26 10:06:13 2026
3064 cwd=/repo/apps/backend started=Sat Dec 26 10:06:13 2026
1725589 cwd=/app started=Sat Dec 26 15:36:58 2026
1725663 cwd=/app started=Sat Dec 26 15:36:59 2026
1725736 cwd=/app started=Sat Dec 26 15:36:59 2026
1725815 cwd=/app started=Sat Dec 26 15:36:59 2026
1763535 cwd=/app started=Sat Dec 26 15:39:17 2026
1763616 cwd=/app started=Sat Dec 26 15:39:17 2026
1763728 cwd=/app started=Sat Dec 26 15:39:17 2026
1763880 cwd=/app started=Sat Dec 26 15:39:17 2026
```

</details>

<details><summary><code>12:41</code> Bash: Read what the plan says about the settings, and see which files the core agent has changed</summary>

```
grep -n -i -B1 -A14 'phase 4\|config\.ts\|settings' ~/.claude/plans/main-session-drafts/plan-for-review.md | cut -c1-600 | head -120; cd /scratch/wt/core && rtk proxy git log --oneline -6 && rtk proxy git diff --stat 4e6ec28 | tail -40
```
Result:

````
11-- [ ] You asked for several agents for everything that is left. `production` stays at phase 1. The result is collected on the local branch `refactoring`, for one review at the end.
12:- [ ] Running now: phases 5 to 8 (server core), phases 2 to 4 (load script, linter, settings), phase 9 (web page)
13-- [ ] Then: phase 10, and fixes 1 to 12 in four groups: 1-4 and 6, 5 and 12, 7-9, 10 and 11
14-
15-**Baseline** (commit `fad69ee`, 8-core computer, `measure.js` in the scratchpad, after one warm-up run):
16-- 5 load runs: 425 to 454 seats booked, 0 double, median 95th percentile 297 ms (273 to 307), slowest answer 359 ms
17-- One `npm run load` in a new container: 484 booked, 0 double, 95th percentile 570 ms
18-- 250 overdue holds without jobs: 2.7 to 3.0 s when both workers sweep at the same moment, 1.5 to 2.1 s when they are at least 0.14 s apart (13 runs in phase 1). Which one you get is chance.
19-- 100 waiting: join 1.2 ms, `/me` 1.7 ms, 20 offers 57 ms. 30,000 waiting: 3.3 ms, 4.2 ms, 394 ms
20-
21-## Decisions
22-
23-1. **Limit per network address:** off in `docker-compose.yml`, 20 as the documented production value. You decided: do what I recommended.
24-   - 84 names from one address held all 500 seats when I tried it. The load script's 1,000 users look exactly the same as that attack.
25-   - Any limit that stops the attack also refuses the load script, or a reviewer's own test with 200 users.
26-2. **Redis is down (your decision D9):** I said I would use 20 per API unless you object, and you agreed to go on. That means 20 requests per minute, per user, in each API's memory.
--
57-9. **Waitlist slows down:** confirmed, but small. From 100 to 30,000 waiting: join 1.7 to 3.7 ms, `/me` 1.8 to 4.2 ms, 20 offers 66 to 397 ms.
58:10. **One Next.js process:** confirmed (`web/next.config.ts:6`). The fixed API list (`proxy/default.conf:11`) is not worth changing: a third API needs a new compose entry anyway.
59-
60-Smaller ones:
61-- **NUL byte:** half right. The API answers 500 when called directly. Through nginx it is a 400, but nginx's HTML and not our JSON.
62-- **Superuser:** confirmed.
63-- **`X-User-Id` without login:** `user-id.ts:7` is already the only place that reads it.
64-
65-## Final folder tree
66-
67-```
68-server/src/
69-  main.api.ts  main.worker.ts  main.migrate.ts  api.module.ts
70:  config/          config.ts  rules.ts
71-  common/          domain-error.ts  is-uuid.ts
72-    http/          error.filter.ts  error-answer.ts  current-user.decorator.ts
73-  infrastructure/
74-    database/      database.module.ts  database.ts  database-options.ts  migrations/
75-    redis/         redis.module.ts
76-    queue/         queue.module.ts  job-queue.ts  job-names.ts
77-  modules/
78-    events/        presentation/    events.controller.ts
79-                   domain/          seat.ts
80-                   infrastructure/  event, seat and section .repository.ts, create-event.ts
81-    holds/         presentation/    holds.controller.ts  hold.dto.ts
82-                   application/     create-, confirm-, cancel- and expire-hold.use-case.ts
83-                   domain/          hold.ts  hold.errors.ts  seat-selection.ts
84-                   infrastructure/  hold.repository.ts  booking.repository.ts
--
205-
206:**Phase 4. Typed settings**
207:- Files: `config/config.ts` and the 8 files that read `process.env`. No new library.
208-- Only change: a missing setting stops the start with a clear message.
209:- Risk: each program needs different settings. The migration test runs without `INSTANCE`, so each start file checks only what it uses.
210-- Test: unit tests for missing and wrong values.
211:- Commit: `Read and check the settings in one place`
212-
213-**Phase 5. Refusals without HTTP**
214-- Files: `common/`, and every file that throws `ApiError`. A typed list maps each code to its status, so a forgotten code is a type error.
215-- Risk: a different order of fields in a saved answer. The contract test and T5 catch it.
216-- Commit: `Separate refusals from HTTP`
217-
218-**Phase 6. Holds, idempotency and rate limiting**
219-- Files: the three modules, and the seat and section repositories. Methods such as `lockHoldForUpdate` and `lockSeatsForUpdate`.
220-- Risk: the highest of all phases: lock order, the time of the clock, and checks before writes. Each SQL statement moves unchanged, in the same order.
221-- Must stay the same: the request fingerprint, or keys saved before the update would answer 422.
222-- Commit: `Split holds into use cases and repositories`
223-
224-**Phase 7. Waitlist, events, account and health**
225-- Files: these four modules.
--
286-- Failing test: `http://proxy:3000/api/health` answers from an API. Today nothing listens there.
287:- Files: `proxy/default.conf`, `docker-compose.yml`, `web/next.config.ts`. Risk: addresses after a rebuild, as in mistakes 6 and 10. I repeat that rebuild check.
[... 30 lines cut ...]
356-- **A validation pipe with DTO classes:** it would refuse bad requests before the limit and the key. 400s must count and be saved (`rate-limit.test.ts:104`, `idempotency.test.ts:74`).
357-- **Stop saving 404s:** it breaks R9. Fixes 4 and 7 remove the real cost.
358-- **Stored or cached waitlist positions:** a cache breaks the test that people move up at once (`waitlist.test.ts:84`). A counter under the section lock would make `waitlist.test.ts:268` hang. The gain is 2 ms with 30,000 waiting.
359-- **`SKIP LOCKED` on holds in the sweep:** it locks the hold before its sections and breaks the lock order.
360-- **Trusting `X-Forwarded-For`:** a client can write anything in it.
361-- **Interfaces for repositories, an event bus or `@nestjs/bullmq`:** one implementation each, so only more to explain.
362-- **New names for the queue, jobs, Redis keys or migration classes:** saved data depends on them.
363-- **More nginx or API instances:** the database is the limit, not the number of APIs.
364-- **A trade-off to know before you approve:** this turns about 30 files into about 50 for 1,300 lines. The use cases get easier to explain, but you have to learn the new layout before the interview.
8aefed8 Separate refusals from HTTP
4e6ec28 Merge refactoring phase 1: move the server files into modules
bf1a197 Add mistake 15: a guess reported as a cause
348b744 Move the server files into modules
826c7b7 Merge refactoring phase 0: baseline and contract test
a2d37f9 Add a test for the exact API answers
 server/src/common/domain-error.ts                  |  30 ++++
 server/src/common/errors.ts                        |  42 ------
 server/src/common/http/current-user.decorator.ts   |   2 +-
 server/src/common/http/error-answer.ts             |  46 ++++++
 server/src/common/http/error.filter.ts             |  25 ++++
 server/src/infrastructure/queue/job-queue.ts       |   2 +-
 .../redis.module.ts}                               |  19 +--
 server/src/main.api.ts                             |  15 +-
 server/src/main.worker.ts                          |  12 +-
 .../events/presentation/events.controller.ts       |   2 +-
 .../health/presentation/health.controller.ts       |   2 +-
 .../src/modules/holds/application/create-hold.ts   |  72 ----------
 .../holds/application/create-hold.use-case.ts      |  91 ++++++++++++
 server/src/modules/holds/application/end-hold.ts   | 138 ------------------
 .../holds/application/expire-hold.use-case.ts      |  32 +++++
 .../modules/holds/infrastructure/insert-hold.ts    |  34 -----
 .../modules/holds/presentation/holds.controller.ts |  49 ++-----
 .../idempotency/application/idempotency.service.ts |  61 ++++++++
 .../modules/idempotency/application/idempotency.ts |  94 ------------
 .../rate-limiting/application/rate-limiter.ts      |  37 ++---
 .../modules/waitlist/application/serve-waitlist.ts | 158 ++++++++++++---------
 .../src/modules/waitlist/application/waitlist.ts   |  14 +-
 .../waitlist/presentation/waitlist.controller.ts   |   4 +-
 server/src/worker/background.ts                    |  25 ++--
 24 files changed, 448 insertions(+), 558 deletions(-)
````

</details>

<details><summary><code>12:42</code> Bash: Write the settings file, use it everywhere, and run the unit tests</summary>

```
cd /scratch/wt/tools/server && cat > src/config/config.ts <<'EOF'
/**
 * The settings from the environment. This is the only file that reads process.env.
 * Each program reads its own settings first, so a missing or wrong one stops it before it connects to anything.
 * The numbers from the task's rules are not settings. They are in rules.ts.
 */
type Env = Record<string, string | undefined>;

/** For the API and the workers. */
export function readServiceConfig(env: Env = process.env) {
  return {
    instance: text(env, 'INSTANCE'),
    databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']),
    redisUrl: url(env, 'REDIS_URL', ['redis', 'rediss']),
  };
}

export function readApiConfig(env: Env = process.env) {
  return { ...readServiceConfig(env), port: port(env, 'PORT', 3000) };
}

export function readMigrateConfig(env: Env = process.env) {
  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']) };
}

export function readLoadConfig(env: Env = process.env) {
  return { ...readMigrateConfig(env), apiUrl: url(env, 'API_URL', ['http', 'https']) };
}

function text(env: Env, name: string): string {
  const value = env[name];
  if (!value?.trim()) throw new Error(`The setting ${name} is missing`);
  return value;
}

/** The message never contains the value, because it can hold a password. */
function url(env: Env, name: string, protocols: string[]): string {
  const value = text(env, name);
  const parsed = URL.canParse(value) ? new URL(value) : undefined;
  if (!parsed?.hostname || !protocols.includes(parsed.protocol.slice(0, -1))) {
    throw new Error(`The setting ${name} must be an address that starts with ${protocols[0]}://`);
  }
  return value;
}

function port(env: Env, name: string, ifNotSet: number): number {
  const value = env[name];
  if (value === undefined) return ifNotSet;
  if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65_535) {
    throw new Error(`The setting ${name} must be a number from 1 to 65535`);
  }
  return Number(value);
}
EOF
python3 - <<'EOF'
def sub(f,*pairs):
    s=open(f,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
sub('src/main.api.ts',("import { ErrorFilter }","import { readApiConfig } from './config/config';\nimport { ErrorFilter }"),
 ("async function start(): Promise<void> {\n","async function start(): Promise<void> {\n  const { instance, port } = readApiConfig();\n"),
 ("process.env.PORT ?? 3000","port"),("${process.env.INSTANCE}","${instance}"))
sub('src/main.worker.ts',("import { ConnectionsModule }","import { readServiceConfig } from './config/config';\nimport { ConnectionsModule }"),
 ("async function start(): Promise<void> {\n","async function start(): Promise<void> {\n  const { instance } = readServiceConfig();\n"),("${process.env.INSTANCE}","${instance}"))
sub('src/main.migrate.ts',("import { createEvent }","import { readMigrateConfig } from './config/config';\nimport { createEvent }"),("databaseOptions('migrate')","databaseOptions('migrate', readMigrateConfig().databaseUrl)"))
sub('src/worker/background.ts',("import { expireHold,","import { readServiceConfig } from '../config/config';\nimport { expireHold,"),("process.env.REDIS_URL","readServiceConfig().redisUrl"))
sub('src/infrastructure/connections.module.ts',("import { databaseOptions }","import { readServiceConfig } from '../config/config';\nimport { databaseOptions }"),("process.env.REDIS_URL!","readServiceConfig().redisUrl"),
 ("async function connectRedis()","function connectDatabase(): Promise<DataSource> {\n  const { instance, databaseUrl } = readServiceConfig();\n  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();\n}\n\nasync function connectRedis()"),
 ("useFactory: () => new DataSource(databaseOptions(process.env.INSTANCE!)).initialize()","useFactory: connectDatabase"))
sub('src/infrastructure/database/database-options.ts',("(applicationName: string)","(applicationName: string, databaseUrl: string)"),("process.env.DATABASE_URL","databaseUrl"))
sub('src/infrastructure/queue/job-queue.ts',("import { HOLD_MINUTES }","import { readServiceConfig } from '../../config/config';\nimport { HOLD_MINUTES }"),("process.env.REDIS_URL","readServiceConfig().redisUrl"))
sub('src/modules/health/presentation/health.controller.ts',("import { REDIS }","import { readServiceConfig } from '../../../config/config';\nimport { REDIS }"),("export class HealthController {\n","export class HealthController {\n  private readonly instance = readServiceConfig().instance;\n\n"),("process.env.INSTANCE","this.instance"))
sub('tools/load/load.ts',("import { createEvent }","import { readLoadConfig } from '../../src/config/config';\nimport { createEvent }"),
 ("async function load(): Promise<void> {\n","async function load(): Promise<void> {\n  const { apiUrl, databaseUrl } = readLoadConfig();\n"),("databaseOptions('load')","databaseOptions('load', databaseUrl)"),("process.env.API_URL!","apiUrl"))
sub('eslint.config.mjs',("""  // The tests and the load script""","""  // Rules for single folders.
  {
    files: ['src/**/*.ts', 'tools/**/*.ts'],
    ignores: ['src/config/config.ts'],
    rules: { 'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read settings in src/config/config.ts.' }] },
  },
  // The tests and the load script"""))
sub('test/config.test.ts',("  const env = { ...process.env, INSTANCE: 'config-test', DATABASE_URL: undefined };\n","""  // If the check is ever lost, the clients would try their default ports. Port 1 makes sure that they reach nothing.
  const env = { PATH: process.env.PATH, INSTANCE: 'config-test', REDIS_URL: 'redis://127.0.0.1:1', PGPORT: '1' };
"""))
EOF
npx tsc --noEmit 2>/dev/null && npm run -s lint && echo "types and lint ok"; echo "process.env outside config.ts:"; grep -rn 'process\.env' src tools | grep -v '^src/config/config.ts'; echo "(end)"; npx jest test/config.test.ts -t 'settings of each' 2>&1 | grep -E '✓|✕|●|^Tests:'; rtk proxy git diff --stat
```
Result:

```
types and lint ok
process.env outside config.ts:
(end)
Tests:       3 skipped, 17 passed, 20 total
 server/eslint.config.mjs                                    |  6 ++++++
 server/src/infrastructure/connections.module.ts             | 10 ++++++++--
 server/src/infrastructure/database/database-options.ts      |  4 ++--
 server/src/infrastructure/queue/job-queue.ts                |  3 ++-
 server/src/main.api.ts                                      |  6 ++++--
 server/src/main.migrate.ts                                  |  3 ++-
 server/src/main.worker.ts                                   |  4 +++-
 server/src/modules/health/presentation/health.controller.ts |  5 ++++-
 server/src/worker/background.ts                             |  3 ++-
 server/tools/load/load.ts                                   |  6 ++++--
 10 files changed, 37 insertions(+), 13 deletions(-)
```

</details>

**AI, 12:42:**

The 17 unit tests pass. Next is the full check, then I'll start each program with bad settings in its real image, with no network.

<details><summary><code>12:42</code> Bash: Full check of phase 4, then start each program with missing or wrong settings</summary>

```
S=/scratch; LOAD=1 $S/check.sh tools $S/wt/tools
D='DATABASE_URL=postgres://seats:seats@postgres/seats'; R='REDIS_URL=redis://redis:6379'
try() { image=$1; shift; out=$(docker run --rm --network none "$@" 2>&1); code=$?; echo "$out" | grep -oE 'The setting .*' | head -1; echo "   exit $code"; }
echo "--- api, no REDIS_URL"; try x -e INSTANCE=api-1 -e "$D" sb-tools-server
echo "--- api, PORT=80a"; try x -e INSTANCE=api-1 -e "$D" -e "$R" -e PORT=80a sb-tools-server
echo "--- worker, no INSTANCE"; try x -e "$D" -e "$R" sb-tools-server node dist/main.worker.js
echo "--- migrate, wrong DATABASE_URL with a password"; try x -e DATABASE_URL=mysql://u:secret@db/x sb-tools-server node dist/main.migrate.js
echo "--- load, no API_URL"; try x -e "$D" sb-tools-load
echo "--- whole output of the api without DATABASE_URL"; docker run --rm --network none -e INSTANCE=api-1 -e "$R" sb-tools-server 2>&1 | head -12
```
Result:

```
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 21 passed, 21 total
Tests:       197 passed, 197 total
Time:        24.081 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 424;Double bookings (from the database) 0;95th percentile response time 485 ms;
Seats booked 374;Double bookings (from the database) 0;95th percentile response time 436 ms;
exit 0
--- api, no REDIS_URL
The setting ${name} is missing`);
   exit 1
--- api, PORT=80a
The setting ${name} must be a number from 1 to 65535`);
   exit 1
--- worker, no INSTANCE
The setting ${name} is missing`);
   exit 1
--- migrate, wrong DATABASE_URL with a password
The setting DATABASE_URL must be an address that starts with postgres://
   exit 1
--- load, no API_URL
The setting API_URL is missing
   exit 1
--- whole output of the api without DATABASE_URL
/app/dist/config/config.js:27
        throw new Error(`The setting ${name} is missing`);
              ^

Error: The setting DATABASE_URL is missing
    at text (/app/dist/config/config.js:27:15)
    at url (/app/dist/config/config.js:32:19)
    at readServiceConfig (/app/dist/config/config.js:11:22)
    at readApiConfig (/app/dist/config/config.js:16:17)
    at start (/app/dist/main.api.js:27:59)
    at Object.<anonymous> (/app/dist/main.api.js:34:6)
    at Module._compile (node:internal/modules/cjs/loader:1941:14)
```

</details>

<details><summary><code>12:43</code> Bash: Confirm the messages, commit phase 4, and look for merge conflicts with the core agent</summary>

```
cd /scratch/wt/tools
D='DATABASE_URL=postgres://seats:seats@postgres/seats'; R='REDIS_URL=redis://redis:6379'
try() { docker run --rm --network none "$@" 2>&1 | grep -E '^Error: '; }
echo "api, no REDIS_URL:     $(try -e INSTANCE=api-1 -e "$D" sb-tools-server)"
echo "api, PORT=80a:         $(try -e INSTANCE=api-1 -e "$D" -e "$R" -e PORT=80a sb-tools-server)"
echo "worker, no INSTANCE:   $(try -e "$D" -e "$R" sb-tools-server node dist/main.worker.js)"
echo "password in the migrate output: $(docker run --rm --network none -e DATABASE_URL=mysql://u:secret@db/x sb-tools-server node dist/main.migrate.js 2>&1 | grep -c secret) times"
git add -A && git commit -q -m "Read and check the settings in one place

A missing or wrong setting now stops the start with a message that names it.
Each program checks only the settings that it uses.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
echo "--- branches"; for b in refactor-2-load-tools refactor-3-linter refactor-4-settings; do rtk proxy git log -1 --format="%h $b: %s" $b; done; git status --short | wc -l
echo "--- changes in existing tests since 4e6ec28"; rtk proxy git diff 4e6ec28 --stat -- server/test; rtk proxy git diff 4e6ec28 -- server/test ':!server/test/config.test.ts' | grep -E '^[-+] ' 
echo "--- would it merge with core as it is now?"; git merge-tree --write-tree --name-only HEAD refactor-5-errors 2>&1 | grep -E 'CONFLICT|^server' | sort -u; docker ps -a --format '{{.Names}}' | grep -c '^sb-tools' 
```
Result:

```
api, no REDIS_URL:     Error: The setting REDIS_URL is missing
api, PORT=80a:         Error: The setting PORT must be a number from 1 to 65535
worker, no INSTANCE:   Error: The setting INSTANCE is missing
password in the migrate output: 0 times
ok
--- branches
5888dfd refactor-2-load-tools: Move the load script out of the production image
5a281c2 refactor-3-linter: Add ESLint to the test images
71eb7a2 refactor-4-settings: Read and check the settings in one place
0
--- changes in existing tests since 4e6ec28
 server/test/config.test.ts            | 71 +++++++++++++++++++++++++++++++++++
 server/test/load.test.ts              |  4 +-
 server/test/support/breakable-link.ts |  7 ++--
 server/test/waitlist.test.ts          |  8 ++--
 4 files changed, 81 insertions(+), 9 deletions(-)
-  const server = createServer(async (client) => {
+  const server = createServer((client) => void link(client));
+  async function link(client: Socket) {
-  });
+  }
-    async freeze() {
+    freeze() {
-    let leaving;
+    let leaving: Promise<Reply> | undefined;
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
-    expect((await cancelling!).status).toBe(204);
+    expect((await cancelling).status).toBe(204);
--- would it merge with core as it is now?
CONFLICT (content): Merge conflict in server/src/main.api.ts
server/src/main.api.ts
0
```

</details>

<details><summary><code>12:43</code> Bash: Look for old load paths in the documents, and confirm the leftover key</summary>

```
[1 lines about other projects on this computer removed]
```
Result:

```
--- end
1
```

</details>

**AI, 12:44:**

Task: phases 2, 3 (server only) and 4. All three are finished and committed as stacked branches, with nothing pushed or merged.

**One thing needs the user's decision.** I ran the first, failing version of `config.test.ts` on the host instead of in a container. It started the real programs without addresses, so they fell back to `localhost`.
- **What it left:** one key, `bull:seats:meta` (two fields), in `other-project-redis-1`, which belongs to another project. That project has no other `bull:seats` keys. Its Postgres log showed nothing from us, and none of my programs are still running.
- **State now:** I haven't deleted the key, because that container isn't ours to change. If the user agrees: `docker exec other-project-redis-1 redis-cli del bull:seats:meta`.
- **Prevention:** those tests now point at port 1. This may belong in `AI_MISTAKES.md`; I didn't edit that file.

**Branches and full checks** (each with `LOAD=1`, exit 0, 21 page tests passed, 0 double bookings)

| Branch | Commit | Server tests | Load runs: seats booked | p95 |
|---|---|---|---|---|
| `refactor-2-load-tools` | 5888dfd | 177 passed | 417, 376 | 445, 491 ms |
| `refactor-3-linter` | 5a281c2 | 177 passed | 438, 388 | 441, 452 ms |
| `refactor-4-settings` | 71eb7a2 | 197 passed (20 new) | 424, 374 | 485, 436 ms |

**Phase 2**
- The three load files are in `server/tools/load/`, with their own `load` image target (`seat-booking-load`).
- The production image has 0 files with "load" or "simulate" in their name, not counting `node_modules`.
- `npm run load` from the project root, with nothing running before, booked 453 seats with 0 double (p95 972 ms).

**Phase 3**
- ESLint 10.17.0 and typescript-eslint 8.77.0 run in the test image after the type check. A promise that nobody waits for made the image build fail at `npm run lint`.
- The `no-unsafe-*` rules are off, because SQL rows have no type. `restrict-template-expressions` is off too, and `any` is allowed in `test/` and `tools/`.
- The layer rules can go under "Rules for single folders" in `eslint.config.mjs`.

**Phase 4**
- `src/config/config.ts` is now the only file in `src` and `tools` that reads `process.env`. I added a lint rule that keeps it that way.
- Each program stops with exit code 1 and names the setting, for example `Error: The setting REDIS_URL is missing`. The message never shows the value, because it can hold a password.
- The API and worker print Node's stack trace around that line.
- An empty `PORT` is now refused; only an unset one means 3000.

**Changes in existing tests:** no expected value changed. Besides import paths, the linter led to small edits in form:
- `waitlist.test.ts`: two unneeded `!` removed inside `expect(...)`, and one variable got a type.
- `breakable-link.ts`: the same code in a named function, and `freeze` is no longer `async`.

**Merging:** a trial merge with `refactor-5-errors` as it was at the time conflicts only in `server/src/main.api.ts`. I didn't build or test the merged result. The core agent is still working, so later commits may add conflicts.

<details><summary><code>12:48</code> Message from main session</summary>

```
Phases 2 to 4 are merged into `refactoring`. Next task: only the "Database user" part of fix 12 in the plan (seats_app).
Read the new rules 14 to 16 in AGENT_RULES.md first. In your worktree: `git switch -c fix-12-database-user refactoring`. Check name: tools. The user decided that the Redis key stays where it is, so nothing is left to clean up.

You own a new migration, its line in database-options.ts, main.migrate.ts if needed, and the DATABASE_URL lines and the migrate service in docker-compose.yml. Another agent changes the proxy and web services in docker-compose.yml at the same time. The core agent is still changing infrastructure/database/** and the modules, so keep your lines there few.
- The API and the workers connect as seats_app, which can read and write rows but not change tables, and is not a superuser. Migrations and tests keep the owner, because T3 kills connections.
- It must work on a fresh start and also as an update of an existing volume (so a migration, not an init script), with one command and without .env. Later migrations can add tables or indexes: the rights must cover new tables too.
- The migration must be revertible. A role belongs to the whole server and not to one database, so think about running up twice and down.
- seats_app must not be able to write to the migrations table.
- Decide how the password gets there without a secret that looks real in the repository, consistent with how the current seats/seats works, and say what production should do.
- Failing test first: the API's connection is not a superuser (look at pg_stat_activity by application name, or ask as the same user), and it cannot create, alter or drop a table. See it fail.
- The load script may keep the owner or use seats_app: take the smaller change and say which.
Show the update of an old volume: start the commit before your change with its own project name, make a hold with a key, update to your version, and show that the same key gives the same bytes and the app works.
Then report as rule 12 says, with the text for a DECISIONS.md entry.

Address this before completing your current task.
```

</details>

<details><summary><code>12:48</code> Bash: Read the new rules, the plan for fix 12 and the files I own</summary>

```
S=/scratch; cat $S/AGENT_RULES.md | sed -n '/^13\|^14\|^15\|^16/,$p'; echo ----; grep -n -A22 'Fix 12' ~/.claude/plans/main-session-drafts/plan-for-review.md | cut -c1-700; cd $S/wt/tools && git status --short | wc -l && git switch -c fix-12-database-user refactoring && rtk proxy git log --oneline -5; command cat docker-compose.yml server/src/main.migrate.ts server/src/infrastructure/database/database-options.ts server/src/infrastructure/database/migrations/*.ts
```
Result:

```
13. NEVER run the server, the worker, Jest or any test on the host. localhost:5432 and localhost:6379 are the databases of the user's OTHER projects, and a program without settings connects to them.
    On the host only: npm ci, tsc, eslint, and the page's `node --test`. Everything else only through check.sh.
14. Fixes (part 2 of the plan) DO change behaviour, but only what the plan names. For each fix, in this order:
    a) change SPEC.md where it describes the old behaviour, b) write the test the plan names and see it FAIL for the expected reason (keep the output for your report),
    c) the smallest change that makes it pass, d) the full check with LOAD=1, e) one commit per fix with the plan's subject.
    Branch name: fix-<number>-<short-name>, made from the local branch `refactoring` (or stacked on your previous fix).
15. DECISIONS.md and AI_MISTAKES.md: do not edit them. Put the exact text for a new decision (what, options, why, trade-off) in your report; the main session numbers and adds them.
    README.md and DESIGN.md: change only lines that your fix makes wrong.
16. No Postgres or Redis listens on this computer's ports 5432 and 6379 any more. Rule 13 stays: servers and server tests run only in containers. Never start or change containers of other projects.
----
341:**Fix 12. The smaller ones**
342-- NUL byte: 404 `EVENT_NOT_FOUND`, checked in one place. Failing test: call `api-1` directly, today it is a 500.
343-- Database user: a migration creates `seats_app`, which can read and write but not change tables. Failing test: the API's connection is not a superuser. The tests keep the superuser, because T3 kills connections.
344-- Login: write the risk in README and SPEC, and mark `current-user.decorator.ts` as the place to add it.
345-- Commits: one for each.
346-
347-## Documents and setup
348-
349-- **README:** the rule-to-file table, known limits (Redis, slow Redis, database busy), "What I skipped" (old keys are deleted now), next steps, a new load output.
350-- **SPEC:** section 2 (path of `rules.ts`, `seats_app`), 3 (steps of create, confirm, join, serve), 4 (sweep), 5 (new tests), 6 (nginx instead of Next.js, seat map copy), 7 (limits that are gone).
351-- **DESIGN:** measure the "what breaks first" table again, and stay within 2 pages.
352-- **DECISIONS:** change D9 with its reason. New entries for the timeouts, names per address, limits for join and confirm, and the seat map copy.
353-- **AI_MISTAKES:** the stuck sweep is a real one. `SPEC.md:139` says the sweep goes on to the next item, but a stuck item never fails.
354-- **Dockerfile and compose:** new start paths, a `load` target, nginx on port 3000, the new settings, `seats_app`.
355-- **CI:** nothing to update, you asked for none. The linter and type check run inside `npm test`.
356-
357-## What I recommend not doing
358-
359-- **A validation pipe with DTO classes:** it would refuse bad requests before the limit and the key. 400s must count and be saved (`rate-limit.test.ts:104`, `idempotency.test.ts:74`).
360-- **Stop saving 404s:** it breaks R9. Fixes 4 and 7 remove the real cost.
361-- **Stored or cached waitlist positions:** a cache breaks the test that people move up at once (`waitlist.test.ts:84`). A counter under the section lock would make `waitlist.test.ts:268` hang. The gain is 2 ms with 30,000 waiting.
362-- **`SKIP LOCKED` on holds in the sweep:** it locks the hold before its sections and breaks the lock order.
363-- **Trusting `X-Forwarded-For`:** a client can write anything in it.
0
Switched to a new branch 'fix-12-database-user'
a751e8e Merge refactoring phase 9: web page split into features
ae529b0 Add ESLint to the web test image
8046283 Add mistake 16: a test run reached another project's Redis
a44ca54 Merge refactoring phase 4: checked settings
3e98c23 Merge refactoring phase 3: linter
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
[... 255 lines cut ...]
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
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** GET /me looks up holds by user, and every open page asks for it once a second. */
export class IndexHoldsByUser1798329600000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX holds_by_user ON holds (user_id)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX holds_by_user`);
  }
}
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** GET /me looks up waitlist entries by user. */
export class IndexWaitlistByUser1798416000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX waitlist_entries_by_user ON waitlist_entries (user_id)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX waitlist_entries_by_user`);
  }
}
```

</details>

<details><summary><code>12:48</code> Bash: Read the check script and the tests that use the database user</summary>

```
S=/scratch; cat $S/check.sh; cd $S/wt/tools/server; ls test test/support src/infrastructure/* ; command cat test/support/db.ts test/schema.test.ts test/seed.test.ts test/support/own-api.ts; grep -rn "pg_stat_activity\|application_name\|pg_terminate\|seats:seats" test src tools ../*.md ../proxy ../web --include=*.ts --include=*.md --include=*.conf --exclude-dir=node_modules | cut -c1-220
```
Result:

```
#!/bin/bash
# check.sh NAME DIR [jest filters...]   Builds DIR (also uncommitted files) as its own Docker project and runs the tests.
# Env: LOAD=1 also runs the load script twice. MEASURE=1 also runs measure.js. SKIP_WEB=1 / SKIP_SERVER=1 skip that part. KEEP=1 leaves it running.
# Stacks take turns (flock), because the race tests and the load script need a quiet computer.
set -u; S=/scratch; name=$1; dir=$2; shift 2; P=sb-$name; d=$S/run/$name; rm -rf "$d"; mkdir -p "$d"
if git -C "$dir" rev-parse --show-toplevel >/dev/null 2>&1; then (cd "$dir" && git ls-files -co --exclude-standard -z | grep -zv 'Group_Seat_Booking_Task.md' | xargs -0 ls -d 2>/dev/null | tar cf - -T -) | tar xf - -C "$d"; else tar cf - -C "$dir" --exclude node_modules --exclude dist --exclude .next . | tar xf - -C "$d"; fi
python3 - "$d/docker-compose.yml" "$P" <<'PY'
import re,sys
p,n=sys.argv[1:]; s=open(p).read().replace('seat-booking',n); s=re.sub(r'^    ports:\n(?:      (?:#|-).*\n)+','',s,flags=re.M); open(p,'w').write(s)
PY
cd "$d"; dc() { docker compose -p "$P" --profile test --profile load "$@"; }
dc build > build.log 2>&1 || { echo "BUILD FAILED ($d/build.log)"; grep -vE '^#[0-9]+ (CACHED|DONE|sha256|extracting|\[)' build.log | tail -40; exit 1; }
exec 9> $S/stack.lock; flock 9; bad=0
clean() { [ "${KEEP:-}" ] || dc down -v > /dev/null 2>&1; }; trap clean EXIT
docker compose -p "$P" up -d --wait --no-build > up.log 2>&1 || { echo "START FAILED"; tail -5 up.log; dc logs --no-log-prefix migrate api-1 worker-1 2>&1 | tail -30; exit 1; }
if [ ! "${SKIP_WEB:-}" ]; then docker compose -p "$P" run --rm -T web-test > web.log 2>&1 & w=$!; fi
if [ ! "${SKIP_SERVER:-}" ]; then docker compose -p "$P" run --rm -T test npm test -- "$@" > test.log 2>&1 || bad=1; grep -E '^(Tests|Test Suites|Time):|T2:|^FAIL' test.log; grep -E '^  ●' test.log | sort -u | head -20; [ $bad = 1 ] && echo "SERVER TESTS FAILED ($d/test.log)"; fi
if [ ! "${SKIP_WEB:-}" ]; then wait $w || { bad=1; echo "WEB TESTS FAILED ($d/web.log)"; }; grep -E '^(ℹ|#) (tests|pass|fail)' web.log | tr '\n' ' '; echo; fi
if [ "${LOAD:-}" ]; then for i in 1 2; do docker compose -p "$P" run --rm -T load > load.log 2>&1 || { bad=1; echo "LOAD FAILED"; tail -5 load.log; }; grep -E 'Seats booked|Double|95th' load.log | tr -s ' ' | tr '\n' ';'; echo; done; fi
if [ "${MEASURE:-}" ]; then docker run --rm --network "${P}_default" -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -v $S/measure.js:/app/measure.js:ro "$P-server" node measure.js || bad=1; fi
echo "exit $bad"; exit $bad
migrations/
support/
src/infrastructure/connections.module.ts  1.6K
database-options.ts  1.1K
job-names.ts  216B
job-queue.ts  1.5K
config.test.ts  3.0K
confirm-cancel.test.ts  5.1K
consistency.test.ts  2.3K
contract.test.ts  11.3K
events.test.ts  3.3K
expiry.test.ts  4.1K
health.test.ts  1.9K
holds.test.ts  7.1K
idempotency.test.ts  9.5K
load.test.ts  3.6K
me.test.ts  1.1K
pick-seats.test.ts  1.0K
rate-limit.test.ts  4.8K
schema.test.ts  4.1K
seed.test.ts  2.3K
t1-same-seat.test.ts  1.6K
t2-confirm-or-expire.test.ts  3.6K
t3-worker-crash.test.ts  3.8K
t4-rate-limit.test.ts  1.5K
t5-idempotency.test.ts  1.8K
waitlist.test.ts  16.1K
api.ts  1.0K
breakable-link.ts  1.4K
consistency.ts  2.5K
db.ts  843B
gate.ts  1.3K
holds.ts  1.7K
own-api.ts  1.3K
wait.ts  554B
waitlist.ts  2.3K
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createEvent } from '../../src/modules/events/infrastructure/create-event';

export function connect(): Pool {
  return new Pool({ connectionString: process.env.DATABASE_URL, application_name: 'test' });
}

/** Unique on every run, so tests never depend on what an earlier run left behind. */
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

[... 181 lines cut ...]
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
      api = spawn('node', ['dist/main.api.js'], {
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
(eval):1: no matches found: --include=*.ts
```

</details>

<details><summary><code>12:50</code> Bash: Look for the update script, document lines about the database user, and migrations of the other agents</summary>

```
S=/scratch; cd $S/wt/tools; ls $S $S/wt; echo "--- upgrade.js"; command cat $S/upgrade.js; echo "--- docs"; git grep -nEi "superuser|database user|seats:seats|POSTGRES_|migrat|DATABASE_URL" -- '*.md' | cut -c1-260; echo "--- code"; git grep -nE "pg_stat_activity|application_name|pg_terminate|DELETE FROM|TRUNCATE" -- server ':!server/package-lock.json' | cut -c1-200; echo "--- migrations of others"; for w in $S/wt/*; do echo "$w: $(git -C $w branch --show-current) $(ls $w/server/src/infrastructure/database/migrations | tr '\n' ' ')"; done; command cat server/test/support/wait.ts server/src/config/config.ts server/test/config.test.ts | head -120
```
Result:

```
ab-old/
chrome-pages/
core-mut/
hdr/
pg/
plancheck/
probe/
run/
wt/
core/
tools/
web/
AGENT_RULES.md  3.5K
DECISIONS.before.md  7.4K
SPEC.draft.md  10.5K
ab-new.log  0B
ab-old.log  0B
api-crash.sh  1.3K
b.log  2.6K
base-test.log  9.4K
bench.mjs  2.8K
bench2.mjs  2.0K
build.log  11.5K
bull.js  1.5K
check.sh  2.5K
clean-final.log  1.5K
clean-machine.sh  1.4K
clean8.txt  776B
conn.good  1.4K
contract.log  11.9K
core-mutants.py  2.5K
core-mutants.sh  537B
design-1.png  94.2K
design-2.png  87.5K
design-both.png  210.1K
design.html  5.6K
design.pdf  57.3K
edit-and-test.sh  644B
expiry.old.ts  3.0K
final-test.log  14.8K
first.txt  59B
flows.js  7.3K
green.log  12.5K
kill-worker.sh  2.4K
measure-load.js  5.0K
measure.js  5.0K
mixed.sh  1.1K
move.py  3.1K
mutant-load.sh  547B
mutant-old.sh  768B
mutant.sh  999B
mutate.py  1.1K
p1-test.log  9.2K
pages.py  1.5K
probe.js  756B
random.log  891B
real-minute.sh  683B
recreate.sh  1.7K
recreate2.sh  1.4K
red.log  24.3K
redis-down.sh  1.0K
redis-fail.sh  951B
repeat.sh  1.2K
res-claimowntx.txt  1.1K
res-clean1.txt  312B
res-clean2.txt  235B
res-countrefused.txt  445B
res-fakebooking.txt  430B
res-fixedwindow.txt  291B
res-flagwithoffer.txt  979B
[... 159 lines cut ...]
    const service = { instance: 'api-1', databaseUrl: ALL.DATABASE_URL, redisUrl: ALL.REDIS_URL };
    expect(readServiceConfig(ALL)).toEqual(service);
    expect(readApiConfig(ALL)).toEqual({ ...service, port: 4100 });
    expect(readMigrateConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL });
    expect(readLoadConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL, apiUrl: ALL.API_URL });
  });

  test('the port is 3000 if nothing else is set', () => {
    expect(readApiConfig({ ...ALL, PORT: undefined }).port).toBe(3000);
  });

  test('a program does not ask for settings that it never uses', () => {
    expect(() => readMigrateConfig({ DATABASE_URL: ALL.DATABASE_URL })).not.toThrow();
    expect(() => readLoadConfig({ DATABASE_URL: ALL.DATABASE_URL, API_URL: ALL.API_URL })).not.toThrow();
  });

  test.each([
    [readServiceConfig, 'INSTANCE'],
    [readServiceConfig, 'DATABASE_URL'],
    [readServiceConfig, 'REDIS_URL'],
    [readMigrateConfig, 'DATABASE_URL'],
    [readLoadConfig, 'API_URL'],
  ])('%p: a missing or empty %s is refused by name', (read, name) => {
    for (const value of [undefined, '', '  ']) {
      expect(() => read({ ...ALL, [name]: value })).toThrow(`The setting ${name} is missing`);
    }
  });

  test.each([
    ['DATABASE_URL', 'postgres:5432/seats'],
    ['DATABASE_URL', 'mysql://seats:secret@postgres/seats'],
    ['REDIS_URL', 'redis:6379'],
    ['REDIS_URL', 'http://redis:6379'],
    ['PORT', '0'],
    ['PORT', '70000'],
    ['PORT', '80a'],
    ['PORT', ''],
  ])('a wrong %s is refused by name: %s', (name, value) => {
    expect(() => readApiConfig({ ...ALL, [name]: value })).toThrow(`The setting ${name} must be`);
  });
```

</details>

<details><summary><code>12:50</code> Bash: Read the document parts that my change may touch</summary>

```
cd /scratch/wt/tools; sed -n 1,75p SPEC.md | cut -c1-420; echo "=== README"; grep -nE '^#|password|secret|production|Postgres|user' README.md | cut -c1-240; echo "=== DESIGN"; grep -nE '^#|Postgres|password' DESIGN.md | cut -c1-200; echo "=== DECISIONS (form of an entry)"; tail -30 DECISIONS.md | cut -c1-600; echo "=== SPEC 5"; grep -n 'test' SPEC.md | sed -n 1,60p | cut -c1-200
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
- The numbers (10 minutes, 6 seats, 10 requests, 60 seconds, 24 hours) live in one file, `rules.ts`, not in constraints. Changing a rule then needs no migration.
- TypeORM runs with `synchronize: false`. Migrations are written by hand in SQL and run by a separate `migrate` container. The transactions below also use SQL, so that the lock order is visible.

## 3. Transactions

**Lock order, the same everywhere:**

> idempotency key → sections (A to E) → hold → seats (by id) → waitlist entry → insert of a new hold
[... 42 lines cut ...]
- **Rejected:** Kysely, which the AI proposed.
- **Source:** Mine.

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
| `/health` | Always 200, showing `up` or `down` for each service |
| Page updates | Polls every second. Simple, and works with two API instances |
| How the page reaches the API | Through the page's own address (`/api/...`), and Next.js passes it on. No CORS setup, and it works on any port. Costs one extra step per request. Added in phase 8 |
| No answer from the API | The page gives up after 10 seconds, says so, and uses the same key if the user presses again. Added in phase 8 |
| Countdown | Uses server time, so a wrong computer clock doesn't matter |
| Arabic page | Uses the digits 0-9, to match the seat ids |
| Code layout | One NestJS codebase with API and worker entry points, plus the web app |
| Saved responses | In Postgres, in the same transaction as the hold, so a crash can't separate them |
| Expiry check | Reads the database clock after getting the lock, so waiting can't make it out of date |
| Tests | Jest, in a container. Needs no Node install or extra ports, and can call each API instance directly |
| Load script | All 1,000 users start at the same moment. The task allows a minute, but spread over 3 seconds only about 15 of them lost a race for a seat, compared with about 780 at the same moment. Added in phase 7 |
| Repeat runs | Each test and load run creates its own 500-seat event. "Summer Concert" is never touched |
=== SPEC 5
8 matches in 4 files:

154:0:the test holds a lock that the requests need, waits until `pg_stat_activity` sho...
178:0:...iry notice have automatic tests. The page itself is checked by hand in a browser...
183:0:** the test kills the worker's database connection, not its process. Postgres se...
SPEC.md:120:...ansaction can block each other. That deadlock was reproduced in a test database.
SPEC.md:152:## 5. How the tests create real races
SPEC.md:156:Each test creates its own event and users, calls `api-1` and `api-2` directly, a...
SPEC.md:162:...te, the offer's hold. The test kills its database connection. Whichever worker t...
SPEC.md:163:... sometimes, so a separate test sends 50 calls to the limit at once, which always...
````

</details>

<details><summary><code>12:50</code> Bash: Change the SPEC, write the tests and see them fail on the old version</summary>

```
S=/scratch; cd $S/wt/tools && python3 - <<'EOF'
def sub(f,*pairs):
    s=open(f,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
sub('SPEC.md',("The transactions below also use SQL, so that the lock order is visible.\n","""The transactions below also use SQL, so that the lock order is visible.
- **Two database users.** Migrations run as `seats`, the owner of the tables. The API and the workers connect as `seats_app`, which can read and write rows but can't create, change or drop a table, and can't touch the `migrations` table.
- A migration creates `seats_app` without a password. The `migrate` container then sets the one from `APP_DATABASE_PASSWORD`. The passwords in `docker-compose.yml` are only for this local setup, where Postgres publishes no port. In production, both come from a secret store.
"""))
EOF
cat > server/test/database-user.test.ts <<'EOF'
import type { Pool } from 'pg';
import { API_1, API_2 } from './support/api';
import { connect } from './support/db';
import { waitUntil } from './support/wait';

const PROGRAMS = ['api-1', 'api-2', 'worker-1', 'worker-2'];

describe('the database user of the API and the workers', () => {
  let db: Pool;
  let user: string;

  beforeAll(async () => {
    db = connect();
    // A program that did nothing for 10 seconds has no open connection. Asking for its health opens one.
    await Promise.all([API_1, API_2].map((api) => fetch(`${api}/health`)));
    await waitUntil('a connection from each program', async () => {
      const names = (await connections()).map(({ program }) => program);
      return { done: PROGRAMS.every((name) => names.includes(name)), saw: names };
    });
    user = (await connections())[0].user;
  });
  afterAll(() => db.end());

  async function connections(): Promise<{ program: string; user: string; superuser: boolean }[]> {
    const { rows } = await db.query(
      `SELECT DISTINCT application_name AS program, usename AS "user", rolsuper AS superuser
       FROM pg_stat_activity JOIN pg_roles ON rolname = usename
       WHERE application_name = ANY($1) ORDER BY application_name`,
      [PROGRAMS],
    );
    return rows;
  }

  /** Runs statements as the user that the API has, and takes everything back. `before` runs as the owner. */
  async function asApi(statement: string, before = 'SELECT 1'): Promise<void> {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(before);
      await client.query(`SET LOCAL ROLE ${client.escapeIdentifier(user)}`);
      await client.query(statement);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }

  test('is seats_app, which is not a superuser', async () => {
    expect(await connections()).toEqual(PROGRAMS.map((program) => ({ program, user: 'seats_app', superuser: false })));
  });

  test.each([
    'CREATE TABLE mine (id integer)',
    'ALTER TABLE seats ADD COLUMN extra integer',
    'ALTER TABLE hold_seats DROP CONSTRAINT hold_seats_pkey',
    'CREATE INDEX extra ON seats (status)',
    'DROP INDEX one_live_hold_per_seat',
    'DROP TABLE bookings',
    'TRUNCATE bookings',
    `INSERT INTO migrations (timestamp, name) VALUES (1, 'Fake')`,
    `UPDATE migrations SET name = 'Fake'`,
    'DELETE FROM migrations',
    'CREATE ROLE another',
  ])('cannot do this: %s', async (statement) => {
    await expect(asApi(statement)).rejects.toMatchObject({ code: '42501' }); // insufficient_privilege
  });

  test('can read and write rows in a table that a later migration adds', async () => {
    await asApi(
      `INSERT INTO later (name) VALUES ('a'); UPDATE later SET name = 'b'; SELECT * FROM later FOR UPDATE; DELETE FROM later`,
      'CREATE TABLE later (id bigint GENERATED ALWAYS AS IDENTITY, name text)',
    );
  });
});
EOF
command cat server/test/support/api.ts | head -12; (cd server && [ -d node_modules ] && npx tsc --noEmit && npm run -s lint && echo "types and lint ok"); SKIP_WEB=1 $S/check.sh tools $S/wt/tools database-user; grep -E '✓|✕' $S/run/tools/test.log; grep -A14 '● .*is seats_app' $S/run/tools/test.log | head -24; grep -A6 '● .*DROP TABLE bookings' $S/run/tools/test.log | head -9; cp $S/run/tools/test.log $S/run/fix12-red.log
```
Failed or refused:

```
Exit code 1
export const API_1 = 'http://api-1:3000';
export const API_2 = 'http://api-2:3000';
export const PROXY = 'http://proxy:8080';

export interface Reply {
  status: number;
  body: any;
  /** The body exactly as it was sent. */
  text: string;
  headers: Headers;
}

npm notice run npx
npm notice run 'tsc' --noEmit
test/database-user.test.ts(20,12): error TS2532: Object is possibly 'undefined'.
BUILD FAILED (/scratch/run/tools/build.log)
#52 0.273 > tsc --noEmit
#52 0.273 
#52 ...









#52 1.678 test/database-user.test.ts(20,12): error TS2532: Object is possibly 'undefined'.
#52 ERROR: process "/bin/sh -c npm run typecheck" did not complete successfully: exit code: 2
------
 > [test test 4/5] RUN npm run typecheck:
0.273 
0.273 > typecheck
0.273 > tsc --noEmit
0.273 
1.678 test/database-user.test.ts(20,12): error TS2532: Object is possibly 'undefined'.
------
Dockerfile:15

--------------------

  13 |     COPY test ./test

  14 |     # Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.

  15 | >>> RUN npm run typecheck

  16 |     RUN npm run lint

  17 |     CMD ["npm", "test"]

--------------------

target test: failed to solve: process "/bin/sh -c npm run typecheck" did not complete successfully: exit code: 2

ugrep: warning: /scratch/run/tools/test.log: No such file or directory
ugrep: warning: /scratch/run/tools/test.log: No such file or directory
ugrep: warning: /scratch/run/tools/test.log: No such file or directory
cp: cannot stat '/scratch/run/tools/test.log': No such file or directory
```

</details>

<details><summary><code>12:50</code> Bash: Fix the type and see the new tests fail on the old version</summary>

```
S=/scratch; cd $S/wt/tools && sed -i 's/(await connections())\[0\]\.user/(await connections())[0]!.user/' server/test/database-user.test.ts; (cd server && npx tsc --noEmit 2>/dev/null && npm run -s lint && echo "types and lint ok"); SKIP_WEB=1 $S/check.sh tools $S/wt/tools database-user; grep -E '✓|✕' $S/run/tools/test.log; grep -A16 '● .*is seats_app' $S/run/tools/test.log | head -24; grep -A6 '● .*DROP TABLE bookings' $S/run/tools/test.log | head -9; cp $S/run/tools/test.log $S/fix12-red.log
```
Result:

```
ok
types and lint ok
FAIL test/database-user.test.ts
Test Suites: 1 failed, 1 total
Tests:       12 failed, 1 passed, 13 total
Time:        0.271 s
  ● the database user of the API and the workers › cannot do this: ALTER TABLE hold_seats DROP CONSTRAINT hold_seats_pkey
  ● the database user of the API and the workers › cannot do this: ALTER TABLE seats ADD COLUMN extra integer
  ● the database user of the API and the workers › cannot do this: CREATE INDEX extra ON seats (status)
  ● the database user of the API and the workers › cannot do this: CREATE ROLE another
  ● the database user of the API and the workers › cannot do this: CREATE TABLE mine (id integer)
  ● the database user of the API and the workers › cannot do this: DELETE FROM migrations
  ● the database user of the API and the workers › cannot do this: DROP INDEX one_live_hold_per_seat
  ● the database user of the API and the workers › cannot do this: DROP TABLE bookings
  ● the database user of the API and the workers › cannot do this: INSERT INTO migrations (timestamp, name) VALUES (1, 'Fake')
  ● the database user of the API and the workers › cannot do this: TRUNCATE bookings
  ● the database user of the API and the workers › cannot do this: UPDATE migrations SET name = 'Fake'
  ● the database user of the API and the workers › is seats_app, which is not a superuser
SERVER TESTS FAILED (/scratch/run/tools/test.log)
exit 1
    ✕ is seats_app, which is not a superuser (4 ms)
    ✕ cannot do this: CREATE TABLE mine (id integer) (2 ms)
    ✕ cannot do this: ALTER TABLE seats ADD COLUMN extra integer (1 ms)
    ✕ cannot do this: ALTER TABLE hold_seats DROP CONSTRAINT hold_seats_pkey (1 ms)
    ✕ cannot do this: CREATE INDEX extra ON seats (status) (2 ms)
    ✕ cannot do this: DROP INDEX one_live_hold_per_seat (1 ms)
    ✕ cannot do this: DROP TABLE bookings (1 ms)
    ✕ cannot do this: TRUNCATE bookings (3 ms)
    ✕ cannot do this: INSERT INTO migrations (timestamp, name) VALUES (1, 'Fake') (1 ms)
    ✕ cannot do this: UPDATE migrations SET name = 'Fake'
    ✕ cannot do this: DELETE FROM migrations
    ✕ cannot do this: CREATE ROLE another (1 ms)
    ✓ can read and write rows in a table that a later migration adds (2 ms)
  ● the database user of the API and the workers › is seats_app, which is not a superuser

    expect(received).toEqual(expected) // deep equality

    - Expected  - 8
    + Received  + 8

      Array [
        Object {
          "program": "api-1",
    -     "superuser": false,
    -     "user": "seats_app",
    +     "superuser": true,
    +     "user": "seats",
        },
        Object {
          "program": "api-2",
  ● the database user of the API and the workers › cannot do this: DROP TABLE bookings

    expect(received).rejects.toMatchObject()

    Received promise resolved instead of rejected
    Resolved to value: undefined
```

</details>

<details><summary><code>12:52</code> Bash: Write the migration, the password step and the compose lines, then run the affected tests</summary>

```
S=/scratch; cd $S/wt/tools/server && cat > src/infrastructure/database/migrations/1798502400000-create-app-user.ts <<'EOF'
import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The API and the workers connect as seats_app. It can read and write rows, but not change tables.
 * It can't log in until main.migrate.ts gives it a password.
 */
export class CreateAppUser1798502400000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      -- A role belongs to the whole server, so another database may already have made it.
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'seats_app') THEN
          CREATE ROLE seats_app LOGIN;
        END IF;
      END $$;

      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO seats_app;
      REVOKE ALL ON migrations FROM seats_app;

      -- The same for the tables that later migrations create.
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seats_app;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM seats_app;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM seats_app;

      DO $$ BEGIN
        DROP ROLE seats_app;
      EXCEPTION WHEN dependent_objects_still_exist THEN
        RAISE NOTICE 'seats_app stays, because another database still uses it';
      END $$;
    `);
  }
}
EOF
python3 - <<'EOF'
def sub(f,*pairs):
    s=open(f,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
sub('src/infrastructure/database/database-options.ts',("/1798416000000-index-waitlist-by-user';\n","/1798416000000-index-waitlist-by-user';\nimport { CreateAppUser1798502400000 } from './migrations/1798502400000-create-app-user';\n"),
 ("    migrations: [CreateSchema1798243200000, IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000],\n","""    migrations: [
      CreateSchema1798243200000,
      IndexHoldsByUser1798329600000,
      IndexWaitlistByUser1798416000000,
      CreateAppUser1798502400000,
    ],
"""))
sub('src/config/config.ts',("""  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']) };
""","""  return {
    databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), // the owner of the tables
    // The password for seats_app. If it is not set, the password stays as it is.
    appPassword: env.APP_DATABASE_PASSWORD === undefined ? undefined : text(env, 'APP_DATABASE_PASSWORD'),
  };
"""),("  return { ...readMigrateConfig(env), apiUrl:","  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), apiUrl:"))
sub('src/main.migrate.ts',("import { DataSource } from 'typeorm';\n","import { escapeLiteral } from 'pg';\nimport { DataSource } from 'typeorm';\n"),
 ("""  const db = await new DataSource(databaseOptions('migrate', readMigrateConfig().databaseUrl)).initialize();
  const applied = await db.runMigrations();
""","""  const { databaseUrl, appPassword } = readMigrateConfig();
  const db = await new DataSource(databaseOptions('migrate', databaseUrl)).initialize();
  const applied = await db.runMigrations();
  // Not in the migration, because a password must not be in the repository and can change later.
  if (appPassword) await db.query(`ALTER ROLE seats_app PASSWORD ${escapeLiteral(appPassword)}`);
"""))
sub('../docker-compose.yml',("""x-server-env: &server-env
  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
""","""x-server-env: &server-env
  DATABASE_URL: postgres://seats_app:seats_app@postgres:5432/seats # can't change tables
"""),("""  # Creates the tables and the seed event, then exits.
  migrate:
    <<: *server
    command: ["node", "dist/main.migrate.js"]
    environment:
      <<: *server-env
""","""  # Creates the tables, the database user seats_app and the seed event, then exits.
  migrate:
    <<: *server
    command: ["node", "dist/main.migrate.js"]
    environment:
      DATABASE_URL: &owner-url postgres://seats:seats@postgres:5432/seats
      APP_DATABASE_PASSWORD: seats_app
"""),("""    image: seat-booking-test
    profiles: ["test"]
    init: true
    environment:
      <<: *server-env
""","""    image: seat-booking-test
    profiles: ["test"]
    init: true
    environment:
      <<: *server-env
      DATABASE_URL: *owner-url
"""))
sub('test/database-user.test.ts',("import type { Pool } from 'pg';\n","import type { Pool } from 'pg';\nimport { DataSource } from 'typeorm';\nimport { databaseOptions } from '../src/infrastructure/database/database-options';\nimport { CreateAppUser1798502400000 } from '../src/infrastructure/database/migrations/1798502400000-create-app-user';\n"),
("""      'CREATE TABLE later (id bigint GENERATED ALWAYS AS IDENTITY, name text)',
    );
  });
""","""      'CREATE TABLE later (id bigint GENERATED ALWAYS AS IDENTITY, name text)',
    );
  });

  test('its migration can be undone and repeated, without taking the user away from another database', async () => {
    const name = `seats_copy_${Date.now()}`;
    await db.query(`CREATE DATABASE ${name}`);
    const url = new URL(process.env.DATABASE_URL!);
    url.pathname = name;
    const copy = await new DataSource(databaseOptions('test', url.href)).initialize();
    const migration = new CreateAppUser1798502400000();
    const runner = copy.createQueryRunner();
    const rights = async (from: { query(sql: string): Promise<any> }) => {
      const answer = await from.query(
        `SELECT has_table_privilege('seats_app', 'seats', 'UPDATE') AS rows,
                (SELECT count(*)::int FROM pg_default_acl) AS "laterTables"`,
      );
      return (answer.rows ?? answer)[0];
    };
    try {
      await copy.runMigrations(); // the user exists already, from the real database
      expect(await rights(copy)).toEqual({ rows: true, laterTables: 1 });
      await migration.down(runner);
      expect(await rights(copy)).toEqual({ rows: false, laterTables: 0 });
      expect(await rights(db)).toEqual({ rows: true, laterTables: 1 });
      await migration.up(runner);
      await migration.up(runner);
      expect(await rights(copy)).toEqual({ rows: true, laterTables: 1 });
    } finally {
      await runner.release();
      await copy.destroy();
      await db.query(`DROP DATABASE ${name}`);
    }
  });
"""))
sub('test/config.test.ts',("""  test('the port is 3000 if nothing else is set'""","""  test('the password for seats_app is optional, but not empty', () => {
    expect(readMigrateConfig({ ...ALL, APP_DATABASE_PASSWORD: 'secret' }).appPassword).toBe('secret');
    expect(() => readMigrateConfig({ ...ALL, APP_DATABASE_PASSWORD: '' })).toThrow('The setting APP_DATABASE_PASSWORD is missing');
  });

  test('the port is 3000 if nothing else is set'"""))
EOF
npx tsc --noEmit 2>/dev/null && npm run -s lint && echo "types and lint ok"; SKIP_WEB=1 $S/check.sh tools $S/wt/tools 'database-user|config|seed'; grep -E '✕' $S/run/tools/test.log; grep -A25 '●' $S/run/tools/test.log | head -40
```
Result:

```
types and lint ok
Command was moved to the background (ID: bsg35010b) after running for 180s. Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>12:55</code> Bash: See if the check is waiting for its turn or hanging</summary>

```
S=/scratch; ls -la --time-sort=yes $S/run/tools 2>/dev/null | head; ls -lat $S/run/tools | head -8; pgrep -af 'check.sh|flock' | cut -c1-160; docker ps --format '{{.Names}}\t{{.Status}}' | grep '^sb-' | head -20; tail -3 $S/run/tools/build.log | cut -c1-200
```
Result:

```
web/
server/
proxy/
build.log  13.1K
docker-compose.yml  3.8K
SPEC.md  15.0K
AI_MISTAKES.md  11.2K
README.md  8.3K
1986635 /bin/bash /scratch/check.sh mut-noclaim /scratch/core-mut/noclaim
1986645 /bin/bash /scratch/check.sh mut-seatlock /scratch/core-mut/seatlock
1986665 /bin/bash /scratch/check.sh mut-ownlimit /scratch/core-mut/ownlimit
1986670 /bin/bash /scratch/check.sh mut-offercommit /scratch/core-mut/offercommit
1988913 /usr/bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-rmvoszfbrwgv.sh 2>/dev/null || true && \builtin setopt NO_EXTENDED_GLOB NO_BAR
1991913 /bin/bash /scratch/check.sh tools /scratch/wt/tools database-user|config|seed
1998264 /usr/bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-rmvoszfbrwgv.sh 2>/dev/null || true && \builtin setopt NO_EXTENDED_GLOB NO_BAR
2000693 /bin/bash /scratch/check.sh core8 /scratch/wt/core
2005147 flock 9
2005148 flock 9
2005296 flock 9
2006024 flock 9
2008564 flock 9
sb-mut-ownlimit-test-run-7d1135674049	Up 14 seconds
sb-web-api-1-1	Up 20 seconds (healthy)
sb-web-api-2-1	Up 20 seconds (healthy)
sb-web-web-1	Up 20 seconds (healthy)
sb-mut-ownlimit-web-1	Up 17 seconds (healthy)
sb-mut-ownlimit-proxy-1	Up 18 seconds (healthy)
sb-mut-ownlimit-api-1-1	Up 20 seconds (healthy)
sb-mut-ownlimit-worker-1-1	Up 20 seconds
sb-mut-ownlimit-worker-2-1	Up 20 seconds
sb-mut-ownlimit-api-2-1	Up 20 seconds (healthy)
sb-mut-ownlimit-postgres-1	Up 22 seconds (healthy)
sb-mut-ownlimit-redis-1	Up 22 seconds (healthy)
sb-web-sampler	Up About a minute
sb-web-proxy-1	Up 3 minutes (healthy)
sb-web-worker-1-1	Up 3 minutes
sb-web-worker-2-1	Up 3 minutes
sb-web-postgres-1	Up 3 minutes (healthy)
sb-web-redis-1	Up 3 minutes (healthy)
 Image sb-tools-server Built 
 Image sb-tools-server Built 
 Image sb-tools-web Built
```

</details>

<details><summary><code>12:56</code> Bash: Write the update script and the mutants</summary>

```
S=/scratch; cat > $S/tools-upgrade.sh <<'EOF'
#!/bin/bash
# Starts the version before the change on a new volume, makes holds with keys, updates to the worktree, and compares.
set -u; S=/scratch; W=$S/wt/tools; P=sb-tools-up; OLD=$S/run/tools-up-old; NEW=$S/run/tools-up-new; D=$S/run/tools-up-data
rm -rf $OLD $NEW $D; mkdir -p $OLD $NEW $D
git -C $W archive ${BEFORE:-a751e8e} | tar xf - -C $OLD
(cd $W && git ls-files -co --exclude-standard -z | xargs -0 ls -d 2>/dev/null | tar cf - -T -) | tar xf - -C $NEW
for v in OLD NEW; do python3 - "${!v}/docker-compose.yml" "$P-${v,,}" <<'PY'
import re,sys
p,n=sys.argv[1:]; s=open(p).read().replace('seat-booking',n); s=re.sub(r'^    ports:\n(?:      (?:#|-).*\n)+','',s,flags=re.M); open(p,'w').write(s)
PY
done
(cd $OLD && docker compose -p $P build > $D/old.log 2>&1) & (cd $NEW && docker compose -p $P build > $D/new.log 2>&1) & wait
exec 9> $S/stack.lock; flock 9; trap '(cd $NEW && docker compose -p $P down -v > /dev/null 2>&1)' EXIT
up() { (cd $1 && docker compose -p $P up -d --wait > $D/up.log 2>&1) || { echo "START FAILED"; tail -5 $D/up.log; (cd $1 && docker compose -p $P logs --no-log-prefix migrate api-1 2>&1 | tail -20); exit 1; }; }
script() { docker run --rm --network ${P}_default -e DATABASE_URL=postgres://seats:seats@postgres:5432/seats -e REDIS_URL=redis://redis:6379 -v $S/upgrade.js:/app/upgrade.js:ro -v $D:/data $P-new-server node upgrade.js $1; }
sql() { (cd $NEW && docker compose -p $P exec -T postgres psql -U seats -At -c "$1"); }
who="SELECT DISTINCT application_name, usename, rolsuper FROM pg_stat_activity JOIN pg_roles ON rolname = usename WHERE application_name ~ '^(api|worker)' ORDER BY 1"
echo "== old version, new volume"; up $OLD; script before; sql "$who"
echo "== docker compose up with the new version"; up $NEW; (cd $NEW && docker compose -p $P logs --no-log-prefix migrate 2>&1 | tail -1); script after; sql "$who"; sql "SELECT count(*) || ' migrations, last: ' || max(name) FILTER (WHERE id = (SELECT max(id) FROM migrations)) FROM migrations"
echo "== once more: migrate changes nothing"; (cd $NEW && docker compose -p $P run --rm -T migrate 2>/dev/null)
echo "== login as seats_app: right password, wrong password"
for pw in seats_app wrong; do docker run --rm --network ${P}_default $P-new-server node -e "new (require('pg').Client)({connectionString:'postgres://seats_app:$pw@postgres/seats'}).connect().then(()=>{console.log('logged in');process.exit()},(e)=>{console.log(e.message);process.exit()})"; done
echo "== another password on the next start"; (cd $NEW && docker compose -p $P run --rm -T -e APP_DATABASE_PASSWORD="it's \"new\"" migrate 2>/dev/null); docker run --rm --network ${P}_default $P-new-server node -e "new (require('pg').Client)({host:'postgres',user:'seats_app',database:'seats',password:'it\'s \"new\"'}).connect().then(()=>{console.log('logged in');process.exit()},(e)=>{console.log(e.message);process.exit()})"
echo "== back to the old version, on the new database"; up $OLD; script after 2>&1 | head -1
echo "== down, with no other database that uses the role"; (cd $OLD && docker compose -p $P stop api-1 api-2 worker-1 worker-2 > /dev/null 2>&1)
docker run --rm --network ${P}_default $P-new-server node -e "
const { DataSource } = require('typeorm'), { databaseOptions } = require('./dist/infrastructure/database/database-options');
(async () => { const db = await new DataSource(databaseOptions('down', 'postgres://seats:seats@postgres/seats')).initialize(); await db.undoLastMigration(); console.log('undone'); await db.destroy(); })();"
sql "SELECT count(*) || ' roles named seats_app, ' || (SELECT count(*) FROM pg_default_acl) || ' default rights, ' || (SELECT count(*) FROM migrations) || ' migrations, ' || (SELECT count(*) FROM holds) || ' holds' FROM pg_roles WHERE rolname = 'seats_app'"
echo "== up again"; up $NEW; script after 2>&1 | head -1; sql "$who"
EOF
cat > $S/tools-mutants.sh <<'EOF'
#!/bin/bash
# Each mutant takes one part out of the migration. The new tests must notice it.
S=/scratch; M=$S/run/tools-mut; rm -rf $M; mkdir -p $M
F=server/src/infrastructure/database/migrations/1798502400000-create-app-user.ts
mut() { mkdir -p $M/$1; (cd $S/wt/tools && git ls-files -co --exclude-standard -z | xargs -0 ls -d 2>/dev/null | tar cf - -T -) | tar xf - -C $M/$1
  python3 - $M/$1/$F "$2" "$3" <<'PY' && SKIP_WEB=1 $S/check.sh tools-$1 $M/$1 database-user > $M/$1.txt 2>&1; { echo "=== $1"; grep -E '^Tests:|^  ●|START|BUILD' $M/$1.txt; } 
import sys
p,a,b=sys.argv[1:]; s=open(p).read(); assert s.count(a)==1,(a,s.count(a)); open(p,'w').write(s.replace(a,b))
PY
}
mut nolater "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seats_app;" "" &
mut nocheck "IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'seats_app') THEN" "IF true THEN" &
mut migrations "REVOKE ALL ON migrations FROM seats_app;" "" &
mut nocatch "EXCEPTION WHEN dependent_objects_still_exist THEN" "EXCEPTION WHEN division_by_zero THEN" &
wait
EOF
chmod +x $S/tools-upgrade.sh $S/tools-mutants.sh; bash -n $S/tools-upgrade.sh && bash -n $S/tools-mutants.sh && echo ok
```
Result:

```
ok
```

</details>

<details><summary><code>12:56</code> Bash: Wait for the check of the new version and read its result</summary>

```
S=/scratch; p=$(pgrep -f 'check.sh tools /tmp' | head -1); [ -n "$p" ] && timeout 580 tail --pid=$p -f /dev/null; tail -15 /scratch/tasks; grep -E '✕|✓' $S/run/tools/test.log | grep -vE 'refused by name'
```
Result:

```
types and lint ok
Test Suites: 3 passed, 3 total
Tests:       39 passed, 39 total
Time:        1.118 s
exit 0

[exited with code 0]
```

</details>

**AI, 12:57:**

All 39 tests pass. The full check, the volume update and the mutants don't depend on each other, so I'll start them together. They still take turns on the lock.

<details><summary><code>12:57</code> Bash: Run the full check, the update of an old volume, and the mutants</summary>

```
S=/scratch; (LOAD=1 $S/check.sh tools $S/wt/tools > $S/run/fix12-full.txt 2>&1) & ($S/tools-upgrade.sh > $S/run/fix12-upgrade.txt 2>&1) & ($S/tools-mutants.sh > $S/run/fix12-mutants.txt 2>&1) & wait; for f in full upgrade mutants; do echo "######## $f"; cat $S/run/fix12-$f.txt; done
```
Result:

```
Command running in background with ID: bbapnbwxu. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>12:57</code> Bash: Wait for the three runs and show their results</summary>

```
S=/scratch; sleep 5; for i in $(seq 1 110); do pgrep -f 'check.sh tools|tools-upgrade.sh|tools-mutants.sh' > /dev/null || break; sleep 5; done; pgrep -af 'check.sh|tools-upgrade.sh|tools-mutants.sh' | grep -v pgrep | cut -c1-130; for f in full upgrade mutants; do echo "######## $f"; cat $S/run/fix12-$f.txt; done
```
Result:

```
2131737 /usr/bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-rmvoszfbrwgv.sh 2>/dev/null || true && \builtin 
######## full
T2: the confirm won 24 runs, the expiry won 26
Test Suites: 22 passed, 22 total
Tests:       212 passed, 212 total
Time:        19.186 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 413;Double bookings (from the database) 0;95th percentile response time 482 ms;
Seats booked 372;Double bookings (from the database) 0;95th percentile response time 460 ms;
exit 0
######## upgrade
== old version, new volume
/events/summer-concert/holds 201 {"holdId":"02f2e856-0633-42fd-b858-4f5c98d4ba17","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"2026-12-26T13:08:23.561Z"}
/events/summer-concert/holds 409 {"error":{"code":"SEAT_UNAVAILABLE","message":"Seat B-4-7 is not free","unavailable":["B-4-7"]}}
/events/summer-concert/holds 400 {"error":{"code":"INVALID_REQUEST","message":"Choose at least one seat"}}
/holds/not-an-id/confirm 404 {"error":{"code":"HOLD_NOT_FOUND","message":"This hold does not exist"}}
/holds/02f2e856-0633-42fd-b858 200 {"bookingId":"8ab64c31-2754-48c4-8bab-97d9466699d0","seatIds":["B-4-7","B-4-8"]}
api-1|seats|t
api-2|seats|t
worker-1|seats|t
worker-2|seats|t
== docker compose up with the new version
Database ready (1 new migrations)
5 of 5 saved answers are the same in every byte
job of the old version is still there: true expire-hold
the new worker finished it: true
api-1|seats_app|f
api-2|seats_app|f
worker-1|seats_app|f
worker-2|seats_app|f
4 migrations, last: CreateAppUser1798502400000
== once more: migrate changes nothing
Database ready (0 new migrations)
== login as seats_app: right password, wrong password
logged in
password authentication failed for user "seats_app"
== another password on the next start
Database ready (0 new migrations)
logged in
== back to the old version, on the new database
5 of 5 saved answers are the same in every byte
== down, with no other database that uses the role
undone
0 roles named seats_app, 0 default rights, 3 migrations, 2 holds
== up again
5 of 5 saved answers are the same in every byte
api-1|seats_app|f
api-2|seats_app|f
worker-1|seats_app|f
worker-2|seats_app|f
######## mutants
=== nocatch
Tests:       1 failed, 13 passed, 14 total
  ● the database user of the API and the workers › its migration can be undone and repeated, without taking the user away from another database
=== migrations
Tests:       2 failed, 12 passed, 14 total
  ● the database user of the API and the workers › cannot do this: DELETE FROM migrations
  ● the database user of the API and the workers › cannot do this: UPDATE migrations SET name = 'Fake'
=== nocheck
Tests:       1 failed, 13 passed, 14 total
  ● the database user of the API and the workers › its migration can be undone and repeated, without taking the user away from another database
=== nolater
Tests:       2 failed, 12 passed, 14 total
  ● the database user of the API and the workers › can read and write rows in a table that a later migration adds
  ● the database user of the API and the workers › its migration can be undone and repeated, without taking the user away from another database
```

</details>

<details><summary><code>13:00</code> Bash: Review and commit fix 12, remove my test images, and try the merges</summary>

```
cd /scratch/wt/tools && rtk proxy git diff | grep -E '^[-+]' ; git add -A && git commit -q -m "Give the API and the workers a database user that can't change tables

A migration creates seats_app, so existing volumes get it too. The migrate
container sets its password. Migrations and tests keep the owner.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; rtk proxy git show --stat --format='%h %an <%ae>%n%s' HEAD; git status --short | wc -l
docker image rm $(docker image ls --format '{{.Repository}}' | grep -E '^sb-tools-(nolater|nocheck|migrations|nocatch|up-old|up-new)-') > /dev/null 2>&1; echo "left of mine: $(rtk proxy docker ps -a --format '{{.Names}}' | grep -c '^sb-tools') containers, $(rtk proxy docker volume ls -q | grep -c '^sb-tools') volumes"; docker image ls --format '{{.Repository}}' | grep '^sb-tools'
echo "--- trial merge with the other agents"; for b in $(git branch --format='%(refname:short)' | grep -E '^(fix|refactor)-' | grep -v fix-12-database-user); do git merge-base --is-ancestor $b refactoring 2>/dev/null && continue; echo "$b: $(git merge-tree --write-tree --name-only HEAD $b 2>&1 | grep -E 'CONFLICT' | tr '\n' ' ')"; done
```
Result:

```
--- a/SPEC.md
+++ b/SPEC.md
+- **Two database users.** Migrations run as `seats`, the owner of the tables. The API and the workers connect as `seats_app`, which can read and write rows but can't create, change or drop a table, and can't touch the `migrations` table.
+- A migration creates `seats_app` without a password. The `migrate` container then sets the one from `APP_DATABASE_PASSWORD`. The passwords in `docker-compose.yml` are only for this local setup, where Postgres publishes no port. In production, both come from a secret store.
--- a/docker-compose.yml
+++ b/docker-compose.yml
-  DATABASE_URL: postgres://seats:seats@postgres:5432/seats
+  DATABASE_URL: postgres://seats_app:seats_app@postgres:5432/seats # can't change tables
-  # Creates the tables and the seed event, then exits.
+  # Creates the tables, the database user seats_app and the seed event, then exits.
-      <<: *server-env
+      DATABASE_URL: &owner-url postgres://seats:seats@postgres:5432/seats
+      APP_DATABASE_PASSWORD: seats_app
+      DATABASE_URL: *owner-url
--- a/server/src/config/config.ts
+++ b/server/src/config/config.ts
-  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']) };
+  return {
+    databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), // the owner of the tables
+    // The password for seats_app. If it is not set, the password stays as it is.
+    appPassword: env.APP_DATABASE_PASSWORD === undefined ? undefined : text(env, 'APP_DATABASE_PASSWORD'),
+  };
-  return { ...readMigrateConfig(env), apiUrl: url(env, 'API_URL', ['http', 'https']) };
+  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), apiUrl: url(env, 'API_URL', ['http', 'https']) };
--- a/server/src/infrastructure/database/database-options.ts
+++ b/server/src/infrastructure/database/database-options.ts
+import { CreateAppUser1798502400000 } from './migrations/1798502400000-create-app-user';
-    migrations: [CreateSchema1798243200000, IndexHoldsByUser1798329600000, IndexWaitlistByUser1798416000000],
+    migrations: [
+      CreateSchema1798243200000,
+      IndexHoldsByUser1798329600000,
+      IndexWaitlistByUser1798416000000,
+      CreateAppUser1798502400000,
+    ],
--- a/server/src/main.migrate.ts
+++ b/server/src/main.migrate.ts
+import { escapeLiteral } from 'pg';
-  const db = await new DataSource(databaseOptions('migrate', readMigrateConfig().databaseUrl)).initialize();
+  const { databaseUrl, appPassword } = readMigrateConfig();
+  const db = await new DataSource(databaseOptions('migrate', databaseUrl)).initialize();
+  // Not in the migration, because a password must not be in the repository and can change later.
+  if (appPassword) await db.query(`ALTER ROLE seats_app PASSWORD ${escapeLiteral(appPassword)}`);
--- a/server/test/config.test.ts
+++ b/server/test/config.test.ts
+  test('the password for seats_app is optional, but not empty', () => {
+    expect(readMigrateConfig({ ...ALL, APP_DATABASE_PASSWORD: 'secret' }).appPassword).toBe('secret');
+    expect(() => readMigrateConfig({ ...ALL, APP_DATABASE_PASSWORD: '' })).toThrow('The setting APP_DATABASE_PASSWORD is missing');
+  });
+
ok 8 files changed, 175 insertions(+), 7 deletions(-)
ok
ddfd51e samerlol <11778006+samerlol@users.noreply.github.com>
Give the API and the workers a database user that can't change tables

 SPEC.md                                            |   2 +
 docker-compose.yml                                 |   8 +-
 server/src/config/config.ts                        |   8 +-
 .../infrastructure/database/database-options.ts    |   8 +-
 .../migrations/1798502400000-create-app-user.ts    |  37 +++++++
 server/src/main.migrate.ts                         |   6 +-
 server/test/config.test.ts                         |   5 +
 server/test/database-user.test.ts                  | 108 +++++++++++++++++++++
 8 files changed, 175 insertions(+), 7 deletions(-)
0
left of mine: 0 containers, 0 volumes
sb-tools-test
sb-tools-load
sb-tools-server
sb-tools-web
sb-tools-web-test
--- trial merge with the other agents
```

</details>

**AI, 13:00:**

The comment in `main.migrate.ts` contradicts the compose file, which does hold the local password. I'll correct it, and check why the trial merge printed nothing.

<details><summary><code>13:00</code> Bash: Correct the comment, amend my commit, and repeat the trial merges</summary>

```
cd /scratch/wt/tools && sed -i 's|// Not in the migration, because a password must not be in the repository and can change later.|// Not in the migration, because production needs its own password, and it can change later.|' server/src/main.migrate.ts && (cd server && npx tsc --noEmit 2>/dev/null && npm run -s lint && echo "types and lint ok") && git commit -q -a --amend --no-edit && rtk proxy git show HEAD:server/src/main.migrate.ts | grep -n 'Not in the migration'; rtk proxy git log -1 --format='%h %s'; git status --short | wc -l
echo "--- branches not in refactoring"; for b in $(rtk proxy git for-each-ref --format='%(refname:short)' refs/heads); do n=$(rtk proxy git rev-list --count refactoring..$b); [ "$n" = 0 ] || { echo "$b +$n"; rtk proxy git merge-tree --write-tree HEAD $b 2>&1 | grep CONFLICT; }; done; echo "--- not committed yet by the others, in files that I changed"; for w in core web; do echo "$w ($(git -C ../$w branch --show-current)):"; rtk proxy git -C ../$w status --short -- docker-compose.yml SPEC.md server/src/config server/src/infrastructure/database server/src/main.migrate.ts; done
```
Result:

```
ok
types and lint ok
ok
12:  // Not in the migration, because production needs its own password, and it can change later.
7f016c9 Give the API and the workers a database user that can't change tables
0
--- branches not in refactoring
fix-12-database-user +1
--- not committed yet by the others, in files that I changed
core (refactor-8-worker):
web (fix-5-nginx):
 M SPEC.md
 M docker-compose.yml
```

</details>

**AI, 13:00:**

Task: the "Database user" part of fix 12. It's finished in one commit, `7f016c9` on `fix-12-database-user`, made from `refactoring`. Nothing is pushed or merged.

**What changed**
- **New user:** the API and the workers now connect as `seats_app`. It can read and write rows, but it isn't a superuser, can't change tables and has no rights on `migrations`.
- **Migration:** `1798502400000-create-app-user.ts` creates the user without a password. It also covers tables that later migrations add.
- **Password:** the `migrate` container sets it from a new optional setting, `APP_DATABASE_PASSWORD`. If that isn't set, the password stays as it is.
- **Owner:** migrations and tests still use `seats`. The load script uses `seats_app`, because that needed no change.
- **Documents:** two lines in `SPEC.md` section 2. Nothing in `README.md` or `DESIGN.md` became wrong.

**Checks**
- **Failing first:** 12 of the 13 new tests failed. The API's user was the superuser `seats`, and `DROP TABLE bookings` worked. The 13th, about later tables, can't fail for a superuser, so I tested it with a mutant.
- **Full check with `LOAD=1`:** exit 0, 212 server tests and 21 page tests passed. The load runs booked 413 and 372 seats, 0 double, p95 482 and 460 ms. After that run I only reworded one comment; types and lint pass.
- **Mutants:** I removed four parts of the migration, one at a time, and the new tests noticed each one.

**Update of an old volume** (from `a751e8e`)
- `docker compose up` applied 1 new migration, and 5 of 5 saved answers were the same in every byte. A new worker finished a job from the old version.
- All four programs changed from `seats` (superuser) to `seats_app`.
- A second `migrate` applied nothing, a wrong password was refused, and a changed password worked.
- The old version also runs on the new database.
- Undoing the migration removed the role and kept the holds, and going up again worked. If another database on the server still uses the role, only the rights in this one are removed.

**Good to know**
- **Later tables:** they need `GENERATED … AS IDENTITY` ids, as now. With `serial`, inserts by `seats_app` would be refused. The rights also only cover tables created by the same owner.
- **Test API:** `own-api.ts` still starts its API as `seats`, because you said tests keep the owner.
- **Production:** the owner needs the right to create roles, or an admin creates `seats_app` first. I didn't test an owner who isn't a superuser.
- **Merging:** the web agent has uncommitted changes in `docker-compose.yml` and `SPEC.md`, so I couldn't try that merge. If the core agent adds a migration, it should use a number other than `1798502400000`.

**Text for `DECISIONS.md`**

> **The API's database user**
> - **Decision:** The API and the workers connect as `seats_app`, which can read and write rows but can't change tables. Migrations and tests use the owner, `seats`. A migration creates `seats_app`, and the `migrate` container sets its password from `APP_DATABASE_PASSWORD`.
> - **Options:** (a) one superuser for everything, as before, (b) a script that runs when Postgres starts for the first time, (c) a migration with the password in it, (d) a migration without a password.
> - **Reason:** With (a), a bug or an attack through the API could drop tables or the indexes that prevent double booking. (b) never runs on an existing volume. (c) would give production a password that everyone can read.
> - **Trade-off:** One more setting, and two passwords instead of one. `seats_app` can still change or delete every row. The passwords in `docker-compose.yml` are only for the local setup, where Postgres publishes no port. Production takes both from a secret store.
